# CLAUDE.md

Guia para o Claude Code neste repositório. Código, comentários e docs são em **português** — mantenha.

## O que é

**HS.OS** — plataforma interna da Health & Safety para conversar com e administrar agentes de IA
("Mission Control"). O front conversa com agentes que rodam num **OpenClaw Gateway** numa VPS.

É um **remix do `dn.os`** (produto da dn.ia), igual ao TalentHS. Referências a `dn.ia`/`dnos` que
sobraram são dívida de rebrand ou deliberadas — ver [`docs/claude/rebrand.md`](docs/claude/rebrand.md).

**Saída do Supabase: concluída no front.** Auth (JWT próprio), Storage (Cloudflare R2), Realtime
(WebSocket + LISTEN/NOTIFY), as 73 Edge Functions e as ~145 rotas de banco viraram FastAPI +
Postgres próprio. Não acrescente dependência do Supabase. Histórico, placar e o que ainda resta
(`integrations/supabase/`, `_legado/`, `backend/supabase/`):
[`docs/claude/migracao-supabase.md`](docs/claude/migracao-supabase.md) e `docs/ROADMAP.md`.

**Retomando o trabalho? Comece por [`docs/CONTINUAR-AQUI.md`](docs/CONTINUAR-AQUI.md).**

## Estrutura

```
frontend/          React + Vite + TS, shadcn/ui, TanStack Query, PWA
backend/
  app/             API FastAPI (auth, agentes, conversas, canais, gateway, Guardi, Midas...)
  app/gateway/     cliente WebSocket do OpenClaw, config, agentes_config.py
  app/auth/        JWT + login Microsoft (Entra ID)
  migrations/      SQL numerado (000_compat … 059 em 12/2026)
  skills/          skills dos agentes, publicadas no gateway
  tests/           pytest (~170 arquivos)
  supabase/        Edge Functions antigas: referência da portagem, não rodam
docs/              roadmap, deploy, auditorias, specs (docs/superpowers/), docs/claude/
escritoriohs/      config do EscritorioHS (WorkAdventure) — não é código do HS.OS
scripts/           túnel do OpenClaw, publicar skills, utilitários de gateway
vps-gateway/       arquivos do lado da VPS do gateway
docker-compose.yml backend:8002 + frontend:80
```

## Comandos

Frontend (a partir de `frontend/`, gerenciador **npm** — `package-lock.json` é o canônico):

```bash
npm install
npm run dev          # Vite em http://localhost:8080; proxy /api → 8002
npm run build
npm run lint         # ESLint 9 flat config
npm run test         # Vitest (jsdom) — ~140 arquivos de teste em src/**
npx vitest run src/test/novidades.test.ts   # um arquivo
npm run test:e2e     # Playwright, API falsa, Vite na 8091 — ver docs/claude/frontend.md
npm run ponte:ds     # regera src/styles/ponte-ds.css (nunca editar à mão)
npm run guarda:visual
```

Stack completa local: `docker compose up -d --build` na raiz (não há Docker no PC Windows do Erick).

Backend (a partir de `backend/`):

```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env                      # DATABASE_URL, JWT_SECRET, OPENCLAW_*, ...
uvicorn app.main:app --reload --port 8002 # /docs
python -m pytest tests -q                 # ~2.300 testes, pytest puro, sem banco nem gateway
```

- ⚠️ **`pytest` está só no `requirements-dev.txt`** (o `Dockerfile` copia só o `requirements.txt`).
  Sintoma de esquecer: `No module named pytest`.
- **Versões travadas**: `backend/requirements.lock` diz a versão exata de cada pacote. Pacote novo entra
  no `requirements.txt` **e** no `.lock` (há teste).
- **CI** (`.github/workflows/ci.yml`): a cada push roda pytest, tipos, teto do lint, vitest, build e E2E.
  Não publica nada. `npm run lint:teto` tem teto de erros herdados, que só desce.
- Rode a suíte do backend antes de mexer nele. Os testes têm docstring explicando **o que custou**
  o defeito que trancam — mantenha o padrão.
- **Porta 8002** (8000/8001 são de TaskHS/GestorHS no compose). O proxy `/api` do Vite aponta para ela.
- Gateway em dev exige túnel para a VPS do OpenClaw na porta 18789: `ssh hs-gateway` já abre
  (sem túnel: `Connection refused`). Em produção é o serviço `openclaw-tunnel` criado por
  `scripts/tunel-openclaw.sh` — só conexão pelo loopback do gateway recebe scopes de operador.
- Login: conta de admin do Erick (`erick.santos@healthsafetytech.com`). **Senha não fica aqui** —
  o repositório é público. Peça a ele.

## Deploy

EasyPanel na VPS `ssh hs-apps`, Docker Swarm. **Push na `main` NÃO dispara deploy** — é manual
pelo EasyPanel. Detalhes (túnel, R2, push VAPID, backup): [`docs/DEPLOY.md`](docs/DEPLOY.md).

| ambiente | serviços |
|---|---|
| produção (projeto `erick`) | `erick_hsos-api`, `erick_hsos-sistema`, `erick_hsos-banco` |
| homologação (`erick-homo`) | `erick-homo_hsos-api`, `erick-homo_hsos-sistema`, `erick-homo_hsos-banco` |

Passos de produção são separados do deploy de código: **migração, R2, gateway e skills** não sobem
sozinhos.

## Banco

Postgres próprio (`erick_hsos-banco`), SQL puro em `backend/migrations/` (não é Alembic). Regra da
casa: **dado se altera pela API** (helper `apis.py`, ver CLAUDE.md global); banco direto só para
estrutura.

- ⚠️ **Nada aplica migração sozinho. Deploy sobe código, não schema.** Em 09/2026 o chat ficou duas
  semanas quebrado por uma coluna (`016_seq_depois`) nunca criada em produção. Confira contra o
  banco, não contra a pasta.
- Aplicar exige superusuário (o `hsos_app` não tem `CREATE`): script `~/aplicar-hsos-NNN.py` com
  `bancos.conectar(..., perfil="admin")`, rodado com o Python do venv de `~/projetos/bancos`, e que
  **confere o efeito** ao final. O Claude nunca lê o `admin.toml`.
- **Não edite o `001_initial_schema.sql`** (gerado); mudança de schema vai numa migração nova.
- Detalhe, RLS (`SET LOCAL app.current_user_id`) e o incidente:
  [`docs/claude/banco-e-migracoes.md`](docs/claude/banco-e-migracoes.md).

## Integrações

- **OpenClaw Gateway**: WebSocket JSON-RPC (não REST), cliente em `backend/app/gateway/client.py`.
  ⚠️ Não sonde método de **escrita** do gateway sem combinar antes (já quebrou o modelo da `nina`).
  Ver [`docs/claude/gateway-protocolo.md`](docs/claude/gateway-protocolo.md).
- **Login Microsoft** (Entra ID), sem criar conta no primeiro acesso —
  [`docs/claude/acesso-e-autorizacao.md`](docs/claude/acesso-e-autorizacao.md).
- **Sistemas da HS** usados pelos agentes/Guardi: TaskHS, ChamadosHS, DataCore, DocsHS, GestorHS,
  HSGrowth, TalentHS (URLs em `backend/.env.example`; código em `backend/app/*_consultas.py`,
  `chamadoshs.py`, `agente_token.py`) — ver [`docs/claude/guardi.md`](docs/claude/guardi.md).
- **Cloudflare R2** para arquivos (`app/armazenamento.py`); **EscritorioHS** (WorkAdventure) —
  [`docs/claude/escritoriohs.md`](docs/claude/escritoriohs.md).

## Onde mora o detalhe — `docs/claude/`

**Antes de mexer na área, leia o arquivo.** Armadilha nova vai no arquivo da área, não aqui.

| arquivo | ler antes de mexer em |
|---|---|
| [`gateway-protocolo.md`](docs/claude/gateway-protocolo.md) | cliente do gateway, scopes, `chat.send`, `agents.*`, `config.patch`, resolução de config (`.env` × `vps_config`) |
| [`gateway-operacao.md`](docs/claude/gateway-operacao.md) | `llm.py`/provedores e catálogo, `sessions_send`/`agentToAgent`, `deny`/`alsoAllow` de MCP, vigia e compactação de sessão, reset diário, `cron.*`, guardião de crons e briefings, janela útil, `models.json`, upgrade 2026.10.34 |
| [`agentes-arquivos-e-skills.md`](docs/claude/agentes-arquivos-e-skills.md) | `AGENTS.md`/`SOUL.md`/... dos agentes (tetos, truncamento silencioso), skills e publicação |
| [`chat.md`](docs/claude/chat.md) | `chat-sender.ts`, `/reply`/`/recuperar`, `chat.history` (corte de 8.000 e `seq_depois`), flag `real_stop` |
| [`conversas.md`](docs/claude/conversas.md) | celular (`frontend/src/celular/`), push, coletor de respostas, conversa pessoal, anteriores, vistos, não lida |
| [`guardi.md`](docs/claude/guardi.md) | bots pessoais (Guardi): criação, ferramentas, e-mail, token de agente, sistemas internos, internet, Capacidade, agenda/lembretes, varredura |
| [`midas-e-relatorios.md`](docs/claude/midas-e-relatorios.md) | `midas`, `hsos-relatorios`, `publicar_pagina`, `compradores_produto`, régua de venda, Open Finance |
| [`anexos-e-voz.md`](docs/claude/anexos-e-voz.md) | R2, `anexos`, `ler_anexo`/`enviar_arquivo`, `relatorio_ponto`, resumo em áudio |
| [`acesso-e-autorizacao.md`](docs/claude/acesso-e-autorizacao.md) | papéis, `exige_papel`, `/agents` só admin, `app_settings` global, troca de senha, login Microsoft |
| [`frontend.md`](docs/claude/frontend.md) | rotas e páginas vivas, estado/persistência, PWA, E2E Playwright, design system |
| [`erros-e-diagnostico.md`](docs/claude/erros-e-diagnostico.md) | "Não foi possível falar com o servidor", 500 sem CORS, `erros.py` |
| [`banco-e-migracoes.md`](docs/claude/banco-e-migracoes.md) | migrações, RLS, aplicar em produção |
| [`migracao-supabase.md`](docs/claude/migracao-supabase.md) | o que restou do Supabase, Realtime (`Hub.publicar`, `/ws`), arquivos gerados |
| [`config-compartilhada.md`](docs/claude/config-compartilhada.md) | config lida por dois sistemas (`TRIMESTRE_APURACAO`), régua de negócio |
| [`rebrand.md`](docs/claude/rebrand.md) | o que ainda diz `dnos` e por quê, resolução do agente líder |
| [`estudio.md`](docs/claude/estudio.md) | `estudio-video/`, `frontend/src/lib/video/`, VPS de vídeo (`ssh hs-video`), instalação e medidas |
| [`escritoriohs.md`](docs/claude/escritoriohs.md) | `escritoriohs/`, firewall do hPanel, Coturn |

## Armadilhas que valem para qualquer mexida

- **"Não foi possível falar com o servidor" não é rede**: cobre status 0 **e** ≥502. Primeiro passo é
  o status real no F12 → Network. Todo 500 sai com `detail` + referência de 8 caracteres.
- **Gateway primeiro, banco depois** em escrita que toca as duas pontas (`PATCH /agents/{id}` aborta
  com 502 se o gateway recusar). Campos só do banco seguem editáveis com o gateway fora.
- **`chat.send` sempre com `agentId` explícito** e `sessionKey` composta `agent:<id>:<sufixo>`; sem
  `agentId` vai para o agente padrão (`nina`) sem aviso.
- **Erro de conexão logo após `config.patch` não quer dizer que não gravou** — releia a config.
  Só `_aplicar_patch` em `backend/app/routers/llm.py` deveria chamar `config.patch`.
- **Arquivo de contexto do agente acima do teto é truncado em silêncio** e a edição vale no turno
  seguinte em toda sessão. Meça antes; confira perguntando ao agente, não relendo o arquivo.
- **Skill publicada não é skill usada**: precisa de ponteiro curto no `AGENTS.md`.
- **Esconder no menu não é fechar**: quem protege rota é `exige_papel`. Papel é acesso, não
  hierarquia (o CEO é `colaborador`).
- **`Hub.publicar(topico, tipo, dados)` é síncrono e tem três argumentos.**
- **Rota que só o usuário final exercita é bomba-relógio** — confira o efeito ao vivo, não só o log.
- **A maioria de `frontend/src/pages/` foi absorvida por outras telas**; descubra as vivas pelo
  comando em `docs/claude/frontend.md`, não por grep do nome.
- **Fato organizacional que um agente precisa saber tem que estar escrito** nos arquivos dele.
- **Régua de negócio**: o sistema de origem manda; não invente — `~/projetos/relatorios-hsgrowth/`,
  `~/projetos/extracao-consultoria/DESIGN.md`.

## Convenções

- **Changelog obrigatório**: toda mudança perceptível ganha entrada **no topo** de
  `frontend/src/data/changelog.ts` (`version`, `date` ISO, `changes` `novidade`|`melhoria`|`correcao`),
  escrita para quem usa. Semver: correção → patch, novidade/melhoria → minor. A versão exibida sai de
  `CHANGELOG[0]`; o "O que há de novo?" abre sozinho uma vez por versão (`lib/novidades.ts`).
- **Git**: equipe pequena — commit e push direto na `main`, sem branch nem PR.
- Alias `@/` → `frontend/src/` (em `vite.config.ts` e `vitest.config.ts`; replique se criar outro config).
- UI: shadcn/ui em `frontend/src/components/ui/`; componentes de feature em pastas por domínio.
  Lógica sem React em `src/lib/`, com React em `src/hooks/` (prefira kebab-case).
- **Cor sai de token** do Design System da H&S (`frontend/src/design-system/`, cópia verbatim; o
  teste reprova edição). Ver `docs/claude/frontend.md`.
- Toasts: `sonner` nos arquivos novos.
- PWA com `registerType: "prompt"` — **não troque para `autoUpdate`** (recarregava no meio do clique).
- Não editar à mão: `frontend/src/integrations/supabase/types.ts`, `src/styles/ponte-ds.css`,
  `backend/migrations/001_initial_schema.sql`, o mapa gerado do `escritoriohs/mapa/`.

## Outros documentos

| arquivo | conteúdo |
|---|---|
| `docs/ROADMAP.md` | plano da migração, lotes e placar |
| `docs/DEPLOY.md` | deploy no EasyPanel, túnel, R2, push, backup |
| `docs/riscos-e-plano-de-emergencia.md` | "se X cair": roteiro por queda. Ler antes de mexer em backup, túnel ou VPS |
| `docs/AUDITORIA-ESTABILIDADE-2026-07-16.md` | achados A1–A19, B1–B10 do caminho do chat |
| `docs/RESUMO-CONSOLIDACAO-2026-07-18.md`, `docs/RESUMO-TECNICO-PARA-LIA-2026-07-18.md` | o que foi corrigido na consolidação; contratos com o lado do gateway |
| `docs/REMIX_SECRETS.md` | nomes das env das Edge Functions (a chave do LLM fica no OpenClaw) |
| `docs/DECISAO-RECONCILIADOR.md`, `docs/PLANO-RECONCILIADOR.md` | por que a `turn-reconciler` não foi portada |
| `docs/ESCRITORIOHS-CONTINUAR.md` | estado do EscritorioHS |
| `docs/superpowers/` | specs e planos por feature |
| `.lovable/plan.md`, `.lovable/remix-audit.md` | origem Lovable |
