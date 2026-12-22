"""Operações de banco da varredura do Guardi (tabela `varreduras`, migração 037).

A linha é a fila e o registro. As regras (dias úteis, horários, tetos, novidade)
moram em `regras.py`, puras; aqui só há SQL e a cola entre elas.

⚠️ O resumo vai CIFRADO para o banco (o usuário de leitura da empresa enxerga as
tabelas). Falha ao decifrar nunca derruba a leitura: o resumo vem `None`.
"""
from __future__ import annotations

import json
import logging

import asyncpg
from datetime import datetime

from app.email.cifra import cifrar, decifrar
from app import combinado
from app.varredura import financeiro_setor, radar_vigia
from app.varredura.regras import (FUSO, TETO_RESUMO, TETO_SIMULTANEO, chaves_ligadas, Config, config, dia_util,
                                  horario, novidade, pode_pedir,
                                  validar_numeros,
                                  velha)

logger = logging.getLogger(__name__)

# Quanto tempo um run "rodando" ainda vale como a varredura do par.
JANELA_RODANDO = "30 minutes"

SQL_CONFIG = "SELECT value FROM public.app_settings WHERE key = 'varredura'"

# Um Guardi com dono ativo = a pessoa tem `dono_id` e o login dela está ligado.
SQL_SEMEAR_GUARDIS = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em)
    SELECT ap.dono_id, ap.agent_id, $1::date, $2, $3
      FROM public.agent_profiles ap
      JOIN auth.users u ON u.id = ap.dono_id AND u.is_active
     WHERE ap.dono_id IS NOT NULL
       AND NOT (ap.dono_id::text = ANY($4::text[]))  -- quem pediu para sair (`a_pedido`)
    ON CONFLICT DO NOTHING
"""

# O quadro é da Nina: uma linha por pessoa que ela atende.
SQL_SEMEAR_QUADRO = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em)
    SELECT x.uid, 'nina', $1::date, 'quadro', $2
      FROM public.agent_profiles ap
      CROSS JOIN LATERAL unnest(ap.allowed_user_ids) AS x(uid)
      JOIN auth.users u ON u.id = x.uid AND u.is_active
     WHERE ap.agent_id = 'nina'
    ON CONFLICT DO NOTHING
"""

# A semana financeira é do Midas (CFO): uma linha por pessoa que ele atende,
# no primeiro dia útil da semana ISO. Mesma forma do quadro da Nina.
SQL_SEMEAR_FINANCEIRO = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em)
    SELECT x.uid, 'midas', $1::date, 'financeiro', $2
      FROM public.agent_profiles ap
      CROSS JOIN LATERAL unnest(ap.allowed_user_ids) AS x(uid)
      JOIN auth.users u ON u.id = x.uid AND u.is_active
     WHERE ap.agent_id = 'midas'
    ON CONFLICT DO NOTHING
"""

# $1 = só pedidas: com a chave desligada, a agendada já semeada fica parada
# (e vira `pulada` pelo limite depois); a pedida de ensaio sai.
SQL_RESERVAR = """
    UPDATE public.varreduras v SET disparando_em = now()
     WHERE v.id IN (
           SELECT x.id FROM public.varreduras x
            WHERE x.status = 'agendada'
              AND x.proximo_em <= now()
              AND (x.disparando_em IS NULL OR x.disparando_em < now() - interval '10 minutes')
              AND (NOT $1 OR x.tipo IN ('pedida', 'radar_diario', 'radar_semanal'))
            ORDER BY x.proximo_em
            -- ⚠️ Teto de varreduras rodando ao mesmo tempo (16/11/2026): os 23
            -- Guardis juntos saturaram o backend — o gateway não conseguiu abrir
            -- os MCP (`timed out after 30000ms`) e 13 de 23 terminaram sem
            -- registro. São 2 workers, cada um contando antes de reservar: no
            -- pior caso rodam 2× o teto, o que ainda é pouco.
            LIMIT GREATEST(0, $2 - (SELECT count(*) FROM public.varreduras r
                                     WHERE r.status = 'rodando'
                                       AND r.disparando_em > now() - interval '30 minutes'))
            FOR UPDATE SKIP LOCKED)
       AND v.status = 'agendada'
       AND (v.disparando_em IS NULL OR v.disparando_em < now() - interval '10 minutes')
       AND (NOT $1 OR v.tipo IN ('pedida', 'radar_diario', 'radar_semanal'))
    RETURNING v.id::text AS id, v.user_id::text AS user_id, v.agent_id, v.dia,
              v.tipo, v.pedida_por, v.proximo_em, v.turno_pendente_desde,
              v.disparando_em
"""

# Só quem ainda tem a posse (o carimbo) grava o desfecho.
SQL_MARCAR = """
    UPDATE public.varreduras
       SET status = $2,
           -- Solta o lease em todo status menos `rodando`: o SQL_RODANDO usa o
           -- carimbo como janela de 30 min, e o adiamento de 2 min precisa do
           -- lease livre para a próxima passada reservar.
           disparando_em = CASE WHEN $2 = 'rodando' THEN disparando_em ELSE NULL END,
           run_id = COALESCE($4, run_id),
           proximo_em = COALESCE($5, proximo_em),
           turno_pendente_desde = CASE WHEN $7 THEN NULL
                                       ELSE COALESCE($6, turno_pendente_desde) END
     WHERE id = $1::uuid AND disparando_em = $3
    RETURNING id
"""

# Só o `run_id`, sem tocar no status: o Guardi pode ter chamado
# `varredura_registrar` antes de o `chat.send` voltar, e regravar `rodando`
# aqui desfaria o registro (o fechamento o marcaria `sem_registro`).
SQL_GRAVAR_RUN = """
    UPDATE public.varreduras SET run_id = $3
     WHERE id = $1::uuid AND disparando_em = $2
    RETURNING id
"""

SQL_RODANDO = f"""
    SELECT id::text AS id, tipo, dia
      FROM public.varreduras
     WHERE agent_id = $1 AND user_id = $2::uuid
       AND status = 'rodando' AND tipo NOT IN ('quadro', 'financeiro', 'financeiro_setor',
                                                'financeiro_repasse', 'radar_diario',
                                                'radar_semanal')
       AND disparando_em > now() - interval '{JANELA_RODANDO}'
     ORDER BY disparando_em DESC
     LIMIT 1
"""

# A referência da tarde: a última varredura entregue do dia — da manhã ou
# pedida (a pedida refaz a manhã, ou vem depois dela). Ver o teste de 16/11/2026.
SQL_MANHA = """
    SELECT numeros FROM public.varreduras
     WHERE user_id = $1::uuid AND dia = $2 AND tipo IN ('manha', 'pedida')
       AND status IN ('entregue', 'nada_novo')
     ORDER BY entregue_em DESC NULLS LAST
     LIMIT 1
"""

SQL_REGISTRAR = """
    UPDATE public.varreduras
       SET resumo_cifrado = $2, numeros = $3, status = $4, entregue_em = now()
     WHERE id = $1::uuid
"""

# Run que já respondeu (message_id), cujo coletor desistiu, ou que passou de
# 30 min: a varredura terminou sem o Guardi registrar.
# ⚠️ Quadro e financeiro (e o turno do setor, 048) não passam pelo registro: fecham pela resposta gravada
# (`_quadro_entregue`), que vem DEPOIS do `message_id`. O ramo do run não vale
# para eles — senão a passada que cai no meio as marca `sem_registro`.
SQL_FECHAR = """
    UPDATE public.varreduras v SET status = 'sem_registro'
     WHERE v.status = 'rodando'
       AND (v.disparando_em < now() - interval '30 minutes'
            OR EXISTS (
               SELECT 1 FROM public.agent_runs r
                WHERE r.run_id = v.run_id
                  AND v.tipo NOT IN ('quadro', 'financeiro', 'financeiro_setor',
                                     'financeiro_repasse', 'radar_diario', 'radar_semanal')
                  AND (r.message_id IS NOT NULL
                       OR r.coleta_encerrada_em IS NOT NULL
                       OR r.criado_em < now() - interval '30 minutes')))
"""

# ⚠️ **Cobrança do registro (04/12/2026).** O Guardi do Miguel consultou os
# três sistemas, escreveu o cardápio abrindo com "[Varredura registrada.]" e
# NÃO chamou `varredura_registrar` — o modelo afirmou uma ação que não fez. O
# quadro da Nina o deu como "o Guardi não registrou" e o CEO pediu explicação.
# Run do Guardi que RESPONDEU (`message_id`) sem registrar ganha UM turno
# curto pedindo o registro, com os números que ele já tem na sessão. Só uma
# vez: o run da cobrança tem prefixo próprio e não casa aqui de novo.
# `run_id = NULL` é a posse: o `SQL_FECHAR` não casa sem run, e a passada
# concorrente reavalia o WHERE e não acha mais a linha.
PREFIXO_COBRANCA = "hsos-varredura-cobra-"

SQL_COBRAR = f"""
    UPDATE public.varreduras v SET run_id = NULL
      FROM public.agent_runs r
     WHERE r.run_id = v.run_id
       AND v.status = 'rodando'
       AND v.tipo IN ('manha', 'tarde', 'pedida')
       AND v.run_id NOT LIKE '{PREFIXO_COBRANCA}%'
       AND r.message_id IS NOT NULL
       AND v.disparando_em > now() - interval '20 minutes'
    RETURNING v.id::text AS id, v.agent_id, v.user_id::text AS user_id
"""

# Mesmo que o registro já tenha chegado (status mudou), o run fica gravado.
SQL_GRAVAR_COBRANCA = """
    UPDATE public.varreduras SET run_id = $2
     WHERE id = $1::uuid AND run_id IS NULL
"""

SQL_SEM_REGISTRO_UMA = """
    UPDATE public.varreduras SET status = 'sem_registro'
     WHERE id = $1::uuid AND status = 'rodando'
"""

SQL_GUARDIS = """
    SELECT ap.dono_id::text AS user_id, ap.agent_id,
           p.full_name AS nome, p.cargo, p.departamento, u.email,
           ap.sistemas_ligados,
           -- flag sem conta conectada é "não ligado" no quadro (17/11/2026)
           ap.email_ligado AND EXISTS (SELECT 1 FROM public.email_contas ec
                                        WHERE ec.user_id = ap.dono_id) AS email_ligado
      FROM public.agent_profiles ap
      JOIN auth.users u ON u.id = ap.dono_id AND u.is_active
      LEFT JOIN public.profiles p ON p.id = ap.dono_id
     WHERE ap.dono_id IS NOT NULL
       AND ($1::uuid IS NULL OR ap.dono_id = $1::uuid)
     ORDER BY p.full_name
"""

SQL_DO_DIA = """
    SELECT user_id::text AS user_id, tipo, status, numeros, resumo_cifrado,
           COALESCE(entregue_em, criado_em) AS hora
      FROM public.varreduras
     WHERE dia = $1 AND tipo IN ('manha', 'tarde', 'pedida')
       AND ($2::uuid IS NULL OR user_id = $2::uuid)
"""

SQL_PEDIDAS = """
    SELECT criado_em FROM public.varreduras
     WHERE user_id = $1::uuid AND dia = $2 AND tipo = 'pedida' AND pedida_por = 'nina'
"""

SQL_GUARDI_DE = "SELECT agent_id FROM public.agent_profiles WHERE dono_id = $1::uuid LIMIT 1"

SQL_PEDIR = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, pedida_por, proximo_em)
    VALUES ($1::uuid, $2, $3, 'pedida', $4, now())
"""


_avisou_sem_040 = False


async def _semear_financeiro(conn, dia, quando) -> int:
    """A semana do Midas num savepoint: código no ar antes da 040 faz o CHECK
    de `tipo` recusar o INSERT, e sem o savepoint a transação inteira — a
    semeadura dos Guardis, o fechamento e a reserva — cairia em toda passada de
    segunda até as 11:00. Só a CheckViolation é engolida; o resto sobe."""
    global _avisou_sem_040
    try:
        async with conn.transaction():
            return _inseridas(await conn.execute(SQL_SEMEAR_FINANCEIRO, dia, quando))
    except asyncpg.CheckViolationError:
        if not _avisou_sem_040:
            _avisou_sem_040 = True
            logger.warning("Semana financeira do Midas parada: aplicar a migração 040.")
        return 0


def _dia_local(agora: datetime):
    return agora.astimezone(FUSO).date()


def _inseridas(status: str) -> int:
    """`INSERT 0 N` do asyncpg → N."""
    try:
        return int(str(status).split()[-1])
    except (ValueError, IndexError):
        return 0


async def ler_config(conn) -> Config:
    valor = await conn.fetchval(SQL_CONFIG)
    if isinstance(valor, str):
        try:
            valor = json.loads(valor)
        except ValueError:
            valor = None
    return config(valor)


async def semear(conn, cfg: Config, agora: datetime) -> int:
    """Cria as agendadas de HOJE que ainda não passaram do limite.

    Dois workers semeando juntos não duplicam: índice único + ON CONFLICT.
    """
    dia = _dia_local(agora)
    if not dia_util(dia):
        return 0
    total = 0
    # "financeiro": todo dia útil, desde 19/11/2026 — o Nicholson pediu a situação
    # financeira diária na conversa (era semanal, só no 1º dia útil da semana).
    tipos = ["manha", "tarde", "quadro", "financeiro"]
    for tipo in tipos:
        quando = horario(cfg, tipo, dia)
        if velha(tipo, quando, agora):
            continue  # semear 'manha' às 15h seria criar linha já morta
        if tipo == "quadro":
            total += _inseridas(await conn.execute(SQL_SEMEAR_QUADRO, dia, quando))
        elif tipo == "financeiro":
            total += await _semear_financeiro(conn, dia, quando)
        else:
            total += _inseridas(await conn.execute(SQL_SEMEAR_GUARDIS, dia, tipo, quando,
                                                   list(cfg.a_pedido)))
            if tipo == "manha":
                await combinado.acertar_horas(conn, dia)
    # Pendências do Financeiro (30/11/2026): só com a chave própria ligada e
    # destinatário — sem ela, o Midas não escreve para ninguém.
    quando = horario(cfg, "financeiro_setor", dia)
    if not velha("financeiro_setor", quando, agora):
        if (await financeiro_setor.ler_config(conn)).ativo:
            total += await financeiro_setor.semear_setor(conn, dia, quando)
    return total


async def semear_radar(conn, cfg: Config, agora: datetime) -> int:
    """O vigia do Radar de hoje — com a chave DELE, independente de `cfg.ligada`
    (a dos Guardis). Ver `app/varredura/radar_vigia.py`."""
    dia = _dia_local(agora)
    if not dia_util(dia):
        return 0
    rcfg = await radar_vigia.ler_config(conn)
    if not rcfg.ativo:
        return 0
    tipo = radar_vigia.tipo_do_dia(dia)
    quando = horario(cfg, "radar", dia)
    if velha(tipo, quando, agora):
        return 0
    return await radar_vigia.semear(conn, rcfg, dia, quando)


async def reservar(conn, so_pedidas: bool = False, teto: int = TETO_SIMULTANEO) -> list[dict]:
    rows = await conn.fetch(SQL_RESERVAR, so_pedidas, teto)
    return [dict(r) for r in rows]


async def marcar(conn, id: str, status: str, carimbo, run_id: str | None = None,
                 proximo_em=None, pendente_desde=None, limpar_pendente: bool = False) -> bool:
    r = await conn.fetchval(SQL_MARCAR, id, status, carimbo, run_id, proximo_em,
                            pendente_desde, limpar_pendente)
    return r is not None


async def gravar_run_id(conn, id: str, carimbo, run_id: str) -> bool:
    r = await conn.fetchval(SQL_GRAVAR_RUN, id, carimbo, run_id)
    return r is not None


async def registrar(conn, agent_id: str, user_id: str, resumo: str, numeros: dict) -> dict:
    """O Guardi entrega o resumo. Recusa fora de varredura (LookupError).

    ⚠️ Não exige `run_id`: o Guardi pode chamar antes de o disparo gravá-lo.
    """
    numeros = validar_numeros(numeros)
    linha = await conn.fetchrow(SQL_RODANDO, agent_id, user_id)
    if linha is None:
        raise LookupError("não há varredura em curso para este Guardi")
    linha = dict(linha)
    status, mudou = "entregue", ["primeira do dia"]
    if linha["tipo"] == "tarde":
        m = await conn.fetchrow(SQL_MANHA, user_id, linha["dia"])
        manha = None
        if m is not None:
            manha = m["numeros"]  # o codec jsonb do pool já devolve dict
        tem, mudou = novidade(manha, numeros)
        status = "entregue" if tem else "nada_novo"
    else:
        tem = True
    await conn.execute(SQL_REGISTRAR, linha["id"], cifrar(resumo[:TETO_RESUMO]),
                       numeros, status)
    return {"status": status, "novidade": tem, "o_que_mudou": mudou}


async def fechar_sem_registro(conn) -> int:
    return _inseridas(await conn.execute(SQL_FECHAR))


async def a_cobrar(conn) -> list[dict]:
    """Toma posse das varreduras que responderam sem registrar (ver `SQL_COBRAR`).
    Chamar ANTES do `fechar_sem_registro`, na mesma passada."""
    return [dict(r) for r in await conn.fetch(SQL_COBRAR)]


def _decifrar(token: str | None) -> str | None:
    if not token:
        return None
    try:
        return decifrar(token)
    except Exception:  # noqa: BLE001 — o resumo é acessório, a lista não cai
        logger.warning("varredura: não consegui decifrar um resumo")
        return None


async def do_dia(conn, dia, user_id: str | None = None) -> list[dict]:
    """Uma linha por Guardi: a entrega mais recente, senão o que houver.
    Quem está em `a_pedido` sai como `a_pedido`, com a data, venha o que vier."""
    fora = config(await conn.fetchval(SQL_CONFIG)).a_pedido
    guardis = await conn.fetch(SQL_GUARDIS, user_id)
    linhas = await conn.fetch(SQL_DO_DIA, dia, user_id)
    por_pessoa: dict[str, list[dict]] = {}
    for r in linhas:
        r = dict(r)
        por_pessoa.setdefault(r["user_id"], []).append(r)
    saida = []
    for g in guardis:
        g = dict(g)
        cand = sorted(por_pessoa.get(g["user_id"], []), key=lambda r: r["hora"])
        entregues = [r for r in cand if r["status"] == "entregue"]
        escolhida = (entregues or cand or [None])[-1]
        item = {"user_id": g["user_id"], "nome": g["nome"], "cargo": g["cargo"],
                "departamento": g["departamento"], "agent_id": g["agent_id"],
                "email": g.get("email"),
                "sistemas": chaves_ligadas(g.get("sistemas_ligados"), bool(g.get("email_ligado")))}
        if g["user_id"] in fora:
            item.update(tipo=None, status="a_pedido", hora=None, numeros=None, resumo=None,
                        a_pedido_desde=fora[g["user_id"]])
        elif escolhida is None:
            item.update(tipo=None, status="sem_varredura", hora=None, numeros=None, resumo=None)
        else:
            item.update(tipo=escolhida["tipo"], status=escolhida["status"],
                        hora=escolhida["hora"], numeros=escolhida["numeros"],
                        resumo=_decifrar(escolhida["resumo_cifrado"]))
        saida.append(item)
    return saida


async def pedir(conn, user_id: str, agora: datetime, por: str = "nina") -> tuple[bool, str]:
    """Registra uma varredura pedida; o teto de 2/dia vale só para a Nina."""
    dia = _dia_local(agora)
    if user_id in config(await conn.fetchval(SQL_CONFIG)).a_pedido:
        return False, ("Essa pessoa pediu para não receber a varredura. Diga isso a quem "
                       "perguntou; não peça de novo.")
    if por == "nina":
        pedidas = [r["criado_em"] for r in await conn.fetch(SQL_PEDIDAS, user_id, dia)]
        ok, motivo = pode_pedir(pedidas, agora)
        if not ok:
            return False, motivo
    agent_id = await conn.fetchval(SQL_GUARDI_DE, user_id)
    if not agent_id:
        return False, "Essa pessoa não tem Guardi."
    await conn.execute(SQL_PEDIR, user_id, agent_id, dia, por)
    return True, ""
