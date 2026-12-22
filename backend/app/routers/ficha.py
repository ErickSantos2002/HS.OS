"""Ficha do agente: histórico de mudanças e proposta escrita pelo próprio agente.

Só administrador, como o painel do agente. A proposta nunca é gravada sozinha:
ela preenche o formulário, e quem salva é a pessoa (`PATCH /agents/{id}`).
"""
from __future__ import annotations

import json
import logging
from uuid import UUID, uuid4

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status

from app import ficha_agente as fa
from app.database import sessao
from app.dependencies import Usuario, exige_papel
from app.gateway import config as cfg
from app.gateway.client import ErroGateway, obter_cliente, obter_cliente_de_espera
from app.routers.conversations import _MAX_CHARS_HISTORICO, _texto_da_resposta

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/agents", tags=["agents"])

_ESPERA_MS = 20_000


async def _clientes():
    c = await cfg.carregar()
    if not c.configurado:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "O servidor dos agentes não está configurado.")
    return obter_cliente(c.url, c.token), obter_cliente_de_espera(c.url, c.token)


async def _no_gateway(agent_id: str) -> str:
    async with sessao(role="service_role") as conn:
        oid = await conn.fetchval(
            "SELECT COALESCE(NULLIF(openclaw_id, ''), agent_id) FROM public.agent_profiles WHERE agent_id = $1",
            agent_id)
    if not oid:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Agente não encontrado.")
    return oid


@router.get("/{agent_id}/ficha/historico")
async def historico(agent_id: str, _: Usuario = Depends(exige_papel("administrador"))):
    try:
        async with sessao(role="service_role") as conn:
            linhas = await conn.fetch(fa.SQL_HISTORICO, agent_id)
    except asyncpg.UndefinedTableError:
        return []
    return [{**dict(l), "antes": json.loads(l["antes"]) if l["antes"] else None,
             "depois": json.loads(l["depois"]) if l["depois"] else None} for l in linhas]


@router.post("/{agent_id}/ficha/proposta", status_code=status.HTTP_202_ACCEPTED)
async def pedir_proposta(agent_id: str, _: Usuario = Depends(exige_papel("administrador"))):
    oid = await _no_gateway(agent_id)
    cliente, _espera = await _clientes()
    pedido = str(uuid4())
    try:
        await cliente.chamar("chat.send", {
            "agentId": oid, "sessionKey": f"agent:{oid}:ficha-{pedido}",
            "message": fa.PEDIDO, "idempotencyKey": f"hsos-ficha-{pedido}"})
    except ErroGateway as e:
        logger.warning("Proposta de ficha de %s não saiu: %s", agent_id, e)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Não consegui falar com o agente agora. Tente de novo.")
    return {"pedido": pedido}


@router.get("/{agent_id}/ficha/proposta/{pedido}")
async def ver_proposta(agent_id: str, pedido: str, _: Usuario = Depends(exige_papel("administrador"))):
    """Espera até 20 s. A tela pergunta de novo enquanto vier `executando`."""
    try:
        pedido = str(UUID(pedido))   # entra na chave da sessão: só o que nós geramos
    except ValueError:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pedido não encontrado.")
    oid = await _no_gateway(agent_id)
    cliente, espera = await _clientes()
    chave = f"agent:{oid}:ficha-{pedido}"
    try:
        r = await espera.chamar("agent.wait", {"runId": f"hsos-ficha-{pedido}", "timeoutMs": _ESPERA_MS})
        if r.get("status") == "timeout":
            return {"status": "executando"}
        hist = await cliente.chamar(
            "chat.history", {"sessionKey": chave, "limit": 20, "maxChars": _MAX_CHARS_HISTORICO})
    except ErroGateway as e:
        logger.warning("Proposta de ficha de %s não voltou: %s", agent_id, e)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Não consegui falar com o agente agora. Tente de novo.")
    proposta = fa.ler_proposta(_texto_da_resposta(hist.get("messages") or [], 0))
    try:
        await cliente.chamar("sessions.delete", {"key": chave})
    except ErroGateway as e:
        logger.info("Sessão da proposta %s ficou para trás: %s", chave, e)
    return {"status": "pronta", "proposta": proposta} if proposta else {"status": "erro"}
