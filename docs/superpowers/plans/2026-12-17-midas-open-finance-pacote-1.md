# Midas com o Open Finance — Pacote 1 (skills + ferramenta) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Midas passa a ter consulta pronta para tudo o que o Open Finance do DataCore trouxe, e a ferramenta `inadimplencia` volta a funcionar com a régua por CNPJ e ganha fila, pagos no banco e lançar no Tiny.

**Architecture:** Três skills novas em `backend/skills/` (SQL no `gold`, lido pelo `banco-datacorehs__query`), ajustes em quatro existentes, e três modos novos na ferramenta MCP `hsos-relatorios__inadimplencia` (rotas do DataCore via `datacore.chamar_como_financeiro`, texto montado no servidor). Pacotes 2–4 do desenho ganham plano próprio depois.

**Tech Stack:** Python 3 / FastAPI / pytest; Postgres (DataCore, schema `gold`); OpenClaw skills (`SKILL.md`).

**Spec:** `docs/superpowers/specs/2026-12-17-midas-open-finance-design.md`

## Global Constraints

- Repositório público: nenhum valor absoluto da empresa em skill, teste ou doc (régua e consulta, nunca o número de hoje).
- Toda soma/total/veredito sai de consulta pronta; a skill diz "não recalcule".
- Palpite (`natureza`, `categoria_sugerida`, `origem != 'tiny'`) é dito com peso/confiança; alerta de saída é "vale olhar", nunca "houve erro".
- Banco parado (`saldo_motivo`, `bancos_parados`, conciliação > 3 dias) = aviso antes da lista; lista nunca chamada de completa.
- Skills de gestão dizem no topo: "só Erick e Nicholson".
- Toda consulta SQL é rodada contra o `datacore` em produção antes do commit (`~/projetos/bancos/.venv/bin/python` + `bancos.consultar("datacore", sql)`) e precisa devolver linha sem erro.
- Saída de ferramenta para o setor: sem a descrição do extrato (`descricao`).
- Changelog obrigatório ao fim do pacote.

## Review Focus

1. **Rota do DataCore fora do ar ou 403** em um modo novo → mensagem "não consegui ler… não estime" (como os modos atuais), nunca exceção. Teste em Task 2.
2. **Lista vazia sem banco parado** → "nada para lançar/baixar", com a data da conciliação/leitura do Tiny; **lista vazia COM banco parado** → nunca "nada", sempre o aviso. Teste em Task 2.
3. **Empresa sem `grupo` (CPF ou sem documento)** na planilha → célula vazia, sem quebrar. Teste em Task 1.
4. **Nome de contraparte começando com `=`/`+`/`-`/`@`** no texto do lançar → não importa (texto, não planilha); mas na planilha continua `_texto_seguro`. Teste em Task 1 já existe (`test_nome_de_cliente_nao_vira_formula`) — manter verde.
5. **Painel do dia com `saldo_inicial` nulo** → a consulta devolve linha com `saldo_motivo`, sem dividir por nulo nem sumir. Conferido em Task 4 rodando a consulta (e, se o saldo de hoje estiver preenchido, com `WHERE false` no CTE do saldo para simular).

---

### Task 1: Planilha de inadimplência por CNPJ

**Files:**
- Modify: `backend/app/relatorios/inadimplencia.py:77-84` (`_COLUNAS`, `_NUMERICAS`), `texto_da_lista` se citar filiais
- Test: `backend/tests/test_financeiro_inadimplencia.py`

**Interfaces:** Produces: `planilha(empresas: list[dict]) -> bytes` com cabeçalho `["Cliente","CNPJ/CPF","Grupo (raiz)","CNPJs no grupo","Títulos",…]`.

- [ ] **Step 1: Teste que falha** — `test_planilha_e_por_cnpj_com_grupo`: empresa `{"nome":"Alfa","documento":"11.222.333/0001-81","grupo":"11222333","cnpjs_no_grupo":2,...}` e outra com `grupo: None, cnpjs_no_grupo: 1` (CPF) → linha 1 do xlsx tem `"Grupo (raiz)"` e `"CNPJs no grupo"`, não tem `"Filiais"`; célula do grupo do CPF é `None`; `cnpjs_no_grupo` é número. Docstring: o DataCore tirou `filiais` em 16/12/2026 e a coluna saía vazia.
- [ ] **Step 2:** `python -m pytest tests/test_financeiro_inadimplencia.py -q` → FAIL.
- [ ] **Step 3:** Trocar `("Filiais","filiais",8)` por `("Grupo (raiz)","grupo",12), ("CNPJs no grupo","cnpjs_no_grupo",10)`; `_NUMERICAS`: sai `filiais`, entra `cnpjs_no_grupo`. Descrição da ferramenta (`routers/relatorios.py`): "busca" aceita a raiz de 8 dígitos para ver o grupo.
- [ ] **Step 4:** testes do arquivo verdes.
- [ ] **Step 5:** commit `fix(midas): planilha de inadimplência por CNPJ (DataCore 16/12)`.

### Task 2: Modos `fila`, `pagos_no_banco` e `lancar_no_tiny`

**Files:**
- Create: `backend/app/relatorios/financeiro_operacional.py` (texto puro, sem rede)
- Modify: `backend/app/routers/relatorios.py` (schema `modo` enum + `_inadimplencia` despacha), descrição da ferramenta
- Test: `backend/tests/test_financeiro_operacional.py`

**Interfaces:** Produces (usadas no Pacote 3):
- `texto_da_fila(r: dict) -> str` — de `GET /inadimplencia/fila-do-dia`
- `texto_pagos_no_banco(r: dict) -> str` — de `GET /inadimplencia/pagos-no-banco`
- `texto_lancar_no_tiny(r: dict) -> str` — de `GET /contas_pagar/lancar-no-tiny` (params padrão: `prioridade=alta`, `prioridade=media`)
- Todas terminam com `RODAPE_OPERACIONAL = "Números do DataCoreHS, posição de agora — não recalcule nem complete a lista."`

- [ ] **Step 1: Testes que falham** (pegar a forma real de cada resposta nos schemas do DataCore: `~/github/DataCore/backend/app/schemas` / `consultas.FilaDoDia`, `PagosNoBanco`, `LancarNoTiny`):
  - `test_fila_diz_quantos_de_quantos_e_a_explicacao`: 2 itens, `total_candidatos=148` → texto contém `"2 de 148"`, a `explicacao` de cada um, `fone`/`email`.
  - `test_fila_so_sem_contato_avisa_que_ninguem_registra`: todos `motivo="sem_contato"` → contém `"ninguém está registrando contato"`.
  - `test_lancar_lista_com_categoria_e_peso_e_sem_descricao`: item com `descricao="PIX ENVIADO XYZ"`, `categoria_sugerida="6.8 Serviços Aduaneiros"`, `categoria_sugerida_peso=100` → contém `"6.8 Serviços Aduaneiros (100%"`, **não** contém `"PIX ENVIADO XYZ"`; `talvez_lancadas` sai como `"conferir a conta <id>"`; `totais` aparecem por prioridade.
  - `test_banco_parado_vem_antes_e_lista_vazia_nao_e_limpa`: `lancar=[]`, `bancos_parados=[{"banco":"Itaú","atualizado_em":"2026-12-07T10:00:00"}]` → texto começa pelo aviso do Itaú e não contém `"nada para lançar"`.
  - `test_lista_vazia_sem_banco_parado_diz_nada_com_a_data`: → contém `"nada para lançar"` e a data de `conciliacao_rodada_em` em `DD/MM`.
  - `test_pagos_diz_de_quando_e_o_tiny`: `tiny_lido_em` → `"a lista reflete o Tiny de DD/MM HH:MM"` (hora de São Paulo).
  - `test_modo_novo_com_datacore_fora_responde_sem_estimar` (rota): `chamar_como_financeiro` levanta `ErroSistema` → resposta `isError` com `"Não estime"` — seguir o padrão de `test_financeiro_inadimplencia.py`.
  - `test_ferramenta_tem_os_modos_novos`: enum de `modo` == `["resumo","lista","fila","pagos_no_banco","lancar_no_tiny"]`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** Implementar o módulo (usar `brl` de `relatorios/inadimplencia.py`; datas em `America/Sao_Paulo`) e o despacho em `_inadimplencia` por `modo`. Descrição da ferramenta: uma frase por modo novo, dizendo quando usar ("quem eu cobro hoje?", "o que falta baixar/lançar no Tiny?").
- [ ] **Step 4:** `python -m pytest tests -q` verde (suíte inteira).
- [ ] **Step 5:** Uma chamada real de cada rota com o token do Midas para conferir que a forma bate com os testes (script solto em `~/projetos/midas-open-finance/trabalho/`, usando `datacore.chamar_como_financeiro` com o backend `.env` — só leitura). Se divergir, ajustar teste e código.
- [ ] **Step 6:** commit `feat(midas): fila de cobrança, pagos no banco e lançar no Tiny na ferramenta inadimplencia`.

### Task 3: Skill `caixa-pelo-banco`

**Files:** Create: `backend/skills/caixa-pelo-banco/SKILL.md`

Frontmatter no padrão de `caixa-projetado` (`name`, `description` com os gatilhos: "como foi a semana", "pelo banco", "regime de caixa", "caixa ou competência", "saída estranha/fora do padrão", "duplicidade", "painel"; `emoji: 🏦`; `always: false`).

- [ ] **Step 1:** Escrever as consultas 1–6 a partir dos recados `2026-12-08-fila-e-semana.md` (semana), `2026-12-08-mes-pelo-banco.md` (mês, origem, confiança) e `2026-12-08-saidas-fora-do-padrao.md` (alertas, resumo, duplicidades), com as regras de fala de cada recado e a nota da Onda 3 (tarifa reclassificada; número antigo não bate — não é erro).
- [ ] **Step 2: Consulta 7 "Painel do dia"** — uma linha, colunas: `saldo_inicial, saldo_lido_em, saldo_motivo, piso_sugerido, semana_abaixo_do_piso, periodo_abaixo_do_piso, veredito_caixa` (régua da consulta 2 da `caixa-projetado`), `ontem_entradas, ontem_saidas, ontem_fonte` (do dia útil anterior; se a fonte só der a semana, `ontem_fonte = 'semana corrente parcial'` e as colunas são da semana), `alertas_saida_novos, alertas_saida_altos, alertas_saida_valor` (desde o último dia útil, por `data`), `lancar_tiny_qtd, lancar_tiny_valor` (`banco_sem_tiny`, `lado='pagar'`, `prioridade IN ('alta','media')`, sem natureza `divida`/`tarifa`), `recebido_sem_baixa_valor` (semana corrente de `semana_pelo_banco`), `cartoes_usado, cartao_maior_pct, proxima_fatura`, `divida_proximo_vencimento` (texto por origem, ex. `'tiny_parcelamento: 14/01 R$ …; extrato_giro: 21/12 R$ …'` montado com `string_agg`, sem somar origens), `investimentos_saldo, investimentos_data`, `conciliacao_rodada_em`.
- [ ] **Step 3:** Rodar as 7 consultas no `datacore` de produção; a 7 devolve exatamente uma linha. Simular saldo nulo (Review Focus 5).
- [ ] **Step 4:** Regras de fala no fim (recados) + "só Erick e Nicholson".
- [ ] **Step 5:** commit `feat(midas): skill caixa-pelo-banco`.

### Task 4: Skill `banco-sem-tiny`

**Files:** Create: `backend/skills/banco-sem-tiny/SKILL.md`

- [ ] **Step 1:** Consultas 1–3 do recado `2026-12-08-banco-sem-tiny.md` + consulta 4 "frescor" (`max(conciliacao_rodada_em)`, `count(*) FILTER (WHERE ainda_nao_conciliado)`), com as regras do recado (separar "talvez nunca vá ao Tiny de propósito" de "parece esquecimento"; casamento provável = conferir; recorrente = sugerir conta recorrente; `cobranca_boleto` no receber; conciliação > 3 dias = lista inflada).
- [ ] **Step 2:** Seção "Lista do Financeiro": para o que vai ao setor, usar a ferramenta `inadimplencia` modos `lancar_no_tiny` e `pagos_no_banco` (régua da tela), e a tabela título × movimento do recado de 09/12. Quem vê o quê.
- [ ] **Step 3:** Rodar as 4 consultas em produção.
- [ ] **Step 4:** commit `feat(midas): skill banco-sem-tiny`.

### Task 5: Skill `posicao-financeira`

**Files:** Create: `backend/skills/posicao-financeira/SKILL.md`

- [ ] **Step 1:** Consultas: (1) custo bancário 12 meses por `tipo_custo` e por banco; (2) cartões — posição + gastos do mês por categoria; (3) dívida por `origem`, com `sobrepoe_tiny` e `estimado`, **sem total geral**; (4) investimentos — posição e série de `investimentos_diario`. Regras do recado `2026-12-10-custos-cartao-divida-investimentos.md` (não somar custo × cartão; não somar origens; `proximo_vencimento` no passado ≠ atraso; histórico desde 10/12/2026 com buracos). Só Erick e Nicholson.
- [ ] **Step 2:** Rodar as 4 em produção.
- [ ] **Step 3:** commit `feat(midas): skill posicao-financeira`.

### Task 6: Alertas novos em `alertas-financeiros`

**Files:** Modify: `backend/skills/alertas-financeiros/SKILL.md` (consulta + tabela "Como cada alerta é dito")

- [ ] **Step 1:** Acrescentar ao `UNION ALL` (ordens novas, sem renomear as existentes — o `financeiro_setor` usa `pagar_vencido_sem_baixa`, `cliente_virou_inadimplente`, `faturamento_recorrente_nao_emitido`):
  - `1.5 banco_sem_leitura` — `saldo_motivo` não nulo em `gold.caixa_semanal` (o_que = o motivo).
  - `2.5 caixa_abaixo_do_piso` — `semana_abaixo_do_piso` não nula, com `saldo_inicial` não nulo (valor = piso, quando = período).
  - `3.5 saida_fora_do_padrao` — `gold.saidas_fora_do_padrao`, `gravidade='alta'`, `data` desde o último dia útil; uma linha por alerta, o_que = `explicacao`.
  - `3.6 cartao_quase_no_limite` — `gold.cartao_posicao.pct_usado >= 80`.
- [ ] **Step 2:** Linhas na tabela de fala (saída: "vale olhar"; piso: "é sugestão, pelo histórico").
- [ ] **Step 3:** Rodar a consulta inteira em produção; sem erro, colunas iguais (`ordem, alerta, o_que, valor, quando`).
- [ ] **Step 4:** commit `feat(midas): alertas de banco sem leitura, piso, saída fora do padrão e cartão`.

### Task 7: Ajustes nas skills existentes + documentação + publicação

**Files:** Modify: `backend/skills/contas-receber/SKILL.md`, `indicadores-financeiros/SKILL.md`, `custos/SKILL.md`, `resultado-mensal/SKILL.md`, `docs/claude/midas-e-relatorios.md`, `frontend/src/data/changelog.ts`

- [ ] **Step 1:** `contas-receber`: inadimplência por CNPJ (`grupo`, `cnpjs_no_grupo`, busca pela raiz, `migrado`, `do_grupo`) e ponteiro para a fila (`modo: fila`). `indicadores-financeiros`/`custos`: onde falam de dívida/tarifa, uma linha apontando `posicao-financeira`. `resultado-mensal`: na consulta de fechamento, ponteiro para "mês pelo banco × competência" (`caixa-pelo-banco`, consulta 3).
- [ ] **Step 2:** `docs/claude/midas-e-relatorios.md`: seção "Open Finance — 17/12/2026" com as três skills, os modos novos, a régua "setor lê pela rota, gestão lê pelo gold".
- [ ] **Step 3:** Changelog: versão minor nova no topo, `novidade` ("O Midas passa a ler o caixa pelo banco: …") + `correcao` (planilha de inadimplência por CNPJ). `npx vitest run src/test/novidades.test.ts` verde.
- [ ] **Step 4:** `python -m pytest tests -q` verde; commit; merge na `main`; push.
- [ ] **Step 5:** `bash scripts/publicar-skills.sh` (ensaio) → conferir que lista as 3 novas e as 5 alteradas → `--enviar`. Conferência: perguntar ao Midas (conta do Erick) "como foi a semana passada pelo banco?" e "quanto temos aplicado?" sem citar skill; a resposta tem de trazer números das tabelas novas.
