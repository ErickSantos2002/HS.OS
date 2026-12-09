"""Achar canal pelo nome — para o Plano de envio da Nina (spec 2026-12-09).

A Nina escreve só onde o Nicholson já escreve: canal em que ele é membro, que
não é conversa direta (DM vai por recado pelo Guardi, decisão do Erick) e,
se for canal de avisos, onde ele é escritor. A criação e a publicação em si
moram em `app/routers/channels.py` (`criar_canal`, `publicar_como_agente`),
junto das checagens que elas usam.
"""
from __future__ import annotations

from app.recados import _chave

SQL_CANAIS_DO_REMETENTE = """
    SELECT c.id::text AS id, c.name, c.type::text AS type, c.so_alguns_escrevem,
           m.pode_escrever
      FROM public.channels c
      JOIN public.channel_members m
        ON m.channel_id = c.id AND m.user_id = $1 AND m.member_type = 'human'
"""

SQL_NOMES_DE_CANAL = "SELECT name FROM public.channels WHERE type <> 'dm'"


async def canal_do_remetente(conn, remetente_id: str, pedido: str) -> tuple[dict | None, str | None]:
    """`(canal, None)` ou `(None, erro legível)`. Casa por id ou por nome,
    sem acento e sem caixa, entre os canais em que o remetente é membro."""
    linhas = [dict(l) for l in await conn.fetch(SQL_CANAIS_DO_REMETENTE, remetente_id)]
    k = _chave(pedido)
    achados = [l for l in linhas if l["id"] == pedido.strip()] \
        or [l for l in linhas if _chave(l["name"]) == k]
    if not achados:
        return None, f"{pedido.strip()}: não achei canal com esse nome em que o Nicholson esteja"
    if len(achados) > 1:
        return None, f"{pedido.strip()}: mais de um canal — " + " ou ".join(
            f"{l['name']} ({l['id']})" for l in achados) + "?"
    c = achados[0]
    if c["type"] == "dm":
        return None, (f"{pedido.strip()}: é uma conversa direta — mensagem a uma pessoa "
                      "vai por recado")
    if c["so_alguns_escrevem"] and not c["pode_escrever"]:
        return None, f"{pedido.strip()}: o Nicholson não escreve nesse canal"
    return c, None


async def canal_existe(conn, nome: str) -> bool:
    k = _chave(nome)
    return any(_chave(l["name"]) == k for l in await conn.fetch(SQL_NOMES_DE_CANAL))
