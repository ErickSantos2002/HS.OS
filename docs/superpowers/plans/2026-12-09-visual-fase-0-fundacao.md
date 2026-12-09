# Visual — Fase 0 (Fundação) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O HS.OS inteiro passa a vestir os tokens do Design System da H&S (cor, fonte, tema claro por padrão), sem reescrever nenhuma tela por dentro.

**Architecture:** Tokens oficiais copiados verbatim para `src/design-system/`. Um gerador (`scripts/ponte-ds.mjs`) lê `tokens/colors.css` e escreve `src/styles/ponte-ds.css` com as variáveis do shadcn **no formato de hoje (tripla HSL)** — assim os ~220 `hsl(var(--x))` escritos à mão continuam valendo. Os efeitos da dn.ia mudam de desenho mantendo o nome da classe.

**Tech Stack:** React 18, Vite, Tailwind 3.4, shadcn/Radix, next-themes, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-visual-design-system-design.md`

## Global Constraints

- Arquivos de `src/design-system/` são cópia byte a byte do artefato `0c47de76-844c-4884-a7e3-8763b77e3ead` (Health & Safety Design System), versão `1796299437-945b`. Nunca editados.
- Nenhum hexadecimal novo escrito à mão fora de `src/design-system/`; valor de cor sai do gerador.
- Nenhuma tela muda de lógica, rota, chamada de API ou texto de dado.
- Primária de ação: `--action` (`#1A71A8` claro, `#47A6E1` escuro). Marca: `--brand-surface` (`#1F89CA`).
- Fonte: Plus Jakarta Sans; mono do DS. Saem Inter, Rajdhani e JetBrains Mono.
- Tema padrão `light`; chave `hsos-theme`; `enableSystem` continua.
- Saída longa (screenshots) em `~/projetos/hsos-visual/trabalho/` — o `/tmp` some no desligamento.

## Review Focus

- Variável usada com alfa (`hsl(var(--primary) / 0.2)`) — continua funcionando porque a ponte emite tripla, não hex. Teste: o gerador nunca emite `#` nem `rgb(`.
- Token que resolve para cor com transparência (`--action-tint` no escuro é `rgb(... / 0.15)`) mapeado numa variável do shadcn — vira tripla errada. Teste: o gerador lança erro ao encontrar alfa.
- Quem já escolheu escuro em `hsos-theme` continua no escuro após a troca do padrão. Teste E2E.
- Celular (`celular.css`) com cor própria que não passa pela ponte. Verificação: guarda visual mede `src/celular` e screenshot do celular nos dois temas.
- Texto em `--muted-foreground` sobre `--muted` abaixo de 4,5:1 no escuro. Verificação: o teste da ponte confere contraste desse par nos dois temas e registra no `ORIGEM.md` se o DS oficial falhar (não corrige).

---

### Task 1: Retratos "antes"

**Files:**
- Create: `frontend/e2e/retratos.spec.ts`

**Interfaces:**
- Produces: `npx playwright test e2e/retratos.spec.ts` grava PNG em `$RETRATOS_DIR/<rotulo>-<tema>.png`; sem `RETRATOS_DIR` o teste é pulado (`test.skip`), para não rodar no `npm run test:e2e`.

- [ ] **Step 1:** Escrever o spec usando `logado()` de `e2e/apoio.ts` (ADMIN), para as rotas `/chat`, `/agents`, `/base-de-conhecimento`, `/settings?tab=profile`, `/login` (deslogado) e `/chat` em viewport 390×844 (celular). Tema por `localStorage.setItem("hsos-theme", "light"|"dark")` no `addInitScript`. `page.screenshot({ fullPage: false })`.
- [ ] **Step 2:** Rodar `RETRATOS_DIR=~/projetos/hsos-visual/trabalho/antes npx playwright test e2e/retratos.spec.ts` — Expected: 12 PNG gravados.
- [ ] **Step 3:** Commit `test(e2e): retratos das telas para comparar o visual`.

### Task 2: Tokens oficiais no repositório

**Files:**
- Create: `frontend/src/design-system/styles.css`, `frontend/src/design-system/tokens/{colors,typography,spacing,shape,motion,base}.css`, `frontend/src/design-system/ORIGEM.md`
- Test: `frontend/src/test/design-system-origem.test.ts`

- [ ] **Step 1:** Copiar os 7 arquivos do artefato (`read_file` com `paths`, salvar sem reformatar). Conferir `sha256sum` contra `~/github/MarketingHS/frontend/src/design-system/` — devem bater; divergência vira nota no `ORIGEM.md`.
- [ ] **Step 2:** `ORIGEM.md` no molde do MarketingHS: artefato, versão, data, tabela `arquivo | sha256`, regra "não se edita aqui", e "defeitos conhecidos" (vazio por ora).
- [ ] **Step 3: Teste** `os arquivos do design system batem com o ORIGEM.md`: lê a tabela do `ORIGEM.md`, calcula SHA-256 de cada arquivo (`node:crypto`), `expect(calculado).toBe(registrado)` para os 7.
- [ ] **Step 4:** `npx vitest run src/test/design-system-origem.test.ts` — PASS.
- [ ] **Step 5:** Commit `feat(visual): tokens do Design System da H&S, cópia fiel`.

### Task 3: Ponte shadcn → tokens

**Files:**
- Create: `frontend/scripts/ponte-ds.mjs`, `frontend/src/styles/ponte-ds.css` (gerado)
- Modify: `frontend/src/index.css` (blocos `:root` e `.dark`, linhas ~14–180), `frontend/tailwind.config.ts` (`colors.blue`, `colors.red`), `frontend/package.json` (script `ponte:ds`)
- Test: `frontend/src/test/ponte-ds.test.ts`

**Interfaces:**
- Produces: `export function gerarPonte(colorsCss: string): string` e `export const MAPA: Record<string, string>` (variável shadcn sem `--` → token sem `--`) em `scripts/ponte-ds.mjs`; `node scripts/ponte-ds.mjs` escreve `src/styles/ponte-ds.css`.

`MAPA` (o mesmo nome de token vale para os dois temas; o gerador resolve no `:root` e no `.dark`):

| variáveis | token |
|---|---|
| background | bg-base |
| foreground, card-foreground, popover-foreground, sidebar-foreground | text-body |
| card, popover, sidebar-background | surface |
| secondary, muted, accent, sidebar-accent, agent-indicator-surface | surface-elevated |
| secondary-foreground, accent-foreground, sidebar-accent-foreground | text-heading |
| muted-foreground | text-muted |
| primary, ring, sidebar-primary, sidebar-ring, agent-indicator-base | action |
| primary-foreground, sidebar-primary-foreground, destructive-foreground, success-foreground, info-foreground, agent-indicator-light | color-white |
| border, input, sidebar-border, agent-indicator-border, agent-indicator-surface-border | border-color |
| destructive, chart-5 | color-danger-600 |
| success | color-success-600 |
| warning, chart-3 | color-warning-500 |
| warning-foreground | color-slate-900 |
| info, chart-4 | color-info-600 |
| brand-primary, brand-accent, chart-1 | brand-surface |
| agent-accent, chart-2 | color-success-500 |
| agent-indicator-glow | color-primary-300 |

`--glass-bg` e `--glass-border` saem do `index.css` (a Task 5 deixa de usá-las).

- [ ] **Step 1: Testes** em `ponte-ds.test.ts`:
  - `a ponte gerada está em dia`: `gerarPonte(colors.css)` === conteúdo de `src/styles/ponte-ds.css`.
  - `primary no claro é o azul de ação`: no bloco `:root` gerado, `--primary: 203 73% 38%;` (HSL de `#1A71A8`, arredondado a inteiro).
  - `primary no escuro é o azul claro`: no `.dark`, `--primary` = HSL de `#47A6E1`.
  - `nunca emite hex nem rgb`: saída sem `#` e sem `rgb(` nos valores.
  - `token com alfa lança`: `gerarPonte` com um `colors.css` mínimo em que `--action: rgb(1 2 3 / 0.5)` → `toThrow(/alfa/)`.
  - `toda variável do MAPA aparece nos dois temas`.
  - `muted-foreground sobre muted passa 4,5:1 no claro` (contraste WCAG calculado das triplas); no escuro, se falhar, o teste espera a nota no `ORIGEM.md` (`expect(origem).toMatch(/text-muted/)`), não um passe.
- [ ] **Step 2:** `npx vitest run src/test/ponte-ds.test.ts` — FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `gerarPonte`: parse dos blocos `:root {}` e `.dark {}` do `colors.css`; resolver `var(--x)` recursivamente (`.dark` herda do `:root`); hex → HSL inteiro `H S% L%`; emitir `:root { … }` e `.dark { … }` com cabeçalho "gerado por scripts/ponte-ds.mjs — não editar". `--radius: 0.5rem` (8 px, controle do DS) vai no `:root`.
- [ ] **Step 4:** `npm run ponte:ds`; no `index.css`, apagar as variáveis de cor dos blocos `:root`/`.dark` (mantendo o que não é cor) e importar, no topo, `./design-system/styles.css` e `./styles/ponte-ds.css` antes de `@tailwind base`. No `tailwind.config.ts`: `blue` passa a ser a rampa `--color-primary-50…900` via `color-mix(in srgb, var(--color-primary-N) calc(<alpha-value> * 100%), transparent)`; o `red` sobrescrito sai (volta o do Tailwind, igual ao `--color-danger` do DS).
- [ ] **Step 5:** `npx vitest run` (suite toda) e `npm run build` — PASS.
- [ ] **Step 6:** Commit `feat(visual): ponte do shadcn para os tokens da H&S`.

### Task 4: Fonte e tema padrão

**Files:**
- Modify: `frontend/src/index.css` (linha 1 `@import` do Google Fonts; `font-family: Rajdhani` ~197; `JetBrains Mono` ~609), `frontend/tailwind.config.ts` (`fontFamily`), `frontend/src/components/theme-provider.tsx`, `frontend/index.html` (`theme-color`)
- Test: `frontend/e2e/tema-e-fonte.spec.ts`

- [ ] **Step 1: Testes E2E** (com `logado(page, ADMIN)`):
  - `sem escolha salva, abre no claro`: `html` sem classe `dark`.
  - `quem escolheu escuro continua no escuro`: `localStorage hsos-theme=dark` → `html.dark`.
  - `o corpo usa Plus Jakarta Sans`: `getComputedStyle(document.body).fontFamily` contém `Plus Jakarta Sans`.
  - `título não usa Rajdhani`: nenhum elemento com `font-display` tem `Rajdhani` no `fontFamily` computado.
- [ ] **Step 2:** `npx playwright test e2e/tema-e-fonte.spec.ts` — FAIL nos quatro.
- [ ] **Step 3:** `fontFamily`: `sans` e `display` = `["var(--font-sans)"]`, `mono` = `["var(--font-mono)"]`; tirar o `@import` de fontes do `index.css` (a `typography.css` do DS já importa Plus Jakarta); trocar `Rajdhani`/`JetBrains Mono` escritos no CSS por `var(--font-sans)`/`var(--font-mono)`. `defaultTheme="light"` e o comentário do provider atualizado. `theme-color` = valor de `--brand-surface`.
- [ ] **Step 4:** Rodar o spec — PASS; `npm run test:e2e` inteiro — PASS.
- [ ] **Step 5:** Commit `feat(visual): Plus Jakarta Sans e tema claro por padrão`.

### Task 5: Efeitos da dn.ia redesenhados no mesmo nome

**Files:**
- Modify: `frontend/src/index.css` (`.glass-card`, `.glass-card:hover`, `.glass-card-glow*`, `.aurora-glow`, `.glass-input`, `.btn-send-gradient`, `.typing-pill`, `.agent-working-pulse`, `.agent-list-*`, `.msg-highlight`, `.animate-shimmer`, cabeçalho "Mission Control"), `frontend/src/celular/celular.css`

Regras de destino (fundamentos do DS):
- `.glass-card`, `.glass-card-glow` → `background: hsl(var(--card)); border: 1px solid hsl(var(--border)); border-radius: var(--radius-xl); backdrop-filter: none; box-shadow: none`; hover só troca a borda para `hsl(var(--primary))`, e só onde já havia hover.
- `.glass-card-glow-effect`, `.aurora-glow` → `display: none`.
- `.glass-input` → superfície + borda `--border-strong`, raio `var(--radius-lg)`, foco anel 2 px `--focus-ring` só em `:focus-visible`.
- `.btn-send-gradient` → fundo `hsl(var(--primary))`, hover `--action-hover`, sem gradiente nem sombra.
- Animação em laço: só spinner e a gravação de áudio (`.gravacao-bola`) ficam; brilho/pulso de "trabalhando" vira estático.
- `backdrop-filter`: só no fundo de modal/overlay; no resto, `none`.

- [ ] **Step 1:** `grep -nE "backdrop-filter|box-shadow: 0 0|linear-gradient|Mission Control|dn\.ia" src/index.css src/celular/celular.css` — anotar a contagem de partida.
- [ ] **Step 2:** Aplicar as regras; cabeçalho do `index.css` passa a dizer "Design System da Health & Safety — ver src/design-system/ORIGEM.md".
- [ ] **Step 3:** Repetir o grep — Expected: `backdrop-filter` só em overlay; zero `Mission Control`/`dn.ia`; zero `linear-gradient` fora de `.animate-shimmer` (esqueleto de carregamento, permitido).
- [ ] **Step 4:** `npm run build`, `npx vitest run`, `npm run test:e2e` — PASS.
- [ ] **Step 5:** Commit `feat(visual): vidro, aurora e brilho da dn.ia viram superfície do DS`.

### Task 6: Guarda visual

**Files:**
- Create: `frontend/scripts/guarda-visual.mjs`
- Modify: `frontend/package.json` (script `guarda:visual`)
- Test: `frontend/src/test/guarda-visual.test.ts`

**Interfaces:**
- Produces: `export function contarCores(texto: string): number` e `export const EXCECOES: string[]` (caminhos relativos a `src/`: `design-system/`, `styles/ponte-ds.css`, `components/LiveArtifactViewer.tsx`, `pages/PublicArtifactPage.tsx`, `pages/PublicLiveArtifactPage.tsx`, `pages/WikiHtmlPreviewPage.tsx`, `lib/live-artifacts-context.ts`, `lib/tema-dos-graficos.ts`, `lib/cor-do-agente.ts`, `test/`). CLI imprime `contagem  pasta` por pasta de `src/`, ordenado, e o total.

- [ ] **Step 1: Testes:** `contarCores("#1a71a8 #fff")` → 2; `contarCores("bg-red-500 text-slate-400")` → 2; `contarCores("bg-primary text-muted-foreground")` → 0; `contarCores("hsl(var(--primary))")` → 0; `contarCores("id=#123")`… → 0 (hex de 3 só conta seguido de fim de palavra e precedido de espaço, aspas, `(` ou `:`).
- [ ] **Step 2:** Rodar — FAIL.
- [ ] **Step 3:** Implementar; regex de cor crua do Tailwind com a lista de paletas `red|green|blue|amber|yellow|emerald|violet|purple|orange|sky|rose|zinc|slate|gray|indigo|teal|cyan|pink|lime|fuchsia|neutral|stone` e prefixos `bg|text|border|from|to|via|ring|fill|stroke|outline|decoration|divide|shadow`.
- [ ] **Step 4:** Rodar — PASS; `npm run guarda:visual` — anotar o total de partida.
- [ ] **Step 5:** Commit `feat(visual): guarda que mede cor fora de token`.

### Task 7: Retratos "depois", registro e entrega

**Files:**
- Modify: `frontend/src/data/changelog.ts`, `CLAUDE.md` (seção Convenções), `docs/CONTINUAR-AQUI.md`, `frontend/src/design-system/ORIGEM.md` (defeitos achados)

- [ ] **Step 1:** `RETRATOS_DIR=~/projetos/hsos-visual/trabalho/depois npx playwright test e2e/retratos.spec.ts`; abrir cada par antes/depois (Read nos PNG) e anotar em `~/projetos/hsos-visual/trabalho/conferencia.md` o que quebrou. Texto ilegível, tela em branco ou erro de console = corrigir antes de seguir.
- [ ] **Step 2:** Changelog no topo, versão **2.45.0**, `melhoria`, para quem usa: o HS.OS agora tem a cara dos outros sistemas da Health & Safety (azul, letra e cores da casa), abre no tema claro, e quem prefere o escuro troca pelo botão de tema (`ThemeToggle`) ou em Configurações (conferir o rótulo exato na tela) — quem já tinha escolhido o escuro continua nele.
- [ ] **Step 3:** `CLAUDE.md`: regra "cor sai de token" — variáveis do shadcn são geradas (`npm run ponte:ds`), nunca editadas; exceções da Decisão 6; ponteiro ao `ORIGEM.md`; número de partida do guarda. `CONTINUAR-AQUI`: Fase 0 feita, Fase 1 a seguir.
- [ ] **Step 4:** `npx tsc --noEmit -p tsconfig.app.json && npx vitest run && npm run build && npm run test:e2e` — tudo PASS.
- [ ] **Step 5:** Commit, merge `--no-ff` na `main`, push (deploy é do fim do dia).
