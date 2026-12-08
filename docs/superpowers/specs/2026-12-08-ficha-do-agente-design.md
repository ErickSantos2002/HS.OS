# Ficha do agente em abas (item 4.6 do cartão 2880)

**Abas** no `AgentDetailPanel` (página cheia e painel lateral de `/agents`), com o
cabeçalho sempre visível:

- **Perfil** — `FichaDoAgente`: descrição, Responsabilidades (até 20, 300 caracteres
  cada), Quando chamar, Quando não chamar (2.000 cada). Edição na própria aba.
- **Atividade** — métricas do dia, uso e custo, sessões, quem conversou, resultados.
- **Configurações** — skills, guardrails, integrações e ferramentas, agendamentos.
- **Arquivos** — só na página cheia: os arquivos do workspace e o log do onboarding do
  líder (a página passa pela prop `arquivos`).

Aba fechada não monta: os cards de uma aba só buscam dados quando ela abre.

**Banco:** `056_ficha_do_agente.sql` — `responsabilidades text[] NOT NULL DEFAULT '{}'`,
`quando_chamar`, `quando_nao_chamar`. Aplicada em produção em 08/12/2026 (aditiva).
`GET /agents/{id}` devolve; `PATCH` aceita (admin), `null` em responsabilidades vira `{}`.

**Ficou de fora (do DN.OS):** histórico de mudanças da ficha, propostas do próprio agente
para a ficha e levar a ficha ao bloco `hsos:roster` dos agentes (para a Nina rotear por
ela). O último toca nos arquivos dos agentes, que têm teto — vale fazer à parte e medir.
