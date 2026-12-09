"""E-mail como item do Plano de envio (spec 2026-12-09-nina-plano-de-envio).

O preparar e o enviar saíram do `mcp_email`/rota para `app/email/rascunho.py`,
para o plano usar o MESMO caminho: assinatura do Nicholson, rascunho no
Outlook dele, hash do rascunho relido. Cada teste aqui é um jeito de o cartão
mostrar uma coisa e a caixa do CEO mandar outra.
"""
import asyncio

import pytest

from app.email import rascunho as r

DONO = "83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c"
MSG = {"subject": "Rastreamento", "body": {"content": "Oi"},
       "toRecipients": [{"emailAddress": {"address": "ellen@hs.com"}}], "ccRecipients": []}


class Conn:
    def __init__(self, hash_gravado=None):
        self.execs, self.pend = [], {"id": "p1", "user_id": DONO, "caixa_de": "nich@hs.com",
                                     "graph_id": "g1", "status": "pendente", "hash": hash_gravado}

    async def fetchval(self, sql, *a):
        if "INSERT INTO public.email_pendentes" in sql:
            return "p1"
        if "INSERT INTO public.conversations" in sql:
            return "c1"
        raise AssertionError(sql)

    async def fetchrow(self, sql, *a):
        if "FROM public.email_pendentes" in sql:
            return self.pend
        raise AssertionError(sql)

    async def execute(self, sql, *a):
        self.execs.append((sql, a))


@pytest.fixture
def graph(monkeypatch):
    chamadas = {"enviar": 0, "apagar": 0}

    async def criar(*a, **k):
        return "g1"

    async def ler(*a, **k):
        return MSG

    async def anexos(*a, **k):
        return []

    async def enviar(*a, **k):
        chamadas["enviar"] += 1

    async def apagar(*a, **k):
        chamadas["apagar"] += 1
        if chamadas.get("apagar_falha"):
            raise r.graph.ErroGraph(404, "not found")

    async def carregar(*a):
        return {"imagens": []}

    async def token(*a):
        return "tok", "nich@hs.com"

    async def evento(*a, **k):
        return None
    monkeypatch.setattr(r.graph, "criar_rascunho", criar)
    monkeypatch.setattr(r.graph, "ler", ler)
    monkeypatch.setattr(r.graph, "listar_anexos", anexos)
    monkeypatch.setattr(r.graph, "enviar_rascunho", enviar)
    monkeypatch.setattr(r.graph, "apagar", apagar)
    monkeypatch.setattr(r.assinatura, "carregar", carregar)
    monkeypatch.setattr(r.contas, "access_token", token)
    monkeypatch.setattr(r.contas, "evento", evento)
    return chamadas


def test_preparar_sem_cartao_nao_cria_conversa(graph):
    """No plano o cartão é um só; um `email_aprovacao` a mais daria ao
    Nicholson um Enviar avulso para o mesmo e-mail."""
    conn = Conn()
    pend, _, gid = asyncio.run(r.preparar_rascunho(conn, DONO, "nina", "tok", "nich@hs.com", "nich@hs.com",
                                              ["ellen@hs.com"], [], "Rastreamento", "Oi", cartao=False))
    assert pend == "p1" and gid == "g1"
    assert not any("conversations" in s or "conversa_id" in s for s, _ in conn.execs)


def test_enviar_sem_hash_confere_o_gravado(graph):
    """Se alguém mexeu no rascunho no Outlook depois do cartão, o que sai não
    é o que o Nicholson viu: tem de falhar com o motivo e não enviar."""
    conn = Conn(hash_gravado="outro-hash")
    falha = asyncio.run(r.enviar_pendente_por_id(conn, "p1", DONO, None))
    assert falha and "mudou" in falha
    assert graph["enviar"] == 0
    assert not any("status = 'enviado'" in s for s, _ in conn.execs)


def test_enviar_com_hash_certo_envia(graph):
    conn = Conn()
    conn.pend["hash"] = r.hash_rascunho("nich@hs.com", MSG, [])
    assert asyncio.run(r.enviar_pendente_por_id(conn, "p1", DONO, None)) is None
    assert graph["enviar"] == 1
    assert any("status = 'enviado'" in s for s, _ in conn.execs)


def test_descartar_rascunho_ja_apagado_nao_falha(graph):
    """Cancelar o plano depois de o Nicholson apagar o rascunho à mão no
    Outlook não pode estourar — o cancelamento é dele, o rascunho já foi."""
    graph["apagar_falha"] = True
    conn = Conn()
    asyncio.run(r.descartar_pendente_por_id(conn, "p1", DONO))
    assert any("descartado" in s for s, _ in conn.execs)


def test_gravacao_que_falha_apaga_o_rascunho_do_outlook(graph):
    """O rascunho já está no Outlook quando o INSERT roda. Se o INSERT falha,
    nada no banco aponta para ele: ou é apagado aqui, pelo Graph, ou fica
    órfão na pasta Rascunhos de quem pediu — no plano, a do CEO (revisão, 09/12)."""
    class Quebra(Conn):
        async def fetchval(self, sql, *a):
            if "INSERT INTO public.email_pendentes" in sql:
                raise RuntimeError("violates not-null constraint")
            return await super().fetchval(sql, *a)
    with pytest.raises(RuntimeError):
        asyncio.run(r.preparar_rascunho(Quebra(), DONO, "nina", "tok", "nich@hs.com", "nich@hs.com",
                                        ["ellen@hs.com"], [], "A", "B", cartao=False))
    assert graph["apagar"] == 1
