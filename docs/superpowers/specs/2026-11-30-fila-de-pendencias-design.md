# Fila de pendências do administrador

30/11/2026 · pedido do Erick (prazo: hoje). Completa o
[pedido com volta](2026-11-30-pedido-com-volta-design.md) com o que o texto original
pedia e ficou de fora: fila em tela própria, status "em andamento", filtros e
motivo de resolução.

## O que entrou

- **`/pendencias`** (só administrador, menu "Workspace" do admin): a fila, vivos
  primeiro. Filtros: Abertas (aberto + em andamento), Respondidas, Resolvidas, Todas;
  e por agente. Atualiza a cada 30 s. Cada item é o mesmo `CartaoPedido` do chat, em
  modo `completo` (agente, data, gravidade e o detalhe).
- **Status `em_andamento`** (migração `050`): "Em andamento" marca quem pegou e quando;
  responder e resolver continuam valendo a partir dele.
- **Motivo obrigatório** no "Resolvido" (fechar sem responder): fica no histórico e
  aparece no cartão.
- `GET /pedidos?status=…&agente=…` (até 200, vivos primeiro) e
  `POST /pedidos/{id}/andamento`. `resolver` passa a exigir `{motivo}`.

## Decisão

O texto original dizia "ao marcar como resolvida, o agente retoma". Aqui são duas
saídas: **Responder** devolve a quem pediu e o agente retoma; **Resolvido** fecha sem
volta, com motivo — para o pedido que não tem o que responder (alerta de tentativa de
subverter o agente, pedido sem quem pediu, assunto tratado por fora). Manter as duas
evita mandar "resolvido" a alguém que esperava uma resposta.
