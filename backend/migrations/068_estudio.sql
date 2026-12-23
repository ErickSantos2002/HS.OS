-- 068_estudio.sql — HS.Estúdio: pastas, projetos, looks e turnos (#2801, 23/12/2026)
--
-- Junta as cinco migrações do dn.estudio (02 a 29/10/2026). Os vídeos moram na
-- VPS de vídeo; aqui fica só a organização. O que muda em relação ao original:
-- `estudio_projetos.dono_id`, projeto sem pasta visível só ao dono e ao
-- administrador (lá era de toda a equipe) e a tabela `estudio_turnos`.
--
-- Quem entra: administrador ou `app_settings.estudio_acesso` =
-- {"usuarios": ["<uuid>", ...]}. Ausente ou malformada = só administrador.
--
-- ⚠️ Pasta "só eu" some até para o administrador, de propósito.
--
-- Aditiva. Pode rodar de novo.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO.

BEGIN;

CREATE TABLE IF NOT EXISTS public.estudio_pastas (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome          text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 60),
  cor           text CHECK (cor IS NULL OR cor ~ '^#[0-9a-fA-F]{6}$'),
  ordem         integer NOT NULL DEFAULT 0,
  visibilidade  text NOT NULL DEFAULT 'equipe' CHECK (visibilidade IN ('equipe', 'so_eu', 'pessoas')),
  pessoas       uuid[] NOT NULL DEFAULT '{}',
  pai_id        uuid REFERENCES public.estudio_pastas(id) ON DELETE SET NULL,
  criado_por    uuid DEFAULT auth.uid(),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_estudio_pastas_pai ON public.estudio_pastas (pai_id) WHERE pai_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.estudio_projetos (
  projeto_id     text PRIMARY KEY CHECK (projeto_id ~ '^[a-z0-9-]{3,64}$'),
  dono_id        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  pasta_id       uuid REFERENCES public.estudio_pastas(id) ON DELETE SET NULL,
  arquivado      boolean NOT NULL DEFAULT false,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid DEFAULT auth.uid(),
  atualizado_em  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_estudio_projetos_pasta ON public.estudio_projetos (pasta_id) WHERE pasta_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_estudio_projetos_dono ON public.estudio_projetos (dono_id);

CREATE TABLE IF NOT EXISTS public.estudio_looks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome       text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 1 AND 60),
  grade      jsonb NOT NULL,
  criado_por uuid DEFAULT auth.uid(),
  criado_em  timestamptz NOT NULL DEFAULT now()
);

-- O turno em que um agente mexeu num projeto. `automatico`: o motor acordou a
-- Cora quando a análise acabou; age pela pessoa, só naquele projeto.
CREATE TABLE IF NOT EXISTS public.estudio_turnos (
  turn_id     uuid PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  projeto_id  text,
  tipo        text NOT NULL CHECK (tipo IN ('pessoa', 'automatico')),
  session_key text NOT NULL,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  -- Começo da última chamada do turno: diz se o agente já viu a análise pronta.
  visto_em    timestamptz,
  -- Só do aviso automático: o gateway aceitou. Nulo = reservado e ainda não entregue.
  disparado_em timestamptz
);
CREATE INDEX IF NOT EXISTS idx_estudio_turnos_projeto ON public.estudio_turnos (projeto_id, criado_em DESC);

-- ── As regras ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.estudio_pode_usar(_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (
    public.has_role(_uid, 'administrador')
    OR EXISTS (
      SELECT 1 FROM public.app_settings
       WHERE key = 'estudio_acesso' AND jsonb_typeof(value -> 'usuarios') = 'array'
         AND (value -> 'usuarios') ? _uid::text
    )
  );
$$;

-- Ver a pasta = ver ela e todas as de cima.
CREATE OR REPLACE FUNCTION public.estudio_ve_pasta(_pasta uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH RECURSIVE cadeia AS (
    SELECT p.id, p.pai_id, p.visibilidade, p.pessoas, p.criado_por, 1 AS n
      FROM public.estudio_pastas p WHERE p.id = _pasta
    UNION ALL
    SELECT p.id, p.pai_id, p.visibilidade, p.pessoas, p.criado_por, c.n + 1
      FROM public.estudio_pastas p JOIN cadeia c ON p.id = c.pai_id
     WHERE c.n < 10
  )
  SELECT _uid IS NOT NULL AND EXISTS (SELECT 1 FROM cadeia)
     AND NOT EXISTS (
       SELECT 1 FROM cadeia
        WHERE (visibilidade = 'equipe' OR criado_por = _uid
               OR (visibilidade = 'pessoas' AND _uid = ANY (pessoas))) IS NOT TRUE
     );
$$;

-- A organização de um projeto (dono e pasta) deixa esta pessoa vê-lo?
-- O dono sempre vê: outra pessoa pode guardar o vídeo dele numa pasta fechada.
CREATE OR REPLACE FUNCTION public.estudio_ve_linha(_dono uuid, _pasta uuid, _uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.estudio_pode_usar(_uid) AND (COALESCE(_dono = _uid, false) OR CASE
    WHEN _pasta IS NOT NULL THEN public.estudio_ve_pasta(_pasta, _uid)
    ELSE public.has_role(_uid, 'administrador')
  END);
$$;

CREATE OR REPLACE FUNCTION public.estudio_pode_ver(_uid uuid, _projeto text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT public.estudio_ve_linha(p.dono_id, p.pasta_id, _uid)
       FROM public.estudio_projetos p WHERE p.projeto_id = _projeto),
    COALESCE(public.has_role(_uid, 'administrador'), false));
$$;

-- ── Pastas: 3 níveis, sem ciclo; apagar sobe tudo um nível ───────────────────
CREATE OR REPLACE FUNCTION public.estudio_pastas_arvore()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  nivel_do_pai int := 0;
  altura int := 0;
  atual uuid := NEW.pai_id;
BEGIN
  IF NEW.pai_id IS NULL THEN RETURN NEW; END IF;
  WHILE atual IS NOT NULL LOOP
    IF atual = NEW.id THEN RAISE EXCEPTION 'Uma pasta não pode ficar dentro dela mesma'; END IF;
    nivel_do_pai := nivel_do_pai + 1;
    IF nivel_do_pai > 10 THEN EXIT; END IF;
    SELECT pai_id INTO atual FROM public.estudio_pastas WHERE id = atual;
  END LOOP;
  IF TG_OP = 'UPDATE' THEN
    WITH RECURSIVE abaixo AS (
      SELECT id, 1 AS n FROM public.estudio_pastas WHERE pai_id = NEW.id
      UNION ALL
      SELECT p.id, a.n + 1 FROM public.estudio_pastas p JOIN abaixo a ON p.pai_id = a.id WHERE a.n < 10
    ) SELECT coalesce(max(n), 0) INTO altura FROM abaixo;
  END IF;
  IF nivel_do_pai + 1 + altura > 3 THEN
    RAISE EXCEPTION 'Pastas vão até 3 níveis';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS estudio_pastas_arvore ON public.estudio_pastas;
CREATE TRIGGER estudio_pastas_arvore BEFORE INSERT OR UPDATE OF pai_id ON public.estudio_pastas
  FOR EACH ROW EXECUTE FUNCTION public.estudio_pastas_arvore();

CREATE OR REPLACE FUNCTION public.estudio_pastas_sobe_ao_apagar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.estudio_pastas SET pai_id = OLD.pai_id, atualizado_em = now() WHERE pai_id = OLD.id;
  UPDATE public.estudio_projetos SET pasta_id = OLD.pai_id, atualizado_em = now() WHERE pasta_id = OLD.id;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS estudio_pastas_sobe_ao_apagar ON public.estudio_pastas;
CREATE TRIGGER estudio_pastas_sobe_ao_apagar BEFORE DELETE ON public.estudio_pastas
  FOR EACH ROW EXECUTE FUNCTION public.estudio_pastas_sobe_ao_apagar();

-- Só quem criou muda quem vê e move a pasta; ninguém troca o dono.
CREATE OR REPLACE FUNCTION public.estudio_pastas_guarda()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;  -- o servidor e os gatilhos do banco
  IF NEW.criado_por IS DISTINCT FROM OLD.criado_por THEN
    RAISE EXCEPTION 'O dono da pasta não muda';
  END IF;
  IF (NEW.visibilidade IS DISTINCT FROM OLD.visibilidade OR NEW.pessoas IS DISTINCT FROM OLD.pessoas)
     AND OLD.criado_por IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Só quem criou a pasta muda quem vê';
  END IF;
  IF NEW.pai_id IS DISTINCT FROM OLD.pai_id AND OLD.criado_por IS DISTINCT FROM auth.uid()
     AND pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Só quem criou a pasta pode movê-la';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS estudio_pastas_guarda ON public.estudio_pastas;
CREATE TRIGGER estudio_pastas_guarda BEFORE UPDATE ON public.estudio_pastas
  FOR EACH ROW EXECUTE FUNCTION public.estudio_pastas_guarda();

-- ── RLS, com as mesmas funções ───────────────────────────────────────────────
ALTER TABLE public.estudio_pastas   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estudio_projetos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estudio_looks    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estudio_turnos   ENABLE ROW LEVEL SECURITY;

-- ⚠️ O primeiro ramo existe pelo INSERT ... RETURNING: `estudio_ve_pasta` é
-- STABLE e não enxerga a linha recém-criada. Sem ele ninguém cria pasta.
DROP POLICY IF EXISTS estudio_pastas_ver ON public.estudio_pastas;
CREATE POLICY estudio_pastas_ver ON public.estudio_pastas FOR SELECT TO authenticated
  USING (public.estudio_pode_usar(auth.uid()) AND (
    (criado_por = auth.uid() AND (pai_id IS NULL OR public.estudio_ve_pasta(pai_id, auth.uid())))
    OR public.estudio_ve_pasta(id, auth.uid())));

DROP POLICY IF EXISTS estudio_pastas_criar ON public.estudio_pastas;
CREATE POLICY estudio_pastas_criar ON public.estudio_pastas FOR INSERT TO authenticated
  WITH CHECK (public.estudio_pode_usar(auth.uid()) AND criado_por = auth.uid()
    AND (pai_id IS NULL OR public.estudio_ve_pasta(pai_id, auth.uid())));

DROP POLICY IF EXISTS estudio_pastas_mexer ON public.estudio_pastas;
CREATE POLICY estudio_pastas_mexer ON public.estudio_pastas FOR UPDATE TO authenticated
  USING (public.estudio_pode_usar(auth.uid()) AND public.estudio_ve_pasta(id, auth.uid()))
  WITH CHECK (public.estudio_pode_usar(auth.uid())
    AND (visibilidade = 'equipe' OR criado_por = auth.uid()
         OR (visibilidade = 'pessoas' AND auth.uid() = ANY (pessoas)))
    AND (pai_id IS NULL OR public.estudio_ve_pasta(pai_id, auth.uid())));

DROP POLICY IF EXISTS estudio_pastas_apagar ON public.estudio_pastas;
CREATE POLICY estudio_pastas_apagar ON public.estudio_pastas FOR DELETE TO authenticated
  USING (public.estudio_pode_usar(auth.uid()) AND (criado_por = auth.uid()
    OR (visibilidade = 'equipe' AND public.has_role(auth.uid(), 'administrador')
        AND public.estudio_ve_pasta(id, auth.uid()))));

DROP POLICY IF EXISTS estudio_projetos_ver ON public.estudio_projetos;
CREATE POLICY estudio_projetos_ver ON public.estudio_projetos FOR SELECT TO authenticated
  USING (public.estudio_ve_linha(dono_id, pasta_id, auth.uid()));
DROP POLICY IF EXISTS estudio_projetos_criar ON public.estudio_projetos;
CREATE POLICY estudio_projetos_criar ON public.estudio_projetos FOR INSERT TO authenticated
  WITH CHECK (dono_id = auth.uid() AND public.estudio_ve_linha(dono_id, pasta_id, auth.uid()));
DROP POLICY IF EXISTS estudio_projetos_organizar ON public.estudio_projetos;
CREATE POLICY estudio_projetos_organizar ON public.estudio_projetos FOR UPDATE TO authenticated
  USING (public.estudio_ve_linha(dono_id, pasta_id, auth.uid()))
  WITH CHECK (public.estudio_ve_linha(dono_id, pasta_id, auth.uid()));

DROP POLICY IF EXISTS estudio_looks_usar ON public.estudio_looks;
CREATE POLICY estudio_looks_usar ON public.estudio_looks FOR ALL TO authenticated
  USING (public.estudio_pode_usar(auth.uid())) WITH CHECK (public.estudio_pode_usar(auth.uid()));

REVOKE ALL ON public.estudio_pastas, public.estudio_projetos, public.estudio_looks, public.estudio_turnos
  FROM PUBLIC, anon, authenticated, hsos_agente;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estudio_pastas, public.estudio_looks TO authenticated;
GRANT SELECT, INSERT ON public.estudio_projetos TO authenticated;
-- sem `dono_id`: ninguém toma o projeto do outro
GRANT UPDATE (pasta_id, arquivado, atualizado_por, atualizado_em) ON public.estudio_projetos TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.estudio_pastas, public.estudio_projetos,
  public.estudio_looks, public.estudio_turnos TO service_role;

REVOKE ALL ON FUNCTION public.estudio_pode_usar(uuid), public.estudio_ve_pasta(uuid, uuid),
  public.estudio_ve_linha(uuid, uuid, uuid), public.estudio_pode_ver(uuid, text) FROM PUBLIC, anon, hsos_agente;
GRANT EXECUTE ON FUNCTION public.estudio_pode_usar(uuid), public.estudio_ve_pasta(uuid, uuid),
  public.estudio_ve_linha(uuid, uuid, uuid), public.estudio_pode_ver(uuid, text) TO authenticated, service_role;

COMMIT;

-- Conferir: SELECT public.estudio_pode_usar(user_id) FROM public.user_roles WHERE role = 'administrador';
