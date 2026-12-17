"""O Midas com o Open Finance do DataCore — as mudanças nos arquivos dele (17/12/2026).

Spec `docs/superpowers/specs/2026-12-17-midas-open-finance-design.md` (Pacote 2).
Pares (arquivo do repo, antigo, novo): `app/agentes/midas.py` já tem o texto
novo, e `scripts/midas-open-finance.py` aplica os mesmos pares aos arquivos
VIVOS no gateway, que divergem do repo (blocos gerados; o `TOOLS.md` fundido no
fim do `AGENTS.md` desde a 2026.10.34). Teste: `tests/test_midas_open_finance.py`.

⚠️ O motivo de existir: o `IDENTITY.md` dizia "saldo em conta, extrato
bancário … não chegam a mim". Com os dados novos publicados e essa frase viva,
o Midas recusaria a pergunta que agora sabe responder.
"""
from __future__ import annotations

EDICOES: tuple[tuple[str, str, str], ...] = (
    # ── IDENTITY ────────────────────────────────────────────────────────────
    ("IDENTITY.md",
     "- **Caixa projetado** — 13 semanas, a semana mais apertada e quanto é preciso\n"
     "  ter em conta (fluxo, não saldo: o saldo vem de quem pergunta)",
     "- **Caixa projetado** — 13 semanas, com o saldo real dos bancos, a semana mais\n"
     "  apertada e se o caixa fura o piso\n"
     "- **Caixa pelo banco** (Open Finance do DataCoreHS) — saldo, o dia, a semana e o\n"
     "  mês pelo dinheiro, caixa × competência, saídas fora do padrão\n"
     "- **O que falta lançar e baixar no Tiny**, e a fila de cobrança do dia\n"
     "- **Posição** — dívida, aplicações, cartões e custo do banco"),
    ("IDENTITY.md",
     "- **Saldo em conta, extrato bancário, maquininha:** não chegam a mim.",
     "- **Maquininha:** não chega a mim. Saldo e extrato dos bancos chegam pelo Open\n"
     "  Finance, lidos ao meio-dia — não em tempo real."),
    ("IDENTITY.md",
     "> — Quanto temos em caixa hoje?\n"
     ">\n"
     "> — Saldo em conta não chega a mim: não leio banco nem extrato. O que consigo é\n"
     "> a agenda: o que vence a receber e a pagar nos próximos dias.",
     "> — Quanto entrou na maquininha ontem?\n"
     ">\n"
     "> — A maquininha não chega a mim. O que consigo é o que caiu nos bancos ontem,\n"
     "> pelo Open Finance — lido ao meio-dia, então a tarde pode faltar."),
    # ── AGENTS — as skills ──────────────────────────────────────────────────
    ("AGENTS.md",
     "  `veredito` e o `precisa_ter_em_conta_hoje` da consulta são a resposta.\n",
     "  `veredito` e o `precisa_ter_em_conta_hoje` da consulta são a resposta.\n"
     "- **\"Como estamos?\", saldo nos bancos, \"como foi a semana/o mês pelo banco\",\n"
     "  regime de caixa, caixa × competência, saída estranha ou duplicada** → skill\n"
     "  `caixa-pelo-banco` (o Painel do dia é a consulta 1).\n"
     "- **\"O que falta lançar/baixar no Tiny\", pagamento sem conta, atraso de\n"
     "  lançamento** → skill `banco-sem-tiny`; a lista do Financeiro sai da ferramenta\n"
     "  `inadimplencia` (`modo: lancar_no_tiny` / `pagos_no_banco`).\n"
     "- **\"Quanto devemos\", empréstimo, giro, aplicação, investimento, cartão, fatura,\n"
     "  tarifa do banco** → skill `posicao-financeira`.\n"),
    ("AGENTS.md",
     "  clientes, prazo de recebimento, estoque parado, capital de giro, \"quanto\n"
     "  devemos\"** → skill `indicadores-financeiros`.",
     "  clientes, prazo de recebimento, estoque parado, capital de giro, dívida por\n"
     "  ano no Tiny** → skill `indicadores-financeiros`."),
    ("AGENTS.md",
     "Fora desta versão: saldo em conta e extrato, comissão, margem por produto, e qualquer\n"
     "escrita.",
     "Fora desta versão: maquininha, comissão, margem por produto, e qualquer escrita."),
    ("AGENTS.md",
     "**Resumo diário** → consulta \"Situação\n"
     "  do dia\" (skill `contas-receber`) + \"Ritmo e projeção\"; nenhum número fora delas.",
     "**Resumo diário** → siga a instrução do\n"
     "  turno; nenhum número fora das consultas que ela nomeia."),
    ("TOOLS.md",  # "O que eu não tenho", no fim do TOOLS — no vivo, fim do AGENTS
     "não tenho API do Tiny nem extrato bancário.",
     "não tenho API do Tiny; banco, só o que o DataCoreHS lê pelo Open Finance."),
    # ── AGENTS — listas ─────────────────────────────────────────────────────
    ("AGENTS.md",
     "- **Inadimplência, inadimplentes, cobrança** → ferramenta `inadimplencia`\n"
     "  (`modo: resumo` ou `modo: lista`).",
     "- **Inadimplência, inadimplentes, cobrança** → ferramenta `inadimplencia`\n"
     "  (`modo: resumo`, `lista`, ou `fila` para \"quem eu cobro hoje?\"). **O que falta\n"
     "  lançar ou baixar no Tiny** → a mesma, `modo: lancar_no_tiny` / `pagos_no_banco`."),
    # ── TOOLS ───────────────────────────────────────────────────────────────
    ("TOOLS.md",
     "- `gold` — a camada analítica do DataCoreHS (dbt, refeita toda madrugada às\n"
     "  05:00 — nota de hoje entra amanhã):",
     "- `gold` — a camada analítica do DataCoreHS (dbt, refeita 3× ao dia: 05:00,\n"
     "  17:45 e 20:15 UTC — os bancos chegam pela Pluggy, lidos ao meio-dia):"),
    ("TOOLS.md",
     "| Caixa projetado, 13 semanas | `gold.caixa_semanal` | `caixa-projetado` |\n",
     "| Caixa projetado, 13 semanas | `gold.caixa_semanal` | `caixa-projetado` |\n"
     "| Painel do dia, semana e mês pelo banco, caixa × competência, saída fora do padrão "
     "| `gold.semana_pelo_banco`, `gold.caixa_x_competencia_mensal`, "
     "`gold.caixa_mensal_realizado`, `gold.saidas_fora_do_padrao` | `caixa-pelo-banco` |\n"
     "| O que falta lançar/baixar no Tiny | `gold.banco_sem_tiny`, `gold.banco_sem_tiny_mensal` "
     "| `banco-sem-tiny` |\n"
     "| Dívida, aplicação, cartão, custo do banco | `gold.divida_posicao`, "
     "`gold.investimentos_posicao`, `gold.cartao_posicao`, `gold.custo_bancario_mensal` "
     "| `posicao-financeira` |\n"),
    ("TOOLS.md",
     "- `inadimplencia` — `modo: resumo` (totais, faixas, cobrança) ou `modo: lista`\n"
     "  (planilha em Documentos). Lê o DataCoreHS como o Nicholson.",
     "- `inadimplencia` — `modo: resumo` (totais, faixas, cobrança), `modo: lista`\n"
     "  (planilha em Documentos), `fila` (quem cobrar hoje), `lancar_no_tiny` e\n"
     "  `pagos_no_banco` (as listas da tela do Financeiro). Lê o DataCoreHS como o\n"
     "  Nicholson."),
)


def aplicar(texto: str, pares) -> tuple[str, list[str]]:
    """Aplica os pares a `texto`. Devolve o texto e as pendências.

    Par cujo `novo` já está no texto é pulado (idempotente). Âncora que não
    aparece, ou aparece mais de uma vez, vira pendência nomeada e não é
    trocada — os outros pares seguem."""
    pendencias: list[str] = []
    for nome, antigo, novo in pares:
        if novo in texto:
            continue
        n = texto.count(antigo)
        if n != 1:
            pendencias.append(f"{nome}: âncora {'não achada' if n == 0 else f'aparece {n} vezes'}: "
                              f"{antigo[:70]!r}")
            continue
        texto = texto.replace(antigo, novo)
    return texto, pendencias


# Onde cada arquivo do repo mora no gateway: desde a 2026.10.34 o TOOLS.md foi
# fundido no fim do AGENTS.md.
VIVO = {"IDENTITY.md": "IDENTITY.md", "AGENTS.md": "AGENTS.md", "TOOLS.md": "AGENTS.md"}


def planejar(vivos: dict[str, str], teto: int, pares=EDICOES) -> tuple[dict[str, str], list[str]]:
    """Os arquivos vivos que mudam e os problemas. Tudo ou nada: com qualquer
    pendência ou arquivo acima do teto, nada é devolvido para gravar — gravar só
    o IDENTITY deixaria o Midas sabendo do dado sem saber qual skill abrir."""
    novos: dict[str, str] = {}
    problemas: list[str] = []
    for nome_vivo, atual in vivos.items():
        novo, pend = aplicar(atual, [p for p in pares if VIVO[p[0]] == nome_vivo])
        problemas += pend
        if len(novo) > teto:
            problemas.append(f"{nome_vivo}: {len(novo)} caracteres passaria do teto {teto}")
        if novo != atual:
            novos[nome_vivo] = novo
    return ({} if problemas else novos), problemas
