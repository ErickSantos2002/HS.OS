"""Vigia do Radar — spec `docs/superpowers/specs/2026-12-07-radar-vigia-design.md`.

O Radar só falava quando perguntavam. O vigia o faz olhar o mercado sozinho, na
conversa do Nicholson com ele, pela mesma fila do resumo das 8h do Midas — sem
dar `cron` ao Radar (o fechamento de segurança dele não muda).

- `radar_diario` — dia útil, 07:30. **Silencioso**: só fala se algo pede ação;
  senão responde `NO_REPLY` e nada chega a ninguém. O mercado de etilômetro
  anda devagar, e um "nada de novo" diário treinaria o Nicholson a não ler.
- `radar_semanal` — primeiro dia útil da semana, no lugar do diário. Sempre entrega.

⚠️ **Silêncio é só o `NO_REPLY` explícito.** Run que morre sem texto (provedor,
contexto, busca que falhou) é `erro` e alerta o admin — contado como
`nada_novo`, deixaria o Radar mudo por semanas com o banco dizendo "mercado calmo".

⚠️ **Independente da chave `varredura.ligada`** (a dos Guardis): desligar os
Guardis num incidente não deve calar o Radar, e vice-versa. Chave própria,
`radar_vigia` em `app_settings`, nasce desligada.

A cópia ao Erick é **mensagem inserida**, não segundo turno de LLM: mesmo texto,
custo único. O "já avisado" vem do banco porque a sessão é zerada antes de cada
turno (como a do Midas) e o Radar não lembra de ontem.

A parte de cima é pura; a de baixo fala com o banco.
"""
from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

import asyncpg

from app.email.cifra import cifrar, decifrar
from app.disparador_lembretes import SQL_NOME, _primeiro_nome
from app.varredura.regras import dia_util, primeiro_dia_util_da_semana

logger = logging.getLogger(__name__)

CHAVE = "radar_vigia"
AGENTE = "radar"
TIPOS = ("radar_diario", "radar_semanal")
# Começa com `hsos-varredura-`: o `colher_resposta` trata como varredura (sem
# recuo de texto, vazio é silêncio); o sufixo separa o Radar dos outros.
PREFIXO_RUN = "hsos-varredura-radar-"
CABECALHO_DIARIO = "[Vigia do Radar — diário]"
CABECALHO_SEMANAL = "[Vigia do Radar — semana]"
LINHA_COPIA = "📡 Cópia do vigia enviado a"  # + primeiro nome do destino
TETO_AVISADOS = 6000
DIAS_AVISADOS = 14


@dataclass(frozen=True)
class Config:
    ligado: bool
    destino: str | None
    copias: tuple[str, ...]

    @property
    def ativo(self) -> bool:
        return self.ligado and self.destino is not None


def _uuid(x) -> str | None:
    try:
        return str(UUID(str(x)))
    except (ValueError, TypeError, AttributeError):
        return None


def config(valor) -> Config:
    """Lê a chave `radar_vigia`; ausente ou ruim = desligada."""
    if isinstance(valor, str):
        try:
            valor = json.loads(valor)
        except ValueError:
            valor = None
    v = valor if isinstance(valor, dict) else {}
    cop = v.get("copias")
    ids = [u for u in (_uuid(x) for x in (cop if isinstance(cop, list) else [])) if u]
    return Config(ligado=v.get("ativo") is True, destino=_uuid(v.get("destino")),
                  copias=tuple(dict.fromkeys(ids)))


def dia_util_anterior(dia: date) -> date:
    d = dia - timedelta(days=1)
    while not dia_util(d):
        d -= timedelta(days=1)
    return d


def desde_do_turno(tipo: str, dia: date) -> date:
    """Diário: o dia útil anterior. Semanal: sete dias atrás — na segunda, o
    dia útil anterior é sexta, e o "resumo da semana" cobriria três dias."""
    return dia - timedelta(days=7) if tipo == "radar_semanal" else dia_util_anterior(dia)


def tipo_do_dia(dia: date) -> str:
    return "radar_semanal" if primeiro_dia_util_da_semana(dia) else "radar_diario"


def formatar_avisados(textos: list[str], teto: int = TETO_AVISADOS) -> str:
    """Os textos já entregues, mais recente primeiro, até o teto. Corta por texto
    inteiro: aviso pela metade confundiria o "não repita"."""
    saida, total = [], 0
    for t in textos:
        bloco = f"---\n{t.strip()}"
        if total + len(bloco) + 1 > teto:
            break
        saida.append(bloco)
        total += len(bloco) + 1
    return "\n".join(saida)


# ── O turno ──────────────────────────────────────────────────────────────────

_COMUM = (
    "É um disparo automático do vigia, não uma conversa: sem saudação, sem "
    "anunciar o que vai pesquisar, sem narrar entre uma busca e outra. "
    "Português; toda afirmação com fonte e data. Licitação fica fora do foco "
    "(decisão da diretoria): não procure nem relate edital.\n"
    "Não tire conclusão jurídica além do que a norma diz: projeto não é lei, e "
    "regra de fiscalização de trânsito (blitz, polícia) não cria dever para o "
    "empregador. O \"o que fazer\" diz o que muda para a venda, sem inflar a obrigação.\n"
    "Data relativa não é data: \"1mo ago\", \"3w ago\" ou \"há 2 meses\" na listagem "
    "de um canal não provam que a publicação é do período. Sem data absoluta "
    "dentro do período, o item não entra — nem com ressalva: escrever que a data "
    "é relativa, ou que não há data visível, não libera o item. Abra a publicação "
    "e ache a data; se não achar, deixe-o de fora sem mencioná-lo."
)

# ⚠️ **A instrução acima não bastou, e por isso existe esta trava** (#2926). Em
# 17/12/2026, já com a regra no ar, o diário deu ao Nicholson como manchete um
# vídeo "listado como 2w ago, sem data absoluta visível": o modelo tratou a
# ressalva como se cumprisse a regra. Só as formas de listagem e a própria
# ressalva; "há 2 anos" em prosa é português normal e passa.
_DATA_RELATIVA = re.compile(
    r"\b\d+\s*(?:s|m|h|d|w|y|mo|min|sec|wk|yr|second|minute|hour|day|week|month|year)s?\s+ago\b"
    r"|\bsem data absoluta\b|\bdatas? relativas?\b", re.IGNORECASE)


def data_relativa(texto: str) -> str | None:
    """O trecho que denuncia item sem data comprovada, ou `None`."""
    m = _DATA_RELATIVA.search(texto or "")
    return m.group(0) if m else None


_DIARIO = (
    "Olhe, no seu mapa do setor, o que foi publicado DESDE {desde} (inclusive): "
    "norma (Inmetro, MTE, Contran, Congresso); os concorrentes com plataforma "
    "conectada (TeleWorld, Mestria, Creare); guias e portais de fornecedor de "
    "Vale, Gerdau, CSN, Usiminas e ArcelorMittal; acidente ou condenação "
    "envolvendo álcool no trabalho em siderurgia, mineração ou logística. "
    "No máximo 8 buscas.\n"
    "Publicação anterior a {desde} NÃO entra, mesmo que pareça relevante: o que "
    "é mais antigo já está no seu mapa ou já foi visto.\n"
    "Só traga o que PEDE AÇÃO — muda o que a Health & Safety vende, diz ou "
    "cobra. Para cada item: o fato, a fonte com data e o que fazer, em poucas "
    "linhas.\n"
    "Se a sua conclusão sobre um item é \"nada a mudar agora\" ou só acompanhar, "
    "ele não pede ação e fica de fora.\n"
    "Se nada pedir ação, responda SOMENTE `NO_REPLY` — sem nenhuma outra "
    "palavra, sem explicar que olhou."
)

_SEMANAL = (
    "Resumo da semana (desde {desde}) para {nome}, que lê no celular: no máximo 2.500 "
    "caracteres, em quatro blocos curtos — Norma, Concorrência, Setor e "
    "Empresas com sinal novo (com o sinal e a fonte). Bloco sem novidade vira "
    "uma linha dizendo isso. No máximo 15 buscas. Feche com no máximo duas "
    "recomendações de ação, para o time da Health & Safety.\n"
    "Publicação anterior a {desde} NÃO entra em nenhum bloco, nem como \"sinal "
    "novo\" de empresa: guia, cartilha ou vídeo antigo não é novidade da semana, e "
    "votação, despacho ou reunião de antes dessa data também não. "
    "E não apresente como descoberta o que o seu mapa já diz (ex.: quem já tem "
    "plataforma) — novidade é só o que muda o mapa."
)


# Só na primeira entrega a cada destino (`primeira_vez`). Exceção deliberada ao
# "sem saudação" do `_COMUM`: quem nunca recebeu o vigia precisa saber que ele
# existe e o que o silêncio dele quer dizer — senão dia sem mensagem parece
# defeito, e o primeiro semanal só viria na segunda seguinte.
_APRESENTACAO = (
    "Esta é a primeira mensagem do vigia para {nome}. Abra com um parágrafo "
    "curto, de até três linhas, dizendo que a partir de agora você acompanha o "
    "mercado sozinho: todo dia útil às 07:30 você olha, mas só escreve quando "
    "algo pede ação — dia sem mensagem quer dizer que nada mudou; e toda segunda "
    "chega o resumo da semana, como este. Depois, siga com o pedido abaixo."
)


def mensagem(tipo: str, avisados_txt: str, desde: date, nome: str,
             primeira: bool = False) -> str:
    """O texto do turno. Instrução nossa, fixa; o "já avisado" é texto do
    próprio Radar, de dias anteriores. `desde` vai escrito: "desde o último dia
    útil" sem data virou opinião no ensaio de 07/12 (artigos de 27/10 como novidade)."""
    d = desde.strftime("%d/%m/%Y")
    if tipo == "radar_semanal":
        partes = [CABECALHO_SEMANAL, _SEMANAL.format(desde=d, nome=nome), _COMUM]
    else:
        partes = [CABECALHO_DIARIO, _DIARIO.format(desde=d), _COMUM]
    if primeira:
        partes.insert(1, _APRESENTACAO.format(nome=nome))
    if avisados_txt.strip() and tipo == "radar_semanal":
        # 14/12/2026: com o "não repita" do diário, o semanal calou o acidente
        # da Goinfra que o diário de 11/12 tinha avisado.
        partes.append(
            f"O que você já avisou a {nome} nos últimos 14 dias, com a data de "
            f"entrega (mais recente primeiro). O que foi entregue desde {d} entra "
            "no resumo, no bloco certo, em uma ou duas linhas cada — é a semana "
            "dele, não pesquise de novo. Confira os avisos um por um antes de "
            "fechar: não diga que algo foi o único da semana sem olhar todos. "
            "Item avisado sem data absoluta não volta ao resumo. "
            "O que é anterior a essa data só volta "
            "se houver fato novo:\n" + avisados_txt.strip())
    elif avisados_txt.strip():
        partes.append(
            f"Já avisado a {nome} nos últimos 14 dias (mais recente primeiro). "
            "Não repita o que está aqui; só traga o mesmo assunto se houver fato "
            "novo sobre ele:\n" + avisados_txt.strip())
    return "\n\n".join(partes)


# ── Banco ────────────────────────────────────────────────────────────────────

SQL_CONFIG = f"SELECT value FROM public.app_settings WHERE key = '{CHAVE}'"

SQL_ATENDIDO_PELO_RADAR = """
    SELECT EXISTS (SELECT 1 FROM public.agent_profiles ap
                     JOIN auth.users u ON u.id = $1::uuid AND u.is_active
                    WHERE ap.agent_id = 'radar' AND $1::uuid = ANY(ap.allowed_user_ids))
"""

SQL_SEMEAR = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em)
    VALUES ($1::uuid, 'radar', $2::date, $3, $4)
    ON CONFLICT DO NOTHING
"""

SQL_AVISADOS = f"""
    SELECT resumo_cifrado, entregue_em FROM public.varreduras
     WHERE user_id = $1::uuid AND tipo IN ('radar_diario', 'radar_semanal')
       AND status = 'entregue' AND resumo_cifrado IS NOT NULL
       AND entregue_em > now() - interval '{DIAS_AVISADOS} days'
     ORDER BY entregue_em DESC
"""

# "Já recebeu alguma vez" — sem janela, ao contrário do `SQL_AVISADOS`: com a
# janela de 14 dias o vigia se reapresentaria depois de duas semanas caladas.
SQL_JA_RECEBEU = """
    SELECT EXISTS (SELECT 1 FROM public.varreduras
                    WHERE user_id = $1::uuid AND tipo IN ('radar_diario', 'radar_semanal')
                      AND status = 'entregue')
"""

SQL_GUARDAR_TEXTO = "UPDATE public.varreduras SET resumo_cifrado = $2 WHERE id = $1::uuid"

SQL_COPIA = """
    INSERT INTO public.conversations (agent_id, user_id, role, content)
    VALUES ($1, $2::uuid, 'agent', $3)
"""

# Só a linha ainda `rodando`: se outro worker já fechou, não há o que fazer.
# ⚠️ O semanal SEMPRE entrega: `NO_REPLY` nele é falha, e o CASE decide pelo
# tipo da linha — o chamador não precisa saber qual é.
SQL_SILENCIO = """
    UPDATE public.varreduras
       SET status = CASE WHEN tipo = 'radar_semanal' THEN 'erro' ELSE $2 END,
           entregue_em = now()
     WHERE run_id = $1 AND status = 'rodando'
       AND tipo IN ('radar_diario', 'radar_semanal')
    RETURNING status
"""

SQL_TIPO_DO_RUN = "SELECT tipo FROM public.varreduras WHERE run_id = $1"

# Status `erro`, e não um novo: o CHECK da tabela não conhece outro, e retido é
# mesmo dia que não entregou. Sem `resumo_cifrado`: o que não chegou ao destino
# não pode virar "já avisado".
SQL_RETER = """
    UPDATE public.varreduras SET status = 'erro', entregue_em = now()
     WHERE run_id = $1 AND status = 'rodando' AND tipo = 'radar_diario'
    RETURNING status
"""

# O vigia que o coletor não colheu em 30 min (o Nicholson escreveu ao Radar no
# meio da pesquisa e o run mais novo passou a ser o dele) fecharia em silêncio
# pelo `SQL_FECHAR` geral; este fecha antes, e devolve para alertar.
SQL_FECHAR_VENCIDAS = """
    UPDATE public.varreduras SET status = 'sem_registro'
     WHERE status = 'rodando' AND tipo IN ('radar_diario', 'radar_semanal')
       AND disparando_em < now() - interval '30 minutes'
    RETURNING tipo, run_id
"""

_avisou_sem_051 = False


async def ler_config(conn) -> Config:
    return config(await conn.fetchval(SQL_CONFIG))


async def atendido(conn, user_id: str) -> bool:
    return bool(await conn.fetchval(SQL_ATENDIDO_PELO_RADAR, user_id))


async def semear(conn, cfg: Config, dia: date, quando: datetime) -> int:
    """A linha de hoje para o destino, num savepoint: antes da 051 o CHECK recusa
    o INSERT, e sem o savepoint a etapa inteira da varredura cairia."""
    global _avisou_sem_051
    if not cfg.ativo or cfg.destino is None or not await atendido(conn, cfg.destino):
        return 0
    try:
        async with conn.transaction():
            st = await conn.execute(SQL_SEMEAR, cfg.destino, dia, tipo_do_dia(dia), quando)
    except asyncpg.CheckViolationError:
        if not _avisou_sem_051:
            _avisou_sem_051 = True
            logger.warning("Vigia do Radar parado: aplicar a migração 051.")
        return 0
    try:
        return int(str(st).split()[-1])
    except (ValueError, IndexError):
        return 0


async def primeira_vez(conn, destino: str) -> bool:
    return not await conn.fetchval(SQL_JA_RECEBEU, destino)


_BRT = ZoneInfo("America/Sao_Paulo")


async def avisados(conn, destino: str) -> list[str]:
    """Os textos já entregues, cada um com a data de entrega: sem ela o semanal
    não distingue o aviso da semana (resume) do anterior (só com fato novo)."""
    textos = []
    for linha in await conn.fetch(SQL_AVISADOS, destino):
        try:
            quando = linha["entregue_em"].astimezone(_BRT).strftime("%d/%m/%Y")
            textos.append(f"Entregue em {quando}:\n{decifrar(linha['resumo_cifrado'])}")
        except Exception:  # noqa: BLE001 — o "já avisado" é acessório
            logger.warning("vigia do Radar: não consegui decifrar um aviso antigo")
    return textos


async def ao_entregar(conn, varredura_id: str, texto: str) -> int:
    """Depois que a resposta do Radar foi gravada na conversa do destino: guarda o
    texto cifrado (vira "já avisado" amanhã) e copia a quem está em `copias` e
    o Radar ainda atende. Devolve quantas cópias inseriu (o push sai pelo trigger)."""
    texto = (texto or "").strip()
    if not texto:
        return 0
    await conn.execute(SQL_GUARDAR_TEXTO, varredura_id, cifrar(texto))
    cfg = await ler_config(conn)
    nome = _primeiro_nome(await conn.fetchval(SQL_NOME, cfg.destino)) if cfg.destino else "o destino"
    n = 0
    for uid in cfg.copias:
        if uid == cfg.destino or not await atendido(conn, uid):
            continue
        await conn.execute(SQL_COPIA, AGENTE, uid, f"{LINHA_COPIA} {nome}\n\n{texto}")
        n += 1
    return n


def _avisar_padrao():
    from app.routers.mcp_alerta import avisar_administradores
    return avisar_administradores


async def alertar(detalhe: str, avisar=None) -> None:
    """Falha do vigia vai ao admin: dia quebrado não pode parecer dia calmo."""
    avisar = avisar or _avisar_padrao()
    try:
        await avisar(AGENTE, "Vigia do Radar não entregou", detalhe, "atencao")
    except Exception:  # noqa: BLE001 — o status já está gravado
        logger.exception("Vigia do Radar: não consegui alertar o admin.")


async def ao_silencio(conn, run_id: str, explicito: bool, avisar=None) -> str | None:
    """O turno terminou sem texto a entregar. `explicito` (o Radar respondeu
    exatamente `NO_REPLY`) é o dia sem novidade: `nada_novo` — menos no
    semanal, que sempre entrega (o SQL grava `erro`). Qualquer outro vazio, ou
    falha do provedor, é `erro` e alerta ao admin."""
    status = await conn.fetchval(SQL_SILENCIO, run_id, "nada_novo" if explicito else "erro")
    if not status:
        return None
    if status == "erro":
        await alertar(f"O turno do vigia ({run_id}) terminou sem o que entregar"
                      f"{' (semanal com NO_REPLY)' if explicito else ''}: falha do provedor, "
                      "contexto ou busca. Ver o log do gateway.", avisar)
    return status


async def reter_sem_data(conn, run_id: str, texto: str, avisar=None) -> bool:
    """`True` quando o diário traz item sem data comprovada e não pode ser entregue.

    O texto vai inteiro no alerta ao admin: se a trava errar, o aviso não se
    perde. O semanal passa — uma linha ruim não apaga a semana. Quem lê o run
    depois de a linha fechar (tela e coletor em workers diferentes) também
    recebe `True`, sem segundo alerta."""
    trecho = data_relativa(texto)
    if not trecho or await conn.fetchval(SQL_TIPO_DO_RUN, run_id) != "radar_diario":
        return False
    if await conn.fetchval(SQL_RETER, run_id):
        await alertar(f"Segurei o diário porque ele traz item sem data comprovada "
                      f"(\"{trecho}\"). Se valer a pena, encaminhe você mesmo. "
                      f"O texto era:\n\n{texto.strip()}", avisar)
    return True


async def fechar_vencidas(conn, avisar=None) -> int:
    linhas = await conn.fetch(SQL_FECHAR_VENCIDAS)
    for l in linhas:
        await alertar(f"O {l['tipo']} ({l['run_id']}) passou de 30 min sem ser colhido "
                      "— provavelmente alguém escreveu ao Radar no meio do vigia.", avisar)
    return len(linhas)
