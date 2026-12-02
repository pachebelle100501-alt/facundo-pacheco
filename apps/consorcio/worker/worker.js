// Worker de Cloudflare: sirve la app guardada en Supabase Storage (bucket "sitio")
// con el tipo de contenido correcto y caché corta. Para actualizar la app: ./publicar.sh
const ORIGEN = "https://lcjefdfbawwtxvareisf.supabase.co/storage/v1/object/public/sitio/";
const TIPOS = { "index.html": "text/html; charset=utf-8", "manifest.webmanifest": "application/manifest+json", "icon.svg": "image/svg+xml" };
const SEG = { "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "x-frame-options": "DENY", "permissions-policy": "camera=(), microphone=(), geolocation=()" };
export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    let f = u.pathname.slice(1);
    if (!TIPOS[f]) f = "index.html";
    const cache = caches.default, clave = new Request(ORIGEN + f);
    let r = await cache.match(clave);
    if (!r) {
      const o = await fetch(ORIGEN + f + "?v=" + Math.floor(Date.now() / 60000));
      if (!o.ok) return new Response("La app no está disponible en este momento. Probá de nuevo en un minuto.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
      r = new Response(o.body, { headers: { "content-type": TIPOS[f], "cache-control": f === "index.html" ? "no-cache" : "public, max-age=86400", ...SEG } });
      ctx.waitUntil(cache.put(clave, new Response(r.clone().body, { headers: { ...Object.fromEntries(r.headers), "cache-control": "public, max-age=60" } })));
    }
    return r;
  }
};
