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
  $('main').innerHTML=card('Entreprise · '+val(org.name),
    '<p><b>Identifiant :</b> '+val(org.id)+'</p>'+
    '<p><b>Forfait :</b> '+val(org.plan)+' · <b>Statut :</b> '+val(org.status)+'</p>'+
    '<p><b>Création :</b> '+date(org.created_at)+'<br><b>Expiration :</b> '+date(org.expires_at)+'</p>'+
    '<p><b>Utilisateurs :</b> '+users.length+' · <b>Maisons :</b> '+Number(d.houses_count||0)+'</p>'+
    '<h3>Utilisateurs et coordonnées</h3>'+us+
    '<h3>Dernières activités (100 maximum)</h3>'+logs+
    '<button class="btn b" data-po="back">← Retour aux entreprises</button>');
}
async function supprimerUtilisateurPlateforme(userId,orgId){
  if(!navigator.onLine)return toast('Connexion Internet requise pour supprimer un compte.');
  if(!confirm('SUPPRESSION DÉFINITIVE\n\nCe compte sera supprimé de CITÉ PORT et de Supabase Auth. Son adresse e-mail pourra être réutilisée. Les paiements et le journal seront conservés ; les maisons seront désattribuées. Les messages liés à ce compte seront supprimés.\n\nConfirmer cette suppression ?'))return;
  const r=await db.rpc('canal_platform_delete_user',{p_user:userId,p_org:orgId});
  if(r.error)return toast('Suppression impossible : '+r.error.message);
  await detailsOrg(orgId);
  toast('Compte supprimé définitivement. Adresse e-mail libérée.');
}

async function plateforme(){
  const r=await db.rpc('canal_platform_orgs');
  if(r.error){$('main').innerHTML=card('Erreur',esc(r.error.message));return}
  ORGS=r.data||[];$('main').dataset.tab='p';$('nav').hidden=true;$('acct')?.remove();
  const j=d=>d?new Date(d).toLocaleDateString('fr-FR'):'Sans limite',b=(a,id,t)=>`<button class="mini" data-po="${a}" data-id="${id}">${t}</button>`;
  $('main').innerHTML=card('Plateforme · entreprises clientes ('+ORGS.length+')',ORGS.map(o=>row(o.name,`${esc(o.plan)} · ${o.users}/${o.max_users} comptes · ${o.houses} maisons<br>Expire : ${j(o.expires_at)} · ${o.status=='active'?'🟢 Actif':'🔴 Suspendu'}<br>Super admin : ${esc(o.admin_email||'—')}`,
    b('details',o.id,'Détails')+b('edit',o.id,'Modifier')+b('renew',o.id,'Renouveler')+b('tog',o.id,o.status=='active'?'Suspendre':'Réactiver')+b('adm',o.id,'Super admin')+(!Number(o.users)&&!Number(o.houses)?'<button class="mini" data-po="delorg" data-id="'+o.id+'" style="border-color:#d33;color:#d33">Supprimer</button>':''))).join(''))
    +'<button class="btn" data-po="new">➕ Nouvelle entreprise</button><button class="btn b" data-reload="1">Actualiser</button><button class="btn b" data-out="1">Se déconnecter</button>';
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
