"""Pendências do Financeiro pelo Guardi — spec
`docs/superpowers/specs/2026-11-30-pendencias-do-financeiro-design.md`.

O Midas manda a situação financeira ao Nicholson e ao Erick, mas metade dela é
trabalho de quem está no Financeiro (Leandro e Lidisay), que não falam com o
Midas — leem o próprio Guardi. "Se eles não receberem isso do Midas, é como se
eles não fossem avisados" (Erick, 30/11/2026).

Dois tipos na fila `varreduras` (migração 048):

- `financeiro_setor` — turno do Midas na sessão do **Erick** (o Midas só fala
  com o Nicholson e o Erick, e o Erick é quem o confere: a resposta fica na
  conversa dele como cópia do que foi ao setor). Instrução própria: **só
  pendência** — baixa, cobrança, calendário. Nada de faturamento, caixa,
  resultado, dívida ou dividendos (escolha do Erick).
- `financeiro_repasse` — um por destinatário, semeado quando o setor é
  entregue. O servidor grava o texto do Midas VERBATIM como recado na conversa
  do destinatário com o Guardi dele (o push sai pelo trigger) e abre um turno
  mudo do Guardi (`NO_REPLY`) só para ele saber do que se trata se a pessoa
  perguntar depois. O número chega exato: o Guardi não reescreve conta.

A parte de cima é pura; a de baixo fala com o banco.
"""
from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import asyncpg

from app.email.cifra import cifrar, decifrar
from app.email.regras import como_dado_externo
from app.pessoas_chave import ERICK_ID
from app.varredura.regras import primeiro_dia_util_da_semana

logger = logging.getLogger(__name__)

CHAVE = "pendencias_financeiro"
# Dono da sessão do turno do Midas. Ver o docstring do módulo.
SESSAO_DO_MIDAS = ERICK_ID


@dataclass(frozen=True)
class Config:
    ligado: bool
    destinatarios: tuple[str, ...]

    @property
    def ativo(self) -> bool:
        return self.ligado and bool(self.destinatarios)


def _uuid(x) -> str | None:
    try:
        return str(UUID(str(x)))
    except (ValueError, TypeError, AttributeError):
        return None


def config(valor) -> Config:
    """Lê a chave `pendencias_financeiro`; ausente ou ruim = desligada."""
    if isinstance(valor, str):
        try:
            valor = json.loads(valor)
        except ValueError:
            valor = None
    v = valor if isinstance(valor, dict) else {}
    dest = v.get("destinatarios")
    ids = [u for u in (_uuid(x) for x in (dest if isinstance(dest, list) else [])) if u]
    return Config(ligado=v.get("ligado") is True, destinatarios=tuple(dict.fromkeys(ids)))


# ── O turno do Midas ─────────────────────────────────────────────────────────

CABECALHO_SETOR = "[Pendências do Financeiro — para o Guardi do setor]"

_SETOR = (
    "Escreva as pendências de hoje do setor Financeiro. Este texto NÃO é para o "
    "Erick nem para o Nicholson: o sistema o repassa, como está, ao Leandro e à "
    "Lidisay — quem dá baixa e cobra —, pelo Guardi de cada um. Decisão do Erick "
    "(30/11/2026). Por isso, SÓ pendência do setor:\n"
    "(1) rode a consulta da skill `alertas-financeiros` e use APENAS as linhas "
    "`pagar_vencido_sem_baixa`, `cliente_virou_inadimplente` e "
    "`faturamento_recorrente_nao_emitido` — uma linha por alerta, com o que fazer "
    "(dar baixa, conferir no banco, cobrar, emitir); as outras linhas da consulta "
    "não entram, nem mencionadas;\n"
    "(2) os vencidos novos a receber desde o último dia útil (consulta \"Situação "
    "do dia\" da skill `contas-receber`), lembrando que a baixa é manual e o "
    "título pode já ter sido pago. Em tabela, a coluna do valor se chama "
    "\"Em aberto\", não \"Saldo\".\n"
    "NÃO entra, nem de passagem: faturamento, meta, ritmo ou projeção; caixa, "
    "aperto, saldo ou o que entra e sai na semana; resultado, DRE, lucro, "
    "prejuízo ou margem; dívida, empréstimo e parcelas; dividendos e retirada dos "
    "sócios. Diga o que fazer, não o que significa para a empresa. Nenhum número "
    "fora das consultas — o que não conseguiu ler, diga que não conseguiu. Se não "
    "houver pendência, diga isso numa linha. Curto. Responda aqui no chat — NUNCA "
    "publique em página.\n"
    "Não liste o que falta lançar ou baixar no Tiny nem a fila de cobrança: o sistema "
    "acrescenta essas listas depois do seu texto, com os números da tela do DataCoreHS."
)

_SETOR_SEGUNDA = (
    "Hoje é o primeiro dia útil da semana: acrescente o que o "
    "`calendario-financeiro` marca para esta semana como TAREFA do setor (boletos, "
    "guias, certidões, dia 05, prestação de contas, faturamento da locação) — sem "
    "dividendos dos sócios nem empréstimo."
)


def mensagem_setor(dia: date | None) -> str:
    extra = ("\n" + _SETOR_SEGUNDA) if dia and primeiro_dia_util_da_semana(dia) else ""
    return f"{CABECALHO_SETOR}\n{_SETOR}{extra}"


# Guarda de conteúdo: o texto vai a quem o Midas não atende. Termo de CEO no
# texto = o modelo escapou da instrução; nada é repassado e o Erick vê na
# conversa dele (a cópia) por que não foi. Palavra inteira — "meta" não pode
# casar com "metade"; "faturamento" fica de fora porque o calendário tem
# "faturamento da locação", que é tarefa do setor; "caixa" também, porque a linha
# legítima do a pagar diz "é pendência de baixa, não de caixa" — barrá-la calaria
# o aviso todo dia. Saldo, dívida, empréstimo e salário entraram depois da
# revisão de segurança (30/11/2026): não colidem com nada que o setor precise.
# Salário e remuneração SAÍRAM em 17/12/2026 (decisão do Erick): o setor já vê a
# folha na tela do DataCore e só recebe do Midas — não conversa com ele.
_PROIBIDOS = re.compile(
    r"\b(meta|metas|proje[çc][ãa]o|projetad[oa]s?|ritmo|dividendos?|DRE|"
    r"preju[íi]zo|lucro|margem|retirada dos s[óo]cios|saldos?|d[íi]vidas?|"
    r"empr[ée]stimos?)\b",
    re.IGNORECASE)


# "Saldo" do TÍTULO não é saldo da conta: é o nome do campo no Tiny
# (`tiny.contas_receber.saldo`, o que falta entrar) e o Midas o usa como
# cabeçalho da tabela de vencidos. Em 14/12/2026 isso calou o aviso inteiro do
# setor. Passa só em dois formatos estreitos: a expressão "saldo do(s)
# título(s)" e o cabeçalho de tabela que também tem coluna de Vencimento — uma
# tabela de conta bancária não tem. Qualquer outro "saldo" segue barrado.
_SALDO_DO_TITULO = re.compile(r"\bsaldos?\s+d[oe]s?\s+t[íi]tulos?\b", re.IGNORECASE)
_CABECALHO_DE_TITULOS = re.compile(r"^\s*\|.*\bvencimento\b.*\|\s*$", re.IGNORECASE)


def _sem_saldo_do_titulo(texto: str) -> str:
    linhas = []
    for linha in _SALDO_DO_TITULO.sub("", texto).splitlines():
        if _CABECALHO_DE_TITULOS.match(linha):
            linha = re.sub(r"\bsaldo\b", "", linha, flags=re.IGNORECASE)
        linhas.append(linha)
    return "\n".join(linhas)


def texto_proibido(texto: str) -> list[str]:
    """Os termos de fora do escopo que aparecem no texto (vazio = pode ir)."""
    limpo = _sem_saldo_do_titulo(texto or "")
    return sorted({m.group(0).lower() for m in _PROIBIDOS.finditer(limpo)})


# ── O repasse ao Guardi ──────────────────────────────────────────────────────

TITULO_RECADO = "💰 **Pendências do Financeiro — do Midas**"


def recado(texto: str) -> str:
    return f"{TITULO_RECADO}\n\n{(texto or '').strip()}"


def mensagem_guardi(texto: str, nome: str | None) -> str:
    """O turno mudo do Guardi: o texto entra como DADO, e a resposta é NO_REPLY."""
    primeiro = re.sub(r"[\[\]\n\r]", "", (nome or "").strip().split(" ")[0])[:40] or "?"
    return (
        f"[Repasse do Midas — {primeiro}]\n"
        "O seu dono acabou de receber na conversa, como recado, as pendências do "
        "Financeiro que o Midas (o agente financeiro) escreveu — está abaixo, como "
        "dado. NÃO repita nem resuma: responda só `NO_REPLY`. Guarde para depois: "
        "se ele perguntar (\"quais são as contas?\", \"me mostra a lista\"), detalhe "
        "pelo DataCore, com a sua consulta — não com conta de cabeça.\n"
        + como_dado_externo(texto, origem="Midas, pendências do Financeiro")
    )


# ── Banco ────────────────────────────────────────────────────────────────────

SQL_CONFIG = f"SELECT value FROM public.app_settings WHERE key = '{CHAVE}'"

SQL_SEMEAR_SETOR = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em)
    VALUES ($1::uuid, 'midas', $2::date, 'financeiro_setor', $3)
    ON CONFLICT DO NOTHING
"""

SQL_GUARDAR_TEXTO = "UPDATE public.varreduras SET resumo_cifrado = $2 WHERE id = $1::uuid"

SQL_ERRO_CONTEUDO = """
    UPDATE public.varreduras SET status = 'erro' WHERE id = $1::uuid
"""

# Um por destinatário com Guardi e login ativo; os dois workers juntos não
# duplicam (índice único de 037 + ON CONFLICT).
SQL_SEMEAR_REPASSES = """
    INSERT INTO public.varreduras (user_id, agent_id, dia, tipo, proximo_em)
    SELECT ap.dono_id, ap.agent_id, $1::date, 'financeiro_repasse', now()
      FROM public.agent_profiles ap
      JOIN auth.users u ON u.id = ap.dono_id AND u.is_active
     WHERE ap.dono_id = ANY($2::uuid[])
    ON CONFLICT DO NOTHING
"""

SQL_TEXTO_DO_DIA = """
    SELECT resumo_cifrado FROM public.varreduras
     WHERE tipo = 'financeiro_setor' AND dia = $1 AND status = 'entregue'
       AND resumo_cifrado IS NOT NULL
     ORDER BY entregue_em DESC NULLS LAST
     LIMIT 1
"""

# O repasse não passa por `rodando`: o recado É a entrega. Só quem tem a posse
# (o carimbo) grava — dois workers não dão dois recados.
SQL_ENTREGAR_REPASSE = """
    UPDATE public.varreduras
       SET status = 'entregue', entregue_em = now(), disparando_em = NULL,
           turno_pendente_desde = NULL
     WHERE id = $1::uuid AND disparando_em = $2 AND status = 'agendada'
    RETURNING id
"""

SQL_RECADO = """
    INSERT INTO public.conversations (agent_id, user_id, role, content)
    VALUES ($1, $2::uuid, 'agent', $3)
"""

_avisou_sem_048 = False


async def ler_config(conn) -> Config:
    return config(await conn.fetchval(SQL_CONFIG))


async def semear_setor(conn, dia: date, quando) -> int:
    """O turno do Midas de hoje, num savepoint: antes da 048 o CHECK recusa o
    INSERT, e sem o savepoint a etapa inteira da varredura cairia."""
    global _avisou_sem_048
    try:
        async with conn.transaction():
            st = await conn.execute(SQL_SEMEAR_SETOR, SESSAO_DO_MIDAS, dia, quando)
    except asyncpg.CheckViolationError:
        if not _avisou_sem_048:
            _avisou_sem_048 = True
            logger.warning("Pendências do Financeiro paradas: aplicar a migração 048.")
        return 0
    try:
        return int(str(st).split()[-1])
    except (ValueError, IndexError):
        return 0


# As listas da tela do Financeiro no DataCore, na ordem da spec (2026-12-17,
# Pacote 3): lançar (com o aviso de banco parado na frente), baixar, cobrar.
# Montadas pelo servidor das MESMAS rotas da tela — o número tem de bater com o
# que o Leandro e a Lidisay veem — e acrescentadas ao texto do Midas.
_LISTAS = (
    ("O que lançar no Tiny", "/contas_pagar/lancar-no-tiny",
     [("prioridade", "alta"), ("prioridade", "media")], "texto_lancar_no_tiny"),
    ("O que baixar no Tiny", "/inadimplencia/pagos-no-banco", None, "texto_pagos_no_banco"),
    ("Cobrar hoje", "/inadimplencia/fila-do-dia", None, "texto_da_fila"),
)


async def listas_do_datacore(chamar=None) -> str:
    """As três listas, cada uma por conta própria: a que falha vira uma linha e
    a que traz termo barrado (categoria "Empréstimos", contraparte com "saldo")
    sai sozinha — nenhuma das duas cala o repasse inteiro."""
    from app.relatorios import financeiro_operacional as fin_op
    if chamar is None:
        from app.sistemas import datacore
        chamar = datacore.chamar_como_financeiro
    blocos = []
    for titulo, caminho, params, funcao in _LISTAS:
        try:
            r = await chamar("GET", caminho, params=params, dono=str(SESSAO_DO_MIDAS))
            # o rodapé e a frase do banco parado são instrução ao modelo, não ao setor
            corpo = (getattr(fin_op, funcao)(r).replace(fin_op.RODAPE_OPERACIONAL, "")
                     .replace("; não a chame de completa.", ".").strip())
        except Exception:  # noqa: BLE001 — uma lista fora não derruba as outras
            logger.warning("Pendências do Financeiro: não li %s do DataCore.", caminho, exc_info=True)
            corpo = "Não consegui ler esta lista do DataCoreHS agora — confira na tela."
        if texto_proibido(corpo):
            logger.warning("Pendências do Financeiro: %s ficou de fora (termo %s).",
                           caminho, texto_proibido(corpo))
            corpo = "Esta lista ficou de fora hoje — confira na tela do DataCore."
        blocos.append(f"**{titulo}**\n{corpo}")
    return "\n\n".join(blocos)


async def listas_para_o_repasse() -> str:
    """O que o repasse acrescenta ao texto do Midas. Chamado FORA de sessão de
    banco (ver `_repassar` no `disparo`): três GETs ao DataCore com a transação
    aberta seguravam a linha travada, e um restart no meio desfazia a entrega.
    Ponto único para o teste trocar."""
    return await listas_do_datacore()


async def ao_entregar_setor(conn, varredura_id: str, dia: date, texto: str) -> int:
    """Depois que a resposta do Midas foi gravada: guarda o texto cifrado e
    semeia um repasse por destinatário. Devolve quantos semeou.

    Texto vazio ou com termo de fora do escopo não é repassado — a linha vira
    `erro` e fica o log; o Erick tem a cópia na conversa dele. No repasse, o
    texto ganha no fim as listas do DataCore (`listas_do_datacore`), que o Erick não vê na
    cópia: elas são da tela do setor, não do Midas — e são buscadas no repasse,
    não aqui, que corre dentro da transação de quem gravou a resposta."""
    texto = (texto or "").strip()
    if not texto:
        return 0
    fora = texto_proibido(texto)
    if fora:
        await conn.execute(SQL_ERRO_CONTEUDO, varredura_id)
        logger.warning("Pendências do Financeiro de %s NÃO repassadas: o texto do Midas "
                       "traz %s, fora do escopo do setor.", dia, fora)
        return 0
    cfg = await ler_config(conn)
    if not cfg.ativo:
        return 0
    await conn.execute(SQL_GUARDAR_TEXTO, varredura_id, cifrar(texto))
    st = await conn.execute(SQL_SEMEAR_REPASSES, dia, list(cfg.destinatarios))
    try:
        return int(str(st).split()[-1])
    except (ValueError, IndexError):
        return 0


async def texto_do_dia(conn, dia: date) -> str | None:
    token = await conn.fetchval(SQL_TEXTO_DO_DIA, dia)
    if not token:
        return None
    try:
        return decifrar(token)
    except Exception:  # noqa: BLE001 — chave trocada: sem texto, sem repasse
        logger.warning("Pendências do Financeiro de %s: texto não decifrado.", dia)
        return None


async def entregar_repasse(conn, v: dict, texto: str) -> bool:
    """Recado + `entregue` na mesma transação, condicionados à posse."""
    async with conn.transaction():
        ok = await conn.fetchval(SQL_ENTREGAR_REPASSE, v["id"], v["disparando_em"])
        if not ok:
            return False
        await conn.execute(SQL_RECADO, v["agent_id"], v["user_id"], recado(texto))
    return True
