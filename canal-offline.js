/* CITÉ PORT – Réseau canal
   Couche complémentaire : mode hors connexion + synchronisation, « Non attribuée », suppression sécurisée des comptes.
   À charger APRÈS le script principal et le correctif existant, juste avant </body>. Ne pas utiliser "use strict". */
(function () {
  /* ---------- État ---------- */
  let BASE = null, OPS = [], pendingN = 0, offlineData = false, syncing = false, loading = false, renders = 0, lastSnap = 0, lastRef = 0, hch = null;
  const NEEDS_NET = 'Cette action nécessite une connexion Internet.';

  /* ---------- Utilitaires ---------- */
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
      return (c == 'x' ? r : (r & 3 | 8)).toString(16);
    });
  const isAuth = e => /JWT|PGRST30[12]|not authenticated/i.test((e && e.code || '') + ' ' + (e && e.message || ''));
  const isNet = e => !navigator.onLine || /failed to fetch|networkerror|network request failed|load failed|timeout|abort/i.test(String(e && e.message || e || ''));
  const hasToken = () => { try { return Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)); } catch (_) { return false; } };
  const idle = () => !$('dlg').open && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || '');
  const live = o => o.status != 'rejected';

  /* ---------- IndexedDB : instantané des données + file d'attente ---------- */
  const idb = () => idb.p || (idb.p = new Promise((ok, ko) => {
    const r = indexedDB.open('canal-offline', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('q', { keyPath: 'key' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  }));
  const tx = async (s, m, f) => {
    const d = await idb();
    return new Promise((ok, ko) => {
      const t = d.transaction(s, m), r = f(t.objectStore(s));
      t.oncomplete = () => ok(r && r.result);
      t.onerror = t.onabort = () => ko(t.error);
    });
  };
  const kvGet = k => tx('kv', 'readonly', s => s.get(k));
  const kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
  const kvDel = k => tx('kv', 'readwrite', s => s.delete(k));
  const qAll = () => tx('q', 'readonly', s => s.getAll());
  const qGet = k => tx('q', 'readonly', s => s.get(k));
  const qPut = o => tx('q', 'readwrite', s => s.put(o));
  const qDel = k => tx('q', 'readwrite', s => s.delete(k));
  const qClear = () => tx('q', 'readwrite', s => s.clear());

  /* ---------- Comptes supprimés : gardés pour afficher les noms dans l'historique, masqués partout ailleurs ---------- */
  const wrapU = arr => {
    const dead = arr.filter(u => u.deleted_at), alive = arr.filter(u => !u.deleted_at);
    alive.dead = dead;
    alive.find = function (fn) { return Array.prototype.find.call(this, fn) || dead.find(fn); };
    return alive;
  };
  const allB = all;
  all = async function (t, f) { const r = await allB(t, f); return t == 'canal_users' ? wrapU(r) : r; };

  /* ---------- Bandeau d'état ---------- */
  const st = document.createElement('style');
  st.textContent = '#net{position:sticky;top:0;z-index:6;color:#fff;padding:8px 12px;border-radius:10px;margin:0 0 8px;font-size:13px;font-weight:600;text-align:center;cursor:pointer}.lbl{display:block;color:var(--mut);margin:2px 0 4px;font-size:12px}.chips{flex-wrap:wrap}';
  document.head.append(st);
  const net = document.createElement('div');
  net.id = 'net'; net.hidden = true;
  document.querySelector('header').after(net);
  net.onclick = () => { if (navigator.onLine) load(); };

  function updateNet() {
    const pend = OPS.filter(live).length, rej = OPS.length - pend, off = !navigator.onLine || offlineData;
    pendingN = pend;
    let t = '', c = '';
    if (off) { t = '⚠ Hors connexion' + (pend ? ' · ' + pend + ' opération(s) en attente' : ' · vos saisies sont conservées sur l’appareil'); c = '#c97a06'; }
    else if (pend) { t = '↻ ' + pend + ' opération(s) en attente de synchronisation (toucher pour synchroniser)'; c = '#0a6be0'; }
    else if (rej) { t = '⚠ ' + rej + ' opération(s) rejetée(s) par le serveur : voir « Plus »'; c = '#c0392b'; }
    net.hidden = !t; net.textContent = t; net.style.background = c;
  }
  async function refreshOps() {
    try { OPS = (await qAll()).sort((a, b) => a.seq - b.seq); } catch (_) { OPS = []; }
    updateNet();
  }

  /* ---------- Données locales = données du serveur + opérations en attente ---------- */
  const capture = () => { BASE = { H: H.slice(), D: D.slice(), P: P.slice() }; };
  async function saveSnap() {
    try {
      await kvSet('snap', { ts: Date.now(), me, U: [...U, ...(U.dead || [])], H: BASE.H, D: BASE.D, P: BASE.P, S, DIR, M, L, msgOK });
      lastSnap = Date.now();
    } catch (_) {}
  }
  async function recompute() {
    await refreshOps();
    if (!BASE) return;
    const ops = OPS.filter(live);
    if (!ops.length) { H = BASE.H.slice(); D = BASE.D.slice(); P = BASE.P.slice(); return; }
    const h = BASE.H.map(x => ({ ...x })), d = BASE.D.slice(), p = BASE.P.slice();
    const dueOf = id => d.filter(x => x.house_id == id).reduce((t, x) => t + x.amount, 0) - p.filter(x => x.house_id == id && !x.cancelled_at).reduce((t, x) => t + x.amount, 0);
    for (const o of ops) {
      if (o.type == 'house') {
        const i = h.findIndex(x => x.id == o.row.id);
        if (i >= 0) h[i] = { ...h[i], ...o.row };
        else { h.push({ ...o.row, created_at: o.at }); d.push({ house_id: o.row.id, month: o.at.slice(0, 7) + '-01', amount: o.row.fee }); }
      } else if (!p.some(x => x.client_id == o.id)) {
        p.push({
          id: o.id, client_id: o.id, house_id: o.house, agent_id: me.id, amount: o.amount, method: o.method, paid_at: o.at,
          reference: o.ref || null, motif: o.motif || 'Abonnement canal', balance_after: dueOf(o.house) - o.amount,
          receipt_no: 'PROV-' + o.id.slice(0, 6).toUpperCase(), cancelled_at: null, cancel_reason: null, remitted_at: null, _pending: true
        });
      }
    }
    H = h.sort((a, b) => a.name.localeCompare(b.name));
    D = d;
    P = p.sort((a, b) => b.paid_at.localeCompare(a.paid_at));
  }

  /* ---------- Synchronisation ---------- */
  async function syncCore() {
    const out = { ok: 0, rej: 0, auth: false };
    if (syncing) return out;
    syncing = true;
    try {
      const { data: { session } } = await db.auth.getSession();
      if (!session) { out.auth = true; return out; }
      let bill = false;
      for (const o of OPS.filter(live)) {
        let err = null;
        try {
          if (o.type == 'house') {
            const r = await db.from('canal_houses').upsert(o.row, { onConflict: 'id' });
            err = r.error; if (!err) bill = true;
          } else {
            if (bill) { await db.rpc('canal_bill'); bill = false; }
            const r = await db.rpc('canal_pay', { p_house: o.house, p_amount: o.amount, p_method: o.method, p_ref: o.ref || null, p_motif: o.motif || null, p_client: o.id, p_paid_at: o.at });
            err = r.error;
          }
        } catch (e) { err = e; }
        if (!err) { await qDel(o.key); out.ok++; }
        else if (isNet(err) || isAuth(err)) { out.auth = isAuth(err); break; }
        else { o.status = 'rejected'; o.error = err.message || String(err); await qPut(o); out.rej++; }
      }
    } finally { syncing = false; await refreshOps(); }
    return out;
  }

  /* ---------- Chargement : serveur si possible, sinon instantané local ---------- */
  const loadB = load;
  async function loadOffline() {
    const s = await kvGet('snap').catch(() => null);
    if (!s) {
      $('nav').hidden = true;
      $('main').innerHTML = card('Hors connexion', '<p>Aucune donnée locale sur cet appareil. Connectez-vous une première fois avec Internet pour activer le mode hors connexion.</p><button class="btn b" data-reload="1">Réessayer</button>');
      updateNet(); return;
    }
    offlineData = true;
    me = s.me; U = wrapU(s.U); H = s.H; D = s.D; P = s.P; S = s.S || {}; DIR = s.DIR || []; M = s.M || []; L = s.L || []; msgOK = !!s.msgOK; rc = {};
    capture(); await recompute(); render(); updateNet();
  }
  load = async function () {
    if (loading) return;
    loading = true;
    try {
      if (!navigator.onLine) return await loadOffline();
      await refreshOps();
      let s = null;
      if (!syncing && OPS.some(live)) s = await syncCore();
      const r0 = renders;
      await loadB();
      const m = $('main').textContent || '';
      const failed = renders == r0 && (/Chargement impossible/.test(m) || (/Se connecter/.test(m) && hasToken()));
      if (failed && await kvGet('snap').catch(() => null)) return await loadOffline();
      if (renders == r0) return; // compte bloqué ou écran de connexion : on ne montre jamais de données locales
      offlineData = false; lastRef = Date.now(); capture(); await saveSnap(); await recompute(); listenHouses();
      if (OPS.some(live)) render(); else updateNet();
      const msg = s ? [s.ok ? s.ok + ' opération(s) synchronisée(s)' : '', s.rej ? s.rej + ' rejetée(s) : voir « Plus »' : '', s.auth ? 'Session expirée : reconnectez-vous' : ''].filter(Boolean).join(' · ') : '';
      if (msg) toast(msg);
    } finally { loading = false; }
  };

  const renderB = render;
  render = function () { renders++; renderB(); updateNet(); };

  const refreshB = refresh;
  refresh = async function () {
    await refreshB();
    lastRef = Date.now();
    capture();
    if (OPS.some(live)) await recompute();
    else if (Date.now() - lastSnap > 30000) saveSnap();
    if (tab == 1 && $('list')) $('list').innerHTML = listX();
    else if (OPS.some(live) && idle()) render();
  };

  /* Temps réel : une maison ajoutée ou modifiée sur un appareil apparaît sur les autres (recouvreur, admin, super admin) */
  function listenHouses() {
    try {
      if (!db || !db.channel || (hch && db.getChannels().includes(hch))) return;
      const go = () => { clearTimeout(listenHouses.t); listenHouses.t = setTimeout(() => refresh(), 800); };
      hch = db.channel('canal-houses-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'canal_houses' }, go)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'canal_dues' }, go)
        .subscribe();
    } catch (_) {}
  }

  /* ---------- Maisons : « Non attribuée » clair, visible, filtrable ---------- */
  const pendH = () => new Set(OPS.filter(o => live(o) && o.type == 'house').map(o => o.row.id));
  const houseRowX = (h, pend) => row(h.name,
    `${esc(h.address)} · ${h.agent_id ? esc(who(h.agent_id)) : '<b>Non attribuée</b>'}${h.active ? '' : ' · Résilié'}${pend.has(h.id) ? ' · ⏳ à synchroniser' : ''}<br>${late(h)}`,
    (due(h) ? btn('pay', h.id, 'Encaisser') : '') +
    (h.phone ? link('tel:' + esc(h.phone), 'Appeler') + (due(h) ? link(wa(h.phone, `Bonjour ${h.name}, votre abonnement canal présente un solde de ${F(due(h))}. Merci. CITÉ PORT`), 'Relancer') : '') : '') +
    (admin() ? btn('house', h.id, 'Modifier') : ''));
  const listX = () => {
    const pend = pendH(), qq = q.toLowerCase();
    return H.filter(h => (h.name + ' ' + h.address + ' ' + h.phone).toLowerCase().includes(qq) &&
      (flt == 0 || (flt == 1 ? due(h) : flt == 2 ? !due(h) : !h.agent_id))).map(h => houseRowX(h, pend)).join('') || '<p>Aucune maison.</p>';
  };
  const maisonsView = () => `<input id="search" placeholder="Rechercher : nom, adresse, téléphone" value="${esc(q)}">` +
    '<div class="chips">' + ['Toutes', 'Impayées', 'À jour', 'Non attribuées'].map((t, k) => `<button class="mini ${k == flt ? 'on' : ''}" data-flt="${k}">${t}</button>`).join('') + '</div>' +
    card('Maisons', `<div id="list">${listX()}</div>`) + (admin() ? '<button class="btn b" data-act="house">Ajouter une maison</button>' : '');
  document.addEventListener('input', e => {
    if (e.target.id == 'search' && tab == 1) { e.stopImmediatePropagation(); q = e.target.value; $('list').innerHTML = listX(); }
  }, true);

  /* ---------- Recouvreurs : bouton Supprimer ---------- */
  const canDel = u => me.role == 'SUPER_ADMIN' || (me.role == 'ADMIN' && u.role == 'AGENT');
  const agentsView = () => card('Recouvreurs', U.filter(u => u.id != me.id).map(u => row(u.name + (u.active ? '' : ' (bloqué)'), esc(u.zone) + '<br>' + stat(u.id),
    btn('fiche', u.id, 'Fiche') + (held(u.id).length ? btn('remit', u.id, 'Valider le versement') : '') + btn('user', u.id, 'Modifier') + (canDel(u) ? btn('delete', u.id, 'Supprimer') : ''))).join('')) +
    '<button class="btn b" data-act="newagent">➕ Ajouter un recouvreur</button>';
  const viewB = view;
  view = function () {
    if (tab == 1) return maisonsView();
    if (tab == 3 && admin()) return agentsView();
    return viewB();
  };

  /* ---------- Fenêtres : libellés du formulaire maison, reçu provisoire, suppression ---------- */
  const openB = open;
  open = function (a, id) {
    if (a == 'delete') {
      const u = U.find(x => x.id == id);
      if (!u) return;
      cur = { a: 'delete', id };
      document.body.append($('toast'));
      $('dlg').innerHTML = `<h2>Supprimer le compte de ${esc(u.name)} ?</h2><p>La connexion de ce compte sera supprimée définitivement et ses maisons repasseront à « Non attribuée ». L’historique des paiements et des messages est conservé.</p><small class="lbl">Impossible s’il s’agit du dernier administrateur ou si des espèces n’ont pas été versées.</small><input id="dc" placeholder="Tapez SUPPRIMER pour confirmer" autocomplete="off"><button class="btn" style="background:#c0392b" data-ok="1">Supprimer définitivement</button><button class="btn b" data-close="1">Retour</button>`;
      $('dlg').showModal();
      return;
    }
    openB(a, id);
    if (a == 'house' && $('dlg').open) {
      const g = $('g'), s = $('s');
      if (g) { g.options[0].text = 'Non attribuée (aucun recouvreur)'; g.insertAdjacentHTML('beforebegin', '<small class="lbl">Recouvreur responsable de cette maison</small>'); }
      if (s) s.insertAdjacentHTML('beforebegin', '<small class="lbl">Statut de l’abonnement</small>');
    }
    if (a == 'pay' && $('dlg').open && (!navigator.onLine || offlineData)) {
      const b = $('dlg').querySelector('[data-ok]');
      if (b) b.insertAdjacentHTML('beforebegin', '<small class="lbl">Hors connexion : le reçu sera provisoire (PROV-…). Le numéro définitif sera attribué à la synchronisation.</small>');
    }
  };

  /* ---------- Enregistrements : paiement, maison, suppression ---------- */
  async function enqueue(op) {
    try { await qPut(op); } catch (_) { toast('Stockage local indisponible : opération non enregistrée.'); return false; }
    await recompute();
    return true;
  }
  async function savePay() {
    const id = cur.id, h = H.find(x => x.id == id), v = i => $(i).value.trim(), amt = Number(v('v'));
    if (!(amt > 0)) return toast('Saisissez un montant valide.');
    if (amt > due(h)) return toast('Le montant dépasse le reste dû (' + F(due(h)) + ').');
    const cid = uuid(), at = new Date().toISOString();
    const op = { key: 'p:' + cid, id: cid, type: 'pay', seq: Date.now(), at, house: id, amount: amt, method: v('m'), ref: v('rf') || null, motif: v('mo') || null, status: 'pending' };
    if (navigator.onLine && !offlineData) {
      let r;
      try { r = await db.rpc('canal_pay', { p_house: id, p_amount: amt, p_method: op.method, p_ref: op.ref, p_motif: op.motif, p_client: cid, p_paid_at: at }); }
      catch (e) { r = { error: e }; }
      if (!r.error) {
        const pid = Array.isArray(r.data) ? r.data[0] && r.data[0].id : r.data && r.data.id;
        $('dlg').close(); await load(); toast('Enregistré');
        if (pid) open('receipt', pid);
        return;
      }
      if (!isNet(r.error) && !isAuth(r.error)) return toast(r.error.message);
    }
    if (!(await enqueue(op))) return;
    $('dlg').close(); render(); toast('Enregistré sur l’appareil : envoi automatique dès le retour de la connexion.');
    open('receipt', cid);
  }
  async function saveHouse() {
    const id = cur.id, v = i => $(i).value.trim();
    const row_ = { id: id || uuid(), name: v('n'), address: v('ad'), phone: v('tel'), fee: Number(v('v')), agent_id: v('g') || null, active: !!v('s') };
    if (!row_.name || !(row_.fee > 0)) return toast('Saisissez le nom et le montant.');
    const key = 'h:' + row_.id, prev = await qGet(key).catch(() => null);
    const op = { key, type: 'house', row: row_, isNew: prev ? prev.isNew : !id, seq: prev ? prev.seq : Date.now(), at: prev ? prev.at : new Date().toISOString(), status: 'pending' };
    if (navigator.onLine && !offlineData) {
      let r;
      try { r = await db.from('canal_houses').upsert(row_, { onConflict: 'id' }); } catch (e) { r = { error: e }; }
      if (!r.error) {
        if (prev) await qDel(key).catch(() => {});
        $('dlg').close(); await load(); toast('Enregistré'); return;
      }
      if (!isNet(r.error) && !isAuth(r.error)) return toast(r.error.message);
    }
    if (!(await enqueue(op))) return;
    $('dlg').close(); render(); toast('Enregistré sur l’appareil : envoi automatique dès le retour de la connexion.');
  }
  async function saveDelete() {
    if ((($('dc') && $('dc').value) || '').trim().toUpperCase() != 'SUPPRIMER') return toast('Tapez SUPPRIMER pour confirmer.');
    const { error } = await db.rpc('canal_delete_user', { p_id: cur.id });
    if (error) return toast(error.message);
    $('dlg').close(); await load(); toast('Compte supprimé');
  }
  const saveB = save;
  save = async function () {
    const a = cur.a;
    if (a == 'pay') return savePay();
    if (a == 'house') return saveHouse();
    if (['cancel', 'remit', 'newagent', 'user', 'delete'].includes(a) && (!navigator.onLine || offlineData)) return toast(NEEDS_NET);
    if (a == 'delete') return saveDelete();
    return saveB();
  };
  const sendB = send, saveCfgB = saveCfg;
  send = function (b) { if (!navigator.onLine || offlineData) return toast('Messagerie : connexion Internet requise.'); return sendB(b); };
  saveCfg = function (b) { if (!navigator.onLine || offlineData) return toast(NEEDS_NET); return saveCfgB(b); };

  /* ---------- Onglet « Plus » : carte Synchronisation ---------- */
  const labelOf = o => o.type == 'house'
    ? 'Maison : ' + o.row.name + (o.isNew ? ' (nouvelle)' : ' (modifiée)')
    : 'Paiement : ' + ((H.find(h => h.id == o.house) || {}).name || 'maison') + ' · ' + F(o.amount) + ' · ' + o.method;
  function syncCard() {
    const pend = OPS.filter(live), rej = OPS.filter(o => !live(o));
    const rows = pend.map(o => row(labelOf(o), new Date(o.at).toLocaleString('fr-FR') + ' · en attente')).join('') +
      rej.map(o => row('⚠ ' + labelOf(o), esc(o.error || 'Rejetée par le serveur') + '<br>' + new Date(o.at).toLocaleString('fr-FR'), `<button class="mini" data-disc="${esc(o.key)}">Retirer</button>`)).join('');
    return card('Synchronisation', `<p>${pend.length ? pend.length + ' opération(s) en attente d’envoi.' : 'Tout est synchronisé.'}${offlineData || !navigator.onLine ? ' Mode hors connexion actif.' : ''}</p>` + rows + (navigator.onLine ? '<button class="btn b" data-sync="1">Synchroniser maintenant</button>' : ''));
  }
  const reportB = report;
  report = function () { return reportB() + syncCard(); };

  document.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.sync) { b.disabled = true; await load(); b.disabled = false; }
    else if (d.disc) { if (confirm('Retirer cette opération rejetée ?')) { await qDel(d.disc); await recompute(); render(); } }
  });
  // Déconnexion : on prévient avant de perdre des opérations non synchronisées, et on efface les données locales
  document.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !b.dataset.out) return;
    if (pendingN > 0 && !confirm('⚠ ' + pendingN + ' opération(s) ne sont pas encore synchronisées et seront PERDUES si vous vous déconnectez.\n\nOK = me déconnecter quand même\nAnnuler = rester connecté')) {
      e.stopImmediatePropagation(); e.preventDefault(); return;
    }
    kvDel('snap').catch(() => {}); qClear().then(refreshOps).catch(() => {});
    offlineData = false; BASE = null;
  }, true);

  /* ---------- Retour de la connexion ---------- */
  async function tick() {
    if (!navigator.onLine || loading || syncing || !me || !(offlineData || pendingN > 0) || !idle()) return;
    if (offlineData) { // « en ligne » mais réseau coupé ? on teste avant de recharger l'écran
      try {
        const c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
        await fetch(SUPABASE_URL + '/rest/v1/', { headers: { apikey: SUPABASE_ANON_KEY }, signal: c.signal });
        clearTimeout(t);
      } catch (_) { return; }
    }
    await load();
  }
  addEventListener('online', () => { updateNet(); setTimeout(tick, 600); });
  addEventListener('offline', updateNet);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    tick();
    if (navigator.onLine && !offlineData && me && Date.now() - lastRef > 60000 && idle()) refresh();
  });
  setInterval(tick, 15000);

  /* ---------- Démarrage ---------- */
  try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (_) {}
  refreshOps().then(() => { if (typeof db !== 'undefined' && db) load(); });
})();
