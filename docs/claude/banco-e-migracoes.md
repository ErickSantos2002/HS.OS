# Banco e migrações

> Movido do `CLAUDE.md` da raiz em 21/12/2026. Leia antes de mexer na área.

- **O schema já foi extraído do Supabase e vive em `backend/migrations/`.** São dois arquivos, e a
  ordem importa: `000_compat_supabase.sql` (escrito à mão — recria os roles `authenticated`/`anon`/
  `service_role`/`sandbox_exec`, o schema `auth` com `auth.uid()`, e as extensões) e
  `001_initial_schema.sql` (gerado do dump — 69 tabelas, 3 views, 191 policies, 32 FKs). Sem o `000`,
  o `001` falha com 213 erros. Validado num Postgres 18 limpo com 0 erros. **Não edite o `001`** —
  ele é gerado por `_origem/regerar-001.sh`; mudanças de schema vão na `002+`. Ver
  `backend/migrations/README.md`.
- **O banco de origem está vazio.** As 69 tabelas e o `auth.users` têm 0 linhas — a migração é 100%
  de estrutura. Não existe conta de usuário cadastrada em lugar nenhum.
- **Se mantiver RLS, todo request autenticado precisa emitir `SET LOCAL app.current_user_id`** antes
  de qualquer query, senão `auth.uid()` devolve `NULL` e as policies negam. O setting **não** pode se
  chamar `app.current_role` — `current_role` é palavra reservada e o `SET LOCAL` dá erro de sintaxe.
- **`.env` não é mais versionado** (corrigido na reestruturação). Cada lado tem o seu:
  `frontend/.env` e `backend/.env`, ambos ignorados, com `.env.example` versionado ao lado.
- Os docs citam a tag de restauração `v1.0-pre-consolidacao` (commit `34f4a7e8`). **Ela não existe
  neste repositório** — o remix veio sem histórico (2 commits). Não conte com esse rollback.

⚠️ **Nada aplica migração sozinho. Deploy sobe código, não schema** — e a diferença fica
invisível até alguém usar a rota. Em 18/09/2026 o chat estava quebrado **havia duas semanas**:
a `016_seq_depois.sql` é de 09/09, o código que consulta a coluna subiu no deploy de 11/09, e a
coluna nunca foi criada em produção. Todo `POST /conversations/{id}/send` estourava com
`column "seq_depois" does not exist` antes mesmo de falar com o gateway. Ninguém viu porque
**entre 04/09 e 18/09 nenhuma pessoa usou o chat** — quem exercitou a rota foi o CEO.

É a mesma doença já catalogada aqui para os crons (*"rota que não tinha UM chamador"*) e para a
`agent_context_state`, um andar acima: **rota que só o usuário final exercita é bomba-relógio**,
porque a verificação que existe não passa por ela.

Ao mexer em migração, a conferência é contra o banco, não contra a pasta:

```bash
# o que o código espera × o que o banco tem — roda da máquina do Erick
cd ~/projetos/bancos && ./.venv/bin/python -c "
import bancos
print(bancos.uma_linha('hsos', \"SELECT EXISTS(SELECT 1 FROM information_schema.columns \"
      \"WHERE table_name='agent_runs' AND column_name='seq_depois')\"))"
```

⚠️ **E aplicar exige superusuário** — o `hsos_app` não tem `CREATE` em `public`. O Claude
continua **sem ler** o `admin.toml`, mas desde 13/10/2026 **ele mesmo roda** a migração (decisão
do Erick): um script `~/aplicar-hsos-NNN.py` que usa `bancos.conectar(..., perfil="admin")`
sozinho, executado com o Python do venv do cadastro —
`~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-NNN.py`. Com o `python3` do sistema
falha em `No module named 'psycopg'`. No PC Windows o Python do venv é `~/projetos/bancos/.venv/Scripts/python.exe`. O script deve **conferir o efeito** ao final
(rodar a consulta que estava falhando), não só dizer que executou.
