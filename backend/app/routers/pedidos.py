"""Rotas do pedido com volta — spec `docs/superpowers/specs/2026-11-30-pedido-com-volta-design.md`.

O cartão na mensagem do alerta lê o pedido e responde ou resolve. As três rotas
são do administrador: é ele quem recebe o alerta, e responder fala EM NOME do
agente na conversa de outra pessoa.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app import pedidos
from app.database import sessao
from app.dependencies import Usuario, exige_papel

router = APIRouter(prefix="/pedidos", tags=["pedidos"])

_admin = exige_papel("administrador")


class RespostaIn(BaseModel):
    texto: str = Field(min_length=1, max_length=pedidos.TETO_RESPOSTA)


def _saida(p: dict) -> dict:
    return {
        "id": p["id"], "agentId": p["agent_id"], "assunto": p["assunto"],
        "status": p["status"],
        "solicitante": ({"id": p["solicitante_id"], "nome": p["solicitante_nome"]}
                        if p.get("solicitante_id") else None),
        "fechadoPor": p.get("fechado_por_nome"),
        "fechadoEm": p["fechado_em"].isoformat() if p.get("fechado_em") else None,
        "resposta": p.get("resposta"),
        "retomada": p.get("retomada"),
    }


async def _ler(conn, pedido_id: str) -> dict:
    try:
        p = await pedidos.ver(conn, pedido_id)
    except Exception:  # uuid inválido vira DataError no asyncpg
        p = None
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Pedido não encontrado.")
    return p


@router.get("/{pedido_id}")
async def ver_pedido(pedido_id: str, usuario: Usuario = Depends(_admin)):
    async with sessao(role="service_role") as conn:
        return _saida(await _ler(conn, pedido_id))


@router.post("/{pedido_id}/responder")
async def responder_pedido(pedido_id: str, corpo: RespostaIn, usuario: Usuario = Depends(_admin)):
    texto = corpo.texto.strip()
    if not texto:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Escreva a resposta.")
    async with sessao(role="service_role") as conn:
        await _ler(conn, pedido_id)
        ok = await pedidos.responder(conn, pedido_id, usuario.id, usuario.nome, texto)
        p = await _ler(conn, pedido_id)
    if not ok:
        motivo = ("Não identifiquei quem fez este pedido; dá para marcar como resolvido."
                  if p["status"] == "aberto" else "Este pedido já foi fechado.")
        raise HTTPException(status.HTTP_409_CONFLICT, motivo)
    return _saida(p)


@router.post("/{pedido_id}/resolver")
async def resolver_pedido(pedido_id: str, usuario: Usuario = Depends(_admin)):
    async with sessao(role="service_role") as conn:
        await _ler(conn, pedido_id)
        ok = await pedidos.resolver(conn, pedido_id, usuario.id)
        p = await _ler(conn, pedido_id)
    if not ok:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este pedido já foi fechado.")
    return _saida(p)
