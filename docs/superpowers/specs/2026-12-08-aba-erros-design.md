# Aba Erros no Analytics + resumo semanal de saúde (item 4.7 do cartão 2880) — FEITO 09/12/2026

**Por que não saiu em 08/12/2026:** o DN.OS monta a aba a partir de `agent_turns`
(status `failed` + `detail`), `automation_runs`, `exportacoes_pdf` e reuniões. Aqui
`agent_turns` é tabela herdada e morta, e **nenhum erro de pedido deixa rastro no banco**:
`agent_runs` não guarda o resultado, e das 3.480 mensagens de `conversations` nos últimos
30 dias nenhuma é `[error]…`. O erro só existe na tela de quem pediu e no log do serviço.

**Plano:**
1. Migração: `erros_de_pedido` (id, quando, agent_id, user_id, recurso — chat/canal/cron/
   e-mail —, motivo classificado, detalhe curto ≤ 500, referência do 500 quando houver).
   Nunca o texto da conversa.
2. Gravar, best-effort e fora do caminho de resposta (try/except que só loga): `/reply` e
   `/recuperar` quando o gateway devolve erro, "terminou sem texto" ou estoura o tempo;
   `instalar_tratamento_de_erros` (500 com referência) em rotas `/conversations` e
   `/channels`; guardião de crons (cron que falhou); `email_send_log`/`acoes_pendentes`
   com `erro` já existem — entram por UNION.
3. `erros_motivo` em Python (tabela de padrões do DN.OS, adaptada às mensagens do
   OpenClaw 10.34), com teste.
4. `GET /analytics/erros?desde&ate` (admin): resumo (pedidos, erros, pessoas, vs. período
   anterior), grupos (motivo × agente × recurso) e lista. Pedidos = `agent_runs`.
5. Aba "Erros" no Analytics (`components/analytics/Erros.tsx` do DN.OS como referência
   visual).
6. Resumo semanal: segunda 08:00, notificação ao admin com os números da semana —
   pelo mesmo caminho dos avisos (`Hub.publicar(topico, tipo, dados)`, síncrono).

**Cuidado:** gravar erro no caminho do chat não pode atrasar nem derrubar a entrega.
Conferir com a suíte (`test_reply*`, `test_recuperar*`) e com uma conversa real.

## Como saiu (09/12/2026)

- **`057_erros_de_pedido` aplicada em produção** (`~/aplicar-hsos-057.py`, com
  conferência do INSERT deduplicado e das consultas da aba).
- **Pedidos = mensagens das pessoas (`conversations.role='user'`), não `agent_runs`**:
  a `agent_runs` é podada aos 7 dias pelo vigia, e num período de 30 dias a taxa
  sairia com o denominador de uma semana.
- **O classificador já existia**: `app/gateway/falhas.py` (PK-13). O item 3 do plano
  virou só a tabela de rótulos `MOTIVOS` em `app/erros_de_pedido.py`.
- Pontos de gravação: `colher_resposta` (gateway, sem texto, compactação, falha do
  provedor gravada, vigia do Radar), `/recuperar` (falha recuperada), `/send`
  (`chat.send` recusado), resposta no canal (aviso de falha ou falha do provedor),
  500 com referência (só método e rota), guardião de briefings (refeito / não saiu).
  O **coletor** não grava a falha transitória do gateway — ele tenta de novo.
- **Crons não entraram**: o guardião de crons vigia agendamento desgovernado, não
  falha de execução; o que falha de verdade no dia a dia são os briefings, que entraram.
- Resumo semanal pelo laço do vigia de sessões, antes da ronda (não depende do
  gateway), com reserva `resumo_erros:<segunda>` em `app_settings`.
- Testes: `backend/tests/test_erros_de_pedido.py` (16) e `frontend/src/test/erros.test.ts`.
