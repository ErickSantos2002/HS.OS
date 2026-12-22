"""Cartão de lote (PK-51, #2832): várias ações do mesmo pedido, uma confirmação.

O que custou: em 60 dias, 10 pedidos geraram de 3 a 24 cartões, um toque para
cada. O que se tranca: juntar só o que é do MESMO pedido; cada ação segue
conferida sozinha (dono, validade, payload gravado); a falha de uma não some
com o resultado das outras nem impede as seguintes.
"""
import asyncio
import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app import acoes
from app.dependencies import Usuario
from app.routers import acoes as rota
from app.sistemas.taskhs import ErroSistema

ERICK = Usuario("u-erick", "ti@healthsafetytech.com", "administrador")
OUTRO = Usuario("u-outro", "x@healthsafetytech.com", "administrador")


# --- juntar -----------------------------------------------------------------

class _Conn:
    def __init__(self, aberto=None):
        self.aberto, self.chamadas = aberto, []

    async def fetchrow(self, sql, *args):
        self.chamadas.append((sql, args))
        return self.aberto

    async def fetchval(self, sql, *args):
        self.chamadas.append((sql, args))
        return "conv-nova" if "public.conversations" in sql else "a-nova"

    async def execute(self, sql, *args):
        self.chamadas.append((sql, args))

    def achar(self, trecho):
        return [(s, a) for s, a in self.chamadas if trecho in s]


def _criar(conn, **k):
    return asyncio.run(acoes.criar_pendente(conn, "u", "u-bot", "taskhs", "comentar",
                                            {"texto": "x"}, "Comentar em B", **k))


def _item(i):
    return {"type": "acao_aprovacao", "id": f"a{i}", "name": f"Ação {i}", "mimeType": "", "base64": ""}


def test_segundo_cartao_do_pedido_entra_na_mesma_mensagem():
    conn = _Conn({"id": "conv-1", "media": json.dumps([_item(1)])})
    assert _criar(conn) == "a-nova"
    assert not conn.achar("INSERT INTO public.conversations")
    (_sql, args), = conn.achar("UPDATE public.conversations")
    media = json.loads(next(a for a in args if str(a).startswith("[")))
    assert [m["id"] for m in media] == ["a1", "a-nova"]
    assert "🔔 Aguardando sua confirmação: 2 ações" in args
    (_sql, args), = conn.achar("SET conversa_id")
    assert args == ("a-nova", "conv-1")


def test_primeiro_cartao_abre_mensagem_propria():
    conn = _Conn(None)
    _criar(conn)
    assert conn.achar("INSERT INTO public.conversations") and not conn.achar("UPDATE public.conversations")


def test_trava_antes_de_procurar_o_lote():
    """O gateway chama ferramentas em paralelo: sem a trava, duas transações não
    veem uma à outra e cada uma abre a sua mensagem."""
    conn = _Conn(None)
    _criar(conn)
    sqls = [s for s, _ in conn.chamadas]
    trava = next(i for i, s in enumerate(sqls) if "pg_advisory_xact_lock" in s)
    procura = next(i for i, s in enumerate(sqls) if s == acoes.SQL_LOTE_ABERTO)
    assert trava < procura < next(i for i, s in enumerate(sqls) if "INSERT INTO public.acoes_pendentes" in s)


@pytest.mark.parametrize("k", [{"silencioso": True}, {"criado_em": datetime.now(timezone.utc)}])
def test_cartao_silencioso_ou_com_hora_marcada_nao_junta(k):
    conn = _Conn({"id": "conv-1", "media": json.dumps([_item(1)])})
    _criar(conn, **k)
    assert conn.achar("INSERT INTO public.conversations") and not conn.achar("UPDATE public.conversations")


def test_no_teto_abre_outro_cartao():
    conn = _Conn({"id": "conv-1", "media": json.dumps([_item(i) for i in range(acoes.TETO_LOTE)])})
    _criar(conn)
    assert conn.achar("INSERT INTO public.conversations") and not conn.achar("UPDATE public.conversations")


# --- decidir ----------------------------------------------------------------

def _acao(i, **k):
    return {"id": i, "user_id": "u-erick", "agent_id": "erick-bot", "sistema": "taskhs", "acao": "comentar",
            "payload": {"n": i}, "resumo": f"Ação {i}", "status": "pendente", "erro": None, "resultado": None,
            "criado_em": datetime.now(timezone.utc), "email": "ti@healthsafetytech.com", "par_id": None, **k}


class _Banco:
    def __init__(self, *linhas):
        self.linhas = {a["id"]: a for a in linhas}

    async def fetchrow(self, sql, aid, uid):
        a = self.linhas.get(aid)
        return dict(a) if a and a["user_id"] == uid else None

    async def execute(self, sql, aid, *resto):
        for st in ("feita", "cancelada", "vencida", "erro"):
            if f"status = '{st}'" in sql and self.linhas[aid]["status"] == "pendente":
                extra = {"feita": "resultado", "erro": "erro"}.get(st)
                self.linhas[aid] |= {"status": st, **({extra: resto[0]} if extra else {})}

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


@pytest.fixture
def amb(monkeypatch):
    estado = {"banco": _Banco(*(_acao(i) for i in ("a", "b", "c"))), "exec": []}
    monkeypatch.setattr(rota, "sessao", lambda **k: estado["banco"])

    async def executor(email, bot, payload, dono=None):
        estado["exec"].append(payload["n"])
        if payload["n"] == estado.get("falha"):
            raise ErroSistema(403, "o TaskHS não deixa")
        return f"feito {payload['n']}"
    monkeypatch.setitem(acoes.EXECUTORES, ("taskhs", "comentar"), executor)
    return estado


def _decidir(confirmar=(), cancelar=(), quem=ERICK):
    return asyncio.run(rota.decidir_lote(rota.DecisaoDoLote(confirmar=list(confirmar), cancelar=list(cancelar)), quem))


def test_confirma_na_ordem_e_cancela_as_desmarcadas(amb):
    r = _decidir(["c", "a"], ["b"])
    assert amb["exec"] == ["c", "a"]
    assert {i["id"]: i["status"] for i in r["itens"]} == {"c": "feita", "a": "feita", "b": "cancelada"}
    assert r["itens"][0]["resultado"] == "feito c"


def test_falha_de_uma_nao_impede_as_outras(amb):
    amb["falha"] = "a"
    r = _decidir(["a", "b", "c"])
    assert amb["exec"] == ["a", "b", "c"]
    assert [(i["status"], i["erro"]) for i in r["itens"]] == [
        ("erro", "o TaskHS não deixa"), ("feita", None), ("feita", None)]


def test_acao_de_outra_pessoa_derruba_tudo_antes_de_executar(amb):
    amb["banco"].linhas["b"]["user_id"] = "u-outro"
    with pytest.raises(HTTPException) as e:
        _decidir(["a", "b"])
    assert e.value.status_code == 404 and amb["exec"] == []


def test_ja_decidida_ou_vencida_nao_roda_de_novo(amb):
    amb["banco"].linhas["a"]["status"] = "feita"
    amb["banco"].linhas["b"]["criado_em"] -= timedelta(hours=25)
    r = _decidir(["a", "b", "c"])
    assert amb["exec"] == ["c"]
    assert [i["status"] for i in r["itens"]] == ["feita", "vencida", "feita"]


def test_id_repetido_roda_uma_vez(amb):
    _decidir(["a", "a"])
    assert amb["exec"] == ["a"]


@pytest.mark.parametrize("conf,canc", [([], []), (["a"], ["a"]), ([str(i) for i in range(31)], [])])
def test_pedido_vazio_contraditorio_ou_acima_do_teto(amb, conf, canc):
    with pytest.raises(HTTPException) as e:
        _decidir(conf, canc)
    assert e.value.status_code == 422 and amb["exec"] == []


def test_ver_lote_devolve_na_ordem_pedida(amb):
    r = asyncio.run(rota.ver_lote("b,a", ERICK))
    assert [i["id"] for i in r["itens"]] == ["b", "a"]


def test_rota_do_lote_vem_antes_da_rota_do_id():
    """`/acoes/{acao_id}` declarada antes engoliria `/acoes/lote` como se fosse um id."""
    gets = [r.path for r in rota.router.routes if "GET" in r.methods]
    assert gets.index("/acoes/lote") < gets.index("/acoes/{acao_id}")
