importScripts('./guardian-share-sw.js');
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
self.addEventListener('push',e=>{
 let d={};try{d=e.data.json()}catch(x){d={title:'Alerta cripto',body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(d.title||'Alerta cripto',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',
  vibrate:d.priority?[900,200,900,200,900,200,900]:[400,150,400,150,400],tag:(d.title||'')+(d.body||''),renotify:!!d.priority,requireInteraction:true,data:d}));
});
// Si el aviso trae una página de la app (por ejemplo Trading Latino con un par), se abre ahí.
self.addEventListener('notificationclick',e=>{
 e.notification.close();
 let target=null;
 try{const u=new URL(e.notification.data&&e.notification.data.url||'',self.location);if(e.notification.data&&e.notification.data.url&&u.origin===self.location.origin)target=u.href}catch(x){}
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async l=>{
  const w=l.find(c=>new URL(c.url).origin===self.location.origin);
  if(!target)return w?w.focus():clients.openWindow('./');
  if(w){try{const n=await w.navigate(target);if(n)return n.focus()}catch(x){}}
  return clients.openWindow(target);
 }));
});
