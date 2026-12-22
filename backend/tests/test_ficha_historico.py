"""Histórico e proposta da ficha do agente (#2886).

A ficha estava no ar havia duas semanas com ZERO agentes preenchidos: escrever
do nada dá trabalho, e ninguém sabia quem mudou o quê num agente que a empresa
inteira usa.
"""
import asyncio
import uuid

import asyncpg
import pytest
from fastapi import HTTPException

from app import ficha_agente as fa
from app.dependencies import Usuario
from app.gateway.client import ErroGateway
from app.routers import ficha as rota
from app.routers.agents import PerfilAgentePatch

ADMIN = Usuario("11111111-1111-1111-1111-111111111111", "ti@healthsafetytech.com", "administrador")


def test_so_o_que_mudou_entra_no_historico():
    antes = {"quando_chamar": None, "responsabilidades": ["a"], "name": "Flow", "allowed_user_ids": []}
    u = uuid.uuid4()
    depois = {"quando_chamar": "prazo", "responsabilidades": ["a"], "name": "Flow",
              "allowed_user_ids": [u], "tts_voice_id": "x"}
    assert fa.mudancas(antes, depois) == [
        ("quando_chamar", None, "prazo"), ("allowed_user_ids", [], [str(u)])]


def test_vazio_e_nulo_sao_a_mesma_coisa():
    """A tela manda null onde o banco tem '' — isso não é mudança."""
    assert fa.mudancas({"quando_chamar": "", "responsabilidades": []},
                       {"quando_chamar": None, "responsabilidades": None}) == []


class Conn:
    def __init__(self, falha=None):
        self.falha, self.gravou = falha, []

    def transaction(self):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False

    async def execute(self, sql, *a):
        if self.falha:
            raise self.falha
        self.gravou.append(a)


def test_sem_a_migracao_a_ficha_ainda_salva():
    """Código no ar antes da 060 não pode impedir ninguém de editar agente."""
    c = Conn(asyncpg.UndefinedTableError("não existe"))
    asyncio.run(fa.registrar(c, "flow", ADMIN.id, {"name": "a"}, {"name": "b"}, False))


def test_marca_o_que_veio_da_proposta():
    c = Conn()
    asyncio.run(fa.registrar(c, "flow", ADMIN.id, {"name": "a"}, {"name": "b"}, True))
    assert c.gravou == [("flow", ADMIN.id, "proposta", "name", '"a"', '"b"')]


def test_da_proposta_nao_vira_coluna():
    assert "da_proposta" in PerfilAgentePatch(da_proposta=True).model_dump(exclude_unset=True)
    import inspect
    from app.routers import agents
    assert 'campos.pop("da_proposta"' in inspect.getsource(agents.atualizar)


def test_le_a_proposta_mesmo_com_texto_em_volta():
    p = fa.ler_proposta('Claro!\n```json\n{"responsabilidades": ["Prazos", " ", 3], '
                        '"quando_chamar": "' + "x" * 3000 + '", "extra": 1}\n```')
    assert p["responsabilidades"] == ["Prazos"] and len(p["quando_chamar"]) == 2000
    assert p["quando_nao_chamar"] is None and "extra" not in p


@pytest.mark.parametrize("texto", ["", "não sei", "{quebrado", "[]", "{}"])
def test_resposta_que_nao_e_proposta(texto):
    assert fa.ler_proposta(texto) is None


class Gw:
    def __init__(self, espera="ok", texto='{"responsabilidades": ["Prazos"]}'):
        self.espera, self.texto, self.chamadas = espera, texto, []

    async def chamar(self, metodo, params=None):
        self.chamadas.append((metodo, params))
        if metodo == "agent.wait":
            return {"status": self.espera}
        if metodo == "chat.history":
            return {"messages": [{"role": "assistant", "content": self.texto, "__openclaw": {"seq": 2}}]}
        return {}


@pytest.fixture
def gw(monkeypatch):
    g = Gw()

    async def clientes():
        return g, g
    monkeypatch.setattr(rota, "_clientes", clientes)
    monkeypatch.setattr(rota, "_texto_da_resposta", lambda m, corte: m[0]["content"])

    async def existe(agent_id):
        return "flow"
    monkeypatch.setattr(rota, "_no_gateway", existe)
    return g


def test_pedir_usa_sessao_propria(gw):
    """Na conversa de alguém, o pedido apareceria como mensagem da pessoa."""
    r = asyncio.run(rota.pedir_proposta("flow", ADMIN))
    metodo, p = gw.chamadas[0]
    assert metodo == "chat.send" and p["agentId"] == "flow"
    assert p["sessionKey"] == f"agent:flow:ficha-{r['pedido']}"


def test_pronta_devolve_e_apaga_a_sessao(gw):
    pid = str(uuid.uuid4())
    r = asyncio.run(rota.ver_proposta("flow", pid, ADMIN))
    assert r["status"] == "pronta" and r["proposta"]["responsabilidades"] == ["Prazos"]
    assert ("sessions.delete", {"key": f"agent:flow:ficha-{pid}"}) in gw.chamadas


def test_ainda_escrevendo_nao_apaga(gw):
    gw.espera = "timeout"
    r = asyncio.run(rota.ver_proposta("flow", str(uuid.uuid4()), ADMIN))
    assert r["status"] == "executando" and all(m != "sessions.delete" for m, _ in gw.chamadas)


def test_pedido_que_nao_e_uuid_nao_vira_chave_de_sessao(gw):
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.ver_proposta("flow", "main", ADMIN))
    assert e.value.status_code == 404 and gw.chamadas == []


def test_gateway_fora_vira_502(gw, monkeypatch):
    async def cai(*a, **k):
        raise ErroGateway("fora")
    monkeypatch.setattr(gw, "chamar", cai)
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.pedir_proposta("flow", ADMIN))
    assert e.value.status_code == 502


def test_historico_sem_a_migracao_vem_vazio(monkeypatch):
    class C(Conn):
        async def fetch(self, *a):
            raise asyncpg.UndefinedTableError("não existe")
    monkeypatch.setattr(rota, "sessao", lambda **k: C())
    assert asyncio.run(rota.historico("flow", ADMIN)) == []
