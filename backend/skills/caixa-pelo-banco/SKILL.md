---
name: caixa-pelo-banco
description: >-
  A empresa contada pelo DINHEIRO que passou nos bancos (Open Finance do
  DataCoreHS): o painel do dia (saldo, piso, ontem pelo banco, saídas fora do
  padrão, o que falta lançar/baixar, cartões, dívida, investimentos), a semana
  e o mês pelo banco, caixa × competência (o DRE do papel contra o banco) e as
  saídas fora do padrão (duplicidade, contraparte nova, acima do normal).
  Use SEMPRE que perguntarem "como foi a semana/o mês pelo banco", regime de
  caixa, "o que entrou e saiu", "caixa ou competência", "por que o DRE não bate
  com o caixa", "tem saída estranha", pagamento duplicado ou fora do padrão,
  e para montar o painel da situação financeira do dia.
emoji: 🏦
always: false
---

# Caixa pelo banco — o que o dinheiro fez

⚠️ **Só para o Nicholson e o Erick Santos.** É gestão: saldo, dívida,
investimento, resultado pelo caixa e saída suspeita. Não vai ao Financeiro,
não vai a outro agente, não vai para página.

O DataCoreHS lê os bancos pela Pluggy (Open Finance) e monta isto no `gold`
três vezes ao dia (05:00, 17:45 e 20:15 UTC). A Pluggy lê os bancos às 12h30:
**às 8h da manhã o saldo e o "ontem" são os da leitura de ontem ao meio-dia** —
a tarde de ontem pode não estar. Diga sempre de quando é o número
(`saldo_lido_em`, `conciliacao_rodada_em`).

Toda soma, total, diferença e veredito sai das consultas abaixo. **Não some
nem compare de cabeça** — se a pergunta pede uma conta que não está aqui, diga
que não tem a consulta.

## 1. Painel do dia — uma linha com tudo

Use para o resumo da manhã e para "como estamos?". Devolve exatamente uma
linha.

```sql
WITH hoje AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS d),
ant AS (SELECT max(t.data) AS d FROM gold.dim_tempo t, hoje WHERE t.dia_util AND t.data < hoje.d),
-- os alertas olham DOIS dias úteis: a saída da tarde do dia D só chega ao gold na noite de
-- D+1 (Pluggy lê às 12h30); com um dia só, ela não apareceria em manhã nenhuma
ant2 AS (SELECT max(t.data) AS d FROM gold.dim_tempo t, ant WHERE t.dia_util AND t.data < ant.d),
cx AS (SELECT * FROM gold.caixa_semanal),
pior AS (SELECT semana, inicio_semana, fim_semana, fluxo_acumulado_conservador
           FROM cx ORDER BY fluxo_acumulado_conservador, semana LIMIT 1),
sal AS (SELECT saldo_inicial, saldo_lido_em, saldo_motivo, piso_sugerido, semana_abaixo_do_piso
          FROM cx ORDER BY semana LIMIT 1),
-- o dia útil anterior pelo banco; aplicação/resgate fica à parte (não é receita nem despesa)
dia AS (SELECT
          sum(valor) FILTER (WHERE lado = 'entrada' AND linha_dre <> 'aplicacao_financeira') AS entradas,
          sum(valor) FILTER (WHERE lado = 'saida'   AND linha_dre <> 'aplicacao_financeira') AS saidas,
          sum(CASE WHEN lado = 'entrada' THEN valor ELSE -valor END)
            FILTER (WHERE linha_dre = 'aplicacao_financeira')                           AS aplicacao_liquida,
          count(*) AS movimentos
          FROM silver.stg_movimentos_classificados, ant WHERE data = ant.d),
alt AS (SELECT count(*) AS novos, count(*) FILTER (WHERE gravidade = 'alta') AS altos,
               sum(valor) AS valor
          FROM gold.saidas_fora_do_padrao, ant2 WHERE data >= ant2.d),
-- a régua da lista do Financeiro (DataCore `lancar_no_tiny.py`): desde 01/10/2026, só
-- naturezas que viram conta a pagar, sem IOF, alta e média, e sem título provável
lan AS (SELECT count(*) AS qtd, sum(valor) AS valor, max(conciliacao_rodada_em) AS conciliacao
          FROM gold.banco_sem_tiny
         WHERE lado = 'pagar' AND prioridade IN ('alta', 'media')
           AND natureza IN ('fornecedor', 'imposto', 'folha', 'cartao', 'importacao', 'outros')
           AND natureza_regra IS DISTINCT FROM 'categoria Pluggy IOF'
           AND data >= date '2026-10-01'
           AND casamento_provavel_titulo_id IS NULL),
-- só a semana corrente (segunda de manhã ~zero): o total do que falta baixar é a ferramenta
sem_baixa AS (SELECT recebido_ainda_sem_baixa_valor AS valor FROM gold.semana_pelo_banco
               ORDER BY semana DESC LIMIT 1),
car AS (SELECT sum(usado) AS usado, max(pct_usado) AS maior_pct,
               min(vencimento_fatura) FILTER (WHERE vencimento_fatura >= hoje.d) AS proxima_fatura
          FROM gold.cartao_posicao, hoje),
div AS (SELECT string_agg(origem || ' ' || coalesce(credor, '') || ': próximo '
                 || to_char(proximo_vencimento, 'DD/MM') || ' R$ '
                 || replace(to_char(round(parcela_valor), 'FM999G999G999'), ',', '.')
                 || CASE WHEN estimado THEN ' (estimado)' ELSE '' END, '; '
                 ORDER BY proximo_vencimento) AS proximos
          -- só os próximos 30 dias: o `proximo_vencimento` do Tiny pode estar no passado
          -- sem atraso (parcela paga no banco, sem baixa) — passado não entra no painel
          FROM gold.divida_posicao d, hoje
         WHERE proximo_vencimento >= hoje.d AND proximo_vencimento < hoje.d + 30
           -- a parcela do Tiny que o extrato já mostra como giro (mesmo valor, régua do
           -- DataCore em `divida_posicao.sql`) aparece uma vez só, pelo extrato
           AND NOT (d.origem = 'tiny_parcelamento' AND EXISTS (
                 SELECT 1 FROM gold.divida_posicao g
                  WHERE g.origem = 'extrato_giro' AND g.sobrepoe_tiny
                    AND abs(g.parcela_valor - d.parcela_valor) < 0.005))),
inv AS (SELECT sum(saldo) AS saldo, max(data_posicao) AS data_posicao FROM gold.investimentos_posicao)
SELECT round(sal.saldo_inicial) AS saldo_inicial,
       to_char(sal.saldo_lido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') AS saldo_lido_em, sal.saldo_motivo,
       round(sal.piso_sugerido) AS piso_sugerido,
       sal.semana_abaixo_do_piso,
       (SELECT to_char(inicio_semana, 'DD/MM') || ' a ' || to_char(fim_semana, 'DD/MM')
          FROM cx WHERE cx.semana = sal.semana_abaixo_do_piso)            AS periodo_abaixo_do_piso,
       round(sal.saldo_inicial + pior.fluxo_acumulado_conservador)         AS saldo_minimo_pessimista,
       to_char(pior.inicio_semana, 'DD/MM') || ' a ' || to_char(pior.fim_semana, 'DD/MM')
                                                                           AS semana_mais_apertada,
       CASE WHEN sal.saldo_inicial IS NULL THEN 'sem saldo: ' || coalesce(sal.saldo_motivo, 'motivo não informado')
            WHEN sal.saldo_inicial + pior.fluxo_acumulado_conservador < 0
              THEN 'o saldo NÃO cobre: fica negativo na semana mais apertada'
            WHEN sal.semana_abaixo_do_piso IS NOT NULL
              THEN 'cobre, mas fura o piso sugerido no periodo_abaixo_do_piso'
            ELSE 'cobre as 13 semanas acima do piso sugerido, mesmo no pessimista' END
                                                                           AS veredito_caixa,
       to_char(ant.d, 'DD/MM')                                             AS ontem,
       round(dia.entradas) AS ontem_entradas, round(dia.saidas) AS ontem_saidas,
       round(dia.aplicacao_liquida) AS ontem_aplicacao_liquida, dia.movimentos AS ontem_movimentos,
       alt.novos AS alertas_saida_novos, alt.altos AS alertas_saida_altos,
       round(alt.valor) AS alertas_saida_valor,
       lan.qtd AS lancar_tiny_qtd, round(lan.valor) AS lancar_tiny_valor,
       round(sem_baixa.valor) AS recebido_sem_baixa_semana_valor,
       round(car.usado) AS cartoes_usado, round(car.maior_pct) AS cartao_maior_pct,
       to_char(car.proxima_fatura, 'DD/MM') AS proxima_fatura,
       div.proximos AS divida_proximos_vencimentos,
       round(inv.saldo) AS investimentos_saldo, to_char(inv.data_posicao, 'DD/MM') AS investimentos_data,
       to_char(lan.conciliacao AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') AS conciliacao_rodada_em
  FROM sal, pior, ant, dia, alt, lan, car, div, inv
  LEFT JOIN sem_baixa ON true;
```

| coluna | como dizer |
|---|---|
| `saldo_inicial`, `saldo_lido_em` | "Saldo nos bancos: R$ X (lido em DD/MM HH:MM)". **Nulo** = um banco ou a conciliação está parado: diga o `saldo_motivo` e não invente saldo |
| `veredito_caixa`, `piso_sugerido`, `periodo_abaixo_do_piso` | o veredito como está; o piso é **sugestão** ("pelo histórico, um colchão de ~4 semanas de saída é R$ X") — o Nicholson decide o piso dele |
| `saldo_minimo_pessimista`, `semana_mais_apertada` | o pior momento das 13 semanas no cenário pessimista |
| `ontem`, `ontem_entradas`, `ontem_saidas` | o dia útil anterior pelo banco, **sem** aplicação e resgate (`ontem_aplicacao_liquida` à parte: dinheiro que foi ou voltou da aplicação não é receita nem despesa). Pode faltar a tarde — diga |
| `alertas_saida_*` | saídas fora do padrão dos dois últimos dias úteis (a tarde só chega no dia seguinte; um alerta pode aparecer em duas manhãs) — detalhe na consulta 6 |
| `lancar_tiny_qtd`, `lancar_tiny_valor` | o que saiu do banco e falta lançar no Tiny, na régua da lista do Financeiro (a mesma da tela) — detalhe na skill `banco-sem-tiny` |
| `recebido_sem_baixa_semana_valor` | só **desta semana**: o que entrou e pagou título que o Tiny ainda tem em aberto (falta baixa, não é inadimplência). Não é o total — o total do que falta baixar é a ferramenta `inadimplencia`, `modo: pagos_no_banco` |
| `cartoes_usado`, `cartao_maior_pct`, `proxima_fatura` | uso dos cartões; `proxima_fatura` nula = nenhuma fatura futura lida ainda |
| `divida_proximos_vencimentos` | parcelas dos próximos 30 dias, por origem — **não some origens** (skill `posicao-financeira`) |
| `investimentos_saldo`, `investimentos_data` | quanto está aplicado e de quando é a posição |

## 2. A semana pelo banco — a última fechada contra as 4 anteriores

Segunda-feira e "como foi a semana?". Só semana com `semana_completa` (o
domingo passou e todo banco atualizou).

```sql
WITH s AS (SELECT * FROM gold.semana_pelo_banco WHERE semana_completa ORDER BY semana DESC LIMIT 5)
SELECT to_char(semana, 'DD/MM') || ' a ' || to_char(semana_fim, 'DD/MM') AS semana,
       round(entradas_clientes) AS entradas_clientes, round(saidas_operacionais) AS saidas_operacionais,
       round(impostos) AS impostos, round(importacao) AS importacao,
       round(amortizacao_de_divida) AS divida_paga, round(variacao_extrato) AS variacao_extrato,
       round(saldo_fim) AS saldo_fim, round(pct_saida_classificada_pelo_tiny) AS pct_saida_pelo_tiny,
       pago_sem_tiny, round(pago_sem_tiny_valor) AS pago_sem_tiny_valor,
       recebido_ainda_sem_baixa, round(recebido_ainda_sem_baixa_valor) AS recebido_sem_baixa_valor,
       alertas_novos, alertas_altos,
       round(avg(entradas_clientes) OVER (ORDER BY semana ROWS BETWEEN 4 PRECEDING AND 1 PRECEDING)) AS media_entradas_4s,
       round(avg(saidas_operacionais) OVER (ORDER BY semana ROWS BETWEEN 4 PRECEDING AND 1 PRECEDING)) AS media_saidas_4s
  FROM s
 ORDER BY s.semana DESC
 LIMIT 1;
```

Diga entradas e saídas contra a média, o saldo no fim, e o que ficou para
trás (pago sem conta no Tiny, recebido sem baixa, alertas). `saldo_fim` nulo
= "sem saldo registrado" (não havia foto antes de 07/12/2026) — nunca estime.

## 3. As 13 semanas — tendência

```sql
SELECT to_char(semana, 'DD/MM') AS semana, semana_completa,
       round(entradas_total) AS entradas, round(saidas_total) AS saidas,
       round(variacao_extrato) AS variacao, round(saldo_fim) AS saldo_fim
  FROM gold.semana_pelo_banco
 ORDER BY semana;
```

## 4. O mês pelo banco × o papel (caixa × competência)

O DRE conta o mês pela emissão no Tiny ("no papel"); esta consulta conta pelo
dinheiro. Só meses com `mes_completo`.

```sql
SELECT to_char(mes, 'MM/YYYY') AS mes,
       round(entradas_clientes) AS recebido, round(receita_bruta_papel) AS faturado,
       round(diferenca_receita) AS dif_receita,
       round(saidas_operacionais) AS despesa_paga, round(despesa_operacional_papel) AS despesa_lancada,
       round(diferenca_despesa) AS dif_despesa,
       round(impostos) AS impostos_pagos, round(impostos_papel) AS impostos_apurados,
       round(resultado_caixa) AS resultado_caixa, round(resultado_papel_sem_cmv) AS resultado_papel_sem_cmv,
       round(diferenca_resultado) AS dif_resultado,
       round(variacao_saldo) AS variacao_saldo, round(aplicacao_financeira_liquida) AS aplicacao_liquida,
       round(pct_saida_classificada_pelo_tiny) AS pct_tiny, round(pct_saida_por_palpite) AS pct_palpite,
       round(pct_saida_sem_classificacao) AS pct_sem_classificacao,
       papel_provisorio
  FROM gold.caixa_x_competencia_mensal
 WHERE mes_completo
 ORDER BY mes DESC
 LIMIT 6;
```

- **`papel_provisorio = true`** (o mês corrente e o anterior): o papel ainda
  cresce — o a pagar entra no Tiny ~35 dias depois de pago. Diferença de
  despesa grande nesses meses é **atraso de lançamento**, não gasto a mais.
- **Resultado sem CMV**: o custo da mercadoria não passa no banco; o que passa
  é a importação, em linha própria.
- **Explique a diferença**, não só mostre: receita que entrou × faturada
  (prazo de recebimento, inadimplência); despesa paga × lançada (atraso de
  lançamento — skill `banco-sem-tiny`); impostos pagos × apurados.
- Leia a `variacao_saldo` junto da `aplicacao_liquida`: dinheiro que foi para
  a aplicação não é dinheiro perdido.
- **Diga a confiança junto do número**: "pelo banco, saíram R$ X em despesa
  operacional (Y% casado com o Tiny, o resto estimado)". Os `pct_*` não somam
  100: o resto é saída por classe (cartão, retirada de sócio).

## 5. De onde veio o dinheiro de um mês

Troque o mês. `origem`: `tiny` (casou com a conta — certo), `categoria_sugerida`
(palpite bom), `natureza` (palpite), `sem_classificacao`, `classe` (fatura do
cartão, sócio, aplicação).

```sql
SELECT lado, linha_dre, origem, movimentos, round(valor) AS valor
  FROM gold.caixa_mensal_realizado
 WHERE mes = date_trunc('month', current_date - interval '1 month')::date
 ORDER BY lado, valor DESC;
```

## 6. Saídas fora do padrão

```sql
SELECT tipo, gravidade, to_char(data, 'DD/MM') AS data, round(valor) AS valor,
       contraparte_nome, banco, explicacao, tem_conta_no_tiny, relacionado_tem_conta_no_tiny
  FROM gold.saidas_fora_do_padrao
 ORDER BY (gravidade = 'alta') DESC, data DESC
 LIMIT 30;
```

Resumo por tipo:

```sql
SELECT tipo, gravidade, count(*) AS alertas, round(sum(valor)) AS valor
  FROM gold.saidas_fora_do_padrao GROUP BY 1, 2 ORDER BY 1;
```

| `tipo` | quando aparece |
|---|---|
| `duplicidade` | mesma contraparte e valor (≥ R$ 500) até 7 dias depois de outra saída igual |
| `contraparte_nova` | primeira saída para ela, ≥ R$ 5 mil, sem histórico no Tiny |
| `acima_do_normal` | ≥ 2× a mediana dela e ≥ 1,5× o maior já pago |
| `pessoa_fisica_alta` | saída para CPF ≥ R$ 5 mil, fora da folha |
| `recorrente_faltou` | pagava todo mês e, neste, passou do dia de costume |
| `natureza_fora_da_curva` | a soma do mês de uma natureza ≥ 1,5× a mediana |

- **Alerta não é acusação.** Diga "vale olhar", nunca "houve erro". Comece
  pelos de gravidade `alta`, mais recentes, citando a `explicacao`.
- Duplicidade com as duas pernas com conta no Tiny (`tem_conta_no_tiny` e
  `relacionado_tem_conta_no_tiny`) é mais provavelmente duas contas legítimas.
- Não há "resolvido": um alerta já explicado fica na tabela até sair da
  janela de 90 dias.

## Armadilhas

- **Desde 10/12/2026 a tarifa bancária mudou de linha**, inclusive nos meses
  fechados (saiu de impostos/sem classificação, entrou em
  `tarifas_bancarias`). Número de mês passado que você guardou não bate mais —
  não é erro.
- O "ontem" vem de `silver.stg_movimentos_classificados` (a mesma origem do
  mês pelo banco). Movimento com data futura (agendado) não entra.
- Os baldes e o saldo dependem de **todos** os bancos lidos: com
  `saldo_motivo` preenchido, avise antes de qualquer número.
