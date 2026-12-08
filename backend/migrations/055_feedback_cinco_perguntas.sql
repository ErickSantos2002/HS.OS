-- 055_feedback_cinco_perguntas.sql — avaliação em cinco perguntas (08/12/2026)
--
-- Decisão do Erick, 08/12, véspera da abertura: uma nota de 0 a 10 não diz O QUE
-- foi bom ou ruim. Cada pesquisa (hsos | guardi) passa a ter cinco afirmações,
-- cada uma de 1 (discordo totalmente) a 5 (concordo totalmente), na ordem fixa
-- de `PERGUNTAS` em frontend/src/lib/feedback.ts. O comentário continua
-- obrigatório (≥ 20), agora como "O que mais melhoraria?".
--
-- ⚠️ Troca `nota` por `notas` sem conversão: só é seguro com a tabela VAZIA (a
--    rodada abre em 09/12 08:00). Com qualquer linha, a migração aborta.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-055.py

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.feedbacks) THEN
    RAISE EXCEPTION '055: feedbacks já tem respostas; trocar nota por notas perderia dados';
  END IF;
END $$;

ALTER TABLE public.feedbacks DROP COLUMN IF EXISTS nota;
ALTER TABLE public.feedbacks ADD COLUMN IF NOT EXISTS notas smallint[] NOT NULL
  CHECK (cardinality(notas) = 5 AND 1 <= ALL (notas) AND 5 >= ALL (notas));

COMMIT;

-- Conferir: SELECT column_name, data_type FROM information_schema.columns
--            WHERE table_name = 'feedbacks' ORDER BY ordinal_position;
