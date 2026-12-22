-- 066_registro_admin.sql — quem mudou o quê (#2834, PK-43, 22/12/2026)
--
-- Responde "quem deu ao agente X acesso ao banco Y, e quando" (ISO 27001). Quem
-- grava é `app/registro.py`, depois de cada mudança que deu certo.
--
-- ⚠️ Só se acrescenta: sem UPDATE nem DELETE para a aplicação, senão o registro
-- não prova nada. `quem` não é chave estrangeira de propósito: apagar a conta
-- não pode apagar o que ela fez, e `quem_nome` guarda o nome da época.
-- Aditiva: sem ela, tudo segue funcionando e a aba diz que não está ligada.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.registro_admin (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  quando    timestamptz NOT NULL DEFAULT now(),
  quem      uuid NOT NULL,
  quem_nome text NOT NULL,
  assunto   text NOT NULL,
  acao      text NOT NULL,
  alvo      text NOT NULL,
  detalhes  jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS registro_admin_quando ON public.registro_admin (quando DESC);

ALTER TABLE public.registro_admin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registro_admin FROM PUBLIC, anon, authenticated, service_role, hsos_agente;
GRANT SELECT, INSERT ON public.registro_admin TO service_role;

COMMIT;

-- Conferir: SELECT has_table_privilege('service_role', 'public.registro_admin', 'DELETE');  -- f
