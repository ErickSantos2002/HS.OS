# Vigia do Radar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Radar vigia o mercado em dia útil às 07:30 na conversa do Nicholson (silencioso quando nada pede ação), resumo semanal na segunda, cópia ao Erick.

**Architecture:** Dois tipos novos (`radar_diario`, `radar_semanal`) na fila `varreduras`, com módulo próprio `app/varredura/radar_vigia.py` (como `financeiro_setor.py`), chave própria `radar_vigia` em `app_settings`, independente de `varredura.ligada`. Turno pela porta `disparar_turno` com prefixo `hsos-varredura-radar-`; a colheita distingue `NO_REPLY` explícito (`nada_novo`) de vazio (`erro` + alerta) e copia o texto entregue ao Erick por `SQL_RECADO`.

**Tech Stack:** Python 3 / FastAPI / asyncpg / pytest; Postgres (migração SQL); gateway OpenClaw.

**Spec:** `docs/superpowers/specs/2026-12-07-radar-vigia-design.md`

## Global Constraints

- Radar ganha **nenhuma ferramenta**; `radar_esta_fechado` continua passando.
- Chave `radar_vigia` nasce ausente = desligada: `{"ativo": bool, "destino": uuid, "copias": [uuid]}`.
- Horário padrão `radar`: **07:30** local; limite **10:00** (depois disso `pulada`).
- Semanal no `primeiro_dia_util_da_semana`; diário nos outros dias úteis.
- "Já avisado": entregues dos últimos **14 dias**, mais recente primeiro, até **6.000** caracteres.
- Diário: até **8** buscas; semanal: até **15**, texto até **~2.500** caracteres.
- Silêncio só com bloco final **exatamente** `NO_REPLY`; vazio/erro → `erro` + `avisar_administradores`.
- Cópia: linha `📡 Cópia do vigia enviado ao Nicholson` antes do texto; só a quem o `radar` ainda atende.
- Migração **051** aplicada pelo Claude com script admin antes do deploy (CLAUDE.md, 13/10/2026).
- Testes com docstring dizendo o que o defeito custaria. Suíte: `cd backend && .venv/bin/python -m pytest tests -q`.

## Review Focus

1. **Varredura dos Guardis desligada** (`varredura.ligada=false`) com `radar_vigia.ativo=true` → o Radar ainda semeia e dispara (Task 3, `test_radar_roda_com_varredura_desligada`).
2. **Run morto sem texto** (erro do provedor) → `erro` + alerta, nunca `nada_novo` (Task 4, `test_vazio_sem_no_reply_vira_erro_e_alerta`).
3. **`NO_REPLY` colado a conteúdo** → entrega o conteúdo sem o token (Task 4, `test_no_reply_com_conteudo_entrega`).
4. **Nicholson conversando com o Radar às 07:30** → adia, não atropela (regra existente; Task 3, `test_radar_turno_aberto_adia`).
5. **Erick deixa de ser atendido pelo `radar`** → cópia não é inserida (Task 2, `test_copia_so_a_quem_o_radar_atende`).

---

### Task 1: Migração 051 — tipos `radar_*`

**Files:**
- Create: `backend/migrations/051_radar_vigia.sql`
- Create (fora do repo): `~/aplicar-hsos-051.py`

- [ ] **Step 1:** `051_radar_vigia.sql` no molde da `048`: `BEGIN; DROP CONSTRAINT IF EXISTS varreduras_tipo_check; ADD CONSTRAINT ... CHECK (tipo IN ('manha','tarde','pedida','quadro','financeiro','financeiro_setor','financeiro_repasse','radar_diario','radar_semanal')); COMMIT;` com cabeçalho dizendo "aplicar como superusuário ANTES do deploy".
- [ ] **Step 2:** `~/aplicar-hsos-051.py` no molde do `~/aplicar-hsos-050.py`: executa, relê `pg_get_constraintdef` de `varreduras_tipo_check`, confere `'radar_semanal'` presente, imprime ✅/❌.
- [ ] **Step 3:** Rodar `~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-051.py`. Esperado: `✅ 051 aplicada e conferida`.
- [ ] **Step 4:** Commit `feat(radar): migração 051 — tipos do vigia na fila de varreduras`.

### Task 2: Módulo `radar_vigia.py`

**Files:**
- Create: `backend/app/varredura/radar_vigia.py`
- Test: `backend/tests/test_radar_vigia.py`

**Interfaces — Produces:**
- `CHAVE = "radar_vigia"`; `TIPOS = ("radar_diario", "radar_semanal")`; `PREFIXO_RUN = "hsos-varredura-radar-"`
- `CABECALHO_DIARIO = "[Vigia do Radar — diário]"`; `CABECALHO_SEMANAL = "[Vigia do Radar — semana]"`; `LINHA_COPIA = "📡 Cópia do vigia enviado ao Nicholson"`
- `@dataclass(frozen=True) Config(ativo: bool, destino: str | None, copias: tuple[str, ...])`; `config(valor) -> Config` (ausente/ruim → desligada; uuids inválidos descartados, padrão `financeiro_setor._uuid`); `async ler_config(conn) -> Config`
- `tipo_do_dia(dia: date) -> str` — `radar_semanal` se `primeiro_dia_util_da_semana(dia)` senão `radar_diario`
- `async semear(conn, cfg: Config, dia: date, quando: datetime) -> int` — insere 1 linha (`agent_id='radar'`, `user_id=destino`) se destino ativo e em `allowed_user_ids` do `radar`; savepoint que engole `CheckViolationError` (molde `_semear_financeiro`)
- `formatar_avisados(textos: list[str], teto: int = 6000) -> str` — mais recente primeiro, corta no teto
- `async avisados(conn, destino: str) -> list[str]` — `resumo_cifrado` decifrado das `radar_*` `entregue` dos últimos 14 dias, `ORDER BY entregue_em DESC`
- `mensagem(tipo: str, avisados_txt: str) -> str`
- `async ao_entregar(conn, varredura_id: str, texto: str) -> int` — grava `resumo_cifrado = cifrar(texto)`; insere cópia (`SQL_RECADO` de `app.disparador_lembretes`, `media='[]'`) por uuid de `copias` atendido pelo `radar`; devolve nº de cópias
- `async ao_silencio(conn, run_id: str, explicito: bool) -> str` — `explicito` → `nada_novo`; senão → `erro` e chama `avisar_administradores("radar", "Vigia do Radar sem resposta", ..., "atencao")`; devolve o status gravado. Só toca linha `rodando` `tipo IN TIPOS`.

- [ ] **Step 1: testes que falham** em `tests/test_radar_vigia.py`:
  - `test_config_ausente_e_desligada`: `config(None).ativo is False`; `config({"ativo": True, "destino": "x"}).destino is None`.
  - `test_segunda_e_semanal`: `tipo_do_dia(date(2026,12,7)) == "radar_semanal"`; `tipo_do_dia(date(2026,12,8)) == "radar_diario"`.
  - `test_avisados_mais_recente_primeiro_e_teto`: com 3 textos de 3.000, `len(formatar_avisados(t)) <= 6000` e começa pelo primeiro.
  - `test_mensagem_diaria_manda_no_reply_e_sem_licitacao`: `mensagem("radar_diario", "")` começa com `CABECALHO_DIARIO`, contém `NO_REPLY`, `8`, `TeleWorld`, e não manda vigiar licitação.
  - `test_mensagem_semanal_sempre_entrega`: começa com `CABECALHO_SEMANAL`, não contém instrução de `NO_REPLY`, contém `2.500`.
  - `test_mensagem_leva_ja_avisado`: com `avisados_txt="X-AVISO"`, `"X-AVISO" in mensagem(...)` e `"não repita"` presente.
  - `test_copia_so_a_quem_o_radar_atende`: conn falsa (padrão dos testes de `financeiro_setor`) onde só 1 de 2 `copias` está em `allowed_user_ids`; `ao_entregar` devolve 1 e insere com `LINHA_COPIA` no topo.
  - `test_silencio_explicito_vira_nada_novo` / `test_vazio_sem_no_reply_vira_erro_e_alerta` (alerta substituível por injeção ou monkeypatch).
- [ ] **Step 2:** `cd backend && .venv/bin/python -m pytest tests/test_radar_vigia.py -q` → FAIL (módulo não existe).
- [ ] **Step 3:** implementar. A mensagem diária: olhar norma (Inmetro, MTE, Contran, Congresso), TeleWorld/Mestria/Creare, guias de fornecedor (Vale, Gerdau, CSN, Usiminas, ArcelorMittal), acidente/condenação com álcool; só publicado desde o último dia útil; "pede ação" = muda o que a HS vende, diz ou cobra; sem nada → responder **só** `NO_REPLY`, sem narrar; licitação fora. Semanal: 4 blocos (norma, concorrência, setor, empresas com sinal novo) com fonte e data. Ambas: sem saudação longa, Português, fonte em toda afirmação.
- [ ] **Step 4:** pytest do arquivo → PASS.
- [ ] **Step 5:** commit `feat(radar): módulo do vigia (config, mensagem, cópia, silêncio)`.

### Task 3: Ligar na fila (semear, reservar, disparar)

**Files:**
- Modify: `backend/app/varredura/regras.py` (`_PADRAO["radar"]=time(7,30)`, `LIMITE` para os dois tipos `time(10)`, campo `radar` no `Config`/parser, `CABECALHOS_VARREDURA` + os dois cabeçalhos)
- Modify: `backend/app/varredura/dominio.py` (`SQL_RESERVAR`: `(NOT $1 OR x.tipo IN ('pedida','radar_diario','radar_semanal'))` nos dois lugares; `SQL_RODANDO`/`SQL_FECHAR`: radar nas exclusões)
- Modify: `backend/app/varredura/disparo.py`
- Test: `backend/tests/test_varredura_disparo.py`, `backend/tests/test_varredura_regras.py`

**Interfaces — Consumes:** Task 2 inteira. `horario(cfg, "radar", dia)` passa a existir.

- [ ] **Step 1: testes que falham:**
  - `test_radar_roda_com_varredura_desligada`: `varredura.ligada=false`, `radar_vigia.ativo=true` → `etapa_varredura` chama `radar_vigia.semear` e o `SQL_RESERVAR` com só-pedidas aceita `radar_*` (asserção sobre o texto do SQL, padrão de `test_reserva_so_pedidas_esta_no_sql`).
  - `test_radar_desligado_nao_semeia`.
  - `test_radar_dispara_com_prefixo_e_zera_sessao`: `disparar` falso recebe `prefixo="hsos-varredura-radar-"` e mensagem que começa com o cabeçalho; `zerar` chamado antes.
  - `test_radar_pulado_se_destino_nao_e_mais_atendido`.
  - `test_radar_turno_aberto_adia` (mesma regra do `test_turno_aberto_adia_2_min`).
  - `test_radar_depois_das_10_vira_pulada`.
- [ ] **Step 2:** pytest desses dois arquivos → FAIL.
- [ ] **Step 3:** implementar. Em `etapa_varredura`, fora do `if cfg.ligada`: `rcfg = await radar_vigia.ler_config(conn)`; se `rcfg.ativo` e dia útil e não `velha`, `radar_vigia.semear(conn, rcfg, dia, horario(cfg,"radar",dia))`. Em `disparar_varredura`: ramo `radar_*` valida `ler_config(conn).ativo`, destino == `v["user_id"]`, dono ativo e atendido pelo `radar` (SQL no molde de `SQL_ATENDIDO_PELO_MIDAS`); zera sessão (junto do financeiro); mensagem = `radar_vigia.mensagem(tipo, formatar_avisados(await avisados(conn, user_id)))`; `prefixo=radar_vigia.PREFIXO_RUN`.
- [ ] **Step 4:** suíte inteira → PASS.
- [ ] **Step 5:** commit `feat(radar): vigia na fila de varreduras, independente da chave dos Guardis`.

### Task 4: Colher — silêncio explícito e cópia

**Files:**
- Modify: `backend/app/routers/conversations.py` (`colher_resposta`, `_quadro_entregue`)
- Test: `backend/tests/test_radar_vigia_colheita.py`

**Interfaces — Produces:** `_terminou_em_no_reply(mensagens: list, desde_seq: int) -> bool` em `conversations.py` — o último bloco de texto `assistant` com `seq > desde_seq` tem como única linha não vazia (após tirar `_CONTROLE`) `NO_REPLY`.

- [ ] **Step 1: testes que falham:**
  - `test_terminou_em_no_reply`: histórico com narração, `toolResult` e final `NO_REPLY` → True; final com texto + `NO_REPLY` → False; final vazio → False.
  - `test_no_reply_com_conteudo_entrega`: `_texto_da_resposta(..., recuo=False)` devolve o conteúdo sem `NO_REPLY` (trava a regra de 20/08 também para o radar).
  - `test_quadro_entregue_radar_chama_ao_entregar`: `_quadro_entregue` com linha `radar_diario` chama `radar_vigia.ao_entregar` com o texto (o `UPDATE` inclui os tipos `radar_*`).
  - `test_vazio_radar_chama_ao_silencio`: em `colher_resposta`, run `hsos-varredura-radar-…` sem texto chama `ao_silencio(conn, run_id, explicito=<_terminou_em_no_reply>)`.
- [ ] **Step 2:** pytest → FAIL.
- [ ] **Step 3:** implementar. No ramo `if not texto and varredura:`, se `run_id.startswith(radar_vigia.PREFIXO_RUN)`, chamar `ao_silencio` numa sessão `service_role` (best-effort, log) antes do `return`. Em `_quadro_entregue`, acrescentar os dois tipos ao `IN (...)` e, para eles, `ao_entregar`.
- [ ] **Step 4:** suíte inteira → PASS.
- [ ] **Step 5:** commit `feat(radar): colheita do vigia — NO_REPLY explícito é silêncio, vazio é erro`.

### Task 5: Ensaio e fechamento

**Files:**
- Create: `backend/scripts/ensaiar-vigia-radar.py`
- Modify: `docs/claude/midas-e-relatorios.md` (seção curta "Vigia do Radar" com ponteiro para a spec) — ou `docs/claude/gateway-operacao.md`, onde estão os briefings

- [ ] **Step 1:** script: `--tipo radar_diario|radar_semanal --para <uuid>`; insere linha `agendada` com `proximo_em=now()` (dry-run por padrão, `--aplicar` grava). Só funciona com `radar_vigia.ativo`.
- [ ] **Step 2:** merge local na `main` + push (fluxo do repo). **Deploy é do Erick** (EasyPanel, uma vez no fim do dia).
- [ ] **Step 3 (depois do deploy):** ligar `radar_vigia = {"ativo": true, "destino": <Erick>, "copias": []}` (script admin); ensaiar diário e semanal; conferir texto, `nada_novo` no silêncio, push ausente no silêncio.
- [ ] **Step 4:** com o OK do Erick: `destino` = Nicholson, `copias` = [Erick]; entrada em `frontend/src/data/changelog.ts` ("Radar avisa sozinho quando algo no mercado pede ação; resumo toda segunda").
