#!/usr/bin/env node
// Instala o actualiza el alta automática (alta-automatica.js) y el panel de funciones (funciones-panel.js) en la web "alitienda" (landing + suscripciones).
// También vuelve a sumar la promo de Navidad (promo-navidad.js) mientras esté vigente.
// Conserva el resto del código, los secretos y los archivos estáticos. Si ya estaba, reemplaza la versión anterior.
// Uso: CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node desplegar-web.mjs
import { readFileSync } from "node:fs";

const WEB = "alitienda", APP = "alitienda-app", D1 = "13b1000e-abcb-4729-9dc5-aa91d31f8979";
const MARCA = "\n// ===== Alta automática de comercios";

const token = process.env.CLOUDFLARE_API_TOKEN, accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !accountId) { console.error("Faltan CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID"); process.exit(1); }
const A = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${WEB}`;
const auth = { authorization: `Bearer ${token}` };
const json = async (method, url, body) => {
  const fd = body instanceof FormData;
  const r = await fetch(url, { method, headers: fd ? auth : { ...auth, "content-type": "application/json" }, body: fd ? body : JSON.stringify(body) });
  const j = await r.json(); if (!j.success) throw new Error(`${method} ${url}: ${JSON.stringify(j.errors)}`); return j;
};

const r = await fetch(`${A}/content/v2`, { headers: auth });
if (!r.ok) throw new Error("No pude bajar el código: " + r.status);
const partes = await new Response(await r.arrayBuffer(), { headers: { "content-type": r.headers.get("content-type") } }).formData();
let w = await partes.get("worker.js").text();
const i = w.indexOf(MARCA); if (i >= 0) w = w.slice(0, i);
w = w.replace('back_url: new URL("/?suscripcion=ok", url).toString(),', 'back_url: new URL("/api/gracias?s=" + id, url).toString(),');
if (!w.includes('"/api/gracias?s=" + id')) throw new Error("No encontré back_url en la web: revisar el parche.");
w += "\n" + readFileSync(new URL("./alta-automatica.js", import.meta.url), "utf8").replace(/^\n/, "");
w += "\n" + readFileSync(new URL("./funciones-panel.js", import.meta.url), "utf8").replace(/^\n/, "");
// Promo Navidad (hasta el 31/12/2026): va al final porque envuelve fetch y scheduled. Sacarla de acá cuando termine.
if (Date.now() < Date.parse("2027-01-01T03:00:00Z")) w += "\n" + readFileSync(new URL("./promo-navidad.js", import.meta.url), "utf8");

const metadata = {
  main_module: "worker.js", compatibility_date: "2026-11-01",
  bindings: [
    { type: "d1", name: "DB", id: D1 },
    { type: "assets", name: "ASSETS" },
    { type: "service", name: "APP", service: APP, entrypoint: "Admin" },
  ],
  keep_bindings: ["secret_text"], keep_assets: true,
  assets: { config: { html_handling: "auto-trailing-slash", run_worker_first: ["/api/*", "/r/*"] } },
};
const fd = new FormData();
fd.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
fd.append("worker.js", new Blob([w], { type: "application/javascript+module" }), "worker.js");
for (const [n, v] of partes.entries()) if (n !== "worker.js") fd.append(n, v, n);
await json("PUT", A, fd);
await json("PUT", `${A}/schedules`, [{ cron: "0 * * * *" }]);
console.log({ ok: true, web: WEB, cron: "cada hora" });
