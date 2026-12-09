"""Recado pelo Guardi — o clique (preparar, enviar, cancelar, responder).

O banco é simulado por uma conexão que entende os SQL do módulo, para que as
condições que protegem o envio (só o remetente, só uma vez, só em 24 h, só a
quem ainda tem Guardi) sejam exercitadas de verdade, não só lidas.
"""
import asyncio
import json
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app import recados as rc
from app.recados import Pessoa

NICH, ELLEN, ANDRE, ESTRANHO = "u-nich", "u-ellen", "u-andre", "u-x"
AGORA = datetime(2026, 12, 8, 15, 0, tzinfo=timezone.utc)
NOMES = {NICH: "Nicholson Pimentel", ELLEN: "Ellen Souza", ANDRE: "André Costa"}


class Banco:
    def __init__(self, guardis=None):
        self.guardis = dict(guardis if guardis is not None else {ELLEN: "ellen-bot", ANDRE: "andre-bot"})
        self.recados, self.destinos, self.conversas = {}, {}, []
        self.seq = 0

    def _id(self, p):
        self.seq += 1
        return f"{p}-{self.seq}"

    def transaction(self):
        class _T:
            async def __aenter__(s): return None
            async def __aexit__(s, *e): return False
        return _T()

    async def fetchval(self, sql, *a):
        if sql == rc.SQL_PREPARAR:
            agent, rem, dest, assunto, texto, pede, criado = a
            i = self._id("r")
            self.recados[i] = dict(id=i, agent_id=agent, remetente_id=rem, destinatarios=json.loads(dest),
                                   assunto=assunto, texto=texto, pede_resposta=pede, status="pendente",
                                   criado_em=criado, mensagem_id=None)
            return i
        if sql == rc.SQL_CONVERSA:
            agent, user, content, media = a
            i = self._id("m")
            self.conversas.append(dict(id=i, agent_id=agent, user_id=user, content=content,
                                       media=json.loads(media)))
            return i
        if sql == rc.SQL_NOME:
            return NOMES.get(a[0])
        if sql == rc.SQL_GUARDI_ATUAL:
            return self.guardis.get(a[0])
        if sql == rc.SQL_INSERIR_DESTINO:
            rid, dest, guardi = a
            i = self._id("d")
            self.destinos[i] = dict(id=i, recado_id=rid, destinatario_id=dest, guardi_id=guardi,
                                    turno="agendado", resposta=None, volta=None, mensagem_id=None)
            return i
        if sql == rc.SQL_CANCELAR:
            r = self.recados.get(a[0])
            if r and r["remetente_id"] == a[1] and r["status"] == "pendente":
                r["status"] = "cancelado"
                return r["id"]
            return None
        raise AssertionError(sql)

    async def fetchrow(self, sql, *a):
        if sql == rc.SQL_ENVIAR:
            rid, quem, pede, limite = a
            r = self.recados.get(rid)
            if not (r and r["remetente_id"] == quem and r["status"] == "pendente"
                    and r["criado_em"] > limite):
                return None
            r["status"], r["pede_resposta"] = "enviado", pede
            return {k: (json.dumps(v) if k == "destinatarios" else v) for k, v in r.items()}
        if sql == rc.SQL_RESPONDER:
            did, quem, texto = a
            d = self.destinos.get(did)
            r = self.recados.get(d["recado_id"]) if d else None
            if not (d and r and d["destinatario_id"] == quem and d["resposta"] is None
                    and r["pede_resposta"] and r["status"] == "enviado"):
                return None
            d.update(resposta=texto, volta="agendado")
            return {"agent_id": r["agent_id"], "remetente_id": r["remetente_id"], "assunto": r["assunto"]}
        raise AssertionError(sql)

    async def execute(self, sql, *a):
        if sql == rc.SQL_LIGAR_CARTAO:
            self.recados[a[0]]["mensagem_id"] = a[1]
        elif sql == rc.SQL_LIGAR_RECADO:
            self.destinos[a[0]]["mensagem_id"] = a[1]
        else:
            raise AssertionError(sql)
        return "UPDATE 1"


ELLEN_P = Pessoa(ELLEN, "Ellen Souza", "ellen@hs.com", "ellen-bot")
ANDRE_P = Pessoa(ANDRE, "André Costa", "andre@hs.com", "andre-bot")


def _preparar(b, pede=False, quando=AGORA, texto="Linha 1\n\n**Cobrar** a TIC ✅"):
    return asyncio.run(rc.preparar(b, "midas", NICH, [ELLEN_P, ANDRE_P], "TIC Trens", texto, pede, quando))


def test_preparar_poe_o_cartao_na_conversa_de_quem_pediu_e_nao_envia():
    b = Banco()
    rid = _preparar(b)
    [cartao] = b.conversas
    assert cartao["user_id"] == NICH and cartao["agent_id"] == "midas"
    assert cartao["media"][0]["type"] == "recado_aprovacao" and cartao["media"][0]["id"] == rid
    assert b.recados[rid]["mensagem_id"] == cartao["id"]
    assert b.destinos == {}


def test_enviar_so_o_remetente_e_so_uma_vez():
    """Dois cliques (ou dois aparelhos) não podem dar dois recados a cada pessoa."""
    b = Banco()
    rid = _preparar(b)
    assert asyncio.run(rc.enviar(b, rid, ESTRANHO, False, AGORA)) is None
    r = asyncio.run(rc.enviar(b, rid, NICH, False, AGORA))
    assert r == {"enviados": ["Ellen Souza", "André Costa"], "pulados": []}
    assert asyncio.run(rc.enviar(b, rid, NICH, False, AGORA)) is None
    assert len(b.destinos) == 2
    assert len([c for c in b.conversas if c["user_id"] in (ELLEN, ANDRE)]) == 2


def test_enviar_pula_quem_perdeu_o_guardi():
    b = Banco(guardis={ELLEN: "ellen-bot"})
    rid = _preparar(b)
    assert asyncio.run(rc.enviar(b, rid, NICH, False, AGORA)) == {
        "enviados": ["Ellen Souza"], "pulados": ["André Costa"]}
    [d] = b.destinos.values()
    assert d["destinatario_id"] == ELLEN and d["guardi_id"] == "ellen-bot"


def test_cartao_vence_em_24h():
    b = Banco()
    rid = _preparar(b, quando=AGORA - rc.VALIDADE - timedelta(seconds=1))
    assert asyncio.run(rc.enviar(b, rid, NICH, False, AGORA)) is None
    rid2 = _preparar(b, quando=AGORA - rc.VALIDADE + timedelta(minutes=1))
    assert asyncio.run(rc.enviar(b, rid2, NICH, False, AGORA)) is not None


def test_recado_chega_verbatim_com_markdown_na_conversa_do_guardi():
    b = Banco()
    texto = "Linha 1\n\n**Cobrar** a TIC ✅\n- item"
    rid = _preparar(b, texto=texto)
    asyncio.run(rc.enviar(b, rid, NICH, False, AGORA))
    recado = next(c for c in b.conversas if c["user_id"] == ELLEN)
    assert recado["agent_id"] == "ellen-bot"
    assert recado["content"] == rc.texto_recado("Nicholson Pimentel", "midas", "TIC Trens", texto)


def test_botao_responder_so_com_pede_resposta():
    b = Banco()
    rid = _preparar(b, pede=True)
    asyncio.run(rc.enviar(b, rid, NICH, False, AGORA))  # desligou no cartão
    recado = next(c for c in b.conversas if c["user_id"] == ELLEN)
    assert recado["media"] == []
    did = next(d["id"] for d in b.destinos.values() if d["destinatario_id"] == ELLEN)
    assert asyncio.run(rc.responder(b, did, ELLEN, "ok")) is False


def test_responder_so_o_destinatario_uma_vez_e_volta_ao_remetente():
    b = Banco()
    rid = _preparar(b)
    asyncio.run(rc.enviar(b, rid, NICH, True, AGORA))  # ligou no cartão
    recado = next(c for c in b.conversas if c["user_id"] == ELLEN)
    did = recado["media"][0]["id"]
    assert recado["media"][0]["type"] == "recado"
    assert asyncio.run(rc.responder(b, did, ANDRE, "intruso")) is False
    assert asyncio.run(rc.responder(b, did, ELLEN, "Já cobrei.")) is True
    assert asyncio.run(rc.responder(b, did, ELLEN, "de novo")) is False
    volta = b.conversas[-1]
    assert volta["user_id"] == NICH and volta["agent_id"] == "midas"
    assert volta["content"] == rc.texto_volta("Ellen Souza", "TIC Trens", "Já cobrei.")
    assert b.destinos[did]["volta"] == "agendado"


# ── Rotas: 404 para quem não é dono do cartão, 409 para o segundo clique ─────

def _rotas(monkeypatch, b, ver):
    from app.routers import recados as rota

    @asynccontextmanager
    async def falsa(**_):
        yield b
    monkeypatch.setattr(rota, "sessao", falsa)
    # ⚠️ A rota lê o relógio de verdade e o recado nasce em AGORA (08/12 15:00
    # UTC): sem fixar, o teste passou a falhar em 09/12 às 15:00 — o recado
    # "vencia" (24 h) e o envio dava 409. Teste não pode depender do dia.
    monkeypatch.setattr(rota, "_agora", lambda: AGORA)

    async def _ver(conn, rid, quem, agora):
        r = b.recados.get(rid)
        if not (ver and r and r["remetente_id"] == quem):
            return None
        return {**r, "destinos": []}
    monkeypatch.setattr(rc, "ver", _ver)
    return rota


class _U:
    def __init__(self, i): self.id, self.nome = i, NOMES.get(i)


def test_rota_enviar_404_para_outro_e_409_no_segundo_clique(monkeypatch):
    b = Banco()
    rid = _preparar(b)
    rota = _rotas(monkeypatch, b, ver=True)
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.enviar_recado(rid, rota.EnviarIn(pede_resposta=False), _U(ESTRANHO)))
    assert e.value.status_code == 404
    asyncio.run(rota.enviar_recado(rid, rota.EnviarIn(pede_resposta=False), _U(NICH)))
    with pytest.raises(HTTPException) as e:
        asyncio.run(rota.enviar_recado(rid, rota.EnviarIn(pede_resposta=False), _U(NICH)))
    assert e.value.status_code == 409


def test_preparar_sem_cartao_nao_escreve_na_conversa():
    """No Plano de envio (spec 2026-12-09) o recado é UM item de um cartão
    maior. Se ele ainda gravasse o próprio cartão, o Nicholson veria dois
    botões de Enviar para o mesmo recado — e clicar no avulso o mandaria sem
    passar pelo plano."""
    b = Banco()
    rid = asyncio.run(rc.preparar(b, "nina", NICH, [ELLEN_P], "TIC", "texto", False, AGORA,
                                  cartao=False))
    assert rid in b.recados and b.recados[rid]["status"] == "pendente"
    assert b.conversas == []
