# Caminho crítico do chat

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

`frontend/src/lib/chat-sender.ts` (~1000 linhas em 12/2026; o miolo de rede foi para `agent-chat.ts`) é o coração e o arquivo mais delicado do projeto. Ele:

- mantém uma **fila em nível de módulo**, não em estado React — envios sobrevivem à navegação entre páginas;
- persiste tudo na tabela `conversations` (não em memória) e emite `CustomEvent` para o `ChatPage`
  montado atualizar em tempo real;
- é acoplado ao React Query por injeção: `setQueryClientForSender(queryClient)` é chamado uma vez em
  `frontend/src/App.tsx`.

O ciclo completo de uma resposta envolve várias Edge Functions: `gateway-chat` (envio),
`dm-agent-reply` (fallback de reenvio em segundo plano), `agent-reply-webhook` (resposta assíncrona
do agente volta por aqui), `turn-reconciler` e `agent-task` (Loop Architecture, tarefas longas com
`checkpoint_data`).

Antes de mexer aqui, leia `docs/AUDITORIA-ESTABILIDADE-2026-07-16.md` — os bugs A1–A19 e B1–B10 documentam
exatamente as armadilhas deste caminho (execução duplicada, falso-positivo de context overflow,
heartbeat descartando resposta final).

#### O `chat.history` mente por omissão em duas frentes — as duas custaram uma entrega ao CEO

Levantadas em 09/09/2026 conferindo a conversa de 08/09
(`docs/CONFERENCIA-CONVERSA-2026-09-08.md`). São defeitos do mesmo método: **ler
o `chat.history` como se ele fosse a conversa, quando ele é uma projeção para
exibição.**

⚠️ **1. Ele corta o texto em 8.000 caracteres e o corte vem como conteúdo.** O
`truncateChatHistoryText` do OpenClaw devolve `` `…\n...(truncated)...` `` com
`DEFAULT_CHAT_HISTORY_TEXT_MAX_CHARS = 8e3`. Os dois panoramas que a `nina`
entregou ao CEO em 08/09 saíram com 8.018 caracteres, cortados no meio do HTML —
e **o link ia depois do corte**, por isso ele perguntou "qual o link?".

**Passe `maxChars`**: `chat.history` aceita o parâmetro e 8.000 é só o padrão
(`resolveEffectiveChatHistoryMaxChars`). É o que `_MAX_CHARS_HISTORICO` faz nos
quatro pontos que montam texto de resposta. ⚠️ **O corte é por BLOCO de texto,
não por mensagem** — resposta longa em vários parágrafos escapa, painel HTML num
bloco só não escapa. É por isso que passou meses despercebido.

⚠️ **2. `limit` pequeno devolve fatia velha, e o `piso` que conserta isso vira
teto.** Três encarnações do mesmo defeito: `limit=1` errando aos 52 (17/08),
`limit=5` errando aos 177 (24–30/08), e em 08/09 o `piso` — que era
`max(seq_antes)`, ou seja **o último valor que o gateway acertou** — congelado em
119 por três turnos, com o CEO recebendo a resposta anterior colada na frente
duas vezes.

O conserto é `agent_runs.seq_depois` (migração `016`): o `/reply` lê o histórico
com `limit=40` e **sabe** qual `seq` consumiu; guardar esse número faz o piso
andar com a conversa. **Ao mexer no corte, desconfie de qualquer piso que só
olhe o que foi ENVIADO** — ele não sobe sozinho.

⚠️ **O piso sobrevivia ao "Limpar".** O `/limpar` arquiva a sessão e ela volta
**vazia**; a proteção contra sessão renumerada (09/09) só reconhecia o recomeço ao
ver `seq=1`, que sessão vazia não tem. O primeiro envio saía com o corte da
conversa velha (44), a resposta vinha com `seq` 1..4 e a tela dizia "O agente
terminou sem produzir texto". Desde 30/09/2026, histórico vazio = corte 0
(`_ultimo_seq`, com teste).

⚠️ **`/reply` e `/recuperar` gravam a mesma resposta por caminhos diferentes, e
cada um já a duplicou numa ordem.** Em 29/09/2026 o `/recuperar` (ao abrir a
tela) pegou no gateway a resposta de um run ainda em curso e o `/reply` gravou de
novo 13s depois. Os dois agora passam por `_gravar_resposta`: trava por pessoa e
agente, procura a mensagem igual e só então insere. Assinatura para diagnosticar
bolha dobrada: o `created_at` do `/recuperar` tem milissegundos, o do `/reply`
tem microssegundos.

## Feature flags — sobrou uma, e ela vem ligada

⚠️ **Revisadas em 31/08/2026, e o que estava escrito aqui não batia com o
código.** Esta seção listava quatro flags desligadas por padrão, como decisão em
aberto. Eram três no código, e duas delas já não faziam nada.

| flag | estado |
|---|---|
| `hsos_flag_real_stop` | **ligada por padrão** desde 31/08; grava `off` para voltar ao antigo |
| `hsos_flag_reorder_prompt` | **removida** — nunca era chamada |
| `hsos_flag_structured_errors` | **removida** — nunca era chamada |
| `hsos_flag_fix_overflow_falsepositive` | **nunca existiu no código**; só estava documentada aqui |

As duas removidas morreram quando o `agent-chat.ts` substituiu o miolo de rede
do `chat-sender.ts`: o front não monta mais o prompt (quem guarda a conversa é a
sessão no gateway) nem lê o stream do gateway (a resposta vem pronta pela nossa
API). Ligar qualquer uma delas não faria nada.

A `real_stop` é a que importava, e estar desligada era o desperdício: com ela
`off`, "parar" só aborta o poll do navegador — a resposta some da tela e **o
agente segue rodando e gastando no gateway até terminar**. Ninguém nunca a
ligou, então esse foi o comportamento desde sempre. A decisão mora agora em
`cancelamentoRealLigado()`, em `frontend/src/lib/chaves-locais.ts`, onde dá para
testá-la sem levantar a camada de rede e onde a migração do nome antigo já é
assunto do arquivo — quem desligou como `dnos_flag_real_stop` continua desligado.

⚠️ **A lição vale mais que as flags: "decisão em aberto" documentada envelhece
igual a código.** Três das quatro linhas desta seção descreviam um sistema que já
não existia, e a decisão ficou "pendente" semanas esperando alguém escolher entre
opções que tinham deixado de ser opções.

## Tempo e tokens por resposta (#2811, 22/12/2026)

`app/velocidade.py` mede cada resposta no `chat.history` que o `/reply` já leu
(nenhuma chamada nova) e grava em `resposta_metricas` (migração 064). A tela é a
aba Velocidade do Analytics (`GET /analytics/velocidade`, só administrador). O
"em 36 s" da bolha é outra coisa: sai dos horários das mensagens, sem tabela.

- Em cada passo do agente, `timestamp` é o começo da chamada ao modelo e
  `__openclaw.recordTimestampMs` é o fim. O intervalo entre um passo que pediu
  ferramenta e o seguinte é tempo de ferramenta; o que sobra é preparo.
- ⚠️ O histórico vem cortado em 40 mensagens. Se a pergunta não está na fatia, o
  total é gravado e a divisão fica nula, para não culpar a fase errada.
- Rotina (varredura, pedido, recado) é gravada com `rotina = true` e não entra na
  aba: ninguém ficou esperando por ela.
- Medir nunca levanta erro: a resposta já foi gravada quando a medida começa.

## Bloco "Nina → Midas" (22/12/2026, #2997)

A resposta de quem usou `sessions_send` é gravada com `media[{type: "conversa_agentes"}]`: pergunta e
`reply` do outro agente, tirados do mesmo `chat.history` que o `/reply` já leu
(`conversas_entre_agentes`, em `app/andamento.py`). Sem `reply` (tempo esgotado) o bloco diz que não
houve resposta na hora; o erro interno não vai à tela. ⚠️ Se o `/recuperar` gravar antes, a mensagem
fica sem o bloco: é acessório e não justifica regravar.
