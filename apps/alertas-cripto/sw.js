self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
self.addEventListener('push',e=>{
 let d={};try{d=e.data.json()}catch(x){d={title:'Alerta cripto',body:e.data?e.data.text():''}}
 e.waitUntil(self.registration.showNotification(d.title||'Alerta cripto',{body:d.body||'',icon:'icon-192.png',badge:'icon-192.png',
  vibrate:[400,150,400,150,400],tag:(d.title||'')+(d.body||''),requireInteraction:true,data:d}));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(l=>l.length?l[0].focus():clients.openWindow('./')))});
