# Midas (CFO) e relatórios gerados por agente

> Saiu do `CLAUDE.md` em 23/11/2026 (o arquivo passou do teto de 150 mil caracteres
> de instruções do Claude Code). Texto movido sem edição. Leia antes de mexer na área.

### Midas — o CFO (18/11/2026)

Especialista financeiro do Nicholson, que **substitui a `iris`**. Spec
`docs/superpowers/specs/2026-11-18-cfo-midas-design.md`; plano ao lado, em `plans/`.
Herda da Iris faturamento, contas a receber, `compradores_produto` e `inadimplencia`;
ganha a pagar, custos (régua do Balancete), `calendario-financeiro` e GestorHS/HSGrowth
**como dado financeiro** (flow e atlas seguem donos de operação e vendas).

- ⚠️ **Quem recebe dado financeiro:** o Nicholson **e, nominalmente, o Erick Santos**
  (quem configura e confere o Midas) — conferido pelo **`id` da chave de sessão**
  (`app/pessoas_chave.py`), **não** por e-mail nem "qualquer administrador". Qualquer outra
  pessoa: recusa + `avisar_administrador`. Trava em `test_midas_arquivos.py`.
- ⚠️ **E-mail muda, id não (27/11/2026).** A conta do Erick virou `erick.santos@` e o Midas,
  que liberava "por nome e e-mail", passou a recusá-lo. `np@` e os e-mails de setor vão virar
  `nome.sobrenome@`. Pessoa que o código conhece vive em `pessoas_chave.py` pelo id; o
  DataCore (que autentica pelo e-mail) recebe o de HOJE via `email_atual`. O bloco
  `hsos:time` dos `USER.md` lista e-mails de `profiles` e **só se atualiza quando é
  regerado** (`time_da_empresa.atualizar`) — depois de cada troca de e-mail, regerar.
- ⚠️ **Repositório público: sem valor absoluto da empresa** nas skills e docs (dívida, a
  pagar, parcelas). O arquivo traz a régua e a consulta; o agente mede na hora.
- **Código:** `app/agentes/midas.py` (os sete arquivos, com `TOOLS.md`),
  `app/agentes/midas_escopo.py` (`tools_do_midas`, `escopo_final`, `midas_esta_fechado`,
  `decidir_criacao`), `backend/scripts/criar-midas.py` (**ensaio por padrão**; ordem:
  criar → arquivos → patch conferido → `agentToAgent` → INSERT em `agent_profiles` →
  roster) e `PROPRIO["midas"]` no `escopo-mcp.py`.
- **DataCore:** `datacore.chamar_como_financeiro` (`AGENTE_FINANCEIRO="midas"`,
  `EMAIL_DO_FINANCEIRO_NO_DATACORE`) — o Midas lê como o Nicholson, igual a Iris.
- **Resultado mensal ainda não existe:** `gold.dre_mensal` não foi construído; o Midas diz
  que não tem resultado do mês. Prompt para a sessão do DataCore em
  `docs/superpowers/specs/2026-11-18-cfo-midas-datacore-prompt.md`.
- **Varredura tipo `financeiro`** (migração `040`): **todo dia útil** às 08:00 (era
  semanal até 19/11/2026 — o Nicholson pediu diário, na conversa, sem documento),
  limite 11:00, uma por pessoa em `allowed_user_ids` do `midas` (o Nicholson e o Erick,
  que recebe a própria cópia para conferir). No 1º dia útil da semana a mensagem
  acrescenta o `calendario-financeiro`. Cabeçalho `[Situação financeira — <nome>]`.
  ⚠️ **A `040` precisa estar aplicada ANTES do deploy**; a semeadura roda em savepoint,
  então código antes da migração não derruba a varredura dos Guardis.
- ⚠️ **`publicar_link` saiu de `compradores_produto` e `inadimplencia` para TODOS** (não só
  o Midas): a lista nominal de devedores e a folha não vão para página pública. O Midas não
  tem `publicar_pagina`; planilha vai para Documentos.
- ⚠️ **`escopo-mcp.py` não descreve o escopo real da Iris** (`PROPRIO["iris"]` só tem o banco;
  as duas ferramentas de relatório foram dadas à mão). Herdar a Iris é ler o `config.get`.
- ⚠️ **Skills não têm filtro por agente:** o Midas enxerga todas; o que o contém são os
  ponteiros do `AGENTS.md` e o escopo de dados.
- ⚠️ **O bloco `hsos:empresa` da Iris está vazio**, então o Midas nasce sem perfil da empresa:
  rodar `POST /onboarding-empresa` depois de criá-lo.
- **Skills:** `contas-receber` (âncora nova de 18/11; parcelas do Itaú em linha própria),
  `custos` (R1, R3, R4, tipo do número), `calendario-financeiro` (nova). Toda resposta
  com número diz se é *medido*, *provisório* ou *incompleto*.
- **No ar desde 19/11/2026; a Iris DORME.** Conferido perguntando ao Midas (pela conta
  do Erick, liberado nominalmente). As tabelas "quem é quem" de Nina, Flow, Atlas e
  Bruce apontam para o Midas. O cron `hsos-briefing-faturamento` passou para o
  `midas` **desligado, como já estava** — religar é decisão do Erick. A Iris saiu do
  `agents.list` e do `agentToAgent.allow`, sessões arquivadas, `status='inactive'`;
  workspace e linha no banco ficam. **Backup da entrada dela fora do repo** (traz os
  ids dos Guardis): `~/projetos/backups-hs/gateway/iris-agents-list-2026-11-19.json`.
  Religar: devolver o JSON ao `agents.list` (lista inteira), `iris` no `allow`,
  `status='active'`. Script: `backend/scripts/dormir-iris.py`.
- ⚠️ **O gateway mescla o `agents.list` POR ID: mandar a lista sem um agente NÃO o
  remove**, e como não há recusa o `aplicar_patch` não repete com `replacePaths`. Para
  tirar agente, mande `replacePaths: ["agents.list"]` explícito e confira relendo.
  Em 19/11/2026 o `allow` mudou e a Iris ficou na config até o segundo patch.
- ⚠️ **Conta de cabeça é o defeito do Midas.** Na conferência ele somou grupos de
  custo à mão e inverteu a projeção do trimestre. Correção que funcionou: **consulta
  pronta na skill** que devolve o total/veredito (`custos`: totais do mês;
  `faturamento`: "Ritmo e projeção" com `veredito`). Só a regra no `SOUL.md` não
  bastou. Pergunta nova com conta: dê a ele a consulta, não a instrução.

### Relatório gerado por agente

`hsos-relatorios` é o terceiro servidor MCP nosso, ao lado do `hsos-alerta` e do
`hsos-documentos`, e serve **só ao `atlas`**: `relatorio_vendedores` monta a
planilha de vendedores do HSGrowth e a guarda em Documentos, no nome de quem
pediu.

⚠️ **A régua é cópia fiel de `~/projetos/relatorios-hsgrowth/vendedores.py`.**
`backend/app/relatorios/vendedores.py` mudou duas coisas e só: a conexão sai do
conector cadastrado em `integrations` (o módulo `bancos` só existe na máquina do
Erick) e `gerar()` devolve bytes. **Régua muda lá primeiro** — senão o número do
agente e o do Erick divergem em silêncio.

⚠️ **O arquivo vai para bucket PRIVADO** (`generated-documents/<usuário>/`), com
registro em `generated_documents` — o mesmo caminho de PDF e DOCX. Não há link
público de propósito: a planilha traz card a card com nome de cliente, valor e
link do CRM.

⚠️ **O período era `sys.argv`.** Virou parâmetro, e os SQL de módulo carregam um
marcador `__DIAS__` trocado em tempo de execução — as f-strings deles já foram
avaliadas com as outras constantes, e trocar por `%s` exigiria mexer na régua.

⚠️ **A `publicar_pagina` do mesmo router é o caminho OPOSTO, e isso é fácil de
esquecer.** Ela grava `is_public = true` em `artifacts_published`, e
`GET /artefatos/publicados/{id}` **não exige autenticação** — o que protege é o
UUID não ser adivinhável. É deliberado: os vendedores não têm login no HS.OS
(só três pessoas têm), então Documentos não os alcançaria.

O que existe contra o vazamento é o `dias_de_validade`, **opcional**. Em
08/09/2026 a `nina` publicou **sete** páginas num dia — entre elas a lista
nominal dos 35 clientes que uma vendedora perdeu, com nome de contato e valor —
e **nenhuma** com validade. A regra estava escrita no docstring de
`_publicar_pagina`, que o agente não lê; foi movida para a `description` do
parâmetro, que ele lê. ⚠️ **Regra que o agente precisa seguir mora na
`description` da ferramenta, não no comentário do código.**

⚠️ **Lista longa não se escreve com o modelo: `compradores_produto`.** Em
30/09/2026 a lista de 137 compradores de Phoebus que o CEO pediu fez a `iris`
bater no teto de saída (8.192 tokens) e o turno inteiro ser descartado, três
vezes — e a `nina` diagnosticou "contexto estourado" e pediu reset, que não
resolveria. Quando a `iris` conseguiu, publicou a página escrevendo o HTML ela
mesma: somava o bruto (768) sob o título "757 líquidas". A ferramenta
(`app/relatorios/compradores.py`, só na `iris`) aplica a régua da skill
`faturamento`, guarda a planilha em Documentos e, com `publicar_link`, monta a
página **no servidor**, dos mesmos números. O modelo só recebe totais e top 10.

⚠️ **O teto de 8.192 tokens de saída vem de dentro do OpenClaw, e a causa não foi
achada.** A API da DeepSeek entrega mais (testado: 16.000 com `deepseek-chat`);
config e `models.json` dos cinco agentes dizem 32.768; o log continua mostrando
`output: 8192`. Qualquer resposta muito longa ainda corta — lista, sai por
ferramenta.

⚠️ **"Bruto cheio − devoluções" é o método errado, e a âncora de um ano só o
aprovou.** A `iris` reincluiu as vendas que a régua tirou por recusa e subtraiu
as devoluções delas: 230 Phoebus em 2025 (certo: 217) e "faltam 95" (certo: 83).
2024 bateu por coincidência em 194 e ela usou isso como prova. A skill hoje traz
âncora líquida nos três anos (194 · 217 · 134) e a regra: devolução só abate
quando a nota de origem, citada nas `observacoes`, ainda conta na régua.

✅ **Desde 01/10/2026 a régua de venda é a do DataCoreHS: `gold.fato_vendas`**
(o dbt de `~/github/DataCore/analytics`), na ferramenta e na skill. Antes, as
duas remontavam a régua lendo `CFOP_VALIDOS` e `MARCADORES_INVALIDOS` de
`tiny.configuracoes` — chaves que o DataCore aposentou. Rodadas lado a lado, as
três âncoras de Phoebus bateram **por outro caminho** (as vendas 005725 e 004743
saem pelo marcador de rejeição em vez de serem abatidas), e na base inteira a
régua antiga contava 27 notas que não são venda e perdia 13 que são. O
cabeçalho de `compradores.py` tem a conta. **Não reintroduza filtro de CFOP ou
marcador do lado de cá**: duas réguas foi o que fez o faturamento divergir por
anos. ⚠️ O fato é recalculado às 05:00 — nota de hoje entra amanhã.


### A situação das 8h começa em sessão limpa — 23/11/2026

⚠️ O resumo das 8h ao Erick abriu com o alerta de caixa de **19/11** (R$ 284.391,
"semana de 16 a 22/11"): o Midas não rodou a consulta de `alertas-financeiros` —
copiou o número que estava três vezes no histórico da sessão — e perdeu o alerta
do dia (Mineração Caraíba). A instrução já mandava rodar primeiro. O conserto não é
texto: `disparar_varredura` faz `sessions.delete` da sessão do Midas com a pessoa
**antes** do turno `financeiro` (`zerar_sessao`, sem `conversation_resets` — a tela
não muda), depois do teste de turno aberto. O OpenClaw não tem reset por agente
(`session.reset*` é global, por tipo ou por canal — conferido na doc em 23/11).
Custo aceito: o Midas não lembra a conversa da véspera; perguntas do mesmo dia têm
contexto. **Número de painel diário em sessão longa é número velho esperando para
ser copiado.**

### Pendências do Financeiro pelo Guardi — 30/11/2026

Spec e plano: `docs/superpowers/{specs,plans}/2026-11-30-pendencias-do-financeiro*`.
Quem dá baixa e cobra (Leandro e Lidisay) não fala com o Midas; lê o próprio Guardi.
Dois tipos novos na fila `varreduras` (migração `048`), em `app/varredura/financeiro_setor.py`:

- **`financeiro_setor`** — turno do Midas às **08:10** de dia útil (limite 11:00),
  na sessão do **Erick** (`SESSAO_DO_MIDAS`): o Midas só fala com Nicholson e Erick,
  e a resposta na conversa do Erick é a cópia de conferência do que foi ao setor.
  Sessão zerada antes, como o `financeiro`. Instrução `_SETOR`: só as linhas
  `pagar_vencido_sem_baixa`, `cliente_virou_inadimplente` e
  `faturamento_recorrente_nao_emitido` da `alertas-financeiros`, vencidos novos e
  (segunda) tarefas do calendário — **nada de faturamento, meta, caixa, resultado,
  dívida ou dividendos** (escolha do Erick).
- ⚠️ **Guarda de conteúdo no servidor** (`texto_proibido`): texto com meta, projeção,
  ritmo, dividendo, DRE, prejuízo, lucro ou margem **não é repassado** — a linha vira
  `erro` e fica o log. Palavra inteira: "metade" e "faturamento da locação" passam.
- **`financeiro_repasse`** — semeado na entrega do setor (`_quadro_entregue`, também
  no ramo `_JaGravado`: o `/recuperar` do Erick pode gravar antes do coletor), um por
  destinatário, limite 12:00. Grava o texto **verbatim** como recado na conversa com
  o Guardi (push pelo trigger) e marca `entregue` na mesma transação; depois, sem
  turno aberto, um turno mudo do Guardi (`NO_REPLY`, texto como dado externo) para
  ele saber detalhar pelo DataCore se a pessoa perguntar. Turno aberto = só o recado.
- **Chave** `pendencias_financeiro` = `{ligado, destinatarios}` —
  `scripts/pendencias-financeiro.py` (ensaio sem `--aplicar`; recusa quem não tem
  Guardi). Precisa também da `varredura` ligada.
- ⚠️ **HEARTBEAT do Midas** diz que esse turno é do sistema (sem isso a trava nominal
  pode recusar): `scripts/heartbeat-midas-setor.py --aplicar`.

### Vigia do Radar — mesma fila do resumo das 8h (07/12/2026)

Spec e plano: `docs/superpowers/{specs,plans}/2026-12-07-radar-vigia*`. Tipos
`radar_diario` (dia útil, 07:30, **silencioso**: só fala se algo pede ação) e
`radar_semanal` (primeiro dia útil da semana) na fila `varreduras` (migração `051`),
código em `app/varredura/radar_vigia.py`. Turno na conversa do destino, sessão
zerada antes (como o Midas); o "já avisado" dos últimos 14 dias vai na mensagem.

- ⚠️ **Chave própria `radar_vigia`, independente de `varredura.ligada`**: desligar
  os Guardis não cala o Radar. Nasce desligada. Ligar, ensaiar e ver o estado:
  `backend/scripts/ensaiar-vigia-radar.py` (a linha de ensaio leva `pedida_por = 'ensaio'` — migração `052` — e passa do limite das 10:00).
- Falha também alerta: provedor (texto fixo traduzido), semanal com `NO_REPLY`, turno que não abre, run não colhido em 30 min (`fechar_vencidas`).
- ⚠️ **Silêncio é só o `NO_REPLY` explícito** (`_terminou_em_no_reply`): vira
  `nada_novo`. Run que morre sem texto vira `erro` e alerta o admin — contado como
  "nada novo", o Radar ficaria mudo por semanas sem ninguém notar.
- A cópia ao Erick é mensagem inserida (`ao_entregar`), não segundo turno: mesmo texto.

### Open Finance no Midas — 17/12/2026 (cartão #2963)

Spec `docs/superpowers/specs/2026-12-17-midas-open-finance-design.md`; fonte: os
recados da sessão do DataCore em `~/github/DataCore/docs/para-o-hsos/`
(08–16/12). O DataCore lê os bancos pela Pluggy e monta o caixa pelo banco no
`gold`; o usuário `leitura` (o do `banco-datacorehs__query`) já lê tudo.

- **Três skills novas:** `caixa-pelo-banco` (painel do dia, semana e mês pelo
  banco, caixa × competência, saídas fora do padrão), `banco-sem-tiny` (o que
  lançar/baixar no Tiny, tendência do atraso) e `posicao-financeira` (dívida pela régua do DataCore,
  investimentos, cartões, custo do banco). As de gestão são
  só do Nicholson e do Erick.
- **`alertas-financeiros`** ganhou `banco_sem_leitura`, `caixa_abaixo_do_piso`,
  `saida_fora_do_padrao` e `cartao_quase_no_limite`. As três linhas que o
  `financeiro_setor` usa não mudaram de nome.
- **Ferramenta `inadimplencia`, modos novos:** `fila` (fila de cobrança do dia),
  `pagos_no_banco` (falta baixar) e `lancar_no_tiny` (falta lançar). Texto
  montado em `app/relatorios/financeiro_operacional.py`, sem a descrição do
  extrato (texto livre do banco, fora do nosso controle).
- ⚠️ **Setor lê pela ROTA, gestão lê pelo GOLD.** A lista que vai ao
  Financeiro tem de bater com a tela dele, e a rota tem régua própria (desde
  01/10/2026, sem dívida, tarifa nem IOF; o "falta baixar" é por título e
  sempre atual, o do gold é por movimento e só muda com o dbt). O Painel do dia
  replica a régua da rota no SQL — em 17/12 os dois davam 128 saídas.
- ⚠️ **O "ontem pelo banco" sai da `silver.stg_movimentos_classificados`**: o
  gold não tem tabela diária. É a origem do `caixa_mensal_realizado` (os totais
  de novembro batem ao centavo). Se o DataCore renomear a silver, o painel
  quebra.
- ⚠️ **Às 8h o saldo é o de ontem ao meio-dia**: a Pluggy lê às 12h30 e o dbt
  que o põe no gold roda às 17:45 UTC.
- ⚠️ **Desde 16/12 a inadimplência é por CNPJ**: o campo `filiais` saiu e a
  planilha do `modo: lista` saía com a coluna vazia; agora traz `grupo` e
  `cnpjs_no_grupo`.
- **Resumo das 8h = painel de CFO** (pedido do Erick, 17/12): `_FINANCEIRO` em
  `varredura/disparo.py`, seis blocos na ordem — alertas, caixa (Painel do dia),
  hoje/7 dias, pelo banco + fila de cobrança, posição, faturamento × meta.
  Segunda: + a semana pelo banco; fechamento: + caixa × competência.
- **Arquivos do Midas:** os pares em `app/agentes/midas_open_finance.py` e o
  script `scripts/midas-open-finance.py` (ensaio por padrão) que os aplica ao
  vivo — o `IDENTITY.md` dizia que saldo e extrato "não chegam a mim" e ele
  recusaria a pergunta. Ordem no fechamento do dia: deploy → `publicar-skills.sh
  --enviar` → `midas-open-finance.py --aplicar` → perguntar ao Midas "quanto temos
  nos bancos?" sem citar o texto.
- **Pendências do Financeiro com as listas da tela** (Pacote 3, 17/12): o
  servidor acrescenta ao texto do Midas, no repasse (FORA de sessão de banco:
  três GETs com a transação aberta prendiam a linha), o que lançar no Tiny, o que
  baixar e a fila de cobrança (`listas_do_datacore` em
  `varredura/financeiro_setor.py`), das mesmas rotas da tela do setor. Cada lista
  passa pela guarda sozinha: a que falha ou traz termo barrado vira uma linha, sem
  calar o repasse. O Erick não vê as listas na cópia dele. Salário e remuneração
  saíram dos termos barrados (decisão do Erick: o setor já vê a folha no DataCore).

## Página publicada em blocos (22/12/2026, PK-25, #2816)

`publicar_pagina` recebe `blocos` (JSON de dado) e `app/pagina_em_blocos.py` confere e grava
`{"hsos_pagina":1,"blocos":[…]}` no mesmo `html_content`. A `PublicArtifactPage` reconhece pelo começo do
texto e desenha com os componentes do chat; HTML segue no iframe. Os tipos moram em `CAMPOS` e em
`graficos.ts`/`blocos.ts`, com teste que compara. ⚠️ Sessão já aberta no gateway segue com a
ferramenta antiga (só `html`) até ser trocada.
