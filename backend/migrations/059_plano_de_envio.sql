-- 059_plano_de_envio.sql — a Nina com mãos: o Plano de envio (09/12/2026)
--
-- Spec: docs/superpowers/specs/2026-12-09-nina-plano-de-envio-design.md.
-- A Nina PREPARA, a pedido do Nicholson, um plano com recados pelo Guardi,
-- e-mails da caixa dele e ações em canal; nada sai sem o clique em
-- "Enviar tudo". Duas partes:
--
--   1. `agent_profiles.email_dono_id` — de quem é a CAIXA que o agente usa,
--      separado de `dono_id` (de quem é o Guardi). Reaproveitar o `dono_id`
--      faria a Nina ser tratada como Guardi (canal, varredura, listas).
--      Os Guardis copiam o `dono_id`; a Nina usa a do Nicholson.
--   2. `planos_envio` + `planos_envio_itens` — o cartão e cada item.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-059.py
-- Sem ela o `mcp_email` quebra (a coluna `email_dono_id` não existe): o
-- e-mail dos Guardis para de funcionar. Deploy sobe código, não schema.

BEGIN;

ALTER TABLE public.agent_profiles
  ADD COLUMN IF NOT EXISTS email_dono_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

UPDATE public.agent_profiles SET email_dono_id = dono_id
 WHERE dono_id IS NOT NULL AND email_dono_id IS NULL;

-- ⚠️ O UPDATE acima é UMA vez. Guardi criado depois (POST /bots-pessoais,
-- `publicar-bots-mcp.py`) só grava `dono_id`: sem este trigger ele nasceria
-- sem dono de caixa e o e-mail dele falharia sem erro (revisão, 09/12).
CREATE OR REPLACE FUNCTION public.email_dono_segue_dono() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.dono_id IS NOT NULL THEN
    NEW.email_dono_id := NEW.dono_id;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_email_dono_segue_dono ON public.agent_profiles;
CREATE TRIGGER trg_email_dono_segue_dono
  BEFORE INSERT OR UPDATE OF dono_id ON public.agent_profiles
  FOR EACH ROW EXECUTE FUNCTION public.email_dono_segue_dono();

UPDATE public.agent_profiles
   SET email_dono_id = '83bc4b9d-c002-49a3-b0e4-3e7c95f5f37c', email_ligado = true
 WHERE agent_id = 'nina';

CREATE TABLE IF NOT EXISTS public.planos_envio (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id      text NOT NULL,
  remetente_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  titulo        text NOT NULL,
  status        text NOT NULL DEFAULT 'pendente'
                CHECK (status IN ('pendente', 'enviado', 'cancelado', 'vencido')),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  decidido_em   timestamptz,
  mensagem_id   uuid                                   -- o cartão, na conversa do remetente
);

CREATE TABLE IF NOT EXISTS public.planos_envio_itens (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plano_id  uuid NOT NULL REFERENCES public.planos_envio(id) ON DELETE CASCADE,
  ordem     int NOT NULL,
  tipo      text NOT NULL CHECK (tipo IN ('recado', 'email', 'canal_criar', 'canal_escrever')),
  dados     jsonb NOT NULL DEFAULT '{}'::jsonb,        -- o resolvido: o que o cartão mostra e o envio usa
  ref_id    uuid,                                      -- recados.id ou email_pendentes.id
  marcado   boolean NOT NULL DEFAULT true,
  status    text NOT NULL DEFAULT 'pendente'
            CHECK (status IN ('pendente', 'enviado', 'pulado', 'erro')),
  erro      text,
  UNIQUE (plano_id, ordem)
);

ALTER TABLE public.planos_envio ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planos_envio_itens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.planos_envio, public.planos_envio_itens
    FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, UPDATE ON public.planos_envio, public.planos_envio_itens TO service_role;

COMMIT;

-- Conferir depois de aplicar:
--   SELECT email_dono_id FROM public.agent_profiles WHERE agent_id = 'nina';
--   SELECT count(*) FROM public.agent_profiles WHERE dono_id IS NOT NULL AND email_dono_id IS DISTINCT FROM dono_id;  -- 0
--   SELECT to_regclass('public.planos_envio'), to_regclass('public.planos_envio_itens');
