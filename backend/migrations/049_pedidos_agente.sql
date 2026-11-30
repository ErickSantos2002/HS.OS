-- 049_pedidos_agente.sql — pedido com volta (30/11/2026)
--
-- Spec: docs/superpowers/specs/2026-11-30-pedido-com-volta-design.md.
-- Todo `avisar_administrador` vira um pedido. Quem pediu (`solicitante_id`) é
-- decidido pelo SERVIDOR (turno aberto com o agente, ou o dono do Guardi); nulo
-- quando ambíguo — o pedido abre sem volta. A resposta do administrador volta
-- como recado na conversa solicitante × agente, e a retomada é um turno do
-- agente disparado pela passada do disparador (porta única), com o mesmo lease
-- por carimbo e o mesmo adiamento do lembrete.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, ANTES do deploy —
--    ~/projetos/bancos/.venv/bin/python ~/aplicar-hsos-049.py
-- Sem ela, o alerta continua chegando (o registro do pedido é best-effort) e a
-- etapa das retomadas fica parada, sem derrubar a passada.

BEGIN;

CREATE TABLE IF NOT EXISTS public.pedidos_agente (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id                 text NOT NULL,
  solicitante_id           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assunto                  text NOT NULL,
  detalhe                  text NOT NULL DEFAULT '',
  gravidade                text NOT NULL DEFAULT 'atencao',
  status                   text NOT NULL DEFAULT 'aberto'
                           CHECK (status IN ('aberto', 'respondido', 'resolvido')),
  criado_em                timestamptz NOT NULL DEFAULT now(),
  fechado_por              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  fechado_em               timestamptz,
  resposta                 text,
  retomada                 text CHECK (retomada IN ('agendada', 'feita', 'pulada', 'erro')),
  retomar_em               timestamptz,
  retomada_pendente_desde  timestamptz,
  disparando_em            timestamptz
);

CREATE INDEX IF NOT EXISTS pedidos_agente_retomada_idx
    ON public.pedidos_agente (retomar_em) WHERE retomada = 'agendada';

ALTER TABLE public.pedidos_agente ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pedidos_agente FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.pedidos_agente TO service_role;

COMMIT;
