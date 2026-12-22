# Histórico de pedidos e situação dos agentes (#2981)

Itens do pacote DN.OS 1.1.1 que faltavam no HS.OS, medidos antes de copiar.

**Histórico.** O painel "Conversas anteriores" vira "Histórico", com duas abas. "Pedidos" lista cada
mensagem da pessoa com a primeira resposta (`GET /conversations/{id}/pedidos`, últimas 600 mensagens,
só dela, pelo RLS). Clicar abre a conversa no próprio painel, rolada até o pedido; a conversa atual
abre pelo id `atual`. Rolar o chat vivo foi descartado: exigiria carregar páginas até achar a
mensagem, nas duas telas, contra a cola no fim (#2749).

**Situação.** "ACTIVE" só dizia que o agente existe no gateway. Agora: Trabalhando (há pedido aberto
em `agent_runs`, até 30 min), Parado (com a última atividade) e Fora do ar. Rotina que roda direto no
gateway não abre `agent_runs` e por isso não aparece como Trabalhando.

**Falhas.** As mensagens dizem se algo foi feito e o que fazer. A nova tentativa automática em 1 e
3 minutos **não** foi portada: de 09 a 22/12 nenhuma falha do provedor aconteceu antes de o agente
começar. As quatro recusas eram conversa arquivada por 30 dias sem uso, que o cliente do gateway agora
restaura sozinho.
