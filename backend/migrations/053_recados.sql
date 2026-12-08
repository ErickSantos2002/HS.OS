-- 053_recados.sql — recado pelo Guardi (08/12/2026)
--
-- Spec: docs/superpowers/specs/2026-12-08-recado-pelo-guardi-design.md.
-- Um especialista PREPARA (`recados`, pendente) e um cartão aparece na conversa
-- de quem pediu; o clique em Enviar cria um `recado_destinos` por pessoa, com o
-- recado verbatim na conversa dela com o próprio Guardi. Duas filas na mesma
-- linha, no molde da retomada do `pedidos_agente` (lease por carimbo + adiamento):
--   turno — o turno mudo do Guardi (contexto, NO_REPLY);
--   volta — quando pede resposta e a pessoa respondeu: turno do agente na
--           sessão de quem pediu.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-053.py
-- Sem ela a ferramenta recusa (a tabela não existe) e a etapa do disparador
-- registra o erro sem derrubar a passada.
--
-- A lista de quem pode mandar (`app_settings.recados`) é gravada pelo script de
-- aplicação, não aqui: é dado da instalação, não schema.

BEGIN;

CREATE TABLE IF NOT EXISTS public.recados (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id         text NOT NULL,
  remetente_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  destinatarios    jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{id, nome}] do preparo
  assunto          text NOT NULL,
  texto            text NOT NULL,
  pede_resposta    boolean NOT NULL DEFAULT false,
  status           text NOT NULL DEFAULT 'pendente'
                   CHECK (status IN ('pendente', 'enviado', 'cancelado', 'vencido')),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  decidido_em      timestamptz,
  mensagem_id      uuid                                  -- o cartão, na conversa do remetente
);

CREATE TABLE IF NOT EXISTS public.recado_destinos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recado_id        uuid NOT NULL REFERENCES public.recados(id) ON DELETE CASCADE,
  destinatario_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  guardi_id        text NOT NULL,
  mensagem_id      uuid,                                 -- o recado, na conversa do Guardi
  turno            text CHECK (turno IN ('agendado', 'feito', 'pulado', 'erro')),
  turno_em         timestamptz,
  turno_desde      timestamptz,                          -- primeiro adiamento
  resposta         text,
  respondido_em    timestamptz,
  volta            text CHECK (volta IN ('agendado', 'feito', 'pulado', 'erro')),
  volta_em         timestamptz,
  volta_desde      timestamptz,
  disparando_em    timestamptz,                          -- lease (turno e volta)
  UNIQUE (recado_id, destinatario_id)
);

CREATE INDEX IF NOT EXISTS recado_destinos_turno_idx
    ON public.recado_destinos (turno_em) WHERE turno = 'agendado';
CREATE INDEX IF NOT EXISTS recado_destinos_volta_idx
    ON public.recado_destinos (volta_em) WHERE volta = 'agendado';

ALTER TABLE public.recados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recado_destinos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recados, public.recado_destinos
    FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, UPDATE ON public.recados, public.recado_destinos TO service_role;

COMMIT;

-- Conferir depois de aplicar:
--   SELECT to_regclass('public.recados'), to_regclass('public.recado_destinos');
--   SELECT value FROM public.app_settings WHERE key = 'recados';
