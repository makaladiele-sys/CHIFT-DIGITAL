// ===== CANAL : écran Super Admin de la plateforme (à charger APRÈS canal-hl.js) =====
(()=>{
const R0=render;let SA=null,saErr=null,saQ='',saF='all',saOpen=null,busy=false;
const days=d=>d?Math.ceil((Date.parse(d)-Date.now())/864e5):null;
const dt=d=>d?new Date(d).toLocaleDateString('fr-FR'):'—';
const dtm=d=>d?new Date(d).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'jamais';
const isOn=o=>['active','actif'].includes(String(o.status||'').toLowerCase());
const etat=o=>{const d=days(o.expires_at);return !isOn(o)?['Suspendue','orange']:d!=null&&d<0?['Expirée','orange']:d!=null&&d<=30?['Expire bientôt','violet']:['Active','green']};
const badge=(t,c)=>`<span class="sab" style="background:var(--${c})">${esc(t)}</span>`;
const st=document.createElement('style');st.textContent='.sab{display:inline-block;color:#fff;border-radius:99px;font-size:11px;padding:1px 8px;font-weight:700;margin-left:6px;vertical-align:middle}.sa-org small{margin-top:2px}.sa-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.sa-tools .mini{white-space:nowrap}.sa-sec{margin:12px 0 4px;font-size:13px;font-weight:700;color:var(--mut);text-transform:uppercase;letter-spacing:.4px}.sa-kv{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;font-size:14px}.sa-kv small{display:block}';document.head.append(st);

render=function(){
  if(me?.role!=='SUPER_ADMIN'||String(me?.email||'').toLowerCase()!=='makaladiele@gmail.com')return R0();
  document.body.classList.add('sa');$('nav').hidden=true;draw();
  if(!SA&&!saErr&&!busy)charger();
};
async function charger(){
  busy=true;saErr=null;
  const {data,error}=await db.rpc('sa_overview');busy=false;
  if(error){saErr=error.message+' (exécutez sa_super_admin.sql dans Supabase si ce n’est pas fait)';SA=null}else SA=data;
  draw();if($('dlg').open&&saOpen)detail(saOpen);
}
const usersOf=id=>SA.users.filter(u=>u.org_id==id);
function orgs(){
  const t=saQ.toLowerCase();
  const l=SA.orgs.filter(o=>{
    const e=etat(o)[0];
    const f=saF=='all'||(saF=='act'&&e=='Active')||(saF=='off'&&(e=='Suspendue'||e=='Expirée'))||(saF=='soon'&&e=='Expire bientôt')||(saF=='trial'&&o.plan=='trial');
    return f&&[o.name,o.admin_email,o.plan,...usersOf(o.id).map(u=>u.email+' '+u.name)].join(' ').toLowerCase().includes(t)});
  return `<small>${l.length} entreprise(s)</small>`+(l.map(o=>{
    const [e,c]=etat(o),d=days(o.expires_at);
    return `<div class="row sa-org"><div><b>${esc(o.name)}</b>${badge(e,c)}${badge(o.plan||'—','blue')}
      <small>Administrateur : ${esc(o.admin_email||'—')}</small>
      <small>${o.users_actifs}/${o.max_users} comptes · ${o.maisons} maisons · ce mois ${F(+o.encaisse_mois)}</small>
      <small>Expire le ${dt(o.expires_at)}${d!=null?' ('+(d<0?'depuis '+(-d)+' j':'dans '+d+' j')+')':''} · dernier paiement : ${o.dernier_paiement?dt(o.dernier_paiement):'aucun'}</small></div>
      <div class="sa-tools"><button class="mini" data-sa="detail" data-id="${o.id}">Détails</button><button class="mini" data-sa="ext" data-id="${o.id}">+12 mois</button><button class="mini" data-sa="tog" data-id="${o.id}">${isOn(o)?'Suspendre':'Réactiver'}</button></div></div>`}).join('')||'<p>Aucune entreprise.</p>');
}
function draw(){
  if(saErr){$('main').innerHTML=card('Écran indisponible',`<p>${esc(saErr)}</p><button class="btn b" data-sa="reload">Réessayer</button><button class="btn b" data-out="1">Se déconnecter</button>`);return}
  if(!SA){$('main').innerHTML=card('Plateforme','<p>Chargement…</p>');return}
  const O=SA.orgs,on=O.filter(o=>etat(o)[0]=='Active'||etat(o)[0]=='Expire bientôt'),soon=O.filter(o=>etat(o)[0]=='Expire bientôt');
  const chip=(k,t)=>`<button class="mini ${saF==k?'on':''}" data-sa="flt" data-id="${k}">${t}</button>`;
  $('main').innerHTML=kpi([[on.length,'Entreprises actives','green'],[SA.users.filter(u=>u.active).length,'Utilisateurs actifs','blue'],[F(O.reduce((t,o)=>t+ +o.encaisse_mois,0)),'Encaissé ce mois (plateforme)','navy'],[soon.length,'Expirent sous 30 jours','violet']])
   +`<input id="saq" placeholder="Rechercher : entreprise, e-mail, utilisateur" value="${esc(saQ)}"><div class="chips">${chip('all','Toutes')}${chip('act','Actives')}${chip('soon','À renouveler')}${chip('off','Suspendues')}${chip('trial','Essais')}</div>`
   +card('Entreprises clientes ('+O.length+')',`<div id="salist">${orgs()}</div>`)
   +'<button class="btn" data-sa="new">➕ Nouvelle entreprise</button><button class="btn b" data-sa="reload">Actualiser</button><button class="btn b" data-out="1">Se déconnecter</button>';
}
function detail(id){
  const o=SA.orgs.find(x=>x.id==id);if(!o)return;saOpen=id;const [e,c]=etat(o);
  const us=usersOf(id).map(u=>{const master=String(u.email||'').toLowerCase()==='makaladiele@gmail.com';const role=u.role==='SUPER_ADMIN'?'Super Admin':u.role==='ADMIN'?'Admin':'Agent';return `<div class="row"><div><b>${esc(u.name)}</b>${badge(role,u.role==='SUPER_ADMIN'?'green':u.role==='ADMIN'?'violet':'blue')}${u.active?'':badge('Bloqué','orange')}
    <small>${esc(u.email||'—')}${u.phone?' · '+esc(u.phone):''}</small><small>Créé le ${dt(u.created_at)} · dernière connexion : ${dtm(u.last_sign_in_at)}</small></div>
    <div class="sa-tools">${master?badge('Compte protégé','green'):`<button class="mini" data-sa="deluser" data-id="${u.id}">Supprimer définitivement</button>`}<button class="mini" data-sa="pwd" data-id="${u.id}">Mot de passe</button><button class="mini" data-sa="usr" data-id="${u.id}">${u.active?'Bloquer':'Débloquer'}</button></div></div>`}).join('')||'<p>Aucun utilisateur.</p>';
  document.body.append($('toast'));
  $('dlg').innerHTML=`<h2>${esc(o.name)}${badge(e,c)}</h2>
   <div class="sa-sec">Abonnement</div><div class="sa-kv"><div><small>Plan</small><b>${esc(o.plan||'—')}</b></div><div><small>Comptes</small><b>${o.users_actifs}/${o.max_users}</b></div><div><small>Expire le</small><b>${dt(o.expires_at)}</b></div><div><small>Créée le</small><b>${dt(o.created_at)}</b></div></div>
   <div class="sa-sec">Activité</div><div class="sa-kv"><div><small>Maisons</small><b>${o.maisons}</b></div><div><small>Dernier paiement</small><b>${dt(o.dernier_paiement)}</b></div><div><small>Encaissé ce mois</small><b>${F(+o.encaisse_mois)}</b></div><div><small>Total encaissé</small><b>${F(+o.total_encaisse)}</b></div></div>
   <div class="sa-sec">Utilisateurs (${usersOf(id).length})</div>${us}
   <button class="btn b" data-close="1">Fermer</button>`;
  if(!$('dlg').open)$('dlg').showModal();
}
async function agir(f,ok){const {error}=await f();if(error)return toast(error.message||String(error));await charger();toast(ok)}
document.addEventListener('input',e=>{if(e.target.id=='saq'&&SA){saQ=e.target.value;$('salist').innerHTML=orgs()}});
document.addEventListener('close',()=>{saOpen=null},true);
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||!b.dataset.sa||me?.role!=='SUPER_ADMIN'||String(me?.email||'').toLowerCase()!=='makaladiele@gmail.com')return;
  const a=b.dataset.sa,id=b.dataset.id,o=SA?.orgs.find(x=>x.id==id),u=SA?.users.find(x=>x.id==id);
  if(a=='reload'){SA=null;saErr=null;draw();charger()}
  else if(a=='flt'){saF=id;draw()}
  else if(a=='detail')detail(id);
  else if(a=='ext'){
    const base=Math.max(Date.now(),Date.parse(o.expires_at)||0),n=new Date(base+365*864e5).toISOString();
    if(confirm(`Prolonger « ${o.name} » de 12 mois ?\nNouvelle expiration : ${dt(n)}`))agir(()=>db.rpc('sa_set_org',{p_id:id,p_status:null,p_expires:n}),'Abonnement prolongé');
  }
  else if(a=='tog'){
    const on=isOn(o);
    if(confirm(on?`Suspendre « ${o.name} » ? Ses utilisateurs ne pourront plus se connecter.`:`Réactiver « ${o.name} » ?`))agir(()=>db.rpc('sa_set_org',{p_id:id,p_status:on?'suspended':'active',p_expires:null}),on?'Entreprise suspendue':'Entreprise réactivée');
  }
  else if(a=='usr')agir(()=>db.rpc('sa_set_user_active',{p_id:id,p_active:!u.active}),u.active?'Compte bloqué':'Compte débloqué');
  else if(a=='deluser'){
    if(!u||String(u.email||'').toLowerCase()==='makaladiele@gmail.com')return toast('Le compte principal makaladiele@gmail.com est protégé.');
    if(!confirm(`SUPPRESSION DÉFINITIVE\n\nSupprimer le compte ${u.name} (${u.email}) ?\n\nLa connexion sera supprimée. Les paiements historiques seront conservés et les maisons réattribuées.`))return;
    const {data,error}=await db.rpc('canal_platform_delete_user',{p_user:id,p_org:u.org_id});
    if(error)return toast(error.message);
    if(data?.success){saOpen=null;$('dlg').close();await charger();toast('Compte supprimé définitivement.');}
    else toast('La suppression n’a pas été confirmée.');
  }
  else if(a=='pwd'){
    const pw=prompt(`Nouveau mot de passe temporaire pour ${u.name} (8 caractères minimum).\nCommuniquez-le à l’utilisateur, qui le changera dans Plus > Mon compte.`);
    if(pw==null)return;if(pw.length<8)return toast('8 caractères minimum.');
    const {data,error}=await db.functions.invoke('sa-reset-password',{body:{id,password:pw}});let m=data?.error;
    if(error&&!m){try{m=(await error.context.json()).error}catch(_){m=error.message}}
    toast(m||'Mot de passe réinitialisé');
  }
  else if(a=='new')toast('Pour créer une entreprise : utilisez le bouton « Nouvelle entreprise » de l’ancien écran ou l’inscription.');
});
})();

