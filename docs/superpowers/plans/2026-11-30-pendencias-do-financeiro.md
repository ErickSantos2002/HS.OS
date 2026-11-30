# Plano — Pendências do Financeiro pelo Guardi

Spec: `docs/superpowers/specs/2026-11-30-pendencias-do-financeiro-design.md`.
Execução inline, um passo por vez, testes antes do código de cada passo.

1. **Migração `048_pendencias_financeiro.sql`** — `varreduras_tipo_check` com
   `financeiro_setor` e `financeiro_repasse`. Script `~/aplicar-hsos-048.py` (perfil
   admin, confere o CHECK no fim). Aplicar ANTES do deploy.
2. **`regras.py`** — `financeiro_setor`: padrão 08:10, limite 11:00; `financeiro_repasse`:
   limite 12:00 (o recado de manhã velha à tarde ainda é útil até o meio-dia, não depois).
   `Config.financeiro_setor`.
3. **`app/varredura/financeiro_setor.py`** (novo) — puro: `config()` da chave
   `pendencias_financeiro`, `mensagem_setor(dia)`, `texto_proibido(texto)` (guarda de
   conteúdo: meta, projeção, dividendo, DRE, prejuízo, lucro, margem, ritmo),
   `recado(texto)`, `mensagem_guardi(texto)`. Banco: `semear_setor`, `ao_entregar_setor`
   (cifra o texto, semeia um repasse por destinatário com Guardi), `entregar_repasse`
   (recado + `entregue` na mesma transação, condicionado ao carimbo).
4. **`dominio.py`** — semear o setor (savepoint, só com a chave ligada e destinatário);
   `SQL_RODANDO`/`SQL_FECHAR` tratam os dois tipos novos como o `financeiro` (não fecham
   por registro).
5. **`disparo.py`** — ramo `financeiro_setor` (válido: Erick ativo, atendido pelo Midas,
   chave ligada; zera a sessão; mensagem do setor) e ramo `financeiro_repasse` (válido:
   destinatário ativo, na chave, Guardi atual; recado; turno mudo só sem turno aberto).
6. **`conversations._quadro_entregue`** — inclui `financeiro_setor`, recebe o texto e
   chama `ao_entregar_setor`. Guarda de conteúdo barra o repasse e loga.
7. **`scripts/pendencias-financeiro.py`** — `--mostrar | --ligar <email>... | --desligar`,
   ensaio sem `--aplicar`, recusa quem não tem Guardi.
8. **Midas** — linha no `HEARTBEAT.md` (template) dizendo que o turno é do sistema e o
   que entra; `scripts/regravar-heartbeat-midas.py` (ensaio mostra o diff do vivo).
9. **Docs e changelog** — `docs/claude/midas-e-relatorios.md`, changelog 2.29.0.
10. **Verificação** — suíte inteira do backend, testes do front tocados; commit, push.
    Produção (depois do deploy, que é do Erick): 048 antes, ligar a chave, regravar o
    HEARTBEAT, conferir a 1ª manhã.
