"""Rastro do erro que chegou a alguém — a fonte da aba Erros (item 4.7, 09/12/2026).

⚠️ **Até aqui nenhum erro de pedido deixava rastro no banco.** O `/reply`
devolvia `status="erro"` para a tela, o canal publicava o aviso de falha, o 500
saía com uma referência — e o que sobrava era a tela de quem pediu e o log do
serviço. Para saber "quantas vezes o agente X falhou esta semana" alguém teria
que ler log. Spec: `docs/superpowers/specs/2026-12-08-aba-erros-design.md`.

⚠️ **Gravar aqui NUNCA pode atrasar nem derrubar a entrega.** `disparar` agenda
a gravação numa tarefa solta e volta na hora; `registrar` engole tudo e só loga.
O caminho do chat chama `disparar`, nunca `await registrar(...)` direto.

**O que não entra:** o texto da conversa. `detalhe` é o motivo técnico curto —
a exceção do gateway, a rota do 500 — com teto de 500 caracteres no banco.

**Motivo é chave, não frase.** As classes de falha do provedor são as de
`app/gateway/falhas.py` (a mesma tabela que traduz o aviso para a pessoa); as
nossas estão em `MOTIVOS` abaixo. A tela mostra o rótulo em português, que mora
aqui também para o resumo semanal.
"""
from __future__ import annotations

import asyncio
import logging

from app.database import sessao
from app.gateway.falhas import classe_da_falha

logger = logging.getLogger(__name__)

RECURSOS = frozenset({"chat", "canal", "varredura", "briefing", "servidor"})

MOTIVOS: dict[str, str] = {
    # Classes do provedor (app/gateway/falhas.py)
    "billing": "Provedor de IA sem crédito",
    "rate_limit": "Provedor de IA no limite de uso",
    "overloaded": "Provedor de IA sobrecarregado",
    "server_error": "Provedor de IA com erro",
    "timeout": "Resposta demorou demais",
    "auth": "Provedor de IA recusou o acesso",
    "model_not_found": "Modelo do agente não existe",
    "empty_response": "Provedor devolveu resposta vazia",
    "context_overflow": "Conversa grande demais para o modelo",
    "conexao": "Sem conexão com o provedor de IA",
    "formato": "Provedor recusou o pedido",
    "incompleta": "Tarefa não terminou",
    "desconhecida": "Falhou sem motivo informado",
    # Nossos
    "gateway": "Gateway fora do ar ou recusou",
    "sem_texto": "Agente terminou sem escrever resposta",
    "compactacao": "Não consegui reduzir a conversa",
    "sem_resposta": "Agente não respondeu no canal",
    "erro_interno": "Erro interno no servidor",
    "briefing_atrasado": "Briefing não saiu na hora (refeito)",
    "briefing_nao_saiu": "Briefing não saiu nem refeito",
    "acao_falhou": "Ação aprovada falhou ao executar",
    "abandonado": "Resposta se perdeu — o sistema desistiu de buscá-la",
}

_TETO_DETALHE = 500

# Tarefas soltas precisam de referência forte, senão o coletor de lixo do
# asyncio pode apagá-las no meio (aviso da própria documentação do Python).
_EM_VOO: set[asyncio.Task] = set()


def rotulo(motivo: str) -> str:
    return MOTIVOS.get(motivo, motivo)


def motivo_do_texto(texto: str) -> str | None:
    """A classe da falha do provedor num texto já traduzido, ou `None`."""
    return classe_da_falha(texto)


def _curto(detalhe: str | None) -> str | None:
    if not detalhe:
        return None
    d = " ".join(str(detalhe).split())
    return d[:_TETO_DETALHE - 1] + "…" if len(d) > _TETO_DETALHE else d


SQL_GRAVAR = """
INSERT INTO public.erros_de_pedido
       (agent_id, user_id, recurso, motivo, detalhe, referencia, run_id)
VALUES ($1, $2::uuid, $3, $4, $5, $6, $7)
ON CONFLICT (run_id, motivo) WHERE run_id IS NOT NULL DO NOTHING
"""


async def registrar(recurso: str, motivo: str, *, agent_id: str | None = None,
                    user_id: str | None = None, detalhe: str | None = None,
                    referencia: str | None = None, run_id: str | None = None,
                    sessao_fn=sessao) -> None:
    """Grava uma linha. **Nunca levanta** — o erro de rastrear não é do usuário."""
    if recurso not in RECURSOS:
        logger.warning("Erro de pedido com recurso desconhecido %r; gravo como servidor.", recurso)
        recurso = "servidor"
    try:
        async with sessao_fn(role="service_role") as conn:
            await conn.execute(SQL_GRAVAR, agent_id, user_id or None, recurso, motivo,
                               _curto(detalhe), referencia, run_id)
    except Exception as e:  # noqa: BLE001 — sem a 057 ou com o banco fora, segue
        logger.warning("Não registrei o erro de pedido (%s/%s): %s", recurso, motivo, e)


def disparar(recurso: str, motivo: str, **kw) -> None:
    """Agenda `registrar` e volta na hora. Para o caminho de resposta."""
    try:
        tarefa = asyncio.get_running_loop().create_task(registrar(recurso, motivo, **kw))
    except RuntimeError:  # sem laço (chamada síncrona fora do servidor)
        logger.warning("Erro de pedido sem laço para gravar (%s/%s).", recurso, motivo)
        return
    _EM_VOO.add(tarefa)
    tarefa.add_done_callback(_EM_VOO.discard)


# ─────────────────────────────────────────────────────────────────────────────
# Leitura — aba Erros e resumo semanal
# ─────────────────────────────────────────────────────────────────────────────

# As ações aprovadas que falharam já tinham rastro (`acoes_pendentes.erro`):
# entram por UNION em vez de serem copiadas.
SQL_ERROS = """
SELECT e.id::text AS id, e.quando, e.agent_id, e.user_id::text AS user_id,
       e.recurso, e.motivo, e.detalhe, e.referencia
  FROM public.erros_de_pedido e
 WHERE e.quando >= $1 AND e.quando < $2
UNION ALL
SELECT a.id::text, COALESCE(a.decidido_em, a.criado_em), a.agent_id, a.user_id::text,
       'acao', 'acao_falhou',
       left(COALESCE(a.sistema || ': ', '') || COALESCE(a.erro, ''), 500), NULL
  FROM public.acoes_pendentes a
 WHERE a.status = 'erro'
   AND COALESCE(a.decidido_em, a.criado_em) >= $1
   AND COALESCE(a.decidido_em, a.criado_em) < $2
 ORDER BY 2 DESC
 LIMIT 5000
"""

# ⚠️ **Pedidos = mensagens das pessoas, não `agent_runs`.** A `agent_runs` é
# podada aos 7 dias pelo vigia de sessões (`vigia_sessoes.py`): num período de
# 30 dias a taxa sairia com o denominador de uma semana só.
SQL_PEDIDOS = """
SELECT count(*) FROM public.conversations
 WHERE role = 'user' AND created_at >= $1 AND created_at < $2
"""

SQL_CONTAR_ERROS = """
SELECT (SELECT count(*) FROM public.erros_de_pedido WHERE quando >= $1 AND quando < $2)
     + (SELECT count(*) FROM public.acoes_pendentes
         WHERE status = 'erro'
           AND COALESCE(decidido_em, criado_em) >= $1
           AND COALESCE(decidido_em, criado_em) < $2)
"""

LIMITE_LISTA = 200


def agrupar(linhas: list[dict]) -> list[dict]:
    """Mesmo motivo, mesmo agente e mesmo recurso viram uma linha.

    Ordem: mais vezes primeiro; empate, o mais recente. `linhas` vem do mais
    recente para o mais antigo, então a primeira vista de cada grupo é a última vez.
    """
    grupos: dict[tuple, dict] = {}
    for l in linhas:
        chave = (l["motivo"], l.get("agent_id"), l["recurso"])
        g = grupos.get(chave)
        if g is None:
            g = grupos[chave] = {
                "motivo": l["motivo"], "rotulo": rotulo(l["motivo"]),
                "agente": l.get("agent_id"), "recurso": l["recurso"],
                "vezes": 0, "_pessoas": set(), "ultima": l["quando"],
            }
        g["vezes"] += 1
        if l.get("user_id"):
            g["_pessoas"].add(l["user_id"])
    saida = []
    for g in grupos.values():
        g["pessoas"] = len(g.pop("_pessoas"))
        saida.append(g)
    saida.sort(key=lambda g: (-g["vezes"], -_ts(g["ultima"])))
    return saida


def _ts(quando) -> float:
    try:
        return quando.timestamp()
    except AttributeError:
        return 0.0


async def relatorio(conn, inicio, fim) -> dict:
    """Resumo, grupos e lista do período [inicio, fim), com o anterior de mesmo tamanho."""
    linhas = [dict(r) for r in await conn.fetch(SQL_ERROS, inicio, fim)]
    pedidos = await conn.fetchval(SQL_PEDIDOS, inicio, fim) or 0
    antes_ini = inicio - (fim - inicio)
    anterior = {
        "erros": await conn.fetchval(SQL_CONTAR_ERROS, antes_ini, inicio) or 0,
        "pedidos": await conn.fetchval(SQL_PEDIDOS, antes_ini, inicio) or 0,
    }
    agentes = {r["agent_id"]: r["name"] for r in await conn.fetch(
        "SELECT agent_id, name FROM public.agent_profiles WHERE name IS NOT NULL")}
    ids = sorted({l["user_id"] for l in linhas if l.get("user_id")})
    pessoas = {r["id"]: r["nome"] for r in await conn.fetch(
        "SELECT id::text AS id, COALESCE(full_name, split_part(email, '@', 1)) AS nome "
        "  FROM public.profiles WHERE id = ANY($1::uuid[])", ids)} if ids else {}

    grupos = agrupar(linhas)
    for g in grupos:
        g["nome"] = agentes.get(g["agente"])
    lista = [{
        "id": l["id"], "quando": l["quando"], "agente": l.get("agent_id"),
        "nome": agentes.get(l.get("agent_id")), "recurso": l["recurso"],
        "motivo": l["motivo"], "rotulo": rotulo(l["motivo"]),
        "detalhe": l.get("detalhe"), "referencia": l.get("referencia"),
        "pessoa": pessoas.get(l.get("user_id")) if l.get("user_id") else None,
    } for l in linhas[:LIMITE_LISTA]]
    return {
        "resumo": {"erros": len(linhas), "pedidos": pedidos, "pessoas": len(ids)},
        "anterior": anterior,
        "grupos": grupos,
        "lista": lista,
    }


# ─────────────────────────────────────────────────────────────────────────────
# Resumo semanal — segunda, a partir das 08:00 de Brasília
# ─────────────────────────────────────────────────────────────────────────────

HORA_DO_RESUMO = 8


def semana_do_resumo(agora):
    """A semana fechada que o resumo de `agora` cobre, ou `None` se não é a hora.

    Só segunda a partir das 08:00 (Brasília). Cobre de segunda a domingo da
    semana anterior: [segunda passada 00:00, esta segunda 00:00).
    """
    from datetime import datetime, time, timedelta
    from app.fuso import BRASILIA
    local = agora.astimezone(BRASILIA)
    if local.weekday() != 0 or local.hour < HORA_DO_RESUMO:
        return None
    fim = datetime.combine(local.date(), time.min, BRASILIA)
    return fim - timedelta(days=7), fim


def texto_do_resumo(r: dict) -> tuple[str, str]:
    """(assunto, detalhe) do aviso a partir do `relatorio` da semana."""
    erros, pedidos = r["resumo"]["erros"], r["resumo"]["pedidos"]
    antes = r["anterior"]["erros"]
    if erros == 0:
        return ("Semana sem erros", f"Nenhum pedido terminou em erro na semana passada "
                f"({pedidos} mensagens a agentes). Na semana anterior: {antes}.")
    taxa = f"{100 * erros / pedidos:.1f}%".replace(".", ",") if pedidos else "—"
    linhas = [f"**{erros}** erros em {pedidos} mensagens a agentes ({taxa}); "
              f"{r['resumo']['pessoas']} pessoas viram pelo menos um. "
              f"Semana anterior: {antes}.", "", "O que mais se repetiu:"]
    for g in r["grupos"][:5]:
        quem = g.get("nome") or g.get("agente") or "sem agente"
        linhas.append(f"- {g['rotulo']} — {quem}, {g['recurso']}: {g['vezes']}×")
    linhas += ["", "Lista completa em Analytics → Erros."]
    return (f"Semana: {erros} erros", "\n".join(linhas))


async def resumo_semanal(agora=None, sessao_fn=sessao) -> bool:
    """Manda o resumo da semana aos administradores, uma vez por segunda.

    A reserva em `app_settings` é atômica (`ON CONFLICT DO NOTHING RETURNING`):
    roda nos dois workers do uvicorn e só um manda — mesma forma do guardião de
    briefings. Devolve `True` se mandou.
    """
    import json
    from datetime import datetime, timezone
    agora = agora or datetime.now(timezone.utc)
    semana = semana_do_resumo(agora)
    if semana is None:
        return False
    inicio, fim = semana
    async with sessao_fn(role="service_role") as conn:
        if not await conn.fetchval(
                "INSERT INTO public.app_settings (key, value, updated_at) "
                "VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO NOTHING RETURNING true",
                f"resumo_erros:{fim.date().isoformat()}",
                json.dumps({"enviado_em": agora.isoformat()})):
            return False
        r = await relatorio(conn, inicio, fim)
    assunto, detalhe = texto_do_resumo(r)
    # Import tardio: o router de alerta puxa muita coisa.
    from app.routers.mcp_alerta import avisar_administradores
    await avisar_administradores("nina", assunto, detalhe, "informativo")
    return True
