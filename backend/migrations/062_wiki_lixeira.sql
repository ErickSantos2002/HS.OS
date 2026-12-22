-- 062_wiki_lixeira.sql — documento apagado da base fica 30 dias (#2888, 22/12/2026)
--
-- Tabela à parte, e não uma coluna `deleted_at`: o documento apagado sai mesmo
-- de `wiki_documents`, então a TV, o guardião de briefings e as ferramentas dos
-- agentes não precisam aprender a ignorá-lo, e quem pode apagar continua sendo
-- decidido pela política de DELETE que já existe.
--
-- ⚠️ Aplicar ANTES do deploy: sem ela, apagar na base responde 503 (melhor que
-- apagar de vez prometendo lixeira).
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.wiki_lixeira (
  id          uuid PRIMARY KEY,                    -- o mesmo id do documento
  documento   jsonb NOT NULL,                      -- a linha inteira
  espaco      jsonb NOT NULL,                      -- o espaço, para recriá-lo se sumiu
  apagado_por uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  apagado_em  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS wiki_lixeira_quando_idx ON public.wiki_lixeira (apagado_em DESC);

ALTER TABLE public.wiki_lixeira ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wiki_lixeira FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT INSERT ON public.wiki_lixeira TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.wiki_lixeira TO service_role;

DROP POLICY IF EXISTS "quem apaga assina" ON public.wiki_lixeira;
CREATE POLICY "quem apaga assina" ON public.wiki_lixeira
  FOR INSERT TO authenticated WITH CHECK (apagado_por = auth.uid());

COMMIT;

-- Conferir: SELECT to_regclass('public.wiki_lixeira');
