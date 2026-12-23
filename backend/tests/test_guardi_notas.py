"""O Guardi cria e emite nota no Tiny, pelo DataCore, em dois cartões (#2793, 23/12/2026).

Spec `docs/superpowers/specs/2026-12-23-emitir-nota-pelo-guardi-design.md`. Nota emitida não
se desfaz. O que se tranca: nada acontece antes do clique; o que foi mostrado é o que vai;
emitir nunca entra num cartão de lote; e, desligado, o Guardi nem vê as ferramentas.
"""
import asyncio
import json

import httpx
import pytest

from app import acoes
from app import notas_guardi as ng
from app.config import settings
from app.routers import mcp_bot
from app.sistemas import datacore

CTX = {"dono": "11111111-1111-1111-1111-111111111111", "email": "ana@hs.test", "primeiro": "Ana",
       "sistemas": ["datacore"]}
ARGS = {"tipo": "venda", "cliente_id": 1, "itens": [{"produto_id": 10, "quantidade": 2}], "frete": "R"}
RESUMO = {"tipo": "venda", "cliente": "Cliente\nExemplo", "natureza": "6102", "total": "2000.00",
          "itens": [{"descricao": "Aparelho", "quantidade": 2, "valor_unitario": "1000.00", "total": "2000.00"}]}
VISTA = {"numero": "10", "serie": "1", "cliente": "Cliente Exemplo", "total": "2000.00", "itens": []}


def nota(**muda):
    return {"id": 7, "estado": "pendente", "erro": None, "pedido": RESUMO, "nota": VISTA, "impressao": "abc",
            "avisos": [], "impedimentos": [], "link": "", **muda}


@pytest.fixture
def cena(monkeypatch):
    """O DataCore falso: responde o que estiver em `r[(método, caminho)]`."""
    reqs, pend, r = [], [], {}

    async def chamar(email, bot, metodo, caminho, json=None, dono=None, timeout=None):
        reqs.append((metodo, caminho, json))
        x = r[(metodo, caminho)]
        if isinstance(x, Exception):
            raise x
        return x

    async def pendente(_conn, *a, **k):
        pend.append(a)

    class Sessao:
        async def __aenter__(self):
            return object()

        async def __aexit__(self, *_a):
            return False
    monkeypatch.setattr(datacore, "chamar_nota", chamar)
    monkeypatch.setattr(acoes, "criar_pendente", pendente)
    monkeypatch.setattr("app.database.sessao", lambda **_k: Sessao())
    monkeypatch.setattr(settings, "NOTAS_GUARDI_BOTS", "ana-bot, x-bot")
    return reqs, pend, r


def preparar(args=ARGS, bot="ana-bot"):
    return asyncio.run(mcp_bot._datacore(bot, "datacore_nota_preparar", dict(args), dict(CTX), object()))


def executar(acao, payload):
    return asyncio.run(acoes.EXECUTORES[("datacore", acao)]("ana@hs.test", "ana-bot", payload, dono=CTX["dono"]))


# ---------------------------------------------------------------------- desligado

def test_desligado_nem_lista_nem_executa(cena, monkeypatch):
    reqs, pend, _ = cena
    assert set(ng.FERRAMENTAS) <= {f["name"] for f in ng.visiveis(mcp_bot.FERRAMENTAS, "ana-bot")}
    for bots in ("", "x-bot"):
        monkeypatch.setattr(settings, "NOTAS_GUARDI_BOTS", bots)
        nomes = {f["name"] for f in ng.visiveis(mcp_bot.FERRAMENTAS, "ana-bot")}
        assert not nomes & set(ng.FERRAMENTAS) and "datacore_consultar" in nomes
        with pytest.raises(mcp_bot._Recusa):
            preparar()
    assert reqs == [] and pend == []


def test_nasce_desligado():
    assert type(settings).model_fields["NOTAS_GUARDI_BOTS"].default == ""


# ---------------------------------------------------------------------- 1º cartão

def test_preparar_so_pede_a_previa_e_mostra_o_cartao(cena):
    reqs, pend, r = cena
    r[("POST", "/notas_guardi/previa")] = {"resumo": RESUMO, "avisos": ["Preço diferente."]}
    texto = preparar({**ARGS, "inventado": 1})
    assert [(m, c) for m, c, _ in reqs] == [("POST", "/notas_guardi/previa")]
    assert "inventado" not in reqs[0][2]
    assert "Aguardando Ana" in texto and "Preço diferente." in texto
    _dono, _bot, sistema, acao, payload, resumo = pend[0]
    assert (sistema, acao) == ("datacore", "datacore_nota_criar") and "\n" not in resumo
    # O que a pessoa viu fica preso: preço e natureza não mudam entre o cartão e o clique.
    assert payload["nota"]["natureza"] == "6102"
    assert payload["nota"]["itens"] == [{"produto_id": 10, "quantidade": 2, "valor_unitario": "1000.00"}]
    assert len(payload["pedido"]) == 36


def test_recusa_do_datacore_nao_vira_cartao(cena):
    _, pend, r = cena
    r[("POST", "/notas_guardi/previa")] = datacore.ErroSistema(422, "falta o frete")
    with pytest.raises(datacore.ErroSistema, match="falta o frete"):
        preparar()
    assert pend == []


# ----------------------------------------------------------- confirmar o 1º cartão

PAYLOAD = {"pedido": "p-1", "nota": ARGS, "_exibir": {}}


def test_criar_abre_o_cartao_de_emitir(cena):
    reqs, pend, r = cena
    r[("POST", "/notas_guardi/")] = nota(avisos=["Total diferente."])
    texto = executar("datacore_nota_criar", PAYLOAD)
    assert reqs == [("POST", "/notas_guardi/", {**ARGS, "pedido": "p-1"})]
    assert "nº 10" in texto and "não foi emitida" in texto
    _dono, _bot, _s, acao, payload, _resumo = pend[0]
    assert acao == "datacore_nota_emitir" and (payload["nota"], payload["impressao"]) == (7, "abc")
    assert payload["_exibir"] == {"nota": VISTA, "avisos": ["Total diferente."]}


@pytest.mark.parametrize("estado", ["desconhecido", "falhou", "criando"])
def test_criar_que_nao_deu_certo_e_erro_sem_segundo_cartao(cena, estado):
    _, pend, r = cena
    r[("POST", "/notas_guardi/")] = nota(estado=estado, erro="motivo", nota=None)
    with pytest.raises(datacore.ErroSistema):
        executar("datacore_nota_criar", PAYLOAD)
    assert pend == []


def test_criada_com_impedimento_ou_sem_releitura_nao_oferece_emitir(cena):
    _, pend, r = cena
    r[("POST", "/notas_guardi/")] = nota(impedimentos=["A natureza ficou errada."])
    assert "A natureza ficou errada." in executar("datacore_nota_criar", PAYLOAD)
    r[("POST", "/notas_guardi/")] = nota(nota=None, impressao=None)
    assert "controle 7" in executar("datacore_nota_criar", PAYLOAD)
    assert pend == []


# ------------------------------------------------------------------------- emitir

def test_emitir_leva_so_o_id_e_a_impressao(cena):
    reqs, _, r = cena
    r[("POST", "/notas_guardi/7/emitir")] = nota(estado="emitida", nota={**VISTA, "chave": "9" * 44},
                                                 link="https://exemplo.test/x.pdf")
    texto = executar("datacore_nota_emitir", {"nota": 7, "impressao": "abc", "_exibir": {"nota": {"total": "1"}}})
    assert reqs == [("POST", "/notas_guardi/7/emitir", {"impressao": "abc"})]
    assert "nº 10" in texto and "9" * 44 in texto and "x.pdf" in texto


@pytest.mark.parametrize("estado,trecho", [("rejeitada", "Rejeição 539"), ("desconhecido", "Rejeição 539")])
def test_emitir_que_nao_saiu_e_erro(cena, estado, trecho):
    _, _, r = cena
    r[("POST", "/notas_guardi/7/emitir")] = nota(estado=estado, erro="Rejeição 539")
    with pytest.raises(datacore.ErroSistema, match=trecho):
        executar("datacore_nota_emitir", {"nota": 7, "impressao": "abc"})


# ----------------------------------------------------------------------- situação

def situacao(args):
    return asyncio.run(mcp_bot._datacore("ana-bot", "datacore_nota_situacao", args, dict(CTX), object()))


def test_situacao_pendente_prepara_novo_cartao_so_se_pedirem(cena):
    _, pend, r = cena
    r[("GET", "/notas_guardi/7")] = nota()
    assert "pendente" in situacao({"nota": 7}) and pend == []
    situacao({"nota": 7, "preparar_emissao": True})
    assert pend[0][3] == "datacore_nota_emitir"
    r[("GET", "/notas_guardi/7")] = nota(estado="emitida")
    situacao({"nota": 7, "preparar_emissao": True})
    assert len(pend) == 1


def test_situacao_pede_o_numero_de_controle(cena):
    for ruim in ({}, {"nota": "../x"}, {"nota": True}, {"nota": -1}):
        with pytest.raises(mcp_bot._Recusa):
            situacao(ruim)
    assert cena[0] == []


# ---------------------------------------------------------------- fora do lote

class Conn:
    def __init__(self):
        self.sql = []

    async def execute(self, sql, *a):
        self.sql.append(sql)

    async def fetchrow(self, sql, *a):
        self.sql.append(sql)
        return {"id": "conv-aberta", "media": json.dumps([{"id": "a0"}])}

    async def fetchval(self, sql, *a):
        self.sql.append(sql)
        return "novo"


@pytest.mark.parametrize("acao", ["datacore_nota_criar", "datacore_nota_emitir"])
def test_nota_nunca_entra_no_lote(acao):
    """Uma nota, um clique: num cartão de várias ações ela sairia junto sem ser lida."""
    c = Conn()
    asyncio.run(acoes.criar_pendente(c, CTX["dono"], "ana-bot", "datacore", acao, {}, "r"))
    assert not any("UPDATE public.conversations" in s for s in c.sql)
    assert any("INSERT INTO public.conversations" in s for s in c.sql)


def test_outra_acao_nao_entra_no_cartao_da_nota():
    assert "x.sistema = 'datacore'" in acoes.SQL_LOTE_ABERTO
    assert {s for s, _ in acoes.SOZINHAS} == {"datacore"}


def test_decidir_lote_recusa_nota(monkeypatch):
    from fastapi import HTTPException

    from app.routers import acoes as rota

    async def ler(_ids, _u):
        return {"itens": [{"id": "a", "sistema": "datacore", "acao": "datacore_nota_emitir"}]}
    monkeypatch.setattr(rota, "_ler_lote", ler)
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.decidir_lote(rota.DecisaoDoLote(confirmar=["a"]), None))
    assert e.value.status_code == 422


# ---------------------------------------------------------------- cliente HTTP

def test_chamar_nota_mostra_o_motivo_do_datacore(monkeypatch):
    """O 403 e o 422 daqui explicam o que falta; a mensagem genérica esconderia."""
    monkeypatch.setattr("app.sistemas.taskhs.token_e_jti", lambda *_a: ("t", "j"))
    monkeypatch.setattr(datacore, "_transporte", httpx.MockTransport(
        lambda req: httpx.Response(403, json={"detail": "Seu login ainda não foi liberado"})))
    with pytest.raises(datacore.ErroSistema, match="ainda não foi liberado"):
        asyncio.run(datacore.chamar_nota("a@hs.test", "ana-bot", "POST", "/notas_guardi/previa", json={}))
