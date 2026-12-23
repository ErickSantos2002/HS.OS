-- Testes da 070: apagar pasta nunca aumenta quem vê o vídeo.
--
-- ⚠️ Roda num banco de rascunho. Termina em ROLLBACK.

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('22222222-2222-2222-2222-222222222222', 'ana@teste'),
    ('33333333-3333-3333-3333-333333333333', 'beto@teste');
INSERT INTO public.profiles (id, email, full_name) SELECT id, email, email FROM auth.users
    WHERE email LIKE '%@teste' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.app_settings (key, value) VALUES ('estudio_acesso',
    '{"usuarios": ["22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333"]}')
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

INSERT INTO public.estudio_pastas (id, nome, visibilidade, criado_por, pai_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', 'Equipe', 'equipe', '22222222-2222-2222-2222-222222222222', NULL),
    ('aaaaaaaa-0000-0000-0000-000000000002', 'Só da Ana', 'so_eu', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000001'),
    ('aaaaaaaa-0000-0000-0000-000000000003', 'Aberta dentro da fechada', 'equipe', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000002'),
    ('aaaaaaaa-0000-0000-0000-000000000004', 'Aberta dentro da aberta', 'equipe', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000001');
INSERT INTO public.estudio_projetos (projeto_id, dono_id, pasta_id) VALUES
    ('na-fechada', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000002'),
    ('na-de-dentro', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000003'),
    ('na-aberta', '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000004');

SET LOCAL ROLE authenticated;
SET LOCAL app.current_user_id = '22222222-2222-2222-2222-222222222222';
DO $$ DECLARE beto uuid := '33333333-3333-3333-3333-333333333333'; BEGIN
  BEGIN
    DELETE FROM public.estudio_pastas WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
    ASSERT false, 'a de dentro abriria para a equipe';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  ASSERT NOT public.estudio_pode_ver(beto, 'na-de-dentro');

  DELETE FROM public.estudio_pastas WHERE id = 'aaaaaaaa-0000-0000-0000-000000000003';
  ASSERT NOT public.estudio_pode_ver(beto, 'na-de-dentro'), 'sobe para a fechada';

  DELETE FROM public.estudio_pastas WHERE id = 'aaaaaaaa-0000-0000-0000-000000000002';
  ASSERT NOT public.estudio_pode_ver(beto, 'na-fechada'), 'não cai na pasta da equipe';
  ASSERT (SELECT pasta_id IS NULL FROM public.estudio_projetos WHERE projeto_id = 'na-fechada');

  DELETE FROM public.estudio_pastas WHERE id = 'aaaaaaaa-0000-0000-0000-000000000004';
  ASSERT public.estudio_pode_ver(beto, 'na-aberta'), 'pasta aberta continua subindo um nível';
END $$;
RESET ROLE;

ROLLBACK;

\echo 'OK — 070 passou'
