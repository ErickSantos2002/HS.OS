# Arquivos de contexto dos agentes e skills

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

⚠️ **Desde 04/12/2026 o gateway é a 2026.10.34, e a regra encolheu.** `TOOLS.md` e
`HEARTBEAT.md` foram aposentados: o `doctor` fundiu o `TOOLS.md` no fim do
`AGENTS.md` e levou o `HEARTBEAT.md` para o monitor de heartbeat — `files.get/set`
dos dois dá `unsupported file`, e o `PUT /agents/{id}/arquivos/{nome}` recusa com 400.
Sobram `AGENTS.md`, `SOUL.md`, `IDENTITY.md`, `USER.md` e `MEMORY.md`. **O `USER.md`
tem teto FIXO de 4.000** (o bloco do time mora agora no `AGENTS.md`); o teto padrão
dos outros subiu para **40.000** (`agents.defaults.bootstrapMaxChars`, nina incluída).
A config trocou `agents.list` por **`agents.entries.<id>`** — todo código passa por
`app/gateway/agentes_config.py`, que lê e escreve nas duas formas. O texto abaixo
fala em "sete" e "20.000" porque foi escrito na 7.1; vale o que está neste aviso.
Operação do upgrade e armadilhas em `docs/claude/gateway-operacao.md`.


⚠️ **O OpenClaw carrega exatamente sete nomes no contexto do agente**: `AGENTS.md`, `SOUL.md`,
`TOOLS.md`, `IDENTITY.md`, `USER.md`, `HEARTBEAT.md` e `MEMORY.md`. Arquivo com qualquer outro
nome no workspace **não entra no contexto** — só é lido se alguém mandar o agente abrir.

Não há como configurar isso: em 27 KB de `config.get` do gateway não aparece um único nome de
arquivo. E `agents.files.set` **recusa** nome fora dos sete (`unsupported file`).

⚠️ **Editar um dos sete vale no turno SEGUINTE, em toda sessão — inclusive nas
que já estavam abertas.** O prompt de sistema é remontado a cada turno, não
congelado quando a sessão nasce. Medido em 09/09/2026 logo depois de escrever no
`AGENTS.md` do `flow`: a `agent:flow:main`, com 69 mil tokens e viva desde antes
da edição, respondeu já com o texto novo.

Eu tinha previsto o contrário e chegue a registrar que seria preciso arquivar a
sessão do cron para o briefing da manhã pegar a mudança. **Não é** — e a
consequência boa é que a correção de um arquivo não exige reciclar sessão nem
esperar o dia virar. A desagradável é a mesma moeda: **um erro escrito num dos
sete atinge todas as sessões na hora**, sem janela para perceber antes.

⚠️ **Cada um dos sete tem um teto de 20.000 caracteres, e passar dele não dá
erro — o gateway trunca em silêncio.** O aviso existe, mas só no log do serviço:

```
[agent/embedded] workspace bootstrap file AGENTS.md is 21813 chars (limit 20000);
truncating in injected context (sessionKey=agent:nina:hsos-…)
```

Descoberto em 09/09/2026 do jeito ruim: acrescentei 2.314 caracteres ao
`AGENTS.md` da `nina`, que tinha 19.500, e **o arquivo passou a ser cortado**.
Como o corte é no fim, o que se perde é justamente o que foi escrito por último.
O `agents.files.set` aceita, o `agents.files.get` devolve inteiro, e a tela não
diz nada.

⚠️ **Desde 25/11/2026 (PK-12) a `nina` tem teto próprio: 30.000 por arquivo e
80.000 no total** (`agents.list[].bootstrapMaxChars`/`bootstrapTotalMaxChars`); os
outros seguem em 20.000/60.000. O backend lê o teto vivo por agente
(`teto_do_agente` em `app/gateway/client.py`) — nunca a constante direto. Antes do
PK-12 o `AGENTS.md` dela estava a 87 caracteres do teto e qualquer parágrafo
novo estourava. Antes de escrever num dos sete, **meça** — e se não couber, o
caminho é enxugar o arquivo ou mandar o conteúdo para uma skill, não empurrar.

⚠️ **E 21% daquele arquivo é gerado, então ele pode estourar sem ninguém
editá-lo.** O bloco `hsos:empresa` tem ~4.000 caracteres e é reescrito inteiro a
cada `POST /onboarding-empresa`; o `hsos:roster` cresce quando entra agente
novo. Um parágrafo a mais no perfil da empresa, digitado na tela por quem não
sabe do teto, bastaria. Desde 09/09/2026 os **três** lugares que escrevem nesses
arquivos conferem antes: a distribuição do contexto e o roster **não gravam** e
registram o motivo, e o `PUT /agents/{id}/arquivos/{nome}` recusa com 400 e
explica. `TETO_ARQUIVO_AGENTE` e `excede_o_teto` vivem em
`backend/app/gateway/client.py`, que é onde mora o que se sabe do protocolo.

⚠️ **A conferência de uma edição nos sete é perguntar ao agente, não reler o
arquivo.** O `agents.files.get` devolve o que você acabou de gravar e não
distingue "gravou" de "está em uso" — mesma armadilha do `deny` que casa pelo
nome errado e do `skills.status` que lista skill que ninguém abre. Pergunte algo
que só o texto novo responde, **sem citar o texto na pergunta**.

⚠️ **"Não invente dado" não cobria fato sobre a empresa.** Até 13/10/2026 a regra dos
agentes era sobre NÚMERO ("fato é o que eu medi"). O `bruce`, lendo uma planilha de
ponto, afirmou que "ponto é do Flow (Operações)" — dedução dele, escrita em lugar
nenhum; o ponto vive no **Flash**, sistema externo, e é do próprio `bruce` com a RH.
Os cinco `SOUL.md` ganharam a seção "Não afirmo o que não sei — nem número, nem
fato", e o `AGENTS.md` do `bruce` a seção "Ponto eletrônico é meu". Conferido
perguntando: o `flow` passou a responder "não sei" e o `bruce`, "Flash, é meu".
**Fato organizacional que um agente precisa saber tem que estar escrito** — senão
ele deduz, e a dedução sai com a mesma confiança de um dado.

**A consequência prática:** se o agente precisa saber sempre, tem que caber dentro de um dos sete.
Não existe meio-termo. Duas tentativas de contornar isso já falharam aqui:

- Um `COMPANY.md` com o perfil da empresa, escrito no workspace de três agentes. Ninguém nunca o
  leu, porque ninguém mandou.
- A distribuição do contexto da empresa, que mandava a orquestradora escrever esse mesmo
  `COMPANY.md`, com a instrução afirmando que ele "será injetado automaticamente no contexto" —
  o que nunca foi verdade. Corrigido em 13/08/2026: o backend escreve no `AGENTS.md`, entre
  marcadores, sem passar por LLM.

Para instrução que o agente usa **de vez em quando**, o mecanismo certo é uma **skill** — o
OpenClaw as carrega sob demanda (as 53 do gateway são todas `always: false`). Publicar é
`backend/skills/<slug>/SKILL.md` no repositório (não `skills/` na raiz — ver o comentário do script) + `bash scripts/publicar-skills.sh --enviar`.

⚠️ **Skill publicada não é skill usada, e essa distinção custa o número errado.** Em 14/08/2026 a
skill `faturamento` foi publicada, o gateway a listou, a `iris` confirmou que a enxerga **e leu o
título dela quando perguntei** — e, na pergunta real sobre faturamento, respondeu do jeito antigo
sem abri-la: R$ 654.645,95 em vez de R$ 441.712,80, 48% a mais.

Carregar sob demanda depende de o agente **lembrar** que a skill existe, e isso varia com o modelo
(a troca para DeepSeek aconteceu no mesmo dia). O que resolve é um **ponteiro curto num dos sete**:
"pergunta sobre X começa abrindo a skill Y". O procedimento longo continua na skill, que só custa
contexto quando é aberta; nos sete entra só o gatilho. Com o ponteiro no `AGENTS.md`, a mesma
pergunta passou a devolver o número certo.

**A conferência de uma skill é a resposta do agente, não a listagem do gateway.** `skills.status`
mostrando o nome só diz que o arquivo chegou.

## Agentes do DN.OS (22/12/2026)

19 agentes trazidos do pacote do DN.OS, no molde do Radar (`app/agentes/dnos/`, spec
`docs/superpowers/specs/2026-12-22-agentes-dnos-design.md`).

- **Pausado é fora do gateway**, com os arquivos guardados (`app/agentes/dnos_ciclo.py`). Para eles, o
  botão da ficha liga e pausa de verdade; para os outros agentes o `status` ainda muda só no banco.
- Escopo: só `web_search` e o alerta. Dar um sistema a um deles pede tirar a internet antes.
- Não entram no roster da Nina nem no bloco do time (`CATALOGO` nas duas consultas).
- Religar não regrava arquivo de workspace que já tem a marca `hsos:dnos`.
