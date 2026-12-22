"""Recusa por escrito cancela o cartão de ação que acabou de aparecer (#2887).

Decisão do Erick (23/11/2026, PK-31): **só a recusa vale por texto**; confirmar
continua sendo o clique. Por isso aqui só existe caminho para 'cancelada'.

⚠️ Vale a mensagem INTEIRA ("não precisa"), nunca um trecho: "não precisa de
prazo, mas troca o título" é ajuste, e quem resolve é o agente.

⚠️ O Guardi às vezes prepara o cartão e oferece mais uma coisa ("quer que eu
também comente?"). Aí o "não" é da oferta, e cancelar jogaria fora o que a
pessoa pediu — nesse caso só vale recusa que cita cancelar/descartar.

O agente fica sabendo pelo caminho que já existia: o próximo envio leva os
cartões decididos (`mensagem_com_decisoes`).
"""
from __future__ import annotations

import logging
import re
import unicodedata

from app.database import sessao

logger = logging.getLogger(__name__)

_EXPLICITAS = frozenset({
    "cancela", "cancelar", "cancele", "pode cancelar", "cancela isso", "cancela o cartao",
    "pode cancelar o cartao", "descarta", "descartar", "descarte", "pode descartar",
    "descarta isso", "descarta o cartao", "pode descartar o cartao", "desconsidera",
    "desconsidere", "pode desconsiderar", "esquece", "esquece isso", "pode esquecer",
    "deixa pra la", "deixa para la",
})
_SIMPLES = frozenset({
    "nao", "nao precisa", "nao precisa mais", "nao precisa nao", "nao quero", "nao quero mais",
    "melhor nao", "nao faz", "nao faca", "nao faz isso", "nao faca isso", "nao e necessario",
})
_CORTESIA = re.compile(r"(?: (?:obrigad[oa]|valeu|vlw|por favor|guardi))+$")
_OFERTA_A_MAIS = re.compile(r"\b(tambem|mais alg|algo mais|outr[oa]s?|alem|aproveit\w*|depois|junto)\b")


def _normal(texto: str) -> str:
    sem_acento = "".join(ch for ch in unicodedata.normalize("NFD", texto or "")
                         if unicodedata.category(ch) != "Mn").lower()
    return " ".join(re.sub(r"[^a-z0-9 ]+", " ", sem_acento).split())


def _recusa(texto: str) -> str | None:
    """'explicita', 'simples' ou None."""
    # Mensagem longa nunca é só a recusa: nem normaliza.
    if not texto or len(texto) > 60:
        return None
    t = _CORTESIA.sub("", _normal(texto))
    return "explicita" if t in _EXPLICITAS else "simples" if t in _SIMPLES else None


def _oferece_algo_a_mais(fala: str) -> bool:
    perguntas = re.findall(r"[^.!?\n]*\?", fala or "")
    return any(_OFERTA_A_MAIS.search(_normal(p)) for p in perguntas)


def eh_recusa(texto: str, fala_do_agente: str) -> bool:
    tipo = _recusa(texto)
    return tipo == "explicita" or (tipo == "simples" and not _oferece_algo_a_mais(fala_do_agente))


# O que o agente disse e preparou entre a mensagem anterior da pessoa e esta.
_NA_ULTIMA_FALA = """
       c.user_id = $1::uuid AND c.agent_id = $2 AND c.role = 'agent'
   AND c.created_at < m.created_at
   AND c.created_at > COALESCE(
         (SELECT max(u.created_at) FROM public.conversations u
           WHERE u.user_id = $1::uuid AND u.agent_id = $2 AND u.role = 'user'
             AND u.created_at < m.created_at), '-infinity')
"""

SQL_FALA = f"""
SELECT c.content FROM public.conversations c, public.conversations m
 WHERE m.id = $3::uuid AND {_NA_ULTIMA_FALA}
   AND NOT EXISTS (SELECT 1 FROM public.acoes_pendentes x WHERE x.conversa_id = c.id)
 ORDER BY c.created_at DESC LIMIT 1
"""

# `par_id IS NULL`: no cartão Recusar | Aprovar, recusar é uma AÇÃO com efeito no
# outro sistema — cancelar as duas deixaria o pedido sem resposta nenhuma.
SQL_CANCELAR = f"""
UPDATE public.acoes_pendentes a
   SET status = 'cancelada', decidido_em = now()
  FROM public.conversations c, public.conversations m
 WHERE m.id = $3::uuid AND c.id = a.conversa_id AND {_NA_ULTIMA_FALA}
   AND a.user_id = $1::uuid AND a.agent_id = $2
   AND a.status = 'pendente' AND a.par_id IS NULL
   AND a.criado_em > now() - interval '24 hours'
RETURNING a.id::text AS id
"""


async def cancelar_por_recusa(user_id: str, agent_id: str, mensagem_id: str, texto: str) -> list[str]:
    """Ids cancelados. Melhor esforço: falhar aqui não pode segurar a mensagem."""
    if not _recusa(texto):
        return []
    try:
        async with sessao(role="service_role") as conn:
            fala = await conn.fetchval(SQL_FALA, user_id, agent_id, mensagem_id)
            if not eh_recusa(texto, fala or ""):
                return []
            linhas = await conn.fetch(SQL_CANCELAR, user_id, agent_id, mensagem_id)
        return [l["id"] for l in linhas]
    except Exception:  # noqa: BLE001
        logger.warning("recusa escrita para %s não aplicada", agent_id, exc_info=True)
        return []
