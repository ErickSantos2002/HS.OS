"""'Não precisa' logo depois do cartão cancela o cartão (#2887, PK-31).

⚠️ O que custou: a pessoa recusava por escrito, o Guardi entendia, e o cartão
seguia com "Confirmar" aceso por 24 h — um toque sem querer executava o que já
tinha sido recusado. Decisão de 23/11/2026: só a RECUSA vale por texto; a
confirmação continua sendo o clique.
"""
import asyncio

import pytest

from app import recusa_escrita as r


@pytest.mark.parametrize("texto", [
    "não precisa", "Nao precisa mais!", "não", "Não, obrigado.", "cancela", "pode cancelar 👍",
    "deixa pra lá", "não quero", "Descarta o cartão", "não precisa, valeu",
])
def test_recusa_clara(texto):
    assert r.eh_recusa(texto, "Montei a tarefa — só falta confirmar no cartão.")


@pytest.mark.parametrize("texto", [
    "não precisa de prazo, mas troca o título", "sim", "pode fazer", "cancela o segundo",
    "agora não", "não entendi", "não precisa colocar o Welton", "", "ok",
])
def test_o_que_nao_e_recusa_do_cartao_inteiro_fica_de_fora(texto):
    """Só a frase INTEIRA vale: ajuste no cartão é conversa para o agente."""
    assert not r.eh_recusa(texto, "Montei a tarefa.")


def test_nao_a_uma_oferta_a_mais_nao_cancela_o_que_foi_pedido():
    """O Guardi prepara o cartão e oferece mais uma coisa: o 'não' é da oferta."""
    oferta = "Preparei a tarefa no cartão. Quer que eu também comente nela?"
    assert not r.eh_recusa("não precisa", oferta)
    assert not r.eh_recusa("não", oferta)
    assert r.eh_recusa("cancela o cartão", oferta)          # aqui não há dúvida


def test_pergunta_sobre_o_proprio_cartao_cancela():
    assert r.eh_recusa("não precisa", "Montei o chamado. Quer que eu abra?")


class Conn:
    def __init__(self, ids, fala="Montei a tarefa."):
        self.ids, self.fala, self.sql = ids, fala, []

    async def fetch(self, sql, *a):
        self.sql.append((sql, a))
        return [{"id": i} for i in self.ids]

    async def fetchval(self, sql, *a):
        self.sql.append((sql, a))
        return self.fala

    async def __aenter__(self):
        return self

    async def __aexit__(self, *a):
        return False


def _cancelar(monkeypatch, conn, texto="não precisa"):
    monkeypatch.setattr(r, "sessao", lambda **k: conn)
    return asyncio.run(r.cancelar_por_recusa("u-1", "erick-bot", "m-1", texto))


def test_cancela_e_devolve_os_ids(monkeypatch):
    conn = Conn(["a1", "a2"])
    assert _cancelar(monkeypatch, conn) == ["a1", "a2"]
    sql, args = conn.sql[-1]
    assert args == ("u-1", "erick-bot", "m-1")
    # Só pendente, do dono, da última fala do agente, e nunca o par Recusar|Aprovar.
    for trecho in ("status = 'pendente'", "par_id IS NULL", "a.user_id = $1::uuid", "'cancelada'"):
        assert trecho in sql


def test_mensagem_comum_nem_consulta_o_banco(monkeypatch):
    conn = Conn(["a1"])
    assert _cancelar(monkeypatch, conn, "cria outra tarefa") == []
    assert conn.sql == []


def test_banco_fora_nao_impede_a_mensagem(monkeypatch):
    def quebra(**k):
        raise RuntimeError("banco fora")
    monkeypatch.setattr(r, "sessao", quebra)
    assert asyncio.run(r.cancelar_por_recusa("u", "b", "m", "não precisa")) == []
