"""Rotas do feedback obrigatório (spec 2026-12-08-feedback-obrigatorio)."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app import feedback
from app.database import sessao
from app.dependencies import Usuario, exige_papel, usuario_atual

router = APIRouter(prefix="/feedback", tags=["feedback"])


class RespostaIn(BaseModel):
    pesquisa: str
    notas: list[int]
    comentario: str


def _agora():
    return datetime.now(timezone.utc)


@router.get("/estado")
async def ver_estado(usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        return await feedback.estado_de(conn, usuario.id, _agora())


@router.post("")
async def responder(corpo: RespostaIn, usuario: Usuario = Depends(usuario_atual)):
    try:
        notas, comentario = feedback.validar(corpo.pesquisa, corpo.notas, corpo.comentario)
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(e))
    async with sessao(role="service_role") as conn:
        ok = await feedback.responder(conn, usuario.id, corpo.pesquisa, notas, comentario, _agora())
        if ok is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Não há pesquisa aberta agora.")
        if not ok:
            raise HTTPException(status.HTTP_409_CONFLICT, "Você já respondeu esta pesquisa.")
        return await feedback.estado_de(conn, usuario.id, _agora())


@router.get("/resultados")
async def ver_resultados(_: Usuario = Depends(exige_papel("administrador"))):
    async with sessao(role="service_role") as conn:
        r = await feedback.resultados(conn)
    for x in r["respostas"]:
        x["criado_em"] = x["criado_em"].isoformat() if x.get("criado_em") else None
    return r
