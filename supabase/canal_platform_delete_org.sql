-- Suppression définitive d'une entreprise VIDE par le propriétaire de la plateforme.
-- Refusée dès qu'il reste un compte, une maison ou un paiement.
CREATE OR REPLACE FUNCTION public.canal_platform_delete_org(p_org uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  t text;
  n bigint;
BEGIN
  IF public.canal_is_platform() IS NOT TRUE THEN
    RAISE EXCEPTION 'Action réservée au Super Admin plateforme';
  END IF;

  PERFORM 1 FROM public.canal_orgs WHERE id = p_org FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entreprise introuvable';
  END IF;

  FOREACH t IN ARRAY ARRAY['canal_users','canal_houses','canal_payments'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE org_id = $1', t) INTO n USING p_org;
    IF n > 0 THEN
      RAISE EXCEPTION 'Entreprise non vide : % ligne(s) dans %', n, t;
    END IF;
  END LOOP;

  -- Données annexes de cette entreprise (journal, réglages, échéances…)
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables b USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND c.column_name = 'org_id' AND b.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('canal_orgs','canal_users','canal_houses','canal_payments')
  LOOP
    EXECUTE format('DELETE FROM public.%I WHERE org_id = $1', t) USING p_org;
  END LOOP;

  DELETE FROM public.canal_orgs WHERE id = p_org;
END;
$function$;

REVOKE ALL ON FUNCTION public.canal_platform_delete_org(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.canal_platform_delete_org(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
