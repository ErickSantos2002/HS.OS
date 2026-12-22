-- 067_push_vendo_por_pessoa.sql — quem lê no computador não recebe no celular
-- (PK-50, #2821, 22/12/2026)
--
-- A 061 guardava o "estou vendo" na inscrição de push do próprio iPhone, então
-- só calava aquele iPhone. Aqui ele é da PESSOA: qualquer aba, de qualquer
-- aparelho, com ou sem push ligado, cala todos os aparelhos dela.
-- As colunas `vendo_*` da 061 deixam de ser usadas (ficam, sem efeito).
--
-- Aditiva; sem ela o push segue tocando sempre.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO — python ~/aplicar-hsos-067.py --aplicar

BEGIN;

-- Uma linha por aba aberta numa conversa. Vale até `ate`; sair apaga.
CREATE TABLE IF NOT EXISTS public.push_vendo (
  user_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  aparelho  text NOT NULL,
  conversas text[] NOT NULL,
  ate       timestamptz NOT NULL,
  PRIMARY KEY (user_id, aparelho)
);

-- As conversas com aviso possivelmente ainda na bandeja do aparelho.
CREATE TABLE IF NOT EXISTS public.push_abertos (
  user_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversa   text NOT NULL,
  enviado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, conversa)
);

ALTER TABLE public.push_vendo   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_abertos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_vendo, public.push_abertos FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_vendo, public.push_abertos TO service_role;

-- `sabe_fechar`: o app daquele aparelho entende o push que só apaga avisos.
-- `fechos`: quantos desses ele já recebeu em `fechos_dia` (o Chrome tem cota).
ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS sabe_fechar boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fechos      int     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fechos_dia  date;

COMMIT;

-- Conferir: SELECT to_regclass('public.push_vendo'), to_regclass('public.push_abertos');
