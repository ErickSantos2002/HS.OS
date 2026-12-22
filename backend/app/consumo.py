"""Consumo de IA por setor, pessoa e tipo, e os avisos de teto (PK-42, #2833).

O gasto de um Guardi é de quem é dono dele, mesmo na rotina: `user_id` só vem
preenchido na conversa. O que não tem pessoa é "Rotinas da casa".

Os limites ficam em `app_settings.orcamento_ia`, em reais. ⚠️ **Nasce desligado:**
sem teto e sem limite, ninguém é avisado.
"""
from __future__ import annotations

import hashlib
import json
import logging
from collections import defaultdict
from datetime import datetime, timezone

from app.coletor_uso import SEM_DOBRA
from app.database import sessao
from app.fuso import BRASILIA

logger = logging.getLogger(__name__)

CHAVE = "orcamento_ia"
COTACAO_PADRAO = 5.8          # a mesma de `frontend/src/lib/custo.ts`
SEM_PESSOA = "Rotinas da casa"
TIPOS = {"dm": "Conversa", "channel": "Canal", "cron": "Rotina", "subagent": "Subagente", "command": "Comando"}

_DE = f"""
      FROM public.usage_events u
      LEFT JOIN public.agent_profiles a ON a.agent_id = u.agent_id
      LEFT JOIN public.profiles p ON p.id = COALESCE(u.user_id, a.dono_id)
     WHERE {SEM_DOBRA}"""

SQL_LINHAS = f"""
    SELECT u.ts >= $2 AS atual, (u.ts AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
           CASE WHEN p.id IS NULL THEN NULL ELSE COALESCE(NULLIF(trim(p.departamento), ''), 'Sem setor') END AS setor,
           COALESCE(NULLIF(trim(p.full_name), ''), p.email) AS pessoa,
           u.kind AS tipo, COALESCE(a.name, u.agent_id) AS agente,
           COALESCE(sum(u.cost_usd), 0) AS custo, sum(u.total_tokens)::bigint AS tokens,
           COALESCE(sum(u.total_tokens) FILTER (WHERE u.cost_usd IS NULL), 0)::bigint AS sem_preco
    {_DE} AND u.ts >= $1 AND u.ts < $3
     GROUP BY 1, 2, 3, 4, 5, 6
"""
SQL_MES = f"SELECT COALESCE(sum(u.cost_usd), 0) {_DE} AND u.ts >= $1"
SQL_CARAS = f"""
    SELECT u.session_key AS chave, max(COALESCE(a.name, u.agent_id)) AS agente,
           max(COALESCE(p.full_name, p.email)) AS pessoa, max(u.kind) AS tipo, sum(u.cost_usd) AS custo
    {_DE} AND u.ts >= $1 AND u.session_key IS NOT NULL
     GROUP BY u.session_key HAVING sum(u.cost_usd) >= $2::numeric ORDER BY custo DESC LIMIT 20
"""


# ── o relatório ──────────────────────────────────────────────────────────────


def _por(linhas, nome) -> list[dict]:
    grupos: dict[str, dict] = defaultdict(lambda: {"custo": 0.0, "antes": 0.0, "tokens": 0})
    for l in linhas:
        g = grupos[nome(l)]
        if l["atual"]:
            g["custo"] += float(l["custo"])
            g["tokens"] += int(l["tokens"] or 0)
        else:
            g["antes"] += float(l["custo"])
    saida = [{"nome": n, "custo": round(g["custo"], 6), "antes": round(g["antes"], 6), "tokens": g["tokens"]}
             for n, g in grupos.items()]
    return sorted(saida, key=lambda g: (-g["custo"], -g["antes"], g["nome"]))


def montar(linhas) -> dict:
    atuais = [l for l in linhas if l["atual"]]
    pessoas = _por(linhas, lambda l: l["pessoa"] or SEM_PESSOA)
    cresceram = [{**p, "cresceu": round(p["custo"] - p["antes"], 6)} for p in pessoas if p["custo"] > p["antes"]]
    dias: dict[str, dict] = defaultdict(lambda: defaultdict(float))
    for l in atuais:
        dias[str(l["dia"])][l["setor"] or SEM_PESSOA] += float(l["custo"])
    return {
        "total": {"custo": round(sum(float(l["custo"]) for l in atuais), 6),
                  "antes": round(sum(float(l["custo"]) for l in linhas if not l["atual"]), 6),
                  "tokens": sum(int(l["tokens"] or 0) for l in atuais),
                  "sem_preco": sum(int(l["sem_preco"] or 0) for l in atuais)},
        "setores": _por(linhas, lambda l: l["setor"] or SEM_PESSOA),
        "pessoas": pessoas,
        "tipos": _por(linhas, lambda l: TIPOS.get(l["tipo"], "Outro")),
        "agentes": _por(linhas, lambda l: l["agente"]),
        "cresceram": sorted(cresceram, key=lambda c: (-c["cresceu"], c["nome"]))[:5],
        "dias": [{"dia": d, "setores": {s: round(v, 6) for s, v in x.items()}} for d, x in sorted(dias.items())],
    }


def _inicio_do_mes(agora: datetime) -> datetime:
    return agora.astimezone(BRASILIA).replace(day=1, hour=0, minute=0, second=0, microsecond=0)


async def relatorio(conn, inicio, fim) -> dict:
    """O período e o anterior de mesmo tamanho, mais o gasto do mês corrente."""
    r = montar([dict(l) for l in await conn.fetch(SQL_LINHAS, inicio - (fim - inicio), inicio, fim)])
    r["mes"] = float(await conn.fetchval(SQL_MES, _inicio_do_mes(datetime.now(timezone.utc))) or 0)
    return r


# ── os avisos ────────────────────────────────────────────────────────────────


def _json(bruto):
    if isinstance(bruto, str):
        try:
            return json.loads(bruto)
        except ValueError:
            return None
    return bruto


def _numero(v, minimo: float, maximo: float) -> float | None:
    try:
        n = float(str(v).strip().replace(",", "."))
    except ValueError:
        return None
    return n if minimo <= n <= maximo else None


def ler_config(bruto) -> dict:
    c = _json(bruto)
    c = c if isinstance(c, dict) else {}
    return {"teto_mensal": _numero(c.get("teto_mensal"), 0.01, 1e9),
            "aviso_pct": int(_numero(c.get("aviso_pct"), 1, 99) or 80),
            "caro_no_dia": _numero(c.get("caro_no_dia"), 0.01, 1e9)}


def marcas(cfg: dict, gasto: float) -> list[int]:
    if not cfg["teto_mensal"]:
        return []
    pct = 100 * gasto / cfg["teto_mensal"]
    return [m for m in (cfg["aviso_pct"], 100) if pct >= m]


def _reais(v: float) -> str:
    return "R$ " + f"{v:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


async def _config(conn, chave: str):
    return await conn.fetchval("SELECT value FROM public.app_settings WHERE key = $1", chave)


async def _reservar(conn, chave: str) -> bool:
    """`True` só na primeira vez, entre os workers e entre os ciclos."""
    return bool(await conn.fetchval(
        "INSERT INTO public.app_settings (key, value, updated_at) "
        "VALUES ($1, 'true'::jsonb, now()) ON CONFLICT (key) DO NOTHING RETURNING true", chave))


async def _a_avisar(conn, agora: datetime) -> list[tuple[str, str]]:
    cfg = ler_config(await _config(conn, CHAVE))
    if not cfg["teto_mensal"] and not cfg["caro_no_dia"]:
        return []
    cotacao = _numero(_json(await _config(conn, "cotacao_dolar")), 1, 20) or COTACAO_PADRAO
    local, avisos = agora.astimezone(BRASILIA), []
    if cfg["teto_mensal"]:
        gasto = float(await conn.fetchval(SQL_MES, _inicio_do_mes(agora)) or 0) * cotacao
        novas = [m for m in marcas(cfg, gasto) if await _reservar(conn, f"{CHAVE}:{local:%Y-%m}:{m}")]
        if novas:
            pct = round(100 * gasto / cfg["teto_mensal"])
            avisos.append((f"Gasto de IA em {pct}% do teto do mês",
                           f"Já foram {_reais(gasto)} de {_reais(cfg['teto_mensal'])} em {local:%m/%Y}. "
                           "O detalhe por setor e pessoa está em Analytics → Consumo. Nada foi interrompido."))
    if cfg["caro_no_dia"]:
        meia_noite = local.replace(hour=0, minute=0, second=0, microsecond=0)
        itens = []
        for c in await conn.fetch(SQL_CARAS, meia_noite, cfg["caro_no_dia"] / cotacao):
            marca = hashlib.sha256(c["chave"].encode()).hexdigest()[:16]
            if await _reservar(conn, f"{CHAVE}:caro:{local:%Y-%m-%d}:{marca}"):
                quem = f" com {c['pessoa']}" if c["pessoa"] else ""
                itens.append(f"- {TIPOS.get(c['tipo'], 'Outro')} de {c['agente']}{quem}: "
                             f"{_reais(float(c['custo']) * cotacao)}")
        if itens:
            avisos.append((f"Consumo acima de {_reais(cfg['caro_no_dia'])} hoje",
                           "\n".join(itens) + "\n\nO limite se muda em Analytics → Consumo."))
    return avisos


async def vigiar(agora: datetime | None = None, avisar=None) -> None:
    """Roda depois de cada coleta. ⚠️ Nunca levanta: o coletor vem primeiro."""
    try:
        async with sessao(role="service_role") as conn:
            avisos = await _a_avisar(conn, agora or datetime.now(timezone.utc))
        if avisos and avisar is None:
            from app.routers.mcp_alerta import avisar_administradores as avisar
        for assunto, detalhe in avisos:
            await avisar("nina", assunto, detalhe, "atencao")
    except Exception:  # noqa: BLE001
        logger.exception("Não conferi o teto de consumo de IA.")
