-- 054_feedback.sql — feedback obrigatório dos colaboradores (08/12/2026)
--
-- Spec: docs/superpowers/specs/2026-12-08-feedback-obrigatorio-design.md.
-- Uma linha por pessoa, pesquisa (hsos | guardi) e rodada. A rodada é ligada
-- por `app_settings.feedback` (gravada à parte, quando o Erick mandar): sem ela
-- nada muda na tela.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-054.py

BEGIN;

CREATE TABLE IF NOT EXISTS public.feedbacks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pesquisa    text NOT NULL CHECK (pesquisa IN ('hsos', 'guardi')),
  rodada      text NOT NULL,
  nota        smallint NOT NULL CHECK (nota BETWEEN 0 AND 10),
  comentario  text NOT NULL CHECK (length(btrim(comentario)) >= 20),
  criado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, pesquisa, rodada)
);

ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedbacks FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT ON public.feedbacks TO service_role;

COMMIT;

-- Conferir: SELECT to_regclass('public.feedbacks');
