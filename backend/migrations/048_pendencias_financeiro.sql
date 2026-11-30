-- 048_pendencias_financeiro.sql — pendências do Financeiro pelo Guardi (30/11/2026)
--
-- Spec: docs/superpowers/specs/2026-11-30-pendencias-do-financeiro-design.md.
-- Dois tipos novos na mesma fila da varredura (037/040):
--   financeiro_setor    turno do Midas, na sessão do Erick, que escreve só as
--                       pendências do Financeiro (baixa, cobrança, calendário);
--   financeiro_repasse  um por destinatário (Leandro, Lidisay): o servidor grava o
--                       texto do Midas como recado na conversa com o Guardi dele.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy que semeia os tipos —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-048.py
-- A semeadura do setor roda em savepoint (como a 040): código antes da migração
-- não derruba a varredura dos Guardis, só deixa o setor parado.

BEGIN;

ALTER TABLE public.varreduras DROP CONSTRAINT IF EXISTS varreduras_tipo_check;
ALTER TABLE public.varreduras ADD CONSTRAINT varreduras_tipo_check
    CHECK (tipo IN ('manha', 'tarde', 'pedida', 'quadro', 'financeiro',
                    'financeiro_setor', 'financeiro_repasse'));

COMMIT;
