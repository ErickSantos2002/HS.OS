# Agentes do DN.OS no HS.OS (#2792)

**Pedido:** ter no HS.OS todos os agentes do DN.OS, como o Radar. Os que já têm equivalente ficam
cadastrados e pausados.

## Decisões

- **19 agentes** (o 20º é o Radar, já no ar). Dez ligados: Kira, Noah, Tina, Bia, Malu, Otto, Gael,
  Íris, Nara, Ravi. Nove pausados: Lia, Rock, Milo, Caio, Sigma, Theo, Vera, Duda (já há quem faça) e
  Cora (depende do estúdio de vídeo).
- **Pausado = fora do gateway**, arquivos e linha guardados. Não ocupa memória nem gasta token. O
  botão da ficha (`PATCH /agents/{id}` com `status`) liga e pausa de verdade.
- **Escopo fechado:** `web_search` e o alerta, no perfil `minimal`. Sem banco, diretório, anexos ou
  `web_fetch`, pelo motivo do Radar (injeção por página). Os textos dizem isso, para nenhum prometer
  dado que não tem.
- **Sem servidor MCP próprio:** cada entrada em `mcp.servers` pesa na sessão de todos os agentes.
- **Fora do roteamento da Nina e do bloco do time.** Ela mandaria pergunta de número a quem não lê
  nada, e o bloco cresceria em todo turno dos 28 agentes.
- **Acesso:** Nicholson e Erick, como o Radar. **`iris-comunidade`**, porque `iris` é a antiga do
  financeiro, que dorme.
- **Textos:** os originais do DN.OS com os campos preenchidos, sem as ferramentas e conexões que não
  existem aqui. Regras comuns no `AGENTS.md`, geradas por `app/agentes/dnos/__init__.py`.

## Alternativas descartadas

- *Só a linha no banco:* apareceriam na lista e não responderiam.
- *Todos ligados no gateway:* nove cópias concorrendo com quem já faz o trabalho.
- *Já nascer lendo os sistemas:* cada um pede escopo e conferência próprios. Fica para quem for usado.

## Colocar no ar

Deploy da API → `scripts/trazer-agentes-dnos.py` (ensaio, depois `--aplicar`) no container → conferir
`tools.effective` e uma conversa → deploy do site.
