"""A leitura que entupia o túnel da API com o gateway (cartão #2973).

De 16 a 18/12/2026 a API falhou ~10 handshakes por hora, dia e noite, e a lista
de agentes sumia da tela. O `config.get` devolve 12,7 MB (seis cópias da config)
e a Vigia o chamava a cada 10 min, nos dois workers, para ler UM número. Com a
rota lenta ele estourava os 30 s; a conexão abandonada continuava aberta, com o
resto da resposta na fila do túnel, e a reconexão esperava atrás dela.
"""
import asyncio
import json
import logging

import pytest

from app import vigia_sessoes as v
from app.gateway import client as gc


class _Relogio:
    def __init__(self):
        self.agora = 1_000.0

    def __call__(self):
        return self.agora


class _ClienteConfig:
    """`respostas`: um número (o reserveTokens), None (config sem ele) ou um erro."""

    def __init__(self, *respostas):
        self.respostas = list(respostas)
        self.idas = 0

    async def chamar(self, metodo, params=None):
        assert metodo == "config.get"
        self.idas += 1
        r = self.respostas.pop(0)
        if isinstance(r, Exception):
            raise r
        comp = {} if r is None else {"reserveTokens": r}
        return {"config": {"agents": {"defaults": {"compaction": comp}}}}


@pytest.fixture
def relogio(monkeypatch):
    r = _Relogio()
    monkeypatch.setattr(v, "_agora", r)
    monkeypatch.setattr(v, "_reserva_guardada", None)
    monkeypatch.setattr(v, "_reserva_reler_em", 0.0)
    return r


def _ler(cliente):
    return asyncio.run(v._reserva(cliente))


def test_reserva_nao_baixa_a_config_a_cada_ronda(relogio):
    c = _ClienteConfig(30_000)
    assert _ler(c) == 30_000
    relogio.agora += v._RESERVA_TTL - 1
    assert _ler(c) == 30_000
    assert c.idas == 1


def test_reserva_e_relida_depois_do_prazo(relogio):
    c = _ClienteConfig(30_000, 40_000)
    _ler(c)
    relogio.agora += v._RESERVA_TTL + 1
    assert _ler(c) == 40_000


def test_falha_usa_a_ultima_lida_e_nao_insiste_a_cada_ronda(relogio):
    """Insistir a cada 10 min com a rota lenta é o que mantinha o túnel cheio."""
    c = _ClienteConfig(30_000, gc.ErroGateway("fora"), 40_000)
    _ler(c)
    relogio.agora += v._RESERVA_TTL + 1
    assert _ler(c) == 30_000
    relogio.agora += v._RESERVA_ESPERA_APOS_FALHA - 1
    assert _ler(c) == 30_000
    assert c.idas == 2
    relogio.agora += 2
    assert _ler(c) == 40_000


def test_falha_sem_leitura_anterior_usa_o_padrao(relogio):
    assert _ler(_ClienteConfig(gc.ErroGateway("fora"))) == v._RESERVA_PADRAO


def test_config_sem_o_campo_usa_o_padrao_e_tambem_espera(relogio):
    c = _ClienteConfig(None)
    assert _ler(c) == v._RESERVA_PADRAO
    assert _ler(c) == v._RESERVA_PADRAO
    assert c.idas == 1


class _Transporte:
    abortado = False

    def abort(self):
        self.abortado = True


class _WS:
    """Socket aberto. `eco=False` nunca responde (a resposta presa no túnel)."""

    def __init__(self, eco=True, atraso=0.0):
        self.state = type("S", (), {"name": "OPEN"})()
        self.transport = _Transporte()
        self.eco, self.atraso, self.pedido = eco, atraso, None

    async def send(self, texto):
        self.pedido = json.loads(texto)

    async def recv(self):
        if not self.eco:
            await asyncio.sleep(60)
        await asyncio.sleep(self.atraso)
        return json.dumps({"type": "res", "id": self.pedido["id"], "ok": True, "payload": {"x": 1}})


def test_timeout_derruba_a_conexao_abandonada(monkeypatch):
    monkeypatch.setattr(gc, "TIMEOUT_RPC", 0.02)
    c = gc.ClienteGateway("http://gw", "t")
    presa, nova = _WS(eco=False), _WS()
    fila = [presa, nova]

    async def garantir():
        if c._ws is None:
            c._ws = fila.pop(0)

    monkeypatch.setattr(c, "_garantir_conexao", garantir)
    assert asyncio.run(c.chamar("config.get")) == {"x": 1}
    assert presa.transport.abortado, "a conexão presa segue ocupando o túnel"
    assert not nova.transport.abortado


def test_resposta_lenta_fica_no_log_com_metodo_e_tamanho(monkeypatch, caplog):
    """Sem isto ninguém soube dizer a vazão do túnel em 16–18/12."""
    monkeypatch.setattr(gc, "LENTA_S", 0.01)
    c = gc.ClienteGateway("http://gw", "t")
    c._ws = _WS(atraso=0.03)
    with caplog.at_level(logging.WARNING, logger=gc.logger.name):
        asyncio.run(c.chamar("config.get"))
    assert any("config.get" in m and "kB" in m for m in caplog.messages)


def test_resposta_rapida_nao_suja_o_log(caplog):
    c = gc.ClienteGateway("http://gw", "t")
    c._ws = _WS()
    with caplog.at_level(logging.WARNING, logger=gc.logger.name):
        asyncio.run(c.chamar("agents.list"))
    assert not caplog.messages
