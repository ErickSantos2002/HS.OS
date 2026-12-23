-- Testes da 068: quem usa o estúdio e quem vê cada projeto.
--
-- ⚠️ Roda num banco de rascunho. Termina em ROLLBACK.

\set ON_ERROR_STOP on

BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('11111111-1111-1111-1111-111111111111', 'admin@teste'),
    ('22222222-2222-2222-2222-222222222222', 'ana@teste'),
    ('33333333-3333-3333-3333-333333333333', 'beto@teste'),
    ('44444444-4444-4444-4444-444444444444', 'fora@teste');
INSERT INTO public.profiles (id, email, full_name) SELECT id, email, email FROM auth.users
    WHERE email LIKE '%@teste' ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role) VALUES
    ('11111111-1111-1111-1111-111111111111', 'administrador'),
    ('22222222-2222-2222-2222-222222222222', 'colaborador'),
    ('33333333-3333-3333-3333-333333333333', 'colaborador'),
    ('44444444-4444-4444-4444-444444444444', 'colaborador');

CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS
  $$ SELECT (repeat(n::text, 8)||'-'||repeat(n::text, 4)||'-'||repeat(n::text, 4)||'-'||repeat(n::text, 4)||'-'||repeat(n::text, 12))::uuid $$;

-- 1. sem a configuração, ou com ela estragada: só o administrador
DO $$ BEGIN
  DELETE FROM public.app_settings WHERE key = 'estudio_acesso';
  ASSERT public.estudio_pode_usar(pg_temp.u(1)), 'administrador entra sem estar na lista';
  ASSERT NOT public.estudio_pode_usar(pg_temp.u(2)), 'sem lista, colaborador não entra';
  ASSERT NOT public.estudio_pode_usar(NULL), 'sem pessoa, não entra';
  INSERT INTO public.app_settings (key, value) VALUES ('estudio_acesso', to_jsonb('22222222-2222-2222-2222-222222222222'::text));
  ASSERT NOT public.estudio_pode_usar(pg_temp.u(2)), 'texto solto não é lista';
  UPDATE public.app_settings SET value = '{"usuarios":"22222222-2222-2222-2222-222222222222"}' WHERE key = 'estudio_acesso';
  ASSERT NOT public.estudio_pode_usar(pg_temp.u(2)), 'texto em usuarios não é lista';
  UPDATE public.app_settings SET value = '{"usuarios":["22222222-2222-2222-2222-222222222222","33333333-3333-3333-3333-333333333333"]}'
   WHERE key = 'estudio_acesso';
  ASSERT public.estudio_pode_usar(pg_temp.u(2)), 'quem está na lista entra';
  ASSERT NOT public.estudio_pode_usar(pg_temp.u(4)), 'quem está fora não entra';
END $$;

INSERT INTO public.estudio_pastas (id, nome, visibilidade, pessoas, criado_por) VALUES
    (pg_temp.u(5), 'Da equipe', 'equipe',  '{}', pg_temp.u(2)),
    (pg_temp.u(6), 'Só a Ana',  'so_eu',   '{}', pg_temp.u(2)),
    (pg_temp.u(7), 'Ana e Beto','pessoas', ARRAY[pg_temp.u(3)], pg_temp.u(2));
INSERT INTO public.estudio_pastas (id, nome, visibilidade, criado_por, pai_id) VALUES
    (pg_temp.u(8), 'Dentro da fechada', 'equipe', pg_temp.u(2), pg_temp.u(6));
INSERT INTO public.estudio_pastas (id, nome, visibilidade, criado_por) VALUES (pg_temp.u(9), 'Só o Beto', 'so_eu', pg_temp.u(3));
INSERT INTO public.estudio_projetos (projeto_id, dono_id, pasta_id) VALUES
    ('solto-ana', pg_temp.u(2), NULL), ('na-equipe', pg_temp.u(2), pg_temp.u(5)),
    ('so-da-ana', pg_temp.u(2), pg_temp.u(6)), ('dos-dois', pg_temp.u(2), pg_temp.u(7)),
    ('herda-fechada', pg_temp.u(2), pg_temp.u(8)), ('da-ana-no-beto', pg_temp.u(2), pg_temp.u(9));

-- 2. a tabela de quem vê o quê: (pessoa, projeto, vê?)
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT * FROM (VALUES
    (2, 'solto-ana', true),  (3, 'solto-ana', false),     (1, 'solto-ana', true),
    (2, 'na-equipe', true),  (3, 'na-equipe', true),      (4, 'na-equipe', false),
    -- ⚠️ "só eu" some até para o administrador
    (2, 'so-da-ana', true),  (3, 'so-da-ana', false),     (1, 'so-da-ana', false),
    (3, 'dos-dois', true),   (1, 'dos-dois', false),
    (2, 'herda-fechada', true), (3, 'herda-fechada', false), (1, 'herda-fechada', false),
    -- o Beto guardou o vídeo da Ana na pasta fechada dele: a dona não perde o próprio vídeo
    (2, 'da-ana-no-beto', true), (3, 'da-ana-no-beto', true), (1, 'da-ana-no-beto', false),
    -- projeto que o banco não conhece: só o administrador
    (2, 'nao-existe', false), (1, 'nao-existe', true), (4, 'solto-ana', false)
  ) AS t(quem, projeto, ve) LOOP
    ASSERT public.estudio_pode_ver(pg_temp.u(c.quem), c.projeto) = c.ve,
      format('pessoa %s, projeto %s: esperava %s', c.quem, c.projeto, c.ve);
  END LOOP;
END $$;

-- 3. pela RLS é a mesma regra
SET LOCAL ROLE authenticated;
SET LOCAL app.current_user_id = '33333333-3333-3333-3333-333333333333';
DO $$ DECLARE vistos text[]; BEGIN
  SELECT array_agg(projeto_id ORDER BY projeto_id) INTO vistos FROM public.estudio_projetos;
  ASSERT vistos = ARRAY['da-ana-no-beto', 'dos-dois', 'na-equipe'], format('Beto viu %s', vistos);
  -- criar pasta devolvendo a linha (no original isto ficou 16 dias quebrado)
  INSERT INTO public.estudio_pastas (nome, criado_por) VALUES ('Do Beto', '33333333-3333-3333-3333-333333333333') RETURNING ARRAY[nome] INTO vistos;
  BEGIN
    INSERT INTO public.estudio_projetos (projeto_id, dono_id) VALUES ('forjado', '22222222-2222-2222-2222-222222222222');
    ASSERT false, 'não se cria projeto em nome de outra pessoa';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.estudio_projetos SET dono_id = '33333333-3333-3333-3333-333333333333' WHERE projeto_id = 'na-equipe';
    ASSERT false, 'ninguém toma o projeto do outro';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.estudio_pastas SET visibilidade = 'so_eu' WHERE nome = 'Da equipe';
    ASSERT false, 'só quem criou muda quem vê';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN
    PERFORM 1 FROM public.estudio_turnos;
    ASSERT false, 'turno é só do servidor';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- 4. três níveis, sem ciclo; apagar pasta não apaga vídeo
DO $$ DECLARE t uuid; p uuid; BEGIN
  INSERT INTO public.estudio_pastas (nome, criado_por, pai_id) VALUES ('N3', pg_temp.u(2), pg_temp.u(8)) RETURNING id INTO t;
  BEGIN
    INSERT INTO public.estudio_pastas (nome, criado_por, pai_id) VALUES ('N4', pg_temp.u(2), t);
    ASSERT false, 'quarto nível não entra';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN
    UPDATE public.estudio_pastas SET pai_id = t WHERE id = pg_temp.u(6);
    ASSERT false, 'ciclo não entra';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  DELETE FROM public.estudio_pastas WHERE id = pg_temp.u(8);
  SELECT pasta_id INTO p FROM public.estudio_projetos WHERE projeto_id = 'herda-fechada';
  ASSERT p = pg_temp.u(6), 'o vídeo sobe um nível, não some';
END $$;

ROLLBACK;

\echo 'OK — 068 passou'
