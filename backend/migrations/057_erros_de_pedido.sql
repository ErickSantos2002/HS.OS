-- 057_erros_de_pedido.sql — rastro do erro que chegou a alguém (09/12/2026)
--
-- Item 4.7 do cartão 2880 (aba Erros do Analytics). Spec:
-- docs/superpowers/specs/2026-12-08-aba-erros-design.md.
--
-- Até aqui nenhum erro de pedido deixava rastro no banco: existia só na tela de
-- quem pediu e no log do serviço. Uma linha por erro, gravada fora do caminho
-- da resposta (app/erros_de_pedido.py). NUNCA o texto da conversa: `detalhe` é
-- o motivo técnico curto (exceção do gateway, rota do 500).
--
-- `run_id` + `motivo` únicos: a tela e o coletor de respostas colhem o mesmo
-- run e podiam gravar o mesmo erro duas vezes.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-057.py

BEGIN;

CREATE TABLE IF NOT EXISTS public.erros_de_pedido (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quando      timestamptz NOT NULL DEFAULT now(),
  agent_id    text,
  user_id     uuid,
  recurso     text NOT NULL
              CHECK (recurso IN ('chat', 'canal', 'varredura', 'briefing', 'servidor')),
  motivo      text NOT NULL,
  detalhe     text CHECK (detalhe IS NULL OR length(detalhe) <= 500),
  referencia  text,
  run_id      text
);

CREATE INDEX IF NOT EXISTS erros_de_pedido_quando_idx
  ON public.erros_de_pedido (quando DESC);
CREATE UNIQUE INDEX IF NOT EXISTS erros_de_pedido_run_motivo_idx
  ON public.erros_de_pedido (run_id, motivo) WHERE run_id IS NOT NULL;

ALTER TABLE public.erros_de_pedido ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erros_de_pedido FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, DELETE ON public.erros_de_pedido TO service_role;

COMMIT;

-- Conferir: SELECT to_regclass('public.erros_de_pedido');
