"""Disparo da varredura do Guardi (spec 2026-11-16, "O turno do Guardi").

Uma etapa da `passada` do disparador de lembretes: semeia as varreduras de
hoje (se a chave está ligada), fecha as `rodando` que terminaram sem registro e
dispara as vencidas — todas pela porta única `disparar_turno`, com o prefixo
`hsos-varredura-`.

⚠️ **`rodando` é gravado ANTES do `chat.send`.** O Guardi pode chamar
`varredura_registrar` antes de o envio voltar, e o registro só acha varredura
`rodando`. O `run_id` vem depois, com o mesmo carimbo (`rodando` mantém o lease,
que é a janela de 30 min do registro).

⚠️ **Turno aberto com o agente** (de qualquer pessoa): adia 2 em 2 min, até
30 min contados do PRIMEIRO adiamento; depois `pulada`. Mesma regra e mesmo
motivo do lembrete — abrir turno no meio de outro cola duas respostas numa
bolha ou faz o coletor perder a em curso.
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime

from app import combinado
from app.agenda.dominio import guardi_de
from app.dependencies import normalizar_agent_id
from app.disparador_lembretes import (SQL_DONO_ATIVO, SQL_NOME, SQL_RECADO,
                                      SQL_TURNO_ABERTO, _primeiro_nome)
from app.routers.mcp_anexos import JANELA_TURNO_S
from app.varredura import dominio, financeiro_setor, radar_vigia
from app.varredura.regras import (ADIAMENTO, ADIAMENTO_MAX, FUSO, dia_do_fechamento,
                                  primeiro_dia_util_da_semana, velha)

logger = logging.getLogger(__name__)

# O `colher_resposta` reconhece a varredura por este prefixo (sem recuo de
# texto, quadro vira `entregue`); `test_varredura_disparo` tranca os dois iguais.
PREFIXO_RUN = "hsos-varredura-"

SQL_ATENDIDO_PELA_NINA = """
    SELECT EXISTS (SELECT 1 FROM public.agent_profiles
                    WHERE agent_id = 'nina' AND $1::uuid = ANY(allowed_user_ids))
"""

SQL_ATENDIDO_PELO_MIDAS = """
    SELECT EXISTS (SELECT 1 FROM public.agent_profiles
                    WHERE agent_id = 'midas' AND $1::uuid = ANY(allowed_user_ids))
"""

LINHA_PEDIDA = "🔎 A Nina pediu um resumo das suas pendências."
# Sem `base64`/`mimeType`: não é anexo, é a marca que a tela e o push leem.
MEDIA_PEDIDA = json.dumps([{"type": "varredura_pedida"}], ensure_ascii=False)

_CONSULTAS = (
    "Consulte só os sistemas para os quais você tem ferramenta (o que não "
    "aparece na sua lista não está ligado, não tente): `taskhs_minhas`; "
    "`hsgrowth_consultar` com `minhas_tarefas`, `tarefas_atrasadas` e "
    "`meus_cards`; ou, se o seu HSGrowth é o de Serviços, "
    "`hsgrowth_servicos_consultar` com `pendencias` (`minhas: true`) e `cards` "
    "nos quadros 1 e 2 com `colaborador: eu` (e `pendencia: overdue` ou "
    "`parado: 3d`) — o resultado vai na chave `hsgrowth`; `email_listar` com "
    "`so_nao_lidos: true` e `desde` nos últimos 3 dias úteis. O GestorHS NÃO "
    "entra: lá a OS não tem dono. Só o que é DO SEU DONO: as tarefas, "
    "cards e e-mails dele. Total do sistema inteiro (\"11.559 OS\", "
    "\"129 cards parados no quadro geral\") não é pendência dele — não cite."
)

_REGISTRO = (
    "Depois chame `varredura_registrar` com `resumo` e `numeros`. Os números são "
    "só contagens que as ferramentas devolveram — nunca estime. Sistema que "
    "falhou vai em `numeros.falhas` e o resumo diz \"não consegui ler o X\". Do "
    "e-mail, pode citar assunto e remetente, nunca o corpo."
)

_CARDAPIO = (
    "Então escreva ao seu dono um cardápio curto do dia: primeiro o que está "
    "atrasado, depois o que vence logo, e no fim UMA ÚNICA oferta de preparar "
    "algo (que vira cartão para ele aprovar, como sempre) — a mais útil; não "
    "ofereça mais de uma coisa."
)

_COBRANCA = (
    "Você terminou a varredura sem chamar `varredura_registrar` — o registro NÃO "
    "foi feito (escrever \"registrada\" não registra nada). Chame agora "
    "`varredura_registrar` com o `resumo` e os `numeros` das consultas que você "
    "acabou de fazer, sem consultar de novo. Depois responda só `NO_REPLY`: seu "
    "dono já recebeu o cardápio e não deve receber outra mensagem."
)


def mensagem_cobranca(nome: str) -> str:
    return f"[Registro da varredura — {_primeiro_nome(nome)}]\n{_COBRANCA}"


_TARDE = ("Se a ferramenta responder `novidade: false`, responda só `NO_REPLY` "
          "— não há o que dizer de novo desde a manhã.")

_PEDIDA = "A Nina pediu este resumo; a pessoa vai ver isto."

_QUADRO = (
    "Chame `pendencias_da_equipe` e escreva o quadro da equipe de hoje: uma "
    "linha para CADA pessoa da lista (todas, mesmo sem pendência — confira a "
    "contagem antes de enviar), com o que está atrasado e o que vence logo, e no fim os "
    "destaques. Nunca invente número — use só o que a ferramenta devolveu. Diga "
    "nominalmente quem ficou sem varredura hoje e por quê (sistema fora, o "
    "Guardi não registrou, pulada, ou a própria pessoa pediu para não receber — "
    "diga isso com essas palavras, não é falha). Sistema \"não ligado\" é escolha da "
    "empresa, não falha — não o trate como problema. Responda aqui no chat — NUNCA publique "
    "em página (`publicar_pagina` gera link público)."
)

# Painel de CFO desde 17/12/2026 (spec 2026-12-17-midas-open-finance): "como CFO,
# ele tem que trazer o máximo de dados úteis possíveis para sabermos diariamente"
# (Erick). Cada bloco sai de UMA consulta pronta — conta de cabeça é o defeito
# conhecido do Midas —, na ordem da spec: o que pede ação primeiro.
_FINANCEIRO = (
    "Mande ao dono desta conversa o painel financeiro de hoje da empresa, nesta ordem, "
    "cada bloco da consulta indicada — não acrescente número que não tenha saído delas:\n"
    "(1) ⚠️ Pede atenção — PRIMEIRO rode a consulta da skill `alertas-financeiros`: "
    "cada linha que ela devolver abre a mensagem, uma linha por alerta, com o próximo "
    "passo da tabela da skill; se ela não devolver linha, não escreva seção de alerta "
    "nem diga que não há alerta.\n"
    "(2) Caixa — consulta 1 (Painel do dia) da skill `caixa-pelo-banco`: o saldo nos "
    "bancos com a data e a hora do `saldo_lido_em` (não diga que é de ontem: veja), o "
    "`veredito_caixa` e a semana mais apertada; saldo nulo = diga o `saldo_motivo` e "
    "não invente saldo.\n"
    "(3) O que entra e sai hoje e nos próximos 7 dias, a pagar e a receber, com as "
    "parcelas do Itaú em linha própria, e os vencidos novos a receber desde o último "
    "dia útil — consulta \"Situação do dia\" (skill `contas-receber`). O a pagar é o "
    "LANÇADO no Tiny: escreva \"lançado no Tiny\" e, se for zero ou baixo, diga que o "
    "Financeiro lança depois de pagar — não é o que vai sair.\n"
    "(4) Pelo banco — do mesmo Painel do dia: o que entrou e saiu no dia útil anterior "
    "(sem aplicação/resgate), as saídas fora do padrão, o que falta lançar no Tiny e o "
    "recebido sem baixa da semana; e a fila de cobrança do dia pela ferramenta "
    "`inadimplencia`, `modo: fila` — só \"N de M\" e as 3 primeiras empresas, com o motivo.\n"
    "(5) Posição — do Painel do dia, uma linha cada: dívida (próximas parcelas, sem "
    "somar origens), cartões (uso e data da próxima fatura) e aplicações (saldo e data). "
    "O que já saiu em ⚠️ não se repete nos outros blocos.\n"
    "(6) O faturamento do trimestre até agora contra a meta do trimestre, com o "
    "veredito da consulta \"Ritmo e projeção\" (skill `faturamento`).\n"
    "Toda soma, ritmo e projeção sai da consulta, não da sua conta. Diga o tipo de "
    "cada número — medido, provisório ou incompleto (e 'previsto' para o que ainda "
    "vai vencer); incompleto é despesa que se sabe faltar (conta sem categoria, "
    "produto sem custo, folha do mês ainda não lançada), que não se "
    "apresenta como total — e de onde ele veio. Formato denso de painel: títulos "
    "curtos, uma linha por número, sem prosa; bloco sem novidade cabe em uma linha. "
    "Nunca invente número: o que não conseguiu ler, diga que não conseguiu, e siga "
    "com os outros blocos. Responda aqui no chat — NUNCA publique em página "
    "(`publicar_pagina` gera link público)."
)

_FECHAMENTO = (
    "Hoje é o dia do Fechamento do mês: depois da situação de hoje, mande o "
    "fechamento do MÊS ANTERIOR com a consulta \"Fechamento do mês\" da skill "
    "`resultado-mensal` (o mês contra o anterior e contra o mesmo mês do ano "
    "passado, linha a linha do DRE, com as maiores variações) e a consulta 1 da "
    "skill `margem-por-linha` só para esse mês. Abra pelo veredito e pelo `estado` "
    "da consulta; se ela disser que a folha do mês não foi lançada, diga isso no "
    "topo e não chame o mês de fechado. Explique variação só com o que a consulta "
    "mostra. Depois, o mesmo mês pelo dinheiro — caixa × competência, consulta 4 da "
    "skill `caixa-pelo-banco`: o resultado pelo caixa contra o do papel e o porquê da "
    "diferença (despesa paga e ainda não lançada no Tiny é a causa mais comum). "
    "Nenhum número fora dessas consultas."
)

_FINANCEIRO_SEGUNDA = (
    "Hoje é o primeiro dia útil da semana: acrescente a semana pelo banco — consulta 2 "
    "da skill `caixa-pelo-banco` (a última semana fechada contra a média das 4 "
    "anteriores, o saldo no fim e o que ficou para trás) — e o que o "
    "`calendario-financeiro` marca para esta semana (impostos, folha, dia 05, "
    "certidões, fechamentos)."
)


def mensagem(tipo: str, nome: str, pedida_por: str | None, dia: date | None = None) -> str:
    """O texto do turno. O cabeçalho é saneado (nome é texto livre); a
    instrução é nossa, fixa."""
    primeiro = _primeiro_nome(nome)
    if tipo == "quadro":
        return f"[Quadro da equipe para {primeiro}]\n{_QUADRO}"
    if tipo == "financeiro_setor":
        return financeiro_setor.mensagem_setor(dia)
    if tipo == "financeiro":
        extra = ("\n" + _FINANCEIRO_SEGUNDA) if dia and primeiro_dia_util_da_semana(dia) else ""
        if dia and dia_do_fechamento(dia):
            extra += "\n" + _FECHAMENTO
        return f"[Situação financeira — {primeiro}]\n{_FINANCEIRO}{extra}"
    partes = [_CONSULTAS, _REGISTRO, _CARDAPIO]
    if tipo == "tarde":
        cab = f"[Conferência da tarde — {primeiro}]"
        partes.append(_TARDE)
    elif tipo == "pedida" and pedida_por == "nina":
        cab = f"[Varredura pedida pela Nina — {primeiro}]"
        partes.append(_PEDIDA)
    else:  # manhã, e a pedida de ensaio do admin
        cab = f"[Varredura da manhã — {primeiro}]"
    return cab + "\n" + "\n".join(partes)


async def zerar_sessao(agent_id: str, user_id: str) -> None:
    """Encerra a sessão do agente com a pessoa no gateway (`sessions.delete`).

    Só o lado do agente: diferente do "Limpar" da tela, não grava em
    `conversation_resets` — a conversa continua inteira na tela.
    """
    from app.gateway import config as cfg
    from app.gateway.client import obter_cliente
    from app.routers.conversations import _chave_sessao
    c = await cfg.carregar()
    if c.configurado:
        await obter_cliente(c.url, c.token).chamar(
            "sessions.delete", {"key": _chave_sessao(agent_id, user_id)})


async def disparar_varredura(sessao_fn, v: dict, agora: datetime, disparar=None,
                             zerar=None) -> None:
    """Decide e dispara uma varredura reservada. Cada passo, transação curta."""
    if disparar is None:
        from app.routers.conversations import disparar_turno as disparar
    if zerar is None:
        zerar = zerar_sessao

    carimbo = v["disparando_em"]

    async def marcar(status, **kw):
        async with sessao_fn(role="service_role") as conn:
            ok = await dominio.marcar(conn, v["id"], status, carimbo, **kw)
        if not ok:
            logger.info("Varredura %s: posse perdida ao marcar %s.", v["id"], status)
        return ok

    ensaio = v["tipo"] in radar_vigia.TIPOS and v.get("pedida_por") == "ensaio"
    if velha(v["tipo"], v["proximo_em"], agora) and not ensaio:
        await marcar("pulada", limpar_pendente=True)
        return

    if v["tipo"] == "financeiro_repasse":
        await _repassar(sessao_fn, v, marcar, disparar)
        return

    agente = normalizar_agent_id(v["agent_id"])
    radar = v["tipo"] in radar_vigia.TIPOS
    avisados_txt = ""
    primeira = False
    async with sessao_fn(role="service_role") as conn:
        if radar:
            # Semeado de manhã não é autorização na hora: a chave segue ligada,
            # o destino é o mesmo e o Radar ainda o atende.
            rcfg = await radar_vigia.ler_config(conn)
            valido = (rcfg.ativo and v["user_id"] == rcfg.destino and agente == radar_vigia.AGENTE
                      and bool(await conn.fetchval(SQL_DONO_ATIVO, v["user_id"]))
                      and await radar_vigia.atendido(conn, v["user_id"]))
            if valido:
                avisados_txt = radar_vigia.formatar_avisados(
                    await radar_vigia.avisados(conn, v["user_id"]))
                primeira = await radar_vigia.primeira_vez(conn, v["user_id"])
        elif v["tipo"] == "financeiro_setor":
            # O turno é na sessão do Erick, mas o texto vai ao setor: vale só
            # com a chave ligada hoje, o Erick ativo e ainda atendido pelo Midas.
            valido = (v["user_id"] == financeiro_setor.SESSAO_DO_MIDAS
                      and (await financeiro_setor.ler_config(conn)).ativo
                      and bool(await conn.fetchval(SQL_DONO_ATIVO, v["user_id"]))
                      and bool(await conn.fetchval(SQL_ATENDIDO_PELO_MIDAS, v["user_id"])))
        elif v["tipo"] == "quadro":
            # A Nina não tem dono: confere que o destinatário segue ativo e
            # ainda é atendido por ela — semeado ontem não é autorização hoje.
            valido = bool(await conn.fetchval(SQL_DONO_ATIVO, v["user_id"])) and \
                bool(await conn.fetchval(SQL_ATENDIDO_PELA_NINA, v["user_id"]))
        elif v["tipo"] == "financeiro":
            # Mesmo raciocínio do quadro, com o Midas: o caixa da empresa só
            # vai a quem ele ainda atende.
            valido = bool(await conn.fetchval(SQL_DONO_ATIVO, v["user_id"])) and \
                bool(await conn.fetchval(SQL_ATENDIDO_PELO_MIDAS, v["user_id"]))
        else:
            # O dono pode ter sido desligado, e o bot pode ter mudado de dono.
            ativo = bool(await conn.fetchval(SQL_DONO_ATIVO, v["user_id"]))
            guardi = await guardi_de(conn, v["user_id"])
            valido = ativo and bool(guardi) and normalizar_agent_id(guardi) == agente
            # Semeada antes de a pessoa entrar em `a_pedido` (a tarde do mesmo dia).
            if valido and v["user_id"] in dominio.config(
                    await conn.fetchval(dominio.SQL_CONFIG)).a_pedido:
                valido = False
        if valido:
            aberto = bool(await conn.fetchval(SQL_TURNO_ABERTO, agente, float(JANELA_TURNO_S)))
            nome = await conn.fetchval(SQL_NOME, v["user_id"])

    if not valido:
        logger.info("Varredura %s pulada: dono inativo ou %s não é mais o Guardi dele.",
                    v["id"], v["agent_id"])
        await marcar("pulada", limpar_pendente=True)
        return

    if aberto:
        desde = v.get("turno_pendente_desde")
        if desde is not None and agora - desde >= ADIAMENTO_MAX:
            await marcar("pulada", limpar_pendente=True)
        else:
            await marcar("agendada", proximo_em=agora + ADIAMENTO,
                         pendente_desde=desde or agora)
        return

    if v["tipo"] == "pedida" and v.get("pedida_por") == "nina":
        async with sessao_fn(role="service_role") as conn:
            await conn.execute(SQL_RECADO, v["agent_id"], v["user_id"],
                               LINHA_PEDIDA, MEDIA_PEDIDA)

    if not await marcar("rodando", limpar_pendente=True):
        return
    if v["tipo"] in ("financeiro", "financeiro_setor", *radar_vigia.TIPOS):
        # ⚠️ 23/11/2026: com dias de conversa na sessão, o Midas copiou o alerta
        # de caixa de 19/11 em vez de rodar a consulta. Sessão limpa = nada
        # velho para copiar. Depois do teste de turno aberto, para não derrubar
        # uma conversa em curso. Falhar aqui não segura a situação do dia.
        try:
            await zerar(v["agent_id"], v["user_id"])
        except Exception as e:  # noqa: BLE001 — ErroGateway, OSError
            logger.warning("Varredura %s: sessão não zerada antes do financeiro: %s", v["id"], e)
    try:
        if radar:
            dia_v = v.get("dia") or agora.astimezone(FUSO).date()
            texto = radar_vigia.mensagem(v["tipo"], avisados_txt,
                                         radar_vigia.desde_do_turno(v["tipo"], dia_v), _primeiro_nome(nome),
                                         primeira=primeira)
            prefixo = radar_vigia.PREFIXO_RUN
        else:
            texto = mensagem(v["tipo"], nome, v.get("pedida_por"), v.get("dia"))
            if v["tipo"] == "manha":
                async with sessao_fn(role="service_role") as conn:
                    if await combinado.reservar_sugestao(conn, v["user_id"]):
                        texto += combinado.SUGESTAO
            prefixo = PREFIXO_RUN
        run_id = await disparar(v["agent_id"], v["user_id"], texto, prefixo=prefixo)
    except Exception as e:  # noqa: BLE001 — ErroGateway ou qualquer outra
        logger.warning("Varredura %s: turno não abriu: %s", v["id"], e)
        await marcar("erro")
        if radar:
            await radar_vigia.alertar(f"O turno do {v['tipo']} não abriu no gateway: {e}")
        return
    # ⚠️ Não é `marcar("rodando")`: o registro pode já ter acontecido.
    async with sessao_fn(role="service_role") as conn:
        if not await dominio.gravar_run_id(conn, v["id"], carimbo, run_id):
            logger.info("Varredura %s: posse perdida ao gravar o run_id.", v["id"])


async def cobrar_registro(sessao_fn, c: dict, disparar) -> None:
    """Um turno curto pedindo o `varredura_registrar` que faltou (ver
    `dominio.SQL_COBRAR`). Com o agente em outro turno, ou se o turno não abrir,
    vira `sem_registro` na hora — não se atropela conversa por um registro."""
    agente = normalizar_agent_id(c["agent_id"])
    async with sessao_fn(role="service_role") as conn:
        aberto = bool(await conn.fetchval(SQL_TURNO_ABERTO, agente, float(JANELA_TURNO_S)))
        nome = await conn.fetchval(SQL_NOME, c["user_id"])
    if not aberto:
        try:
            run_id = await disparar(c["agent_id"], c["user_id"], mensagem_cobranca(nome),
                                    prefixo=dominio.PREFIXO_COBRANCA)
        except Exception as e:  # noqa: BLE001 — ErroGateway ou qualquer outra
            logger.warning("Varredura %s: cobrança do registro não abriu: %s", c["id"], e)
        else:
            async with sessao_fn(role="service_role") as conn:
                await conn.execute(dominio.SQL_GRAVAR_COBRANCA, c["id"], run_id)
            logger.info("Varredura %s: %s respondeu sem registrar; cobrança %s.",
                        c["id"], c["agent_id"], run_id)
            return
    async with sessao_fn(role="service_role") as conn:
        await conn.execute(dominio.SQL_SEM_REGISTRO_UMA, c["id"])


async def _repassar(sessao_fn, v: dict, marcar, disparar) -> None:
    """O repasse ao Guardi do setor (spec 2026-11-30): recado verbatim com o
    texto do Midas e, sem turno aberto, um turno mudo do Guardi para ele saber
    do que se trata. O recado é a entrega — falhar no turno é só log."""
    agente = normalizar_agent_id(v["agent_id"])
    async with sessao_fn(role="service_role") as conn:
        cfg = await financeiro_setor.ler_config(conn)
        ativo = bool(await conn.fetchval(SQL_DONO_ATIVO, v["user_id"]))
        guardi = await guardi_de(conn, v["user_id"])
        valido = (cfg.ligado and v["user_id"] in cfg.destinatarios and ativo
                  and bool(guardi) and normalizar_agent_id(guardi) == agente)
        texto = (await financeiro_setor.texto_do_dia(conn, v["dia"]) if valido else None) or None
    if texto is not None:
        # As listas do DataCore (Pacote 3, 17/12/2026) saem FORA de sessão: três
        # GETs com a transação aberta prendiam conexão e linha.
        try:
            extra = await financeiro_setor.listas_para_o_repasse()
        except Exception:  # noqa: BLE001 — sem listas, o texto do Midas vai igual
            logger.warning("Repasse %s: listas do DataCore não montadas.", v["id"], exc_info=True)
            extra = ""
        if extra:
            texto = f"{texto}\n\n{extra}"
        async with sessao_fn(role="service_role") as conn:
            aberto = bool(await conn.fetchval(SQL_TURNO_ABERTO, agente, float(JANELA_TURNO_S)))
            nome = await conn.fetchval(SQL_NOME, v["user_id"])
            entregue = await financeiro_setor.entregar_repasse(conn, v, texto)
    if texto is None:
        logger.info("Repasse %s pulado: destinatário fora da chave, inativo, Guardi "
                    "trocado ou sem texto do Midas hoje.", v["id"])
        await marcar("pulada", limpar_pendente=True)
        return
    if not entregue:
        logger.info("Repasse %s: posse perdida antes do recado.", v["id"])
        return
    if aberto:
        # Adiar o turno mudo prenderia o recado (já entregue) à fila; sem ele o
        # Guardi só não terá o contexto se a pessoa perguntar. Fica o log.
        logger.info("Repasse %s: Guardi com turno aberto, recado sem o turno mudo.", v["id"])
        return
    try:
        await disparar(v["agent_id"], v["user_id"],
                       financeiro_setor.mensagem_guardi(texto, nome), prefixo=PREFIXO_RUN)
    except Exception as e:  # noqa: BLE001 — o recado já foi
        logger.warning("Repasse %s: recado entregue, turno do Guardi não abriu: %s", v["id"], e)


async def etapa_varredura(sessao_fn, agora: datetime, disparar=None) -> int:
    """Semeia (se ligada), fecha as sem registro e dispara. Devolve quantas
    foram processadas. Um item quebrado vira `erro` e não para os outros.

    ⚠️ Desligada, só a `pedida` dispara: a agendada já semeada fica parada (e
    vira `pulada` pelo limite) — desligar tem que parar, não só não semear."""
    async with sessao_fn(role="service_role") as conn:
        cfg = await dominio.ler_config(conn)
        if cfg.ligada:
            await dominio.semear(conn, cfg, agora)
        # O vigia do Radar tem chave própria: roda com os Guardis desligados.
        await dominio.semear_radar(conn, cfg, agora)
        # Antes do fechamento: o que vai ser cobrado não pode virar `sem_registro`.
        cobrar = await dominio.a_cobrar(conn)
        await radar_vigia.fechar_vencidas(conn)  # antes do geral, que fecharia em silêncio
        await dominio.fechar_sem_registro(conn)
        reservadas = await dominio.reservar(conn, so_pedidas=not cfg.ligada)
    if disparar is None:
        from app.routers.conversations import disparar_turno as disparar
    for c in cobrar:
        try:
            await cobrar_registro(sessao_fn, c, disparar)
        except Exception:  # noqa: BLE001 — a cobrança não derruba a etapa
            logger.exception("Varredura %s quebrou na cobrança do registro.", c["id"])
    for v in reservadas:
        try:
            await disparar_varredura(sessao_fn, v, agora, disparar=disparar)
        except Exception:  # noqa: BLE001 — uma varredura não derruba a etapa
            logger.exception("Varredura %s quebrou no disparo.", v["id"])
            try:
                async with sessao_fn(role="service_role") as conn:
                    await dominio.marcar(conn, v["id"], "erro", v["disparando_em"])
            except Exception as e:  # noqa: BLE001
                logger.warning("Varredura %s: não registrei o erro: %s", v["id"], e)
    return len(reservadas)
