-- 061_push_vendo.sql — o iPhone diz qual conversa está na tela (PK-28, #2821)
--
-- O servidor deixa de mandar push para o aparelho que já está com a conversa
-- aberta. Aditiva; sem ela o push segue como era (toca sempre no iPhone).
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

ALTER TABLE public.push_subscriptions
  ADD COLUMN IF NOT EXISTS vendo_conversas text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS vendo_ate timestamptz;

-- Conferir: SELECT vendo_conversas, vendo_ate FROM public.push_subscriptions LIMIT 1;
