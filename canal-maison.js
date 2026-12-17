// CITÉ PORT – Répertoire des maisons, fiche individuelle, factures versionnées, tableau de bord recouvreur, rapports.
// À charger APRÈS canal-hl.js. Utilise les données déjà chargées (H, P, D) : rien n'est dupliqué.
(()=>{
if(typeof db==='undefined'||!db||typeof view!=='function'||typeof render!=='function')return;

/* ---------- Utilitaires ---------- */
const pad=n=>String(n).padStart(2,'0');
const nrm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const dgt=s=>String(s??'').replace(/\D/g,'');
const mk=m=>String(m||'').slice(0,7);
const dFR=d=>d?new Date(String(d).length>10?d:d+'T12:00:00').toLocaleDateString('fr-FR'):'—';
const dtFR=d=>d?new Date(d).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const MOIS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const moisN=m=>MOIS[+String(m).slice(5,7)-1]+' '+String(m).slice(0,4);
const nowM=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)};
const dueDay=()=>Math.min(28,Math.max(1,Number(S&&S.due_day)||10));
const NEEDNET='Cette action nécessite une connexion Internet.';
const SP={PAYE:['PAYÉ','green'],PART:['PARTIEL','violet'],NE:['NON ÉCHU','blue'],RET:['EN RETARD','orange'],IMP:['IMPAYÉ','red'],OK:['À JOUR','green'],SUSP:['SUSPENDU','navy']};
const pill=k=>`<span class="sp sp-${SP[k][1]}">${SP[k][0]}</span>`;
const hs=()=>H.filter(h=>!h.deleted_at);
const idOf=x=>String(x);
const isLocal=id=>String(id).startsWith('hl-');

/* ---------- Calcul des mois : les paiements règlent d'abord les mois les plus anciens ---------- */
function rowsOf(dues,paid,invDue){
  const now=Date.now();let left=paid;
  return dues.map(d=>{
    const m=mk(d.month),exp=d.amount,p=Math.min(left,exp);left-=p;
    const due=(invDue&&invDue[m])||m+'-'+pad(dueDay()),over=(now-Date.parse(due+'T23:59:59'))/864e5;
    const st=p>=exp?'PAYE':p>0?'PART':over<=0?'NE':over<=30?'RET':'IMP';
    return{m,exp,paid:p,reste:exp-p,due,over,st};
  });
}
function resume(h,rows,last){
  let solde=0,arr=0,late=0,max=-1e9;
  for(const r of rows){solde+=r.reste;if(r.reste>0&&r.over>0){arr+=r.reste;late++;if(r.over>max)max=r.over}}
  return{rows,solde,arr,late,last,k:!h.active?'SUSP':!arr?'OK':max>30?'IMP':'RET'};
}
let MEMO=null;
function idx(){
  const day=dueDay(),min=Math.floor(Date.now()/6e4);
  if(MEMO&&MEMO.D===D&&MEMO.P===P&&MEMO.H===H&&MEMO.day===day&&MEMO.min===min)return MEMO;
  const dues=new Map(),paid=new Map(),last=new Map(),map=new Map();
  for(const d of D){if(!d.month)continue;const k=idOf(d.house_id);if(!dues.has(k))dues.set(k,[]);dues.get(k).push(d)}
  for(const l of dues.values())l.sort((a,b)=>String(a.month).localeCompare(String(b.month)));
  for(const p of P){if(p.cancelled_at)continue;const k=idOf(p.house_id);paid.set(k,(paid.get(k)||0)+p.amount);if(!last.has(k)||p.paid_at>last.get(k))last.set(k,p.paid_at)}
  for(const h of hs()){const k=idOf(h.id);map.set(k,resume(h,rowsOf(dues.get(k)||[],paid.get(k)||0),last.get(k)))}
  return MEMO={D,P,H,day,min,dues,paid,last,map};
}
const inv0=()=>{MEMO=null};

/* ---------- Données de la fiche (factures, versions, notes) : chargées à l'ouverture, gardées pour le hors-ligne ---------- */
const FD={};
let idbP;
const idbx=()=>idbP||(idbP=new Promise((ok,ko)=>{const r=indexedDB.open('cp_maisons',1);r.onupgradeneeded=()=>r.result.createObjectStore('fd');r.onsuccess=()=>ok(r.result);r.onerror=()=>ko(r.error)}));
const idbRun=async(mode,fn)=>{const d=await idbx();return new Promise((ok,ko)=>{const t=d.transaction('fd',mode),r=fn(t.objectStore('fd'));t.oncomplete=()=>ok(r&&r.result);t.onerror=t.onabort=()=>ko(t.error)})};
const fdKey=id=>(me?me.id:'')+':'+id;
async function chargerFiche(id,force){
  if(isLocal(id))return;
  let c=FD[id];
  if(!c||force)c=FD[id]={inv:null,vers:[],notes:[],err:null};
  const fin=()=>{if(tab==1&&fm==id&&!$('dlg').open)render()};
  if(!navigator.onLine){
    if(c.inv==null){try{const s=await idbRun('readonly',o=>o.get(fdKey(id)));if(s)Object.assign(c,s)}catch(_){}}
    if(c.inv==null)c.inv=[],c.err='Factures disponibles après une première connexion à Internet.';
    return fin();
  }
  try{
    const [a,n]=await Promise.all([
      db.from('canal_invoices').select('*').eq('house_id',id).order('month',{ascending:false}),
      db.from('canal_house_notes').select('*').eq('house_id',id).order('created_at',{ascending:false}).limit(300)]);
    if(a.error)c.err=/does not exist|schema cache|42P01|PGRST205/i.test(a.error.code+' '+a.error.message)?'Module factures non activé : exécutez migration_3_maisons_factures.sql dans Supabase.':a.error.message;
    else{
      c.inv=a.data;c.err=null;c.vers=[];
      const ids=a.data.map(x=>x.id);
      if(ids.length){const v=await db.from('canal_invoice_versions').select('*').in('invoice_id',ids).order('version',{ascending:false});if(!v.error)c.vers=v.data}
    }
    c.notes=n.error?[]:n.data;
    if(c.inv)idbRun('readwrite',o=>o.put({inv:c.inv,vers:c.vers,notes:c.notes},fdKey(id))).catch(()=>{});
  }catch(e){c.inv=c.inv||[];c.err=c.err||e.message}
  fin();
}

/* ---------- État de l'écran ---------- */
let rq='',rf='all',rs='nom',rg='',rlim=60,fm=null,fsec=0,fy=new Date().getFullYear(),nDraft='',nKind='observation',aq='';
let rpY=new Date().getFullYear(),rpM=nowM();

/* ---------- RÉPERTOIRE DES MAISONS ---------- */
function pick(){
  const m=idx(),toks=nrm(rq).split(/\s+/).filter(Boolean).map(t=>/^[+\d]+$/.test(t)?dgt(t):t);
  let l=hs();
  if(toks.length)l=l.filter(h=>{
    const hay=nrm([h.name,h.payer,h.owner_name,h.occupant_name,h.address,h.district,h.code,h.payer_code,h.phone,h.phone2].join(' '))+' '+dgt(h.phone)+' '+dgt(h.phone2);
    return toks.every(t=>hay.includes(t));
  });
  const k=h=>(m.map.get(idOf(h.id))||{k:'OK'}).k;
  if(rf=='na')l=l.filter(h=>!h.agent_id);else if(rf!='all')l=l.filter(h=>k(h)==={ok:'OK',ret:'RET',imp:'IMP',susp:'SUSP'}[rf]);
  if(rg)l=l.filter(h=>idOf(h.agent_id)==rg);
  const cmp=rs=='num'?(a,b)=>String(a.code||'').localeCompare(String(b.code||''),'fr',{numeric:true})||a.name.localeCompare(b.name)
    :rs=='det'?(a,b)=>((m.map.get(idOf(b.id))||{}).solde||0)-((m.map.get(idOf(a.id))||{}).solde||0)
    :(a,b)=>a.name.localeCompare(b.name,'fr');
  return l.sort(cmp);
}
const hRow=(h,m)=>{
  const s=m.map.get(idOf(h.id))||{k:'OK',solde:0};
  return `<button class="row hrow" data-m="fiche" data-id="${esc(h.id)}"><div><b>${esc(h.name)}</b>${pill(s.k)}<small>${h.code?'N° '+esc(h.code)+' · ':''}Payeur : ${esc(h.payer||h.owner_name||h.name)}${h.phone?' · '+esc(h.phone):''}</small><small>${esc([h.district,h.address].filter(Boolean).join(' · '))}</small></div><em class="${s.solde?'dt':'ok'}">${s.solde?'Doit '+F(s.solde):'À jour'}</em></button>`;
};
function repList(){
  const m=idx(),l=pick();
  return `<small>${l.length} maison(s)</small>`+(l.slice(0,rlim).map(h=>hRow(h,m)).join('')||'<p>Aucune maison ne correspond.</p>')
    +(l.length>rlim?`<button class="btn b" data-m="more">Voir plus (${l.length-rlim} restantes)</button>`:'');
}
function repertoire(){
  const m=idx(),all_=hs(),cnt=k=>all_.filter(h=>(m.map.get(idOf(h.id))||{k:'OK'}).k===k).length;
  let arr=0;for(const s of m.map.values())arr+=s.arr;
  const chips=[['all','Toutes'],['ok','À jour'],['ret','En retard'],['imp','Impayé'],['susp','Suspendu'],...(admin()?[['na','Non attribuées']]:[])]
    .map(([k,t])=>`<button class="mini ${rf==k?'on':''}" data-m="rf" data-id="${k}">${t}</button>`).join('');
  const ag=admin()?`<select id="rag" aria-label="Recouvreur"><option value="">Tous les recouvreurs</option>${U.filter(u=>u.role=='AGENT'&&!u.deleted_at).map(u=>`<option value="${esc(u.id)}" ${rg==u.id?'selected':''}>${esc(u.name)}</option>`).join('')}</select>`:'';
  return kpi([[all_.length,'Maisons','blue'],[cnt('OK'),'À jour','green'],[cnt('RET'),'En retard','orange'],[cnt('IMP'),'Impayées','red'],[F(arr),'Arriérés','violet']])
    +`<input id="rq" type="search" placeholder="Rechercher : nom, n° de maison, téléphone, quartier, membre…" value="${esc(rq)}" autocomplete="off" enterkeyhint="search">`
    +`<div class="chips">${chips}</div><div class="sel2">${ag}<select id="rsort" aria-label="Tri"><option value="nom" ${rs=='nom'?'selected':''}>Tri : nom A→Z</option><option value="num" ${rs=='num'?'selected':''}>Tri : n° de maison</option><option value="det" ${rs=='det'?'selected':''}>Tri : plus gros impayé</option></select></div>`
    +card('Répertoire des maisons',`<div id="rlist">${repList()}</div>`)
    +(admin()?'<button class="btn b" data-act="house">➕ Ajouter une maison</button>':'');
}

/* ---------- FICHE INDIVIDUELLE ---------- */
function openFiche(id){
  tab=1;fm=id;fsec=0;fy=new Date().getFullYear();nDraft='';
  try{history.pushState({fm:id},'')}catch(_){}
  render();scrollTo(0,0);chargerFiche(id);
}
function sumFiche(h){
  const m=idx(),k=idOf(h.id),c=FD[h.id],invDue={};
  ((c&&c.inv)||[]).forEach(i=>{invDue[mk(i.month)]=i.due_date});
  return resume(h,rowsOf(m.dues.get(k)||[],m.paid.get(k)||0,invDue),m.last.get(k));
}
const kvh=(l,v)=>`<div><small>${l}</small><b>${v||'—'}</b></div>`;
const telL=t=>t?`<a href="tel:${esc(String(t).replace(/[^\d+]/g,''))}">${esc(t)}</a>`:'';
const SECS=['A. Infos','B. Paiements','C. Factures','D. Retards','E. Historique','F. Contacts'];

function ficheHead(h,s){
  const t=h.phone,relancer=s.solde&&typeof relance=='function';
  return `<section class="card fh"><button class="mini" data-m="back">← Répertoire</button>
  <h2>${esc(h.name)} ${pill(s.k)}</h2>
  <small>${h.code?'N° '+esc(h.code)+' · ':''}${h.payer_code?'Membre '+esc(h.payer_code)+' · ':''}${esc(h.district||h.address||'')}</small>
  <div class="fh-k"><div><small>Situation</small><b>${s.solde?'Doit '+F(s.solde):'À jour'}</b></div><div><small>Arriérés</small><b>${F(s.arr)}</b></div><div><small>Mensualité</small><b>${F(h.fee)}</b></div></div>
  <div class="fh-a">${s.solde&&me.role!=='SUPER_ADMIN'?btn('pay',h.id,'Encaisser'):''}${t?link('tel:'+esc(String(t).replace(/[^\d+]/g,'')),'Appeler')+link(esc(wa(t,relancer?relance(h):'Bonjour '+(h.payer||h.name)+',')),'WhatsApp'):''}${admin()?btn('house',h.id,'Modifier')+`<button class="mini" data-delh="${esc(h.id)}">Supprimer</button>`:''}</div></section>`;
}
function secInfos(h,s){
  const ag=h.agent_id?who(h.agent_id):'Non attribuée';
  return card('A. Informations générales','<div class="kv">'
    +kvh('N° de maison',esc(h.code))+kvh('Identifiant du membre',esc(h.payer_code))
    +kvh('Propriétaire',esc(h.owner_name))+kvh('Occupant',esc(h.occupant_name))
    +kvh('Personne qui paie',esc(h.payer||h.name))+kvh('Recouvreur',esc(ag))
    +kvh('Téléphone principal',telL(h.phone))+kvh('Téléphone secondaire',telL(h.phone2))
    +kvh('Adresse',esc(h.address))+kvh('Quartier / secteur',esc(h.district))
    +kvh('Inscrite le',dFR(h.created_at))+kvh('Montant mensuel',F(h.fee))
    +kvh('Abonnement',h.active?'Actif':'Résilié / suspendu')+kvh('Dernier paiement',s.last?dFR(s.last):'Aucun')+'</div>');
}
function annee(h,s,y){
  const by=new Map(s.rows.map(r=>[r.m,r])),cur=nowM(),out=[];
  for(let i=1;i<=12;i++){
    const m=y+'-'+pad(i),r=by.get(m);
    if(r)out.push({...r,i,proj:false});
    else if(m>cur&&h.active)out.push({i,m,exp:h.fee,paid:0,reste:h.fee,st:'NE',over:-1,due:m+'-'+pad(dueDay()),proj:true});
    else out.push({i,m,none:true});
  }
  return out;
}
function secPay(h,s){
  const first=Math.min(new Date().getFullYear(),...s.rows.map(r=>+r.m.slice(0,4)),+mk(h.created_at).slice(0,4)||9999),yrs=[];
  for(let y=new Date().getFullYear()+1;y>=first;y--)yrs.push(y);
  if(!yrs.includes(fy))yrs.push(fy);
  const rows=annee(h,s,fy),real=rows.filter(r=>!r.none&&!r.proj);
  const att=rows.filter(r=>!r.none).reduce((t,r)=>t+r.exp,0),enc=rows.reduce((t,r)=>t+(r.paid||0),0);
  const attE=real.reduce((t,r)=>t+r.exp,0),arr=real.filter(r=>r.reste>0&&r.over>0).reduce((t,r)=>t+r.reste,0);
  const nbP=real.filter(r=>r.st=='PAYE').length,nbR=real.filter(r=>r.reste>0&&r.over>0).length;
  const body=rows.map(r=>r.none?`<tr class="mut"><td>${MOIS[r.i-1]}</td><td class="n">—</td><td class="n">—</td><td class="n">—</td><td>—</td></tr>`
    :`<tr><td>${MOIS[r.i-1]}${r.proj?' <small>(prévu)</small>':''}</td><td class="n">${F(r.exp)}</td><td class="n">${F(r.paid)}</td><td class="n">${F(r.reste)}</td><td>${pill(r.st)}</td></tr>`).join('');
  return card('B. Suivi des paiements',
    `<label for="fyr">Année</label><select id="fyr">${yrs.map(y=>`<option ${y==fy?'selected':''}>${y}</option>`).join('')}</select>`
    +`<div class="tw"><table class="tbl"><thead><tr><th>Mois</th><th class="n">Attendu</th><th class="n">Payé</th><th class="n">Reste</th><th>Statut</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td><b>Total ${fy}</b></td><td class="n"><b>${F(att)}</b></td><td class="n"><b>${F(enc)}</b></td><td class="n"><b>${F(att-enc)}</b></td><td></td></tr></tfoot></table></div>`
    +`<div class="grid">${[[F(att),'Total annuel attendu','blue'],[F(enc),'Total annuel encaissé','green'],[F(arr),'Arriérés '+fy,'red'],[attE?Math.round(enc*100/attE)+' %':'—','Taux de recouvrement','violet'],[nbP,'Mois payés','green'],[nbR,'Mois en retard','orange']].map(([v,l,c])=>`<div class="k" style="background:var(--${c})"><b>${v}</b><span>${l}</span></div>`).join('')}</div>`
    +'<small>Les paiements règlent d’abord les mois les plus anciens. Taux = encaissé ÷ échéances déjà émises.</small>');
}
const invNo=i=>i.number+'-V'+pad(i.version);
function secInv(h,s){
  const c=FD[h.id];
  if(!c||(c.inv==null&&!c.err))return card('C. Factures','<p>Chargement…</p>');
  if(c.err&&!(c.inv&&c.inv.length))return card('C. Factures',`<p>${esc(c.err)}</p>`);
  if(!c.inv.length)return card('C. Factures','<p>Aucune facture pour le moment.</p>');
  const by=new Map(s.rows.map(r=>[r.m,r]));
  return card('C. Factures ('+c.inv.length+')',c.inv.map(i=>{
    const r=by.get(mk(i.month));
    return row(invNo(i),`${moisN(mk(i.month))} · émise le ${dFR(i.issued_at)} · échéance ${dFR(i.due_date)}<br>Total ${F(i.total)}${i.extra_fees?' (dont '+(i.extra_fees>0?'frais ':'avoir ')+F(Math.abs(i.extra_fees))+')':''} · payé ${F(r?r.paid:0)} · ${pill(r?r.st:'NE')}`,
      `<button class="mini" data-m="inv" data-id="${esc(i.id)}">Détail</button><button class="mini" data-m="pdf" data-id="${esc(i.id)}">PDF</button>`);
  }).join(''));
}
function secLate(h,s){
  const l=s.rows.filter(r=>r.reste>0&&r.over>0).reverse();
  return card('D. Retards et impayés',(l.length?`<div class="kv">${kvh('Total des arriérés','<span class="dt">'+F(s.arr)+'</span>')}${kvh('Mois en retard',l.length)}</div>`
    +l.map(r=>row(moisN(r.m),`Échéance ${dFR(r.due)} · ${Math.ceil(r.over)} jour(s) de retard<br>Payé ${F(r.paid)} sur ${F(r.exp)}`,`<em class="dt">${F(r.reste)}</em>${pill(r.st)}`)).join('')
    :'<p>🟢 Aucun retard : tous les mois échus sont réglés.</p>'));
}
function secHist(h){
  const c=FD[h.id]||{},ev=[];
  P.filter(p=>idOf(p.house_id)==idOf(h.id)).forEach(p=>ev.push({t:p.paid_at,p}));
  (c.vers||[]).filter(v=>v.version>1).forEach(v=>ev.push({t:v.changed_at,v}));
  (c.notes||[]).forEach(n=>ev.push({t:n.created_at,n}));
  ev.sort((a,b)=>String(b.t).localeCompare(String(a.t)));
  const KL={frais:'Frais ajoutés',avoir:'Avoir',correction:'Correction'};
  return card('E. Historique des opérations',ev.slice(0,80).map(e=>{
    if(e.p){const p=e.p;return `<div class="${p.cancelled_at?'off':''}">`+row('💳 '+FR(p.amount)+' · '+p.method,`${dtFR(p.paid_at)} · ${esc(who(p.agent_id))}<br>${esc(p.receipt_no||'')}${p.reference?' · Réf. '+esc(p.reference):''}${p.cancelled_at?' · Annulé : '+esc(p.cancel_reason||''):''}`,
      isLocal(p.id)||String(p.id).startsWith('hl-')?'':btn('receipt',p.id,'Reçu')+(admin()&&!p.cancelled_at&&!p.remitted_at?btn('cancel',p.id,'Annuler'):''))+'</div>'}
    if(e.v){const v=e.v,i=(c.inv||[]).find(x=>x.id==v.invoice_id);return row('🧾 '+(i?invNo({number:i.number,version:v.version}):'Facture')+' · '+(KL[v.kind]||v.kind),`${dtFR(v.changed_at)} · ${esc(who(v.changed_by))}<br>Total ${F((v.old_values||{}).total)} → ${F(v.total)} · ${esc(v.reason||'')}`)}
    const n=e.n;return row((n.kind=='visite'?'🚶 Visite':n.kind=='appel'?'📞 Appel':'📝 Observation'),`${dtFR(n.created_at)} · ${esc(who(n.author_id))}<br>${esc(n.body)}`);
  }).join('')||'<p>Aucune opération.</p>');
}
function secContacts(h){
  const c=FD[h.id]||{},ph=(t,l)=>t?row(l,esc(t),link('tel:'+esc(String(t).replace(/[^\d+]/g,'')),'Appeler')+link(esc(wa(t,'Bonjour '+(h.payer||h.name)+',')),'WhatsApp')+link('sms:'+esc(String(t).replace(/[^\d+]/g,'')),'SMS')):'';
  const kinds=[['observation','Observation'],['appel','Appel'],['visite','Visite']];
  return card('F. Contacts et observations',(ph(h.phone,'Téléphone principal')+ph(h.phone2,'Téléphone secondaire'))||'<p>Aucun numéro enregistré.</p>')
    +card('Ajouter une note',`<select id="nkind">${kinds.map(([k,t])=>`<option value="${k}" ${nKind==k?'selected':''}>${t}</option>`).join('')}</select><textarea id="nbody" rows="3" maxlength="1000" placeholder="Ex. : visite effectuée, promesse de paiement vendredi…">${esc(nDraft)}</textarea><button class="btn b" data-m="note">Enregistrer la note</button><button class="btn" data-m="visit">✔ Marquer la maison comme visitée</button>`)
    +card('Notes ('+((c.notes||[]).length)+')',(c.notes||[]).map(n=>row((n.kind=='visite'?'🚶 Visite':n.kind=='appel'?'📞 Appel':'📝 Observation'),`${dtFR(n.created_at)} · ${esc(who(n.author_id))}<br>${esc(n.body)}`)).join(''));
}
function ficheView(h){
  const s=sumFiche(h);
  return ficheHead(h,s)+`<div class="sec">${SECS.map((t,i)=>`<button class="mini ${i==fsec?'on':''}" data-m="sec" data-id="${i}">${t}</button>`).join('')}</div>`
    +[secInfos,secPay,secInv,secLate,secHist,secContacts][fsec](h,s);
}

/* ---------- Factures : détail, modification contrôlée, PDF ---------- */
const KL2={initiale:'Émission',frais:'Frais ajoutés',avoir:'Avoir',correction:'Correction'};
function invCtx(id){const h=H.find(x=>idOf(x.id)==idOf(fm)),c=h&&FD[h.id],i=c&&(c.inv||[]).find(x=>x.id==id);return{h,c,i}}
function invDlg(id){
  const {h,c,i}=invCtx(id);if(!i)return;
  const s=sumFiche(h),r=s.rows.find(x=>x.m==mk(i.month))||{paid:0,st:'NE'};
  const vs=(c.vers||[]).filter(v=>v.invoice_id==id).sort((a,b)=>b.version-a.version);
  document.body.append($('toast'));
  $('dlg').innerHTML=`<h2>Facture ${esc(invNo(i))}</h2><div class="kv">${kvh('Maison',esc(h.name))}${kvh('Période',moisN(mk(i.month)))}${kvh('Émise le',dFR(i.issued_at))}${kvh('Échéance',dFR(i.due_date))}${kvh('Montant initial',F(i.base_amount))}${kvh(i.extra_fees<0?'Avoir':'Frais',F(Math.abs(i.extra_fees)))}${kvh('Total',F(i.total))}${kvh('Statut',pill(r.st)+' payé '+F(r.paid))}</div>`
   +`<h2 style="margin-top:12px">Versions (${vs.length})</h2>`+vs.map(v=>row('V'+pad(v.version)+' · '+(KL2[v.kind]||v.kind),`${dtFR(v.changed_at)} · ${esc(who(v.changed_by))}<br>${v.old_values?'Ancien total '+F(v.old_values.total)+' → nouveau ':'Total '}${F(v.total)} · échéance ${dFR(v.due_date)}<br>Motif : ${esc(v.reason||'—')}`)).join('')
   +`<button class="btn b" data-m="pdf" data-id="${esc(id)}">Télécharger le PDF</button><button class="btn b" data-m="print" data-id="${esc(id)}">Imprimer</button>`
   +(admin()?`<button class="btn" data-m="invedit" data-id="${esc(id)}">Modifier (nouvelle version)</button>`:'')+'<button class="btn b" data-close="1">Fermer</button>';
  if(!$('dlg').open)$('dlg').showModal();
}
function invEdit(id){
  const {h,i}=invCtx(id);if(!i)return;
  const paid=idx().paid.get(idOf(h.id))||0;
  $('dlg').innerHTML=`<h2>Modifier ${esc(invNo(i))}</h2><p>Une nouvelle version <b>V${pad(i.version+1)}</b> sera créée. L’ancienne reste consultable.</p>
   <label for="ia">Ajustement total : frais (+) ou avoir (−), en F</label><input id="ia" type="number" inputmode="numeric" step="100" value="${i.extra_fees}">
   <label for="id2">Date d’échéance</label><input id="id2" type="date" value="${esc(i.due_date)}">
   <label for="ir">Motif (obligatoire)</label><input id="ir" maxlength="200" placeholder="Ex. : frais de rebranchement">
   <small id="ip">Nouveau total : ${F(i.total)}</small>${paid?`<small>⚠ Cette maison a déjà versé ${F(paid)} : le nouveau total ne peut pas descendre sous cette somme.</small>`:''}
   <button class="btn" data-m="invsave" data-id="${esc(id)}">Enregistrer la nouvelle version</button><button class="btn b" data-m="inv" data-id="${esc(id)}">Retour</button>`;
}
async function invSave(id,b){
  const {h,i}=invCtx(id);if(!i)return;
  const a=parseInt($('ia').value,10),due=$('id2').value||null,r=$('ir').value.trim();
  if(Number.isNaN(a))return toast('Saisissez le montant de l’ajustement.');
  if(r.length<5)return toast('Motif obligatoire (5 caractères minimum).');
  if(a===i.extra_fees&&due===i.due_date)return toast('Aucun changement.');
  if(!navigator.onLine)return toast(NEEDNET);
  const kind=a===i.extra_fees?'correction':a>0?'frais':a<0?'avoir':'correction';
  b.disabled=true;
  const {error}=await db.rpc('canal_invoice_update',{p_id:id,p_extra:a,p_due:due!==i.due_date?due:null,p_kind:kind,p_reason:r});
  b.disabled=false;
  if(error)return toast(error.message);
  $('dlg').close();inv0();
  try{await refresh()}catch(_){}
  await chargerFiche(h.id,true);toast('Facture modifiée : nouvelle version créée');
}
async function logoData(){
  try{const im=document.querySelector('header img');if(!im||!im.naturalWidth)return null;const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;c.getContext('2d').drawImage(im,0,0);return{url:c.toDataURL('image/png'),w:im.naturalWidth,h:im.naturalHeight}}catch(_){return null}
}
async function invPDF(id,mode){
  const {h,i}=invCtx(id);if(!i)return;
  try{await jsl()}catch(_){return toast('PDF indisponible sans connexion : réessayez avec Internet.')}
  const s=sumFiche(h),r=s.rows.find(x=>x.m==mk(i.month))||{paid:0,st:'NE'},{jsPDF}=window.jspdf,d=new jsPDF({unit:'mm',format:'a4'});
  const org=S.org_name||'CITÉ PORT – Réseau canal',W=210;
  d.setFillColor(7,58,128);d.rect(0,0,W,38,'F');
  const lg=await logoData();let x0=14;
  if(lg){const k=Math.min(26/lg.w,24/lg.h);d.setFillColor(255,255,255);d.roundedRect(12,6,30,26,3,3,'F');d.addImage(lg.url,'PNG',14+(26-lg.w*k)/2,8+(22-lg.h*k)/2,lg.w*k,lg.h*k);x0=48}
  d.setTextColor(255,255,255);d.setFont('helvetica','bold');d.setFontSize(16);d.text(org,x0,17,{maxWidth:W-x0-14});
  d.setFont('helvetica','normal');d.setFontSize(9);[S.address,S.phone&&'Tél : '+S.phone,S.email].filter(Boolean).forEach((t,k)=>d.text(String(t),x0,24+k*5));
  d.setTextColor(11,47,107);d.setFont('helvetica','bold');d.setFontSize(22);d.text('FACTURE',14,54);
  d.setFontSize(12);d.text(invNo(i),W-14,54,{align:'right'});
  d.setFont('helvetica','normal');d.setFontSize(10);d.setTextColor(90,111,147);
  const kv=(l,v,x,y)=>{d.setFontSize(8);d.setTextColor(90,111,147);d.text(l.toUpperCase(),x,y);d.setFontSize(11);d.setTextColor(11,47,107);d.text(String(v||'—'),x,y+5.5,{maxWidth:84})};
  kv('Facturé à',h.payer||h.owner_name||h.name,14,68);kv('Maison',(h.code?'N° '+h.code+' · ':'')+h.name,110,68);
  kv('Adresse',[h.address,h.district].filter(Boolean).join(' · '),14,82);kv('Téléphone',h.phone,110,82);
  kv('Période',moisN(mk(i.month)),14,96);kv('Date d’émission',dFR(i.issued_at),70,96);kv('Échéance',dFR(i.due_date),110,96);kv('Version','V'+pad(i.version),160,96);
  let y=116;d.setFillColor(232,240,255);d.rect(14,y-6,W-28,9,'F');d.setFont('helvetica','bold');d.setFontSize(10);d.setTextColor(7,58,128);d.text('Désignation',17,y);d.text('Montant',W-17,y,{align:'right'});
  d.setFont('helvetica','normal');d.setTextColor(11,47,107);
  const L=[['Abonnement canal – '+moisN(mk(i.month)),i.base_amount]];
  if(i.extra_fees)L.push([i.extra_fees>0?'Frais supplémentaires':'Avoir / remise',i.extra_fees]);
  L.forEach(([t,v])=>{y+=10;d.text(t,17,y);d.text((v<0?'- ':'')+FR(Math.abs(v)),W-17,y,{align:'right'});d.setDrawColor(221,231,245);d.line(14,y+3,W-14,y+3)});
  y+=12;d.setFont('helvetica','bold');d.setFontSize(12);d.text('TOTAL',17,y);d.text(FR(i.total),W-17,y,{align:'right'});
  y+=9;d.setFont('helvetica','normal');d.setFontSize(10);d.text('Déjà réglé',17,y);d.text(FR(r.paid),W-17,y,{align:'right'});
  y+=7;d.setFont('helvetica','bold');d.text('Reste à payer',17,y);d.text(FR(Math.max(0,i.total-r.paid)),W-17,y,{align:'right'});
  y+=12;const sc={PAYE:[7,156,107],PART:[90,69,214],NE:[10,107,224],RET:[201,122,6],IMP:[214,64,58]}[r.st]||[10,107,224];
  d.setFillColor(...sc);d.roundedRect(14,y-6,44,10,3,3,'F');d.setTextColor(255,255,255);d.setFontSize(10);d.text(SP[r.st][0],36,y,{align:'center'});
  if(i.version>1){d.setTextColor(90,111,147);d.setFontSize(8.5);d.text('Cette facture a été modifiée (version '+i.version+'). Les versions précédentes sont conservées dans l’historique.',14,y+14,{maxWidth:W-28})}
  d.setDrawColor(221,231,245);d.line(14,270,W-14,270);d.setTextColor(11,47,107);d.setFontSize(10);d.text(S.footer||'Merci pour votre confiance.',W/2,277,{align:'center'});
  d.setTextColor(90,111,147);d.setFontSize(8);d.text('Document généré par '+org+' · '+invNo(i),W/2,283,{align:'center'});
  if(mode=='print'){const u=d.output('bloburl');const w=window.open(u,'_blank');if(!w)saveBlob(d.output('blob'),invNo(i)+'.pdf')}else d.save(invNo(i)+'.pdf');
}

/* ---------- Notes, appels, visites ---------- */
async function addNote(kind,body,b){
  const h=H.find(x=>idOf(x.id)==idOf(fm));if(!h)return;
  if(!navigator.onLine)return toast(NEEDNET);
  if(!body.trim())return toast('Écrivez un texte.');
  if(isLocal(h.id))return toast('Synchronisez d’abord cette nouvelle maison.');
  if(b)b.disabled=true;
  const {error}=await db.rpc('canal_add_note',{p_house:h.id,p_kind:kind,p_body:body});
  if(b)b.disabled=false;
  if(error)return toast(error.message);
  nDraft='';VIS=null;await chargerFiche(h.id,true);toast('Note enregistrée');
}

/* ---------- TABLEAU DE BORD DU RECOUVREUR ---------- */
let VIS=null,visBusy=false;
async function loadVis(){
  if(visBusy||(VIS&&Date.now()-VIS.t<6e4))return;
  visBusy=true;
  try{
    if(!navigator.onLine)throw new Error('off');
    const d=new Date(),from=new Date(d.getFullYear(),d.getMonth(),1).toISOString();
    const r=await db.from('canal_house_notes').select('house_id').eq('kind','visite').gte('created_at',from).limit(5000);
    if(r.error)throw r.error;
    VIS={t:Date.now(),set:new Set(r.data.map(x=>idOf(x.house_id)))};
    if(tab==0&&!$('dlg').open&&me&&me.role=='AGENT'&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||''))render();
  }catch(_){if(!VIS)VIS={t:Date.now(),set:new Set(),off:true}}
  visBusy=false;
}
function agentHome(){
  loadVis();
  const m=idx(),mine=hs().filter(h=>h.active&&idOf(h.agent_id)==idOf(me.id)),cur=nowM();
  const sm=h=>m.map.get(idOf(h.id))||{k:'OK',solde:0,arr:0,rows:[]};
  const paidNow=new Set(live().filter(p=>p.paid_at.slice(0,7)==cur).map(p=>idOf(p.house_id)));
  const ok=mine.filter(h=>!sm(h).solde),late=mine.filter(h=>sm(h).arr>0);
  const visited=h=>(VIS&&VIS.set.has(idOf(h.id)))||paidNow.has(idOf(h.id));
  const notV=mine.filter(h=>!visited(h));
  const att=mine.reduce((t,h)=>t+((sm(h).rows.find(r=>r.m==cur)||{}).exp||0),0);
  const reste=mine.reduce((t,h)=>t+sm(h).solde,0),enc=sum(thisMonth().filter(p=>idOf(p.agent_id)==idOf(me.id)));
  const prio=mine.filter(h=>sm(h).solde).sort((a,b)=>sm(b).arr-sm(a).arr||sm(b).solde-sm(a).solde).slice(0,10);
  return kpi([[mine.length,'Maisons affectées','blue'],[ok.length,'Maisons à jour','green'],[late.length,'Maisons en retard','orange'],[VIS&&!VIS.off?notV.length:(notV.length+'*'),'Non visitées ce mois','red'],[F(att),'Attendu ce mois','navy'],[F(enc),'Encaissé ce mois','green'],[F(reste),'Reste à recouvrer','violet'],[F(sum(held(me.id))),'Espèces à verser','navy']])
    +card('Rechercher une maison',`<input id="aq" type="search" placeholder="Nom, n° de maison, téléphone, quartier…" value="${esc(aq)}" autocomplete="off"><div id="alist">${agList()}</div>`)
    +card('À visiter en priorité',prio.map(h=>hRow(h,m)).join('')||'<p>🟢 Toutes vos maisons sont à jour.</p>')
    +card('Dernières opérations',live().slice(0,5).map(p=>row(H.find(h=>idOf(h.id)==idOf(p.house_id))?.name||'Maison',`${dtFR(p.paid_at)} · ${esc(p.method)}`,`<em>${F(p.amount)}</em>`)).join(''))
    +(VIS&&VIS.off?'<small>* Hors connexion : les visites enregistrées ne sont pas prises en compte.</small>':'')
    +'<button class="btn b" data-reload="1">Actualiser</button>';
}
function agList(){
  const t=nrm(aq).split(/\s+/).filter(Boolean).map(x=>/^[+\d]+$/.test(x)?dgt(x):x);if(!t.length)return '';
  const m=idx(),l=hs().filter(h=>{const hay=nrm([h.name,h.payer,h.owner_name,h.occupant_name,h.address,h.district,h.code,h.payer_code,h.phone,h.phone2].join(' '))+' '+dgt(h.phone)+' '+dgt(h.phone2);return t.every(x=>hay.includes(x))});
  return `<small>${l.length} résultat(s)</small>`+l.slice(0,8).map(h=>hRow(h,m)).join('');
}

/* ---------- RAPPORTS ET EXPORTS ---------- */
function csvDl(name,rows){
  const cell=x=>'"'+String(x??'').replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"';
  saveBlob(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(';')).join('\n')],{type:'text/csv'}),name);
}
function annuel(y){
  const m=idx(),out=Array.from({length:12},(_,i)=>({i,exp:0,paid:0,n:0}));
  for(const s of m.map.values())for(const r of s.rows)if(r.m.slice(0,4)==String(y)){const o=out[+r.m.slice(5,7)-1];o.exp+=r.exp;o.paid+=r.paid;o.n++}
  return out;
}
function rapports(){
  const m=idx(),mm=rpM;let att=0,pd=0,nb={PAYE:0,PART:0,NE:0,RET:0,IMP:0};
  for(const s of m.map.values())for(const r of s.rows)if(r.m==mm){att+=r.exp;pd+=r.paid;nb[r.st]++}
  const cash=live().filter(p=>p.paid_at.slice(0,7)==mm),A=annuel(rpY),tA=A.reduce((t,o)=>t+o.exp,0),tP=A.reduce((t,o)=>t+o.paid,0);
  const yrs=[];for(let y=new Date().getFullYear()+1;y>=new Date().getFullYear()-4;y--)yrs.push(y);
  const pct=(a,b)=>b?Math.round(a*100/b)+' %':'—';
  const byAg=new Map();live().filter(p=>p.paid_at.slice(0,4)==String(rpY)).forEach(p=>{const k=idOf(p.agent_id),o=byAg.get(k)||{n:0,t:0};o.n++;o.t+=p.amount;byAg.set(k,o)});
  let arr=0,late=0;for(const s of m.map.values()){arr+=s.arr;if(s.arr>0)late++}
  return card('Rapport mensuel',`<input id="rpm" type="month" value="${esc(rpM)}"><div class="grid">${[[F(att),'Attendu (échéances du mois)','blue'],[F(pd),'Payé sur ces échéances','green'],[F(att-pd),'Reste à payer','orange'],[pct(pd,att),'Taux de recouvrement','violet']].map(([v,l,c])=>`<div class="k" style="background:var(--${c})"><b>${v}</b><span>${l}</span></div>`).join('')}</div>`
      +`<p>Maisons : ${nb.PAYE} payée(s) · ${nb.PART} partielle(s) · ${nb.RET} en retard · ${nb.IMP} impayée(s) · ${nb.NE} non échue(s)</p><p>Argent reçu dans le mois : <b>${F(sum(cash))}</b> (${cash.length} opération(s))</p>`)
    +card('Rapport annuel',`<select id="rpy">${yrs.map(y=>`<option ${y==rpY?'selected':''}>${y}</option>`).join('')}</select><div class="tw"><table class="tbl"><thead><tr><th>Mois</th><th class="n">Attendu</th><th class="n">Payé</th><th class="n">Reste</th><th class="n">Taux</th></tr></thead><tbody>${A.map(o=>`<tr><td>${MOIS[o.i]}</td><td class="n">${o.n?F(o.exp):'—'}</td><td class="n">${o.n?F(o.paid):'—'}</td><td class="n">${o.n?F(o.exp-o.paid):'—'}</td><td class="n">${o.n?pct(o.paid,o.exp):'—'}</td></tr>`).join('')}</tbody><tfoot><tr><td><b>Total</b></td><td class="n"><b>${F(tA)}</b></td><td class="n"><b>${F(tP)}</b></td><td class="n"><b>${F(tA-tP)}</b></td><td class="n"><b>${pct(tP,tA)}</b></td></tr></tfoot></table></div>`)
    +card('Arriérés',`<p><b>${late}</b> maison(s) en retard · arriérés <b>${F(arr)}</b></p>`)
    +card('Encaissements par recouvreur ('+rpY+')',[...byAg].map(([k,o])=>row(who(k),o.n+' opération(s)',`<em>${F(o.t)}</em>`)).join(''))
    +card('Exports Excel (CSV)',`<button class="btn b" data-m="exp" data-id="maisons">État des maisons et arriérés</button><button class="btn b" data-m="exp" data-id="annuel">Rapport annuel ${rpY}</button>${admin()?'<button class="btn b" data-m="exp" data-id="factures">Toutes les factures</button>':''}<small>Les fichiers s’ouvrent directement dans Excel.</small>`);
}
async function exporter(k,b){
  if(k=='maisons'){
    const m=idx();
    return csvDl('maisons-arrieres.csv',[['N° maison','ID membre','Maison','Propriétaire','Occupant','Payeur','Téléphone','Téléphone 2','Quartier','Adresse','Recouvreur','Mensualité','Statut','Solde dû','Arriérés','Mois en retard','Dernier paiement'],
      ...hs().sort((a,b)=>a.name.localeCompare(b.name,'fr')).map(h=>{const s=m.map.get(idOf(h.id))||{k:'OK',solde:0,arr:0,late:0};return[h.code,h.payer_code,h.name,h.owner_name,h.occupant_name,h.payer,h.phone,h.phone2,h.district,h.address,h.agent_id?who(h.agent_id):'Non attribuée',h.fee,SP[s.k][0],s.solde,s.arr,s.late,s.last?dFR(s.last):'']})]);
  }
  if(k=='annuel')return csvDl('rapport-annuel-'+rpY+'.csv',[['Mois','Attendu','Payé','Reste','Taux %'],...annuel(rpY).map(o=>[MOIS[o.i],o.exp,o.paid,o.exp-o.paid,o.exp?Math.round(o.paid*100/o.exp):''])]);
  if(k=='factures'){
    if(!navigator.onLine)return toast(NEEDNET);
    b.disabled=true;let r;try{r=await all('canal_invoices')}catch(e){b.disabled=false;return toast(e.message)}b.disabled=false;
    const m=idx();
    return csvDl('factures.csv',[['N° facture','Version','Maison','Période','Émise le','Échéance','Montant initial','Frais / avoir','Total','Payé','Statut'],
      ...r.sort((a,b)=>a.number.localeCompare(b.number)).map(i=>{const h=H.find(x=>idOf(x.id)==idOf(i.house_id)),s=m.map.get(idOf(i.house_id)),x=s&&s.rows.find(q=>q.m==mk(i.month));return[i.number,'V'+pad(i.version),h?h.name:'',moisN(mk(i.month)),i.issued_at,i.due_date,i.base_amount,i.extra_fees,i.total,x?x.paid:'',x?SP[x.st][0]:'']})]);
  }
}
const reportB=typeof report=='function'?report:null;
if(reportB)report=function(){
  const s=reportB(),k='<section class="card"><h2>Mon compte';
  return s.includes(k)?s.replace(k,rapports()+k):s+rapports();
};

/* ---------- Bandeau animé et défilant ---------- */
function ticker(){
  const t=$('ticker'),n=$('tk-in');if(!t||!n)return;
  if(!me||!me.active||!H.length){t.hidden=true;return}
  let late=0,arr=0;for(const s of idx().map.values()){if(s.arr>0)late++;arr+=s.arr}
  const msgs=['Bonjour '+esc((me.name||'').split(' ')[0]),F(sum(thisMonth()))+' encaissés ce mois',late+' maison(s) en retard · '+F(arr)+' d’arriérés',esc(S.footer||'Merci pour votre confiance.')];
  const h=msgs.map(x=>`<span>${x}</span>`).join('');
  t.hidden=false;n.innerHTML=h+h;
}

/* ---------- Branchements ---------- */
const viewB=view;
view=function(){
  if(tab==1){
    if(fm){const h=H.find(x=>idOf(x.id)==idOf(fm));if(h)return ficheView(h);fm=null}
    return repertoire();
  }
  if(tab==0&&me&&me.role=='AGENT')return agentHome();
  return viewB();
};
const renderB=render;
render=function(){renderB();try{ticker()}catch(_){}};
const saveB=save;
save=async function(){return saveB()};

// Formulaire maison : propriétaire, occupant, quartier, 2e téléphone
const openB=open;
open=function(a,id){
  openB(a,id);
  if(a!='house'||!$('tel'))return;
  const h=H.find(x=>idOf(x.id)==idOf(id))||{};
  $('tel').insertAdjacentHTML('afterend',`<input id="h2" type="tel" placeholder="Téléphone secondaire" value="${esc(h.phone2)}">`);
  $('py').insertAdjacentHTML('beforebegin',`<input id="hw" placeholder="Nom du propriétaire" maxlength="80" value="${esc(h.owner_name)}"><input id="hc" placeholder="Nom de l’occupant" maxlength="80" value="${esc(h.occupant_name)}">`);
  $('ad').insertAdjacentHTML('afterend',`<input id="hd" placeholder="Quartier / secteur" maxlength="60" value="${esc(h.district)}">`);
  if(h.code||h.payer_code)$('n').insertAdjacentHTML('beforebegin',`<small>N° de maison : <b>${esc(h.code||'—')}</b> · Identifiant du membre : <b>${esc(h.payer_code||'—')}</b></small>`);
};

document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.tab!==undefined&&!b.dataset.m){fm=null;return}
  if(b.dataset.out!==undefined){idbRun('readwrite',o=>o.clear()).catch(()=>{});for(const k in FD)delete FD[k];fm=null;VIS=null;return}
  const a=b.dataset.m;if(!a)return;const id=b.dataset.id;
  if(a=='fiche')openFiche(id);
  else if(a=='back'){if(history.state&&history.state.fm)history.back();else{fm=null;render()}}
  else if(a=='sec'){fsec=+id;render()}
  else if(a=='rf'){rf=id;rlim=60;render()}
  else if(a=='more'){rlim+=60;$('rlist').innerHTML=repList()}
  else if(a=='inv')invDlg(id);
  else if(a=='invedit')invEdit(id);
  else if(a=='invsave')invSave(id,b);
  else if(a=='pdf'){b.disabled=true;await invPDF(id,'save');b.disabled=false}
  else if(a=='print'){b.disabled=true;await invPDF(id,'print');b.disabled=false}
  else if(a=='note')addNote($('nkind').value,$('nbody').value,b);
  else if(a=='visit')addNote('visite','Visite effectuée',b);
  else if(a=='exp')exporter(id,b);
});
addEventListener('popstate',e=>{if(fm&&!(e.state&&e.state.fm)){fm=null;render()}});
document.addEventListener('input',e=>{
  const i=e.target.id;
  if(i=='rq'){rq=e.target.value;rlim=60;$('rlist').innerHTML=repList()}
  else if(i=='aq'){aq=e.target.value;$('alist').innerHTML=agList()}
  else if(i=='nbody')nDraft=e.target.value;
  else if(i=='ia'){const x=invCtx(cur&&cur.id).i;const v=parseInt(e.target.value,10);const el=$('ip');if(el&&x&&!Number.isNaN(v))el.textContent='Nouveau total : '+F(x.base_amount+v)}
});
document.addEventListener('change',e=>{
  const i=e.target.id,v=e.target.value;
  if(i=='rsort'){rs=v;$('rlist').innerHTML=repList()}
  else if(i=='rag'){rg=v;$('rlist').innerHTML=repList()}
  else if(i=='fyr'){fy=+v;render()}
  else if(i=='nkind')nKind=v;
  else if(i=='rpm'&&v){rpM=v;render()}
  else if(i=='rpy'){rpY=+v;render()}
});
// Le champ « ajustement » doit retrouver la facture en cours d'édition
const invEditB=invEdit;
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&b.dataset.m=='invedit')cur={a:'inv',id:b.dataset.id}},true);

// Premier affichage si les données sont déjà là
if(me&&H.length)render();
})();
