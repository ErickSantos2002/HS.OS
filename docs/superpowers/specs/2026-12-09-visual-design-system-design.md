# HS.OS — tirar a cara da dn.ia: adoção do Design System da Health & Safety

Cartão TaskHS **2889**. Decidido com o Erick em 09/12/2026.

## Contexto

O HS.OS ainda veste o tema "OpenClaw Mission Control — Baseado no Design System
dn.ia" (cabeçalho do `index.css`): azul elétrico `#3D61FF`, Rajdhani nos
títulos (188 `font-display`), vidro (`glass-card` 146, `glass-card-glow` 58,
`glass-input` 43, `backdrop-blur` 117), `aurora-glow` (26) e gradiente no botão
de enviar. Tema escuro por padrão.

A casa tem um design system próprio, publicado no Claude Design — **"Health &
Safety Design System"** (artefato `0c47de76…`, projectId de origem `ef9f35f6…`).
O README dele já lista o HS.OS entre os oito sistemas. DataCoreHS (25/08) e
MarketingHS (22/09) adotaram por cópia fiel dos tokens. O **MarketingHS é o
precedente exato**: também remix da dn.ia, também shadcn + Tailwind 3, também
"Mission Control". Esta spec segue a dele, decisão por decisão, e só diverge
onde o HS.OS é diferente.

Em 09/12 foram mostradas três direções de "cara própria" (Caderno, Mesa,
Console — https://claude.ai/artifact/E3AXnDxsxvVXNnHvTmenyf). O Erick não
escolheu nenhuma, e decidiu separar: **primeiro tirar a cara da dn.ia** (esta
spec); a cara própria fica para depois, se ele decidir.

## Objetivo

O HS.OS com a aparência dos outros sistemas da casa — tokens, fonte, tema,
casca, primitivos e telas — **sem mudar onde nada fica nem o que nada faz**.

## Não-objetivos

- **Não** é redesenho. Layout, fluxo e comportamento de cada tela ficam. As
  direções Caderno/Mesa/Console não entram aqui.
- **Não** mexe no backend.
- **Não** edita o design system. Defeito achado nele vira pergunta ao Erick,
  registrada no `ORIGEM.md`.
- **Não** muda o conteúdo que os agentes geram (artefatos vivos, HTML
  publicado em `/p/:slug`, páginas de relatório): têm o visual deles.

## Antiobjetivos (falhou mesmo que "funcione")

- Uma tela que deixou de fazer algo que fazia.
- Texto que ficou ilegível em um dos dois temas.
- Um quarto azul: qualquer cor de marca que não saia dos tokens.
- O celular pior que hoje (é onde boa parte do pessoal usa).

## Abordagens

- **A — ponte + primitivos locais ajustados (escolhida).** As variáveis do
  shadcn viram aliases dos tokens oficiais; os 50 componentes de `ui/` trocam
  de roupa mantendo API e Radix; as telas migram por área. É o que o
  `adocao.md` manda para sistema com biblioteca própria e o que o MarketingHS fez.
- **B — portar os primitivos do DS e aposentar o shadcn.** Reescreve boa parte
  das telas e troca a acessibilidade pronta do Radix por código novo.
  Descartada.
- **C — só a ponte.** Troca cor e fonte de uma vez, mas deixa vidro, aurora,
  Rajdhani e ~400 cores literais: meia troca, reprovada pelo checklist.
  Descartada como ponto final — vira a Fase 0 de A.
- **D — Design System próprio do HS.OS (fork).** Proposto pelo Erick e
  descartado junto com ele em 09/12: repetiria a história dos "quatro azuis"
  que o DS existe para impedir.

## Decisões

**1 · Fonte da verdade: o artefato oficial, tal como está.** `styles.css` e
`tokens/{colors,typography,spacing,shape,motion,base}.css` copiados byte a
byte para `frontend/src/design-system/`, com SHA-256 no `ORIGEM.md`. Conferir
contra a cópia do MarketingHS: devem ser idênticos.

**2 · Ponte shadcn → tokens**, idêntica à do MarketingHS (Decisão 3 de lá):
`--background`→`--bg-base`, `--card`/`--popover`→`--surface`,
`--muted`/`--secondary`/`--accent`→`--surface-elevated`,
`--primary`/`--ring`→`--action`, `--border`/`--input`→`--border-color`,
`--destructive`→`--color-danger-600`, etc. O `tailwind.config.ts` consome com
`color-mix(... calc(<alpha-value> * 100%) ...)` para manter `bg-primary/10`.
Hoje as variáveis são **tripla HSL** (`231 100% 62%`, lidas como
`hsl(var(--x))`): a troca para cor completa muda também o config — conferir
cada `hsl(var(--…))` escrito à mão nas telas (grep) antes de trocar.

**3 · Tema claro por padrão, escuro por escolha.** Igual ao MarketingHS e ao
que o DS diz ("o claro é o de trabalho"). ⚠️ **Diferença do HS.OS:** hoje o
padrão é **escuro** (`defaultTheme="dark"`, chave `hsos-theme`). Quem **nunca
escolheu** passa a ver o claro; quem escolheu fica com o que escolheu (a chave
só guarda escolha explícita). Entrada no changelog avisando onde se troca.

**4 · Fonte:** Plus Jakarta Sans para tudo; mono do DS para dado de máquina.
Saem Inter, Rajdhani e JetBrains Mono. `font-display` deixa de existir como
fonte diferente — vira peso/tamanho (os 188 usos passam a só `font-semibold`
ou `font-bold` conforme o caso).

**5 · Efeitos da dn.ia saem:** `glass-card*`, `glass-input`, `aurora-glow`,
`btn-send-gradient`, `typing-pill` com glow, `backdrop-blur` fora do fundo de
modal. `glass-card` → card do DS (superfície + borda 1px + raio 12, sem sombra).

**6 · Exceções à regra "nenhuma cor literal no JSX"**, por nome:
- **cor de cada agente** — dado (`agent_profiles.color`, calculada da foto);
  entra por `style`, nunca como classe;
- **conteúdo gerado por agente** — `LiveArtifactViewer`, páginas públicas
  (`PublicArtifactPage`, `PublicLiveArtifactPage`, `WikiHtmlPreviewPage`), o
  contexto que ensina o agente a gerar HTML (`lib/live-artifacts-context.ts`);
- **gráficos e mermaid dentro da resposta** — usam `lib/tema-dos-graficos.ts`,
  que passa a derivar dos tokens; série que ficar indistinguível vira pergunta.

**7 · Migração por área**, não por componente (regra do `adocao.md`).

**8 · Uma branch por fase**, merge na `main` + push ao fim de cada uma; deploy
no fim do dia, como sempre.

## Fases

### Fase 0 — Fundação (nenhuma tela reescrita por dentro)

1. `src/design-system/` com os arquivos oficiais + `ORIGEM.md` (origem, data,
   SHA-256, "não se edita aqui", defeitos conhecidos).
2. `index.css` importa `design-system/styles.css` antes de `@tailwind`; ponte
   (Decisão 2) no `index.css` e no `tailwind.config.ts`.
3. Tema claro por padrão (Decisão 3); script anti-piscada no `index.html`.
4. Fonte (Decisão 4) no `index.css`, `index.html` e config.
5. Limpeza do `index.css` e do `celular/celular.css`: as classes da Decisão 5
   passam a desenhar o equivalente do DS **no mesmo nome**, para as telas não
   quebrarem antes da Fase 2 (ex.: `.glass-card` vira card do DS). Na Fase 2
   os nomes saem das telas.
6. **Guarda visual:** `scripts/guarda-visual.mjs` + `npm run guarda:visual`,
   contando hexadecimal e cor crua do Tailwind por pasta, fora das exceções.
   Nesta fase só mede; o número de partida vai para o registro.

**Pronto quando:** build, `tsc`, vitest e os 10 E2E passam; as telas abrem nos
dois temas sem erro de console (conferido com Playwright, screenshot antes e
depois de Chat, Celular, Agentes, Wiki, Configurações e Login).

### Fase 1 — Casca, login, primitivos e gráficos

- **Casca:** sidebar 256/72 px com item ativo do DS (fundo `--action-tint`,
  texto `--action`, barra de 2 px), topo com logo H&S + "HS.OS"; sem blur.
  Menu "Mais", BottomNav e a casca do celular no mesmo padrão.
- **Login:** card sobre `--bg-base`, logo, botão primário, botão Microsoft.
- **Primitivos** de `components/ui/` usados por alguém (órfãos listados, não
  restilizados): button, card, badge, input/textarea/select/checkbox/switch,
  dialog/alert-dialog/sheet/drawer, table, tabs, tooltip, sonner, progress —
  medidas, estados e cores dos `.d.ts`/`.prompt.md` oficiais.
- **Gráficos e mermaid:** `tema-dos-graficos.ts` a partir dos tokens.

### Fase 2 — As telas, por área

| Grupo | Área |
|---|---|
| G1 | Conversa no computador — `ChatPage`, `components/chat/` |
| G2 | Celular — `src/celular/` |
| G3 | Canais, Pendências, Agenda |
| G4 | Agentes, organograma, ficha, Times, Skills, Sessões |
| G5 | Wiki, Arquivos, Resultados |
| G6 | Configurações, Usuários, Analytics, Monitoramento, novidades, feedback |

**Checklist por tela** (`adocao.md`): nenhuma cor literal fora das exceções;
nenhum `dark:` onde há token; um primário por bloco de decisão; nenhum texto
abaixo de 12 px que carregue informação (hoje: 287 `text-[10px]` e 38
`text-[9px]`); ícone é componente; `focus-visible` com anel de 2 px; nada
animando em laço fora spinner e a gravação de áudio.

**Portão de cada grupo:** guarda zero na área; `tsc`, build, vitest e E2E;
screenshot das telas do grupo nos dois temas; `git diff` só com classe, cor e
componente de apresentação — nenhuma lógica, rota, chamada ou texto de dado.

## Registro

- `CLAUDE.md`: regra "cor sai de token", as exceções, ponteiro ao `ORIGEM.md`.
- `docs/CONTINUAR-AQUI.md`: bloco por fase.
- Changelog: uma entrada por fase que alguém perceba (Fase 0 já muda tudo).

## Riscos

| Risco | Mitigação |
|---|---|
| `hsl(var(--x))` escrito à mão nas telas quebra com a ponte | grep antes; trocar na Fase 0 |
| O pessoal estranha a troca para o claro | changelog diz onde voltar ao escuro |
| Celular piora | E2E e screenshot do celular no portão de toda fase |
| `color-mix` sem suporte | Chrome 111+, Safari 16.2+; interno |

## Deixado ao construtor

Ordem dos commits dentro de cada fase; quais efeitos viram o quê, caso a caso,
desde que caiba no DS; nomes de arquivos novos.
