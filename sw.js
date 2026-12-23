// Ouverture instantanée et hors connexion. Changez le numéro à chaque mise en ligne.
const CACHE='cp-canal-v24';
const SUPA='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
const PDF='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const BASE=['./','index.html','canal-hl.js','logo-org.js',SUPA];
const PLUS=['manifest.json','icon-192.png',PDF];
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await c.addAll(BASE.map(u=>new Request(u,{cache:'reload'})));
  await Promise.allSettled(PLUS.map(u=>c.add(u)));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('cp-')&&k!==CACHE)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);
  // Les données Supabase ne passent jamais par ce cache
  if(r.method!=='GET'||(u.origin!==location.origin&&![SUPA,PDF].includes(r.url)))return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE),vu=await c.match(r,{ignoreSearch:r.mode==='navigate'});
    const net=fetch(r).then(async res=>{if(res.ok)await c.put(r,res.clone());return res});
    if(vu){e.waitUntil(net.catch(()=>{}));return vu}
    try{return await net}catch(err){if(r.mode==='navigate')return await c.match('index.html');throw err}
  })());
});
