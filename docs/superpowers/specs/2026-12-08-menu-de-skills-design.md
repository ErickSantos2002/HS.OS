# Menu "/" de skills na conversa com agente (design)

08/12/2026. Cartão TaskHS 2880, item 1.4 (PK-33, cartão 2824). Origem: DN.OS
(`ComandoBarra`, `comando-do-chat.ts`), adaptado: sem os itens de
"aprender/demonstrar" e sem execução direta — aqui skill é conhecimento.

## Por quê

"Skill publicada não é skill usada" (CLAUDE.md, 14/08/2026): a `iris`
enxergava a `faturamento` e respondeu do jeito antigo, 48% acima. O ponteiro
no `AGENTS.md` resolve do lado do agente; o "/" resolve do lado de quem pergunta.

## Como funciona

- Digitar `/` no começo da mensagem ou depois de um espaço abre a lista das
  skills **que o agente enxerga** (`GET /skills?agent_id=` → `skills.status`,
  `modelVisible`), só as nossas (`repositorio`, `plataforma`). Filtra conforme
  se escreve; setas, Enter/Tab, Esc no computador; toque no celular.
- Escolher tira o `/filtro` do texto e põe uma **tarja** acima do campo
  ("Usando a skill X", com ✕). A mensagem sai como
  `Use a skill \`slug\` para responder: <texto>` — visível na bolha de propósito.
- Agente sem skill nossa (os Guardis hoje): o `/` é só uma barra, sem menu.
- Vale no `ChatPage` (computador) e no app do celular (`TelaConversaAgente`).
  Canais ficam fora: lá quem responde é o agente mencionado, e o "@" já ocupa o campo.

Medido em 08/12: midas 16 skills, atlas 4, flow 3, bruce 2, nina 1, Guardis 0.
