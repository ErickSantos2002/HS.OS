# Midas com o Open Finance — Pacote 2 (os sete e o resumo das 8h) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Midas sabe que agora lê os bancos (deixa de recusar "saldo em conta"), aponta as três skills novas e os modos novos, e o resumo das 8h vira o painel de CFO pedido pelo Erick.

**Architecture:** As mudanças nos arquivos do Midas são pares (arquivo, antigo, novo) em `app/agentes/midas_open_finance.py`; `app/agentes/midas.py` passa a ter o texto novo, e um teste tranca que repo e pares batem. O script `scripts/midas-open-finance.py` aplica os mesmos pares aos arquivos VIVOS (ensaio por padrão; mede o teto vivo; idempotente; o que era `TOOLS.md` mora no fim do `AGENTS.md` vivo desde a 2026.10.34). A instrução do resumo é `_FINANCEIRO`/`_FINANCEIRO_SEGUNDA`/`_FECHAMENTO` em `app/varredura/disparo.py`.

**Tech Stack:** Python, pytest, OpenClaw `agents.files.get/set`.

**Spec:** `docs/superpowers/specs/2026-12-17-midas-open-finance-design.md` (Pacote 2)

## Global Constraints

- Teto vivo do Midas: `teto_do_agente` (hoje 40.000); `AGENTS.md` vivo tem 22.952.
- Gravação no gateway só depois do deploy do `hsos-api` e do `publicar-skills.sh --enviar` (ponteiro para skill/modo que não existe vira erro na conversa). Neste pacote: código + ensaio; o `--aplicar` é do fechamento do dia.
- Conferência do arquivo = perguntar ao Midas sem citar o texto (no fechamento).
- Nenhum valor absoluto da empresa no texto (repo público).
- Resumo: nenhum número fora das consultas nomeadas; tipo de cada número; "denso", bloco sem novidade em uma linha.

## Review Focus

1. Arquivo vivo sem a âncora (alguém editou à mão) → o script não grava aquele par, diz qual, e não quebra os outros. Teste em Task 1.
2. Script rodado duas vezes → a segunda não muda nada. Teste em Task 1.
3. Arquivo que passaria do teto vivo → não grava. Teste em Task 1.
4. Resumo de segunda que também é dia de fechamento → as três instruções juntas, na ordem. Teste em Task 2.
5. Resumo que ainda manda "Curto" ao lado de "denso" → contradição na instrução. Teste em Task 2.

---

### Task 1: Os pares de edição, o texto do repo e o script

**Files:**
- Create: `backend/app/agentes/midas_open_finance.py` — `EDICOES: tuple[tuple[str, str, str], ...]` (arquivo do repo, antigo, novo) e `aplicar(texto: str, pares) -> tuple[str, list[str]]` (texto novo, lista de pendências "âncora não achada: …"); par cujo `novo` já está no texto é pulado (idempotente).
- Modify: `backend/app/agentes/midas.py` (IDENTITY, AGENTS, TOOLS com o texto novo)
- Create: `backend/scripts/midas-open-finance.py` (ensaio/`--aplicar`; TOOLS.md → AGENTS.md vivo)
- Test: `backend/tests/test_midas_open_finance.py`, `backend/tests/test_midas_arquivos.py`

Pares (texto exato decidido na execução, a partir do vivo):
- IDENTITY: "Caixa projetado … (fluxo, não saldo…)" → com saldo real + três linhas novas (caixa pelo banco; lançar/baixar e fila; posição); "Saldo em conta, extrato bancário, maquininha: não chegam a mim." → só maquininha não chega; o exemplo "Quanto temos em caixa hoje?" passa a responder com saldo e `saldo_lido_em`.
- AGENTS (skills): três bullets novos (`caixa-pelo-banco`, `banco-sem-tiny`, `posicao-financeira`); "quanto devemos" sai do bullet de `indicadores-financeiros` e vai para `posicao-financeira`; "Fora desta versão: saldo em conta e extrato, …" sem saldo/extrato.
- AGENTS (listas): `inadimplencia` com `fila`, `lancar_no_tiny`, `pagos_no_banco`.
- TOOLS: tabela "Pergunta → Onde → Skill" com três linhas novas; descrição do `gold` "3× ao dia"; `inadimplencia` com os modos novos.

- [ ] Testes: `test_pares_batem_com_o_repo` (para cada par: `novo` em `arquivos_do_midas({})[arquivo]` e `antigo` não); `test_aplicar_e_idempotente`; `test_ancora_ausente_vira_pendencia_sem_quebrar_os_outros`; `test_midas_nao_recusa_mais_saldo` (`"não chegam a mim"` com saldo some do IDENTITY); `test_agents_aponta_as_skills` ganha as três; `test_skills_do_midas_sem_valor_absoluto_da_empresa` ganha as três; `test_nenhum_arquivo_passa_do_teto` continua.
- [ ] Ver falhar; implementar; suíte verde.
- [ ] Script: `PYTHONPATH=. .venv/bin/python scripts/midas-open-finance.py` (ensaio) contra o vivo, com o túnel: imprime por arquivo tamanho antes/depois, teto e pendências. Esperado: 0 pendências, AGENTS < teto.
- [ ] Commit.

### Task 2: O resumo das 8h vira painel de CFO

**Files:** Modify `backend/app/varredura/disparo.py` (`_FINANCEIRO`, `_FINANCEIRO_SEGUNDA`, `_FECHAMENTO`); Test `backend/tests/test_varredura_disparo.py`

Ordem fixada pela spec: (1) ⚠️ Pede atenção (`alertas-financeiros`); (2) Caixa — Painel do dia (`caixa-pelo-banco`, consulta 1): saldo com `saldo_lido_em`, `veredito_caixa`, semana mais apertada; (3) hoje e 7 dias + vencidos novos (`contas-receber`, "Situação do dia"); (4) Pelo banco — ontem, saídas fora do padrão, a lançar no Tiny, recebido sem baixa da semana (Painel) e a fila de cobrança (`inadimplencia`, `modo: fila`, só a contagem "N de M" e as 3 primeiras); (5) Posição — dívida próxima, cartões, investimentos, uma linha cada (Painel); (6) faturamento × meta ("Ritmo e projeção").
Segunda: + a semana pelo banco (`caixa-pelo-banco`, consulta 2) + calendário. Fechamento: + o mês anterior pelo banco × competência (`caixa-pelo-banco`, consulta 4).

- [ ] Testes: `test_resumo_e_painel_de_cfo_na_ordem` (índices crescentes de `alertas-financeiros` < `caixa-pelo-banco` < `Situação do dia` < `modo: fila` < `Ritmo e projeção`; contém "saldo_lido_em", "denso"; não contém "Curto"); `test_segunda_traz_a_semana_pelo_banco` (contém "consulta 2" e `caixa-pelo-banco` só na segunda); `test_fechamento_traz_caixa_x_competencia` (dia de fechamento contém "consulta 4"); ajustar `test_mensagem_financeiro_diaria_e_proibe_pagina` se a frase mudou.
- [ ] Ver falhar; implementar; suíte verde; commit.

### Task 3: Fechamento do pacote

- [ ] Changelog: entrada na 2.49.0 (mesmo dia) — "O resumo da manhã do Midas virou painel: …".
- [ ] `docs/claude/midas-e-relatorios.md`: o resumo novo e o script.
- [ ] Revisão final, merge, push. Operação no fechamento do dia: deploy `hsos-api` + `hsos-sistema` → `publicar-skills.sh --enviar` → `midas-open-finance.py --aplicar` → perguntar ao Midas.
