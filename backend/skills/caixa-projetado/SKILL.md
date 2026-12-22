---
name: caixa-projetado
description: >-
  O caixa projetado da Health & Safety para as próximas 13 semanas, pelo
  DataCoreHS: saldo real dos bancos, o que deve entrar e sair por semana, o
  saldo projetado, a semana mais apertada e se o caixa fura o piso sugerido.
  Use SEMPRE que perguntarem "vamos ter caixa?", fluxo de caixa, caixa projetado,
  próximas semanas ou meses, aperto de caixa, "dá para pagar X em tal data",
  "quanto preciso ter em conta" ou capital de giro.
emoji: 💧
always: false
---

# Caixa projetado — as próximas 13 semanas

A projeção mora numa tabela só: **`gold.caixa_semanal`**, uma linha por semana
(`semana` 0 = a corrente, a partir de hoje; 1 a 12 = as seguintes), refeita toda
madrugada às 05:00. A conta é do DataCoreHS (`analytics/macros/caixa_projetado.sql`):
**não refaça, não "corrija" e não some de cabeça.** Tudo o que a resposta diz sai das
duas consultas abaixo.

Para "o que vence esta semana" ou "quanto está vencido", título a título, a skill é a
`contas-receber`. Esta é para o **futuro agregado**.

⚠️ **O vencido há mais de 7 dias não entra no fluxo** (DataCore, 23/11/2026):
quase sempre é conta paga sem baixa no Tiny. Ele fica em `saida_vencida_antiga`
(semana 0; a parte de parcelas em `saida_vencida_antiga_parcelas`), e o cenário em
que nada foi pago é `fluxo_acumulado_conservador_com_vencido`. Ao dar o caixa, diga
o valor que ficou de fora e por quê, em uma linha. Ele **já vem sem** o que a conciliação
achou pago no banco: não subtraia `saida_ja_paga_no_banco` dele.

## O que você precisa saber antes de responder

1. **O saldo dos bancos chega pelo Open Finance** (DataCore, 08/12/2026).
   `saldo_inicial` é o disponível somado dos bancos, lido em `saldo_lido_em`; o
   saldo da semana é ele somado ao fluxo acumulado. **Não peça o saldo quando ele
   vier preenchido** — use-o e diga de quando é. Se a pessoa informar outro saldo,
   **o informado vale** (Consulta 2).
   - **Saldo nulo** = algum banco ou a conciliação não atualiza há mais de 3 dias (o
     DataCore nunca soma parcial). Diga o `saldo_motivo` e volte ao modo sem saldo:
     peça o saldo ou responda *quanto precisa ter em conta*.
   - **Título já resolvido no banco sai da conta:** o que a conciliação casou com o
     extrato já está no saldo, mesmo sem baixa no Tiny. Fica em
     `entrada_ja_recebida_no_banco` / `saida_ja_paga_no_banco`, só para conferência.
2. **O a pagar é quase todo ESTIMADO.** O Financeiro lança a conta depois de paga,
   então a saída das próximas semanas vem do ritmo histórico de pagamento, por dia do
   mês. A entrada das primeiras semanas é quase toda **conhecida** (títulos já
   lançados); a das últimas é ritmo.
3. ⚠️ **A importação fica FORA, salvo se já estiver lançada** (`saida_importacao`). Ela é
   grande e irregular — às vezes maior que um mês inteiro de despesa operacional. Toda resposta diz isso
   e pergunta se há importação prevista no período.
   Com saldo, a Consulta 2 traz o **cenário** (22/12/2026): `saldo_minimo_com_importacao_media`
   é o menor saldo pessimista se ela vier no ritmo médio do último ano, e
   `folga_acima_do_piso` é quanto dá para pagar **já** sem furar o piso. É cenário, não
   previsão: a média esconde trimestres muito maiores (`importacao_pior_trimestre`).
4. ⚠️ **O erro é grande.** Testada em datas passadas, a projeção errou o fluxo de 13
   semanas entre −77% e +100%. Ela serve para mostrar **a direção e onde está o aperto**,
   não para cravar um número. Por isso a resposta se apoia no `fluxo_acumulado_conservador`
   — o acumulado corrigido pelo viés do teste, só na direção pessimista.

## Consulta 1 — semana a semana

```sql
SELECT semana,
       to_char(inicio_semana, 'DD/MM') || ' a ' || to_char(fim_semana, 'DD/MM') AS periodo,
       round(entrada_total)               AS entra,
       round(entrada_conhecida)           AS entra_conhecido,
       round(saida_total)                 AS sai,
       round(saida_conhecida)             AS sai_conhecido,
       round(saida_importacao)            AS importacao_lancada,
       round(fluxo_liquido)               AS fluxo_da_semana,
       round(fluxo_acumulado)             AS acumulado,
       round(fluxo_acumulado_conservador) AS acumulado_pessimista,
       round(saldo_projetado)             AS saldo_fim_semana,
       round(saldo_projetado_conservador) AS saldo_fim_semana_pessimista,
       confianca,
       erro_tipico_entrada_pct, erro_tipico_saida_pct,
       data_referencia
  FROM gold.caixa_semanal
 ORDER BY semana;
```

## Consulta 2 — o veredito

Sem saldo informado, deixe os dois `NULL::numeric` como estão: vale o saldo do banco.
Se a pessoa **informou** um saldo, troque **os dois** `NULL::numeric` da CTE `s` pelo
número (sem pontuação de milhar) — o primeiro é o saldo, o segundo marca que foi informado.

```sql
WITH c AS (SELECT * FROM gold.caixa_semanal),
s AS (SELECT coalesce(NULL::numeric, (SELECT saldo_inicial FROM c LIMIT 1)) AS saldo_hoje,
             NULL::numeric IS NOT NULL                                   AS informado),
pior AS (
  SELECT semana, inicio_semana, fim_semana, fluxo_acumulado_conservador
    FROM c ORDER BY fluxo_acumulado_conservador, semana LIMIT 1),
base AS (SELECT saldo_lido_em, saldo_motivo, piso_sugerido,
                round(sum(entrada_ja_recebida_no_banco) OVER ()) AS ja_recebido_no_banco,
                round(sum(saida_ja_paga_no_banco) OVER ())       AS ja_pago_no_banco
           FROM c LIMIT 1),
abaixo AS (
  SELECT min(c.semana) AS semana
    FROM c CROSS JOIN s CROSS JOIN base b
   WHERE s.saldo_hoje + c.fluxo_acumulado_conservador < b.piso_sugerido),
imp AS (
  SELECT round(avg(importacao)) AS importacao_media_mes,
         count(*) FILTER (WHERE importacao > 0) AS meses_com_importacao,
         round(max(tres_meses)) AS importacao_pior_trimestre
    FROM (SELECT importacao, sum(importacao) OVER (ORDER BY mes ROWS 2 PRECEDING) AS tres_meses
            FROM gold.dre_mensal
           WHERE mes_lancado
             AND mes >= date_trunc('month', current_date) - interval '12 months'
             AND mes <  date_trunc('month', current_date)) m),
-- cenário: a média mensal de importação espalhada nas semanas, menos a já lançada
cenario AS (
  SELECT min(s.saldo_hoje + c.fluxo_acumulado_conservador
             - greatest(0, imp.importacao_media_mes * 12 / 52 * (c.semana + 1)
                           - c.importacao_acumulada)) AS saldo_minimo
    FROM (SELECT semana, fluxo_acumulado_conservador,
                 sum(saida_importacao) OVER (ORDER BY semana) AS importacao_acumulada
            FROM c) c CROSS JOIN s CROSS JOIN imp)
SELECT (SELECT data_referencia FROM c LIMIT 1)                          AS data_referencia,
       round(s.saldo_hoje)                                              AS saldo_hoje,
       CASE WHEN s.informado THEN 'informado' WHEN s.saldo_hoje IS NOT NULL
            THEN 'banco' END                                            AS origem_do_saldo,
       to_char(b.saldo_lido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI')
                                                                        AS saldo_lido_em,
       b.saldo_motivo,
       round(b.piso_sugerido)                                           AS piso_sugerido,
       round((SELECT sum(fluxo_liquido) FROM c))                        AS fluxo_13_semanas,
       round((SELECT max(fluxo_acumulado_conservador) FILTER (WHERE semana = 12) FROM c))
                                                                        AS acumulado_pessimista_13_semanas,
       pior.semana                                                      AS semana_mais_apertada,
       to_char(pior.inicio_semana, 'DD/MM') || ' a ' || to_char(pior.fim_semana, 'DD/MM')
                                                                        AS periodo_mais_apertado,
       round(pior.fluxo_acumulado_conservador)                          AS pior_acumulado_pessimista,
       round(s.saldo_hoje + pior.fluxo_acumulado_conservador)           AS saldo_minimo_pessimista,
       round(greatest(0, -pior.fluxo_acumulado_conservador))            AS precisa_ter_em_conta_hoje,
       (SELECT to_char(min(c1.inicio_semana), 'DD/MM') FROM c c1
         WHERE NOT EXISTS (SELECT 1 FROM c c2
                            WHERE c2.semana >= c1.semana
                              AND c2.fluxo_acumulado_conservador < 0))
                                                                        AS positivo_de_vez_a_partir_de,
       a.semana                                                         AS semana_abaixo_do_piso,
       (SELECT to_char(inicio_semana, 'DD/MM') || ' a ' || to_char(fim_semana, 'DD/MM')
          FROM c WHERE c.semana = a.semana)                             AS periodo_abaixo_do_piso,
       CASE WHEN s.saldo_hoje IS NULL THEN
              CASE WHEN pior.fluxo_acumulado_conservador >= 0
                   THEN 'sem saldo; o fluxo não fica negativo nem no pessimista'
                   ELSE 'sem saldo; é preciso ter em conta hoje pelo menos precisa_ter_em_conta_hoje' END
            WHEN s.saldo_hoje + pior.fluxo_acumulado_conservador < 0
              THEN 'o saldo NÃO cobre: fica negativo na semana mais apertada'
            WHEN a.semana IS NOT NULL
              THEN 'cobre, mas fura o piso sugerido na semana_abaixo_do_piso'
            ELSE 'cobre as 13 semanas acima do piso sugerido, mesmo no pessimista' END
                                                                        AS veredito,
       b.ja_recebido_no_banco, b.ja_pago_no_banco,
       (SELECT count(*) FILTER (WHERE confianca = 'alta')  FROM c)      AS semanas_confianca_alta,
       (SELECT count(*) FILTER (WHERE confianca = 'baixa') FROM c)      AS semanas_confianca_baixa,
       round((SELECT sum(saida_importacao) FROM c))                     AS importacao_lancada_no_periodo,
       imp.importacao_media_mes, imp.meses_com_importacao, imp.importacao_pior_trimestre,
       round(cenario.saldo_minimo)                                      AS saldo_minimo_com_importacao_media,
       round(s.saldo_hoje + pior.fluxo_acumulado_conservador - b.piso_sugerido)
                                                                        AS folga_acima_do_piso
  FROM s CROSS JOIN pior CROSS JOIN base b CROSS JOIN abaixo a CROSS JOIN imp CROSS JOIN cenario;
```

`saldo_lido_em` já sai no horário de Brasília. O `veredito` compara o saldo pessimista
com o **piso sugerido** e com o zero; `semana_abaixo_do_piso` é calculada sobre o saldo
usado (banco ou informado), não lida da tabela.

## Confira antes de responder

- **`data_referencia` tem que ser hoje.** A tabela é refeita de madrugada. Se a data
  for antiga, o build parou: diga a data e chame `avisar_administrador` — projeção
  velha com cara de nova é pior que nenhuma.
- A Consulta 1 tem que ter as semanas 0 a 12. Faltou semana: pare e avise.

## Ao responder

- **Comece pelo veredito da Consulta 2**, em uma frase, **pelo piso, não pelo zero**:
  - Com saldo: *"Com R$ Y nos bancos (saldo de 07/12 09:53), o saldo pessimista fica
    acima do piso nas 13 semanas; o mínimo é R$ Z, na semana de …"* — ou *"… fura o
    piso na semana de DD/MM a DD/MM"* (`periodo_abaixo_do_piso`). Saldo informado pela
    pessoa: diga que a conta usou o dela.
  - **Saldo pessimista negativo** (`o saldo NÃO cobre`) é o alerta mais grave e vem
    antes de qualquer conversa sobre piso.
  - Sem saldo: comece pelo `saldo_motivo` e siga como antes — *"no cenário pessimista,
    o aperto maior é a semana de 16/11 a 22/11: é preciso ter pelo menos R$ X em conta
    hoje."*
- ⚠️ **O piso é SUGESTÃO, e se diz assim:** *"pelo histórico, um colchão de ~4 semanas
  de saída é R$ X"*. É a mediana do que saiu do banco em 4 semanas seguidas (fora
  retirada de sócio, aplicação e transferência entre contas). Quem decide o piso da
  empresa é o Erick e o Nicholson — não o chame de mínimo obrigatório.
- **Uma linha de conferência** quando `ja_recebido_no_banco` ou `ja_pago_no_banco`
  for maior que zero: *"R$ X a receber e R$ Y a pagar já resolvidos no banco, ainda
  sem baixa no Tiny — fora da conta."*
- **"Quando o aperto passa"** é o `positivo_de_vez_a_partir_de` (a semana desde a
  qual o acumulado pessimista não volta a ficar negativo). Nunca leia isso da tabela
  à mão: em 19/11/2026 a resposta disse "de 30/11 em diante" e a semana de 30/11 ainda
  dava −R$ 17 mil. Nulo = o acumulado pessimista termina as 13 semanas negativo.
- Em seguida, **o fluxo das 13 semanas** e, se pedirem, a tabela da Consulta 1 —
  `entra`, `sai`, `acumulado` e `confianca`. Semana com confiança `baixa` vai marcada.
- **Sempre, as três ressalvas, curtas:** (1) com saldo: *"saldo do banco de DD/MM
  HH:MM"* (`saldo_lido_em`); sem saldo: é fluxo, não saldo; (2) a importação
  só entra se lançada — cite `importacao_media_mes` e `meses_com_importacao` do último
  ano, diga o `saldo_minimo_com_importacao_media` como cenário (e que fura o piso, se
  furar) e pergunte se há importação prevista; (3) o erro típico é grande, então o número
  é direção, não valor exato.
- **Pagamento ou investimento pontual** ("dá para pagar R$ 200 mil em dezembro?"):
  subtraia o valor do `acumulado_pessimista` a partir da semana do pagamento **pela
  consulta**, não de cabeça, e compare o resultado somado ao saldo com o
  `piso_sugerido` — some uma coluna no SQL com `CASE WHEN inicio_semana >=
  DATE '…' THEN fluxo_acumulado_conservador - 200000 ELSE fluxo_acumulado_conservador END`
  e leia o menor valor.
- **Não explique o porquê** de uma semana ser negativa além do que as colunas mostram
  (conhecido × estimado, importação lançada, parcelas). Causa que você não mediu, você
  não afirma.
- Resposta de número é texto e tabela. Painel só se pedirem.

## Notas relacionadas

- Título a título, vencido, inadimplência, agenda desta semana: skill `contas-receber`.
- Resultado do mês (lucro, que é competência e não caixa): skill `resultado-mensal`.
  Lucro alto com caixa apertado é normal quando há importação, parcela de dívida ou
  venda a prazo — diga isso se perguntarem por que um não acompanha o outro.
- A régua mora no DataCoreHS: `analytics/macros/caixa_projetado.sql` e
  `models/gold/caixa_semanal.sql`. ⚠️ **Régua muda lá primeiro.**
