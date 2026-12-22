-- 064_resposta_metricas.sql — tempo e tokens de cada resposta (#2811, PK-22, 22/12/2026)
--
-- Uma linha por resposta de agente, medida no `chat.history` que o `/reply` já
-- lê. Existe porque a `agent_runs` guarda só 7 dias e não tem os tokens.
-- Aditiva: sem ela, a resposta é gravada do mesmo jeito e só a medida se perde.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.resposta_metricas (
  run_id         text PRIMARY KEY,
  message_id     uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  quando         timestamptz NOT NULL DEFAULT now(),
  agent_id       text NOT NULL,
  user_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  modelo         text,
  rotina         boolean NOT NULL DEFAULT false,  -- varredura, pedido, recado: ninguém esperava
  total_ms       integer NOT NULL,
  modelo_ms      integer,                         -- nulos: o turno não coube no histórico lido
  ferramentas_ms integer,
  passos         smallint NOT NULL,
  tokens_entrada integer NOT NULL DEFAULT 0,
  tokens_cache   integer NOT NULL DEFAULT 0,
  tokens_saida   integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS resposta_metricas_quando_idx ON public.resposta_metricas (quando);

ALTER TABLE public.resposta_metricas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resposta_metricas FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT ON public.resposta_metricas TO service_role;

COMMIT;

-- Conferir: SELECT to_regclass('public.resposta_metricas');
