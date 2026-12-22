"""O Guardi acompanha a conta da pessoa (PK-15, cartão #2806, 22/12/2026).

Desativar a conta barrava o login e deixava o Guardi vivo no gateway: em
23/11/2026 um colaborador saiu e o bot seguia lá um mês depois, com a memória
e as ferramentas. Decisão do Erick (23/11): desativar desliga o Guardi e o
workspace fica guardado.

⚠️ `agents.delete` do OpenClaw apaga os arquivos POR PADRÃO (`deleteFiles ??
true`, lido no `dist/` da 2026.10.34). Sem o `false` explícito, "desligar"
seria perder a memória do Guardi.
"""
import asyncio
from types import SimpleNamespace

import pytest

from app import guardi_ciclo as gc
from app.gateway.client import ErroGateway


class Gateway:
    def __init__(self, erro=None, vivos=("nina",)):
        self.erro, self.vivos, self.chamadas = erro, vivos, []

    async def chamar(self, metodo, params=None):
        self.chamadas.append((metodo, params))
        if metodo == "agents.delete" and self.erro:
            raise ErroGateway(self.erro)
        if metodo == "agents.list":
            return {"agents": [{"id": v} for v in self.vivos]}
        return {"ok": True}


class Conn:
    def __init__(self, bot):
        self.bot, self.escritas = bot, []

    async def fetchrow(self, sql, *a):
        return self.bot

    async def execute(self, sql, *a):
        self.escritas.append((" ".join(sql.split()), a))


@pytest.fixture
def cena(monkeypatch):
    s = SimpleNamespace(gw=Gateway(), conn=Conn({"agent_id": "ana-bot", "status": "active"}))

    class _Sessao:
        async def __aenter__(self):
            return s.conn

        async def __aexit__(self, *a):
            return False

    async def carregar():
        return SimpleNamespace(url="ws://x", token="t", configurado=True)

    monkeypatch.setattr(gc, "sessao", lambda **k: _Sessao())
    monkeypatch.setattr(gc.cfg, "carregar", carregar)
    monkeypatch.setattr(gc, "obter_cliente", lambda *a: s.gw)
    return s


def test_desligar_tira_do_gateway_e_guarda_os_arquivos(cena):
    assert asyncio.run(gc.desligar("u1")) is None
    assert cena.gw.chamadas == [("agents.delete", {"agentId": "ana-bot", "deleteFiles": False})]
    assert "status = 'inactive'" in cena.conn.escritas[0][0]


def test_quem_nao_tem_guardi_nao_chama_o_gateway(cena):
    cena.conn.bot = None
    assert asyncio.run(gc.desligar("u1")) is None and cena.gw.chamadas == []


def test_gateway_fora_vira_aviso_e_o_banco_nao_mente(cena):
    """Marcar `inactive` com o Guardi vivo esconderia o problema da tela."""
    cena.gw = Gateway(erro="Connection refused", vivos=("nina", "ana-bot"))
    aviso = asyncio.run(gc.desligar("u1"))
    assert "ana-bot" in aviso and cena.conn.escritas == []


def test_erro_depois_de_gravar_conta_como_desligado(cena):
    """O gateway recarrega ao gravar a config e derruba o socket: erro de
    conexão não quer dizer que não gravou."""
    cena.gw = Gateway(erro="conexão perdida", vivos=("nina",))
    assert asyncio.run(gc.desligar("u1")) is None and cena.conn.escritas


def test_lista_vazia_nao_prova_que_saiu(cena):
    cena.gw = Gateway(erro="timeout", vivos=())
    assert asyncio.run(gc.desligar("u1")) and cena.conn.escritas == []


def test_religar_so_mexe_no_guardi_desligado(cena, monkeypatch):
    feitos = []

    async def criar_bot(uid, deps=None):
        feitos.append(uid)
        return {"agent_id": "ana-bot", "resultado": "criado", "motivo": None}

    monkeypatch.setattr("app.routers.bots_pessoais.criar_bot", criar_bot)
    assert asyncio.run(gc.religar("u1")) is None and feitos == []
    cena.conn.bot = {"agent_id": "ana-bot", "status": "inactive"}
    assert asyncio.run(gc.religar("u1")) is None and feitos == ["u1"]


def test_religar_que_falha_avisa(cena, monkeypatch):
    async def criar_bot(uid, deps=None):
        return {"agent_id": "ana-bot", "resultado": "falhou", "motivo": "rate limit"}

    monkeypatch.setattr("app.routers.bots_pessoais.criar_bot", criar_bot)
    cena.conn.bot = {"agent_id": "ana-bot", "status": "inactive"}
    assert "rate limit" in asyncio.run(gc.religar("u1"))


def test_inativo_so_no_banco_tambem_sai_do_gateway(cena):
    """A ficha do agente grava `inactive` sem tocar no gateway."""
    cena.conn.bot = {"agent_id": "ana-bot", "status": "inactive"}
    assert asyncio.run(gc.desligar("u1")) is None
    assert cena.gw.chamadas[0][0] == "agents.delete"
