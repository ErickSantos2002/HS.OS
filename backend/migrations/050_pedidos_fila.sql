-- 050_pedidos_fila.sql — fila de pendências do administrador (30/11/2026)
--
-- Completa o pedido com volta (049): status `em_andamento` (alguém pegou) e o
-- `motivo` de quem resolve sem responder, para a fila ter histórico.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-050.py

BEGIN;

ALTER TABLE public.pedidos_agente ADD COLUMN IF NOT EXISTS motivo text;
ALTER TABLE public.pedidos_agente ADD COLUMN IF NOT EXISTS em_andamento_por uuid
    REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.pedidos_agente ADD COLUMN IF NOT EXISTS em_andamento_em timestamptz;

ALTER TABLE public.pedidos_agente DROP CONSTRAINT IF EXISTS pedidos_agente_status_check;
ALTER TABLE public.pedidos_agente ADD CONSTRAINT pedidos_agente_status_check
    CHECK (status IN ('aberto', 'em_andamento', 'respondido', 'resolvido'));

CREATE INDEX IF NOT EXISTS pedidos_agente_fila_idx
    ON public.pedidos_agente (status, criado_em DESC);

COMMIT;
