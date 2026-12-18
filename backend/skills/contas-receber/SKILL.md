---
name: contas-receber
description: >-
  A régua de contas a receber e a pagar da Health & Safety no DataCoreHS. Use
  SEMPRE que perguntarem o que está em aberto, vencido, atrasado, inadimplência,
  quanto a empresa tem a receber ou a pagar, saldo de títulos ou fluxo de caixa.
  Contar título sem estas regras infla o vencido em ~16%.
emoji: 📉
always: false
---

# Contas a receber e a pagar — a régua da casa

⚠️ **Em 08/09/2026 o CEO recebeu "vencido em aberto: R$ 1.101.692,67 em 414
títulos", duas vezes no mesmo dia.** O número certo era **R$ 952.786,57 em 373
títulos** — 15,6% inflado. Faltavam dois filtros, e os dois estão abaixo.

## A armadilha maior, e ela não é deste assunto só

⚠️ **A API do DataCoreHS aplica defaults de régua que o banco não aplica.**
O painel lê por `https://tinyapi.healthsafetytech.com`, e o
`GET /contas_receber/` tem o parâmetro **`incluir_excluidas`, cujo default é
`false`**. Quem lê pela API é protegido de graça. **Você lê o Postgres cru pelo
`banco-datacorehs` e não recebe default nenhum** — todo filtro que a API faria
por você, você tem que fazer à mão.

Foi exatamente isso que produziu o erro de 08/09. Medido hoje, nos dois lados:

| | títulos | valor |
|---|---|---|
| API com o default da casa (o que o painel mostra) | **373** | **R$ 952.786,57** |
| API com `incluir_excluidas=true` | 410 | R$ 1.112.811,77 |

Vale para além destas tabelas: **quando o seu número divergir do painel, a
primeira suspeita é um default da API que você não reproduziu**, não a régua de
negócio.

## As três condições, todas obrigatórias

### 1. `excluida_na_origem_em IS NULL`

Conta apagada no Tiny continua na nossa tabela, com a data da exclusão nesta
coluna. **Ela não existe mais na origem e não pode ser cobrada de ninguém.**

Em **05/09/2026** um único evento de sincronização marcou **41 contas a receber**
(R$ 173.480,80, todas em aberto) e **226 a pagar**. Três dias depois elas
entraram num número entregue à diretoria como dinheiro a receber.

⚠️ **É um lote só, num dia só — então o erro não é gradual: ele aparece inteiro
de uma vez.** Um número que estava certo na semana passada pode estar errado hoje
sem que nada na sua consulta tenha mudado.

### 2. A situação, e ela tem dialeto diferente nas duas tabelas

| | em aberto | quitada |
|---|---|---|
| `contas_receber` | `aberto`, `pendente` | `recebido`, `pago` |
| `contas_pagar` | `aberto`, `pendente` | `pago` |

⚠️ **`cancelada` não é nenhuma das duas** — não entra em aberto nem em quitado.
E ⚠️ **`parcial` também não conta como em aberto**: a régua do painel é
`estaEmAberto = pendente || aberto`, e só. Hoje há 3 contas `parcial` a receber;
somá-las é o erro que eu mesmo cometi ao levantar esta skill, antes de ler o
sistema de origem.

### 3. O valor em aberto é o **`saldo`**, não o `valor`

`valor` é o título cheio; `saldo` é o que ainda falta entrar. As duas grandezas
são diferentes e **não podem ser somadas no mesmo lugar** — foi o defeito 1.1 do
painel, corrigido em 31/08/2026:

```
quitado de uma conta  =  valor − saldo     (de TODAS, quitadas ou não —
                                            recebimento parcial é dinheiro que entrou)
aberto de uma conta   =  0 se quitada, senão saldo
faturado              =  quitado + aberto
```

Numa conta de R$ 1.000 com R$ 900 já recebidos, o aberto é R$ 100 **e** o quitado
é R$ 900. Contar o valor cheio como aberto cobra de novo o que já entrou.

## As consultas

### Vencido em aberto — a pergunta que mais aparece

```sql
SELECT count(*) AS titulos,
       sum(saldo)::numeric(14,2) AS em_aberto
  FROM tiny.contas_receber
 WHERE lower(situacao) IN ('aberto', 'pendente')
   AND excluida_na_origem_em IS NULL
   AND vencimento < current_date;
```

⚠️ **`vencimento < current_date`, nunca `<=`.** Título que vence hoje não está
vencido, e o corte errado muda o número todo dia de manhã.

### Total em aberto (vencido ou não) e total já recebido

```sql
SELECT sum(CASE WHEN lower(situacao) IN ('recebido','pago') THEN 0 ELSE saldo END)
         ::numeric(14,2) AS em_aberto,
       sum(valor - saldo)::numeric(14,2) AS ja_recebido
  FROM tiny.contas_receber
 WHERE excluida_na_origem_em IS NULL;
```

Para **contas a pagar**, a mesma consulta trocando a tabela e a lista de
quitadas para `('pago')` apenas.

### Situação do dia — a consulta do resumo diário

⚠️ **No primeiro resumo diário (19/11/2026) o que veio desta régua aplicada à mão
saiu errado nas duas cópias:** "vencidos novos desde o último dia útil" virou a
semana inteira numa e "nenhum" na outra (eram poucos, do último dia útil);
contas "fora do Itaú" incluíam parcelas do Itaú; o total do Itaú saiu errado na
soma de cabeça. A agenda e os vencidos novos saem DESTA consulta, prontos —
o resumo copia as linhas e não acrescenta número que não esteja nela.

```sql
WITH hoje AS (SELECT current_date AS d),
     -- último dia útil antes de hoje: segunda pega sexta (e o fim de semana)
     ant AS (SELECT max(t.data) AS d FROM gold.dim_tempo t, hoje
              WHERE t.dia_util AND t.data < hoje.d),
     rec AS (SELECT vencimento, saldo FROM tiny.contas_receber
              WHERE excluida_na_origem_em IS NULL AND lower(situacao) IN ('aberto','pendente')),
     pag AS (SELECT vencimento, saldo,
                    (cliente_nome = 'Itaú' AND categoria = '9.3 - Tarifas Bancárias'
                     AND historico ILIKE '%parcela%') AS itau
               FROM tiny.contas_pagar
              WHERE excluida_na_origem_em IS NULL AND lower(situacao) IN ('aberto','pendente'))
SELECT 'receber_7_dias' AS linha, count(*) AS titulos, sum(saldo)::numeric(14,2) AS valor
  FROM rec, hoje WHERE vencimento BETWEEN hoje.d AND hoje.d + 7
UNION ALL
SELECT 'pagar_7_dias_sem_itau', count(*), coalesce(sum(saldo),0)::numeric(14,2)
  FROM pag, hoje WHERE NOT itau AND vencimento BETWEEN hoje.d AND hoje.d + 7
UNION ALL
SELECT 'pagar_7_dias_parcelas_itau', count(*), coalesce(sum(saldo),0)::numeric(14,2)
  FROM pag, hoje WHERE itau AND vencimento BETWEEN hoje.d AND hoje.d + 7
UNION ALL
SELECT 'vencidos_novos_desde_ultimo_dia_util', count(*), coalesce(sum(saldo),0)::numeric(14,2)
  FROM rec, hoje, ant WHERE vencimento >= ant.d AND vencimento < hoje.d
UNION ALL
SELECT 'vencido_total', count(*), sum(saldo)::numeric(14,2)
  FROM rec, hoje WHERE vencimento < hoje.d
UNION ALL
SELECT 'itau_em_aberto_total', count(*), coalesce(sum(saldo),0)::numeric(14,2)
  FROM pag WHERE itau;
```

⚠️ **"A pagar 7 dias" é só o que já está LANÇADO no Tiny — zero não é "nada a
pagar".** O Financeiro lança a maior parte das contas a pagar **depois de pagas**,
com a emissão original, 30 a 60 dias depois (está no extrator do DataCore). Em
18/12/2026 o painel disse "a pagar nos próximos 7 dias, fora Itaú: R$ 0,00" com
a projeção esperando R$ 75 mil de saída na semana. Diga sempre "lançado no Tiny"
e, se o valor for baixo ou zero, que a saída esperada é a do caixa projetado
(skill `caixa-projetado`), não esta linha.

"Vencidos novos" = títulos ainda em aberto cujo vencimento caiu **desde o último
dia útil até ontem** — é o que mudou desde o resumo anterior, não a semana.
Para o detalhe por dia, troque o `SELECT` final por `GROUP BY vencimento` com o
mesmo filtro; o total do detalhe tem que bater com a linha daqui.

## Confira antes de responder

Rode a primeira consulta com `vencimento < DATE '2026-09-08'` e compare:

| resultado | leitura |
|---|---|
| **373 títulos · R$ 952.786,57** | ✅ certo — siga |
| 410 · R$ 1.112.811,77 | esqueceu `excluida_na_origem_em IS NULL` |
| 376 · R$ 957.264,07 | incluiu as `parcial` |
| 376 · R$ 968.466,57 | incluiu as `parcial` **e** somou `valor` em vez de `saldo` |
| ~414 · ~R$ 1,10 mi | é o número errado de 08/09/2026 — os enganos juntos |

**Bateu, siga. Não bateu, PARE** — não entregue o número, diga o que divergiu.

⚠️ **Esta âncora foi escolhida para exercitar exatamente o que erra.** Uma âncora
de "total geral" passaria com os dois filtros errados, porque a diferença some
dentro de R$ 50 milhões — e foi assim que o erro do `MESES_ANALISE` sobreviveu a
três conferências em agosto. Conferir outra coisa e dar certo é pior que não
conferir.

Não há número de referência fixo neste arquivo: **meça na hora** com a consulta
do passo anterior (títulos e saldo em aberto, a receber e a pagar, pela régua
desta skill) e compare com as âncoras qualitativas abaixo.

⚠️ **A âncora antiga de "a pagar" ("é poucos títulos, a empresa paga em dia") não
vale mais, e não por erro de régua.** O financeiro lançou, em bloco, as parcelas
de um empréstimo no Itaú (ver a seção abaixo), com vencimento até 2030. Hoje
**a maior parte do a pagar em aberto são essas parcelas futuras**, não conta do
mês. Quem mostrar o total sem a ressalva faz a empresa parecer ter tudo isso
vencendo. Sem as parcelas, o a pagar em aberto soma vencimentos de vários meses
(até 2031) — **não é o que vence este mês**; para o mês, filtre por `vencimento`.
Teste de sanidade: tirando as parcelas do Itaú, o a pagar em aberto deve ser
uma fração pequena do total com elas; se não for (ou se passar de poucas vezes o
que a empresa paga num mês típico, medido por `tiny.contas_pagar` quitadas),
suspeite de `cancelada` ou excluída contada.

## Parcelas do Itaú — linha própria na agenda de caixa

Em aberto e não excluídas (`cliente_nome = 'Itaú'`,
`categoria = '9.3 - Tarifas Bancárias'`, `historico ILIKE '%Parcela%'`). O saldo
por ano de vencimento **se mede com a consulta abaixo** — não decore valor:
as parcelas são regulares, e o ano corrente tem menos meses restantes.

```sql
SELECT extract(year FROM vencimento) AS ano, count(*) AS parcelas,
       sum(saldo)::numeric(14,2) AS saldo
  FROM tiny.contas_pagar
 WHERE lower(situacao) IN ('aberto','pendente')
   AND excluida_na_origem_em IS NULL
   AND cliente_nome = 'Itaú'
   AND categoria = '9.3 - Tarifas Bancárias'
   AND historico ILIKE '%Parcela%'
 GROUP BY 1 ORDER BY 1;
```

⚠️ **O Tiny as classifica como tarifa bancária, mas são empréstimo de capital
de giro** — confirmado pelo Djalma (Financeiro) em 19/11/2026. Regra para agenda de caixa e "quanto vence nos próximos N
dias": as parcelas entram **numa linha própria**, rotulada **"parcelas do
empréstimo do Itaú"**, separada do resto; o total do período sai com e sem essa
linha. O contrato (com a parte de juros) não está com o Financeiro.

## O dado recente é provisório

⚠️ **A baixa do a receber é manual** (Djalma, 19/11/2026): o boleto pago no
Santander só sai de "aberto" no Tiny quando alguém do Financeiro confirma o
recebimento e dá a baixa. Vencido recente pode já ter sido pago — diga "em
aberto no Tiny", nunca "o cliente não pagou". Quem lança e baixa desde a saída
do Djalma: Lidisay e Leandro.

⚠️ **O financeiro lança a conta a pagar já paga e com a data de emissão
original, em lote, 30 a 60 dias depois** (nota do vault *Contas a pagar
lançadas com emissão retroativa*, apurada em 29/09/2026). Consequência para
quem olha pagamentos e a pagar: os **dois últimos meses estão sempre
provisórios** — o que foi pago em outubro pode só aparecer em novembro ou
dezembro, com emissão de outubro. Quando a pergunta tocar o mês corrente ou o
anterior, diga "provisório, ainda pode crescer". Conta vencida em aberto também
é excluída e reemitida com id novo (por isso o filtro 1).

## Ao responder

- **Diga a data de corte.** "Vencido" muda todo dia; sem a data o número não é
  reconferível amanhã.
- **Separe vencido de em aberto total.** São perguntas diferentes: quem pergunta
  "quanto temos a receber" quase nunca quer só o atrasado.
- **Diga quantos títulos**, não só o valor — R$ 1 milhão em 5 títulos e em 400 são
  problemas diferentes, e a ação é outra.
- Se o número divergir muito de uma resposta sua anterior, ⚠️ **verifique se não
  houve um lote de exclusão** (`select excluida_na_origem_em::date, count(*) …
  group by 1`) antes de atribuir a movimento real.
- **Não chame de inadimplência.** Vencido em aberto inclui título em negociação,
  boleto reemitido e erro de cadastro. Diga "vencido em aberto", que é o que o
  dado sustenta.

## Notas relacionadas

- **Inadimplência é a ferramenta `inadimplencia`, e desde 16/12/2026 é por CNPJ
  inteiro**: cada filial é uma empresa, com a sua cobrança. Fale "Alfa —
  11.222.333/0001-81"; quando `cnpjs_no_grupo` > 1, "o grupo tem N CNPJs
  devendo". Pergunta pelo grupo inteiro ("quanto a Alfa deve?"): `modo: lista`
  com `busca` = a raiz de 8 dígitos. Status `migrado` = "migrado para CNPJ"
  (nem pago, nem perda). **"Quem eu cobro hoje?"** = `modo: fila`.
- **O que entrou no banco e falta baixar no Tiny**: ferramenta `inadimplencia`,
  `modo: pagos_no_banco` (skill `banco-sem-tiny`).

- A régua de **faturamento** (nota fiscal) é a skill `faturamento` e é outra
  coisa: nota emitida não é dinheiro recebido, e as duas nunca fecham entre si.
- O dialeto das duas telas está em `src/pages/ContasReceber.tsx` e
  `src/pages/ContasPagar.tsx` do DataCoreHS; as funções, em
  `src/pages/contas/contas.ts`. ⚠️ **Régua muda lá primeiro** — o sistema de
  origem é a autoridade, e ao divergir o número do painel manda.
