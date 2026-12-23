"""As rotas que a tela usa para falar do estúdio (#2801).

O link assinado abre o vídeo sem login por 7 dias: assinar para quem não pode
ver o projeto entrega o vídeo dos outros. E a lista de acesso e a Cora andam
juntas: a pessoa que entrava no estúdio sem enxergar a Cora não tinha por onde
pedir a edição.
"""
import asyncio
import json
from contextlib import asynccontextmanager

import pytest
from fastapi import HTTPException

from app import registro
from app.dependencies import Usuario
from app.estudio import servico
from app.routers import estudio as r

ANA = "22222222-2222-2222-2222-222222222222"
BIA = "33333333-3333-3333-3333-333333333333"


class Banco:
    def __init__(self):
        self.usa, self.ve = {ANA}, {(ANA, "da-ana")}
        self.pessoas, self.gravado, self.cora = {ANA, BIA}, None, "nada"
        self.atual = None

    async def fetchval(self, sql, *a):
        if "estudio_pode_usar" in sql:
            return a[0] in self.usa
        if "estudio_pode_ver" in sql:
            return a in self.ve
        if sql == r.SQL_EM_ANDAMENTO:
            return self.atual
        raise AssertionError(sql)

    async def fetch(self, sql, *a):
        assert sql == r.SQL_PESSOAS
        return [{"id": p} for p in a[0] if p in self.pessoas]

    async def execute(self, sql, *a):
        if sql == r.SQL_GRAVAR_ACESSO:
            self.gravado = json.loads(a[0])
        elif sql == r.SQL_ACESSO_DA_CORA:
            self.cora = a
        else:
            raise AssertionError(sql)


@pytest.fixture
def banco(monkeypatch):
    b = Banco()

    @asynccontextmanager
    async def sessao(**_):
        yield b

    async def instalado():
        return True

    monkeypatch.setattr(r, "sessao", sessao)
    monkeypatch.setattr(servico, "instalado", instalado)
    return b


def pessoa(id=ANA, papel="colaborador"):
    return Usuario(id, "x@exemplo.com", papel)


def rodar(c):
    return asyncio.run(c)


def test_acesso_diz_quem_pode_e_se_esta_instalado(banco, monkeypatch):
    assert rodar(r.acesso(pessoa())) == {"pode": True, "admin": False, "instalado": True}
    assert rodar(r.acesso(pessoa(BIA)))["pode"] is False
    banco.usa.add(BIA)
    assert rodar(r.acesso(pessoa(BIA, "administrador")))["admin"] is True

    async def nao():
        return False
    monkeypatch.setattr(servico, "instalado", nao)
    assert rodar(r.acesso(pessoa())) == {"pode": False, "admin": False, "instalado": False}


def test_link_so_depois_de_conferir_quem_ve(banco, monkeypatch):
    pedidos = []

    async def chamar(acao, corpo, **_):
        pedidos.append((acao, corpo))
        return {"base": "https://video.exemplo/a/99.l.x/da-ana", "expira_em": "2026-12-30T00:00:00.000Z"}
    monkeypatch.setattr(servico, "chamar", chamar)

    assert rodar(r.link("da-ana", pessoa())) == {
        "url": "https://video.exemplo/a/99.l.x/da-ana", "expira_em": "2026-12-30T00:00:00.000Z"}
    assert pedidos == [("link", {"projeto": "da-ana"})]
    for projeto in ("da-bia", "../x"):
        with pytest.raises(HTTPException) as e:
            rodar(r.link(projeto, pessoa()))
        assert e.value.status_code == 403
    assert len(pedidos) == 1


@pytest.mark.parametrize("erro,codigo", [(servico.EstudioFora("x"), 503), (servico.EstudioRecusou("sumiu"), 404)])
def test_estudio_fora_nao_vira_500(banco, monkeypatch, erro, codigo):
    async def chamar(*_, **__):
        raise erro
    monkeypatch.setattr(servico, "chamar", chamar)
    with pytest.raises(HTTPException) as e:
        rodar(r.link("da-ana", pessoa()))
    assert e.value.status_code == codigo


def test_em_andamento_e_o_projeto_do_ultimo_turno_da_pessoa(banco):
    assert rodar(r.em_andamento(pessoa())) == {"projeto": None}
    banco.atual = "da-ana"
    assert rodar(r.em_andamento(pessoa())) == {"projeto": "da-ana"}
    banco.atual = "da-bia"  # perdeu o acesso no meio
    assert rodar(r.em_andamento(pessoa())) == {"projeto": None}


def test_a_mesma_acao_ajusta_a_lista_e_a_cora(banco):
    dados = r.AcessoIn(usuarios=[BIA, ANA, BIA])
    assert rodar(r.definir_acesso(dados, pessoa(papel="administrador"))) == {"usuarios": [BIA, ANA]}
    assert banco.gravado == {"usuarios": [BIA, ANA]}
    assert banco.cora == ("cora", [BIA, ANA])


def test_pessoa_que_nao_existe_nao_entra_na_lista(banco):
    with pytest.raises(HTTPException) as e:
        rodar(r.definir_acesso(r.AcessoIn(usuarios=["44444444-4444-4444-4444-444444444444"]),
                               pessoa(papel="administrador")))
    assert e.value.status_code == 400 and banco.gravado is None and banco.cora == "nada"


def test_so_administrador_muda_o_acesso_e_fica_no_registro():
    rota = next(x for x in r.router.routes if x.path == "/estudio/acesso" and "PUT" in x.methods)
    assert any(getattr(d.call, "papeis", None) == ("administrador",) for d in rota.dependant.dependencies)
    regra, _ = registro.achar("PUT", "/estudio/acesso")
    assert regra.campos == ("usuarios",)
