/* CITÉ PORT premium : répertoire, fiche maison, espace recouvreur, bandeau, liste déroulante */
(()=>{const s=document.createElement('style');s.id='premium';s.textContent="\n:root{--red:#d92d3a;--royal:#1f5fe0}\n/* Bandeau */\nheader{background:linear-gradient(120deg,var(--navy),var(--royal));color:#fff;padding:10px 14px;border-radius:16px;margin:8px 0 0}\nheader b{border-left-color:#ffffff99}header small{font-weight:500;opacity:.85}\nheader .l{perspective:500px;border-radius:12px;box-shadow:0 4px 14px #0005}\nheader .l img{transform-style:preserve-3d;animation:cpspin 8s ease-in-out infinite}\n@keyframes cpspin{0%,100%{transform:rotateY(-18deg)}50%{transform:rotateY(18deg)}}\n#tick{overflow:hidden;background:var(--card);border:1px solid var(--line);border-radius:12px;margin:8px 0 12px;font-size:13px;color:var(--mut);white-space:nowrap}\n#tick .tk{display:flex;width:max-content;animation:cptk 45s linear infinite}#tick:hover .tk{animation-play-state:paused}\n#tick span{padding:7px 48px}@keyframes cptk{to{transform:translateX(-50%)}}\n@media(prefers-reduced-motion:reduce){header .l img,#tick .tk{animation:none}}\n/* Cartes, boutons, fenêtres */\n.card{border:1px solid var(--line);box-shadow:0 8px 24px -14px #0b2f6b55}\n.k{background-image:linear-gradient(135deg,#ffffff2b,#0000);box-shadow:0 8px 20px -12px #0b2f6b88}\n.btn{box-shadow:0 6px 16px -8px #0b2f6b88;transition:filter .15s,transform .1s}.btn:active{transform:scale(.98)}\n.mini{transition:background .15s}nav button{transition:color .15s}\ndialog[open]{animation:cpup .25s ease}@keyframes cpup{from{transform:translateY(24px);opacity:0}}\n@media(min-width:600px){dialog.big{max-width:760px}}\n.sh{font-size:17px;margin:4px 0 0}\n.red{color:var(--red)}.grn{color:var(--green)}\n/* Statuts */\n.st{display:inline-block;padding:2px 9px;border-radius:99px;font-size:11.5px;font-weight:700;white-space:nowrap;color:#fff}\n.st.ok{background:var(--green)}.st.part{background:var(--orange)}.st.late{background:var(--red)}.st.unpaid{background:#9b1c28}\n.st.susp{background:var(--mut)}.st.fut{background:var(--royal)}.st.none{background:var(--line);color:var(--mut)}\n/* Répertoire */\n.mhead{display:grid;gap:0}@media(min-width:600px){.mhead{grid-template-columns:2fr 1fr;gap:8px}}\n.mcard{border-top:1px solid var(--line);display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0}\n.mmain{flex:1 1 220px;cursor:pointer;padding:6px 6px;border-radius:10px}.mmain:hover{background:var(--bg)}\n.mmain small{display:block;color:var(--mut)}.mtop{display:flex;justify-content:space-between;gap:8px;align-items:center}\n.macts{display:flex;gap:6px}\n/* Fiche */\n.fh{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}.fh h2{margin:0}.fh small{color:var(--mut)}\n.fk{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}\n.fk div{background:var(--bg);border-radius:10px;padding:8px;text-align:center}.fk b{display:block;font-size:15px}.fk small{color:var(--mut);font-size:11px}\n.chips.fsec{flex-wrap:nowrap;overflow-x:auto}.fsec .mini{white-space:nowrap}\n.fbody{min-height:160px;margin-bottom:6px}\n.dl{display:grid;grid-template-columns:120px 1fr;gap:7px 10px;font-size:14px}.dl dt{color:var(--mut)}.dl dd{margin:0;font-weight:600}.dl a{color:var(--royal)}\n.tbw{overflow-x:auto}.tb{width:100%;border-collapse:collapse;font-size:13px}\n.tb th{text-align:left;color:var(--mut);font-size:11px;padding:6px 4px;font-weight:600}.tb td{padding:8px 4px;border-top:1px solid var(--line);white-space:nowrap}\n.ver{margin:6px 0 0 8px;padding-left:10px;border-left:3px solid var(--violet);font-size:13px}\n@media print{#tick{display:none}}\n\n\n.dd{position:relative}.dd input{padding-right:46px}\n.ddb{position:absolute;right:0;top:0;height:48px;width:44px;font-size:18px;color:var(--mut)}\n.ddp{position:absolute;left:0;right:0;top:50px;z-index:30;background:var(--card);border:1px solid var(--line);border-radius:12px;max-height:55vh;max-height:55dvh;overflow:auto;box-shadow:0 14px 34px -10px #0b2f6b77;overscroll-behavior:contain}\n.ddh{padding:8px 12px;font-size:12px;color:var(--mut);position:sticky;top:0;background:var(--card);border-bottom:1px solid var(--line)}\n.ddi{display:flex;gap:10px;align-items:center;padding:10px 12px;border-top:1px solid var(--line);cursor:pointer}\n.ddi:hover{background:var(--bg)}.ddi>b{flex:none;min-width:58px;color:var(--royal)}\n.ddi>span{flex:1;min-width:0}.ddi small{display:block;color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.ddi em{font-style:normal;font-size:12px;font-weight:700;white-space:nowrap}\n";document.head.append(s)})();

(()=>{
if(typeof view!=='function'||typeof db==='undefined'||!db)return;
const MOIS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const pad=n=>String(n).padStart(2,'0'),norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),dg=s=>String(s??'').replace(/\D/g,'');
const dlg=()=>$('dlg');
let mq='',mf='',ms='az',mlim=40,pm=null,pmP=null,FS={};

/* ---------- Données dérivées ---------- */
const paidMap=()=>{if(pmP!==P){pmP=P;pm=new Map();for(const p of live())pm.set(String(p.house_id),(pm.get(String(p.house_id))||0)+p.amount)}return pm};
// à jour : rien dû · en retard : solde dû mais déjà payé en partie · impayé : solde dû, aucun paiement · suspendu : abonnement résilié
const hs=h=>!h.active?'susp':!due(h)?'ok':(paidMap().get(String(h.id))||0)>0?'late':'unpaid';
const SL={ok:['À jour','ok'],late:['En retard','late'],unpaid:['Impayé','unpaid'],susp:['Suspendu','susp']};
const cache=new WeakMap();
const hay=h=>{let v=cache.get(h);if(!v){v=[norm([h.name,h.payer,h.owner_name,h.occupant_name,h.address,h.district,h.code,h.payer_code,h.id].join(' ')),dg(h.phone)+' '+dg(h.phone2)];cache.set(h,v)}return v};
const match=(h,t)=>!t||t.trim().split(/\s+/).every(w=>{const n=norm(w),d=dg(w),v=hay(h);return v[0].includes(n)||(d.length>=3&&v[1].includes(d))});

/* ---------- Répertoire ---------- */
const mrow=h=>{const [t,c]=SL[hs(h)],d=due(h);
 return `<div class="mcard"><div class="mmain" data-mh="${h.id}" role="button" tabindex="0"><div class="mtop"><b>${esc(h.name)}</b><span class="st ${c}">${t}</span></div><small>${h.code?'N° '+esc(h.code)+' · ':''}${esc(h.district||h.address||'')}</small><small>Payeur : ${esc(h.payer||h.name)}${h.phone?' · '+esc(h.phone):''}</small><small>${F(h.fee)} / mois · ${d?`<b class="red">Doit ${F(d)}</b>`:'<b class="grn">Aucun solde dû</b>'}</small></div>${admin()?`<div class="macts">${btn('house',h.id,'Modifier')}<button class="mini" data-delh="${h.id}">Supprimer</button></div>`:''}</div>`};
const SORT={az:(a,b)=>a.name.localeCompare(b.name),za:(a,b)=>b.name.localeCompare(a.name),num:(a,b)=>(a.code||'').localeCompare(b.code||'',undefined,{numeric:true})||a.name.localeCompare(b.name),debt:(a,b)=>due(b)-due(a)};
const mfilter=()=>houses().filter(h=>(!mf||hs(h)==mf)&&match(h,mq)).sort(SORT[ms]);
const mlist=()=>{const l=mfilter();return `<small>${l.length} maison(s)</small>`+(l.slice(0,mlim).map(mrow).join('')||'<p>Aucune maison trouvée. Essayez un autre nom, numéro ou quartier.</p>')+(l.length>mlim?`<button class="btn b" data-mmore="1">Voir plus (${l.length-mlim})</button>`:'')};
const maisons=()=>{const c={ok:0,late:0,unpaid:0,susp:0},hh=houses();hh.forEach(h=>c[hs(h)]++);
 const chips=[['','Toutes',hh.length],['ok','À jour',c.ok],['late','En retard',c.late],['unpaid','Impayé',c.unpaid],['susp','Suspendu',c.susp]].map(([k,t,n])=>`<button class="mini ${mf==k?'on':''}" data-mf="${k}">${t} <b>${n}</b></button>`).join('');
 return `<div class="mhead"><input id="mq" type="search" placeholder="N° de maison, propriétaire, payeur, téléphone, quartier…" value="${esc(mq)}" autocomplete="off"><select id="ms" aria-label="Tri">${[['az','Nom A → Z'],['za','Nom Z → A'],['num','N° de maison'],['debt','Plus gros solde dû']].map(([k,t])=>`<option value="${k}" ${ms==k?'selected':''}>${t}</option>`).join('')}</select></div><div class="chips">${chips}</div>`+(admin()?'<button class="btn b" data-act="house">Ajouter une maison</button>':'')+`<section class="card"><div id="mlist">${mlist()}</div></section>`};

/* ---------- Espace recouvreur ---------- */
const ares=t=>{const mine=houses().filter(h=>h.agent_id==me.id),l=t?mine.filter(h=>match(h,t)).slice(0,8):mine.filter(h=>due(h)).sort(SORT.debt).slice(0,5);
 return (t?'':'<small>Les plus gros soldes à recouvrer</small>')+(l.map(mrow).join('')||'<p>Aucune maison trouvée.</p>')};
const agentDash=()=>{
 const mine=houses().filter(h=>h.active&&h.agent_id==me.id),dus=mine.filter(h=>due(h)),mth=thisMonth().filter(p=>p.agent_id==me.id),
  nv=dus.filter(h=>!mth.some(p=>String(p.house_id)==String(h.id))),enc=sum(mth),reste=dus.reduce((t,h)=>t+due(h),0);
 return '<h2 class="sh">Mon espace de travail</h2>'+kpi([[mine.length,'Maisons affectées','navy'],[mine.length-dus.length,'Maisons à jour','green'],[dus.length,'Maisons en retard','red'],[nv.length,'Sans encaissement ce mois','orange'],[F(enc+reste),'Attendu (encaissé + restant)','blue'],[F(enc),'Encaissé ce mois','green'],[F(reste),'Reste à recouvrer','red']])
  +'<section class="card"><h2>Trouver une maison</h2><input id="aq" type="search" placeholder="Nom, n°, téléphone, quartier…" autocomplete="off"><div id="ares"></div><button class="btn b" data-tab="1">Voir toutes mes maisons</button></section>'};

/* ---------- Fiche individuelle ---------- */
const tl=n=>n?`<a href="tel:${esc(String(n).replace(/[^\d+]/g,''))}">${esc(n)}</a>`:'—';
const ym=()=>new Date().toISOString().slice(0,7);
function calc(){
 const h=FS.h,dues=(FS.dues||[]).filter(x=>x.month).sort((a,b)=>a.month.localeCompare(b.month));
 let paid=sum(live().filter(p=>String(p.house_id)==String(h.id)));
 return dues.map(d=>{const x=Math.min(paid,d.amount);paid-=x;return{m:d.month.slice(0,7),att:d.amount,pay:x,reste:d.amount-x}});
}
const mstat=x=>!x?['—','none']:!x.reste?['PAYÉ','ok']:x.pay>0?['PARTIEL','part']:x.m>ym()?['NON ÉCHU','fut']:x.m==ym()?['EN RETARD','late']:['IMPAYÉ','unpaid'];
const yearRows=all=>MOIS.map((n,i)=>{const x=all.find(a=>a.m==FS.year+'-'+pad(i+1));return{n,x,s:mstat(x)}});
const secA=()=>{const h=FS.h;return `<dl class="dl"><dt>Référence</dt><dd>${esc(h.code||String(h.id).slice(0,8))}</dd><dt>Propriétaire</dt><dd>${esc(h.owner_name||'—')}</dd><dt>Occupant</dt><dd>${esc(h.occupant_name||'—')}</dd><dt>Payeur</dt><dd>${esc(h.payer||h.name)}${h.payer_code?' ('+esc(h.payer_code)+')':''}</dd><dt>Téléphone</dt><dd>${tl(h.phone)}</dd><dt>Téléphone 2</dt><dd>${tl(h.phone2)}</dd><dt>Adresse</dt><dd>${esc(h.address||'—')}</dd><dt>Quartier</dt><dd>${esc(h.district||'—')}</dd><dt>Inscription</dt><dd>${h.created_at?new Date(h.created_at).toLocaleDateString('fr-FR'):'—'}</dd><dt>Mensualité</dt><dd>${F(h.fee)}</dd><dt>Recouvreur</dt><dd>${esc(who(h.agent_id))}</dd></dl>`+(admin()?`<div class="chips" style="margin-top:12px">${btn('house',h.id,'Modifier cette maison')}</div>`:'')};
const secB=()=>{
 if(!FS.loaded)return '<p>Chargement…</p>';
 const all=calc(),ya=all.filter(a=>a.m.startsWith(String(FS.year))),yrs=[...new Set([new Date().getFullYear(),...all.map(a=>+a.m.slice(0,4))])].sort((a,b)=>b-a),rows=yearRows(all);
 const att=sum2(ya,'att'),pay=sum2(ya,'pay'),arr=ya.filter(a=>a.m<=ym()).reduce((t,a)=>t+a.reste,0),pd=ya.filter(a=>!a.reste).length,rt=ya.filter(a=>a.reste&&a.m<=ym()).length;
 return `<select id="fy" aria-label="Année">${yrs.map(y=>`<option ${y==FS.year?'selected':''}>${y}</option>`).join('')}</select>`
 +`<div class="tbw"><table class="tb"><tr><th>Mois</th><th>Attendu</th><th>Payé</th><th>Reste</th><th>Statut</th></tr>${rows.map(({n,x,s})=>`<tr><td>${n}</td><td>${x?F(x.att):'—'}</td><td>${x?F(x.pay):'—'}</td><td>${x?F(x.reste):'—'}</td><td><span class="st ${s[1]}">${s[0]}</span></td></tr>`).join('')}</table></div>`
 +kpi([[F(att),'Attendu '+FS.year,'navy'],[F(pay),'Encaissé','green'],[F(arr),'Arriérés échus','red'],[(att?Math.round(pay/att*100):0)+' %','Taux de recouvrement','violet'],[pd,'Mois payés','green'],[rt,'Mois en retard','orange']])
 +`<button class="btn b" data-fexp="1">Exporter l’année (Excel/CSV)</button>`};
const sum2=(l,k)=>l.reduce((t,x)=>t+x[k],0);
const diff=v=>{const o=v.old_values||{},n=v.new_values||{};const k=[...new Set([...Object.keys(o),...Object.keys(n)])];return k.map(c=>`${esc(c)} : ${esc(JSON.stringify(o[c]??'—'))} → ${esc(JSON.stringify(n[c]??'—'))}`).join('<br>')};
const secC=()=>{
 if(!FS.loaded)return '<p>Chargement…</p>';
 if(!FS.inv)return '<p>Les factures ne sont pas accessibles pour cette maison.</p>';
 if(!FS.inv.length)return '<p>Aucune facture pour cette maison.</p>';
 return FS.inv.map(i=>{const n=/-V\d+$/.test(i.number||'')?i.number:(i.number||'FACT')+'-V'+pad(i.version||1),tot=i.total??((i.base_amount||0)+(i.extra_fees||0)),vs=FS.ver[i.id];
  return row(n,`${i.month?nomMois(i.month.slice(0,7)):''}${i.due_date?' · échéance '+new Date(i.due_date).toLocaleDateString('fr-FR'):''}${i.status?' · '+esc(i.status):''}<br>Base ${F(i.base_amount||0)} + frais ${F(i.extra_fees||0)}`,`<em>${F(tot)}</em><button class="mini" data-fver="${i.id}">Versions</button>`)
  +(vs?`<div class="ver">${vs.length?vs.map(v=>`<p><b>V${pad(v.version)}</b> · ${new Date(v.changed_at).toLocaleString('fr-FR')} · ${esc(who(v.changed_by))}${v.reason?'<br>Motif : '+esc(v.reason):''}<br>${diff(v)}</p>`).join(''):'<p>Aucune modification enregistrée.</p>'}</div>`:'')}).join('')};
const secD=()=>{
 if(!FS.loaded)return '<p>Chargement…</p>';
 const h=FS.h,dus=calc().filter(x=>x.reste>0),d=due(h);
 if(!d&&!dus.length)return '<p class="grn"><b>Aucun retard : la maison est à jour.</b></p>';
 return `<p><b class="red">Solde dû : ${F(d)}</b> (environ ${Math.ceil(d/h.fee)} mois)</p>`+dus.map(x=>{const s=mstat(x);return row(nomMois(x.m),`Attendu ${F(x.att)} · payé ${F(x.pay)}`,`<em>${F(x.reste)}</em><span class="st ${s[1]}">${s[0]}</span>`)}).join('')
 +`<div class="chips" style="margin-top:10px">${me.role!='SUPER_ADMIN'?btn('pay',h.id,'Encaisser'):''}${h.phone?link(esc(wa(h.phone,relance(h))),'Relancer (WhatsApp)')+link(`sms:${esc(String(h.phone).replace(/[^\d+]/g,''))}?body=${encodeURIComponent(relance(h))}`,'SMS')+link('tel:'+esc(h.phone),'Appeler'):''}</div>`};
const secE=()=>{const l=P.filter(p=>String(p.house_id)==String(FS.h.id));
 return `<small>${l.length} opération(s) · total valide ${F(sum(l.filter(p=>!p.cancelled_at)))}</small>`+(l.map(payRow).join('')||'<p>Aucun paiement enregistré.</p>')};
const secF=()=>{const h=FS.h;
 return `<p>${h.phone?link('tel:'+esc(h.phone),'Appeler '+esc(h.phone))+link(esc(wa(h.phone,'Bonjour '+(h.payer||h.name))),'WhatsApp'):''}${h.phone2?link('tel:'+esc(h.phone2),'Appeler '+esc(h.phone2)):''}</p><h2 style="margin-top:12px">Observations</h2>`
 +(FS.loaded?(FS.notes||[]).map(n=>row(esc(n.body),new Date(n.created_at).toLocaleString('fr-FR')+' · '+esc(who(n.author_id)))).join('')||'<p>Aucune observation.</p>':'<p>Chargement…</p>')
 +'<textarea id="fnote" rows="2" maxlength="500" placeholder="Ajouter une observation (promesse de paiement, visite, remarque…)"></textarea><button class="btn b" data-fnote="1">Enregistrer l’observation</button>'};
const SEC=[['Infos',secA],['Paiements',secB],['Factures',secC],['Retards',secD],['Historique',secE],['Contacts',secF]];
function draw(){
 const h=FS.h,[t,c]=SL[hs(h)];document.body.append($('toast'));
 dlg().innerHTML=`<div class="fh"><div><h2>${esc(h.name)}</h2><small>${h.code?'N° '+esc(h.code)+' · ':''}${esc(h.district||h.address||'')}</small></div><span class="st ${c}">${t}</span></div>`
 +`<div class="fk"><div><b>${F(h.fee)}</b><small>Par mois</small></div><div><b class="${due(h)?'red':'grn'}">${F(due(h))}</b><small>Solde dû</small></div><div><b>${F(paidMap().get(String(h.id))||0)}</b><small>Total payé</small></div></div>`
 +`<div class="chips fsec">${SEC.map(([n],i)=>`<button class="mini ${i==FS.sec?'on':''}" data-ft="${i}">${n}</button>`).join('')}</div><div class="fbody">${SEC[FS.sec][1]()}</div><button class="btn b" data-close="1">Fermer</button>`;
}
async function fiche(id){
 const h=H.find(x=>x.id==id);if(!h)return;
 FS={h,year:new Date().getFullYear(),sec:0,ver:{},loaded:false};
 if(dlg().open)dlg().close();draw();dlg().className='big';dlg().showModal();
 const g=f=>soft(async()=>{const {data,error}=await f();if(error)throw error;return data});
 const [d,i,n]=await Promise.all([
  g(()=>db.from('canal_dues').select('*').eq('house_id',h.id).order('month')),
  g(()=>db.from('canal_invoices').select('*').eq('house_id',h.id).order('month',{ascending:false})),
  g(()=>db.from('canal_house_notes').select('*').eq('house_id',h.id).order('created_at',{ascending:false}))]);
 if(FS.h!==h)return;
 FS.dues=d||D.filter(x=>x.month&&String(x.house_id)==String(h.id));FS.inv=i;FS.notes=n;FS.loaded=true;
 if(dlg().open)draw();
}
async function addNote(b){
 const t=$('fnote'),body=t.value.trim();if(body.length<2)return toast('Écrivez une observation.');
 const o={house_id:FS.h.id,kind:'note',body,author_id:me.id};if(me.org_id)o.org_id=me.org_id;
 b.disabled=true;const {data,error}=await db.from('canal_house_notes').insert(o).select();b.disabled=false;
 if(error)return toast('Enregistrement impossible : '+error.message);
 FS.notes=[...(data||[]),...(FS.notes||[])];draw();toast('Observation ajoutée');
}
async function versions(id){
 const {data,error}=await db.from('canal_invoice_versions').select('*').eq('invoice_id',id).order('version');
 if(error)return toast(error.message);FS.ver[id]=data;draw();
}
function exporter(){
 const all=calc(),rows=[['Mois','Attendu','Payé','Reste','Statut'],...yearRows(all).map(({n,x,s})=>[n+' '+FS.year,x?.att??'',x?.pay??'',x?.reste??'',s[0]])];
 saveBlob(new Blob(['\ufeff'+rows.map(r=>r.join(';')).join('\n')],{type:'text/csv'}),`maison-${FS.h.code||String(FS.h.id).slice(0,8)}-${FS.year}.csv`);
}

/* ---------- Bandeau défilant ---------- */
function ticker(){
 let t=$('tick');const hd=document.querySelector('header');if(!hd)return;
 if(!t){t=document.createElement('div');t.id='tick';t.setAttribute('aria-live','off');hd.after(t)}
 const m=me?`${S.org_name||'CITÉ PORT – Réseau canal'}  ·  Encaissé ce mois : ${F(sum(thisMonth()))}  ·  Reste à recouvrer : ${F(houses().filter(h=>h.active).reduce((a,h)=>a+due(h),0))}  ·  ${S.footer||'Merci pour votre confiance'}`:'CITÉ PORT – Réseau canal';
 t.innerHTML=`<div class="tk"><span>${esc(m)}</span><span>${esc(m)}</span></div>`;
}

/* ---------- Branchement sur l'application existante ---------- */
const viewBase=view;
view=function(){if(tab==1)return maisons();const v=viewBase();return tab==0&&me.role=='AGENT'?agentDash()+v:v};
const renderBase2=render;
render=function(){renderBase2();ticker();if(tab==0&&$('ares'))$('ares').innerHTML=ares('')};
const openBase2=open;
open=function(a,id){if(dlg().open)dlg().close();dlg().className='';openBase2(a,id)};
dlg().addEventListener('close',()=>{if(!dlg().open)dlg().className=''});

document.addEventListener('click',e=>{
 const m=e.target.closest('[data-mh]');if(m){fiche(m.dataset.mh);return}
 const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if('mf' in d){mf=d.mf;mlim=40;render()}
 else if(d.mmore){mlim+=40;$('mlist').innerHTML=mlist()}
 else if(d.ft){FS.sec=+d.ft;draw()}
 else if(d.fnote)addNote(b);
 else if(d.fver)versions(d.fver);
 else if(d.fexp)exporter();
});
document.addEventListener('keydown',e=>{if(e.key=='Enter'&&e.target.dataset?.mh)fiche(e.target.dataset.mh)});
document.addEventListener('input',e=>{const i=e.target.id;
 if(i=='mq'){mq=e.target.value;mlim=40;$('mlist').innerHTML=mlist()}
 else if(i=='aq')$('ares').innerHTML=ares(e.target.value.trim())});
document.addEventListener('change',e=>{const i=e.target.id;
 if(i=='ms'){ms=e.target.value;mlim=40;$('mlist').innerHTML=mlist()}
 else if(i=='fy'){FS.year=+e.target.value;draw()}});
ticker();if(me)render();
})();


(()=>{
if(typeof render!=='function'||typeof houses!=='function')return;
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),dg=s=>String(s??'').replace(/\D/g,'');
const ok=(h,t)=>!t||t.split(/\s+/).every(w=>{const n=norm(w),d=dg(w);return norm([h.name,h.payer,h.owner_name,h.occupant_name,h.address,h.district,h.code,h.payer_code].join(' ')).includes(n)||(d.length>=3&&(dg(h.phone)+' '+dg(h.phone2)).includes(d))});
const byCode=(a,b)=>(a.code?0:1)-(b.code?0:1)||(a.code||'').localeCompare(b.code||'',undefined,{numeric:true})||a.name.localeCompare(b.name);
const hideAll=()=>document.querySelectorAll('.ddp').forEach(p=>p.hidden=true);
function fill(inp){
 const p=inp.parentNode.querySelector('.ddp');if(!p)return;
 const l=houses().filter(h=>ok(h,inp.value.trim())).sort(byCode),MAX=300;
 p.innerHTML=`<div class="ddh">${l.length} maison(s)${l.length>MAX?' · tapez pour affiner':''}</div>`
  +(l.slice(0,MAX).map(h=>{const d=due(h);return `<div class="ddi" data-mh="${h.id}" role="option"><b>${h.code?'N° '+esc(h.code):'—'}</b><span>${esc(h.payer||h.name)}<small>${esc(h.name)}${h.phone?' · '+esc(h.phone):''}</small></span><em class="${!h.active?'':d?'red':'grn'}">${!h.active?'Résilié':d?F(d):'À jour'}</em></div>`}).join('')||'<div class="ddh">Aucune maison trouvée.</div>');
 p.hidden=false;
}
const enhance=()=>['mq','aq'].forEach(id=>{
 const i=$(id);if(!i||i.parentNode.classList.contains('dd'))return;
 const w=document.createElement('div'),p=document.createElement('div'),b=document.createElement('button');
 w.className='dd';p.className='ddp';p.hidden=true;p.setAttribute('role','listbox');
 b.type='button';b.className='ddb';b.textContent='▾';b.setAttribute('aria-label','Afficher la liste des maisons');
 i.placeholder='Choisir ou rechercher : n° de maison, payeur, téléphone…';
 i.replaceWith(w);w.append(i,b,p);
});
const r0=render;render=function(){r0();enhance()};
document.addEventListener('focusin',e=>{if(e.target.matches?.('#mq,#aq'))fill(e.target)});
document.addEventListener('input',e=>{if(e.target.matches?.('#mq,#aq'))fill(e.target)});
document.addEventListener('keydown',e=>{if(e.key=='Escape')hideAll()});
document.addEventListener('click',e=>{
 const b=e.target.closest('.ddb');
 if(b){const w=b.parentNode,p=w.querySelector('.ddp'),i=w.querySelector('input');if(p.hidden)fill(i);else p.hidden=true;return}
 if(e.target.closest('.ddi')||!e.target.closest('.dd'))hideAll();
 else if(e.target.matches('#mq,#aq')&&e.target.parentNode.querySelector('.ddp').hidden)fill(e.target);
});
if(me)enhance();
})();
