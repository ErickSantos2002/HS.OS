-- 051 — Vigia do Radar: dois tipos novos na fila de varreduras (07/12/2026)
--
-- `radar_diario` (dia útil, silencioso quando nada pede ação) e `radar_semanal`
-- (segunda, sempre entrega). Spec: docs/superpowers/specs/2026-12-07-radar-vigia-design.md
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy que semeia os tipos — sem ela o
-- CHECK recusa o INSERT; o semear engole a CheckViolation num savepoint e o
-- vigia simplesmente não roda (com um aviso no log).

BEGIN;

ALTER TABLE public.varreduras DROP CONSTRAINT IF EXISTS varreduras_tipo_check;
ALTER TABLE public.varreduras ADD CONSTRAINT varreduras_tipo_check
    CHECK (tipo IN ('manha', 'tarde', 'pedida', 'quadro', 'financeiro',
                    'financeiro_setor', 'financeiro_repasse',
                    'radar_diario', 'radar_semanal'));

COMMIT;
