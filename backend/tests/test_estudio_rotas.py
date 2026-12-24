"""As rotas que a tela usa para falar do estúdio (#2801).

O link assinado abre o vídeo sem login por 7 dias: assinar para quem não pode
ver o projeto entrega o vídeo dos outros. E a lista de acesso e a Cora andam
juntas: a pessoa que entrava no estúdio sem enxergar a Cora não tinha por onde
pedir a edição.

⚠️ `test_projeto_invisivel_e_404_em_toda_rota` lê a lista de rotas: rota nova
com `{` no caminho sem exemplo na tabela reprova. Uma esquecida entrega o vídeo
de uma pasta fechada a quem souber o endereço.
"""
import asyncio
import json
from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app import registro
from app.dependencies import Usuario, usuario_atual
from app.estudio import acesso as regra_de_acesso
from app.estudio import pastas, servico
from app.routers import estudio as r

ANA = "22222222-2222-2222-2222-222222222222"
BIA = "33333333-3333-3333-3333-333333333333"
PASTA = "55555555-5555-5555-5555-555555555555"


class Banco:
    def __init__(self):
        self.usa, self.ve = {ANA}, {(ANA, "da-ana")}
        self.pessoas, self.gravado, self.cora = {ANA, BIA}, None, "nada"
        self.atual = None
        self.abertas, self.papeis, self.linhas, self.avisos = 0, [], {"da-ana": ANA}, 0
        self.pasta_visivel = set()

    async def fetchrow(self, sql, *a):
        if sql == r.SQL_GRAVAR_LOOK:
            self.look = a
            return {"id": PASTA, "nome": a[0], "grade": a[1]}
        assert sql == r.SQL_GUARDADO
        return {"pasta_id": PASTA, "arquivado": True} if a[0] in self.linhas else None

    async def fetchval(self, sql, *a):
        if sql == pastas.SQL_VE:
            return a[0] in self.pasta_visivel
        if sql == pastas.SQL_APAGAR:
            return None
        if sql == r.SQL_NOME:
            return "Ana Souza"
        if sql == r.SQL_E_DONO:
            return self.linhas.get(a[0]) == a[1]
        if sql.startswith("UPDATE public.estudio_projetos"):
            self.organizou = (sql, a)
            return a[0]
        if "estudio_pode_usar" in sql:
            return a[0] in self.usa
        if "estudio_pode_ver" in sql:
            return a in self.ve
        if sql == r.SQL_EM_ANDAMENTO:
            return self.atual
        raise AssertionError(sql)

    async def fetch(self, sql, *a):
        if sql == r.SQL_ORGANIZACAO:
            return [{"projeto_id": p, "dono_id": d, "dono": "Ana Souza", "arquivado": False, "pasta_id": None,
                     "ve": (a[0], p) in self.ve} for p, d in self.linhas.items()]
        if sql == r.SQL_QUEM_USA:
            return [{"id": ANA, "nome": "Ana", "usa": True, "admin": False},
                    {"id": BIA, "nome": "Bia", "usa": False, "admin": False}]
        if sql == r.SQL_LOOKS:
            return [{"id": PASTA, "nome": "Obra", "grade": '{"contraste": 1.1}'}]
        assert sql == r.SQL_PESSOAS
        return [{"id": p} for p in a[0] if p in self.pessoas]

    async def execute(self, sql, *a):
        if sql == r.SQL_GRAVAR_ACESSO:
            self.gravado = json.loads(a[0])
        elif sql == r.SQL_ACESSO_DA_CORA:
            self.cora = a
        elif sql == pastas.SQL_AVISAR:
            self.avisos += 1
        elif sql == r.SQL_CRIAR:
            self.linhas[a[0]] = a[1]
            self.criou_em = a[2]
        elif sql == r.SQL_TIRAR:
            self.linhas.pop(a[0], None)
        else:
            raise AssertionError(sql)


@pytest.fixture
def banco(monkeypatch):
    b = Banco()

    @asynccontextmanager
    async def sessao(**papel):
        b.abertas += 1
        b.papeis.append(papel)
        try:
            yield b
        finally:
            b.abertas -= 1

    async def instalado():
        return True

    for modulo in (r, pastas, regra_de_acesso):
        monkeypatch.setattr(modulo, "sessao", sessao)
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


# ── A tela: projetos e lixeira ──────────────────────────────────────────────

@pytest.fixture
def motor(banco, monkeypatch):
    """O motor de mentira. ⚠️ Reprova chamada com conexão do banco aberta: são 10
    por processo, e o motor pode levar 20 s para responder."""
    m = type("Motor", (), {"pedidos": [], "erro": None, "respostas": {}})()
    m.pedidos = []

    async def chamar(acao, corpo, **_):
        assert banco.abertas == 0, f"{acao} chamado com conexão aberta"
        m.pedidos.append((acao, corpo))
        if m.erro:
            raise m.erro
        return m.respostas.get(acao, {})
    monkeypatch.setattr(servico, "chamar", chamar)
    return m


def cliente(quem):
    app = FastAPI()
    app.include_router(r.router)
    app.dependency_overrides[usuario_atual] = lambda: quem
    return TestClient(app)


# Um pedido bem formado por rota; o que muda é só a pessoa não ver o alvo.
EXEMPLOS = {
    ("PATCH", "/estudio/projetos/{projeto}"): {"nome": "Outro"},
    ("POST", "/estudio/projetos/{projeto}/retomar"): None,
    ("POST", "/estudio/projetos/{projeto}/editar"): None,
    ("DELETE", "/estudio/projetos/{projeto}"): None,
    ("POST", "/estudio/projetos/{projeto}/exportar"): {"qualidade": "leve"},
    ("GET", "/estudio/projetos/{projeto}/final"): None,
    ("POST", "/estudio/lixeira/{item}/restaurar"): None,
    ("DELETE", "/estudio/lixeira/{item}"): None,
    ("PATCH", "/estudio/pastas/{pasta}"): {"nome": "Outra"},
    ("DELETE", "/estudio/pastas/{pasta}"): None,
}
# O cartão do chat distingue "sem acesso" de "não existe mais" (`estudio-links.ts`).
RESPONDE_403 = {("GET", "/estudio/projetos/{projeto}/link")}
ROTAS_COM_ALVO = sorted((m, x.path) for x in r.router.routes for m in x.methods if "{" in x.path)


@pytest.mark.parametrize("metodo,caminho", ROTAS_COM_ALVO)
def test_projeto_invisivel_e_404_em_toda_rota(banco, motor, metodo, caminho):
    alvo = caminho.format(projeto="da-bia", item="da-bia--1766500000000", pasta=PASTA) \
        if (metodo, caminho) in EXEMPLOS or (metodo, caminho) in RESPONDE_403 else pytest.fail("rota nova sem exemplo")
    resposta = cliente(pessoa()).request(metodo, alvo, json=EXEMPLOS.get((metodo, caminho)))
    assert resposta.status_code == (403 if (metodo, caminho) in RESPONDE_403 else 404), resposta.text
    assert motor.pedidos == [] and banco.avisos == 0


@pytest.mark.parametrize("metodo,caminho", sorted(
    (m, x.path) for x in r.router.routes for m in x.methods if x.path not in ("/estudio/acesso", "/estudio/em-andamento")))
def test_fora_da_lista_nao_passa_de_nenhuma_porta(banco, motor, metodo, caminho):
    corpo = {"nome": "x"} if metodo in ("POST", "PATCH") else None
    alvo = caminho.format(projeto="da-ana", item="da-ana--1766500000000", pasta=PASTA)
    assert cliente(pessoa(BIA)).request(metodo, alvo, json=corpo).status_code == 403
    assert motor.pedidos == []


def test_lista_so_o_que_a_pessoa_ve_e_sem_chave_de_edicao(banco, motor):
    banco.linhas["da-bia"] = BIA
    motor.respostas["listar"] = {"guardar_dias": 14, "novo": {"url": "https://video.exemplo/a/chave/novo"}, "projetos": [
        {"projeto": p, "nome": p, "editor": "https://video.exemplo/a/chave", "base": "x"} for p in ("da-ana", "da-bia", "sem-linha")]}
    r1 = cliente(pessoa()).get("/estudio/projetos").json()
    assert [p["projeto"] for p in r1["projetos"]] == ["da-ana"] and r1["guardar_dias"] == 14
    assert r1["projetos"][0]["dono"] == "Ana Souza" and "chave" not in json.dumps(r1)
    # sem linha no banco: só o administrador, como em `estudio_pode_ver`
    r2 = cliente(pessoa(ANA, "administrador")).get("/estudio/projetos").json()
    assert [p["projeto"] for p in r2["projetos"]] == ["da-ana", "sem-linha"]


def test_projeto_novo_tem_dono_antes_de_o_motor_saber(banco, motor):
    motor.respostas["rascunho"] = {"base": "https://video.exemplo/a/chave/x"}
    banco.pasta_visivel.add(PASTA)
    resposta = cliente(pessoa()).post("/estudio/projetos", json={"nome": "Calibração NR-35", "bytes": 9, "pasta_id": PASTA})
    assert resposta.status_code == 201
    projeto = resposta.json()["projeto"]
    assert projeto.startswith("calibracao-nr-35-") and banco.linhas[projeto] == ANA and banco.criou_em == PASTA
    assert motor.pedidos == [("rascunho", {"projeto": projeto, "nome": "Calibração NR-35", "bytes": 9, "autor": "ana"})]


@pytest.mark.parametrize("erro,codigo", [(servico.EstudioRecusou("sem espaço na máquina"), 409), (servico.EstudioFora("x"), 503)])
def test_motor_recusou_o_projeto_nao_fica_fantasma(banco, motor, erro, codigo):
    motor.erro = erro
    resposta = cliente(pessoa()).post("/estudio/projetos", json={"nome": "Grande", "bytes": 9})
    assert resposta.status_code == codigo and set(banco.linhas) == {"da-ana"}
    if codigo == 409:
        assert resposta.json()["detail"] == "sem espaço na máquina"


def test_nem_criar_nem_mover_para_pasta_que_a_pessoa_nao_ve(banco, motor):
    c = cliente(pessoa())
    assert c.post("/estudio/projetos", json={"nome": "x", "pasta_id": PASTA}).status_code == 404
    # ⚠️ junto com o nome: a recusa vem antes de renomear no motor
    assert c.patch("/estudio/projetos/da-ana", json={"nome": "y", "pasta_id": PASTA}).status_code == 404
    assert motor.pedidos == [] and set(banco.linhas) == {"da-ana"}


def test_mover_arquivar_e_renomear(banco, motor):
    c = cliente(pessoa())
    banco.pasta_visivel.add(PASTA)
    assert c.patch("/estudio/projetos/da-ana", json={"nome": "Novo", "pasta_id": PASTA, "arquivado": True}).status_code == 200
    assert motor.pedidos == [("operar", {"projeto": "da-ana", "autor": "ana", "operacoes": [{"tipo": "renomear", "nome": "Novo"}]})]
    assert banco.organizou[1] == ("da-ana", ANA, PASTA, True) and banco.avisos == 1
    c.patch("/estudio/projetos/da-ana", json={"pasta_id": None})
    assert "pasta_id = $3::uuid" in banco.organizou[0] and banco.organizou[1] == ("da-ana", ANA, None)
    assert c.patch("/estudio/projetos/da-ana", json={"dono_id": BIA}).status_code == 422


def test_chave_de_envio_so_para_quem_criou_mesmo_que_outro_veja(banco, motor):
    banco.linhas["da-bia"] = BIA
    banco.ve.add((ANA, "da-bia"))
    motor.respostas["retomar"] = {"base": "https://video.exemplo/a/chave", "comecou": False}
    c = cliente(pessoa())
    assert c.post("/estudio/projetos/da-bia/retomar").status_code == 404 and motor.pedidos == []
    assert cliente(pessoa(ANA, "administrador")).post("/estudio/projetos/da-bia/retomar").status_code == 404
    assert c.post("/estudio/projetos/da-ana/retomar").json() == {"base": "https://video.exemplo/a/chave", "comecou": False}
    assert motor.pedidos == [("retomar", {"projeto": "da-ana"})]


def test_quem_ve_o_video_recebe_a_chave_de_edicao(banco, motor):
    """⚠️ A chave escreve no vídeo sem login até vencer: a conferência é antes de pedir."""
    motor.respostas["abrir_edicao"] = {"base": "https://video.exemplo/a/9.e.x/da-ana"}
    c = cliente(pessoa())
    assert c.post("/estudio/projetos/da-bia/editar").status_code == 404 and motor.pedidos == []
    banco.linhas["da-bia"] = BIA
    banco.ve.add((ANA, "da-bia"))  # pasta dividida: editar junto é o combinado
    assert c.post("/estudio/projetos/da-bia/editar").json() == {"base": "https://video.exemplo/a/9.e.x/da-ana", "autor": "ana"}
    assert motor.pedidos == [("abrir_edicao", {"projeto": "da-bia"})]
    motor.respostas["abrir_edicao"] = {"base": None, "enviando": True}
    assert c.post("/estudio/projetos/da-bia/editar").status_code == 409  # envio em curso é só de quem criou
    motor.erro = servico.EstudioRecusou("projeto não encontrado")
    assert c.post("/estudio/projetos/da-ana/editar").status_code == 404
    motor.erro = servico.EstudioFora("x")
    assert c.post("/estudio/projetos/da-ana/editar").status_code == 503


def test_looks_da_equipe_passam_pela_regra_do_banco(banco, motor):
    c = cliente(pessoa())
    assert c.get("/estudio/looks").json() == {"looks": [{"id": PASTA, "nome": "Obra", "grade": {"contraste": 1.1}}]}
    assert banco.papeis[-1] == {"role": "authenticated", "user_id": ANA}
    novo = c.post("/estudio/looks", json={"nome": "  Quente ", "grade": {"temperatura": 0.2}})
    assert novo.status_code == 201 and novo.json()["grade"] == {"temperatura": 0.2}
    assert banco.look[0] == "Quente" and banco.papeis[-1]["role"] == "authenticated"
    for ruim in ({"nome": "  ", "grade": {}}, {"nome": "x" * 61, "grade": {}}, {"nome": "x", "grade": {"a": "y" * 5000}}):
        assert c.post("/estudio/looks", json=ruim).status_code == 422


def test_cancelar_envio_so_apaga_rascunho(banco, motor):
    cliente(pessoa()).delete("/estudio/projetos/da-ana?so_rascunho=true")
    assert motor.pedidos[-1][1]["so_rascunho"] is True


def test_apagar_guarda_de_quem_e_e_so_o_dono_acha_na_lixeira(banco, motor):
    c = cliente(pessoa())
    motor.respostas["apagar"] = {"lixeira_dias": 15}
    assert c.delete("/estudio/projetos/da-ana").json() == {"lixeira_dias": 15}
    assert motor.pedidos[-1][1] == {"projeto": "da-ana", "pela_tela": True, "autor": "ana", "pasta_id": PASTA, "arquivado": True}
    assert "da-ana" in banco.linhas and banco.avisos == 1

    banco.linhas["da-bia"] = BIA
    motor.respostas["lixeira"] = {"lixeira_dias": 15, "itens": [
        {"item": f"{p}--1766500000000", "projeto": p, "pasta_id": PASTA} for p in ("da-ana", "da-bia", "sem-linha")]}
    assert c.get("/estudio/lixeira").json()["itens"] == [{"item": "da-ana--1766500000000", "projeto": "da-ana"}]

    assert c.post("/estudio/lixeira/da-ana--1766500000000/restaurar").json() == {"projeto": "da-ana"}
    assert "da-ana" in banco.linhas
    # apagar de vez: nem o dono, só o administrador
    antes = len(motor.pedidos)
    assert c.delete("/estudio/lixeira/da-ana--1766500000000").status_code == 403
    assert len(motor.pedidos) == antes and "da-ana" in banco.linhas
    assert cliente(pessoa(ANA, "administrador")).delete("/estudio/lixeira/da-ana--1766500000000").status_code == 200
    assert "da-ana" not in banco.linhas


def test_so_administrador_ve_todas_as_pessoas(banco):
    c = cliente(pessoa())
    assert c.get("/estudio/pessoas").json() == {"pessoas": [{"id": ANA, "nome": "Ana"}], "eu": ANA}
    assert c.get("/estudio/pessoas?todas=true").status_code == 403
    assert len(cliente(pessoa(ANA, "administrador")).get("/estudio/pessoas?todas=true").json()["pessoas"]) == 2


def test_exportar_pede_o_final_sem_entregar_chave_de_edicao(banco, motor):
    c = cliente(pessoa())
    motor.respostas["gerar"] = {"trabalho": "t1", "url": "https://video.exemplo/a/chave"}
    r1 = c.post("/estudio/projetos/da-ana/exportar", json={"qualidade": "leve"})
    assert r1.json() == {"ja_estava": False}
    assert motor.pedidos == [("gerar", {"projeto": "da-ana", "modo": "final", "da_tela": True, "qualidade": "leve", "autor": "ana"})]
    motor.respostas["gerar"] = {"pendente": True}
    assert c.post("/estudio/projetos/da-ana/exportar", json={}).status_code == 409
