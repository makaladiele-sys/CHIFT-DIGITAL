// CITÉ PORT – démarrage rapide, hors connexion et comptes mémorisés (remplace canal-offline.js)
(()=>{
if(typeof db==='undefined'||!db)return;

// ---------- Stockage local (IndexedDB) ----------
let base;
const ouvrir=()=>base||(base=new Promise((ok,ko)=>{const r=indexedDB.open('cp_canal_hl',1);
  r.onupgradeneeded=()=>{r.result.createObjectStore('snap');r.result.createObjectStore('file',{keyPath:'key'})};
  r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)}));
const tx=async(store,mode,fn)=>{const d=await ouvrir();return new Promise((ok,ko)=>{const t=d.transaction(store,mode),r=fn(t.objectStore(store));
  t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>ko(t.error)})};

const AUTH='sb-'+new URL(SUPABASE_URL).hostname.split('.')[0]+'-auth-token';
const uid=()=>{try{return JSON.parse(localStorage.getItem(AUTH)).user.id}catch(_){return null}};
const reseau=e=>!navigator.onLine||/fetch|network|load failed|timeout|abort|jwt/i.test(e?.message||'');

let B=null,Q=[],owner=null,enCours=null;

// ---------- Affichage = dernières données serveur + opérations en attente ----------
function montrer(){
  if(!B)return;
  H=B.H.map(h=>({...h}));P=[...B.P];D=B.D;dueC=null;rc={};
  for(const op of Q.filter(o=>o.uid==owner&&!o.erreur)){
    if(op.type=='house'){
      const i=H.findIndex(h=>String(h.id)==String(op.hid));
      if(i>=0)H[i]={...H[i],...op.o};else H.push({...op.o,id:op.key});
    }else if(!P.some(p=>p.client_id==op.client)){
      P.unshift({id:op.key,house_id:op.hid,agent_id:op.uid,amount:op.amount,method:op.method,motif:op.motif,client_id:op.client,reference:op.ref,paid_at:op.at,receipt_no:'EN ATTENTE'});
    }
  }
  H.sort((a,b)=>a.name.localeCompare(b.name));
}
const libre=()=>!$('dlg').open&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
function redessiner(){if(!me||!me.active)return;if(tab==5&&chat)renderThread();else if(libre())render();else bandeau()}

function appliquer(s){
  B=s;U=[...s.U];S=s.S;DIR=s.DIR;L=s.L||[];M=s.M||[];msgOK=!!DIR.length;
  DIR.forEach(d=>{if(!U.find(u=>u.id==d.id))U.push({...d,active:true})});
  me=U.find(u=>u.id==owner);montrer();
}

// ---------- Lecture du serveur ----------
async function synchroniser(){
  const qui=owner;
  const {data:{session}}=await db.auth.getSession();
  if(!session&&!uid()){B=null;$('nav').hidden=true;$('acct')?.remove();$('hl')?.remove();return login()}
  if(!session||session.user.id!=qui)return;
  // La liste blanche plateforme prime sur tout rôle ou profil dans canal_users.
  // Un compte Super Admin peut aussi posséder une ancienne ligne canal_users :
  // il doit malgré tout ouvrir la console de gestion des entreprises.
  const pf=await db.rpc('canal_is_platform');
  if(pf.error)throw pf.error;
  if(pf.data){B=null;return plateforme()}
  const u=await all('canal_users');
  if(qui!=owner)return;
  if(!u.find(x=>x.id==qui)){
    throw new Error('Compte non rattaché à une organisation et non autorisé comme Super Admin plateforme.');
  }
  const bill=await db.rpc('canal_bill');if(bill.error)throw bill.error;
  const [h,p,d,s,dir,org]=await Promise.all([all('canal_houses'),all('canal_payments'),all('canal_dues'),
    soft(async()=>{const r=await db.from('canal_settings').select('*').limit(1).maybeSingle();if(r.error)throw r.error;return r.data}),
    soft(async()=>{const r=await db.rpc('canal_directory');if(r.error)throw r.error;return r.data}),
    soft(async()=>{const r=await db.rpc('canal_my_org');if(r.error)throw r.error;return r.data})]);
  if(qui!=owner)return;
  p.sort((a,b)=>b.paid_at.localeCompare(a.paid_at));
  const snap={U:u,H:h,P:p,D:d,S:s||B?.S||{},DIR:dir||B?.DIR||[],M:B?.M||[],L:B?.L||[],O:org||B?.O||null};
  appliquer(snap);
  if(!me||!me.active){await tx('snap','readwrite',o=>o.delete(qui));$('nav').hidden=true;$('main').innerHTML=card('Compte bloqué','<p>Demandez à l’administrateur d’activer votre compte.</p><button class="btn b" data-out="1">Se déconnecter</button>');return}
  if(org&&org.ok===false){$('nav').hidden=true;$('acct')?.remove();$('main').innerHTML=card('Abonnement '+(org.status=='suspended'?'suspendu':'expiré'),'<p>L’accès de « '+esc(org.name)+' » est interrompu. Contactez votre fournisseur pour le renouveler.</p><button class="btn b" data-reload="1">Actualiser</button><button class="btn b" data-out="1">Se déconnecter</button>');return}
  listen();redessiner();
  const [m,l]=await Promise.all([msgOK?soft(()=>all('canal_messages')):null,admin()?logs():null]);
  if(qui!=owner)return;
  if(m)M=snap.M=m;if(l)L=snap.L=l;
  await tx('snap','readwrite',o=>o.put(snap,qui));
  redessiner();
}

// ---------- Console de la plateforme (propriétaire du SaaS) ----------
let ORGS=[];
async function detailsOrg(id){
  const o=ORGS.find(x=>x.id==id);
  if(!o)return;
  $('main').innerHTML=card('Chargement de '+esc(o.name),'<p>Récupération des utilisateurs et de l’activité…</p>');
  const r=await db.rpc('canal_platform_org_details',{p_org:id});
  if(r.error){$('main').innerHTML=card('Erreur',esc(r.error.message)+'<button class="btn b" data-po="back">Retour</button>');return}
  const d=r.data||{},org=d.organization||{},users=d.users||[],activity=d.activity||[];
  const date=x=>x?new Date(x).toLocaleString('fr-FR'):'—';
  const val=x=>esc(x==null||x===''?'—':String(x));
  const us=users.map(u=>{
    const protectedUser=u.role==='SUPER_ADMIN'||['makaladiele@gmail.com','papemakaladiel@gmail.com'].includes(String(u.email||'').toLowerCase());
    const action=protectedUser?'<small>Compte protégé</small>':'<button class="mini" data-po="delete-user" data-id="'+u.id+'" data-org="'+id+'" style="border-color:#d33;color:#d33">Supprimer définitivement</button>';
    const info=val(u.email)+' · '+val(u.phone)+'<br>'+val(u.role)+' · '+(u.active?'🟢 Actif':'🔴 Inactif')+'<br>Créé : '+date(u.created_at)+(u.deleted_at?'<br>Supprimé : '+date(u.deleted_at):'');
    return row(val(u.name),info,action);
  }).join('')||'<p>Aucun utilisateur enregistré.</p>';
  const logs=activity.map(a=>row(val(a.action),`${date(a.at)} · ${val(a.entity)} · ${val(a.user_id)}<br><small>${val(JSON.stringify(a.details||{}))}</small>`)).join('')||'<p>Aucune activité enregistrée.</p>';
  pfVue='ent';pfCadre(card('Entreprise · '+val(org.name),
    '<p><b>Identifiant :</b> '+val(org.id)+'</p>'+
    '<p><b>Forfait :</b> '+val(org.plan)+' · <b>Statut :</b> '+val(org.status)+'</p>'+
    '<p><b>Création :</b> '+date(org.created_at)+'<br><b>Expiration :</b> '+date(org.expires_at)+'</p>'+
    '<p><b>Utilisateurs :</b> '+users.length+' · <b>Maisons :</b> '+Number(d.houses_count||0)+'</p>'+
    '<h3>Utilisateurs et coordonnées</h3>'+us+
    '<h3>Dernières activités (100 maximum)</h3>'+logs+
    '<button class="btn b" data-po="back">← Retour aux entreprises</button>'),val(org.name));
}
async function supprimerUtilisateurPlateforme(userId,orgId){
  if(!navigator.onLine)return toast('Connexion Internet requise pour supprimer un compte.');
  if(!confirm('SUPPRESSION DÉFINITIVE\n\nCe compte sera supprimé de CITÉ PORT et de Supabase Auth. Son adresse e-mail pourra être réutilisée. Les paiements et le journal seront conservés ; les maisons seront désattribuées. Les messages liés à ce compte seront supprimés.\n\nConfirmer cette suppression ?'))return;
  const r=await db.rpc('canal_platform_delete_user',{p_user:userId,p_org:orgId});
  if(r.error)return toast('Suppression impossible : '+r.error.message);
  await detailsOrg(orgId);
  toast('Compte supprimé définitivement. Adresse e-mail libérée.');
}

// Interface Super Admin : menu à gauche, chiffres clés, cartes entreprises
let pfVue='ent',pfFlt='all',pfQ='';
const pfIco=p=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const PFI={ent:'M4 21V4h9v17M13 9h7v12M2 21h20M7 8h3M7 12h3M7 16h3',abo:'M3 6h18v12H3zM3 10h18',usr:'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a7 7 0 0 1 14 0M16 3a4 4 0 0 1 0 8M18 14a7 7 0 0 1 4 7',jou:'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',ok:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M8 12l3 3 5-6',mai:'M3 11l9-8 9 8M5 10v11h14V10'};
const pfTitres={ent:['Entreprises','Entreprises clientes','Gérez les accès et les abonnements'],abo:['Abonnements','Abonnements','Suivez les dates de fin'],usr:['Utilisateurs','Utilisateurs','Tous les comptes des entreprises'],jou:['Journal','Journal','Les dernières actions']};
const pfJour=d=>d?new Date(d).toLocaleDateString('fr-FR'):'Sans limite';
const pfReste=o=>o.expires_at?Math.ceil((Date.parse(o.expires_at)-Date.now())/864e5):null;
const pfEtat=o=>{const r=pfReste(o);return o.status!='active'?['sus','Suspendu']:r!=null&&r<=0?['sus','Expiré']:r!=null&&r<=30?['bientot','Expire bientôt']:['act','Actif']};
const pfBtn=(a,id,t,c='')=>`<button class="pf-b ${c}" data-po="${a}" data-id="${id}">${t}</button>`;
(()=>{const s=document.createElement('style');s.textContent=`
body:has(#pfc){background:#f6f8fb;color:#12213f;padding:0;color-scheme:light}
body:has(#pfc) .wrap{max-width:none;padding:0}body:has(#pfc) header{display:none}body:has(#pfc) main{columns:auto;display:block;padding:0}
#pfc{display:flex;min-height:100vh}
.pf-side{width:232px;flex:none;background:#0a1f44;color:#fff;padding:24px 16px;display:flex;flex-direction:column;gap:8px;position:sticky;top:0;height:100vh}
.pf-logo{display:flex;align-items:center;gap:12px;font-weight:800;font-size:17px;margin:0 8px 24px}.pf-logo i{font-style:normal;background:#1673ee;border-radius:10px;padding:8px 10px}
.pf-side nav{position:static;display:flex;flex-direction:column;gap:6px;background:none;border:0;padding:0}
.pf-side nav button{display:flex;align-items:center;gap:10px;max-width:none;flex:none;padding:11px 14px;border-radius:10px;color:#c9d6ee;font-size:14px;font-weight:600}
.pf-side nav button.on{background:#1673ee;color:#fff}
.pf-foot{margin-top:auto;border-top:1px solid #ffffff22;padding:16px 8px 0;font-size:13px}.pf-foot button{color:#c9d6ee;padding:4px 0}
.pf-main{flex:1;min-width:0;padding:32px 34px}
.pf-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:22px}.pf-top h1{font-size:27px}.pf-top p,.pf-mut{color:#64748b;font-size:13px}
.pf-b{padding:10px 15px;border:1px solid #dde5f0;border-radius:10px;background:#fff;color:#12213f;font-weight:600;font-size:13px}
.pf-b.p{background:#1673ee;border-color:#1673ee;color:#fff}.pf-b.d{color:#d92d3a;border-color:#f3b9be}.pf-b.on{background:#0a1f44;border-color:#0a1f44;color:#fff}
.pf-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-bottom:24px}
.pf-box{background:#fff;border:1px solid #e3e9f2;border-radius:14px}
.pf-stat{display:flex;align-items:center;gap:14px;padding:16px}.pf-stat b{display:block;font-size:22px}.pf-stat span{color:#64748b;font-size:13px}
.pf-stat i{display:grid;place-items:center;width:44px;height:44px;border-radius:10px;background:#e8f1fd;color:#1673ee}
.pf-stat:nth-child(2) i{background:#e4f6ec;color:#0f8a4f}.pf-stat:nth-child(3) i{background:#eeeafd;color:#6c4fe0}.pf-stat:nth-child(4) i{background:#fdf1e0;color:#c97a06}
.pf-tools{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:16px}
body:has(#pfc) #pfq{width:min(380px,100%);margin:0;background:#fff;color:#12213f;border-color:#dde5f0}
.pf-chips{display:flex;gap:8px;flex-wrap:wrap}
.pf-org{display:grid;grid-template-columns:52px 1fr auto 250px;gap:16px;padding:20px;margin-bottom:14px;align-items:center}
.pf-av{width:50px;height:50px;border-radius:12px;background:#1673ee;color:#fff;display:grid;place-items:center;font-weight:800;align-self:start}
.pf-org:nth-child(even) .pf-av{background:#7156e8}
.pf-tag{display:inline-block;font-size:12px;font-weight:700;border-radius:99px;padding:2px 9px;margin-left:8px;background:#e4f6ec;color:#0f8a4f}
.pf-tag.bientot{background:#fdf1e0;color:#a15f00}.pf-tag.sus{background:#fde8ea;color:#c1222f}
.pf-plan{display:block;color:#1673ee;font-size:11px;font-weight:800;text-transform:uppercase;margin-top:3px}
.pf-nums{display:flex;gap:28px}.pf-nums b{display:block;font-size:20px}
.pf-bar{height:6px;background:#e8eef6;border-radius:9px;margin:8px 0;overflow:hidden}.pf-bar i{display:block;height:100%;background:#1673ee}
.pf-act{grid-column:2/-1;display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid #edf1f7;padding-top:14px;align-items:center}
.pf-act details{position:relative}.pf-act summary{list-style:none;cursor:pointer}.pf-menu{position:absolute;z-index:5;top:110%;left:0;display:grid;gap:4px;padding:6px;width:190px;box-shadow:0 8px 24px #0a1f4426}
.pf-act .d{margin-left:auto}
.pf-line{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 18px;border-bottom:1px solid #edf1f7;overflow-wrap:anywhere}
@media(max-width:900px){#pfc{display:block}.pf-side{width:auto;height:auto;position:static;padding:14px}.pf-logo{margin:0 0 6px}.pf-side nav{flex-direction:row;overflow-x:auto}.pf-foot{display:flex;justify-content:space-between;padding-top:8px}
.pf-main{padding:18px 12px}.pf-stats{grid-template-columns:1fr 1fr;gap:10px}.pf-org{grid-template-columns:50px 1fr}.pf-nums,.pf-sub{grid-column:1/-1}.pf-act{grid-column:1/-1}}`;
document.head.append(s)})();

function pfCadre(corps,titre){
  const [,h,sous]=pfTitres[pfVue];$('nav').hidden=true;$('acct')?.remove();$('main').dataset.tab='p';
  $('main').innerHTML=`<div id="pfc"><aside class="pf-side"><div class="pf-logo"><i>RC</i>Réseau canal</div><nav>${Object.entries(pfTitres).map(([k,v])=>`<button class="${k==pfVue?'on':''}" data-po="vue" data-id="${k}">${pfIco(PFI[k])}${v[0]}</button>`).join('')}</nav><div class="pf-foot"><b>Super Admin plateforme</b><br><button data-out="1">Se déconnecter</button></div></aside>
  <div class="pf-main"><div class="pf-top"><div><h1>${titre||h}</h1><p>${sous}</p></div>${pfVue=='ent'?pfBtn('new','','+ Nouvelle entreprise','p'):''}</div>${corps}</div></div>`;
}
function pfListe(){
  const t=pfQ.toLowerCase();
  const l=ORGS.filter(o=>(pfFlt=='all'||pfEtat(o)[0]==pfFlt)&&`${o.name} ${o.admin_email||''}`.toLowerCase().includes(t));
  return l.map(o=>{const [c,e]=pfEtat(o),r=pfReste(o),vide=!Number(o.users)&&!Number(o.houses);
    const reste=r==null?'Aucune date de fin':r<=0?'Abonnement terminé':r>730?`Environ ${Math.round(r/365)} ans restants`:r>60?`${Math.round(r/30.4)} mois restants`:`${r} jour(s) restant(s)`;
    return `<article class="pf-box pf-org"><div class="pf-av">${esc(o.name.split(/\s+/).filter(Boolean).slice(0,2).map(m=>m[0]).join('').toUpperCase())}</div>
    <div><b>${esc(o.name)}</b><span class="pf-tag ${c}">${e}</span><div class="pf-mut">${esc(o.admin_email||'Aucun super admin')}</div><span class="pf-plan">${esc(o.plan)}</span></div>
    <div class="pf-nums"><div><b>${Number(o.users)}<span class="pf-mut">/${Number(o.max_users)}</span></b><span class="pf-mut">comptes</span></div><div><b>${Number(o.houses)}</b><span class="pf-mut">maisons</span></div></div>
    <div class="pf-sub"><div class="pf-mut">Abonnement jusqu’au <b>${pfJour(o.expires_at)}</b></div><div class="pf-bar"><i style="width:${r==null?100:Math.max(0,Math.min(100,r/3.65))}%"></i></div><div class="pf-mut">${reste}</div></div>
    <div class="pf-act">${pfBtn('renew',o.id,'Renouveler','p')}${pfBtn('details',o.id,'Détails')}<details><summary class="pf-b" aria-label="Autres actions">•••</summary><div class="pf-box pf-menu">${pfBtn('edit',o.id,'Modifier')}${pfBtn('tog',o.id,o.status=='active'?'Suspendre':'Réactiver')}${pfBtn('adm',o.id,'Choisir le super admin')}</div></details>${vide?pfBtn('delorg',o.id,'Supprimer','d'):''}</div></article>`;
  }).join('')||'<p class="pf-mut">Aucune entreprise trouvée.</p>';
}
async function pfPage(){
  const vue=pfVue;
  if(vue=='ent'){
    const s=[[PFI.ent,ORGS.length,'Entreprises'],[PFI.ok,ORGS.filter(o=>pfEtat(o)[0]!='sus').length,'Actives'],[PFI.usr,ORGS.reduce((t,o)=>t+Number(o.users),0),'Comptes'],[PFI.mai,ORGS.reduce((t,o)=>t+Number(o.houses),0),'Maisons']];
    return pfCadre(`<div class="pf-stats">${s.map(([i,n,l])=>`<div class="pf-box pf-stat"><i>${pfIco(i)}</i><div><b>${n}</b><span>${l}</span></div></div>`).join('')}</div>
    <div class="pf-tools"><input id="pfq" type="search" placeholder="Rechercher une entreprise ou un e-mail…" value="${esc(pfQ)}"><div class="pf-chips">${[['all','Toutes'],['act','Actives'],['bientot','Expire bientôt'],['sus','Suspendues']].map(([k,t])=>pfBtn('flt',k,t,pfFlt==k?'on':'')).join('')}</div></div><div id="pfl">${pfListe()}</div>`);
  }
  if(vue=='abo')return pfCadre(`<div class="pf-box">${[...ORGS].sort((a,b)=>(pfReste(a)??1e9)-(pfReste(b)??1e9)).map(o=>`<div class="pf-line"><div><b>${esc(o.name)}</b><span class="pf-tag ${pfEtat(o)[0]}">${pfEtat(o)[1]}</span><div class="pf-mut">${esc(o.plan)} · fin : ${pfJour(o.expires_at)}</div></div>${pfBtn('renew',o.id,'Renouveler','p')}</div>`).join('')}</div>`);
  pfCadre('<p class="pf-mut">Chargement…</p>');
  const R=await Promise.all(ORGS.map(o=>db.rpc('canal_platform_org_details',{p_org:o.id})));
  if(vue!=pfVue||!$('pfc'))return;
  const err=R.find(r=>r.error);if(err)return pfCadre(`<p>${esc(err.error.message)}</p>`);
  const tout=cle=>R.flatMap((r,i)=>(r.data?.[cle]||[]).map(x=>({...x,org:ORGS[i]})));
  const U2=tout('users'),noms=Object.fromEntries(U2.map(u=>[u.id,u.name]));
  const lignes=vue=='usr'?U2.filter(u=>!u.deleted_at).map(u=>`<div class="pf-line"><div><b>${esc(u.name)}</b><div class="pf-mut">${esc(u.email||'—')} · ${esc(u.phone||'—')}</div></div><div class="pf-mut">${esc(u.org.name)} · ${esc(u.role)} · ${u.active?'Actif':'Inactif'}</div></div>`)
    :tout('activity').sort((a,b)=>String(b.at).localeCompare(String(a.at))).slice(0,100).map(a=>`<div class="pf-line"><div><b>${esc(typeof LN!=='undefined'&&LN[a.action]||a.action)}</b><div class="pf-mut">${esc(a.org.name)} · ${esc(noms[a.user_id]||'—')}</div></div><div class="pf-mut">${new Date(a.at).toLocaleString('fr-FR')}</div></div>`);
  pfCadre(`<div class="pf-box">${lignes.join('')||'<div class="pf-line">Rien à afficher.</div>'}</div>`);
}
document.addEventListener('input',e=>{if(e.target.id=='pfq'){pfQ=e.target.value;$('pfl').innerHTML=pfListe()}});

async function plateforme(){
  const r=await db.rpc('canal_platform_orgs');
  if(r.error){$('main').innerHTML=card('Erreur',esc(r.error.message));return}
  ORGS=r.data||[];await pfPage();
}
async function enregistrerOrg(args){
  const r=await db.rpc('canal_platform_save_org',args);
  if(r.error)return toast(r.error.message);
  if($('dlg').open)$('dlg').close();
  await plateforme();toast('Enregistré');
}
async function supprimerEntreprise(id){
  const o=ORGS.find(x=>x.id==id);if(!o)return;
  if(!confirm(`Supprimer définitivement l’entreprise « ${o.name} » (${o.plan}) ?\nCette action est irréversible.`))return;
  const r=await db.rpc('canal_platform_delete_org',{p_org:id});
  if(r.error)return toast('Suppression impossible : '+r.error.message);
  await plateforme();toast('Entreprise supprimée');
}
function po(a,id){
  if(a=='back')return plateforme();
  if(a=='vue'){pfVue=id;return pfPage()}
  if(a=='flt'){pfFlt=id;return pfPage()}
  if(a=='details')return detailsOrg(id);
  if(a=='delorg')return supprimerEntreprise(id);
  const o=ORGS.find(x=>x.id==id)||{},base={p_id:id||null,p_name:o.name,p_plan:o.plan,p_max:o.max_users,p_expires:o.expires_at||null,p_status:o.status||'active'};
  if(a=='renew'){
    const actuel=['standard','pro','entreprise'].includes(o.plan)?o.plan:'standard';
    $('dlg').innerHTML=`<h2>Renouveler ${esc(o.name)}</h2><small>Expiration actuelle : ${o.expires_at?new Date(o.expires_at).toLocaleDateString('fr-FR'):'sans limite'}</small><label for="rd">Durée payée</label><select id="rd"><option value="1">1 mois</option><option value="3">3 mois</option><option value="6">6 mois</option><option value="12" selected>12 mois</option></select><label for="rp">Formule</label><select id="rp">${['standard','pro','entreprise'].map(p=>`<option value="${p}" ${p==actuel?'selected':''}>${p[0].toUpperCase()+p.slice(1)}</option>`).join('')}</select><button class="btn" data-porenew="${id}">Valider le renouvellement</button><button class="btn b" data-close="1">Retour</button>`;
    return $('dlg').showModal();
  }
  if(a=='tog')return enregistrerOrg({...base,p_status:o.status=='active'?'suspended':'active'});
  if(a=='adm'){$('dlg').innerHTML=`<h2>Super admin de ${esc(o.name)}</h2><input id="pae" type="email" placeholder="E-mail du compte" autocomplete="off"><small>Créez d’abord ce compte dans Supabase > Authentication > Add user (e-mail + mot de passe), puis saisissez son e-mail ici.</small><button class="btn" data-poadm="${id}">Valider</button><button class="btn b" data-close="1">Retour</button>`;return $('dlg').showModal()}
  const plans=['standard','pro','entreprise'].map(p=>`<option ${o.plan==p?'selected':''} value="${p}">${p[0].toUpperCase()+p.slice(1)}</option>`).join('');
  $('dlg').innerHTML=`<h2>${a=='new'?'Nouvelle entreprise':'Modifier l’entreprise'}</h2><input id="pn" placeholder="Nom de l’entreprise" maxlength="80" value="${esc(o.name)}"><label for="pp">Formule</label><select id="pp">${plans}</select><label for="pm">Nombre maximum de comptes (hors super admin)</label><input id="pm" type="number" min="1" value="${o.max_users||3}"><label for="pe">Fin d’abonnement</label><input id="pe" type="date" value="${o.expires_at?o.expires_at.slice(0,10):new Date(Date.now()+365*864e5).toISOString().slice(0,10)}"><button class="btn" data-posave="${id||''}">Enregistrer</button><button class="btn b" data-close="1">Retour</button>`;
  $('dlg').showModal();
}
async function porenew(id){
  const o=ORGS.find(x=>x.id==id);if(!o)return;
  // La nouvelle période part de l'expiration actuelle, ou d'aujourd'hui si elle est dépassée.
  const d=new Date(Math.max(Date.parse(o.expires_at)||0,Date.now()));d.setMonth(d.getMonth()+Number($('rd').value));
  await enregistrerOrg({p_id:id,p_name:o.name,p_plan:$('rp').value,p_max:o.max_users,p_expires:d.toISOString(),p_status:'active'});
}
async function posave(id){
  const o=ORGS.find(x=>x.id==id)||{},e=$('pe').value;
  enregistrerOrg({p_id:id||null,p_name:$('pn').value.trim(),p_plan:$('pp').value,p_max:Number($('pm').value)||3,p_expires:e?new Date(e+'T23:59:59').toISOString():null,p_status:o.status||'active'});
}
async function poadm(org){
  const em=$('pae').value.trim();if(!em)return toast('Saisissez l’e-mail.');
  const r=await db.rpc('canal_platform_assign',{p_email:em,p_org:org});
  if(r.error)return toast(r.error.message);
  $('dlg').close();await plateforme();toast('Super admin attribué');
}

load=async function(){
  owner=uid();
  if(!owner)return login();
  try{
    Q=await tx('file','readonly',o=>o.getAll());
    const s=await tx('snap','readonly',o=>o.get(owner));
    if(s){appliquer(s);if(me?.active)render()}
    else{B=null;$('main').innerHTML=card('Chargement',navigator.onLine?'<p>Première synchronisation…</p>':'<p>Connectez-vous à Internet une première fois sur cet appareil.</p>')}
    if(!navigator.onLine)return;
    await envoyer();
    await synchroniser();
  }catch(e){
    if(B)return toast('Connexion faible : données enregistrées affichées.');
    $('nav').hidden=true;$('main').innerHTML=card('Chargement impossible',`<p>${esc(e.message)}</p><button class="btn b" data-reload="1">Réessayer</button>`);
  }
};
refresh=async()=>{try{await synchroniser()}catch(_){}};

// ---------- Envoi des opérations en attente ----------
async function traiter(op){
  if(op.type=='pay'){
    // Le serveur reconnaît p_client : un renvoi ne crée jamais de doublon
    const r=await db.rpc('canal_pay',{p_house:op.hid,p_amount:op.amount,p_method:op.method,p_ref:op.ref||null,p_motif:op.motif||null,p_client:op.client,p_paid_at:op.horsLigne||Date.now()-Date.parse(op.at)>6e4?op.at:null});
    if(r.error)throw r.error;
  }else{
    if(!op.hid){
      const deja=await db.from('canal_houses').select('id').match({name:op.o.name,address:op.o.address,phone:op.o.phone}).limit(1);
      if(deja.error)throw deja.error;
      if(deja.data.length)return;
    }
    const r=await(op.hid?db.from('canal_houses').update(op.o).eq('id',op.hid):db.from('canal_houses').insert(op.o)).select();
    if(r.error)throw r.error;
    if(!r.data.length)throw new Error('Modification non autorisée.');
  }
}
function envoyer(){
  if(enCours)return enCours;
  const tour=async()=>{
    const {data:{session}}=await db.auth.getSession();
    if(!session)return;
    Q=await tx('file','readonly',o=>o.getAll());
    for(const op of Q.filter(o=>o.uid==session.user.id&&!o.erreur).sort((a,b)=>a.at.localeCompare(b.at))){
      try{await traiter(op);await tx('file','readwrite',o=>o.delete(op.key))}
      catch(e){if(reseau(e))break;op.erreur=e.message;await tx('file','readwrite',o=>o.put(op))}
    }
    Q=await tx('file','readonly',o=>o.getAll());
  };
  // Un seul envoi à la fois, même avec plusieurs onglets ouverts
  enCours=(navigator.locks?navigator.locks.request('cp_envoi',tour):tour()).finally(()=>{enCours=null;bandeau()});
  return enCours;
}

async function ajouterOp(op){
  await tx('file','readwrite',o=>o.put(op));
  Q=await tx('file','readonly',o=>o.getAll());
  $('dlg').close();montrer();render();
  if(!navigator.onLine){toast('Enregistré sur le téléphone. Envoi au retour du réseau.');return}
  await envoyer();
  const reste=Q.find(o=>o.key==op.key);
  if(reste){toast(reste.erreur?'Refusé : '+reste.erreur:'Réseau faible : opération en attente.');montrer();render();return}
  await soft(synchroniser);
  toast('Enregistré');
  if(op.type=='pay'){const p=P.find(x=>x.client_id==op.client);if(p)open('receipt',p.id)}
}

const enAttente=id=>String(id).startsWith('hl-');
const saveAvant=save,openAvant=open;
open=function(a,id){
  if((a=='receipt'||a=='cancel')&&enAttente(id))return toast('Disponible après synchronisation.');
  if(a=='pay'&&enAttente(id))return toast('Synchronisez d’abord cette nouvelle maison.');
  openAvant(a,id);
};
save=async function(){
  const {a,id}=cur,v=i=>$(i).value.trim();
  const neuf=()=>({key:'hl-'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),uid:owner,at:new Date().toISOString()});
  if(a=='pay'){
    const h=H.find(x=>x.id==id),amount=Number(v('v'));
    if(!(amount>0))return toast('Saisissez un montant valide.');
    if(amount>due(h))return toast('Le montant dépasse le reste dû ('+F(due(h))+').');
    return ajouterOp({...neuf(),client:crypto.randomUUID(),horsLigne:!navigator.onLine,type:'pay',hid:id,amount,method:v('m'),motif:v('mo'),ref:v('rf')});
  }
  if(a=='house'){
    const o={name:v('n'),address:v('ad'),payer:v('py'),phone:v('tel'),fee:Number(v('v')),agent_id:v('g')||null,active:!!v('s')};
    if(!o.name||!(o.fee>0))return toast('Saisissez le nom et le montant.');
    const attente=Q.find(x=>x.key==id);
    if(attente)return ajouterOp({...attente,o,erreur:null});
    return ajouterOp({...neuf(),type:'house',hid:id||null,o});
  }
  if(!navigator.onLine)return toast('Connexion requise pour cette action.');
  if(a=='remit')cur.ids=cur.ids.filter(x=>!enAttente(x));
  return saveAvant();
};

// ---------- Bandeau d'état ----------
function bandeau(){
  let el=$('hl');
  if(!el){el=document.createElement('div');el.id='hl';$('main').insertAdjacentElement('beforebegin',el)}
  const mes=Q.filter(o=>o.uid==owner),att=mes.filter(o=>!o.erreur).length,autres=Q.length-mes.length;
  const exp=B?.O?.expires_at,jours=exp?Math.ceil((Date.parse(exp)-Date.now())/864e5):null,alerte=jours!==null&&jours>=0&&jours<=15?`⏳ Abonnement : expire dans ${jours} jour(s). `:'';
  el.className=!navigator.onLine||Q.length||alerte?'acct':'';
  if(!el.className){el.innerHTML='';return}
  el.innerHTML=`<span>${alerte}${navigator.onLine?'':'📴 Hors connexion. '}${att?att+' opération(s) en attente. ':''}${autres?autres+' en attente sur un autre compte.':''}`
    +mes.filter(o=>o.erreur).map(o=>`<br>⚠️ ${esc(o.type=='pay'?F(o.amount)+' – '+(H.find(h=>h.id==o.hid)?.name||''):o.o.name)} refusé : ${esc(o.erreur)} <button class="mini" data-hlretry="${o.key}">Réessayer</button> <button class="mini" data-hldel="${o.key}">Supprimer</button>`).join('')
    +'</span>';
}

// ---------- Comptes mémorisés (super admin) ----------
const css=document.createElement('style');
css.textContent='.acct{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--card);border-radius:12px;padding:8px 12px;margin-bottom:10px;font-size:13px}.acct>span:first-child{flex:1;min-width:0;overflow-wrap:anywhere}.acct select{margin:4px 0 0;padding:8px;font-size:14px}.rl{flex:none;color:#fff;border-radius:99px;padding:2px 10px;font-weight:700;font-size:12px}.rl-SUPER_ADMIN{background:var(--violet)}.rl-ADMIN{background:var(--blue)}.rl-AGENT{background:var(--green)}';
document.head.append(css);
const ROLES={SUPER_ADMIN:'SUPER ADMIN',ADMIN:'ADMIN',AGENT:'AGENT'},KEY='cp_comptes_v1';
const lire=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'[]')}catch(_){return[]}};
const ecrire=l=>{try{localStorage.setItem(KEY,JSON.stringify(l))}catch(_){toast('Stockage du téléphone plein ou bloqué.')}};
const sauver=c=>{const l=lire(),i=l.findIndex(x=>x.email==c.email);if(i>=0)l[i]={...l[i],...c};else l.push(c);ecrire(l)};
const courriel=()=>{try{return JSON.parse(localStorage.getItem(AUTH)).user.email}catch(_){return''}};
async function memoriser(){
  const {data:{session:s}}=await db.auth.getSession();
  if(s&&me&&s.user.id==me.id)sauver({email:s.user.email,name:me.name,role:me.role,access_token:s.access_token,refresh_token:s.refresh_token});
}
function peindre(){
  if(!me)return;
  let el=$('acct');
  if(!el){el=document.createElement('div');el.id='acct';el.className='acct';$('main').insertAdjacentElement('beforebegin',el)}
  const email=courriel(),sa=me.role=='SUPER_ADMIN';
  if(sa&&!lire().some(x=>x.email==email))soft(memoriser).then(()=>{if(lire().some(x=>x.email==email))peindre()});
  // Hors super admin : aucune liste, et la session mémorisée du super admin est effacée
  if(!sa&&lire().some(x=>x.role=='SUPER_ADMIN'&&x.refresh_token))ecrire(lire().map(x=>x.role=='SUPER_ADMIN'?{email:x.email,name:x.name,role:x.role}:x));
  const l=lire(),multi=sa;
  if(multi&&$('acctsel')&&document.activeElement===$('acctsel'))return;
  const badge=`<span class="rl rl-${me.role}">${ROLES[me.role]||esc(me.role)}</span>`;
  el.innerHTML=multi?`<span>Compte :<select id="acctsel" aria-label="Changer de compte">${l.map(c=>`<option value="${esc(c.email)}" ${c.email==email?'selected':''}>${esc(c.email)} · ${ROLES[c.role]||''}</option>`).join('')}<option value="__add">➕ Ajouter un compte…</option></select></span>${badge}`:`<span>Compte : <b>${esc(email)}</b></span>${badge}`;
}
async function basculer(c){
  await soft(memoriser);
  toast('Changement de compte…');
  const {error}=await db.auth.setSession({access_token:c.access_token,refresh_token:c.refresh_token});
  if(error){peindre();if(reseau(error))return toast(error.message);return formulaire(c.email)}
  try{await db.removeAllChannels()}catch(_){}
  chn=null;tab=0;flt=0;q='';U=[];H=[];P=[];D=[];M=[];DIR=[];S={};L=[];chat=null;draft='';rc={};dueC=null;me=null;B=null;
  $('acct')?.remove();
  await load();
}
function formulaire(email=''){
  $('dlg').innerHTML=`<h2>${email?'Ressaisir le mot de passe':'Ajouter un compte'}</h2><input id="aem" type="email" placeholder="E-mail du compte" value="${esc(email)}" autocomplete="off"><input id="apw" type="password" placeholder="Mot de passe" autocomplete="off"><button class="btn" data-addacc="1">Valider</button><button class="btn b" data-close="1">Retour</button>`;
  $('dlg').showModal();
}
async function ajouter(b){
  const em=$('aem').value.trim().toLowerCase(),pw=$('apw').value;
  if(!em||!pw)return toast('Saisissez l’e-mail et le mot de passe.');
  b.disabled=true;
  try{
    const tmp=supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'cp_tmp'}});
    const {data,error}=await tmp.auth.signInWithPassword({email:em,password:pw});
    if(error)throw new Error(reseau(error)?'Connexion Internet requise.':'E-mail ou mot de passe incorrect.');
    const s=data.session,{data:p}=await tmp.from('canal_users').select('name,role,active').eq('id',s.user.id).maybeSingle();
    if(!p||!p.active)throw new Error('Compte introuvable ou bloqué.');
    await soft(memoriser);
    sauver({email:s.user.email,name:p.name,role:p.role,access_token:s.access_token,refresh_token:s.refresh_token});
    $('dlg').close();peindre();toast('Compte ajouté.');
  }catch(e){toast(e.message)}
  b.disabled=false;
}
db.auth.onAuthStateChange((ev,s)=>{
  if(s&&lire().some(x=>x.email==s.user.email))sauver({email:s.user.email,access_token:s.access_token,refresh_token:s.refresh_token});
});

const renderAvant=render;
render=function(){renderAvant();$('main').dataset.tab=chat&&tab==5?'chat':tab;peindre();bandeau()};

document.addEventListener('change',e=>{
  if(e.target.id!='acctsel')return;
  const v=e.target.value,c=lire().find(x=>x.email==v);
  e.target.value=courriel();
  if(v!='__add'&&v==courriel())return;
  if(!navigator.onLine)return toast('Connexion requise pour changer de compte.');
  if(v=='__add')formulaire();else if(c?.refresh_token)basculer(c);else formulaire(v);
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.addacc)ajouter(b);
  else if(d.po==='delete-user')supprimerUtilisateurPlateforme(d.id,d.org);
  else if(d.po)po(d.po,d.id);
  else if(d.posave!==undefined)posave(d.posave);
  else if(d.poadm)poadm(d.poadm);
  else if(d.porenew)porenew(d.porenew);
  else if(d.out){
    // Déconnexion : les e-mails restent, les sessions et les données en cache sont effacées
    ecrire(lire().map(({email,name,role})=>({email,name,role})));
    B=null;$('acct')?.remove();$('hl')?.remove();
    await tx('snap','readwrite',o=>o.clear());
  }else if(d.hlretry){
    const op=Q.find(o=>o.key==d.hlretry);op.erreur=null;await tx('file','readwrite',o=>o.put(op));await envoyer();load();
  }else if(d.hldel&&confirm('Supprimer définitivement cette opération non envoyée ?')){
    await tx('file','readwrite',o=>o.delete(d.hldel));load();
  }
});

const reprendre=async()=>{if(!owner||!navigator.onLine)return;await soft(envoyer);refresh()};
addEventListener('online',reprendre);
addEventListener('offline',bandeau);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)reprendre()});

if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
navigator.storage?.persist?.();
load();
})();
