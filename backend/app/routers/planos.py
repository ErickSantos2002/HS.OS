"""Rotas do cartão do Plano de envio (spec 2026-12-09-nina-plano-de-envio).

⚠️ É a única porta de saída: nada do plano sai sem `POST /planos/{id}/enviar`.
Só o remetente vê e decide; aos outros, 404 (não confirma que existe).
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app import planos
from app.database import sessao
from app.dependencies import Usuario, usuario_atual

router = APIRouter(prefix="/planos", tags=["planos"])


class EnviarIn(BaseModel):
    itens: list[str] = Field(default_factory=list, max_length=planos.MAX_ITENS)


def _agora():
    return datetime.now(timezone.utc)


def _iso(v):
    return v.isoformat() if v else None


def _saida(p: dict) -> dict:
    return {"id": p["id"], "agentId": p["agent_id"], "titulo": p["titulo"], "status": p["status"],
            "criadoEm": _iso(p.get("criado_em")), "decididoEm": _iso(p.get("decidido_em")),
            "itens": [{"id": i["id"], "ordem": i["ordem"], "tipo": i["tipo"], "dados": i["dados"],
                       "marcado": i["marcado"], "status": i["status"], "erro": i["erro"]}
                      for i in p.get("itens") or []]}


async def _ler(conn, plano_id: str, quem: str) -> dict:
    try:
        p = await planos.ver(conn, plano_id, quem, _agora())
    except Exception:  # uuid inválido vira DataError no asyncpg
        p = None
    if not p:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Plano não encontrado.")
    return p


@router.get("/{plano_id}")
async def ver_plano(plano_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        return _saida(await _ler(conn, plano_id, usuario.id))


@router.post("/{plano_id}/enviar")
async def enviar_plano(plano_id: str, corpo: EnviarIn, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        await _ler(conn, plano_id, usuario.id)
    feito = await planos.enviar(plano_id, usuario.id, corpo.itens, _agora())
    if feito is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este plano não está mais aguardando envio.")
    async with sessao(role="service_role") as conn:
        return _saida(await _ler(conn, plano_id, usuario.id))


@router.post("/{plano_id}/cancelar")
async def cancelar_plano(plano_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        await _ler(conn, plano_id, usuario.id)
        if not await planos.cancelar(conn, plano_id, usuario.id):
            raise HTTPException(status.HTTP_409_CONFLICT, "Este plano não está mais aguardando envio.")
        return _saida(await _ler(conn, plano_id, usuario.id))
