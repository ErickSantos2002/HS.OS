-- 060_agente_historico.sql — quem mudou o quê em cada agente (#2886, 22/12/2026)
--
-- Uma linha por campo mudado, gravada na mesma transação do PATCH /agents/{id}.
-- `origem` diz se o texto veio da proposta do próprio agente (quem aceita e
-- salva é sempre uma pessoa). Aditiva; o código funciona sem ela, só não grava.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.agente_historico (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quando    timestamptz NOT NULL DEFAULT now(),
  agent_id  text NOT NULL,
  user_id   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  origem    text NOT NULL DEFAULT 'pessoa' CHECK (origem IN ('pessoa', 'proposta')),
  campo     text NOT NULL,
  antes     jsonb,
  depois    jsonb
);

CREATE INDEX IF NOT EXISTS agente_historico_agente_idx
  ON public.agente_historico (agent_id, quando DESC);

ALTER TABLE public.agente_historico ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agente_historico FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT ON public.agente_historico TO service_role;

COMMIT;

-- Conferir: SELECT to_regclass('public.agente_historico');
