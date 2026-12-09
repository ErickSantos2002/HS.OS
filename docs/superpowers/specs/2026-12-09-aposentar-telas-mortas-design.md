# Aposentar Arenas, Automações, Tasks e ClawHub (item 5.1 do cartão 2880 · PK-46) — FEITO 09/12/2026

**Por quê.** Telas portadas do dn.os que nunca tiveram uso aqui: `arenas`/`arena_*`,
`automations`, `automation_runs` e `agent_tasks` com **0 linhas** (conferido em
09/12/2026). Arenas já estavam pausadas desde 10/08; Automações prometia um
agendamento que nada disparava (achados 04-3/04-4); Tasks abria um painel vazio e o
chat consultava a "tarefa pendente" a cada conversa aberta; ClawHub era rota com
todas as chamadas em `gatewayNaoPortado`. As rotinas de verdade rodam nos crons do
gateway, com o guardião.

**O que saiu.**
- Front: rotas (`/tasks`, `/arenas/*`, `/automacoes` agora levam ao chat;
  `/skills/clawhub` sumiu), itens do menu, aba Automações do celular (virou
  Pendências), `TasksPage`, `AutomacoesPage`, `ClawHubPage`, `_legado/arena/`,
  `TaskLoopPanel`, `TaskDetailsDialog`, `use-agent-tasks`, `use-pending-agent-task`,
  `pending-agent-task` (e o bloco dele no `chat-sender`), `trigger-automation` (já sem
  importador), `EmConstrucao`, aba ClawHub das Skills, tabelas mortas nas instruções
  de artefato vivo.
- Backend: routers `arenas`, `automacoes`, `tarefas` e `broadcast` (a ponte já
  respondia 503 sem `BROADCAST_API_KEY`), `POST /conversations/{id}/pergunta-avulsa`
  e `_chave_arena`.
- Públicos: `setup.sh`, `install-*.sh`, `update-patch.sh` e `templates/` (o
  `curl | bash` herdado; os templates de origem dos agentes da DN.IA estão em
  `~/projetos/dnos-remix-2026-11/public/templates/`).

**O que ficou, de propósito.**
- As **tabelas** (migração de limpeza depois). ⚠️ Antes de dropar: um artefato vivo
  (de 44) consulta `agent_tasks`/`automations`/`automation_runs` pelo
  `window.hsos.query` — por isso `_TABELAS` em `routers/artefatos.py` não mudou.
- A aba "Automações" do `AgentEditDrawer`: é a descrição dos crons do agente, não a tela.
- O card de voz comentado no `AgentDetailPanel` (voz pausada, outro assunto).
- `agent_results` (war room e agentes usam).
