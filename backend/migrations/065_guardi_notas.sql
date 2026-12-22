-- 065_guardi_notas.sql — baú de anotações do Guardi (#2828, PK-38, 22/12/2026)
--
-- "Anota a placa", "guarda a medida": o que a pessoa quer achar depois, sem
-- ocupar o MEMORY.md, que entra em todo turno e tem teto. Só se lê quando
-- alguém procura. Aditiva: sem ela, o Guardi diz que o baú não está ligado.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.guardi_notas (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  texto      text NOT NULL CHECK (length(texto) BETWEEN 1 AND 1000),
  criado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guardi_notas_da_pessoa ON public.guardi_notas (user_id, id DESC);

ALTER TABLE public.guardi_notas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guardi_notas FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.guardi_notas TO service_role;

COMMIT;

-- Conferir: SELECT to_regclass('public.guardi_notas');
