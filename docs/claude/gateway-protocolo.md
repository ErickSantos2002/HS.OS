# Gateway OpenClaw — protocolo, segurança e config

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

⚠️ **O OpenClaw fala WebSocket com JSON-RPC, não REST.** O código herdado chama `${url}/api/health`
e `${url}/v1/models`; esses caminhos **não existem mais** e devolvem 404 ou o HTML do painel. Não
copie chamada de edge function antiga sem verificar. O cliente correto está em
`backend/app/gateway/client.py`, e o contrato foi levantado testando ao vivo.

⚠️ **A identidade do cliente concede a permissão.** Só `client.id="gateway-client"` +
`client.mode="backend"` recebe os scopes de operador. Qualquer outra combinação **conecta
com sucesso** e é negada em cada método com `missing scope` — um modo de falhar particularmente
traiçoeiro.

⚠️ **O cliente pede os scopes; o gateway não infere.** `SCOPES` em `client.py` é a lista enviada no
handshake, e o gateway concede exatamente ela. Até 06/08/2026 pedíamos só `operator.read` e
`operator.write`, e como todo o Lote 2a era leitura ninguém notou — a primeira escrita
(`agents.update`) morreu com `missing scope: operator.admin`. Se um método novo negar por scope,
olhe essa lista antes de suspeitar do token.

⚠️ **Só conexões que chegam no loopback do gateway recebem scopes.** Por isso produção usa um túnel
SSH (`scripts/tunel-openclaw.sh`) e não o domínio público. Ver `docs/DEPLOY.md`.

⚠️ **`agents.update` não valida nada e grava.** Mandar `model: "isto-nao-e-um-modelo"` retorna
sucesso e deixa o agente com esse modelo — comprovado em 06/08/2026, no `nina` em produção, num teste
que **esperava uma recusa**. Não sonde a escrita do gateway com valor inválido: ele aceita. Para
descobrir formato, use um `agentId` inexistente, que falha antes de gravar.

⚠️ **O `model` é assimétrico.** `agents.list` devolve `{"primary": "anthropic/claude-sonnet-4-6"}`,
mas `agents.update` exige **string nua** e recusa o objeto com `at /model: must be string`.

⚠️ **A rota HTTP OpenAI-compatível sumiu.** `POST /v1/chat/completions` hoje é 404. **Doze** edge
functions ainda a usam — é a espinha do chat, e portanto do Lote 3: `gateway-chat`, `dm-agent-reply`,
`channel-agent-reply`, `agent-task`, `create-agent`, `update-agent-access`, `update-agent-leadership`,
`resend-agent-briefing`, `chat-image-vision`, `parse-company-context`, `export-agent`, `seed-agents`.
Todas precisam do mesmo substituto.

### `chat.send` — o substituto, levantado ao vivo em 06/08/2026

```
chat.send { sessionKey, message, idempotencyKey, agentId? }  →  { runId, status: "started" }
```

- ⚠️ **Sem `agentId` vai para o agente padrão** (`defaultId` do `agents.list`, hoje `nina`), sem
  aviso nenhum. Foi assim que uma sondagem mandou "ping" para a `nina` por engano. **Sempre mande
  `agentId` explícito**, mesmo quando parecer óbvio qual é o alvo.
- ⚠️ **A chave da sessão tem que ser mandada COMPOSTA**: `agent:<agentId>:<sufixo>`. Mandar só o
  sufixo com `agentId` junto é **recusado** — o gateway extrai o agente da própria chave e confere,
  devolvendo `agentId "X" does not match session key "Y"`. É esse nome composto que aparece no
  `sessions.list` e é o que o `sessions.delete` exige (em `key`, não em `sessionKey`).
  Em 12/08/2026 isto derrubou **todos** os avisos ao agente líder: o `_avisar_agente` mandava
  `system:<assunto>`, o gateway recusava, e como o envio era best-effort o erro morria no log —
  a tela dizia "agente criado" para um agente que nasceu com o template em branco.
- **`idempotencyKey` é obrigatório** e o `runId` volta igual a ele. O gateway passou a deduplicar
  nativamente — vale conferir se isso não resolve sozinho a execução duplicada catalogada em
  A1–A19 da auditoria, antes de reimplementar a fila do `chat-sender.ts`.
- `chat.send` é **assíncrono**: devolve `started`, não a resposta. A resposta chega por outro
  caminho (era o `agent-reply-webhook` no desenho antigo).

Por isso `POST /agents/test-model` verifica por `models.list` + `models.authStatus` em vez de
`chat.send`: mandar mensagem de verdade a cada clique custa tokens e polui o histórico do agente. Em
troca, ele **não** afirma que a LLM respondeu — só que está registrada, disponível e com credencial
válida.

### Leitura de arquivo do workspace — o gateway ganhou isso

```
agents.files.list  { agentId }               → { files: [{name, path, size, missing}] }
agents.files.get   { agentId, name }         → { file: { content, size, encoding, … } }
agents.workspace.list { agentId, path? }     → { entries: [{path, name, kind, size}] }
agents.workspace.get  { agentId, path }      → { file: { content, mimeType, encoding, … } }
```

Os canônicos que o `agents.files.list` devolve: `AGENTS.md`, `SOUL.md`, `TOOLS.md`,
`IDENTITY.md`, `USER.md`, `HEARTBEAT.md`, `MEMORY.md`. Confirmado ao vivo em 06/08/2026 lendo o
`SOUL.md` da `nina`.

⚠️ **Isto contradiz o comentário do `export-agent`**, que afirma (19/07/2026) que "o gateway em
produção não expõe NENHUM endpoint de leitura de arquivo funcional (`/api/files`, `agents.files.get`
RPC, `/api/agents/{id}/{key}` — todos 404 ou method not supported)". Era verdade naquela versão;
deixou de ser. Consequências ao portar:

- `export-agent` pede ao **LLM do orquestrador** para ler os arquivos e devolver JSON, com prompt de
  ~170s de timeout, justamente porque não havia outro jeito. Agora há leitura determinística.
- A ponte `dnos-files-bridge` na VPS (timer de 60s espelhando arquivos para a tabela `agent_files`)
  existia pelo mesmo motivo. **Saiu do caminho em 11/08/2026**: painel, exportação e importação
  falam com o gateway direto, e nenhum arquivo do front toca a `agent_files`. A tabela está com
  zero linhas — a ponte nunca escreveu nada aqui — e pode ser desligada na VPS.

⚠️ **`agents.create` exige `workspace`**, e a convenção dos agentes existentes é
`/root/.openclaw/workspace-<sufixo>`. O gateway ainda cria um `BOOTSTRAP.md` sozinho no workspace
novo (~1.7 KB), que não é um dos sete canônicos e nada do nosso lado escreve. Levantado em
11/08/2026 criando e apagando um agente de teste.
- `agents.files.get` usa **`name`** (nome canônico); `agents.workspace.get` usa **`path`**. Trocar um
  pelo outro dá `unexpected property`.

⚠️ **Regra de operação: não sonde método de escrita do gateway sem combinar antes.** Leitura
(`*.list`, `*.get`, `*.status`) é livre. Qualquer coisa que crie, altere ou envie: mostre o payload
e confirme. Em 06/08/2026 duas sondagens escaparam — uma quebrou o modelo da `nina`, outra mandou
mensagem para ela. Para descobrir formato de parâmetro sem escrever, use um **`agentId` inexistente**
(o gateway valida o schema e devolve o campo que falta antes de resolver o agente) — mas confira que
**toda** chamada do lote leva o alvo inexistente, porque basta uma sem ele.

⚠️ **O handshake WebSocket falha por timeout de vez em quando**, mesmo com o túnel de pé e
`/health` respondendo 200. `chamar()` já reconecta uma vez; em script solto, repita antes de
concluir que o gateway caiu.

⚠️ **Erro de conexão logo depois de um `config.patch` NÃO significa que não gravou.** O patch
dispara o reload, e o reload derruba o WebSocket — a exceção chega **depois** da escrita. Em
13/08/2026 isso produziu dois diagnósticos errados seguidos, um deles custando uma hora. Releia a
config e confira o efeito antes de concluir que falhou; `_aplicar_patch` em `backend/app/routers/llm.py`
faz isso e é o único lugar que deveria chamar `config.patch`.

### Resolução da config do gateway

`backend/app/gateway/config.py`: **o `.env` vence quando preenchido**, `public.vps_config` é o padrão
para quem não define nada.

A ordem é invertida em relação ao dn.os (que lia o banco primeiro) e isso foi deliberado: existe
**uma** linha em `vps_config` e ela não consegue valer para produção (`172.18.0.1`, bridge do Swarm)
e para a máquina de desenvolvimento (`127.0.0.1`, túnel SSH local) ao mesmo tempo. `/gateway/config`
devolve `fixado_por_env` para a tela não oferecer uma edição sem efeito.
