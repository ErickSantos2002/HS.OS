# Plano — Guardi no ChamadosHS (spec `2026-12-14-guardi-chamadoshs-design.md`)

Cada passo com teste antes (`backend/tests/test_guardi_chamadoshs.py`,
`frontend/src/lib/acoes.test.ts`).

1. **Config e cliente.** `CHAMADOSHS_API_URL` (com `/api/v1`) e `CHAMADOSHS_URL`
   em `app/config.py`; `app/sistemas/chamadoshs.py` sobre `chamar_sistema`
   (`aud="chamadoshs"`, mensagens de 401/403/404 do solicitante).
2. **Regras puras** em `app/chamadoshs.py`: validar abrir (dois corpos),
   comentário, nota e id; conferir o chamado lido (cancelado, status para
   avaliar); textos da lista e do chamado; link; uma linha com teto.
3. **Ferramentas** no `hsos-bot-<bot>`: `FERRAMENTAS` em `routers/mcp_bot.py`
   e `FERRAMENTAS_BOT` em `app/email/regras.py`; despacho `_chamadoshs`.
4. **Executores** em `app/acoes.py`: `chamadoshs_abrir|comentar|cancelar|avaliar`,
   corpo por lista fixa; 409/428 do cancelar com mensagem própria.
5. **Capacidade**: `SISTEMAS`, `catalogo`, `ACOES`, assuntos e o despacho de
   `routers/meu_bot.py`.
6. **Front**: `cartaoDoChamadosHS` e o nome do sistema em `lib/acoes.ts`.
7. **AGENTS.md** do Guardi (ponteiro, dentro do teto) e
   `scripts/publicar-bots-mcp.py` (`chamadoshs` no `--ligar-sistema`,
   `--ligar-chamadoshs-todos`).
8. Changelog, `docs/claude/guardi.md`, suítes (pytest, vitest, lint), commit.
