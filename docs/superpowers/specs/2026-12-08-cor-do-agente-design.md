# Cor oficial de cada agente (PK-45) — item 4.4 do cartão 2880

**Fonte:** a foto do agente. Algoritmo do DN.OS (`corDominante` em `lib/cor-do-agente.ts`):
24 famílias de matiz, pixel saturado vota, fundo escuro/brilho/transparência não votam;
foto cinza fica sem cor.

**Onde é calculada — diferente do DN.OS.** Lá a página lê a foto num canvas a cada tela.
Aqui não dá: `/storage/...` responde 302 para URL assinada do R2, o redirecionamento
entre origens manda `Origin: null`, o R2 não responde CORS para isso (conferido com
curl) e o canvas sairia sujo. Então a cor é calculada **no envio da foto**, quando o
navegador tem o arquivo, e gravada em `agent_profiles.color` (formato `hsl(H S% L%)`):

- `uploadAgentAvatar` e `useAgentAvatar.setAvatar` → `PATCH /agents/{id}` com `color`
- Meu Guardi → `PATCH /bots/meu` com `cor` (campo novo, só aceita o formato gerado)

As 9 fotos que existiam receberam a cor em 08/12/2026 por script único (Pillow, mesmo
algoritmo), só onde `color` estava vazio. Os outros 21 agentes não têm foto.

**Onde aparece:** `--agent-accent` trocado por mensagem (bolha do canal e da thread já
usavam a variável; a da conversa direta passou a usar quando há cor) e o nome do agente
na cor. Sem cor gravada, tudo fica como antes.
