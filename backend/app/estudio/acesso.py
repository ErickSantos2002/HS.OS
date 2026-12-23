"""Quem usa o HS.Estúdio e quem vê cada projeto.

A regra é uma só e mora no banco (`068_estudio.sql`): administrador ou a lista
`app_settings.estudio_acesso`; projeto em pasta segue a pasta, sem pasta é do
dono. ⚠️ Qualquer falha é recusa: no dn.os a regra que não respondia deixava
seguir.
"""
from __future__ import annotations

import logging
import re
import unicodedata
from secrets import token_hex

from fastapi import Depends, HTTPException, status

from app.database import sessao
from app.dependencies import Usuario, usuario_atual

logger = logging.getLogger(__name__)

_PROJETO = re.compile(r"[a-z0-9-]{3,64}")


def projeto_valido(projeto_id) -> bool:
    """O mesmo formato que o motor usa no nome da pasta do projeto."""
    return isinstance(projeto_id, str) and _PROJETO.fullmatch(projeto_id) is not None


def novo_id(nome) -> str:
    base = unicodedata.normalize("NFKD", str(nome or "")).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:40].strip("-") or "video"
    return f"{base}-{token_hex(3)}"


async def _pergunta(conn, sql: str, *args) -> bool:
    try:
        return await conn.fetchval(sql, *args) is True
    except Exception:  # noqa: BLE001 — sem resposta, não entra
        logger.exception("Estúdio: a regra de acesso não respondeu")
        return False


async def pode_usar(conn, user_id: str) -> bool:
    return await _pergunta(conn, "SELECT public.estudio_pode_usar($1::uuid)", user_id)


async def pode_ver(conn, user_id: str, projeto_id: str) -> bool:
    return projeto_valido(projeto_id) and await _pergunta(
        conn, "SELECT public.estudio_pode_ver($1::uuid, $2)", user_id, projeto_id)


async def exige_estudio(usuario: Usuario = Depends(usuario_atual)) -> Usuario:
    async with sessao(role="service_role") as conn:
        if not await pode_usar(conn, usuario.id):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Você não tem acesso ao HS.Estúdio.")
    return usuario
