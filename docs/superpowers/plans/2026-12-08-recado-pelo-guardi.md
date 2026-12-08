# Recado pelo Guardi — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um especialista prepara, a pedido do Nicholson/Erick, um recado que — depois do clique em Enviar — chega à conversa de cada destinatário com o próprio Guardi, com resposta opcional que volta a quem pediu.

**Architecture:** servidor MCP por agente (`hsos-recado-<id>`) que só PREPARA, autenticado pelo crachá do turno; rotas `/recados` para o clique (enviar, cancelar, responder); duas tabelas novas; uma etapa no disparador para o turno mudo do Guardi e a volta ao agente, no molde de `pedidos.etapa_retomadas`.

**Tech Stack:** FastAPI + asyncpg, pytest; React + TanStack Query, Vitest; plugin Node do gateway.

**Spec:** `docs/superpowers/specs/2026-12-08-recado-pelo-guardi-design.md`

## Global Constraints

- Português em código, comentário e mensagem; testes com docstring do que o defeito custaria.
- Migração `053_recados.sql`; RLS ligada; `REVOKE ALL ... FROM PUBLIC, anon, authenticated, hsos_agente`; só `service_role`.
- HMAC da URL: `ANEXOS_MCP_SEGREDO`, domínio `"recado:" + agent_id`; header `GUARDRAILS_API_TOKEN` (`exige_segredo`).
- Limites: 1 a 10 destinatários; `assunto` ≤ 200; `texto` ≤ 4.000; resposta ≤ 4.000; cartão vale 24 h.
- `app_settings.recados` = `{"remetentes": [<uuid>, ...]}`; nasce com Nicholson `83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c` e Erick `77071556-7a52-41d5-805a-cbbd3923da45`.
- Agentes com a ferramenta: `midas`, `nina`, `atlas`, `flow`, `bruce`, `radar` (constante `AGENTES_COM_RECADO`).
- Prefixo de run: `hsos-recado-`; cabeçalhos `[Recado de ` (turno mudo) e `[Resposta ao recado — ` (volta).
- Textos fixos: recado `📨 **Recado de {remetente}** (via {Agente}) — {assunto}\n\n{texto}`; volta `↩️ **{destinatário} respondeu ao recado** — {assunto}\n\n{resposta}` (primeiro nome, sem `[]` nem quebra, ≤ 40).
- Changelog: entrada nova no topo, `novidade`, minor.

## Review Focus

1. Nicholson clica Enviar duas vezes (ou em dois aparelhos) → um envio só; o segundo vê "já enviado" (409), sem recado dobrado.
2. Destinatário perde o Guardi ou o login entre preparar e enviar → é pulado, o cartão diz quem; os outros recebem.
3. Pessoa conversando com o Guardi na hora do recado → o recado chega (é mensagem), o turno mudo espera; nada atropela a conversa.
4. Colaborador clica "Responder" num recado sem `pede_resposta` (ou de outra pessoa) → 404/409, nada vai ao Nicholson.
5. Recado com texto em várias linhas, markdown e emoji → chega igual, sem corte e sem escape.

---

### Task 1: Regras puras e migração

**Files:**
- Create: `backend/migrations/053_recados.sql`
- Create: `backend/app/recados.py` (parte pura no topo)
- Test: `backend/tests/test_recados.py`

**Interfaces:**
- Produces:
  - `Pessoa = dataclass(id: str, nome: str, email: str, guardi: str)`
  - `resolver_destinatarios(pedidos: list[str], pessoas: list[Pessoa]) -> tuple[list[Pessoa], list[str]]` — (resolvidos, erros legíveis; erro = "X: não achei" ou "X: Ana Souza ou Ana Lima?"); casa e-mail exato, nome completo ou primeiro nome, sem acento e sem caixa; repetidos colapsam.
  - `run_de_pessoa(run: str | None) -> bool` — `True` só para `hsos-<uuid>` (regex `^hsos-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`).
  - `primeiro(nome: str | None) -> str`, `texto_recado(remetente, agente, assunto, texto) -> str`, `texto_volta(destinatario, assunto, resposta) -> str`
  - `mensagem_turno_mudo(remetente, destinatario, assunto, texto, pede_resposta) -> str` (cabeçalho `[Recado de {remetente} — {destinatario}]`, recado em `como_dado_externo(..., origem="recado")`, pede só `NO_REPLY`; se `pede_resposta`, diz que a pessoa responde pelo botão do recado)
  - `mensagem_volta(remetente, destinatario, assunto, resposta) -> str` (cabeçalho `[Resposta ao recado — {destinatario}]`, resposta como dado externo, "retome se havia algo a fazer; senão `NO_REPLY`")
  - Tabelas `recados` e `recado_destinos` com as colunas da spec; `recado_destinos.turno` e `.volta` com `CHECK (... IN ('agendado','feito','pulado','erro'))`, `volta` nula quando não pede resposta; índices parciais `(turno_em) WHERE turno='agendado'` e `(volta_em) WHERE volta='agendado'`.

- [ ] **Step 1: Testes**
  - `test_resolve_por_email_nome_e_primeiro_nome` (`"ellen"`, `"Ellen Souza"`, `"ellen@…"` → mesma pessoa; `"Ellén"` também)
  - `test_ambiguo_e_desconhecido_viram_erro_e_nao_resolvem` (duas "Ana" → erro com os dois nomes; `"Zé"` → "não achei"; resolvidos não incluem nenhum dos dois)
  - `test_run_de_pessoa_so_envio_da_tela` (`hsos-<uuid>` True; `hsos-varredura-<uuid>`, `hsos-pedido-…`, `hsos-recado-…`, `hsos-lembrete-…`, `""`, `None` False)
  - `test_textos_fixos` (formatos exatos das Global Constraints; nome com `[` e `\n` sai limpo)
  - `test_turno_mudo_pede_no_reply_e_isola_o_texto` (contém `NO_REPLY`; o texto do recado está DENTRO do bloco de `como_dado_externo`, não na instrução)
- [ ] **Step 2:** `cd backend && .venv/bin/python -m pytest tests/test_recados.py -q` → FAIL (módulo inexistente)
- [ ] **Step 3:** Implementar a parte pura e escrever a `053` (com o bloco "Conferir depois de aplicar" no fim, padrão da 037).
- [ ] **Step 4:** pytest do arquivo → PASS
- [ ] **Step 5:** commit `feat(recados): regras puras e migração 053`

### Task 2: Banco e rotas do clique

**Files:**
- Modify: `backend/app/recados.py` (parte de banco)
- Create: `backend/app/routers/recados.py`
- Modify: `backend/app/main.py` (incluir o router)
- Test: `backend/tests/test_recados_rotas.py`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `async preparar(conn, agent_id, remetente_id, destinatarios: list[Pessoa], assunto, texto, pede_resposta) -> str` — grava `recados` (pendente) + mensagem do agente na conversa remetente × agente com `media [{"type": "recado_aprovacao", "id": <recado>, "name": assunto}]`; devolve o id.
  - `async enviar(conn, recado_id, quem, pede_resposta: bool) -> dict | None` — tudo na mesma transação: `UPDATE ... WHERE id AND remetente_id=quem AND status='pendente' AND criado_em > now()-'24 hours'` → `enviado`; relê o Guardi de cada destinatário (ativo); insere `recado_destinos` e o recado (`texto_recado`) na conversa destinatário × Guardi com `media [{"type":"recado","id":<destino>}]` só se `pede_resposta`; `turno='agendado', turno_em=now()`. Devolve `{"enviados": [...], "pulados": [...]}`; `None` = não estava pendente.
  - `async cancelar(conn, recado_id, quem) -> bool`
  - `async responder(conn, destino_id, quem, texto) -> bool` — condicional a `destinatario_id=quem`, `resposta IS NULL` e recado com `pede_resposta`; insere `texto_volta` na conversa remetente × agente; `volta='agendado', volta_em=now()`.
  - Rotas (`prefix="/recados"`, usuário logado): `GET /{id}` (só remetente; 404 aos outros; vencido aparece como `vencido`), `POST /{id}/enviar {pede_resposta}` (409 se `None`), `POST /{id}/cancelar` (409), `GET /destinos/{id}` (só o destinatário), `POST /destinos/{id}/responder {texto}` (409).
  - Os destinatários do cartão são guardados em `recados.destinatarios jsonb` (`[{id, nome}]`) no preparar — acrescentar a coluna na `053` (Task 1) se ainda não estiver.

- [ ] **Step 1: Testes** (conexão falsa no molde de `tests/test_colher_resposta.py`)
  - `test_enviar_so_o_remetente_e_so_uma_vez` (outro usuário → 404; segundo enviar → 409; um recado por destinatário)
  - `test_enviar_pula_quem_perdeu_o_guardi` (um sem Guardi → em `pulados`, os outros recebem)
  - `test_cartao_vence_em_24h`
  - `test_recado_chega_verbatim_com_markdown` (texto multilinha com `**`, emoji → `content` igual a `texto_recado(...)`)
  - `test_botao_responder_so_com_pede_resposta` (sem pede_resposta: media vazia e `responder` → False)
  - `test_responder_so_o_destinatario_uma_vez_e_volta_ao_remetente` (outro → False; segundo → False; INSERT na conversa remetente × agente com `texto_volta`)
- [ ] **Step 2:** pytest → FAIL
- [ ] **Step 3:** Implementar; o 409 é levantado no router quando a função devolve `None`/`False`.
- [ ] **Step 4:** pytest → PASS; suíte inteira verde
- [ ] **Step 5:** commit `feat(recados): preparar, enviar, cancelar e responder`

### Task 3: Servidor MCP e trava do run `hsos-recado-`

**Files:**
- Create: `backend/app/routers/mcp_recado.py`
- Modify: `backend/app/cracha.py` (helper), `backend/app/routers/mcp_email.py`, `backend/app/routers/mcp_bot.py`, `backend/app/main.py`
- Test: `backend/tests/test_mcp_recado.py`

**Interfaces:**
- Consumes: Tasks 1–2; `ler_cracha` (`mcp_email.py:115`), `ler_segredo`, `exige_segredo`, `_pode_ver` (`routers/agents.py:100`).
- Produces:
  - `assinatura_recado(segredo, agent_id) -> str` (HMAC de `"recado:" + id`, molde de `assinatura_email`)
  - `POST /mcp/recado/{agent_id}/{assinatura}` — JSON-RPC (`initialize`, `tools/list`, `tools/call`), ferramenta `preparar_recado` com o schema da spec; `AGENTES_COM_RECADO` em `app/recados.py` (agente fora da lista → 404).
  - `cracha.em_turno_de_recado(cr: Cracha | None) -> bool` — `cr.run.startswith("hsos-recado-")`.
  - Ordem de recusa em `preparar_recado`: crachá ausente → "só no turno de uma pessoa"; `cr.agente != agent_id` → recusa; `not run_de_pessoa(cr.run)` ou run sem linha em `agent_runs` com `user_id = cr.pessoa` → recusa; `cr.pessoa` fora de `recados.remetentes` ou sem `_pode_ver` → recusa; remetente entre os destinatários → recusa; erros de `resolver_destinatarios` → devolvidos ao agente, nada gravado.
  - `mcp_email` e `mcp_bot`: depois do `ler_cracha`, `em_turno_de_recado(cr)` → `_Recusa("Num turno de recado eu não uso ferramentas.")`.

- [ ] **Step 1: Testes**
  - `test_remetente_vem_do_cracha_nao_do_argumento` (argumento `remetente` é ignorado/rejeitado pelo schema; vale `cr.pessoa`)
  - `test_sem_cracha_recusa` / `test_cracha_de_outro_agente_recusa`
  - `test_run_automatico_na_sessao_da_pessoa_recusa` (crachá válido do Erick com `hsos-varredura-…` e com `hsos-recado-…` → recusa; `hsos-<uuid>` sem linha em `agent_runs` → recusa)
  - `test_quem_nao_e_remetente_recusa` (Lidisay no `bruce` → recusa)
  - `test_ambiguo_nao_grava_nada` (nenhum INSERT)
  - `test_prepara_e_avisa_que_nao_enviou` (texto de retorno não contém "enviei"/"enviado")
  - `test_ferramentas_do_guardi_recusam_em_turno_de_recado` (uma chamada de `mcp_bot` e uma de `mcp_email` com crachá `hsos-recado-…` → recusa)
  - `test_agente_fora_da_lista_e_404`
- [ ] **Step 2:** pytest → FAIL
- [ ] **Step 3:** Implementar no molde de `mcp_email.py` (handshake, `_resposta`, `_Recusa`).
- [ ] **Step 4:** pytest → PASS; suíte inteira verde
- [ ] **Step 5:** commit `feat(recados): servidor MCP preparar_recado com crachá`

### Task 4: Turno mudo e volta

**Files:**
- Modify: `backend/app/recados.py` (etapa)
- Modify: `backend/app/disparador_lembretes.py` (`passada` chama `_recados`, molde de `_pedidos`)
- Modify: `backend/app/routers/conversations.py` (tupla silenciosa do `colher_resposta` ganha `"hsos-recado-"`; conferir que `_quadro_entregue` não é chamado para ele)
- Modify: `backend/app/varredura/regras.py` (`CABECALHOS_VARREDURA` + `"[Recado de "`, `"[Resposta ao recado — "`)
- Test: `backend/tests/test_recados_etapa.py`

**Interfaces:**
- Consumes: Tasks 1–2; `disparar_turno(agent_id, user_id, mensagem, prefixo=...)`; `SQL_TURNO_ABERTO`.
- Produces: `async etapa_turnos(sessao_fn, agora, disparar=None) -> int` — reserva até 5 linhas (`turno` ou `volta` = `agendado`, vencidas, lease nulo ou > 10 min, `FOR UPDATE SKIP LOCKED`); com turno aberto do agente na sessão-alvo adia 2 min; após 30 min do primeiro adiamento marca `pulado`; senão dispara com `prefixo="hsos-recado-"` (turno mudo: Guardi × destinatário com `mensagem_turno_mudo`; volta: agente × remetente com `mensagem_volta`) e marca `feito`/`erro` só se o lease for o mesmo.

- [ ] **Step 1: Testes**
  - `test_turno_mudo_vai_ao_guardi_do_destinatario` / `test_volta_vai_ao_agente_na_sessao_do_remetente`
  - `test_turno_aberto_adia_e_depois_de_30_min_pula`
  - `test_lease_trocado_nao_marca` 
  - `test_run_de_recado_e_silencioso_na_coleta` (`colher_resposta` com `hsos-recado-x` e histórico `NO_REPLY` → nada gravado; com reserva da 10.34 → nada gravado)
  - `test_recuperar_nao_traz_turno_de_recado` (janela que abre com `[Recado de ` → `_texto_da_janela` vazio)
- [ ] **Step 2:** pytest → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** pytest → PASS; suíte inteira verde
- [ ] **Step 5:** commit `feat(recados): turno mudo do Guardi e volta ao agente`

### Task 5: Escopo, publicação e crachá

**Files:**
- Modify: `backend/app/routers/integracoes.py` (`escopo_mcp_do_agente`: a própria `hsos-recado-<id>` entra no `alsoAllow` quando declarada; a de outro sai — molde das anexos)
- Create: `backend/scripts/publicar-recado-mcp.py` (ensaio com assinatura mascarada; `--aplicar`; declara `hsos-recado-<id>` para `AGENTES_COM_RECADO` copiando URL base/headers de `hsos-relatorios`, `toolFilter.include = ["preparar_recado"]`; recalcula o escopo de TODOS — Guardi por `tools_do_bot`, demais por `escopo_mcp_do_agente`; um `config.patch` só, por `aplicar_patch`)
- Modify: `vps-gateway/plugin-cracha/index.js` (`ALVO = /^(?:mcp__)?hsos-(?:email|bot|recado)-/`), `vps-gateway/plugin-cracha/cracha.test.mjs`
- Test: `backend/tests/test_escopo_recado.py`

**Interfaces:**
- Consumes: `AGENTES_COM_RECADO`, `_deny_de_mcp`, `tools_do_bot`.

- [ ] **Step 1: Testes**
  - `test_proprio_recado_no_alsoallow_e_de_outro_negado` (midas tem `mcp__hsos-recado-midas__preparar_recado`; `hsos-recado-nina__preparar_recado` no deny dele)
  - `test_guardi_nunca_enxerga_recado` (`tools_do_bot` com `hsos-recado-midas` declarado → no deny)
  - `test_rodar_o_midas_de_novo_nao_perde_o_recado` (`escopo_final` do `midas_escopo` mantém a entrada)
  - node: `carimbar` com `hsos-recado-midas__preparar_recado` → carimba
- [ ] **Step 2:** pytest e `node --test vps-gateway/plugin-cracha/cracha.test.mjs` → FAIL
- [ ] **Step 3:** Implementar
- [ ] **Step 4:** os dois → PASS; suíte inteira verde
- [ ] **Step 5:** commit `feat(recados): escopo MCP, script de publicação e crachá`

### Task 6: Front — os dois cartões

**Files:**
- Create: `frontend/src/lib/recados.ts`, `frontend/src/components/chat/CartaoRecadoAprovacao.tsx`, `frontend/src/components/chat/CartaoRecado.tsx`
- Modify: `frontend/src/pages/ChatPage.tsx:554-565`, `frontend/src/celular/Midia.tsx:17-21`, `frontend/src/data/changelog.ts`
- Test: `frontend/src/test/recados.test.ts`

**Interfaces:**
- Consumes: rotas da Task 2.
- Produces: `CartaoRecadoAprovacao {id}` — destinatários, assunto, texto, interruptor "Pedir resposta" (inicia com o do agente), [Enviar] [Cancelar]; estados enviado (lista enviados/pulados), cancelado, vencido; 409 recarrega. `CartaoRecado {id}` — "Responder a {remetente}" abre campo de texto; respondido mostra a resposta. Molde de `CartaoAprovacaoEmail`/`CartaoPedido`.

- [ ] **Step 1: Teste** `recados.test.ts`: as funções de `lib/recados.ts` chamam as rotas certas com o corpo certo (`fetch` simulado), e 409 vira erro tratável.
- [ ] **Step 2:** `cd frontend && npx vitest run src/test/recados.test.ts` → FAIL
- [ ] **Step 3:** Implementar; ligar nos dois lugares; changelog no topo (`novidade`).
- [ ] **Step 4:** vitest do arquivo e `novidades.test.ts` → PASS; `npm run build` sem erro
- [ ] **Step 5:** commit `feat(recados): cartões de envio e de resposta`

### Task 7: Produção e conferência

- [ ] Merge na `main` + push.
- [ ] `~/aplicar-hsos-053.py` (script admin com o venv do cadastro) e conferir as tabelas e a chave `recados` gravada.
- [ ] Deploy `hsos-api` e `hsos-sistema` (pedir permissão se barrar).
- [ ] Plugin do crachá na VPS: **mostrar o diff ao Erick e confirmar** antes de copiar/reiniciar (`vps-gateway/plugin-cracha/configurar.sh`).
- [ ] `publicar-recado-mcp.py` em ensaio → mostrar ao Erick → `--aplicar`; reler a config e conferir o `alsoAllow`/`deny` de um especialista e de um Guardi.
- [ ] Ponteiro nos `AGENTS.md` dos seis (medir com `teto_do_agente` antes); conferir perguntando ao agente, sem citar o texto.
- [ ] Teste real com o Erick: recado do Midas ao próprio Erick é recusado; recado a alguém de TI sem e com "Pedir resposta"; conferir push, turno mudo silencioso e a volta.
- [ ] Atualizar `docs/claude/conversas.md` (seção nova, curta) e a memória.
