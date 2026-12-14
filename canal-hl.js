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
    }else if(!P.some(p=>p.reference==op.ref)){
      P.unshift({id:op.key,house_id:op.hid,agent_id:op.uid,amount:op.amount,method:op.method,motif:op.motif,reference:op.ref,paid_at:op.at,receipt_no:'EN ATTENTE'});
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
  const bill=await db.rpc('canal_bill');if(bill.error)throw bill.error;
  const dus=async()=>{const r=await db.rpc('canal_dues_totals');return !r.error&&Array.isArray(r.data)?r.data:all('canal_dues')};
  const [u,h,p,d,s,dir]=await Promise.all([all('canal_users'),all('canal_houses'),all('canal_payments'),dus(),
    soft(async()=>{const r=await db.from('canal_settings').select('*').eq('id',1).maybeSingle();if(r.error)throw r.error;return r.data}),
    soft(async()=>{const r=await db.rpc('canal_directory');if(r.error)throw r.error;return r.data})]);
  if(qui!=owner)return;
  p.sort((a,b)=>b.paid_at.localeCompare(a.paid_at));
  const snap={U:u,H:h,P:p,D:d,S:s||B?.S||{},DIR:dir||B?.DIR||[],M:B?.M||[],L:B?.L||[]};
  appliquer(snap);
  if(!me||!me.active){await tx('snap','readwrite',o=>o.delete(qui));$('nav').hidden=true;$('main').innerHTML=card('Compte bloqué','<p>Demandez à l’administrateur d’activer votre compte.</p><button class="btn b" data-out="1">Se déconnecter</button>');return}
  listen();redessiner();
  const [m,l]=await Promise.all([msgOK?soft(()=>all('canal_messages')):null,admin()?logs():null]);
  if(qui!=owner)return;
  if(m)M=snap.M=m;if(l)L=snap.L=l;
  await tx('snap','readwrite',o=>o.put(snap,qui));
  redessiner();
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
    const deja=await db.from('canal_payments').select('id').eq('reference',op.ref).limit(1);
    if(deja.error)throw deja.error;
    if(deja.data.length)return;
    let motif=op.motif;
    if(Date.now()-Date.parse(op.at)>3e5)motif=(motif||'Abonnement canal').slice(0,50)+' · saisi le '+new Date(op.at).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    const r=await db.rpc('canal_pay',{p_house:op.hid,p_amount:op.amount,p_method:op.method,p_ref:op.ref,p_motif:motif||null});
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
  if(op.type=='pay'){const p=P.find(x=>x.reference==op.ref);if(p)open('receipt',p.id)}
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
    const n=neuf(),code=n.key.toUpperCase();
    return ajouterOp({...n,type:'pay',hid:id,amount,method:v('m'),motif:v('mo'),ref:(v('rf').slice(0,40)+' '+code).trim()});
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
  el.className=!navigator.onLine||Q.length?'acct':'';
  if(!el.className){el.innerHTML='';return}
  el.innerHTML=`<span>${navigator.onLine?'':'📴 Hors connexion. '}${att?att+' opération(s) en attente. ':''}${autres?autres+' en attente sur un autre compte.':''}`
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
  const l=lire(),multi=sa||(l.length>=2&&l.some(x=>x.email==email));
  if(multi&&$('acctsel')&&document.activeElement===$('acctsel'))return;
  const badge=`<span class="rl rl-${me.role}">${ROLES[me.role]||esc(me.role)}</span>`;
  el.innerHTML=multi?`<span>Compte :<select id="acctsel" aria-label="Changer de compte">${l.map(c=>`<option value="${esc(c.email)}" ${c.email==email?'selected':''}>${esc(c.email)} · ${ROLES[c.role]||''}</option>`).join('')}${sa?'<option value="__add">➕ Ajouter un compte…</option>':''}</select></span>${badge}`:`<span>Compte : <b>${esc(email)}</b></span>${badge}`;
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
render=function(){renderAvant();peindre();bandeau()};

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
