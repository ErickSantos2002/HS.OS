"""Copia o consumo medido pelo gateway para `usage_events`.

**Fonte: `sessions.usage`**, que devolve o consumo de cada conversa em quartos
de hora (UTC), com o cache separado. Uma linha por conversa e quarto de hora.

⚠️ **Não volte para o `totalTokens` do `sessions.list`.** Ele parece acumulado e
é o contexto do último turno: somando as diferenças dele, o painel perdeu 12% da
entrada e 134 M de tokens de cache em uma semana de dezembro/2026.

⚠️ **A identidade é o `sessionId`, não a chave.** O "Limpar" arquiva a conversa
sob uma chave nova e mantém o `sessionId`; pela chave, ela contaria duas vezes.

As linhas antigas (`source='session_delta'`) continuam na tabela, e quem soma
consumo **tem que** usar `SEM_DOBRA`. O preço é de `app/precos.py`.
"""

import asyncio
import logging
import os
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from app import precos
from app.database import sessao
from app.gateway import config as cfg
from app.gateway.client import ErroGateway, agents_list_em_cache, obter_cliente

logger = logging.getLogger(__name__)

# Quanto do passado é reconstruído para um agente nunca medido por aqui.
_DIAS_DO_PASSADO = 40

# De quanto em quanto tempo todos os agentes são lidos, e não só os que andaram:
# pega a conversa que nasceu e foi arquivada entre dois ciclos.
_VARREDURA_S = 3600

# Condição para somar `usage_events u` sem contar duas vezes: a medida antiga só
# vale no dia (UTC) em que o agente não tem nenhuma medida nova.
SEM_DOBRA = """(u.source <> 'session_delta' OR NOT EXISTS (
                SELECT 1 FROM public.usage_events n
                 WHERE n.agent_id = u.agent_id AND n.source = 'trajectory'
                   AND n.ts >= date_trunc('day', u.ts, 'UTC')
                   AND n.ts <  date_trunc('day', u.ts, 'UTC') + interval '1 day'))"""

# agente → última atividade já coletada; e quando foi a última varredura.
_visto: dict[str, float] = {}
_varrido_em: float | None = None


def intervalo() -> int:
    """Segundos entre coletas. `0` desliga."""
    try:
        return max(0, int(os.environ.get("COLETOR_USO_SEGUNDOS", "300")))
    except ValueError:
        return 300


def _dono_da_sessao(sufixo: str) -> str | None:
    """O id da pessoa numa chave `hsos-<uuid>`, ou None. Sufixo que não é UUID
    (sessão de conferência, `hsos-<uuid>-algo`) não é pessoa: em 17/12/2026 um
    assim estourou o INSERT e derrubou o ciclo inteiro por uma hora."""
    if not sufixo.startswith("hsos-"):
        return None
    try:
        return str(uuid.UUID(sufixo[len("hsos-"):]))
    except ValueError:
        return None


def _que_andaram(sessoes: list, visto: dict) -> dict[str, float]:
    """agente → última atividade, só de quem se mexeu desde a última leitura."""
    ultimo: dict[str, float] = {}
    for s in sessoes:
        partes = (s.get("key") or "").split(":")
        quando = s.get("updatedAt")
        if len(partes) < 3 or partes[0] != "agent" or not isinstance(quando, (int, float)):
            continue
        ultimo[partes[1]] = max(quando, ultimo.get(partes[1], 0))
    return {a: q for a, q in ultimo.items() if q > visto.get(a, 0)}


def _desde(ultima: date | None, hoje: date) -> date:
    """O primeiro dia a buscar. Um dia de folga cobre a virada do dia."""
    if ultima is None:
        return hoje - timedelta(days=_DIAS_DO_PASSADO)
    return min(ultima, hoje) - timedelta(days=1)


def _modelo_do_dia(uso: dict, dia: str, padrao: str | None) -> str | None:
    """O modelo que mais consumiu no dia: o quarto de hora não diz qual foi."""
    do_dia = [m for m in uso.get("dailyModelUsage") or []
              if m.get("date") == dia and m.get("tokens")]
    if do_dia:
        return max(do_dia, key=lambda m: m["tokens"]).get("model") or padrao
    return padrao


def _especie(sufixo: str, user_id: str | None) -> str:
    # `kind` tem CHECK no banco. `subagent` antes de `cron`: subagente disparado
    # por cron tem as duas marcas e conta como subagente.
    if user_id:
        return "dm"
    marcado = f":{sufixo}:"
    for especie in ("subagent", "cron", "channel"):
        if f":{especie}:" in marcado:
            return especie
    return "unknown"


def _linhas(agente: str, s: dict) -> list[dict]:
    """As linhas de uma conversa do `sessions.usage`."""
    uso, sid = s.get("usage") or {}, s.get("sessionId")
    if not sid:
        return []
    chave = s.get("key") or ""
    sufixo = ":".join(chave.split(":")[2:])
    user_id = _dono_da_sessao(sufixo)
    linhas = []
    for q in uso.get("utcQuarterHourTokenUsage") or []:
        nova, cache, saida = (int(q.get(c) or 0) for c in ("input", "cacheRead", "output"))
        # Escrita de cache é cobrada como entrada nova.
        nova += int(q.get("cacheWrite") or 0)
        total = nova + cache + saida
        if total <= 0:
            continue
        ts = (datetime.fromisoformat(q["date"]).replace(tzinfo=timezone.utc)
              + timedelta(minutes=15 * int(q["quarterIndex"])))
        modelo = _modelo_do_dia(uso, q["date"], s.get("model"))
        custo = precos.custo_usd(modelo, ts, nova, cache, saida)
        if custo is None and q.get("totalCost"):
            custo = round(Decimal(str(q["totalCost"])), 6)
        linhas.append({
            "external_id": f"uso:{sid}:{q['date']}:{q['quarterIndex']}",
            "ts": ts, "agente": agente, "modelo": modelo,
            "especie": _especie(sufixo, user_id), "chave": chave,
            "label": "Conversa encerrada" if sufixo == sid else sufixo,
            "user_id": user_id,
            # A entrada INCLUI o cache, como em `/uso/importar`: a taxa de cache
            # da tela é cache ÷ entrada.
            "entrada": nova + cache, "saida": saida, "cache": cache,
            "total": total, "custo": custo,
        })
    return linhas


# No conflito, só os números mudam: a conversa arquivada volta sem a pessoa na
# chave, e regravar tudo apagaria de quem ela era. Retrato menor é cache velho
# do gateway, não consumo devolvido.
_GRAVAR = """
    INSERT INTO public.usage_events
           (external_id, ts, agent_id, model, kind, session_key, label, user_id,
            input_tokens, output_tokens, cached_tokens, total_tokens, cost_usd, source)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8::uuid, $9, $10, $11, $12, $13, 'trajectory')
    ON CONFLICT (external_id) DO UPDATE SET
           model = EXCLUDED.model, input_tokens = EXCLUDED.input_tokens,
           output_tokens = EXCLUDED.output_tokens, cached_tokens = EXCLUDED.cached_tokens,
           total_tokens = EXCLUDED.total_tokens, cost_usd = EXCLUDED.cost_usd
     WHERE EXCLUDED.total_tokens >= usage_events.total_tokens
"""


async def _coletar_agente(cliente, agente: str, ultima: date | None) -> tuple[int, bool]:
    """Lê e grava um agente. Devolve `(linhas, retrato completo?)`."""
    hoje = datetime.now(timezone.utc).date()
    r = await cliente.chamar("sessions.usage", {
        "agentId": agente, "limit": 1000,
        "startDate": _desde(ultima, hoje).isoformat(),
        # Um dia à frente: o gateway pode ler a data no fuso dele.
        "endDate": (hoje + timedelta(days=1)).isoformat(),
    })
    completo = (r.get("cacheStatus") or {}).get("status", "fresh") == "fresh"
    if ultima is None and not completo:
        # Meio histórico gravado faria o próximo ciclo buscar só de ontem para
        # cá, e o buraco ficaria para sempre.
        return 0, False
    linhas = [tuple(l.values()) for s in r.get("sessions") or [] for l in _linhas(agente, s)]
    if linhas:
        async with sessao(role="service_role") as conn:
            await conn.executemany(_GRAVAR, linhas)
    return len(linhas), completo


async def _coletar(cliente) -> dict:
    global _varrido_em
    sessoes = (await cliente.chamar("sessions.list", {"limit": 1000})).get("sessions") or []
    andaram = _que_andaram(sessoes, _visto)
    varrer = _varrido_em is None or time.monotonic() - _varrido_em >= _VARREDURA_S
    if varrer:
        for a in (await agents_list_em_cache(cliente)).get("agents") or []:
            if a.get("id"):
                andaram.setdefault(a["id"], _visto.get(a["id"], 0))
    if not andaram:
        return {"ok": True, "agentes": 0, "eventos": 0}

    async with sessao(role="service_role") as conn:
        ultimas = {l["agent_id"]: l["dia"] for l in await conn.fetch(
            "SELECT agent_id, (max(ts) AT TIME ZONE 'UTC')::date AS dia "
            "  FROM public.usage_events WHERE source = 'trajectory' GROUP BY agent_id")}

    gravados = 0
    for agente, quando in andaram.items():
        try:
            n, completo = await _coletar_agente(cliente, agente, ultimas.get(agente))
        except Exception as e:  # noqa: BLE001 — um agente ruim não derruba os outros
            logger.warning("Coletor: consumo de %s falhou: %s", agente, e)
            continue
        gravados += n
        if completo:
            _visto[agente] = quando
    if varrer:
        _varrido_em = time.monotonic()
    if gravados:
        logger.info("Coletor: %d linha(s) de %d agente(s).", gravados, len(andaram))
    return {"ok": True, "agentes": len(andaram), "eventos": gravados}


async def coletar_uma_vez() -> dict:
    """Uma passada: lê o gateway e grava. Devolve o que fez."""
    try:
        c = await cfg.carregar()
        if not c.configurado:
            return {"ok": False, "motivo": "gateway não configurado"}
        # Sem trava entre réplicas: regravar o mesmo quarto de hora não soma.
        return await _coletar(obter_cliente(c.url, c.token))
    except (ErroGateway, OSError) as e:
        logger.warning("Coletor: o gateway não respondeu: %s", e)
        return {"ok": False, "motivo": str(e)}


async def rodar(parar: asyncio.Event) -> None:
    """Laço de fundo. Uma coleta imediata e depois a cada `intervalo()`."""
    seg = intervalo()
    if not seg:
        logger.info("Coletor de uso desligado (COLETOR_USO_SEGUNDOS=0).")
        return
    logger.info("Coletor de uso a cada %ds.", seg)
    while not parar.is_set():
        try:
            await coletar_uma_vez()
            from app import consumo   # tardio: ele importa o SEM_DOBRA daqui
            await consumo.vigiar()
        except Exception:  # noqa: BLE001
            # Um ciclo que falha não pode derrubar o laço: o gateway cai, o
            # túnel reinicia, e o coletor tem que estar lá quando voltar.
            logger.exception("Coletor de uso falhou num ciclo; segue no próximo.")
        try:
            await asyncio.wait_for(parar.wait(), timeout=seg)
        except asyncio.TimeoutError:
            pass
