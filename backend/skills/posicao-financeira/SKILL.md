---
name: posicao-financeira
description: >-
  A posição financeira da Health & Safety pelos bancos (Open Finance do
  DataCoreHS): quanto devemos (empréstimos, capital de giro, parcelamentos de
  imposto), quanto temos aplicado (CDB, fundos), como estão os cartões (limite,
  uso, fatura, gastos por categoria) e quanto os bancos nos custam (tarifas,
  IOF, juros). Use SEMPRE que perguntarem dívida, endividamento, empréstimo,
  capital de giro, parcela, investimento, aplicação, "quanto temos aplicado",
  rendimento, cartão de crédito, limite, fatura, tarifa bancária, IOF ou custo
  do banco.
emoji: 🏛️
always: false
---

# Posição financeira — dívida, aplicação, cartões e custo do banco

⚠️ **Só para o Nicholson e o Erick Santos.** Não vai ao Financeiro, a outro
agente nem para página.

Tudo do `gold`, refeito 3× ao dia a partir da Pluggy e do Tiny. Diga sempre de
quando é a posição (`lido_em`, `data_posicao`). Totais saem da consulta — não
some de cabeça, e **nunca some as origens da dívida** (abaixo).

## 1. Dívida

`gold.divida_posicao` tem uma linha por dívida e por **origem**:

- `tiny_parcelamento` — lote parcelado em aberto no Tiny (inclui os contratos
  de capital de giro do Itaú **e** dois seguros, que o Tiny lança junto);
- `extrato_giro` — o capital de giro estimado pelo extrato ("PARCELA GIRO
  n/N"): `saldo = parcelas restantes × parcela`, **sem juros**
  (`estimado = true`). Marcado `sobrepoe_tiny = true`: é a MESMA dívida que já
  está no Tiny, vista pelo banco;
- `pluggy` — empréstimo informado pelo banco e cheque especial usado (hoje
  vazio: a Pluggy não entrega o giro do Itaú).

```sql
WITH d AS (SELECT * FROM gold.divida_posicao)
SELECT origem, credor, descricao, round(saldo) AS saldo, round(parcela_valor) AS parcela,
       parcelas_restantes, to_char(proximo_vencimento, 'DD/MM/YYYY') AS proximo_vencimento,
       to_char(ultimo_vencimento, 'MM/YYYY') AS ultima_parcela, estimado, sobrepoe_tiny,
       -- a régua do DataCore (`divida_posicao.sql`): entre origens, some só o que tem
       -- `sobrepoe_tiny` falso — o giro do extrato que já está no Tiny fica de fora
       sobrepoe_tiny IS NOT TRUE AS entra_no_total,
       round(sum(saldo) FILTER (WHERE sobrepoe_tiny IS NOT TRUE) OVER ()) AS total_pela_regua,
       round(sum(saldo) FILTER (WHERE origem = 'extrato_giro') OVER ())    AS giro_pelo_extrato
  FROM d
 ORDER BY origem, saldo DESC;
```

- **`total_pela_regua`** é o número para "quanto devemos": a régua do DataCore
  (soma só o que não se sobrepõe — o giro do extrato que já está no Tiny fica
  fora, e vale o do Tiny). O do Tiny tende a ser **teto**: inclui os dois seguros
  lançados junto do Itaú e parcelas já pagas no banco ainda sem baixa.
  `giro_pelo_extrato` é a outra leitura do mesmo giro (sem juros, pelo que o
  banco já debitou) — diga as duas quando perguntarem do Itaú, **nunca as some**.
  Nunca some as linhas você mesmo.
- A diferença Tiny × extrato do giro é, em boa parte, parcela já paga no banco
  e não baixada no Tiny. Por isso o `proximo_vencimento` do Tiny pode estar
  **no passado sem a parcela estar atrasada** — não diga "atrasada".
- Parcelas e vencimentos dos próximos 30 dias também estão no Painel do dia
  (skill `caixa-pelo-banco`).

## 2. Investimentos

```sql
SELECT banco, tipo, subtipo, nome, emissor, round(saldo) AS saldo, taxa, tipo_taxa,
       to_char(vencimento, 'DD/MM/YYYY') AS vencimento, to_char(data_posicao, 'DD/MM') AS posicao_de,
       round(sum(saldo) OVER ()) AS total_aplicado
  FROM gold.investimentos_posicao
 ORDER BY saldo DESC;
```

Evolução (rendeu quanto desde que medimos):

```sql
SELECT data_posicao, round(sum(saldo)) AS saldo_total, count(*) AS investimentos
  FROM gold.investimentos_diario
 GROUP BY data_posicao
 ORDER BY data_posicao;
```

⚠️ O histórico **começa em 10/12/2026** e não pode ser refeito (a Pluggy só dá
a posição atual). `data_posicao` é a data que o banco informa, chega com dias de
atraso, tem buracos e pode ser regravada. Diferença entre duas datas inclui
aplicação e resgate, não só rendimento — diga isso; para separar, o mês pelo
banco (`aplicacao_financeira_liquida`, skill `caixa-pelo-banco`).

## 3. Cartões

Posição de hoje:

```sql
SELECT banco, nome, round(limite) AS limite, round(usado) AS usado, round(disponivel) AS disponivel,
       round(pct_usado) AS pct_usado, to_char(vencimento_fatura, 'DD/MM') AS vencimento_fatura,
       to_char(lido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') AS lido_em,
       round(sum(usado) OVER ()) AS usado_total
  FROM gold.cartao_posicao
 ORDER BY pct_usado DESC;
```

Gastos por mês e categoria (troque o mês):

```sql
SELECT banco, cartao, coalesce(categoria_pluggy, 'sem_categoria') AS categoria,
       compras, round(valor) AS valor, maior_estabelecimento,
       round(sum(valor) OVER ()) AS total_do_mes
  FROM gold.cartao_gastos_mensal
 WHERE mes = date_trunc('month', current_date)::date
 ORDER BY valor DESC;
```

`valor` é líquido (compras − estornos) e pode, raramente, ficar negativo.

## 4. Custo do banco

```sql
SELECT tipo_custo, banco, sum(movimentos) AS movimentos, round(sum(valor)) AS valor,
       round(sum(sum(valor)) OVER (PARTITION BY tipo_custo)) AS total_do_tipo,
       round(sum(sum(valor)) OVER ()) AS total_12_meses
  FROM gold.custo_bancario_mensal
 WHERE mes >= date_trunc('month', current_date) - interval '11 months'
 GROUP BY tipo_custo, banco
 ORDER BY total_do_tipo DESC, valor DESC;
```

| `tipo_custo` | o que é |
|---|---|
| `tarifa_conta` | tarifas da conta (PIX, TED, pacote, título vencido…) |
| `iof_cartao` / `tarifa_cartao` | IOF e tarifa dentro da fatura do cartão |
| `juros` | juros cobrados na conta |
| `iof` | IOF de verdade na conta |

- **Não some custo bancário com gastos do cartão**: `iof_cartao` e
  `tarifa_cartao` aparecem nas duas tabelas.
- Pagamento da fatura debitado na conta **não** é custo (é a fatura, já contada
  nos gastos do cartão).
- Débito "TARIFA …" que a Pluggy rotula como IOF é tarifa (desde 10/12/2026).
