var pshTe = new TextEncoder();
var pshB64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var pshUn = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
var pshCat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
var pshReady = false;
async function pshDb(D) {
  if (pshReady) return;
  await D.prepare("CREATE TABLE IF NOT EXISTS push_subs(endpoint TEXT PRIMARY KEY,vendedor TEXT,keys TEXT,fecha TEXT)").run();
  pshReady = true;
}
async function pshCfg(D) {
  const r = await D.prepare("SELECT v FROM ajustes WHERE k='vapid'").first();
  if (r) { try { return JSON.parse(r.v); } catch (e) {} }
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const c = { pub: pshB64u(await crypto.subtle.exportKey("raw", kp.publicKey)), d: jwk.d };
  await D.prepare("INSERT OR IGNORE INTO ajustes(k,v) VALUES('vapid',?)").bind(JSON.stringify(c)).run();
  const r2 = await D.prepare("SELECT v FROM ajustes WHERE k='vapid'").first();
  return JSON.parse(r2.v);
}
function pshWa(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (d.startsWith("54")) d = d.slice(2);
  d = d.replace(/^0+/, "").replace(/^9/, "");
  return "549" + d;
}
function pshAviso(l, vendedor) {
  const q = l.cuota || (/cuota/i.test(l.plan || "") ? l.plan : "");
  const cuota = q ? " para retirar en " + (/cuota/i.test(q) ? String(q).toLowerCase() : "cuota " + q) : "";
  const modelo = l.modelo && !/^todav/i.test(l.modelo) ? " " + l.modelo : "";
  const nombre = clip(l.nombre, 60) || "cliente";
  const msg = "Hola " + nombre + "! Soy " + vendedor + " de Chevromax Rosario. Vi que te interes\xF3 el plan Chevrolet" + modelo + cuota + ". \xBFTe cuento c\xF3mo funciona y qu\xE9 opciones ten\xE9s?";
  return {
    title: "Nuevo contacto para vos",
    body: [nombre, l.modelo && !/^todav/i.test(l.modelo) ? l.modelo : "", q ? (/cuota/i.test(q) ? q : "cuota " + q) : ""].filter(Boolean).join(" \xB7 "),
    url: "https://wa.me/" + pshWa(l.telefono) + "?text=" + encodeURIComponent(msg),
    tag: "lead-" + Date.now()
  };
}
async function pshVapid(c, endpoint) {
  const pub = pshUn(c.pub);
  const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: c.d, x: pshB64u(pub.slice(1, 33)), y: pshB64u(pub.slice(33, 65)), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const h = pshB64u(pshTe.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = pshB64u(pshTe.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: "mailto:avisos@chevromax-rosario.netlify.app" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, pshTe.encode(h + "." + p));
  return "vapid t=" + h + "." + p + "." + pshB64u(sig) + ", k=" + c.pub;
}
async function pshHkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
async function pshEnc(payload, p256dh, auth) {
  const ua = pshUn(p256dh), secret = pshUn(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const ikm = await pshHkdf(secret, shared, pshCat(pshTe.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await pshHkdf(salt, ikm, pshTe.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await pshHkdf(salt, ikm, pshTe.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, pshCat(pshTe.encode(payload), new Uint8Array([2]))));
  return pshCat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, ct);
}
async function pshAvisar(D, vendedor, msg) {
  await pshDb(D);
  const c = await pshCfg(D);
  const { results } = await D.prepare("SELECT endpoint, keys FROM push_subs WHERE vendedor = ?1").bind(vendedor).all();
  let ok = 0;
  for (const r of results) {
    try {
      const k = JSON.parse(r.keys);
      const res = await fetch(r.endpoint, { method: "POST", headers: { Authorization: await pshVapid(c, r.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" }, body: await pshEnc(JSON.stringify(msg), k.p256dh, k.auth) });
      if (res.status === 404 || res.status === 410) await D.prepare("DELETE FROM push_subs WHERE endpoint = ?1").bind(r.endpoint).run();
      else if (res.ok) ok++;
    } catch (e) { console.error("push", e); }
  }
  return ok;
}
var PSH_SW = 'self.addEventListener("push",function(e){var d={};try{d=e.data.json()}catch(x){}e.waitUntil(self.registration.showNotification(d.title||"Nuevo contacto",{body:d.body||"",tag:d.tag,data:{url:d.url},requireInteraction:true}))});self.addEventListener("notificationclick",function(e){e.notification.close();e.waitUntil(clients.openWindow(e.notification.data&&e.notification.data.url||"/crm"))});';
var PSH_UI = '<script>(function(){var box=document.createElement("div");box.style.cssText="position:fixed;right:10px;bottom:10px;z-index:99;background:#0a1f4d;color:#fff;padding:10px 12px;border-radius:14px;font:600 13px sans-serif;display:none;max-width:260px";document.body.appendChild(box);function u8(s){s=s.replace(/-/g,"+").replace(/_/g,"/");var r=atob(s),o=new Uint8Array(r.length);for(var i=0;i<r.length;i++)o[i]=r.charCodeAt(i);return o}function api(p,b){return fetch(p,b?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)}:{}).then(function(r){return r.json()})}async function act(n){try{if(!("serviceWorker" in navigator)||!("PushManager" in window)){box.textContent="Este navegador no permite avisos";return}var perm=await Notification.requestPermission();if(perm!=="granted"){box.textContent="Permiso de avisos rechazado";return}var reg=await navigator.serviceWorker.register("/crm/sw.js");await navigator.serviceWorker.ready;var k=await api("/crm/api/vapid");var s=await reg.pushManager.getSubscription();if(!s)s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(k.pub)});var j=await api("/crm/api/push",{sub:s.toJSON(),vendedor:n});box.textContent=j.ok?"Avisos activados para "+n:(j.error||"Error")}catch(e){box.textContent="Error: "+e.message}}function pinta(vs){box.style.display="block";box.innerHTML="Activar avisos de contactos nuevos:<br>";vs.forEach(function(n){var b=document.createElement("button");b.textContent=n;b.style.cssText="margin:6px 6px 0 0;padding:7px 12px;border:0;border-radius:10px;background:#f5c542;color:#0a1f4d;font-weight:700";b.onclick=function(){act(n)};box.appendChild(b)})}var t=setInterval(function(){api("/crm/api/datos").then(function(j){if(j&&j.vendedores){clearInterval(t);pinta(j.vendedores.filter(function(v){return v.activo!==false}).map(function(v){return v.nombre}))}}).catch(function(){})},2500)})();<\/script>';
