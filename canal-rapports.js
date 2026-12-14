// CITÉ PORT : identifiants maison/payeur + rapports mensuel et annuel
(()=>{
if(typeof render!=='function'||typeof db==='undefined'||!db)return;

// ===== 1. Identifiants =====
const ids=h=>h?.code?`${h.code} · ${h.payer_code}`:'';
const openPrec=open,savePrec=save,reportPrec=report;
open=function(a,id){
  openPrec(a,id);
  if(a!='house'||!$('tel'))return;
  const h=H.find(x=>x.id==id),vus=new Map();
  houses().forEach(x=>{if(x.payer_code&&!vus.has(x.payer_code))vus.set(x.payer_code,x)});
  $('tel').insertAdjacentHTML('afterend',`<input id="tel2" type="tel" placeholder="2e téléphone (facultatif)" value="${esc(h?.phone2)}">`);
  $('py').insertAdjacentHTML('beforebegin',(h?.code?`<p><b>${esc(ids(h))}</b></p>`:'')+`<label for="pc">Même payeur que (si déjà enregistré)</label><select id="pc"><option value="">Automatique (selon le téléphone)</option>${[...vus].map(([c,x])=>`<option value="${c}" ${h?.payer_code==c?'selected':''}>${c} · ${esc(x.payer||x.name)} · ${esc(x.phone)}</option>`).join('')}</select>`);
  $('pc').onchange=e=>{const x=vus.get(e.target.value);if(!x)return;$('py').value=x.payer||x.name;if(!$('tel').value)$('tel').value=x.phone||'';if(!$('tel2').value)$('tel2').value=x.phone2||''};
};
save=async function(){
  const {a,id}=cur;
  if(a!='house'||!navigator.onLine||String(id).startsWith('hl-'))return savePrec();
  const v=i=>$(i).value.trim(),o={name:v('n'),address:v('ad'),payer:v('py')||null,phone:v('tel'),phone2:v('tel2')||null,payer_code:v('pc')||null,fee:Number(v('v')),agent_id:v('g')||null,active:!!v('s')};
  if(!o.name||!(o.fee>0))return toast('Saisissez le nom et le montant.');
  const t=db.from('canal_houses'),{data,error}=await(id?t.update(o).eq('id',id):t.insert(o)).select();
  if(error)return toast(/phone2|payer_code/.test(error.message)?'Exécutez d’abord identifiants.sql dans Supabase.':error.message);
  if(!data.length)return toast('Modification non autorisée.');
  $('dlg').close();await load();toast('Enregistré : '+ids(data[0]));
};
// Affiche les identifiants sous chaque maison
const marquer=()=>document.querySelectorAll('#main [data-act="house"][data-id],#main [data-act="pay"][data-id]').forEach(b=>{
  const r=b.closest('.row'),h=H.find(x=>x.id==b.dataset.id);
  if(r&&h?.code&&!r.querySelector('.cid'))r.querySelector('div').insertAdjacentHTML('beforeend',`<small class="cid">🆔 ${esc(ids(h))}${h.phone2?' · Tél 2 : '+esc(h.phone2):''}</small>`);
});
new MutationObserver(marquer).observe($('main'),{childList:true,subtree:true});

// ===== 2. Rapports =====
const MOIS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
report=function(){
  if(!admin())return reportPrec();
  const now=new Date().toISOString();
  return card('Rapports financiers',`<label for="rmois">Mois</label><input id="rmois" type="month" value="${now.slice(0,7)}"><button class="btn b" data-rm="mois">📄 Rapport mensuel</button><label for="ran">Année</label><input id="ran" type="number" value="${now.slice(0,4)}"><button class="btn" data-rm="an">📊 Rapport annuel</button><input id="rresp" placeholder="Responsable (nom et fonction)" value="${esc(me.name)}"><input id="rlieu" placeholder="Fait à (lieu)"><textarea id="robs" rows="3" placeholder="Observations, difficultés, mesures prises (facultatif)"></textarea>`)+reportPrec();
};
const table=(tete,lignes)=>`<table><tr>${tete.map(t=>`<th>${t}</th>`).join('')}</tr>${lignes.map(l=>`<tr>${l.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')||`<tr><td colspan="${tete.length}">Aucune opération</td></tr>`}</table>`;
const valides=l=>l.filter(p=>!p.cancelled_at),annules=l=>l.filter(p=>p.cancelled_at);
const verses=l=>valides(l).filter(p=>p.method=='Espèces'&&p.remitted_at),reste=l=>valides(l).filter(p=>p.method=='Espèces'&&!p.remitted_at);
function collecteurs(l){
  const v=valides(l),ligne=(n,x)=>[n,x.length,FR(sum(x)),FR(sum(x.filter(p=>p.method!='Espèces'))),FR(sum(verses(x))),FR(sum(reste(x)))];
  return table(['Collecteur','Paiements','Encaissé','Dont hors espèces','Espèces reversées','Écart à reverser'],v.length?[...[...new Set(v.map(p=>p.agent_id))].map(i=>ligne(esc(who(i)),v.filter(p=>p.agent_id==i))),ligne('<b>TOTAL</b>',v)]:[]);
}
function detail(l){
  return table(['N° reçu','Date','Maison / Payeur','Collecteur','Mode','Référence','Montant'],[...l].reverse().map(p=>{const h=H.find(x=>x.id==p.house_id)||{};return [esc(p.receipt_no),new Date(p.paid_at).toLocaleDateString('fr-FR'),`${esc(h.name||'—')} / ${esc(h.payer||h.name||'—')}<br>${esc(ids(h))}`,esc(who(p.agent_id)),esc(p.method),esc(p.reference||'—'),FR(p.amount)]}));
}
function construire(type){
  const an=type=='an',per=an?$('ran').value:$('rmois').value;
  if(!per)return toast('Choisissez la période.');
  const l=P.filter(p=>p.paid_at.startsWith(per)),v=valides(l),x=annules(l),org=esc(S.org_name||'RESEAU CANAL DIAMNIADIO');
  const periode=an?per:MOIS[+per.slice(5)-1]+' '+per.slice(0,4),resp=esc($('rresp').value),obs=esc($('robs').value).replace(/\n/g,'<br>')||'______________________________________________';
  const maisons=new Set(v.map(p=>p.house_id)),payeurs=new Set(v.map(p=>H.find(h=>h.id==p.house_id)?.payer_code).filter(Boolean));
  let c=`<h1>${org}</h1><h2>RAPPORT FINANCIER ${an?'ANNUEL':'MENSUEL'}</h2><h3>1. Identification</h3>`+table(['Rubrique','Information'],[['Organisation',org],[an?'Exercice':'Période',periode],['Responsable',resp],['Date d’édition',new Date().toLocaleDateString('fr-FR')]]);
  const modes=['Espèces','Wave','Orange Money'];
  c+='<h3>2. Synthèse des encaissements</h3>'+table(['Indicateur','Montant / Nombre'],[['Nombre de paiements valides',v.length],['Montant total encaissé',FR(sum(v))],...modes.map(m=>['Encaissements : '+m,FR(sum(v.filter(p=>p.method==m)))]),['Autres moyens de paiement',FR(sum(v.filter(p=>!modes.includes(p.method))))],['Paiements annulés (exclus du total)',x.length+' / '+FR(sum(x))],['Espèces reversées',FR(sum(verses(l)))],['Espèces restant à reverser',FR(sum(reste(l)))],['Maisons / payeurs concernés',maisons.size+' / '+payeurs.size]]);
  if(an){
    const parMois=MOIS.map((n,i)=>l.filter(p=>+p.paid_at.slice(5,7)==i+1)),ligne=(n,m)=>[n,valides(m).length,FR(sum(valides(m))),FR(sum(annules(m))),FR(sum(verses(m)))];
    const fort=parMois.reduce((b,m,i)=>sum(valides(m))>sum(valides(parMois[b]))?i:b,0);
    c+='<h3>3. Récapitulatif des douze mois</h3>'+table(['Mois','Paiements valides','Encaissé','Annulé','Reversé'],[...parMois.map((m,i)=>ligne(MOIS[i],m)),ligne('<b>TOTAL ANNUEL</b>',l)])+'<h3>4. Situation annuelle par collecteur</h3>'+collecteurs(l)+`<h3>5. Analyse et observations</h3><p>Mois de plus forte activité : <b>${v.length?MOIS[fort]+' ('+FR(sum(valides(parMois[fort])))+')':'—'}</b></p><p>${obs}</p>`;
  }else{
    const semaines=[1,2,3,4,5].map(s=>{const w=v.filter(p=>Math.ceil(+p.paid_at.slice(8,10)/7)==s);return ['Semaine '+s,w.length,FR(sum(w))]});
    c+='<h3>3. Évolution hebdomadaire</h3>'+table(['Période','Opérations','Montant encaissé'],semaines)+'<h3>4. Détail des transactions valides</h3>'+detail(v)+'<h3>Paiements annulés</h3>'+detail(x)+'<h3>5. Situation par collecteur</h3>'+collecteurs(l)+`<h3>6. Observations et justificatifs</h3><p>${obs}</p><p>Justificatifs disponibles : relevés bancaires, relevés Wave / Orange Money, bordereaux de versement, reçus et pièces complémentaires.</p>`;
  }
  c+=`<h3>Attestation</h3><p>Je soussigné(e), ${resp||'____________________'}, agissant en qualité de ____________________, atteste que ce rapport correspond aux opérations enregistrées dans l’application CITÉ PORT pour la période indiquée, sous réserve des pièces justificatives.</p>`+table(['Fait à','Le','Signature et cachet'],[[esc($('rlieu').value),new Date().toLocaleDateString('fr-FR'),'<br><br><br>']])+'<p><small>Document de suivi interne. Il ne remplace pas un relevé bancaire, un relevé d’opérateur de paiement ou un bordereau de dépôt.</small></p>';
  const nom=`Rapport-${an?'annuel':'mensuel'}-${per}`;
  return {nom,html:`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${nom}</title><style>@page{size:A4;margin:14mm}body{font:11pt Arial,sans-serif;color:#111;background:#fff}h1,h2{text-align:center;color:#073a80;margin:4px}h3{color:#073a80}table{width:100%;border-collapse:collapse;font-size:9pt}th,td{border:1px solid #99a;padding:4px;text-align:left}th{background:#dde7f5}tr{page-break-inside:avoid}</style></head><body>${c}</body></html>`};
}
let doc;
document.addEventListener('click',e=>{
  const d=e.target.closest('button')?.dataset;if(!d)return;
  if(d.rm){
    doc=construire(d.rm);if(!doc)return;
    $('dlg').innerHTML='<iframe id="rapv" title="Aperçu du rapport" style="width:100%;height:55vh;border:0;background:#fff"></iframe><button class="btn" data-rp="1">Imprimer / Enregistrer en PDF</button><button class="btn b" data-rw="1">Télécharger en Word</button><button class="btn b" data-close="1">Retour</button>';
    $('rapv').srcdoc=doc.html;$('dlg').showModal();
  }else if(d.rp)$('rapv').contentWindow.print();
  else if(d.rw)saveBlob(new Blob(['\ufeff'+doc.html],{type:'application/msword'}),doc.nom+'.doc');
});
if(me)render();
})();

