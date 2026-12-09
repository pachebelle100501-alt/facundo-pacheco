#!/usr/bin/env node
// Despliega (o actualiza para TODOS los comercios) la app multi-comercio "alitienda-app".
// Toma el código actual de "gestion-demo" (versión maestra), lo envuelve con tenant.js y lo sube.
// Uso: CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node desplegar.mjs [--dominio]
//   --dominio: (una sola vez) crea el DNS comodín *.alitienda.com.ar y la ruta hacia la app.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CFG = {
  maestra: "gestion-demo",
  app: "alitienda-app",
  registroD1: "13b1000e-abcb-4729-9dc5-aa91d31f8979", // D1 "alitienda" (la misma de la web)
  dominio: "alitienda.com.ar",
  compat: "2026-11-01",
  vars: { APP_NAME: "Alitienda", ACCENT: "#0B7A52", RUBRO: "negocio", BASE_DOMAIN: "alitienda.com.ar" },
  cron: "0 9 * * *",
};

export async function desplegar(cf, tenantJs, { dominio = false } = {}) {
  const A = `/accounts/${cf.accountId}/workers/scripts`;
  // 1) Código maestro
  const bytes = await cf.raw(`${A}/${CFG.maestra}/content/v2`);
  const boundary = new TextDecoder().decode(bytes.slice(0, 120)).split(/\r?\n/)[0].slice(2);
  const partes = await new Response(bytes, { headers: { "content-type": `multipart/form-data; boundary=${boundary}` } }).formData();
  // 2) Exponer lo que usa tenant.js
  let w = await partes.get("worker.js").text();
  const viejo = /export \{\s*DemoSession,\s*worker_default as default\s*\};/;
  if (!viejo.test(w)) throw new Error("Cambió el final de worker.js en la maestra: revisar el parche de exportaciones.");
  w = w.replace(viejo, "export {\n  DemoSession, DemoDB, app, ensureSchema, setSetting, hashPass, randToken, DEMO_RUBROS,\n  worker_default as default\n};");
  // 3) ¿Primera vez? (migración del Durable Object)
  let existe = true;
  try { await cf.json("GET", `${A}/${CFG.app}/settings`); } catch { existe = false; }
  const metadata = {
    main_module: "tenant.js",
    compatibility_date: CFG.compat,
    bindings: [
      { type: "ai", name: "AI" },
      { type: "d1", name: "REG", id: CFG.registroD1 },
      { type: "durable_object_namespace", name: "COMERCIO", class_name: "Comercio" },
      ...Object.entries(CFG.vars).map(([name, text]) => ({ type: "plain_text", name, text })),
    ],
    keep_bindings: ["secret_text"],
    ...(existe ? {} : { migrations: { new_tag: "v1", new_sqlite_classes: ["Comercio"] } }),
  };
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  fd.append("tenant.js", new Blob([tenantJs], { type: "application/javascript+module" }), "tenant.js");
  for (const [nombre, v] of partes.entries()) {
    if (nombre === "worker.js") fd.append("worker.js", new Blob([w], { type: "application/javascript+module" }), "worker.js");
    else fd.append(nombre, v, nombre);
  }
  await cf.json("PUT", `${A}/${CFG.app}`, fd);
  await cf.json("PUT", `${A}/${CFG.app}/schedules`, [{ cron: CFG.cron }]);
  await cf.json("POST", `${A}/${CFG.app}/subdomain`, { enabled: true, previews_enabled: false });
  const out = { ok: true, app: CFG.app, primera_vez: !existe };
  if (dominio) {
    const zona = (await cf.json("GET", `/zones?name=${CFG.dominio}`)).result[0];
    const dns = (await cf.json("GET", `/zones/${zona.id}/dns_records?name=*.${CFG.dominio}`)).result;
    if (!dns.length) await cf.json("POST", `/zones/${zona.id}/dns_records`, { type: "AAAA", name: "*", content: "100::", proxied: true, comment: "Comercios Alitienda" });
    const rutas = (await cf.json("GET", `/zones/${zona.id}/workers/routes`)).result;
    if (!rutas.some((r) => r.pattern === `*.${CFG.dominio}/*`)) await cf.json("POST", `/zones/${zona.id}/workers/routes`, { pattern: `*.${CFG.dominio}/*`, script: CFG.app });
    out.dominio = `*.${CFG.dominio}`;
  }
  return out;
}

// ---- Ejecución desde la terminal ----
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const token = process.env.CLOUDFLARE_API_TOKEN, accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !accountId) { console.error("Faltan CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID"); process.exit(1); }
  const api = (p, init = {}) => fetch("https://api.cloudflare.com/client/v4" + p, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  const cf = {
    accountId,
    raw: async (p) => { const r = await api(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return new Uint8Array(await r.arrayBuffer()); },
    json: async (method, p, body) => {
      const isFD = body instanceof FormData;
      const r = await api(p, { method, body: body === undefined ? undefined : isFD ? body : JSON.stringify(body), headers: isFD || body === undefined ? {} : { "content-type": "application/json" } });
      const j = await r.json(); if (!j.success) throw new Error(`${method} ${p}: ${JSON.stringify(j.errors)}`); return j;
    },
  };
  const tenant = readFileSync(new URL("./tenant.js", import.meta.url), "utf8");
  desplegar(cf, tenant, { dominio: process.argv.includes("--dominio") }).then((r) => console.log(r)).catch((e) => { console.error(e.message); process.exit(1); });
}
