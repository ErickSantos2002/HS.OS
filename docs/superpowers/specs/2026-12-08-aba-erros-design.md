# Aba Erros no Analytics + resumo semanal de saúde (item 4.7 do cartão 2880) — A FAZER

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
