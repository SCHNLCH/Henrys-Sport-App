const V='henry-v12',FILES=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./logo-rund.svg','./logo-hell.svg','./fonts/saira-condensed-latin-600-normal.woff2','./fonts/saira-condensed-latin-800-normal.woff2','./fonts/saira-latin-wght-normal.woff2','./fonts/hml-ziffern-600.woff2','./fonts/hml-ziffern-800.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('_capacitor_'))return; // Daten-Abfragen gehen direkt ins Netz
  e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>{
    if(r)return r;
    if(!u.pathname.includes('/spiel/'))return caches.match('./index.html');
    if(e.request.mode!=='navigate')return Response.error();
    return new Response('<!doctype html><meta charset="utf-8"><body style="background:#121211;color:#fff;font:18px system-ui;padding:24px">Das Spiel braucht beim ersten Mal Internet. Danach geht es auch ohne.',{headers:{'Content-Type':'text/html; charset=utf-8'}});
  })));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>l.length?l[0].focus():clients.openWindow('./')))});
