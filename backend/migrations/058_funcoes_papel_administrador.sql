-- 058 — Duas funções do banco ainda testavam o papel 'super_admin'.
--
-- A 005_papeis_e_pessoas.sql renomeou os papéis para 'administrador' e
-- 'colaborador', mas não reescreveu estas funções, herdadas do 001. Como
-- 'super_admin' não existe mais no enum app_role, a comparação levanta
-- `invalid input value for enum app_role` na hora de rodar — para todo mundo.
--
-- O que isso custou: `GET /analytics/atividade` (que chama
-- get_user_agent_activity) respondeu 500 em toda chamada desde a 005. Ninguém
-- notou até 09/12/2026, quando a aba Erros do Analytics (4.7) passou a mostrar
-- os 500 do servidor. get_user_role não tem chamador hoje; vai junto para não
-- virar a próxima mina.

CREATE OR REPLACE FUNCTION public.get_user_agent_activity(_since timestamp with time zone)
 RETURNS TABLE(user_id uuid, agent_id text, session_count bigint, last_active timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_role(auth.uid(), 'administrador') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  RETURN QUERY
    SELECT c.user_id, c.agent_id, COUNT(*)::bigint AS session_count, MAX(c.created_at) AS last_active
    FROM public.conversations c
    WHERE c.created_at >= _since
    GROUP BY c.user_id, c.agent_id
    ORDER BY COUNT(*) DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_role(_user_id uuid)
 RETURNS app_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role FROM public.user_roles
  WHERE user_id = _user_id
  ORDER BY CASE role
    WHEN 'administrador' THEN 1
    WHEN 'colaborador' THEN 2
  END
  LIMIT 1
$function$;
