"""Pedido com volta — spec `docs/superpowers/specs/2026-11-30-pedido-com-volta-design.md`.

Todo `avisar_administrador` vira um pedido (`pedidos_agente`, migração 049).
O administrador responde pelo cartão na própria mensagem do alerta, e a
resposta volta a QUEM PEDIU — na conversa dessa pessoa com o agente, como
recado com push — e o agente ganha um turno para retomar o trabalho.

Nasceu de três respostas do Erick que morreram na conversa errada (30/11/2026):
"devolve para o Gustavo…" dito ao Guardi do Gustavo numa sessão que não sabia
quem era o Gustavo; a correção da Nina que o Nicholson nunca soube; a decisão
sobre o "Oráculo" sem caminho até o Nicholson.

⚠️ **Quem pediu é decidido aqui, nunca pelo agente** (`decidir_solicitante`):
uma pessoa com turno aberto com o agente; senão o dono, se for Guardi; senão
ninguém. Ambíguo = sem volta — mandar a resposta do administrador à pessoa
errada é pior que não mandar.

⚠️ A retomada passa pela porta única (`disparar_turno`, numa etapa da
`passada` do disparador), com lease por carimbo e o adiamento do lembrete.

A parte de cima é pura; a de baixo fala com o banco.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta

import asyncpg

from app.dependencies import normalizar_agent_id
from app.email.regras import como_dado_externo

logger = logging.getLogger(__name__)

PREFIXO_RUN = "hsos-pedido-"
CABECALHO_RETOMADA = "[Resposta ao seu pedido — "
ADIAMENTO = timedelta(minutes=2)
ADIAMENTO_MAX = timedelta(minutes=30)
TETO_RESPOSTA = 4000
MEDIA_TIPO = "pedido_agente"


def decidir_solicitante(com_turno_aberto: list[str], dono: str | None) -> str | None:
    """Quem pediu: a ÚNICA pessoa com turno aberto; senão o dono do Guardi;
    senão ninguém. Duas pessoas conversando com a Nina ao mesmo tempo = não
    dá para saber de quem era o pedido."""
    pessoas = sorted(set(com_turno_aberto))
    if len(pessoas) == 1:
        return pessoas[0]
    if not pessoas:
        return dono
    return None


def _primeiro(nome: str | None) -> str:
    p = re.sub(r"[\[\]\n\r]", "", (nome or "").strip().split(" ")[0])[:40]
    return p or "?"


def recado_de_volta(admin: str | None, assunto: str, resposta: str) -> str:
    return (f"↩️ **{_primeiro(admin)} respondeu ao pedido** — {assunto.strip()}\n\n"
            f"{resposta.strip()}")


def mensagem_retomada(nome: str | None, admin: str | None, assunto: str, resposta: str) -> str:
    # ⚠️ O `assunto` foi escrito pelo agente (às vezes copiado de quem pediu):
    # vai DENTRO do bloco de dado externo, nunca no texto da instrução
    # (revisão de segurança, 30/11/2026).
    dado = f"Assunto do seu pedido: {assunto.strip()}\n\nResposta:\n{resposta}"
    return (
        f"{CABECALHO_RETOMADA}{_primeiro(nome)}]\n"
        "Você pediu algo ao administrador do HS.OS (o assunto está no bloco abaixo). "
        f"{_primeiro(admin)} respondeu — a resposta já está nesta conversa e "
        f"{_primeiro(nome)} já a leu. Se ela destrava trabalho seu (refazer uma "
        "consulta, acionar quem você ia acionar, terminar o que ficou parado), retome "
        "agora e diga o resultado. Se não há nada a fazer, responda só `NO_REPLY` — não "
        "repita nem resuma a resposta.\n"
        + como_dado_externo(dado, origem="seu pedido e a resposta do administrador")
    )


def media_do_pedido(pedido_id: str) -> list[dict]:
    return [{"type": MEDIA_TIPO, "id": pedido_id}]


# ── Banco ────────────────────────────────────────────────────────────────────

SQL_COM_TURNO_ABERTO = """
    SELECT DISTINCT user_id::text AS user_id
      FROM public.agent_runs
     WHERE regexp_replace(lower(btrim(agent_id)), '^openclaw:', '') = $1
       AND user_id IS NOT NULL
       AND message_id IS NULL
       AND redireciona_para IS NULL
       AND coleta_encerrada_em IS NULL
       AND criado_em > now() - make_interval(secs => $2)
"""

SQL_DONO = """
    SELECT dono_id::text FROM public.agent_profiles
     WHERE regexp_replace(lower(btrim(agent_id)), '^openclaw:', '') = $1
       AND dono_id IS NOT NULL
     LIMIT 1
"""

SQL_INSERIR = """
    INSERT INTO public.pedidos_agente (agent_id, solicitante_id, assunto, detalhe, gravidade)
    VALUES ($1, $2::uuid, $3, $4, $5)
    RETURNING id::text
"""

_COLUNAS = """
    SELECT p.id::text AS id, p.agent_id, p.assunto, p.detalhe, p.gravidade, p.status,
           p.criado_em, p.solicitante_id::text AS solicitante_id,
           s.full_name AS solicitante_nome,
           p.fechado_por::text AS fechado_por, f.full_name AS fechado_por_nome,
           p.fechado_em, p.resposta, p.motivo, p.retomada,
           a.full_name AS em_andamento_por_nome, p.em_andamento_em
      FROM public.pedidos_agente p
      LEFT JOIN public.profiles s ON s.id = p.solicitante_id
      LEFT JOIN public.profiles f ON f.id = p.fechado_por
      LEFT JOIN public.profiles a ON a.id = p.em_andamento_por
"""

SQL_VER = _COLUNAS + " WHERE p.id = $1::uuid"

# A fila: filtros opcionais por status (lista) e agente; os vivos primeiro.
SQL_LISTAR = _COLUNAS + """
     WHERE ($1::text[] IS NULL OR p.status = ANY($1::text[]))
       AND ($2::text IS NULL OR p.agent_id = $2)
     ORDER BY (p.status IN ('aberto', 'em_andamento')) DESC, p.criado_em DESC
     LIMIT 200
"""

SQL_AGENTES = "SELECT DISTINCT agent_id FROM public.pedidos_agente ORDER BY agent_id"

STATUS = ("aberto", "em_andamento", "respondido", "resolvido")

SQL_ANDAMENTO = """
    UPDATE public.pedidos_agente
       SET status = 'em_andamento', em_andamento_por = $2::uuid, em_andamento_em = now()
     WHERE id = $1::uuid AND status = 'aberto'
    RETURNING id
"""

# Condicional a estar vivo: dois administradores (ou dois cliques) não dão duas voltas.
SQL_RESPONDER = """
    UPDATE public.pedidos_agente
       SET status = 'respondido', fechado_por = $2::uuid, fechado_em = now(),
           resposta = $3, retomada = 'agendada', retomar_em = now()
     WHERE id = $1::uuid AND status IN ('aberto', 'em_andamento')
       AND solicitante_id IS NOT NULL
    RETURNING agent_id, solicitante_id::text AS solicitante_id, assunto
"""

# Resolver sem responder exige o motivo: é o histórico da fila (30/11/2026).
SQL_RESOLVER = """
    UPDATE public.pedidos_agente
       SET status = 'resolvido', fechado_por = $2::uuid, fechado_em = now(), motivo = $3
     WHERE id = $1::uuid AND status IN ('aberto', 'em_andamento')
    RETURNING id
"""

SQL_RECADO = """
    INSERT INTO public.conversations (agent_id, user_id, role, content)
    VALUES ($1, $2::uuid, 'agent', $3)
"""

SQL_NOME = "SELECT full_name FROM public.profiles WHERE id = $1::uuid"

SQL_RESERVAR = """
    UPDATE public.pedidos_agente p SET disparando_em = now()
     WHERE p.id IN (SELECT x.id FROM public.pedidos_agente x
                     WHERE x.retomada = 'agendada' AND x.retomar_em <= now()
                       AND (x.disparando_em IS NULL
                            OR x.disparando_em < now() - interval '10 minutes')
                     ORDER BY x.retomar_em
                     LIMIT 5
                     FOR UPDATE SKIP LOCKED)
    RETURNING p.id::text AS id, p.agent_id, p.solicitante_id::text AS solicitante_id,
              p.assunto, p.resposta, p.fechado_por::text AS fechado_por,
              p.retomada_pendente_desde, p.disparando_em
"""

SQL_MARCAR = """
    UPDATE public.pedidos_agente
       SET retomada = $3, disparando_em = NULL,
           retomar_em = COALESCE($4, retomar_em),
           retomada_pendente_desde = CASE WHEN $3 = 'agendada'
                                          THEN COALESCE(retomada_pendente_desde, $5)
                                          ELSE NULL END
     WHERE id = $1::uuid AND disparando_em = $2
    RETURNING id
"""

_avisou_sem_049 = False


async def quem_pediu(conn, agent_id: str) -> str | None:
    from app.routers.mcp_anexos import JANELA_TURNO_S
    agente = normalizar_agent_id(agent_id)
    abertos = [r["user_id"] for r in await conn.fetch(SQL_COM_TURNO_ABERTO, agente,
                                                       float(JANELA_TURNO_S))]
    dono = None if abertos else await conn.fetchval(SQL_DONO, agente)
    return decidir_solicitante(abertos, dono)


async def registrar(conn, agent_id: str, assunto: str, detalhe: str, gravidade: str) -> str | None:
    """Abre o pedido. Best-effort num savepoint: sem a 049, ou com qualquer
    falha aqui, o alerta continua chegando — só sem o cartão."""
    global _avisou_sem_049
    try:
        async with conn.transaction():
            solicitante = await quem_pediu(conn, agent_id)
            return await conn.fetchval(SQL_INSERIR, agent_id, solicitante, assunto,
                                       detalhe, gravidade)
    except asyncpg.UndefinedTableError:
        if not _avisou_sem_049:
            _avisou_sem_049 = True
            logger.warning("Pedido com volta parado: aplicar a migração 049.")
        return None
    except Exception:  # noqa: BLE001 — o alerta é o que importa
        logger.exception("Pedido do alerta de %s não registrado.", agent_id)
        return None


async def ver(conn, pedido_id: str) -> dict | None:
    r = await conn.fetchrow(SQL_VER, pedido_id)
    return dict(r) if r else None


async def responder(conn, pedido_id: str, admin_id: str, admin_nome: str | None,
                    texto: str) -> bool:
    """Fecha como respondido, grava o recado na conversa de quem pediu e agenda
    a retomada — tudo na mesma transação. False = não estava aberto (ou não
    tinha a quem voltar)."""
    async with conn.transaction():
        r = await conn.fetchrow(SQL_RESPONDER, pedido_id, admin_id, texto)
        if not r:
            return False
        await conn.execute(SQL_RECADO, r["agent_id"], r["solicitante_id"],
                           recado_de_volta(admin_nome, r["assunto"], texto))
    return True


async def resolver(conn, pedido_id: str, admin_id: str, motivo: str) -> bool:
    return bool(await conn.fetchval(SQL_RESOLVER, pedido_id, admin_id, motivo))


async def em_andamento(conn, pedido_id: str, admin_id: str) -> bool:
    return bool(await conn.fetchval(SQL_ANDAMENTO, pedido_id, admin_id))


async def listar(conn, status: list[str] | None, agente: str | None) -> list[dict]:
    return [dict(r) for r in await conn.fetch(SQL_LISTAR, status or None, agente or None)]


async def agentes(conn) -> list[str]:
    return [r["agent_id"] for r in await conn.fetch(SQL_AGENTES)]


async def retomar_um(sessao_fn, p: dict, agora: datetime, disparar) -> None:
    from app.disparador_lembretes import SQL_TURNO_ABERTO
    from app.routers.mcp_anexos import JANELA_TURNO_S

    carimbo = p["disparando_em"]
    agente = normalizar_agent_id(p["agent_id"])

    async def marcar(estado, proximo=None):
        async with sessao_fn(role="service_role") as conn:
            return await conn.fetchval(SQL_MARCAR, p["id"], carimbo, estado, proximo, agora)

    async with sessao_fn(role="service_role") as conn:
        aberto = bool(await conn.fetchval(SQL_TURNO_ABERTO, agente, float(JANELA_TURNO_S)))
        nome = await conn.fetchval(SQL_NOME, p["solicitante_id"])
        admin = await conn.fetchval(SQL_NOME, p["fechado_por"]) if p.get("fechado_por") else None

    if aberto:
        desde = p.get("retomada_pendente_desde")
        if desde is not None and agora - desde >= ADIAMENTO_MAX:
            await marcar("pulada")
        else:
            await marcar("agendada", agora + ADIAMENTO)
        return
    try:
        await disparar(p["agent_id"], p["solicitante_id"],
                       mensagem_retomada(nome, admin, p["assunto"], p["resposta"] or ""),
                       prefixo=PREFIXO_RUN)
    except Exception as e:  # noqa: BLE001 — o recado já foi
        logger.warning("Pedido %s: retomada não abriu: %s", p["id"], e)
        await marcar("erro")
        return
    await marcar("feita")


async def etapa_retomadas(sessao_fn, agora: datetime, disparar=None) -> int:
    """Uma etapa da `passada`. Um pedido quebrado não para os outros."""
    global _avisou_sem_049
    if disparar is None:
        from app.routers.conversations import disparar_turno as disparar
    try:
        async with sessao_fn(role="service_role") as conn:
            reservados = [dict(r) for r in await conn.fetch(SQL_RESERVAR)]
    except asyncpg.UndefinedTableError:
        if not _avisou_sem_049:
            _avisou_sem_049 = True
            logger.warning("Retomada de pedidos parada: aplicar a migração 049.")
        return 0
    for p in reservados:
        try:
            await retomar_um(sessao_fn, p, agora, disparar)
        except Exception:  # noqa: BLE001
            logger.exception("Pedido %s quebrou na retomada.", p["id"])
    return len(reservados)
