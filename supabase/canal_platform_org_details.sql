-- CITÉ PORT — détails sécurisés des entreprises pour la console plateforme
-- À exécuter dans Supabase > SQL Editor après validation.
CREATE OR REPLACE FUNCTION public.canal_platform_org_details(p_org uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.canal_is_platform() THEN
    RAISE EXCEPTION 'Réservé à la plateforme';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.canal_orgs WHERE id = p_org) THEN
    RAISE EXCEPTION 'Entreprise introuvable';
  END IF;

  SELECT jsonb_build_object(
    'organization', (
      SELECT to_jsonb(o)
      FROM public.canal_orgs o
      WHERE o.id = p_org
    ),
    'users', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', u.id,
          'name', u.name,
          'email', u.email,
          'phone', u.phone,
          'role', u.role,
          'active', u.active,
          'created_at', u.created_at,
          'deleted_at', u.deleted_at,
          'zone', u.zone
        )
        ORDER BY u.created_at DESC
      )
      FROM public.canal_users u
      WHERE u.org_id = p_org
    ), '[]'::jsonb),
    'houses_count', (
      SELECT count(*) FROM public.canal_houses h
      WHERE h.org_id = p_org AND h.deleted_at IS NULL
    ),
    'activity', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'at', l.at,
          'user_id', l.user_id,
          'action', l.action,
          'entity', l.entity,
          'entity_id', l.entity_id,
          'details', l.details
        )
        ORDER BY l.at DESC
      )
      FROM (
        SELECT at, user_id, action, entity, entity_id, details
        FROM public.canal_log
        WHERE org_id = p_org
        ORDER BY at DESC
        LIMIT 100
      ) l
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.canal_platform_org_details(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.canal_platform_org_details(uuid) TO authenticated;
