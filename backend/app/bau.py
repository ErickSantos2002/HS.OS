"""O baú de anotações do Guardi (#2828, PK-38): guardar, procurar e apagar.

O `MEMORY.md` é o que ele precisa saber SEMPRE; o baú é o que a pessoa quer
achar DEPOIS (placa, medida, código de peça). Só entra na conversa quando
alguém procura. Tabela `guardi_notas` (migração 065).
"""
from __future__ import annotations

import re
import unicodedata

TETO_NOTA = 1000
MAX_NOTAS = 1000
MOSTRAR = 10

_VAZIAS = {"a", "o", "as", "os", "de", "do", "da", "dos", "das", "e", "em", "no", "na", "um", "uma", "que",
           "qual", "meu", "minha", "para", "com"}


def _palavras(texto: str) -> list[str]:
    t = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode().casefold()
    return re.findall(r"\w+", t)


def procurar(notas: list[dict], termo: str) -> list[dict]:
    """As notas com todas as palavras; sem nenhuma assim, as que têm mais
    delas. Mantém a ordem recebida (mais nova primeiro)."""
    alvo = {p for p in _palavras(termo) if p not in _VAZIAS}
    if not alvo:
        return list(notas)
    pontos = [(sum(any(w.startswith(p) for w in _palavras(n["texto"])) for p in alvo), n) for n in notas]
    melhor = max((p for p, _ in pontos), default=0)
    return [n for p, n in pontos if p == melhor] if melhor else []


async def todas(conn, dono: str) -> list[dict]:
    return [dict(r) for r in await conn.fetch(
        "SELECT id, texto, criado_em FROM public.guardi_notas WHERE user_id = $1::uuid ORDER BY id DESC", dono)]


async def contar(conn, dono: str) -> int:
    return await conn.fetchval("SELECT count(*) FROM public.guardi_notas WHERE user_id = $1::uuid", dono)


async def guardar(conn, dono: str, texto: str) -> int:
    return await conn.fetchval("INSERT INTO public.guardi_notas (user_id, texto) VALUES ($1::uuid, $2) RETURNING id",
                               dono, texto)


async def apagar(conn, dono: str, nota: int) -> str | None:
    """O texto da nota apagada, ou None se não é do dono ou não existe."""
    return await conn.fetchval("DELETE FROM public.guardi_notas WHERE user_id = $1::uuid AND id = $2 RETURNING texto",
                               dono, nota)
