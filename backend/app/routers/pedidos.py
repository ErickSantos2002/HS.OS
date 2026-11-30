"""Rotas do pedido com volta e da fila de pendências do administrador.

Specs: `docs/superpowers/specs/2026-11-30-pedido-com-volta-design.md` (o cartão)
e `2026-11-30-fila-de-pendencias-design.md` (a tela). Todas são do
administrador: é ele quem recebe o alerta, e responder fala EM NOME do agente
na conversa de outra pessoa.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app import pedidos
from app.database import sessao
from app.dependencies import Usuario, exige_papel

router = APIRouter(prefix="/pedidos", tags=["pedidos"])

_admin = exige_papel("administrador")


class RespostaIn(BaseModel):
    texto: str = Field(min_length=1, max_length=pedidos.TETO_RESPOSTA)


class ResolverIn(BaseModel):
    motivo: str = Field(min_length=1, max_length=1000)


def _iso(v):
    return v.isoformat() if v else None


def _saida(p: dict) -> dict:
    return {
        "id": p["id"], "agentId": p["agent_id"], "assunto": p["assunto"],
        "detalhe": p.get("detalhe") or "", "gravidade": p.get("gravidade") or "atencao",
        "status": p["status"], "criadoEm": _iso(p.get("criado_em")),
        "solicitante": ({"id": p["solicitante_id"], "nome": p["solicitante_nome"]}
                        if p.get("solicitante_id") else None),
        "emAndamentoPor": p.get("em_andamento_por_nome"),
        "emAndamentoEm": _iso(p.get("em_andamento_em")),
        "fechadoPor": p.get("fechado_por_nome"),
        "fechadoEm": _iso(p.get("fechado_em")),
        "resposta": p.get("resposta"),
        "motivo": p.get("motivo"),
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


@router.get("")
async def listar_pedidos(
    status_: list[str] | None = Query(None, alias="status"),
    agente: str | None = None,
    usuario: Usuario = Depends(_admin),
):
    filtro = [s for s in (status_ or []) if s in pedidos.STATUS] or None
    async with sessao(role="service_role") as conn:
        itens = await pedidos.listar(conn, filtro, (agente or "").strip() or None)
        agentes = await pedidos.agentes(conn)
    return {"pedidos": [_saida(p) for p in itens], "agentes": agentes}


@router.get("/{pedido_id}")
async def ver_pedido(pedido_id: str, usuario: Usuario = Depends(_admin)):
    async with sessao(role="service_role") as conn:
        return _saida(await _ler(conn, pedido_id))


@router.post("/{pedido_id}/andamento")
async def pegar_pedido(pedido_id: str, usuario: Usuario = Depends(_admin)):
    async with sessao(role="service_role") as conn:
        await _ler(conn, pedido_id)
        ok = await pedidos.em_andamento(conn, pedido_id, usuario.id)
        p = await _ler(conn, pedido_id)
    if not ok:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este pedido não está mais aberto.")
    return _saida(p)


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
                  if p["status"] in ("aberto", "em_andamento") else "Este pedido já foi fechado.")
        raise HTTPException(status.HTTP_409_CONFLICT, motivo)
    return _saida(p)


@router.post("/{pedido_id}/resolver")
async def resolver_pedido(pedido_id: str, corpo: ResolverIn, usuario: Usuario = Depends(_admin)):
    motivo = corpo.motivo.strip()
    if not motivo:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Diga o motivo.")
    async with sessao(role="service_role") as conn:
        await _ler(conn, pedido_id)
        ok = await pedidos.resolver(conn, pedido_id, usuario.id, motivo)
        p = await _ler(conn, pedido_id)
    if not ok:
        raise HTTPException(status.HTTP_409_CONFLICT, "Este pedido já foi fechado.")
    return _saida(p)
