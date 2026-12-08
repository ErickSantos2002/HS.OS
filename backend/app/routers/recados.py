"""Rotas do recado pelo Guardi — o clique de quem pediu e a resposta de quem recebeu.

Spec: `docs/superpowers/specs/2026-12-08-recado-pelo-guardi-design.md`. Qualquer
pessoa logada chega aqui, e a autorização é por LINHA: o cartão só existe para o
remetente e o botão de responder só para o destinatário — aos outros, 404.
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app import recados
from app.database import sessao
from app.dependencies import Usuario, usuario_atual

router = APIRouter(prefix="/recados", tags=["recados"])


class EnviarIn(BaseModel):
    pede_resposta: bool = False


class ResponderIn(BaseModel):
    texto: str = Field(min_length=1, max_length=recados.TETO_RESPOSTA)


def _iso(v):
    return v.isoformat() if v else None


def _agora():
    return datetime.now(timezone.utc)


def _saida(r: dict) -> dict:
    destinos = r.get("destinos") or []
    chegou = {d["id"] for d in destinos}
    return {
        "id": r["id"], "agentId": r["agent_id"], "assunto": r["assunto"], "texto": r["texto"],
        "pedeResposta": r["pede_resposta"], "status": r["status"],
        "criadoEm": _iso(r.get("criado_em")), "decididoEm": _iso(r.get("decidido_em")),
        "destinatarios": [d["nome"] for d in r.get("destinatarios") or []],
        "enviados": [{"nome": d["nome"], "respondeu": d["respondeu"]} for d in destinos],
        "pulados": ([d["nome"] for d in r.get("destinatarios") or [] if d["id"] not in chegou]
                    if r["status"] == "enviado" else []),
    }


async def _ler(conn, recado_id: str, quem: str) -> dict:
    try:
        r = await recados.ver(conn, recado_id, quem, _agora())
    except Exception:  # uuid inválido vira DataError no asyncpg
        r = None
    if not r:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Recado não encontrado.")
    return r


@router.get("/{recado_id}")
async def ver_recado(recado_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        return _saida(await _ler(conn, recado_id, usuario.id))


@router.post("/{recado_id}/enviar")
async def enviar_recado(recado_id: str, corpo: EnviarIn, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        await _ler(conn, recado_id, usuario.id)
        feito = await recados.enviar(conn, recado_id, usuario.id, corpo.pede_resposta, _agora())
        if feito is None:
            raise HTTPException(status.HTTP_409_CONFLICT,
                                "Este recado não está mais aguardando envio.")
        return _saida(await _ler(conn, recado_id, usuario.id))


@router.post("/{recado_id}/cancelar")
async def cancelar_recado(recado_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        await _ler(conn, recado_id, usuario.id)
        if not await recados.cancelar(conn, recado_id, usuario.id):
            raise HTTPException(status.HTTP_409_CONFLICT,
                                "Este recado não está mais aguardando envio.")
        return _saida(await _ler(conn, recado_id, usuario.id))


def _saida_destino(d: dict) -> dict:
    return {"id": d["id"], "assunto": d["assunto"], "agentId": d["agent_id"],
            "remetente": d["remetente"], "pedeResposta": d["pede_resposta"],
            "resposta": d.get("resposta"), "respondidoEm": _iso(d.get("respondido_em"))}


async def _ler_destino(conn, destino_id: str, quem: str) -> dict:
    try:
        d = await recados.ver_destino(conn, destino_id, quem)
    except Exception:
        d = None
    if not d:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Recado não encontrado.")
    return d


@router.get("/destinos/{destino_id}")
async def ver_destino(destino_id: str, usuario: Usuario = Depends(usuario_atual)):
    async with sessao(role="service_role") as conn:
        return _saida_destino(await _ler_destino(conn, destino_id, usuario.id))


@router.post("/destinos/{destino_id}/responder")
async def responder_recado(destino_id: str, corpo: ResponderIn,
                           usuario: Usuario = Depends(usuario_atual)):
    texto = corpo.texto.strip()
    if not texto:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Escreva a resposta.")
    async with sessao(role="service_role") as conn:
        await _ler_destino(conn, destino_id, usuario.id)
        if not await recados.responder(conn, destino_id, usuario.id, texto):
            raise HTTPException(status.HTTP_409_CONFLICT, "Este recado já foi respondido.")
        return _saida_destino(await _ler_destino(conn, destino_id, usuario.id))
