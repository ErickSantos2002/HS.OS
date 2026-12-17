---
name: banco-sem-tiny
description: >-
  O que passou pelo banco e não está no Tiny (Open Finance do DataCoreHS): o
  que saiu e falta LANÇAR como conta a pagar (com onde lançar), o que entrou e
  falta BAIXAR, o que talvez já esteja lançado, e se o atraso de lançamento
  está caindo. Use SEMPRE que perguntarem "o que falta lançar no Tiny", "o que
  falta baixar", conta a pagar que não foi lançada, pagamento sem conta,
  dinheiro que entrou sem conta a receber, atraso de lançamento, "por que a
  despesa do mês está baixa" ou conciliação do banco com o Tiny.
emoji: 🧾
always: false
---

# Banco sem Tiny — o que lançar, onde, e o que baixar

O a pagar entra no Tiny, em mediana, semanas depois de sair do banco. Enquanto
não entra, o dinheiro some do DRE, do Balancete, da margem e do ritmo do caixa.
Esta skill diz **o que lançar, onde e para quem pedir**.

## Quem vê o quê

| | Financeiro (Leandro, Lidisay) | Nicholson e Erick |
|---|---|---|
| A lista do que lançar/baixar, com onde lançar | ✅ — pela ferramenta (abaixo) | ✅ |
| Totais por natureza, tendência do atraso | — | ✅ |
| "Isso deveria estar no Tiny?" (folha, imposto, dívida, cartão) | — | ✅ — eles decidem uma vez |

## A lista do Financeiro — use a FERRAMENTA, não o SQL

Para "o que falta lançar/baixar" (e sempre que o texto for ao Financeiro), use
a ferramenta `inadimplencia`:

- `modo: lancar_no_tiny` — o que saiu do banco e falta lançar, com a categoria
  sugerida e o peso, e o que talvez já esteja lançado ("conferir a conta X").
- `modo: pagos_no_banco` — títulos a receber que o banco mostra pagos e o Tiny
  ainda tem em aberto: dar **baixa**.

São as listas da **tela** do Financeiro, com a régua de lá (desde 01/10/2026,
sem dívida, tarifa nem IOF): o número bate com o que eles veem. **Repita o
texto da ferramenta; não recalcule nem complete a lista.**

⚠️ "Falta baixar" tem dois números e eles **não batem** em geral:

| | `pagos_no_banco` (ferramenta) | `recebido_ainda_sem_baixa` (gold, skill `caixa-pelo-banco`) |
|---|---|---|
| unidade | títulos | movimentos do extrato |
| valor | do título | do movimento |
| muda | a cada leitura do Tiny | só quando o dbt roda |

Um movimento pode quitar vários títulos (ou o contrário). Para "o que falta
baixar agora", a ferramenta; para a série semanal, o gold.

## A visão de gestão — SQL no `gold` (só Nicholson e Erick)

`gold.banco_sem_tiny`: uma linha por movimento sem conta no Tiny (últimos 180
dias, os dois lados). `natureza`, `categoria_sugerida` e
`casamento_provavel_*` são **palpites** — diga com o peso.

### 1. As pendências por prioridade

```sql
SELECT to_char(data, 'DD/MM') AS data, dias_desde, lado, round(valor) AS valor,
       coalesce(contraparte_nome, descricao) AS quem, natureza,
       categoria_sugerida, categoria_sugerida_peso AS peso_pct, contas_no_tiny_12m,
       recorrente, casamento_provavel_titulo_id AS conta_provavel, prioridade
  FROM gold.banco_sem_tiny
 ORDER BY CASE prioridade WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END, valor DESC
 LIMIT 30;
```

### 2. O resumo por natureza — o que falta, em que grupo

```sql
SELECT lado, natureza, count(*) AS movimentos, round(sum(valor)) AS valor,
       count(*) FILTER (WHERE casamento_provavel_titulo_id IS NOT NULL) AS com_conta_provavel,
       count(*) FILTER (WHERE recorrente) AS recorrentes,
       round(sum(valor) FILTER (WHERE dias_desde > 30)) AS valor_ha_mais_de_30_dias,
       to_char(max(conciliacao_rodada_em) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') AS conciliacao_de
  FROM gold.banco_sem_tiny
 GROUP BY 1, 2
 ORDER BY 1, 4 DESC;
```

### 3. A tendência — o atraso está caindo?

```sql
SELECT to_char(mes, 'MM/YYYY') AS mes, lado,
       round(sum(valor_total)) AS passou_pelo_banco,
       round(sum(valor_sem_tiny)) AS sem_tiny,
       round(100 * sum(valor_sem_tiny) / nullif(sum(valor_total), 0)) AS pct_sem_tiny,
       round(sum(valor_lancado_depois)) AS lancado_depois,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY mediana_dias_ate_lancar)
         FILTER (WHERE mediana_dias_ate_lancar IS NOT NULL) AS mediana_dias_ate_lancar_aprox
  FROM gold.banco_sem_tiny_mensal
 GROUP BY mes, lado
 ORDER BY lado, mes;
```

A mediana agregada é a mediana das medianas por natureza (aproximação); para a
exata de um grupo, filtre `natureza` e leia a coluna direto. **Antes de
out/2026 ela é nula**: as cargas em lote de set/2026 apagaram a data real de
lançamento — a tendência começa em out/2026.

### 4. Frescor — a lista está atualizada?

```sql
SELECT to_char(max(conciliacao_rodada_em) AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI') AS conciliacao_de,
       (now() - max(conciliacao_rodada_em)) > interval '3 days' AS conciliacao_velha,
       count(*) FILTER (WHERE ainda_nao_conciliado) AS movimentos_ainda_nao_conferidos,
       round(sum(valor) FILTER (WHERE ainda_nao_conciliado)) AS valor_ainda_nao_conferido
  FROM gold.banco_sem_tiny;
```

Conciliação com mais de 3 dias: **avise que a lista está inflada** —
movimentos novos ainda não foram conferidos contra o Tiny.

## Como dizer

- **Onde lançar, com o peso**: "100% das 11 contas desse fornecedor estão em
  6.8 Serviços Aduaneiros". Sem histórico (`categoria_sugerida` nula): "não há
  sugestão".
- **Separe o que talvez nunca vá ao Tiny de propósito** (folha, imposto,
  tarifa, dívida, cartão) do que parece esquecimento (fornecedor, outros). Para
  o primeiro grupo a pergunta é "isso deveria estar no Tiny?" — o Nicholson e o
  Erick decidem uma vez.
- **Com conta provável**: peça confirmação, não lançamento ("a conta 8703
  parece ser este pagamento — confirmar").
- **Recorrente**: sugira lançar como conta recorrente no Tiny.
- **Lado receber**: `cobranca_boleto` é crédito de cobrança em lote (sem
  pagador identificado); o resto é dinheiro que entrou sem conta a receber —
  pergunte de quem é.
- A lista **esvazia sozinha** quando a conta entra no Tiny e a conciliação
  roda: você não marca nada (é tudo leitura).
- Desde 10/12/2026 débito "TARIFA …" é natureza `tarifa` e saiu da lista —
  tarifa não vira conta no Tiny.
