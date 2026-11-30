# Plano — Pedido com volta

Spec: `docs/superpowers/specs/2026-11-30-pedido-com-volta-design.md`. Inline, testes antes.

1. Migração `049_pedidos_agente.sql` + `~/aplicar-hsos-049.py` (aplicar antes do deploy).
2. `app/pedidos.py`: `quem_pediu` (decisão pura + SQL), textos (recado, retomada),
   `registrar`, `responder`, `resolver`, `etapa_retomadas`.
3. `mcp_alerta.avisar_administradores`: registra o pedido e põe `media pedido_agente`.
4. `app/routers/pedidos.py`: GET, responder, resolver (administrador); `main.py`.
5. `disparador_lembretes.passada`: etapa das retomadas (savepoint contra falta da 049).
6. `conversations`: run `hsos-pedido-` sem recuo; cabeçalho em `CABECALHOS_VARREDURA`.
7. Front: `lib/pedidos.ts`, `CartaoPedido.tsx`, tipo no `MediaAttachment`, ChatPage e
   celular. Teste do cartão.
8. Docs (`docs/claude/conversas.md` ou novo trecho), changelog 2.30.0, suíte, commit,
   merge, push. Produção: 049 antes do deploy.
