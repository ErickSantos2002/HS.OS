# Frontend — rotas, estado, PWA, testes E2E e design system

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

## Estado e persistência

- **`app_settings` (tabela) substituiu o `localStorage` para configuração** — ver `frontend/src/lib/app-settings.ts`,
  com cache em memória. As exceções deliberadas ainda em `localStorage`: as feature flags acima e o cache
  de branding (`dnos-branding-cache`).
- Dados de servidor: **TanStack Query**, um `QueryClient` global em `frontend/src/App.tsx`.
- Contextos React são poucos e específicos: `AuthProvider` (`frontend/src/components/AuthGuard.tsx`),
  `FileSystemProvider`, `ThemeProvider`.

## Roteamento

Todas as rotas ficam em `frontend/src/App.tsx`, em `<Routes>` aninhados. Quatro categorias:

1. **Públicas** — `/login`, `/reset-password`, `/artifact/:id`, `/p/:slug`, `/wiki-html-preview`
2. **`/warroom`** (tela cheia para TV) — fora do `ProtectedRoute`; quem autoriza é `GET /warroom/feed`
3. **Autenticadas com `AppLayout`** — todo o resto (o `/setup` e o `OnboardingGate` foram aposentados;
   ver `src/_legado/setup/`)
4. **Redirects legados** — `/dnos`, `/mission-control`, `/users`, `/documentation` caem em abas de `/settings`

`/` redireciona para `/chat`.

⚠️ **A maioria dos arquivos em `frontend/src/pages/` NÃO é tela em uso.** Só onze estão roteadas; o
resto foi absorvido por outras telas e sobrou como arquivo. `ProfilePage` é o caso exemplar: virou
aba da `SettingsPage`, que serve `/settings` **e** `/profile`, e o nome só aparece num comentário do
`App.tsx`. Em 07/08/2026 isso custou um commit inteiro — religuei a `ProfilePage` morta e deixei a
`SettingsPage` viva chamando `supabase.auth.updateUser`, ou seja, com "trocar senha" quebrado.

Grep pelo nome do componente **não serve** (casa com import e comentário).

⚠️ **E a conferência que este arquivo recomendava também não servia.** Ela era:

```bash
grep -oP '<Route[^>]*element=\{<\K[A-Za-z]+' frontend/src/App.tsx | sort -u   # ERRADO
```

Só casa `element={<X />}` numa linha. As rotas de verdade são multilinha, com o
componente aninhado dentro de `<ProtectedRoute>` e `<AppLayout>` — o comando
devolvia **11** de 21 páginas vivas. Usado para decidir se uma página está morta,
ele erra para o lado pior: faz página em uso parecer órfã, que é o inverso do
acidente da `ProfilePage` que ele foi escrito para evitar.

A que funciona olha o JSX renderizado, não a linha do `<Route>`:

```bash
# páginas vivas: renderizadas em App.tsx e existentes em pages/
grep -oP '<\K[A-Z][A-Za-z]*(?=\s*/>)' frontend/src/App.tsx | sort -u \
  | while read n; do [ -f "frontend/src/pages/$n.tsx" ] && echo "$n"; done
```

**Em 09/12/2026: 26 páginas em `pages/`, 23 vivas** (em 21/12/2026 são 28 arquivos e o comando acima devolve 23 — rode de novo antes de apagar qualquer uma) — as outras três são abas da
`SettingsPage` (`DocumentationPage`, `MissionControlDossierPage`, `UsersPage`). As
quatro mortas (`ChannelsPage`, `DashboardPage`, `Index` e a `ProfilePage` do
acidente) foram apagadas no item 5.2 do cartão 2880; `TasksPage`, `AutomacoesPage`
e `ClawHubPage` saíram no 5.1 (Tasks, Automações, Arenas e ClawHub aposentadas,
com os routers `tarefas`, `automacoes`, `arenas` e `broadcast`). Tudo no histórico do git.

## PWA

`vite-plugin-pwa` com `registerType: "prompt"` e `strategies: "injectManifest"` (service worker em
`frontend/src/sw.ts`). **Não troque para `autoUpdate`** — o comentário no `frontend/vite.config.ts` documenta o motivo:
no modo autoUpdate a lib recarrega a página sozinha, e como há checagem de update a cada
`visibilitychange`, voltar para a aba depois de um deploy recarregava o app no meio de um clique.

O manifest é o arquivo estático `frontend/public/manifest.json`. Até 03/11/2026 o `<link>` era
reescrito em runtime; não é mais — `applyManifest()` em `frontend/src/hooks/use-branding.ts` só
cuida do `apple-touch-icon` e do `theme-color`.

Versão de build: `frontend/vite.config.ts` injeta `__APP_VERSION__` e `__APP_BUILD_DATE__` a partir do SHA do git
no momento do build. `use-version-check` compara e avisa o usuário quando há versão nova.

## E2E com Playwright

**E2E com Playwright (desde 09/12/2026, item 5.4):** `npm run test:e2e` a partir de `frontend/`.
Os testes ficam em `frontend/e2e/`, o Vite sobe sozinho na porta **8091** e a API é **falsa**
(`e2e/apoio.ts`, por `page.route`): roda sem backend, sem banco e sem gateway — e não toca
produção, para onde o `.env` local aponta. Rota que a tela precisa com forma certa entra no
`respostas` do teste; o resto devolve `[]`/`{}` — e as rotas que **toda** tela pede
(branding, `/agents`, lembretes, feedback) já têm forma certa em `GLOBAIS`, porque o
`[]` nelas derruba a aplicação inteira. Roda no **Google Chrome da máquina**
(`channel: "chrome"`): o download do Chromium do Playwright travou ~2h na extração no
Fedora, que não é SO suportado. ⚠️ O "O que há de novo?" abre sozinho a cada versão e
esconde a tela atrás dele — o `logado()` marca a versão como vista; teste novo que não
use o `logado()` precisa fazer o mesmo.

## Cor sai de token (design system)

- **Cor sai de token (desde 09/12/2026, cartão 2889).** O visual segue o Design
  System da H&S, copiado verbatim em `frontend/src/design-system/` (ver
  `ORIGEM.md`; o teste reprova qualquer byte editado). As variáveis do shadcn
  (`--primary`, `--card`…) são **geradas** por `npm run ponte:ds` em
  `src/styles/ponte-ds.css`, em tripla HSL para os `hsl(var(--x) / alfa)`
  seguirem valendo — nunca edite à mão. ⚠️ A cor da tabela `branding` **não**
  vira mais `--primary` (atropelava a ponte nos dois temas); vale só para o
  `theme-color`. Exceções à regra: cor do agente, conteúdo gerado por agente e
  gráficos. `npm run guarda:visual` mede cor fora de token — partida: **503**;
  área migrada tem de baixar o número. Spec e fases em
  `docs/superpowers/specs/2026-12-09-visual-design-system-design.md`.
- **`text-success`/`warning`/`info`/`destructive` não são a cor cheia**: o `textColor` do
  `tailwind.config.ts` aponta para `--on-tint-*`, o tom legível de cada tema. Fundo e borda
  (`bg-*`, `border-*`) seguem na cor cheia. Ícone sobre fundo cheio usa `*-foreground`.
- **Classe tirada de um painel pode ser a que o `celular.css` procura** (`.painel-embutido >
  .cabecalho-do-painel`): sem ela o celular mostra dois cabeçalhos. Teste em
  `src/test/painel-embutido-no-celular.test.ts`.

## Base de Conhecimento: a lixeira (#2888)

Excluir documento ou espaço copia os documentos para `wiki_lixeira` (migração
`062`) na mesma transação do `DELETE`, e a rota `/wiki/lixeira` restaura por 30
dias com o **mesmo id** (link antigo volta a abrir); o espaço é recriado se
sumiu. É tabela à parte de propósito: TV, guardião de briefings e ferramentas
dos agentes leem `wiki_documents` sem precisar filtrar. Vê e restaura quem
apagou, quem criou e o administrador. ⚠️ Sem a `062`, excluir responde 503.
