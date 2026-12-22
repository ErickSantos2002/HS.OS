"""Tempo e tokens de cada resposta (PK-22, #2811) e a aba Velocidade.

A medida sai do `chat.history` que o `/reply` já leu, sem chamada nova. Cada
passo do agente traz o começo (`timestamp`) e o fim (`recordTimestampMs`):

- **modelo**: a soma do que cada chamada levou;
- **ferramentas**: do fim de uma chamada que pediu ferramenta ao começo da próxima;
- o resto do total é preparo (fila, montar a sessão, abrir as ferramentas).
"""
import logging

import asyncpg

from app.database import sessao

logger = logging.getLogger(__name__)


def _meta(m: dict) -> dict:
    return m.get("__openclaw") or {}


def calcular(mensagens: list, corte: int, enviado_ms: int | None) -> dict | None:
    """As medidas do turno, ou `None` se não dá para medir."""
    turno = [m for m in mensagens if (_meta(m).get("seq") or 0) > corte]
    passos = [m for m in turno if m.get("role") == "assistant"
              and m.get("timestamp") and _meta(m).get("recordTimestampMs")]
    if not passos:
        return None
    # A pergunta na fatia prova que o turno veio inteiro (o histórico é cortado em 40).
    pergunta = next((m.get("timestamp") for m in turno if m.get("role") == "user"), None)
    inicio = pergunta or enviado_ms
    fim = _meta(passos[-1])["recordTimestampMs"]
    if not inicio or fim <= inicio:
        return None
    modelo = sum(max(0, _meta(m)["recordTimestampMs"] - m["timestamp"]) for m in passos)
    ferramentas = sum(max(0, b["timestamp"] - _meta(a)["recordTimestampMs"])
                      for a, b in zip(passos, passos[1:]) if a.get("stopReason") == "toolUse")

    def soma(campo):
        return sum(int((m.get("usage") or {}).get(campo) or 0) for m in passos)
    return {
        "modelo": passos[-1].get("model"), "total_ms": int(fim - inicio),
        "modelo_ms": int(modelo) if pergunta else None,
        "ferramentas_ms": int(ferramentas) if pergunta else None,
        "passos": len(passos), "tokens_entrada": soma("input") + soma("cacheWrite"),
        "tokens_cache": soma("cacheRead"), "tokens_saida": soma("output"),
    }


SQL_GRAVAR = """
    INSERT INTO public.resposta_metricas
           (run_id, message_id, agent_id, user_id, rotina, modelo, total_ms, modelo_ms,
            ferramentas_ms, passos, tokens_entrada, tokens_cache, tokens_saida)
    VALUES ($1, $2::uuid, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12, $13)
    ON CONFLICT DO NOTHING
"""


async def gravar(*, run_id: str, message_id: str, agent_id: str, user_id: str, rotina: bool,
                 mensagens: list, corte: int, enviado_ms: int | None) -> None:
    """⚠️ Nunca levanta: medir não pode custar a resposta que já foi gravada."""
    try:
        m = calcular(mensagens, corte, enviado_ms)
        if m is None:
            return
        async with sessao(role="service_role") as conn:
            await conn.execute(SQL_GRAVAR, run_id, message_id, agent_id, user_id, rotina, *(m[k] for k in (
                "modelo", "total_ms", "modelo_ms", "ferramentas_ms", "passos",
                "tokens_entrada", "tokens_cache", "tokens_saida")))
    except asyncpg.UndefinedTableError:
        logger.debug("resposta_metricas não existe: aplicar a migração 064.")
    except Exception:  # noqa: BLE001
        logger.exception("Não medi a resposta do run %s.", run_id)


# Só conversa: em rotina ninguém ficou esperando, e ela puxaria a mediana.
_BASE = "FROM public.resposta_metricas m WHERE NOT m.rotina AND m.quando >= $1 AND m.quando < $2"

_MEDIDAS = """
    count(*)::int AS respostas,
    percentile_cont(0.5) WITHIN GROUP (ORDER BY m.total_ms)::int AS mediana_ms,
    percentile_cont(0.9) WITHIN GROUP (ORDER BY m.total_ms)::int AS p90_ms,
    sum(m.total_ms) FILTER (WHERE m.modelo_ms IS NOT NULL)::bigint AS soma_total,
    sum(m.modelo_ms)::bigint AS soma_modelo, sum(m.ferramentas_ms)::bigint AS soma_ferramentas,
    avg(m.tokens_entrada + m.tokens_cache)::int AS tokens_lidos, avg(m.tokens_saida)::int AS tokens_escritos
"""

SQL_AGENTES = f"""
    SELECT m.agent_id AS chave, COALESCE(max(a.name), m.agent_id) AS nome, {_MEDIDAS}
      FROM public.resposta_metricas m LEFT JOIN public.agent_profiles a ON a.agent_id = m.agent_id
     WHERE NOT m.rotina AND m.quando >= $1 AND m.quando < $2
     GROUP BY m.agent_id ORDER BY mediana_ms DESC
"""
SQL_MODELOS = f"""
    SELECT COALESCE(m.modelo, '') AS chave, COALESCE(m.modelo, 'não informado') AS nome, {_MEDIDAS}
    {_BASE} GROUP BY m.modelo ORDER BY mediana_ms DESC
"""


def _linha(r) -> dict:
    """Troca as somas pela parte de cada fase, em % do tempo medido."""
    d = dict(r)
    total, modelo, ferr = (int(d.pop(k) or 0) for k in ("soma_total", "soma_modelo", "soma_ferramentas"))
    d["fases"] = None
    if total:
        pm, pf = round(100 * modelo / total), round(100 * ferr / total)
        d["fases"] = {"modelo": pm, "ferramentas": pf, "preparo": max(0, 100 - pm - pf)}
    return d


async def relatorio(conn, inicio, fim) -> dict:
    vazio = {"respostas": 0, "mediana_ms": None, "p90_ms": None, "fases": None}
    try:
        geral = await conn.fetchrow(f"SELECT {_MEDIDAS} {_BASE}", inicio, fim)
        return {"ativo": True, "geral": _linha(geral) if geral and geral["respostas"] else vazio,
                "agentes": [_linha(r) for r in await conn.fetch(SQL_AGENTES, inicio, fim)],
                "modelos": [_linha(r) for r in await conn.fetch(SQL_MODELOS, inicio, fim)]}
    except asyncpg.UndefinedTableError:
        return {"ativo": False, "geral": vazio, "agentes": [], "modelos": []}
