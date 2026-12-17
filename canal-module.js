/* CITÉ PORT – Réseau canal : module Répertoire / Fiche maison / Factures / Tableau de bord / Rapports
   Fichier autonome : ne touche ni à la logique hors-ligne ni aux écritures existantes.
   Branchement : CanalModule.init({ sb: <client Supabase>, mount: '#canal-module', role: 'admin'|'recouvreur', userId: <auth uid> }) */
(function () {
  'use strict';
  var S = { sb: null, el: null, role: 'recouvreur', uid: null, view: 'dash', houseId: null, q: '', district: '', status: '',
            houses: [], dues: [], pays: [], invs: [], notes: [], ready: false, err: '' };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var F = function (n) { return (Math.round(n) || 0).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ') + ' F'; };
  var isAdmin = function () { var r = String(S.role || '').toLowerCase(); return r === 'admin' || r === 'super_admin' || r === 'superadmin'; };
  var today = function () { return new Date().toISOString().slice(0, 10); };
  var mLabel = function (m) { return new Date(m + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }); };
  var mLong = function (m) { return new Date(m + 'T00:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); };
  var dFr = function (d) { return d ? new Date(d + 'T00:00:00').toLocaleDateString('fr-FR') : '—'; };
  var vNo = function (i) { return i.number + '-V' + String(i.version).padStart(2, '0'); };

  var CSS = '.cm{color:var(--ink);--b:var(--blue);--t:#0b8a7a;--g:var(--line)}' +
    '.cm *{box-sizing:border-box}.cm button,.cm input,.cm select,.cm textarea{font:inherit}' +
    '.cm-ban{background:var(--b);color:#fff;overflow:hidden;white-space:nowrap;border-radius:10px;padding:8px 0;margin-bottom:12px}' +
    '.cm-ban span{display:inline-block;padding-left:100%;animation:cmm 30s linear infinite}.cm-ban b{color:#9fe6da;font-weight:600}' +
    '@keyframes cmm{to{transform:translateX(-100%)}}@media(prefers-reduced-motion:reduce){.cm-ban span{animation:none;padding-left:12px;white-space:normal}}' +
    '.cm-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.cm-tabs button{border:1px solid var(--g);background:var(--card);color:var(--ink);border-radius:8px;padding:8px 14px;cursor:pointer}' +
    '.cm-tabs button.on{background:var(--b);color:#fff;border-color:var(--b)}.cm button:focus-visible,.cm input:focus-visible,.cm select:focus-visible{outline:3px solid var(--t);outline-offset:1px}' +
    '.cm-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}.cm-k{background:var(--g);border-radius:10px;padding:10px 12px}.cm-k small{display:block;color:var(--mut)}.cm-k strong{font-size:19px}' +
    '.cm-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}.cm-bar input,.cm-bar select{flex:1 1 160px;padding:9px;border:1px solid #b9c6da;border-radius:8px}' +
    '.cm-list{display:grid;gap:8px}.cm-row{display:flex;justify-content:space-between;gap:10px;align-items:center;border:1px solid var(--g);border-radius:10px;padding:10px 12px;background:var(--card);cursor:pointer;text-align:left;width:100%}' +
    '.cm-row small{color:var(--mut)}.cm-pill{border-radius:99px;padding:2px 10px;font-size:13px;white-space:nowrap}.p-ok{background:#d7f2ec;color:#065f52}.p-part{background:#fdecc8;color:#7a4a00}.p-late{background:#f8d9d6;color:#8c1d16}.p-none{background:var(--g);color:var(--mut)}' +
    '.cm-12{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px;margin:8px 0 14px}.cm-m{border-radius:8px;padding:6px 8px;font-size:13px}.cm-m b{display:block}' +
    '.cm h3{margin:16px 0 8px;font-size:17px}.cm table{width:100%;border-collapse:collapse;font-size:14px}.cm th,.cm td{padding:7px 6px;border-bottom:1px solid var(--g);text-align:left}' +
    '.cm .act{border:1px solid var(--b);background:var(--card);color:var(--b);border-radius:8px;padding:6px 12px;cursor:pointer}.cm .act.pri{background:var(--b);color:#fff}' +
    '.cm-scroll{overflow-x:auto}.cm-note{border-left:3px solid var(--t);padding:4px 10px;margin:6px 0;background:var(--bg)}.cm-err{background:#f8d9d6;color:#8c1d16;padding:10px;border-radius:8px}.cm textarea{width:100%;min-height:70px;padding:8px;border:1px solid #b9c6da;border-radius:8px}';

  /* ---------- Chargement et calculs ---------- */
  async function all(t, keys) {
    var out = [], i = 0;
    for (;;) {
      var q = S.sb.from(t).select('*'); keys.forEach(function (k) { q = q.order(k); });
      var r = await q.range(i, i + 999); if (r.error) throw r.error;
      out = out.concat(r.data); if (r.data.length < 1000) return out; i += 1000;
    }
  }
  function load() {
    S.ready = false; S.err = ''; render();
    return Promise.all([all('canal_houses', ['id']), all('canal_dues', ['house_id', 'month']), all('canal_payments', ['id']),
      all('canal_invoices', ['id']).catch(function () { return []; })]).then(function (r) {
      S.houses = r[0].filter(function (h) { return !h.deleted_at; }); S.dues = r[1]; S.pays = r[2]; S.invs = r[3];
      S.ready = true; compute(); render();
    }).catch(function (e) { S.err = (e && e.message) || 'Chargement impossible'; render(); });
  }
  function compute() {
    var byH = {}, i, dd = ((S.settings && S.settings()) || {}).due_day || 10;
    S.houses.forEach(function (h) { h._d = []; h._paid = 0; h._due = 0; h._late = 0; h._rest = 0; });
    S.houses.forEach(function (h) { byH[h.id] = h; });
    S.dues.forEach(function (d) { var h = byH[d.house_id]; if (h) h._d.push({ month: d.month, amount: d.amount || 0 }); });
    S.pays.forEach(function (p) { var h = byH[p.house_id]; if (h && !p.cancelled_at) h._paid += p.amount || 0; });
    var invBy = {}; S.invs.forEach(function (v) { invBy[v.house_id + '|' + v.month] = v; });
    S.houses.forEach(function (h) {
      h._d.sort(function (a, b) { return a.month < b.month ? -1 : 1; });
      var rem = h._paid;
      h._d.forEach(function (d) {
        var ap = Math.min(rem, d.amount); rem -= ap; d.paid = ap; d.rest = d.amount - ap;
        var inv = invBy[h.id + '|' + d.month]; d.inv = inv; d.dueDate = inv ? inv.due_date : d.month.slice(0, 8) + String(dd).padStart(2, '0');
        d.status = d.rest === 0 ? 'ok' : (d.dueDate < today() ? 'late' : (ap > 0 ? 'part' : 'none'));
        if (d.status === 'late') h._late += d.rest;
        h._due += d.amount; h._rest += d.rest;
      });
      h._status = h._rest === 0 ? 'ok' : (h._late > 0 ? 'late' : (h._paid > 0 ? 'part' : 'none'));
    });
  }
  var pill = function (s) { return { ok: ['p-ok', 'À jour'], part: ['p-part', 'Partiel'], late: ['p-late', 'En retard'], none: ['p-none', 'À échoir'] }[s]; };
  var mine = function () { return isAdmin() ? S.houses : S.houses.filter(function (h) { return h.agent_id === S.uid; }); };
  function totals(hs) { var t = { due: 0, paid: 0, rest: 0, late: 0, nLate: 0 }; hs.forEach(function (h) { t.due += h._due; t.paid += h._paid; t.rest += h._rest; t.late += h._late; if (h._late > 0) t.nLate++; }); return t; }

  /* ---------- Vues ---------- */
  function banner(hs) {
    var t = totals(hs);
    return '<div class="cm-ban" role="status"><span>Maisons : <b>' + hs.length + '</b> &nbsp;•&nbsp; Total dû : <b>' + F(t.due) + '</b> &nbsp;•&nbsp; Encaissé : <b>' + F(t.paid) +
      '</b> &nbsp;•&nbsp; Reste à payer : <b>' + F(t.rest) + '</b> &nbsp;•&nbsp; En retard : <b>' + t.nLate + ' maison(s), ' + F(t.late) + '</b></span></div>';
  }
  function kpis(hs) {
    var t = totals(hs), taux = t.due ? Math.round(t.paid * 100 / t.due) : 0;
    return '<div class="cm-kpis"><div class="cm-k"><small>Total dû</small><strong>' + F(t.due) + '</strong></div><div class="cm-k"><small>Encaissé</small><strong>' + F(t.paid) +
      '</strong></div><div class="cm-k"><small>Reste à payer</small><strong>' + F(t.rest) + '</strong></div><div class="cm-k"><small>Taux de recouvrement</small><strong>' + taux + ' %</strong></div></div>';
  }
  function houseRow(h) {
    var p = pill(h._status);
    return '<button class="cm-row" data-open="' + esc(h.id) + '"><span><strong>' + esc(h.name || 'Sans nom') + '</strong><br><small>' + esc(h.payer || '') + (h.address ? ' • ' + esc(h.address) : '') + (h.district ? ' • ' + esc(h.district) : '') +
      '</small></span><span style="text-align:right"><span class="cm-pill ' + p[0] + '">' + p[1] + '</span><br><small>Reste ' + F(h._rest) + '</small></span></button>';
  }
  function vDash() {
    var hs = mine(), late = hs.filter(function (h) { return h._late > 0; }).sort(function (a, b) { return b._late - a._late; });
    return kpis(hs) + '<h3>' + (isAdmin() ? 'Maisons en retard' : 'Mes maisons en retard') + ' (' + late.length + ')</h3><div class="cm-list">' +
      (late.map(houseRow).join('') || '<p>Aucune maison en retard. Bravo !</p>') + '</div>';
  }
  function vDir() {
    var hs = mine(), q = S.q.toLowerCase(), ds = {};
    hs.forEach(function (h) { if (h.district) ds[h.district] = 1; });
    var list = hs.filter(function (h) {
      var txt = [h.name, h.address, h.payer, h.owner_name, h.occupant_name, h.phone, h.phone2].join(' ').toLowerCase();
      return (!q || txt.indexOf(q) > -1) && (!S.district || h.district === S.district) && (!S.status || h._status === S.status);
    });
    return '<div class="cm-bar"><input id="cm-q" type="search" placeholder="Rechercher : n° de maison, nom, téléphone…" value="' + esc(S.q) + '">' +
      '<select id="cm-dist"><option value="">Tous les quartiers</option>' + Object.keys(ds).sort().map(function (d) { return '<option' + (S.district === d ? ' selected' : '') + '>' + esc(d) + '</option>'; }).join('') + '</select>' +
      '<select id="cm-st"><option value="">Tous les statuts</option><option value="late"' + (S.status === 'late' ? ' selected' : '') + '>En retard</option><option value="part"' + (S.status === 'part' ? ' selected' : '') + '>Partiel</option><option value="ok"' + (S.status === 'ok' ? ' selected' : '') + '>À jour</option></select></div>' +
      '<p><small>' + list.length + ' maison(s)</small></p><div class="cm-list">' + (list.slice(0, 200).map(houseRow).join('') || '<p>Aucune maison ne correspond.</p>') + '</div>';
  }
  function vHouse() {
    var h = S.houses.filter(function (x) { return x.id === S.houseId; })[0];
    if (!h) return '<p>Maison introuvable.</p>';
    var now = new Date(), months = [], k, dm = {};
    h._d.forEach(function (d) { dm[d.month.slice(0, 7)] = d; });
    for (k = 11; k >= 0; k--) { var d0 = new Date(now.getFullYear(), now.getMonth() - k, 1); months.push(d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0')); }
    var grid = months.map(function (m) {
      var d = dm[m]; if (!d) return '<div class="cm-m p-none"><b>' + mLabel(m + '-01') + '</b>—</div>';
      var p = pill(d.status); return '<div class="cm-m ' + p[0] + '"><b>' + mLabel(d.month) + '</b>' + F(d.amount) + '<br>' + p[1] + '</div>';
    }).join('');
    var invs = S.invs.filter(function (i) { return i.house_id === h.id; }).sort(function (a, b) { return a.month < b.month ? 1 : -1; });
    var rows = invs.map(function (i) {
      return '<tr><td>' + esc(vNo(i)) + '</td><td>' + esc(mLong(i.month)) + '</td><td>' + F(i.total) + '</td><td>' + dFr(i.due_date) + '</td><td><button class="act" data-cmpdf="' + esc(i.id) + '">PDF</button> ' +
        (isAdmin() ? '<button class="act" data-edit="' + esc(i.id) + '">Modifier</button> <button class="act" data-hist="' + esc(i.id) + '">Historique</button>' : '') + '</td></tr>';
    }).join('');
    var p = pill(h._status);
    return '<button class="act" data-cmback="1">← Retour</button><h3>' + esc(h.name || 'Maison') + ' <span class="cm-pill ' + p[0] + '">' + p[1] + '</span></h3>' +
      '<p>Payeur : <b>' + esc(h.payer || h.name) + '</b> • ' + esc(h.address || '') + ' • ' + F(h.fee) + ' / mois<br>Propriétaire : ' + esc(h.owner_name || '—') + ' • Occupant : ' + esc(h.occupant_name || '—') + ' • Quartier : ' + esc(h.district || '—') +
      '<br>Téléphone : ' + (h.phone ? '<a href="tel:' + esc(h.phone) + '">' + esc(h.phone) + '</a>' : '—') + (h.phone2 ? ' / <a href="tel:' + esc(h.phone2) + '">' + esc(h.phone2) + '</a>' : '') + '</p>' +
      (isAdmin() ? '<button class="act" data-info="' + esc(h.id) + '">Modifier la fiche</button>' : '') +
      '<div class="cm-kpis"><div class="cm-k"><small>Total dû</small><strong>' + F(h._due) + '</strong></div><div class="cm-k"><small>Payé</small><strong>' + F(h._paid) + '</strong></div><div class="cm-k"><small>Reste</small><strong>' + F(h._rest) + '</strong></div></div>' +
      '<h3>12 derniers mois</h3><div class="cm-12">' + grid + '</div><h3>Factures</h3><div class="cm-scroll"><table><tr><th>N°</th><th>Mois</th><th>Total</th><th>Échéance</th><th></th></tr>' +
      (rows || '<tr><td colspan="5">Aucune facture. Vérifiez que le script SQL a bien été exécuté.</td></tr>') + '</table></div>' +
      '<h3>Observations, appels et visites</h3><div id="cm-notes"><small>Chargement…</small></div>' +
      '<p><select id="cm-nk"><option value="observation">Observation</option><option value="appel">Appel</option><option value="visite">Visite</option></select></p><textarea id="cm-nb" maxlength="1000" placeholder="Que s’est-il passé ?"></textarea><p><button class="act pri" data-addnote="' + esc(h.id) + '">Enregistrer la note</button></p>';
  }
  function vRep() {
    var hs = mine(), by = {}, dist = {};
    S.dues.forEach(function (d) { var h = hs.filter(function (x) { return x.id === d.house_id; })[0]; if (h) { by[d.month] = by[d.month] || { due: 0 }; by[d.month].due += d.amount || 0; } });
    hs.forEach(function (h) { var k = h.district || 'Sans quartier'; dist[k] = dist[k] || { n: 0, rest: 0, late: 0 }; dist[k].n++; dist[k].rest += h._rest; dist[k].late += h._late; });
    var r1 = Object.keys(by).sort().reverse().slice(0, 12).map(function (m) { return '<tr><td>' + esc(mLong(m)) + '</td><td>' + F(by[m].due) + '</td></tr>'; }).join('');
    var r2 = Object.keys(dist).sort().map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + dist[k].n + '</td><td>' + F(dist[k].rest) + '</td><td>' + F(dist[k].late) + '</td></tr>'; }).join('');
    return kpis(hs) + '<p><button class="act pri" data-cmcsv="1">Exporter les impayés (CSV)</button></p><h3>Facturé par mois</h3><div class="cm-scroll"><table><tr><th>Mois</th><th>Total facturé</th></tr>' + r1 + '</table></div>' +
      '<h3>Par quartier</h3><div class="cm-scroll"><table><tr><th>Quartier</th><th>Maisons</th><th>Reste</th><th>En retard</th></tr>' + r2 + '</table></div>';
  }
  function render() {
    if (!S.el) return;
    var body = S.err ? '<div class="cm-err">' + esc(S.err) + ' <button class="act" data-cmreload="1">Réessayer</button></div>' : !S.ready ? '<p>Chargement…</p>' :
      (S.view === 'dash' ? vDash() : S.view === 'dir' ? vDir() : S.view === 'house' ? vHouse() : vRep());
    var tab = function (v, l) { return '<button class="' + (S.view === v || (v === 'dir' && S.view === 'house') ? 'on' : '') + '" data-view="' + v + '">' + l + '</button>'; };
    var keep = document.activeElement && document.activeElement.id === 'cm-q';
    S.el.innerHTML = '<div class="cm">' + (S.ready ? banner(mine()) : '') + '<div class="cm-tabs">' + tab('dash', isAdmin() ? 'Tableau de bord' : 'Mon tableau de bord') + tab('dir', 'Répertoire') + tab('rep', 'Rapports') + '</div>' + body + '</div>';
    if (keep) { var q = S.el.querySelector('#cm-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    if (S.ready && S.view === 'house') loadNotes();
  }

  /* ---------- Notes, factures, PDF ---------- */
  function loadNotes() {
    var id = S.houseId;
    S.sb.from('canal_house_notes').select('*').eq('house_id', id).order('created_at', { ascending: false }).then(function (r) {
      var box = S.el.querySelector('#cm-notes'); if (!box || S.houseId !== id) return;
      if (r.error) { box.innerHTML = '<div class="cm-err">' + esc(r.error.message) + '</div>'; return; }
      box.innerHTML = (r.data || []).map(function (n) { return '<div class="cm-note"><small>' + esc(n.kind) + ' • ' + new Date(n.created_at).toLocaleString('fr-FR') + '</small><br>' + esc(n.body) + '</div>'; }).join('') || '<small>Aucune note pour le moment.</small>';
    });
  }
  function printInvoice(i) {
    var h = S.houses.filter(function (x) { return x.id === i.house_id; })[0] || {}, paid = 0;
    (h._d || []).forEach(function (d) { if (d.month === i.month) paid = d.paid; });
    var org = (S.settings && S.settings()) || {};
    var w = window.open('', '_blank'); if (!w) { alert('Autorisez les fenêtres pop-up pour imprimer la facture.'); return; }
    w.document.write('<!doctype html><meta charset="utf-8"><title>' + esc(vNo(i)) + '</title><style>body{font:15px system-ui,sans-serif;max-width:720px;margin:30px auto;color:#10233f}h1{color:#073a80;margin:0}table{width:100%;border-collapse:collapse;margin-top:18px}td{padding:8px;border-bottom:1px solid #ccd6e5}td:last-child{text-align:right}.t td{font-weight:700;font-size:17px}.hd{display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #073a80;padding-bottom:10px}img{height:60px}</style>' +
      '<div class="hd"><div><h1>' + esc(org.org_name || 'CITÉ PORT – Réseau canal') + '</h1>' + esc([org.address, org.phone].filter(Boolean).join(' • ')) + '</div><img src="' + new URL('logo.png', location.href).href + '" alt=""></div><h2>Facture ' + esc(vNo(i)) + '</h2><p>Maison <b>' + esc(h.name) + '</b> — payeur : ' + esc(h.payer || h.name) + '<br>' + esc(h.address || '') + '<br>Mois : ' + esc(mLong(i.month)) + '<br>Émise le ' + dFr(i.issued_at) + ' • Échéance : ' + dFr(i.due_date) + '</p>' +
      '<table><tr><td>Abonnement du mois</td><td>' + F(i.base_amount) + '</td></tr>' + (i.extra_fees ? '<tr><td>' + (i.extra_fees < 0 ? 'Avoir' : 'Frais supplémentaires') + '</td><td>' + F(i.extra_fees) + '</td></tr>' : '') +
      '<tr class="t"><td>Total</td><td>' + F(i.total) + '</td></tr><tr><td>Déjà réglé</td><td>' + F(paid) + '</td></tr><tr><td>Reste à payer</td><td>' + F(Math.max(0, i.total - paid)) + '</td></tr></table><p style="margin-top:28px;text-align:center">' + esc(org.footer || 'Merci pour votre confiance.') + '</p><script>onload=function(){print()}<\/script>');
    w.document.close();
  }
  function editInvoice(i) {
    var kind = prompt('Type de modification : frais, avoir ou correction', 'frais'); if (!kind) return;
    var v = prompt('Nouveau montant des frais supplémentaires (positif) ou de l’avoir (négatif), en F', String(i.extra_fees)); if (v === null) return;
    var due = prompt('Nouvelle échéance (AAAA-MM-JJ) ou laissez vide', i.due_date); if (due === null) return;
    var why = prompt('Motif (5 caractères minimum)'); if (!why) return;
    S.sb.rpc('canal_invoice_update', { p_id: i.id, p_extra: parseInt(v, 10), p_due: due || null, p_kind: kind.trim(), p_reason: why }).then(function (r) {
      if (r.error) { alert(r.error.message); return; } load();
    });
  }
  function showHistory(id) {
    S.sb.from('canal_invoice_versions').select('*').eq('invoice_id', id).order('version').then(function (r) {
      if (r.error) { alert(r.error.message); return; }
      alert((r.data || []).map(function (v) { return 'V' + String(v.version).padStart(2, '0') + ' • ' + v.kind + ' • total ' + F(v.total) + ' • ' + new Date(v.changed_at).toLocaleDateString('fr-FR') + ' • ' + (v.reason || ''); }).join('\n'));
    });
  }
  function editInfo(id) {
    var h = S.houses.filter(function (x) { return x.id === id; })[0];
    var o = prompt('Propriétaire', h.owner_name || ''); if (o === null) return;
    var oc = prompt('Occupant', h.occupant_name || ''); if (oc === null) return;
    var d = prompt('Quartier', h.district || ''); if (d === null) return;
    S.sb.from('canal_houses').update({ owner_name: o.trim() || null, occupant_name: oc.trim() || null, district: d.trim() || null }).eq('id', id).then(function (r) {
      if (r.error) { alert('Modification refusée : ' + r.error.message); return; } load();
    });
  }
  function csv() {
    var rows = [['Maison', 'Payeur', 'Adresse', 'Téléphone', 'Reste', 'En retard']];
    mine().filter(function (h) { return h._rest > 0; }).forEach(function (h) { rows.push([h.name, h.payer, h.address, h.phone, h._rest, h._late]); });
    var txt = '\ufeff' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(';'); }).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv' })); a.download = 'impayes-' + today() + '.csv'; a.click();
  }

  /* ---------- Événements ---------- */
  function bind() {
    S.el.addEventListener('click', function (e) {
      var t = e.target.closest('[data-view],[data-open],[data-cmback],[data-cmpdf],[data-edit],[data-hist],[data-info],[data-addnote],[data-cmcsv],[data-cmreload]'); if (!t) return;
      var d = t.dataset, inv = function (id) { return S.invs.filter(function (i) { return i.id === id; })[0]; };
      if (d.view) { S.view = d.view; S.houseId = null; render(); }
      else if (d.open) { S.view = 'house'; S.houseId = d.open; render(); window.scrollTo(0, 0); }
      else if (d.cmback) { S.view = 'dir'; S.houseId = null; render(); }
      else if (d.cmpdf) printInvoice(inv(d.cmpdf));
      else if (d.edit) editInvoice(inv(d.edit));
      else if (d.hist) showHistory(d.hist);
      else if (d.info) editInfo(d.info);
      else if (d.cmcsv) csv();
      else if (d.cmreload) load();
      else if (d.addnote) {
        var body = S.el.querySelector('#cm-nb').value;
        S.sb.rpc('canal_add_note', { p_house: d.addnote, p_kind: S.el.querySelector('#cm-nk').value, p_body: body }).then(function (r) {
          if (r.error) { alert(r.error.message); return; } S.el.querySelector('#cm-nb').value = ''; loadNotes();
        });
      }
    });
    S.el.addEventListener('input', function (e) { if (e.target.id === 'cm-q') { S.q = e.target.value; render(); } });
    S.el.addEventListener('change', function (e) {
      if (e.target.id === 'cm-dist') { S.district = e.target.value; render(); }
      if (e.target.id === 'cm-st') { S.status = e.target.value; render(); }
    });
  }

  window.CanalModule = {
    init: function (o) {
      S.sb = o.sb; S.settings = o.settings || function () { return {}; }; S.role = o.role || 'recouvreur'; S.uid = o.userId || null;
      S.el = typeof o.mount === 'string' ? document.querySelector(o.mount) : o.mount;
      if (!document.getElementById('cm-css')) { var st = document.createElement('style'); st.id = 'cm-css'; st.textContent = CSS; document.head.appendChild(st); }
      if (S.bound !== S.el) { bind(); S.bound = S.el; }
      return load();
    },
    reload: load
  };
})();

/* ---------- Branchement dans l'application (onglet « Suivi », ouvert depuis l'Accueil) ---------- */
(function () {
  if (typeof render !== 'function' || typeof view !== 'function' || typeof db === 'undefined') return;
  var TAB = 6, renderBase = render, viewBase = view;
  view = function () {
    return (tab == 0 ? '<button class="btn b" data-tab="6">📒 Suivi : maisons, factures et rapports</button>' : '') + viewBase();
  };
  render = function () {
    if (tab != TAB) return renderBase();
    drawNav();
    if (!document.getElementById('canal-module')) {
      document.getElementById('main').innerHTML = '<div id="canal-module"></div>';
      window.CanalModule.init({ sb: db, mount: '#canal-module', role: me.role, userId: me.id, settings: function () { return S; } });
    }
  };
})();

