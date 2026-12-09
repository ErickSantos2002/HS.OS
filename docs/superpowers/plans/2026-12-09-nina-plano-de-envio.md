# Nina com mãos — Plano de envio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a Nina prepara, a pedido do Nicholson, um único cartão "Plano de envio" com recados pelo Guardi, e-mails da caixa dele, criação de canal e mensagens em canal; nada sai sem o clique em **Enviar tudo**.

**Architecture:** um servidor MCP novo (`hsos-plano-nina`, molde do `mcp_recado`) com uma ferramenta, `preparar_plano_de_envio`, que resolve tudo no servidor e grava `planos_envio` + `planos_envio_itens`. O clique (`POST /planos/{id}/enviar`) executa item a item reaproveitando o miolo já existente do Recado (`app/recados.py`), do e-mail (`email_preparar` / `enviar_pendente`) e dos canais (`POST /channels` / `_publicar_do_agente`), extraído para funções compartilhadas sem mudar as rotas atuais.

**Tech Stack:** FastAPI + asyncpg (backend, pytest puro com conexão simulada), React + Vite (frontend), Postgres (migração 059), OpenClaw gateway (publicação por script).

**Spec:** `docs/superpowers/specs/2026-12-09-nina-plano-de-envio-design.md`

## Global Constraints

- Idioma: código, comentários, docstrings e textos em **português**.
- Testes do backend: `cd backend && .venv/bin/python -m pytest tests -q` — sem banco nem gateway; conexão simulada que entende os SQL do módulo (padrão de `tests/test_recados_rotas.py`). Docstring de teste diz o que o defeito custaria.
- Quem pede vem do **crachá** (`ler_cracha`), nunca de argumento. `run` tem de passar `recados.run_de_pessoa` **e** existir em `agent_runs` com `user_id` = pessoa do crachá.
- A pessoa do crachá tem de ser o `email_dono_id` da Nina (o Nicholson). Recusa: `"O Plano de envio é do Nicholson; nesta conversa eu não preparo."` (nome tirado de `profiles.full_name`, primeiro nome).
- Só a Nina: `AGENTES_COM_PLANO = ("nina",)`. HMAC com `ANEXOS_MCP_SEGREDO`, domínio `"plano:" + id`. Header `GUARDRAILS_API_TOKEN`.
- Itens: 1 a 20. Tipos exatos: `recado`, `email`, `canal_criar`, `canal_escrever`. Título ≤ 200.
- **Tudo ou nada na preparação**: qualquer item irresolvível = nada gravado, erro com a lista de problemas.
- Validade do plano: **24 h** (`vencido` depois). Segundo clique = **409**.
- Canal criado: tipo `private`, `created_by` = Nicholson, ele primeiro membro, **sem agentes**. Escrever: só canal com o Nicholson membro, `type <> 'dm'`, e escritor se `so_alguns_escrevem`.
- Mensagem em canal: `author_type='agent'`, autor `nina`, termina com `\n\n— a pedido do <primeiro nome>`.
- `POST /channels` continua `exige_papel("administrador")`.
- Chamada à Microsoft **fora** de transação (o rollback desfazia o `erro`).
- Migração: `backend/migrations/059_plano_de_envio.sql`; não editar o `001`.
- Changelog obrigatório: entrada no topo de `frontend/src/data/changelog.ts`, tipo `novidade`, versão minor.

## Review Focus

1. **E-mail com o Nicholson ainda sem conta conectada** — o item `email` recusa na preparação com "o Nicholson ainda não conectou o e-mail (Configurações → Perfil)", e o plano inteiro não nasce. Teste na Task 5.
2. **Pessoa desativada entre preparar e enviar** (recado ou membro de canal) — o item vira `erro` com o nome, os outros saem. Teste na Task 5.
3. **Canal de mesmo nome já existente no `canal_criar`** — recusa na preparação ("já existe um canal <nome>"), não cria duplicado. Teste na Task 4.
4. **Nina chamando a ferramenta duas vezes no mesmo turno** — dois cartões são aceitáveis, mas cada um só envia os seus itens; cancelar um não toca o outro. Teste na Task 5.
5. **Cancelar depois que um rascunho foi apagado à mão no Outlook** — o cancelamento não falha; rascunho ausente é ignorado com log. Teste na Task 5.

---

### Task 1: Migração 059 e o "dono do e-mail" separado do "dono do bot"

**Files:**
- Create: `backend/migrations/059_plano_de_envio.sql`
- Modify: `backend/app/email/contas.py:19-22` (`bot_com_email_do`)
- Modify: `backend/app/routers/mcp_email.py:133-160` (`_contexto`)
- Test: `backend/tests/test_email_dono.py`

**Interfaces:**
- Produces: coluna `agent_profiles.email_dono_id uuid NULL REFERENCES profiles(id) ON DELETE SET NULL`; tabelas `planos_envio(id uuid pk, agent_id text, remetente_id uuid, titulo text, status text default 'pendente' check in (pendente,enviado,cancelado,vencido), criado_em timestamptz default now(), decidido_em timestamptz, mensagem_id uuid)` e `planos_envio_itens(id uuid pk, plano_id uuid fk on delete cascade, ordem int, tipo text check in (recado,email,canal_criar,canal_escrever), dados jsonb, ref_id uuid null, marcado bool default true, status text default 'pendente' check in (pendente,enviado,pulado,erro), erro text)`; RLS ligada sem policy (só `service_role`), `GRANT ALL ... TO service_role`.
- Produces: `contas.bot_com_email_do(conn, user_id) -> str | None` passa a filtrar `email_dono_id = $1 AND email_ligado`; `mcp_email._contexto` lê `email_dono_id AS dono_id`.

- [ ] **Step 1: Escrever a migração.** Além do schema acima: `UPDATE agent_profiles SET email_dono_id = dono_id WHERE dono_id IS NOT NULL;` (os Guardis seguem iguais) e `UPDATE agent_profiles SET email_dono_id = '83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c', email_ligado = true WHERE agent_id = 'nina';`. Cabeçalho no molde do `053` ("APLICAR COMO SUPERUSUÁRIO, ANTES do deploy").
- [ ] **Step 2: Teste que falha** — `test_email_dono.py`:
  - `test_bot_com_email_le_email_dono_id`: a conexão simulada só responde ao SQL que contém `email_dono_id`; `bot_com_email_do(conn, NICH)` devolve `"nina"`.
  - `test_contexto_do_email_usa_email_dono_id`: `_contexto(conn, "nina", cracha_do_NICH)` não recusa quando `email_dono_id`=NICH e `dono_id` é `None` (docstring: reaproveitar `dono_id` faria a Nina ser tratada como Guardi — `_bots_pessoais_entre` a recusaria em canal).
- [ ] **Step 3: Rodar** `cd backend && .venv/bin/python -m pytest tests/test_email_dono.py -q` → FAIL.
- [ ] **Step 4: Implementar** as duas trocas de coluna.
- [ ] **Step 5: Rodar a suíte inteira** `.venv/bin/python -m pytest tests -q` → tudo PASS (ajustar fakes de `test_email_*` que casam SQL pelo texto, se algum quebrar).
- [ ] **Step 6: Commit** `feat(plano): 059 — email_dono_id e tabelas do plano de envio`.

### Task 2: Resolvedor de pessoas comum e recado sem cartão próprio

**Files:**
- Modify: `backend/app/recados.py` (`resolver_destinatarios`, `preparar`, novo `pessoas_ativas`, novo `SQL_PESSOAS_ATIVAS`)
- Test: `backend/tests/test_recados.py`, `backend/tests/test_recados_rotas.py`

**Interfaces:**
- Produces: `resolver_destinatarios(pedidos, pessoas, rotulo: str = "com Guardi") -> tuple[list[Pessoa], list[str]]` — a mensagem de "não achei" vira `f"{pedido}: não achei ninguém {rotulo} com esse nome"`.
- Produces: `async pessoas_ativas(conn) -> list[Pessoa]` — todos os usuários ativos (`auth.users.is_active`), `guardi=""` quando não têm.
- Produces: `preparar(..., agora, cartao: bool = True) -> str` — com `cartao=False` não grava conversa nem `SQL_LIGAR_CARTAO`.

- [ ] **Step 1: Testes que falham:**
  - `test_rotulo_do_erro_e_configuravel`: `resolver_destinatarios(["zé"], TIME, rotulo="no cadastro")` → erro `"zé: não achei ninguém no cadastro com esse nome"`.
  - `test_preparar_sem_cartao_nao_escreve_na_conversa` (em `test_recados_rotas.py`): `preparar(..., cartao=False)` grava o recado e `banco.conversas == []`.
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** `pytest tests/test_recados.py tests/test_recados_rotas.py tests/test_mcp_recado.py -q` → PASS.
- [ ] **Step 5: Commit** `refactor(recados): resolvedor com rótulo e preparar sem cartão`.

### Task 3: E-mail — preparar e enviar como funções compartilhadas

**Files:**
- Create: `backend/app/email/rascunho.py`
- Modify: `backend/app/routers/mcp_email.py` (bloco `email_preparar`, ~231-272) e `backend/app/routers/email.py:212-246` (`enviar_pendente`) para chamar as novas funções
- Test: `backend/tests/test_email_rascunho.py`

**Interfaces:**
- Produces: `async preparar_rascunho(conn, dono: str, agent_id: str, de: str, para: list[str], cc: list[str], assunto: str, corpo: str, *, cartao: bool) -> tuple[str, bool]` — devolve `(pendente_id, assinatura_com_imagens)`; faz exatamente o que o bloco atual faz (assinatura, `criar_rascunho`, reler, hash, apagar órfão, `INSERT email_pendentes`, evento `preparar`) e só grava a conversa `email_aprovacao` quando `cartao=True`.
- Produces: `async enviar_pendente_por_id(conn, pend_id: str, user_id: str, hash_esperado: str | None) -> str | None` — devolve `None` se enviou, ou o texto da falha; com `hash_esperado=None` compara contra `email_pendentes.hash` gravado. Mantém o 409/502 na rota (a rota traduz).
- Produces: `async descartar_pendente_por_id(conn, pend_id: str, user_id: str) -> None` — apaga o rascunho (ausente = log, sem erro) e marca `descartado`.

- [ ] **Step 1: Testes que falham** (Graph simulado por monkeypatch em `graph.*`):
  - `test_preparar_sem_cartao_nao_cria_conversa`.
  - `test_enviar_sem_hash_confere_o_gravado`: rascunho relido com hash diferente do gravado → devolve texto contendo "mudou", status segue `pendente`, `graph.enviar_rascunho` não chamado.
  - `test_descartar_rascunho_ja_apagado_nao_falha` (Review Focus 5).
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar e religar** as duas rotas às funções.
- [ ] **Step 4: Rodar** `pytest tests/test_email_rascunho.py tests/test_email_aprovacao.py tests/test_email_regras.py -q` e depois a suíte inteira → PASS.
- [ ] **Step 5: Commit** `refactor(email): preparar e enviar rascunho como funções`.

### Task 4: Canais — criar e publicar como funções, e o resolvedor de canal

**Files:**
- Create: `backend/app/canais.py`
- Modify: `backend/app/routers/channels.py` (`criar` passa a chamar `criar_canal`; `_publicar_do_agente` passa a chamar `publicar_como_agente`)
- Test: `backend/tests/test_canais_plano.py`

**Interfaces:**
- Produces: `async criar_canal(conn, criador_id: str, nome: str, descricao: str | None, tipo: str, member_ids: list[str], agent_ids: list[str], so_alguns: bool, escritores: list[str]) -> dict` — o miolo transacional atual (mesmas checagens e `traduzir_hs001`); levanta `HTTPException` como hoje. A rota segue abrindo `sessao(role="authenticated")`; o plano abrirá `service_role`.
- Produces: `async publicar_como_agente(conn, channel_id: str, agent_id: str, nome: str, texto: str) -> None` — `INSERT channel_messages` + notificações dos humanos (sem a checagem de marco, que fica em `_publicar_do_agente`).
- Produces: `async canal_do_remetente(conn, remetente_id: str, pedido: str) -> tuple[dict | None, str | None]` — casa por id ou nome (sem acento/caixa) entre canais com o remetente membro e `type <> 'dm'`; devolve `(canal, None)` ou `(None, erro)`; erro de DM: `"<pedido>: é uma conversa direta — mensagem a uma pessoa vai por recado"`; se `so_alguns_escrevem` e ele não é escritor: `"<pedido>: o Nicholson não escreve nesse canal"`.
- Produces: `async canal_existe(conn, nome: str) -> bool`.

- [ ] **Step 1: Testes que falham:**
  - `test_canal_dm_e_recusado`; `test_canal_de_que_ele_nao_e_membro_nao_casa`; `test_canal_so_alguns_sem_ser_escritor_recusa`; `test_canal_ambiguo_lista_candidatos`.
  - `test_rota_criar_canal_continua_so_admin`: a dependência de `channels.criar` é `exige_papel("administrador")` (inspecionar a assinatura da rota).
  - `test_nome_repetido_detectado` (Review Focus 3): `canal_existe` verdadeiro para nome igual sem acento/caixa.
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar e religar** `channels.py`.
- [ ] **Step 4: Rodar** `pytest tests/test_canais_plano.py tests/test_membros_canal.py tests/test_autor_do_canal.py -q` e a suíte → PASS.
- [ ] **Step 5: Commit** `refactor(canais): criar e publicar como funções; resolvedor de canal`.

### Task 5: `app/planos.py` — validar, preparar, enviar, cancelar, ver

**Files:**
- Create: `backend/app/planos.py`
- Test: `backend/tests/test_planos.py`

**Interfaces:**
- Consumes: Task 2 (`resolver_destinatarios`, `pessoas_com_guardi`, `pessoas_ativas`, `recados.preparar(cartao=False)`, `recados.enviar`, `recados.cancelar`), Task 3 (`preparar_rascunho`, `enviar_pendente_por_id`, `descartar_pendente_por_id`), Task 4 (`criar_canal`, `publicar_como_agente`, `canal_do_remetente`, `canal_existe`), `contas.access_token`, `validar_enderecos`.
- Produces: constantes `AGENTES_COM_PLANO = ("nina",)`, `MAX_ITENS = 20`, `TETO_TITULO = 200`, `VALIDADE = timedelta(hours=24)`, `MEDIA_PLANO = "plano_envio"`, `TIPOS = ("recado","email","canal_criar","canal_escrever")`.
- Produces: `validar_itens(itens: list) -> list[str]` (pura: forma e tetos; tetos de recado = os de `recados`).
- Produces: `async resolver(conn, remetente_id: str, itens: list[dict]) -> tuple[list[dict], list[str]]` — devolve os `dados` resolvidos por item ou a lista de problemas. Regras: recado → `pessoas_com_guardi`; email → nomes por `pessoas_ativas` (rótulo `"no cadastro"`), literal válido sem dono → `{"email": x, "fora_do_cadastro": true}`; e-mail sem conta conectada → problema `"o Nicholson ainda não conectou o e-mail (Configurações → Perfil)"`; canal_criar → membros por `pessoas_ativas`, nome repetido → `"já existe um canal <nome>"`; canal_escrever → `canal_do_remetente`.
- Produces: `async preparar(conn, agent_id, remetente_id, titulo, resolvidos, agora) -> str` — numa transação: grava itens (criando recados com `cartao=False` e rascunhos com `cartao=False`, guardando `ref_id`), o plano e a mensagem da Nina `"🗂️ Plano de envio aguardando você: <titulo>"` com `media [{type: "plano_envio", id, name: titulo, mimeType: "", base64: ""}]`. ⚠️ O rascunho no Outlook é criado ANTES da transação; se a transação falhar, descartar os rascunhos criados.
- Produces: `async enviar(conn_factory, plano_id, quem, marcados: list[str], agora) -> dict | None` — marca `enviado` condicional a `pendente` e dentro da validade (`None` = 409); executa os itens em `ordem`, cada um com sua sessão/transação; desmarcado → `pulado` (recado cancelado, rascunho descartado); devolve `{"itens": [{"id","status","erro"}]}`.
- Produces: `async cancelar(conn, plano_id, quem) -> bool`, `async ver(conn, plano_id, quem, agora) -> dict | None`.

- [ ] **Step 1: Testes que falham** (banco simulado no molde de `test_recados_rotas.py`):
  - `test_item_irresolvivel_nao_grava_nada` (anti-objetivo "pela metade").
  - `test_email_por_nome_resolve_endereco_do_cadastro` e `test_email_literal_fora_do_cadastro_e_marcado`.
  - `test_email_sem_conta_conectada_recusa_o_plano` (Review Focus 1).
  - `test_segundo_clique_409` (enviar devolve `None`) e `test_vencido_depois_de_24h`.
  - `test_desmarcado_nao_sai`: item desmarcado vira `pulado`, recado dele `cancelado`.
  - `test_falha_de_um_item_nao_desfaz_os_outros`: e-mail com hash mudado → `erro`; recado e canal → `enviado`.
  - `test_pessoa_desativada_entre_preparar_e_enviar` (Review Focus 2).
  - `test_dois_planos_independentes` (Review Focus 4).
  - `test_mensagem_no_canal_assina_a_pedido`: texto publicado termina com `"\n\n— a pedido do Nicholson"`, autor `nina`, `author_type` `agent`.
  - `test_canal_criado_e_privado_sem_agentes_com_o_remetente_primeiro`.
- [ ] **Step 2: Rodar** `pytest tests/test_planos.py -q` → FAIL.
- [ ] **Step 3: Implementar** `app/planos.py` (parte pura em cima, banco embaixo, como `recados.py`).
- [ ] **Step 4: Rodar** → PASS; suíte inteira → PASS.
- [ ] **Step 5: Commit** `feat(plano): domínio do plano de envio`.

### Task 6: Servidor MCP `hsos-plano-<agente>` e rotas do cartão

**Files:**
- Create: `backend/app/routers/mcp_plano.py`, `backend/app/routers/planos.py`
- Modify: `backend/app/main.py` (incluir os dois routers, junto de `recados_router`)
- Test: `backend/tests/test_mcp_plano.py`, `backend/tests/test_planos_rotas.py`

**Interfaces:**
- Consumes: Task 5 inteira; `ler_cracha`, `assinatura_do_agente`, `exige_segredo`, `ler_segredo`, `mcp_recado.SQL_RUN_DA_PESSOA`.
- Produces: `FERRAMENTA = "preparar_plano_de_envio"`, `assinatura_plano(segredo, agent_id) -> str` (domínio `"plano:"`), rota `POST /mcp/plano/{agent_id}/{assinatura}` (404 para assinatura errada ou agente fora de `AGENTES_COM_PLANO`), `executar(agent_id, nome, args) -> tuple[str, bool]` que nunca levanta.
- Produces: `GET /planos/{id}`, `POST /planos/{id}/enviar` body `{"itens": [ids]}`, `POST /planos/{id}/cancelar` — só o remetente (404 aos outros), 409 quando não pendente. Saída em camelCase: `{id, titulo, status, itens: [{id, ordem, tipo, dados, marcado, status, erro}]}`.
- Descrição da ferramenta (copy fixa): "Prepara UM plano de envio a pedido do Nicholson: recados pelo Guardi, e-mails da caixa dele, criar canal ou escrever num canal. NÃO envia: aparece um cartão e ele decide em Enviar tudo. Escreva cada texto PARA quem vai ler (não viu esta conversa). Use nomes de pessoas; o sistema acha o e-mail. Um plano por pedido."
- Retorno de sucesso (copy fixa): "Preparado — aparece para o Nicholson como um cartão; nada sai até ele clicar em Enviar tudo. Diga isso em uma linha."

- [ ] **Step 1: Testes que falham** (molde de `test_mcp_recado.py`):
  - `test_sem_cracha_recusa`; `test_run_automatico_recusa` (`hsos-recado-…`, `hsos-varredura-…`); `test_run_que_nao_e_da_pessoa_recusa`; `test_quem_nao_e_dono_do_email_recusa` (Erick conversando com a Nina → mensagem com "do Nicholson"); `test_assinatura_de_recado_nao_abre_plano`; `test_agente_fora_da_lista_404`.
  - `test_rotas_so_o_remetente` (404 ao outro), `test_enviar_duas_vezes_409`.
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar** os dois routers e incluir no `main.py`.
- [ ] **Step 4: Rodar** `pytest tests/test_mcp_plano.py tests/test_planos_rotas.py -q` e a suíte → PASS.
- [ ] **Step 5: Commit** `feat(plano): servidor MCP e rotas do cartão`.

### Task 7: Escopo no gateway — a Nina ganha o plano e perde o recado avulso

**Files:**
- Modify: `backend/app/routers/integracoes.py:1899-1948` (`escopo_mcp_do_agente`)
- Create: `backend/scripts/publicar-plano-mcp.py` (molde de `publicar-recado-mcp.py`)
- Test: `backend/tests/test_escopo_plano.py`

**Interfaces:**
- Produces: `_PREFIXO_PLANO = "hsos-plano-"`; em `escopo_mcp_do_agente`, a entrada própria `mcp__hsos-plano-<id>__preparar_plano_de_envio` entra no `alsoAllow` quando existe em `servidores`, a de outros sai; e **quando o agente tem plano, o `preparar_recado` próprio sai** do `alsoAllow` (vai para o deny pelo `_deny_de_mcp`).
- Produces: script com ensaio por padrão e `--aplicar`; publica `hsos-plano-nina` (URL de produção copiada do `hsos-relatorios`, `toolFilter.include = [FERRAMENTA]`), **remove** `hsos-recado-nina` de `mcp.servers` (valor `null` no patch) e recalcula o `tools` de todos (Guardi por `tools_do_bot`, o resto por `escopo_mcp_do_agente`), com `conferir()` na config relida.

- [ ] **Step 1: Testes que falham:**
  - `test_nina_com_plano_perde_o_recado`; `test_outro_agente_nao_ve_o_plano_da_nina` (o deny do `midas` contém a ferramenta do plano); `test_guardi_nao_ve_o_plano` (via `tools_do_bot`).
- [ ] **Step 2: Rodar** → FAIL.
- [ ] **Step 3: Implementar** escopo e script.
- [ ] **Step 4: Rodar** `pytest tests/test_escopo_plano.py tests/test_escopo_recado.py -q` e a suíte → PASS.
- [ ] **Step 5: Commit** `feat(plano): escopo da Nina e script de publicação`.

### Task 8: Frontend — o cartão, o "Conectar e-mail" e o changelog

**Files:**
- Create: `frontend/src/lib/planos.ts`, `frontend/src/components/chat/CartaoPlanoEnvio.tsx`
- Modify: `frontend/src/pages/ChatPage.tsx:583` e `frontend/src/celular/Midia.tsx:24` (ramo `att.type === "plano_envio"`), `frontend/src/components/settings/ConectarEmail.tsx` (texto: "o e-mail que a <bot_nome> usa"), `frontend/src/data/changelog.ts`
- Test: `frontend/src/test/plano-envio.test.tsx`

**Interfaces:**
- Consumes: rotas da Task 6.
- Produces: `verPlano(id)`, `enviarPlano(id, itens: string[])`, `cancelarPlano(id)` em `lib/planos.ts` (via `api` de `@/lib/api`, molde de `lib/recados.ts`); tipo `Plano`.
- Cartão (molde de `CartaoRecadoAprovacao`): título; um bloco por item com ícone (📨 recado, ✉️ e-mail, # canal), destinos (e-mail "fora do cadastro" com selo de aviso), texto completo recolhível acima de ~400 caracteres, caixa marcada por padrão; rodapé **Cancelar** e **Enviar tudo (N)** com N = marcados (desabilitado com 0); depois de enviado, ✅/⚠️ e o `erro` por item. Cores só de token (`guarda:visual` não pode subir).

- [ ] **Step 1: Teste que falha** (Vitest + Testing Library, `api` mockado):
  - `"Enviar tudo conta só os marcados e manda só os ids marcados"`; `"mostra o erro de cada item depois do envio"`; `"e-mail fora do cadastro aparece marcado"`.
- [ ] **Step 2: Rodar** `cd frontend && npx vitest run src/test/plano-envio.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** lib, cartão, os dois ramos de render, o texto do `ConectarEmail`.
- [ ] **Step 4: Changelog** — entrada no topo, minor, `novidade`: "A Nina agora prepara um Plano de envio a pedido do Nicholson: recados pelo Guardi, e-mails da caixa dele e canais, tudo num cartão só — nada sai antes do clique em Enviar tudo."
- [ ] **Step 5: Rodar** `npx vitest run && npm run lint && npm run build && npm run guarda:visual` → PASS, número do guarda ≤ o de antes.
- [ ] **Step 6: Commit** `feat(plano): cartão do plano de envio no chat e no celular`.

### Task 9: Operação (fora do código — cada passo de escrita com o Erick)

**Files:**
- Create: `~/aplicar-hsos-059.py` (fora do repo; `bancos.conectar(..., perfil="admin")`, roda com `~/projetos/bancos/.venv/bin/python`)
- Modify (gateway, por script): plugin `hsos-cracha` e `AGENTS.md` da Nina

- [ ] **Step 1:** Merge local na `main` + `git push` (fluxo do repo).
- [ ] **Step 2:** Aplicar a 059 com o script, que **confere o efeito**: `SELECT email_dono_id FROM agent_profiles WHERE agent_id='nina'` = Nicholson, as duas tabelas existem, Guardis com `email_dono_id = dono_id`.
- [ ] **Step 3:** Deploy do backend e do front (no fim do dia, agrupado — o Erick dá).
- [ ] **Step 4:** Plugin do crachá com `ALVO = /^(?:mcp__)?hsos-(?:email|bot|recado|plano)-/` — mostrar o diff ao Erick e só aplicar com o ok. Conferir a premissa: o `run` do crachá é o `run_id` de `agent_runs`.
- [ ] **Step 5:** `PYTHONPATH=. .venv/bin/python scripts/publicar-plano-mcp.py` (ensaio) → mostrar ao Erick → `--aplicar`; conferir `tools.effective` da Nina na próxima conversa.
- [ ] **Step 6:** Medir o `AGENTS.md` da Nina (`teto_do_agente`), gravar o ponteiro (~500 caracteres): "Pedido do Nicholson para mandar, avisar, cobrar, enviar e-mail, abrir ou escrever em canal = `preparar_plano_de_envio`, um plano por pedido, com nomes de pessoas; nunca diga que enviou." Conferir **perguntando à Nina** sem citar o texto.
- [ ] **Step 7:** Teste real: o Erick pede um plano à Nina → recusa ("é do Nicholson"). Com o Nicholson conectado: plano pequeno para alguém da TI (um recado + um e-mail + um canal).
- [ ] **Step 8:** Mensagem ao Nicholson no clipboard do Erick (formato WhatsApp): o Oráculo virou a Nina, como pedir, e o passo único dele (Conectar e-mail + assinatura em Configurações → Perfil). Marcar o cartão #2895.
