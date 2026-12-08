# Feedback obrigatório — plano

> Execução inline (superpowers:executing-plans). Spec: `docs/superpowers/specs/2026-12-08-feedback-obrigatorio-design.md`.

**Global:** migração `054_feedback.sql` (RLS, só `service_role`); `nota` 0..10;
`comentario` com `length(btrim(...)) >= 20`; `UNIQUE (user_id, pesquisa, rodada)`;
pesquisas `hsos` e `guardi`; config `app_settings.feedback`; changelog `novidade`.

**Review Focus:** (1) isento nunca bloqueado; (2) comentário só de espaços
recusado; (3) segundo envio 409 sem duplicar; (4) Guardi bloqueado ainda recebe
lembrete (a trava é só no caminho da pessoa); (5) config ausente = nada muda.

### Task 1 — regra pura, migração, rotas
- `backend/app/feedback.py`: `estado(cfg: dict | None, agora, user_id, respondidas: set[str], tem_guardi: bool) -> dict` → `{"hsos": s, "guardi": s, "prazo": iso|None}`, `s ∈ {"ok","aviso","bloqueado"}`; `validar(pesquisa, nota, comentario) -> (nota, comentario)` (ValueError legível); SQL e `async estado_de(conn, user_id, agora)`, `async responder(conn, user_id, pesquisa, nota, comentario, rodada) -> bool`, `async resultados(conn, rodada)`; `async guardi_bloqueado(conn, agent_id, user_id, agora) -> bool`.
- `backend/app/routers/feedback.py`: `GET /feedback/estado`, `POST /feedback` (422 validação, 409 repetido, 409 sem rodada), `GET /feedback/resultados` (admin).
- Testes `tests/test_feedback.py`: estado em cada fase (antes do início, aviso, bloqueado, respondido, isento, sem Guardi, sem config); validação (nota fora, 19 chars, espaços); rota 409 no repetido.
- Commit `feat(feedback): regra, migração 054 e rotas`.

### Task 2 — trava do Guardi no servidor
- `conversations.py`: `anexar`, `enviar`, `comando` chamam `_exige_feedback_do_guardi(agent_id, usuario)` → 423 "Responda a avaliação do Guardi para voltar a conversar com ele." quando `guardi_bloqueado`.
- Teste: 423 só para o dono e só no bloqueado; o `disparar_turno` (lembrete) não passa por ela.
- Commit `feat(feedback): conversa com o Guardi travada até responder`.

### Task 3 — front
- `lib/feedback.ts` (`useEstadoFeedback`, `responderFeedback`), `components/feedback/FormularioFeedback.tsx` (nota 0–10 em botões, textarea com contador, botão só com ≥20 após trim), `PesquisaObrigatoria.tsx` (modal sem fechar no bloqueado; faixa no aviso) montado em `celular/CascaDoApp.tsx`; `AvaliacaoGuardi.tsx` no lugar do composer (bloqueado) ou acima dele (aviso) em `ChatPage.tsx` e `celular/TelaConversaAgente.tsx` quando `ehMeuGuardi`; aba Feedback em `SettingsPage.tsx`.
- Teste `src/test/feedback.test.tsx`: botão desabilitado com 19 caracteres e com espaços; envia nota e comentário; modal bloqueado não tem fechar.
- Changelog; commit `feat(feedback): pesquisa na tela, no Guardi e resultados`.

### Task 4 — produção
- Merge + push; `~/aplicar-hsos-054.py` (tabela, conferir); deploy; ligar a rodada (`app_settings.feedback` com `inicio`) **quando o Erick mandar**.
