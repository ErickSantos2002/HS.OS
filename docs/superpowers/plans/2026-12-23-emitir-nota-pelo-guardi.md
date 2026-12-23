# Emitir nota pelo Guardi — plano de implementação

> **Para quem executar:** SUB-SKILL OBRIGATÓRIA: superpowers:executing-plans (ou subagent-driven-development), tarefa por tarefa.

**Goal:** o Guardi de quem é do Financeiro cria e emite no Tiny nota de retorno de conserto e de venda, em dois cartões.

**Architecture:** o DataCore guarda as regras, o token do Tiny e o estado de cada nota; o HS.OS só prepara os cartões e chama o DataCore como a pessoa. Emitir é outra chamada, presa ao que o segundo cartão mostrou.

**Tech Stack:** FastAPI, SQLAlchemy 2, Postgres 17 (DataCore); FastAPI, asyncpg, React/TS (HS.OS); API v2 do Tiny.

**Spec:** `docs/superpowers/specs/2026-12-23-emitir-nota-pelo-guardi-design.md`

## Global Constraints
- Nada chama o Tiny em teste. Nasce desligado: `NOTAS_GUARDI_ATIVO=false` e `NOTAS_GUARDI_EMAILS=""` no DataCore.
- `enviar_email` vai sempre `N`. POST no Tiny nunca se repete depois de falha de rede.
- Só `retorno_conserto` e `venda`. Só papel `FINANCEIRO`.
- Repositórios públicos: sem cliente, valor real, conta bancária ou token em código, teste ou doc.
- Migração do DataCore é o Erick quem roda. Produção e deploy só com ok dele.

## Review Focus
1. Cliente com IE "ISENTO" → conta como sem inscrição (Tarefa 1).
2. Nota de remessa avulsa: o CNPJ da chave é da SEFAZ, não do cliente → aviso, não recusa (Tarefa 1).
3. Tiny responde 200 com `status: Erro` → erro com o texto do Tiny, nunca "criada" (Tarefa 2).
4. Clique em Emitir com a nota alterada no Tiny depois do cartão → recusa e mostra de novo (Tarefa 3).
5. O tempo acaba no HS.OS com o DataCore ainda emitindo → repetir o mesmo pedido devolve o estado, não emite outra (Tarefas 3 e 4).

### Tarefa 1: regras da nota (DataCore)
**Files:** `backend/app/core/nota_guardi.py`, `backend/tests/test_nota_guardi_regras.py`
**Produces:** `NotaInvalida(ValueError)`; `ler_chave(texto) -> ChaveNota(chave, ano, mes, cnpj, modelo, serie, numero)`; `natureza_sugerida(tipo, uf, ie, pessoa) -> str` (CFOP); `NATUREZAS: dict[str, str]`; `naturezas_aceitas(tipo, uf) -> tuple[str, ...]`; `observacao_retorno(...)`, `observacao_venda(...) -> str`; `avisos_da_nota(...) -> list[str]`.
- [x] Testes de cada regra do spec, ver falhar, implementar, ver passar
- [x] Conferir contra as notas reais (só contagem na saída) e commit

### Tarefa 2: criar, ler e emitir no cliente do Tiny (DataCore)
**Files:** `backend/app/services/tiny_api.py`, `backend/tests/test_tiny_api_notas.py`
**Produces:** `TinyAPI.incluir_nota(nota: dict) -> str` (id no Tiny); `TinyAPI.emitir_nota(id_tiny: str) -> dict` (`situacao`, `chave_acesso`).
- [x] Testes com a `Sessao` falsa de `test_tiny_api_baixar.py`: corpo enviado; `enviar_email == "N"`; timeout, 5xx e JSON ilegível → `TinyConexaoPerdida` com **uma** chamada; `status: Erro` → `TinyAPIError`; 429 repete; token fora da mensagem
- [x] Extrair de `baixar_conta_receber` o POST sem repetição (`_post_sem_repetir(caminho, dados)`) e usar nos três; os testes da baixa seguem passando; commit

### Tarefa 3: estado e rotas (DataCore)
**Files:** `backend/migrations/026_notas_guardi.sql`, `backend/app/api/endpoints/nota_guardi.py`, `endpoints/__init__.py`, `main.py`, `core/config.py`, `core/security.py`, `backend/tests/test_nota_guardi_api.py`
**Produces:** tabela `operacao.notas_guardi` (`pedido uuid` único, `usuario_id`, `bot`, `tipo`, `conteudo jsonb`, `id_tiny`, `estado`, `impressao`, `erro`, datas); rotas:
- `POST /notas_guardi/previa` → nota resolvida e `avisos`, sem Tiny e sem gravar
- `POST /notas_guardi/` `{pedido, ...}` → cria, relê do Tiny, devolve `{id, estado, nota, impressao}`
- `GET /notas_guardi/{id}`
- `POST /notas_guardi/{id}/emitir` `{impressao}` → relê, compara e emite
- `ROTAS_DE_ESCRITA_DO_AGENTE` (par método e rota), só com estas três POST
- [x] Testes: agente em qualquer outra escrita segue 403; desligado → 503; fora da lista ou do papel → 403; mesmo `pedido` duas vezes → uma chamada ao Tiny; estado gravado **antes** da chamada; conexão perdida → `desconhecido` e novo emitir recusado; impressão diferente → 409
- [x] Implementar, rodar a suíte inteira, commit
- `TinyAPI.link_da_nota(id_tiny: str) -> str` (`nota.fiscal.obter.link.php`, leitura) entra aqui, com o PDF na resposta da emissão
- ⚠️ Precisa do Postgres de teste, que este PC não tem: roda no GitHub (`.github/workflows/testes.yml` do DataCore)

### Tarefa 4: ferramentas e cartões do Guardi (HS.OS)
**Files:** `backend/app/notas_guardi.py`, `sistemas/datacore.py`, `acoes.py`, `routers/mcp_bot.py`, `bots_pessoais.py`, `backend/tests/test_guardi_notas.py`
**Consumes:** rotas da Tarefa 3. **Produces:** ferramentas `nota_preparar` e `nota_situacao`; executores `("datacore", "nota_criar")` e `("datacore", "nota_emitir")`.
- [x] Testes: a prévia vira payload gravado; `nota_criar` cria o cartão de emitir; `nota_emitir` **nunca** entra em lote; o id da ação é o `pedido`; ferramenta some para quem o DataCore não libera
- [x] `criar_pendente(..., sozinho=True)` ignora `_lote_aberto` e não aceita outras depois; implementar, suíte, commit

### Tarefa 5: os dois cartões na tela (HS.OS)
**Files:** `frontend/src/lib/acoes.ts`, `acoes.test.ts`, `data/changelog.ts`, `docs/claude/guardi.md`
- [x] Testes de `cartaoDaAcao("nota_criar", …)` e `("nota_emitir", …)`: cliente, natureza, itens, total, avisos; o de emitir diz "Ao confirmar, a nota vai para a SEFAZ" e "Nenhum e-mail é enviado ao cliente"
- [x] Implementar, vitest, tsc, lint, build; commit

### O que mudou ao construir (23/12/2026)
- As ações são `datacore_nota_criar` e `datacore_nota_emitir`; as ferramentas, `datacore_nota_preparar` e
  `datacore_nota_situacao`. O módulo é `backend/app/notas_guardi.py`.
- O `pedido` é um UUID gerado ao preparar: o executor não recebe o id da ação.
- Em vez de `sozinho=True`, a lista fixa `acoes.SOZINHAS`: vale para quem quer que crie o cartão.
- A ferramenta some por `NOTAS_GUARDI_BOTS` (HS.OS); quem pode de fato é a lista do DataCore.
- Sem entrada no changelog ainda: desligado, ninguém percebe. Ela entra no dia em que ligar.

### Tarefa 6: ligar (com o Erick e o Financeiro)
- [ ] Entrada no changelog; republicar o `hsos-bot-<bot>` (o `toolFilter` lista as ferramentas)
- [ ] Respostas do Financeiro; banco e textos na configuração; migração; deploy; primeira nota acompanhada
