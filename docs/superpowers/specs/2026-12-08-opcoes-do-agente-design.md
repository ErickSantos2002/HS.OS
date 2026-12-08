# Pergunta do agente com botões (design)

08/12/2026. Cartão TaskHS 2880, item 2.6 (PK-31, cartão 2823).

- O agente escreve um bloco ```opcoes: `{"pergunta":"Qual cliente?","opcoes":["Acme","Beta"]}`
  (ou uma opção por linha). A bolha desenha os botões (até 6).
- O toque envia a opção como a próxima mensagem da pessoa (evento
  `hsos:responder-opcao`, ouvido pelo `ChatPage` e pela `TelaConversaAgente`).
  Com o agente trabalhando, não envia — interromperia o turno. Depois do toque
  a escolhida fica marcada e as outras travam.
- O agente aprende o formato nas instruções da sessão (`OPCOES_NA_CONVERSA`),
  **inclusive os Guardis**, que não recebem as de artefato.

Diferença do PK-31: ele previa uma ferramenta MCP criando os botões. O bloco
faz o mesmo sem mexer na VPS. Fica para o cartão 2823 (backend): "não precisa"
escrito logo depois de um cartão de ação cancelá-lo.
