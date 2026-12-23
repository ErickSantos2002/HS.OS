-- 070_pasta_apagada_nao_abre_video.sql — apagar pasta nunca aumenta quem vê (#2801, 23/12/2026)
--
-- Na 068, apagar uma pasta subia tudo um nível. Pasta "só eu" dentro de uma
-- "todos do Estúdio": os vídeos caíam na de cima e a equipe inteira passava a
-- ver. E subpasta aberta, protegida só pela de cima, virava raiz e abria.
--
-- Agora, ao apagar pasta fechada: os vídeos vão para "sem pasta" (dono e
-- administrador) e, se houver subpasta que passaria a ser vista por mais gente,
-- a pessoa resolve a subpasta antes. Pasta aberta continua subindo um nível.
--
-- Pode rodar de novo.
--
-- ⚠️ APLICAR COMO SUPERUSUÁRIO, antes do deploy.

BEGIN;

CREATE OR REPLACE FUNCTION public.estudio_pastas_sobe_ao_apagar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  fechada boolean := OLD.visibilidade <> 'equipe';
BEGIN
  IF fechada AND EXISTS (SELECT 1 FROM public.estudio_pastas WHERE pai_id = OLD.id AND visibilidade <> 'so_eu') THEN
    RAISE EXCEPTION 'Dentro dela há pasta que mais gente passaria a ver. Mova ou apague as de dentro antes';
  END IF;
  UPDATE public.estudio_pastas SET pai_id = OLD.pai_id, atualizado_em = now() WHERE pai_id = OLD.id;
  UPDATE public.estudio_projetos SET pasta_id = CASE WHEN fechada THEN NULL ELSE OLD.pai_id END, atualizado_em = now()
   WHERE pasta_id = OLD.id;
  RETURN OLD;
END $$;

COMMIT;
