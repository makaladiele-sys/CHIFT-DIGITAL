-- CITÉ PORT — verrouiller le rôle SUPER_ADMIN au seul compte principal.
-- À exécuter dans Supabase SQL Editor après avoir supprimé les autres Super Admin.
CREATE OR REPLACE FUNCTION public.canal_enforce_single_super_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_email text;
BEGIN
  IF NEW.role = 'SUPER_ADMIN' THEN
    SELECT lower(email) INTO v_email FROM auth.users WHERE id = NEW.id;
    IF coalesce(v_email, '') <> 'makaladiele@gmail.com' THEN
      RAISE EXCEPTION 'Un seul Super Admin est autorisé : makaladiele@gmail.com';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS canal_single_super_admin_guard ON public.canal_users;
CREATE TRIGGER canal_single_super_admin_guard
BEFORE INSERT OR UPDATE OF role ON public.canal_users
FOR EACH ROW EXECUTE FUNCTION public.canal_enforce_single_super_admin();

-- Empêche plusieurs profils SUPER_ADMIN, même avec le même e-mail.
CREATE UNIQUE INDEX IF NOT EXISTS canal_users_single_super_admin_idx
ON public.canal_users ((role))
WHERE role = 'SUPER_ADMIN';

