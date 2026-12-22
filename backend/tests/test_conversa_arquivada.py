"""Agente sem uso por 30 dias recusava a mensagem.

O OpenClaw 2026.10.34 arquiva conversa parada há 30 dias
(`archiveReason: "age-retention"`) e passa a recusar o `chat.send` com "is
archived. Restore it before starting new work". Em 21/12/2026 o CEO escreveu
quatro vezes ao `flow` e só conseguiu depois de abrir uma conversa nova — o que
apaga a memória que o agente tinha.
"""
import asyncio

import pytest

from app.gateway import client

CHAVE = "agent:flow:hsos-83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c"
ARQUIVADA = f'Session "{CHAVE}" is archived. Restore it before starting new work.'
ENVIO = {"agentId": "flow", "sessionKey": CHAVE, "message": "oi", "idempotencyKey": "r1"}


def _cliente(monkeypatch, *, recusas=1, erro=ARQUIVADA, falha_no_restauro=False):
    c = client.ClienteGateway("ws://x", "t")
    chamadas, restam = [], [recusas]

    async def falso(metodo, params):
        chamadas.append((metodo, params))
        if metodo == "chat.send" and restam[0]:
            restam[0] -= 1
            raise client.ErroGateway(erro)
        if metodo == "sessions.describe":
            return {"session": {"sessionId": "sid-1", "archived": True}}
        if metodo == "sessions.patch" and falha_no_restauro:
            raise client.ErroGateway("sessions.patch recusado")
        return {"runId": "r1"}

    monkeypatch.setattr(c, "_chamar", falso)
    return c, chamadas


def test_restaura_a_conversa_e_manda_de_novo(monkeypatch):
    c, chamadas = _cliente(monkeypatch)
    assert asyncio.run(c.chamar("chat.send", ENVIO)) == {"runId": "r1"}
    assert [m for m, _ in chamadas] == [
        "chat.send", "sessions.describe", "sessions.patch", "chat.send"]
    # Só a marca de arquivada: qualquer outro campo no patch mudaria a conversa.
    assert chamadas[2][1] == {"key": CHAVE, "agentId": "flow",
                              "expectedSessionId": "sid-1", "archived": False}
    assert chamadas[3][1] == ENVIO


def test_tenta_uma_vez_so(monkeypatch):
    c, chamadas = _cliente(monkeypatch, recusas=9)
    with pytest.raises(client.ErroGateway, match="is archived"):
        asyncio.run(c.chamar("chat.send", ENVIO))
    assert len(chamadas) == 4


def test_restauro_que_falha_devolve_o_motivo_original(monkeypatch):
    c, _ = _cliente(monkeypatch, falha_no_restauro=True)
    with pytest.raises(client.ErroGateway, match="is archived"):
        asyncio.run(c.chamar("chat.send", ENVIO))


def test_outro_erro_nao_mexe_na_conversa(monkeypatch):
    c, chamadas = _cliente(monkeypatch, erro="overloaded")
    with pytest.raises(client.ErroGateway, match="overloaded"):
        asyncio.run(c.chamar("chat.send", ENVIO))
    assert len(chamadas) == 1
