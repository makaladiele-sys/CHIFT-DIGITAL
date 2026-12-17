// Chaque organisation affiche son propre logo et son nom
(()=>{
if(typeof render!=='function'||!db)return;
const svg=t=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" rx="36" fill="#0a6be0"/><text x="100" y="128" font-family="sans-serif" font-size="80" font-weight="700" text-anchor="middle" fill="#fff">${esc(t)}</text></svg>`);
const initiales=n=>n.split(/\s+/).filter(m=>/^[\p{L}\d]/u.test(m)).slice(0,2).map(m=>m[0].toUpperCase()).join('')||'RC';
let qui=null,logo=null,nom='';
const cle=id=>'logo-org-'+id;

function afficher(){
  const n=(qui&&(S.org_name||nom))||'Réseau canal';
  const src=logo||svg(initiales(n));
  document.querySelectorAll('header img,.pad-banner img').forEach(i=>{if(i.getAttribute('src')!==src){i.src=src;i.alt='Logo '+n;rc={}}});
  const b=document.querySelector('header b');if(b)b.textContent=n;
  const s=document.querySelectorAll('.pad-banner .track span');
  if(s[0])s[0].textContent=n.toUpperCase();
  if(s[2])s[2].textContent='RÉSEAU CANAL';
}

async function charger(id){
  try{const c=JSON.parse(localStorage.getItem(cle(id))||'{}');logo=c.logo||null;nom=c.nom||''}catch(_){logo=null;nom=''}
  afficher();
  try{
    const [l,o]=await Promise.all([
      db.from('canal_org_logos').select('logo').eq('org_id',me.org_id).maybeSingle(),
      db.rpc('canal_my_org')]);
    if(qui!==id)return;
    if(!l.error)logo=l.data?.logo||null;
    if(!o.error)nom=o.data?.name||nom;
    try{localStorage.setItem(cle(id),JSON.stringify({logo,nom}))}catch(_){}
    afficher();
  }catch(_){}
}

function reglage(){
  if(tab!=4||!admin()||$('logofile'))return;
  $('main').insertAdjacentHTML('afterbegin',card('Logo de mon organisation',
    `<img src="${esc(logo||svg(initiales(S.org_name||nom||'')))}" alt="" style="display:block;max-height:90px;max-width:100%;background:#fff;border-radius:10px;padding:6px;margin-bottom:8px"><label for="logofile">Choisir une image (PNG ou JPG)</label><input id="logofile" type="file" accept="image/png,image/jpeg,image/webp">`));
}

// Réduit l'image avant l'envoi
const reduire=f=>new Promise((ok,ko)=>{
  const i=new Image(),u=URL.createObjectURL(f);
  i.onload=()=>{const k=Math.min(1,400/Math.max(i.width,i.height)),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(i.width*k));c.height=Math.max(1,Math.round(i.height*k));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);
    URL.revokeObjectURL(u);ok(c.toDataURL('image/jpeg',.9))};
  i.onerror=ko;i.src=u;
});

document.addEventListener('change',async e=>{
  if(e.target.id!=='logofile'||!e.target.files[0])return;
  let data;try{data=await reduire(e.target.files[0])}catch(_){return toast('Image illisible.')}
  const {error}=await db.from('canal_org_logos').upsert({org_id:me.org_id,logo:data},{onConflict:'org_id'});
  if(error)return toast('Logo non enregistré : '+error.message);
  logo=data;try{localStorage.setItem(cle(me.id),JSON.stringify({logo,nom}))}catch(_){}
  $('logofile').closest('section').remove();afficher();reglage();toast('Logo enregistré');
});

const r0=render,l0=login;
render=function(){r0();if(!me)return;if(qui!==me.id){qui=me.id;charger(me.id)}else afficher();reglage()};
login=function(){qui=null;logo=null;nom='';l0();afficher()};
if(typeof me!=='undefined'&&me)render();else afficher();
})();
