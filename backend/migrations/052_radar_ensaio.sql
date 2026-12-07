-- 052 — Ensaio do vigia do Radar: `pedida_por = 'ensaio'` (07/12/2026)
--
-- O deploy é à tarde e o vigia tem limite às 10:00: a linha de ensaio
-- (`backend/scripts/ensaiar-vigia-radar.py`) leva `pedida_por = 'ensaio'` e o
-- disparo a deixa passar do limite. Até aqui `pedida_por` só existia na
-- varredura `pedida` (agenda | nina); passa a valer também no `radar_*` de ensaio.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do ensaio — sem ela o INSERT do script falha
-- no CHECK (nada mais depende dela).

BEGIN;

ALTER TABLE public.varreduras DROP CONSTRAINT IF EXISTS varreduras_pedida_por_check;
ALTER TABLE public.varreduras ADD CONSTRAINT varreduras_pedida_por_check
    CHECK (pedida_por IN ('agenda', 'nina', 'ensaio'));

ALTER TABLE public.varreduras DROP CONSTRAINT IF EXISTS varreduras_pedida_coerente;
ALTER TABLE public.varreduras ADD CONSTRAINT varreduras_pedida_coerente
    CHECK (CASE WHEN tipo = 'pedida' THEN pedida_por IN ('agenda', 'nina')
                WHEN tipo IN ('radar_diario', 'radar_semanal')
                     THEN pedida_por IS NULL OR pedida_por = 'ensaio'
                ELSE pedida_por IS NULL END);

COMMIT;
