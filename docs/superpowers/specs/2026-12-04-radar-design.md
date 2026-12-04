# Radar — inteligência de mercado (template da DN.IA), 04/12/2026

**Origem:** remix de novembro do DN.OS, `public/templates/radar/` (IDENTITY, SOUL,
TOOLS). Pedido do Erick: trazer "como eles deixaram".

## Decisões

- **SOUL e IDENTITY fiéis ao template**, com `{{COMPANY_*}}` preenchidos e os agentes
  que não existem aqui (Rock, Kira, Milo) trocados por Atlas, Midas e Flow. O
  "Every Session / Load" e o `notify-orchestrator-onboarding` saíram (mecânica do DN.OS).
- **`AGENTS.md` é o núcleo dos nossos especialistas**, não o da DN.IA: aquele manda chamar
  `channel-broadcast`, skills `dnos-*`, `update_plan` e `ask_user`, que aqui não existem
  ou travam o turno.
- **Cinco arquivos** (nasce na 2026.10.34): ferramentas como seção do `AGENTS.md`; bloco
  do time no `AGENTS.md`; `USER.md` com 1.113 caracteres (teto 4.000).
- **Escopo a partir do Midas** lido do gateway: sem bancos de negócio, sem relatórios
  financeiros, anexos próprios, `web_search` + `web_fetch` abertos (ofício dele), exec e
  escrita negados (PK-05), `memory_search` negado como no Midas (alcança conversas de
  outras sessões).
- **Acesso e líder copiados do Midas:** Nicholson e Erick; líder Nina; DeepSeek.
- **`web_fetch` ligado no gateway** (`tools.web.fetch.enabled`): os outros 28 o negam por
  agente; conferido com `tools.effective`.
- **Provedor de busca:** Parallel Free (sem chave), escolhido pelo Erick.

## Armadilha que custou

`escopo_mcp_do_agente` punha `web_search`/`web_fetch`/`x_search` no deny de TODO
especialista, e o `_deny_de_mcp` preservava o que já estava lá. A primeira publicação
de anexos depois da criação deixou o Radar sem internet (deny ganha de alsoAllow). Hoje a
internet posta explicitamente no `alsoAllow` vence as duas regras — só ela; exec e escrita
continuam vencendo o alsoAllow. Testes em `backend/tests/test_radar.py`.

Código: `backend/app/agentes/radar.py`, `backend/scripts/criar-radar.py`.
