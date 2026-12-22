"""Histórico e proposta da ficha do agente (#2886, migração 060).

Spec: docs/superpowers/specs/2026-12-22-ficha-historico-e-proposta-design.md.
A rota fica em `routers/ficha.py`; o registro é chamado pelo `PATCH /agents/{id}`.
"""
from __future__ import annotations

import json
import logging
import re
from uuid import UUID

import asyncpg

logger = logging.getLogger(__name__)

# O que muda o que o agente é, faz ou quem o usa. Voz, cor e foto ficam fora.
CAMPOS = ("name", "description", "specialty", "department", "role", "model", "status",
          "responsabilidades", "quando_chamar", "quando_nao_chamar",
          "access_type", "allowed_user_ids", "leader_id", "is_leader")

SQL_ANTES = f"SELECT {', '.join(CAMPOS)} FROM public.agent_profiles WHERE agent_id = $1 FOR UPDATE"

SQL_REGISTRAR = """
    INSERT INTO public.agente_historico (agent_id, user_id, origem, campo, antes, depois)
    VALUES ($1, $2::uuid, $3, $4, $5::text::jsonb, $6::text::jsonb)
"""

SQL_HISTORICO = """
    SELECT h.id::text, h.quando, h.origem, h.campo, h.antes::text AS antes, h.depois::text AS depois,
           COALESCE(NULLIF(p.full_name, ''), p.email) AS quem
      FROM public.agente_historico h LEFT JOIN public.profiles p ON p.id = h.user_id
     WHERE h.agent_id = $1 ORDER BY h.quando DESC, h.campo LIMIT 100
"""


def _simples(v):
    if isinstance(v, (list, tuple)):
        return [_simples(x) for x in v]
    return str(v) if isinstance(v, UUID) else v


def mudancas(antes: dict, depois: dict) -> list[tuple[str, object, object]]:
    """(campo, antes, depois) só do que mudou de fato. Vazio e nulo são iguais."""
    saida = []
    for campo in CAMPOS:
        if campo not in depois:
            continue
        a, d = _simples(antes.get(campo)), _simples(depois[campo])
        if a != d and (a or d):
            saida.append((campo, a, d))
    return saida


async def registrar(conn, agent_id: str, user_id: str, antes: dict, depois: dict,
                    da_proposta: bool) -> None:
    """Grava o que mudou, na transação de quem salvou.

    ⚠️ Nunca impede salvar: savepoint próprio, e sem a 060 só avisa no log.
    """
    try:
        async with conn.transaction():
            for campo, a, d in mudancas(antes, depois):
                await conn.execute(SQL_REGISTRAR, agent_id, user_id,
                                   "proposta" if da_proposta else "pessoa", campo,
                                   json.dumps(a, ensure_ascii=False), json.dumps(d, ensure_ascii=False))
    except asyncpg.PostgresError as e:
        logger.warning("Histórico do agente %s não gravado (060 aplicada?): %s", agent_id, e)


PEDIDO = (
    "[Pedido do HS.OS — ficha do agente]\n"
    "O administrador vai preencher a sua ficha, que ajuda quem trabalha na empresa a saber "
    "quando falar com você. Proponha o texto a partir dos SEUS arquivos de contexto. Não use "
    "ferramenta nenhuma, não grave nada e não invente capacidade que você não tem.\n"
    "Escreva para um colega que não é técnico: frases curtas, sem nome de ferramenta nem de "
    "tabela.\n"
    "Responda SÓ com este JSON, sem texto em volta:\n"
    '{"responsabilidades": ["3 a 7 itens, até 120 caracteres cada"], '
    '"quando_chamar": "2 a 4 situações do dia a dia", '
    '"quando_nao_chamar": "o que não é seu e de qual agente é"}'
)


def _texto(v, teto: int) -> str | None:
    return (v.strip()[:teto] or None) if isinstance(v, str) else None


def ler_proposta(texto: str) -> dict | None:
    """O JSON da resposta, com os tetos da ficha. `None` se não houver proposta."""
    m = re.search(r"\{.*\}", texto or "", re.S)
    if not m:
        return None
    try:
        d = json.loads(m.group(0))
    except ValueError:
        return None
    itens = d.get("responsabilidades")
    p = {"responsabilidades": [t for t in (_texto(x, 300) for x in (itens if isinstance(itens, list) else [])) if t][:20],
         "quando_chamar": _texto(d.get("quando_chamar"), 2000),
         "quando_nao_chamar": _texto(d.get("quando_nao_chamar"), 2000)}
    return p if any(p.values()) else None
