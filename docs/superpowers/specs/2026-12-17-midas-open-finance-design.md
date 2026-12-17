# Midas com o Open Finance do DataCore — desenho (17/12/2026)

Cartão TaskHS **#2963**. Fonte: os 13 recados da sessão do DataCore em
`~/github/DataCore/docs/para-o-hsos/` (08/12 a 16/12/2026). Só o de 08/12
"caixa com saldo real" foi aplicado (cartão #2879, skill `caixa-projetado`).

## Por quê

O DataCore passou a ler os bancos (Pluggy/Open Finance) e montou no `gold` o
caixa **pelo banco**: saldo real, semana e mês pelo dinheiro, o que passou pelo
banco sem estar no Tiny, saídas fora do padrão, custos bancários, cartões,
dívida e investimentos. O Midas é o CFO e não usa nada disso: hoje ele conta a
empresa só pelo papel do Tiny.

Pedido do Erick (17/12): "como CFO, ele tem que trazer o máximo de dados úteis
possíveis para sabermos diariamente — quanto mais dados e mais informação útil,
melhor". Vale para o resumo das 8h dele e do Nicholson.

## Objetivos

1. O Midas responde, com consulta pronta, as perguntas que os dados novos
   permitem: "como foi a semana/o mês pelo banco?", "caixa ou competência?",
   "tem saída estranha?", "o que falta lançar/baixar no Tiny?", "quanto devemos?",
   "como estão os cartões?", "quanto temos aplicado?", "quanto o banco nos custa?",
   "quem eu cobro hoje?".
2. O resumo das 8h (Erick e Nicholson) vira painel de CFO: além do que já tem,
   saldo real e veredito do caixa, ontem pelo banco, o que ficou para trás
   (lançar/baixar), saídas fora do padrão, posição (dívida, cartões,
   investimentos). Segunda: a semana pelo banco. Fechamento: mês pelo banco ×
   competência.
3. As Pendências do Financeiro (Leandro e Lidisay) ganham o operacional novo:
   lançar no Tiny, baixar no Tiny, fila de cobrança (pelas rotas da tela).
4. Os Guardis enxergam as rotas novas do DataCore conforme o papel do dono.
5. Corrigir o que a mudança de 16/12 (inadimplência por CNPJ) quebrou.

## Não-objetivos

- Nada no DataCore. O usuário `leitura` já lê as 13 tabelas (conferido em
  17/12) e as rotas já estão abertas ao token de agente lá.
- Escrita: o Midas não lança, não baixa, não registra contato (todas as rotas
  novas são leitura; `POST /inadimplencia/puxar-baixas` fica fora).
- Mudar quem recebe o quê do Midas (continua Nicholson e Erick, por id).

## Anti-objetivos (falhou mesmo funcionando, se…)

- **Número de conta de cabeça.** Toda soma, total, veredito e comparação sai
  de consulta pronta da skill (lição de 18/11: só regra no `SOUL.md` não basta).
- **Dado de gestão no Financeiro.** Saldo, dívida, investimentos, cartões,
  mês pelo banco, saídas fora do padrão e decisões "deveria estar no Tiny?"
  são só do Erick e do Nicholson. O texto do setor continua passando pela
  guarda `texto_proibido` (e ela não pode ser afrouxada para isso caber).
- **Palpite apresentado como fato.** `natureza`, `categoria_sugerida` e as
  linhas por `origem != 'tiny'` são palpite: dizer com o peso/confiança.
  Alerta de saída é "vale olhar", nunca "houve erro".
- **Lista chamada de completa com banco parado** (`bancos_parados`,
  `saldo_motivo`, conciliação com mais de 3 dias).
- **Arquivo dos sete truncado em silêncio.** Medir o teto vivo
  (`teto_do_agente`) antes de gravar; se não couber, enxugar ou ir para skill.
- **Valor absoluto da empresa no repositório** (é público): skills e spec levam
  régua e consulta, nunca números de hoje. Os "números de 08/12" dos recados
  NÃO entram nas skills.
- Resumo que vira despejo: "máximo de dado útil" ≠ toda tabela. Cada bloco do
  painel diz o que fazer ou o que mudou; bloco sem novidade sai em uma linha.

## Restrições

- Skills: `backend/skills/<slug>/SKILL.md`, publicadas por
  `bash scripts/publicar-skills.sh --enviar`. Skills não têm filtro por agente:
  as de gestão dizem no topo que são só do Midas/diretoria.
- Ponteiro curto no `AGENTS.md` do Midas para cada skill nova (skill sem
  ponteiro não é aberta — lição da `faturamento`, 14/08).
- Arquivos do Midas são gerados por `app/agentes/midas.py` com teste de teto
  (`test_midas_arquivos.py`); a edição em produção passa pelo script que já
  existe para isso (ou `PUT /agents/midas/arquivos/{nome}`).
- Conferência de skill/arquivo = perguntar ao Midas algo que só o texto novo
  responde, sem citar o texto.
- O gold é refeito 3×/dia (05:00, 17:45, 20:15 UTC). Às 8h BRT o dado é o
  build das 05:00 UTC; o saldo do dia só entra no build das 17:45 (a Pluggy lê
  às 12h30). Logo, às 8h o "saldo de hoje" é o de ontem — dizer `saldo_lido_em`.
- Mudança percebida no sistema → entrada no `changelog.ts`.

## Abordagens consideradas

**A — Uma skill por recado (≈10 skills).** Fiel aos recados, mas o Midas teria
de lembrar de 10 nomes novos e o `AGENTS.md` ganharia 10 ponteiros — ele está
perto do teto. Descartada.

**B — Tudo dentro das skills existentes** (`caixa-projetado`, `custos`,
`contas-receber`, `indicadores-financeiros`). Menos nomes, mas mistura régua de
papel com régua de banco nos mesmos arquivos (custos já tem 16 KB) e confunde
qual número é de qual régua. Descartada.

**C — Três skills novas por assunto + ajustes nas existentes + uma consulta de
painel.** ← **escolhida** (recomendação; o Erick deixou o "como" comigo).
- `caixa-pelo-banco`: semana e mês pelo banco, caixa × competência, saídas
  fora do padrão, e a **consulta "Painel do dia"** que o resumo das 8h usa —
  uma consulta só, uma linha, com os números do bloco "pelo banco".
- `banco-sem-tiny`: o que lançar, o que talvez já está lançado, o que falta
  baixar, tendência do atraso, frescor da conciliação.
- `posicao-financeira`: custos bancários, cartões, dívida (por origem, sem
  somar), investimentos.

## O desenho

### Pacote 1 — Skills do Midas

**`caixa-pelo-banco`** (nova, gestão). Fontes: `gold.semana_pelo_banco`,
`gold.caixa_mensal_realizado`, `gold.caixa_x_competencia_mensal`,
`gold.saidas_fora_do_padrao`, `gold.caixa_semanal` (saldo/piso).
Consultas prontas (as dos recados, conferidas contra o banco em produção):
1. Semana pelo banco: a última `semana_completa` × média das 4 anteriores.
2. 13 semanas (tendência).
3. Mês pelo banco × papel (só `mes_completo`; avisa `papel_provisorio`).
4. De onde veio o dinheiro de um mês (`caixa_mensal_realizado`).
5. Confiança da classificação por mês.
6. Saídas fora do padrão (alta primeiro) + resumo por tipo + duplicidades.
7. **Painel do dia** (uma linha): `saldo_inicial`, `saldo_lido_em`,
   `saldo_motivo`, `piso_sugerido`, `semana_abaixo_do_piso`, veredito do caixa
   (o mesmo da consulta 2 da `caixa-projetado`); ontem pelo banco (entradas,
   saídas, a partir de `caixa_mensal_realizado`/`semana_pelo_banco` da semana
   corrente — o construtor escolhe a fonte que dá o dia, conferindo que fecha);
   saídas fora do padrão novas desde o último dia útil (contagem e valor, alta
   à parte); a lançar no Tiny (`banco_sem_tiny`, lado pagar, alta+média:
   quantidade e valor) e recebido sem baixa (`semana_pelo_banco` corrente);
   cartões (soma `usado`, maior `pct_usado`, próximo `vencimento_fatura`);
   dívida (próximo vencimento e valor por origem, sem somar origens);
   investimentos (soma `saldo`, `data_posicao`); hora do último build do dbt
   se houver tabela/coluna que a dê (`dbt_em` vem só pela API; senão citar
   `conciliacao_rodada_em`/`saldo_lido_em`).
Regras de fala: as do recado (confiança junto do número; alerta não é
acusação; `variacao_saldo` lida com `aplicacao_financeira_liquida`; sem saldo
antes de 07/12 = "sem saldo registrado").

**`banco-sem-tiny`** (nova; a parte operacional pode ir ao Financeiro).
Fontes: `gold.banco_sem_tiny`, `gold.banco_sem_tiny_mensal`. Consultas 1–3 do
recado de 08/12 (pendências, resumo por natureza, tendência) + uma de
frescor. Separa "talvez nunca vá ao Tiny de propósito" (folha, imposto,
tarifa, dívida, cartão) de "parece esquecimento"; casamento provável =
"conferir a conta X", não "lançar". Diz quem vê o quê (operacional ×
totais/tendência/decisão). Aponta as rotas equivalentes
(`/contas_pagar/lancar-no-tiny`, `/inadimplencia/pagos-no-banco`) e a
diferença título × movimento do recado de 09/12.

**`posicao-financeira`** (nova, gestão). Fontes: `gold.custo_bancario_mensal`,
`gold.cartao_posicao`, `gold.cartao_gastos_mensal`, `gold.divida_posicao`,
`gold.investimentos_posicao`, `gold.investimentos_diario`. Regras que custam
número errado: não somar `custo_bancario` com `cartao_gastos` (IOF/tarifa do
cartão aparecem nos dois); **não somar origens da dívida** (o giro do extrato
`sobrepoe_tiny`); `proximo_vencimento` do Tiny no passado não é atraso;
`estimado = true` é sem juros; histórico de investimento começa em 10/12/2026 e
tem buracos.

**Ajustes nas existentes:**
- `alertas-financeiros`: novas linhas de alerta na consulta — saída fora do
  padrão de gravidade alta nos últimos 2 dias úteis; caixa pessimista abaixo
  do piso (`semana_abaixo_do_piso` não nula); banco sem leitura há mais de 3
  dias (`saldo_motivo` não nulo); cartão com `pct_usado` ≥ 80%. Cada uma com o
  próximo passo. As linhas de setor (`pagar_vencido_sem_baixa`,
  `cliente_virou_inadimplente`, `faturamento_recorrente_nao_emitido`) não mudam
  de nome — o `financeiro_setor` depende delas.
- `indicadores-financeiros` e `custos`: onde falam de dívida/tarifa, apontar
  para `posicao-financeira` como fonte da posição (sem duplicar consulta).
- `resultado-mensal`: ponteiro para "caixa × competência" (`caixa-pelo-banco`)
  na consulta de fechamento.
- `contas-receber`: inadimplência agora é por CNPJ (14 dígitos), `grupo` e
  `cnpjs_no_grupo`; `migrado` = "migrado para CNPJ".

**Ferramenta `inadimplencia`** (`routers/relatorios.py`,
`relatorios/inadimplencia.py`):
- Defeito vivo: a planilha tem a coluna "Filiais" do campo `filiais`, que o
  DataCore deixou de mandar em 16/12. Trocar por "Grupo" (`grupo`) e "CNPJs no
  grupo" (`cnpjs_no_grupo`).
- Novo `modo: fila` → `GET /inadimplencia/fila-do-dia`; devolve texto com
  `total_candidatos` e cada item (`explicacao`, valor, contato). Se só houver
  `sem_contato`, dizer que ninguém registra contato.

### Pacote 2 — Os sete do Midas e o resumo das 8h

- `TOOLS.md` (em `midas.py`): lista do `gold` e a tabela "Pergunta → Onde →
  Skill" com as tabelas e skills novas; a nota "refeita toda madrugada às
  05:00" vira "3× ao dia".
- `AGENTS.md`: um ponteiro de uma linha por skill nova ("pergunta sobre X
  começa abrindo a skill Y"). Medir o teto antes.
- `_FINANCEIRO` (`varredura/disparo.py`), a instrução do resumo das 8h. Ordem:
  1. "⚠️ Pede atenção" (alertas-financeiros, já ampliada) — como hoje;
  2. **Caixa** — saldo real (com `saldo_lido_em`), veredito pelo piso, semana
     mais apertada (Painel do dia + `caixa-projetado`);
  3. Hoje e próximos 7 dias, vencidos novos (contas-receber) — como hoje;
  4. **Pelo banco** — ontem (entradas/saídas), saídas fora do padrão novas,
     a lançar no Tiny, recebido sem baixa (Painel do dia), e a fila de
     cobrança do dia (ferramenta `inadimplencia`, `modo: fila`);
  5. **Posição** — dívida (próximo vencimento por origem), cartões (uso e
     fatura), investimentos (saldo) — uma linha cada (Painel do dia);
  6. Faturamento do trimestre × meta (faturamento) — como hoje.
  Segunda (`_FINANCEIRO_SEGUNDA`): + a semana pelo banco (consulta 1 da
  `caixa-pelo-banco`) + calendário, como hoje. Fechamento (`_FECHAMENTO`): + o
  mês anterior pelo banco × competência (consulta 3).
  Continua "nenhum número fora das consultas", com o tipo de cada número.
  "Curto" vira "denso": painel, sem prosa; bloco sem novidade em uma linha.

### Pacote 3 — Pendências do Financeiro

**Fonte: as rotas que a tela do setor usa, não o `gold`** (revisão, 17/12): o
número tem de bater com o que o Leandro e a Lidisay veem no DataCore. A
`/contas_pagar/lancar-no-tiny` tem régua própria (desde 01/10, sem dívida,
tarifa nem IOF) e a `/inadimplencia/pagos-no-banco` é por título e sempre
atual, enquanto o `recebido_ainda_sem_baixa` do gold é por movimento e só muda
com o dbt. Por isso a ferramenta `inadimplencia` do Midas (ou uma irmã em
`routers/relatorios.py`, via `chamar_como_financeiro`) ganha os modos
`lancar_no_tiny` e `pagos_no_banco`, além do `fila` (Pacote 1). Saem como
texto pronto, montado pelo servidor — o Midas não reescreve número.

`_SETOR` (`varredura/financeiro_setor.py`) ganha, depois dos itens atuais:
(3) o que lançar no Tiny — `lancar[]` com contraparte, valor, dias parado e
categoria sugerida com o peso; `talvez_lancadas[]` como "conferir a conta X";
`totais` por prioridade; (4) o que baixar no Tiny — `pagos-no-banco`, com
"a lista reflete o Tiny de dd/mm hh:mm" (`tiny_lido_em`); (5) a fila de
cobrança do dia. `bancos_parados` não vazio = aviso ANTES das listas.
**Sem a coluna de descrição do banco** (texto livre do extrato, fora do nosso
controle) — contraparte, valor, dias e categoria bastam para lançar.

**Folha entra nominal** (decisão do Erick, 17/12): o setor já vê a folha na
tela do DataCore, e o Financeiro só recebe do Midas, não conversa com ele.
Consequência: `sal[áa]rios?` e `remunera[çc][ãa]o` **saem** de `_PROIBIDOS`
(entraram na revisão de segurança de 30/11, que esta decisão revoga só para
esses dois termos). Saldo, dívida, empréstimo e os termos de CEO continuam
barrados; teste novo tranca isso. `_SETOR_SEGUNDA` sem mudança.

### Pacote 4 — Guardis (`app/datacore_consultas.py`)

Catálogo ganha, para quem o DataCore deixar (a permissão é de lá):
`lancar_no_tiny` (`/contas_pagar/lancar-no-tiny`), `pagos_no_banco`
(`/inadimplencia/pagos-no-banco`), `fila_de_cobranca`
(`/inadimplencia/fila-do-dia`), e as da diretoria: `caixa_projecao`,
`caixa_alertas`, `caixa_semana`, `caixa_mes`, `caixa_realizado` (pede `ano`),
`conciliacao_pendencias`, `conciliacao_resumo` — conferindo antes, no código
do DataCore, o caminho exato e o allowlist de agente de cada uma.
**As de diretoria têm filtro próprio no HS.OS:** só o Guardi cujo dono é o
Erick ou o Nicholson (`pessoas_chave`, por id) as recebe. Hoje a diretoria do
DataCore é só os dois (o id 4 não existe), mas quem entrar lá depois não
ganha saldo e dívida no Guardi sem uma decisão aqui (revisão, 17/12). Frases da
tela Capacidade para cada uma. Ponteiro no `AGENTS.md`/skill dos Guardis só se
a descrição da consulta não bastar (o construtor decide medindo uma pergunta).

## Ordem e entrega

Um pacote por vez, cada um em branch própria, merge na `main` e push no fim
de cada (deploy no fim do dia, ou junto se o Erick pedir):
1 (skills + ferramenta) → 2 (sete + resumo) → 3 (setor) → 4 (Guardis).
Publicar skills e gravar arquivos do Midas no gateway faz parte do pacote.
Conferência real: amanhã 08:00 (resumo) e 08:10 (setor), uma consulta só.

## Deixado ao construtor

- SQL final de cada consulta, conferido contra o `datacore` em produção (via
  `bancos.consultar`), incluindo que o Painel do dia devolve uma linha só.
- Nomes das consultas dentro das skills e o texto das regras de fala.
- Limiar exato de "nova" para saídas fora do padrão (proposto: desde o último
  dia útil, pela `data`).
- Se o "ontem pelo banco" sai de tabela diária disponível ou só da semana
  corrente parcial — dizer qual no texto.
