-- 069_backup_do_estudio.sql — a cópia do HS.Estúdio entra no guardião de backups (#2801, 23/12/2026)
--
-- `backups_execucao` só aceitava as duas origens de 26/11. Sem isto a cópia da
-- noite sobe, o registro dela é recusado e o guardião alerta "nenhum registro".
--
-- Pode rodar de novo.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, antes do deploy da API.

BEGIN;

ALTER TABLE public.backups_execucao DROP CONSTRAINT IF EXISTS backups_execucao_origem_check;
ALTER TABLE public.backups_execucao ADD CONSTRAINT backups_execucao_origem_check
  CHECK (origem IN ('banco-hsos', 'gateway', 'estudio'));

COMMIT;

-- Conferir: SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'backups_execucao_origem_check';
