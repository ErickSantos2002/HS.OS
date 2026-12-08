-- Ficha do agente (item 4.6 do cartão 2880, 08/12/2026; do DN.OS, migração
-- 20261120190000_ficha_dos_minds). Só os três campos da ficha: histórico e
-- propostas do próprio agente ficaram para depois.
ALTER TABLE public.agent_profiles
  ADD COLUMN IF NOT EXISTS responsabilidades text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS quando_chamar text,
  ADD COLUMN IF NOT EXISTS quando_nao_chamar text;
