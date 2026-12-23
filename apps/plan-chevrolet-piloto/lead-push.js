// Avisos push de contactos nuevos para el Worker plan-chevrolet-piloto.
// Se integra al worker.js publicado (ver README.md). Necesita en D1 la tabla push_subs
// y los secretos VAPID_PUBLIC, VAPID_PRIVATE (clave privada "d" en base64url) y LEAD_TOKEN.
const te = new TextEncoder();
const b64u = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

export async function initPush(DB) {
  await DB.prepare("CREATE TABLE IF NOT EXISTS push_subs(endpoint TEXT PRIMARY KEY,vendedor TEXT,keys TEXT,fecha TEXT)").run();
}

// Teléfono argentino -> formato wa.me (549 + área + número)
export function waCliente(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (d.startsWith("54")) d = d.slice(2);
  d = d.replace(/^0+/, "").replace(/^9/, "");
  return "549" + d;
}

export function mensajeCliente(l, vendedor) {
  const cuota = l.cuota ? ` para retirar en ${/cuota/i.test(l.cuota) ? l.cuota.toLowerCase() : "cuota " + l.cuota}` : "";
  const modelo = l.modelo ? ` ${l.modelo}` : "";
  return `Hola ${l.nombre}! Soy ${vendedor} de Chevromax Rosario. Vi que te interesó el plan Chevrolet${modelo}${cuota}. ¿Te cuento cómo funciona y qué opciones tenés?`;
}

export function armarAviso(l, vendedor) {
  return {
    title: "Nuevo contacto para vos",
    body: [l.nombre, l.modelo, l.cuota && (/cuota/i.test(l.cuota) ? l.cuota : "cuota " + l.cuota)].filter(Boolean).join(" · "),
    url: `https://wa.me/${waCliente(l.telefono)}?text=${encodeURIComponent(mensajeCliente(l, vendedor))}`,
    tag: "lead-" + Date.now()
  };
}

async function vapidAuth(env, endpoint) {
  const pub = unb64u(env.VAPID_PUBLIC);
  const key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: env.VAPID_PRIVATE, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const h = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64u(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: "mailto:avisos@chevromax-rosario.netlify.app" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(h + "." + p));
  return `vapid t=${h}.${p}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
export async function encrypt(payload, p256dh, auth) {
  const ua = unb64u(p256dh), secret = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(te.encode("WebPush: info\0"), ua, as), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(te.encode(payload), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([as.length]), as, ct);
}

// Manda el aviso a todos los dispositivos de ese vendedor (por nombre).
export async function avisar(env, vendedor, msg) {
  const { results } = await env.DB.prepare("SELECT endpoint, keys FROM push_subs WHERE vendedor = ?1").bind(vendedor).all();
  let ok = 0;
  for (const r of results) {
    try {
      const k = JSON.parse(r.keys);
      const res = await fetch(r.endpoint, { method: "POST", headers: { Authorization: await vapidAuth(env, r.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" }, body: await encrypt(JSON.stringify(msg), k.p256dh, k.auth) });
      if (res.status === 404 || res.status === 410) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?1").bind(r.endpoint).run();
      else if (res.ok) ok++;
    } catch (e) { console.error("push", e); }
  }
  return ok;
}

// Service worker (se sirve en /crm/sw.js)
export const SW = `self.addEventListener("push",e=>{let d={};try{d=e.data.json()}catch(x){}e.waitUntil(self.registration.showNotification(d.title||"Nuevo contacto",{body:d.body||"",tag:d.tag,data:{url:d.url},requireInteraction:true,icon:"/favicon.ico"}))});
self.addEventListener("notificationclick",e=>{e.notification.close();e.waitUntil(clients.openWindow(e.notification.data&&e.notification.data.url||"/crm"))});`;
