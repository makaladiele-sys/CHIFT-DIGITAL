// Edge Function « create-org-user » — version multi-réseaux.
// Appelée par l'app : db.functions.invoke('create-org-user', { body: { name, zone, email, password, role } })
// Le nouveau compte est TOUJOURS rattaché au réseau de l'administrateur qui l'appelle
// (le réseau n'est jamais lu dans le corps de la requête, donc impossible à falsifier).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // 1. Qui appelle ?
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return json({ error: "Connexion requise" }, 401);

  const { data: me } = await admin.from("canal_users")
    .select("tenant_id, role, active, deleted_at").eq("id", user.id).maybeSingle();
  if (!me || !me.active || me.deleted_at || !["ADMIN", "SUPER_ADMIN"].includes(me.role)) {
    return json({ error: "Réservé aux administrateurs" }, 403);
  }
  const { data: tenant } = await admin.from("tenants").select("status").eq("id", me.tenant_id).single();
  if (!tenant || !["trial", "active"].includes(tenant.status)) {
    return json({ error: "Abonnement suspendu : contactez le support" }, 403);
  }

  // 2. Validation des données
  let b: Record<string, string>;
  try { b = await req.json(); } catch { return json({ error: "Requête invalide" }, 400); }
  const name = String(b.name ?? "").trim().slice(0, 80);
  const zone = String(b.zone ?? "").trim().slice(0, 80);
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  // Seul le propriétaire du réseau peut créer un autre administrateur
  const role = b.role === "ADMIN" && me.role === "SUPER_ADMIN" ? "ADMIN" : "AGENT";
  if (name.length < 2) return json({ error: "Saisissez le nom." }, 400);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "E-mail invalide." }, 400);
  if (password.length < 8) return json({ error: "Mot de passe : 8 caractères minimum." }, 400);

  // 3. Création du compte, rattaché au réseau de l'appelant via app_metadata (non modifiable par l'utilisateur)
  const { data: created, error: e1 } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    app_metadata: { tenant_id: me.tenant_id },
    user_metadata: { name },
  });
  if (e1 || !created?.user) {
    const msg = /already|registered|exists/i.test(e1?.message ?? "")
      ? "Cet e-mail est déjà utilisé." : (e1?.message ?? "Création impossible.");
    return json({ error: msg }, 400);
  }

  // 4. La fiche canal_users est créée par le trigger ; on la complète. Le quota du réseau est vérifié par la base.
  const { error: e2 } = await admin.from("canal_users")
    .update({ name, zone, role, active: true })
    .eq("id", created.user.id).eq("tenant_id", me.tenant_id);
  if (e2) {
    await admin.auth.admin.deleteUser(created.user.id);   // on ne laisse pas de compte à moitié créé
    return json({ error: e2.message }, 400);
  }
  return json({ ok: true, id: created.user.id });
});
