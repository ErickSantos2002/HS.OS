-- 063_guardi_combinado.sql — "Sobre você" do Guardi (#2826, PK-35, 22/12/2026)
--
-- O que a própria pessoa conta ao Guardi dela, a hora do resumo da manhã e o
-- silêncio das notificações. A linha também marca que a sugestão de preencher
-- já foi feita (uma vez só). Aditiva: sem ela, tudo segue no horário padrão.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.guardi_combinado (
  user_id       uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  chamar_de     text NOT NULL DEFAULT '' CHECK (length(chamar_de) <= 40),
  carteira      text NOT NULL DEFAULT '' CHECK (length(carteira) <= 200),
  estilo        text NOT NULL DEFAULT '' CHECK (length(estilo) <= 200),
  -- Até 08:00: às 08:30 a Nina junta os resumos no quadro da equipe.
  resumo_hora   time CHECK (resumo_hora BETWEEN '06:00' AND '08:00'),
  silencio_de   time,
  silencio_ate  time,
  sugerido_em   timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT silencio_inteiro CHECK ((silencio_de IS NULL) = (silencio_ate IS NULL))
);

ALTER TABLE public.guardi_combinado ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.guardi_combinado FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, UPDATE ON public.guardi_combinado TO service_role;

COMMIT;

-- Conferir: SELECT to_regclass('public.guardi_combinado');
