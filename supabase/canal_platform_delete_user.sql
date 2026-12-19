-- CITÉ PORT — suppression définitive d'un utilisateur par le Super Admin plateforme
-- Conserve les paiements et le journal, retire l'accès Auth et le profil applicatif.
CREATE OR REPLACE FUNCTION public.canal_platform_delete_user(
  p_user uuid,
  p_org uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_email text;
  v_name text;
  v_role text;
  v_deleted_at timestamptz := now();
BEGIN
  IF NOT public.canal_is_platform() THEN
    RAISE EXCEPTION 'Action réservée au Super Admin plateforme';
  END IF;

  IF p_user IS NULL OR p_org IS NULL THEN
    RAISE EXCEPTION 'Utilisateur ou entreprise manquant';
  END IF;

  IF p_user = auth.uid() THEN
    RAISE EXCEPTION 'Vous ne pouvez pas supprimer le compte actuellement connecté';
  END IF;

  SELECT lower(u.email), cu.name, cu.role
    INTO v_email, v_name, v_role
  FROM auth.users u
  JOIN public.canal_users cu ON cu.id = u.id
  WHERE u.id = p_user
    AND cu.org_id = p_org
  FOR UPDATE OF u, cu;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Compte introuvable dans cette entreprise';
  END IF;

  IF v_email IN ('makaladiele@gmail.com', 'papemakaladiel@gmail.com')
     OR v_role = 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Ce compte Super Admin est protégé et ne peut pas être supprimé ici';
  END IF;

  -- Les messages privés du compte sont supprimés.
  DELETE FROM public.canal_messages
  WHERE sender_id = p_user OR recipient_id = p_user;

  -- Les maisons restent présentes et deviennent non attribuées.
  UPDATE public.canal_houses
  SET agent_id = NULL
  WHERE agent_id = p_user;

  -- Les paiements sont conservés ; seule l'association au profil supprimé est retirée.
  UPDATE public.canal_payments
  SET agent_id = NULL
  WHERE agent_id = p_user;

  -- Trace d'audit indépendante du profil supprimé.
  INSERT INTO public.canal_log(at, user_id, action, entity, entity_id, details, org_id)
  VALUES (
    v_deleted_at,
    auth.uid(),
    'platform_user_permanently_deleted',
    'canal_users',
    p_user::text,
    jsonb_build_object(
      'deleted_user_id', p_user,
      'deleted_user_name', v_name,
      'deleted_user_email', v_email,
      'deleted_user_role', v_role,
      'preserved_payments', true,
      'deleted_messages', true
    ),
    p_org
  );

  DELETE FROM public.canal_users WHERE id = p_user AND org_id = p_org;
  DELETE FROM auth.users WHERE id = p_user;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_user_id', p_user,
    'email', v_email,
    'preserved_payments', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.canal_platform_delete_user(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.canal_platform_delete_user(uuid, uuid) TO authenticated;
