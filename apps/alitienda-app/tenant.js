// Alitienda multi-comercio: una sola app, una base SQLite (Durable Object) por comercio.
// El código de la app es el de "gestion-demo" (versión maestra); desplegar.mjs lo envuelve con este archivo.
import base, { app, DemoDB, ensureSchema, setSetting, hashPass, randToken, DEMO_RUBROS } from "./worker.js";
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const RESERVADOS = new Set(["www", "demo", "app", "admin", "api", "mail", "panel", "soporte", "ayuda", "blog", "tienda", "status", "docs"]);
const HORA_RESUMEN_UTC = 1; // 22:00 Argentina
const WA = "5493417076730";

// ---------- Funciones activables por comercio ----------
// Núcleo siempre prendido: Vender, Caja, Productos/stock, Resumen, Ajustes.
export const FUNCIONES = [
  { k: "clientes", n: "Clientes y fiado" },
  { k: "puntos", n: "Puntos y cupones" },
  { k: "compras", n: "Proveedores y compras" },
  { k: "precios", n: "Precios (aumentos masivos)" },
  { k: "presupuestos", n: "Presupuestos" },
  { k: "equipo", n: "Equipo (empleados con PIN)" },
  { k: "impresora", n: "Impresora de tickets" },
  { k: "reportes", n: "Reportes y exportar ventas" },
  { k: "tienda", n: "Tienda online y mayoristas" },
  { k: "ia", n: "Inteligencia artificial (leer facturas, ideas)" },
  { k: "arca", n: "Factura electrónica ARCA" },
  { k: "telegram", n: "Resumen diario por Telegram" },
];
const TODAS = FUNCIONES.map((f) => f.k);
export const PLANES = {
  basico: { n: "Básico", f: TODAS.filter((k) => !["tienda", "puntos", "ia"].includes(k)) },
  negocio: { n: "Negocio", f: TODAS.filter((k) => k !== "ia") },
  pro: { n: "Pro", f: TODAS },
};
const ORDEN_PLANES = ["basico", "negocio", "pro"];
const planMinimo = (k) => ORDEN_PLANES.find((p) => PLANES[p].f.includes(k)) || "pro";
// Plan que rige: la prueba gratis tiene todo (Pro).
const planEfectivo = (c) => (c.estado === "prueba" ? "pro" : PLANES[c.plan] ? c.plan : "negocio");
const leerApagadas = (x) => { try { const a = JSON.parse(x || "[]"); return Array.isArray(a) ? a.filter((k) => TODAS.includes(k)) : []; } catch { return []; } };
function estadoFunciones(c) {
  const plan = planEfectivo(c), permitidas = PLANES[plan].f, apagadas = leerApagadas(c.funciones);
  return {
    plan, plan_nombre: PLANES[plan].n, apagadas,
    activas: permitidas.filter((k) => !apagadas.includes(k)),
    lista: FUNCIONES.map((f) => ({ ...f, en_plan: permitidas.includes(f.k), activa: permitidas.includes(f.k) && !apagadas.includes(f.k), requiere: PLANES[planMinimo(f.k)].n })),
  };
}
// Qué función usa cada ruta /api/<ruta>
const API_FUNCION = [
  [/^customers(\/|$)/, "clientes"], [/^(loyalty|coupons)(\/|$)/, "puntos"],
  [/^invoice\/scan$/, "ia"], [/^ideas\/ai$/, "ia"],
  [/^(suppliers|purchases|invoice)(\/|$)/, "compras"], [/^prices(\/|$)/, "precios"],
  [/^docs(\/|$)/, "presupuestos"], [/^(equipo$|equipo\/(guardar|borrar)$|login\/pin$)/, "equipo"],
  [/^(report|export\/sales)(\/|$)/, "reportes"], [/^tienda(\/|$)/, "tienda"],
  [/^arca(\/|$)/, "arca"], [/^telegram(\/|$)/, "telegram"],
];
const funcionDeApi = (ruta) => (API_FUNCION.find(([re]) => re.test(ruta)) || [])[1];
// Pantallas del menú (VIEWS de la app) que dependen de cada función
const VISTAS = { clientes: ["clientes", "fiado"], compras: ["compras"], precios: ["precios"], presupuestos: ["docs"], equipo: ["equipo"], impresora: ["impresora"] };
// Partes de pantalla que se esconden (CSS / elementos)
const CSS = {
  clientes: '[data-pay="fiado"],#fiadoSel',
  puntos: '[data-ct="puntos"],[data-ct="cupones"]',
  ia: "#iai",
  reportes: "#bks",
};
// [elemento, contenedor a esconder]
const OCULTAR_CAJA = { telegram: [["#tgk", ".card"], ["#tgt", ".card"]], ia: [["#ph", "label"]] };
// Scripts de paneles que agrega la app maestra
const SCRIPTS = { tienda: ["/tp.js", "/mp.js"], impresora: ["/imp.js"], equipo: ["/eq.js"] };

function filtrarHtml(html, apagadas) {
  const off = new Set(apagadas);
  for (const [k, srcs] of Object.entries(SCRIPTS)) if (off.has(k)) for (const s of srcs) html = html.split(`<script src="${s}"></script>`).join("");
  if (off.has("arca")) { // el panel ARCA va entre xp.js y </body>
    const m = '<script src="/xp.js"></script>', i = html.lastIndexOf(m), j = html.lastIndexOf("</body>");
    if (i >= 0 && j > i) html = html.slice(0, i + m.length) + html.slice(j);
  }
  const vistas = [].concat(...apagadas.map((k) => VISTAS[k] || []));
  const css = apagadas.map((k) => CSS[k]).filter(Boolean).join(",");
  const cajas = [].concat(...apagadas.map((k) => OCULTAR_CAJA[k] || []));
  // Las pantallas apagadas no se pueden ver: puedeVer() de la app (adentro de su IIFE) consulta ALI_OFF_V
  const PV = "function puedeVer(v){";
  if (html.includes(PV)) html = html.replace(PV, PV + " if ((window.ALI_OFF_V||[]).indexOf(v) >= 0) return false;");
  const pre = `<script>window.ALI_OFF_V=${JSON.stringify(vistas)};window.ALI_APAGADAS=${JSON.stringify(apagadas)};</script>`;
  const k = html.indexOf("<script");
  html = k >= 0 ? html.slice(0, k) + pre + html.slice(k) : pre + html;
  const js = (cajas.length ? `<script>(function(){var C=${JSON.stringify(cajas)};
function ocultar(){C.forEach(function(s){document.querySelectorAll(s[0]).forEach(function(el){var c=el.closest(s[1])||el;if(c.style.display!=="none")c.style.display="none";});});}
new MutationObserver(ocultar).observe(document.documentElement,{childList:true,subtree:true});ocultar();})();</script>` : "")
    + (css ? `<style>${css}{display:none!important}</style>` : "");
  const j = html.lastIndexOf("</body>");
  return j >= 0 ? html.slice(0, j) + js + html.slice(j) : html + js;
}

// ---------- Un comercio = un Durable Object con su propia base ----------
export class Comercio extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.e = { ...env, DB: new DemoDB(ctx.storage), DEMO: "0" };
    this.apagadas = null; // funciones apagadas por el dueño (en memoria + storage)
  }
  async misApagadas() {
    if (!this.apagadas) this.apagadas = (await this.ctx.storage.get("ali_apagadas")) || [];
    return this.apagadas;
  }
  async guardarFunciones(apagadas) {
    this.apagadas = leerApagadas(JSON.stringify(apagadas));
    await this.ctx.storage.put("ali_apagadas", this.apagadas);
    return this.apagadas;
  }
  // tenant.js manda el plan que rige en "x-ali-plan" (pisando cualquier valor del cliente)
  async fetch(req) {
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(proximoResumen());
    const m = await this.marca();
    const path = new URL(req.url).pathname;
    if (m.logo && ICONOS.has(path)) {
      const [, tipo, b64] = /^data:([^;]+);base64,(.+)$/.exec(m.logo);
      return new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { headers: { "content-type": tipo, "cache-control": "public, max-age=3600" } });
    }
    await this.cargarArca();
    const res = await this.servir(req);
    return m.color ? recolorear(res, this.e.ACCENT, m.color) : res;
  }
  // ---- Marca del comercio: color principal y logo (se guardan en su propia base) ----
  async marca() {
    if (this._marca) return this._marca;
    const db = this.e.DB;
    await ensureSchema(db);
    const g = async (k) => (await db.prepare("SELECT v FROM settings WHERE k=?").bind(k).first())?.v || null;
    return (this._marca = { color: await g("marca_color"), logo: await g("marca_logo") });
  }
  async setMarca({ color, logo } = {}) {
    const db = this.e.DB;
    await ensureSchema(db);
    if (color !== undefined) {
      if (color && !HEX.test(color)) throw new Error("El color tiene que ser tipo #0B7A52.");
      await setSetting(db, "marca_color", color ? color.toUpperCase() : "");
    }
    if (logo !== undefined) {
      if (logo && !LOGO.test(logo)) throw new Error("El logo tiene que ser una imagen PNG, JPG o WEBP.");
      if (logo && logo.length > LOGO_MAX) throw new Error("El logo pesa demasiado (máximo ~200 KB).");
      await setSetting(db, "marca_logo", logo || "");
    }
    this._marca = null;
    const m = await this.marca();
    return { color: m.color, logo: !!m.logo };
  }
  // Plan y funciones apagadas del comercio
  async servir(req) {
    const plan = PLANES[req.headers.get("x-ali-plan")] ? req.headers.get("x-ali-plan") : "pro";
    if ((await this.ctx.storage.get("ali_plan")) !== plan) await this.ctx.storage.put("ali_plan", plan);
    const h = new Headers(req.headers); h.delete("x-ali-plan");
    req = new Request(req, { headers: h });
    const apagadas = await this.misApagadas();
    const off = TODAS.filter((k) => !PLANES[plan].f.includes(k) || apagadas.includes(k));
    if (!off.length) return app.fetch(req, this.e);
    const p = new URL(req.url).pathname;
    // Rutas API de funciones apagadas: bloqueadas (las listas que carga la app al abrir vuelven vacías)
    if (p.startsWith("/api/")) {
      const ruta = p.slice(5), f = funcionDeApi(ruta);
      if (f && off.includes(f)) {
        if (req.method === "GET" && (ruta === "customers" || ruta === "suppliers")) return Response.json([]);
        return Response.json({ error: "Esta función no está activada en tu cuenta. Escribinos para sumarla." }, { status: 403 });
      }
    }
    if (off.includes("tienda") && (p === "/tienda" || p.startsWith("/tienda/") || p === "/tienda.webmanifest"))
      return pagina(404, "Tienda no disponible", "Este comercio no tiene la tienda online activada.");
    const scriptOff = Object.entries(SCRIPTS).find(([k, srcs]) => off.includes(k) && srcs.includes(p));
    if (scriptOff) return new Response("", { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" } });
    const res = await app.fetch(req, this.e);
    if (req.method !== "GET" || !(res.headers.get("content-type") || "").includes("text/html") || p.startsWith("/api/") || p.startsWith("/tienda")) return res;
    const out = new Response(filtrarHtml(await res.text(), off), res);
    out.headers.set("cache-control", "no-store");
    out.headers.delete("content-length"); out.headers.delete("etag");
    return out;
  }
  async alarm() {
    await this.cargarArca();
    try {
      const plan = (await this.ctx.storage.get("ali_plan")) || "pro";
      const tg = PLANES[plan].f.includes("telegram") && !(await this.misApagadas()).includes("telegram");
      if (tg) await app.scheduled({}, this.e, { waitUntil: (p) => this.ctx.waitUntil(p) });
    }
    finally { await this.ctx.storage.setAlarm(proximoResumen()); }
  }
  async iniciar(nombre) {
    const db = this.e.DB;
    await ensureSchema(db);
    const ya = (await db.prepare("SELECT v FROM settings WHERE k='pass_hash'").first());
    if (ya) throw new Error("El comercio ya estaba iniciado.");
    const clave = claveNueva();
    await this.claveNueva(clave);
    await setSetting(db, "shop_name", String(nombre).slice(0, 60));
    await this.ctx.storage.setAlarm(proximoResumen());
    return clave;
  }
  async claveNueva(clave) {
    const db = this.e.DB;
    await ensureSchema(db);
    const salt = randToken();
    await setSetting(db, "pass_salt", salt);
    await setSetting(db, "pass_hash", await hashPass(clave, salt));
    await db.prepare("DELETE FROM sessions").run();
    return clave;
  }
  async info() {
    const db = this.e.DB;
    await ensureSchema(db);
    const n = async (q) => (await db.prepare(q).first())?.n ?? 0;
    return {
      productos: await n("SELECT COUNT(*) n FROM products WHERE active=1"),
      clientes: await n("SELECT COUNT(*) n FROM customers"),
      ventas: await n("SELECT COUNT(*) n FROM sales"),
      ventas_7d: await n(`SELECT COUNT(*) n FROM sales WHERE ts > ${Date.now() - 7 * 864e5}`),
      ultima_venta: (await db.prepare("SELECT MAX(ts) n FROM sales").first())?.n || null,
      pedidos_tienda: await n("SELECT COUNT(*) n FROM tienda_pedidos"),
      bytes: this.ctx.storage.sql.databaseSize,
    };
  }
  // ---- Certificado ARCA propio (clave privada solo en este comercio; fuera de settings para que no salga en copias) ----
  async cargarArca() {
    if (!this._arca) this._arca = (await this.ctx.storage.get("ali_arca")) || {};
    const a = this._arca;
    this.e.ARCA_CERT = a.cert || undefined;
    this.e.ARCA_KEY = a.cert ? a.key : undefined;
    this.e.ARCA_ENV = a.ambiente || "homologacion";
  }
  async arcaEstado() {
    const a = (await this.ctx.storage.get("ali_arca")) || {};
    return { cuit: a.cuit || null, ambiente: a.ambiente || "homologacion", csr_generado: !!a.csr, certificado: !!a.cert, cert_vence: a.vence || null };
  }
  async arcaPedido({ cuit, razon, ambiente }) {
    cuit = String(cuit || "").replace(/\D/g, "");
    if (cuit.length !== 11) throw new Error("El CUIT tiene que tener 11 números.");
    const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const spki = new Uint8Array(await crypto.subtle.exportKey("spki", par.publicKey));
    const pk8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", par.privateKey));
    const alias = "alitienda" + cuit.slice(-4);
    const nombre = SEQd(SET1("2.5.4.6", PRINT("AR")), SET1("2.5.4.10", UTF8(String(razon || "Alitienda").slice(0, 60))), SET1("2.5.4.3", UTF8(alias)), SET1("2.5.4.5", PRINT("CUIT " + cuit)));
    const info = SEQd(INTd(0), nombre, spki, der(0xa0, new Uint8Array()));
    const firma = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, info));
    const csr = SEQd(info, SEQd(OIDd("1.2.840.113549.1.1.11"), new Uint8Array([5, 0])), der(3, cat(new Uint8Array([0]), firma)));
    const a = { cuit, razon, ambiente: ambiente === "produccion" ? "produccion" : "homologacion", key: pem(pk8, "PRIVATE KEY"), spki: b64(spki), csr: pem(csr, "CERTIFICATE REQUEST"), alias };
    await this.ctx.storage.put("ali_arca", a); this._arca = null;
    return { csr: a.csr, alias, ambiente: a.ambiente };
  }
  async arcaCertificado(certPem) {
    const a = (await this.ctx.storage.get("ali_arca")) || {};
    if (!a.key) throw new Error("Primero generá el pedido (CSR) para este comercio.");
    const m = /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(String(certPem || ""));
    if (!m) throw new Error("Eso no es un certificado .crt de ARCA.");
    const cert = Uint8Array.from(atob(m[1].replace(/\s+/g, "")), (c) => c.charCodeAt(0));
    const spki = Uint8Array.from(atob(a.spki), (c) => c.charCodeAt(0));
    if (indexOfBytes(cert, spki) < 0) throw new Error("Ese certificado no corresponde al pedido generado para este comercio.");
    a.cert = m[0]; a.vence = venceDe(cert);
    await this.ctx.storage.put("ali_arca", a); this._arca = null;
    return this.arcaEstado();
  }
  async arcaAmbiente(ambiente) {
    const a = (await this.ctx.storage.get("ali_arca")) || {};
    a.ambiente = ambiente === "produccion" ? "produccion" : "homologacion";
    await this.ctx.storage.put("ali_arca", a); this._arca = null;
    return this.arcaEstado();
  }
  // ---- Plantilla de productos por rubro (solo si todavía no cargó productos) ----
  async plantilla(rubro) {
    const r = DEMO_RUBROS[rubro];
    if (!r) throw new Error("Rubro desconocido. Opciones: " + Object.keys(DEMO_RUBROS).join(", "));
    const db = this.e.DB;
    await ensureSchema(db);
    if ((await db.prepare("SELECT COUNT(*) n FROM products").first()).n) throw new Error("Este comercio ya tiene productos cargados; la plantilla es solo para empezar.");
    const t = Date.now();
    await db.batch(r.p.map(([name, cat, price, unit, quick]) => db.prepare("INSERT INTO products(name,category,price,cost,stock,min_stock,unit,quick,active,updated_at) VALUES(?,?,?,0,0,0,?,?,1,?)").bind(name, cat, price, unit, quick, t)));
    const prods = (await db.prepare("SELECT id,name FROM products").all()).results;
    const foto = Object.fromEntries(r.p.map((x) => [x[0], x[5]])), img = {};
    for (const p of prods) if (foto[p.name]) img[p.id] = foto[p.name];
    const actual = JSON.parse((await db.prepare("SELECT v FROM settings WHERE k='tienda'").first())?.v || "{}");
    await setSetting(db, "tienda", JSON.stringify({ ...actual, cat_comidas: r.cat || "COMIDAS", tab1: r.cat ? "cat" : "top", tab1_emoji: r.tab[0], tab1_nombre: r.tab[1], img }));
    await setSetting(db, "rubro", rubro);
    return { rubro, productos: prods.length };
  }
  async borrarTodo() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    return true;
  }
}

// ---------- DER mínimo para el pedido de certificado (CSR) ----------
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const largo = (n) => n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
const der = (tag, v) => cat(new Uint8Array([tag, ...largo(v.length)]), v);
const SEQd = (...a) => der(0x30, cat(...a));
const INTd = (n) => der(2, new Uint8Array([n]));
const UTF8 = (s) => der(0x0c, new TextEncoder().encode(s));
const PRINT = (s) => der(0x13, new TextEncoder().encode(s.replace(/[^A-Za-z0-9 '()+,./:=?-]/g, "")));
function OIDd(s) {
  const p = s.split(".").map(Number), b = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) { const t = []; let x = n; do { t.unshift(x & 127); x >>= 7; } while (x); t.forEach((v, i) => b.push(i < t.length - 1 ? v | 128 : v)); }
  return der(6, new Uint8Array(b));
}
const SET1 = (oid, val) => der(0x31, SEQd(OIDd(oid), val));
const b64 = (u) => btoa(String.fromCharCode(...u));
const pem = (u, t) => `-----BEGIN ${t}-----\n${b64(u).match(/.{1,64}/g).join("\n")}\n-----END ${t}-----\n`;
function indexOfBytes(h, n) { outer: for (let i = 0; i <= h.length - n.length; i++) { for (let j = 0; j < n.length; j++) if (h[i + j] !== n[j]) continue outer; return i; } return -1; }
function venceDe(cert) { // segunda fecha UTCTime (tag 0x17) del certificado = notAfter
  const t = new TextDecoder("latin1").decode(cert), r = /\x17\x0d(\d{12})Z/g; r.exec(t); const m = r.exec(t);
  return m ? `20${m[1].slice(0, 2)}-${m[1].slice(2, 4)}-${m[1].slice(4, 6)}` : null;
}

// ---------- Marca por comercio ----------
const HEX = /^#[0-9a-fA-F]{6}$/;
const LOGO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const LOGO_MAX = 280000; // caracteres base64 (~200 KB de imagen)
const ICONOS = new Set(["/icon.svg", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png"]);
// Mismas variantes de color que arma la app maestra a partir de ACCENT.
function paleta(acc) {
  const rgb = [1, 3, 5].map((i) => parseInt(acc.slice(i, i + 2), 16));
  const mix = (to, k) => "#" + rgb.map((c, i) => Math.round(c + (to[i] - c) * k).toString(16).padStart(2, "0")).join("");
  return [acc, mix([0, 0, 0], 0.25), mix([255, 255, 255], 0.55), mix([18, 16, 22], 0.8), mix([0, 0, 0], 0.5),
    mix([18, 16, 22], 0.55), mix([18, 16, 22], 0.6), mix([18, 16, 22], 0.68), rgb.join(",")];
}
async function recolorear(res, base, nuevo) {
  const tipo = res.headers.get("content-type") || "";
  if (!/text\/html|javascript|manifest|text\/css/.test(tipo)) return res;
  const b = HEX.test(base || "") ? base : "#8B5CF6";
  if (b.toLowerCase() === nuevo.toLowerCase()) return res;
  const de = paleta(b), a = paleta(nuevo), mapa = new Map(de.map((x, i) => [x.toLowerCase(), a[i]]));
  const re = new RegExp(de.map((x) => x).join("|"), "gi");
  const txt = (await res.text()).replace(re, (x) => mapa.get(x.toLowerCase()) || x);
  const h = new Headers(res.headers); h.delete("content-length"); h.delete("etag");
  return new Response(txt, { status: res.status, statusText: res.statusText, headers: h });
}

function proximoResumen() {
  const d = new Date();
  d.setUTCHours(HORA_RESUMEN_UTC, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + 1);
  return d.getTime();
}
function claveNueva() {
  const A = "abcdefghjkmnpqrstuvwxyz23456789", a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return [...a].map((x) => A[x % A.length]).join("");
}
const hoy = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10); // fecha Argentina

// ---------- Registro de comercios (D1 compartida con la web) ----------
const ESQUEMA = `CREATE TABLE IF NOT EXISTS comercios(
  slug TEXT PRIMARY KEY, nombre TEXT NOT NULL, rubro TEXT, whatsapp TEXT, email TEXT,
  plan TEXT NOT NULL DEFAULT 'pro', estado TEXT NOT NULL DEFAULT 'prueba', prueba_hasta TEXT,
  suscripcion_id TEXT, notas TEXT, creado TEXT DEFAULT CURRENT_TIMESTAMP)`;
let esquemaOk = false;
async function reg(env) {
  if (!esquemaOk) {
    await env.REG.prepare(ESQUEMA).run();
    try { await env.REG.prepare("ALTER TABLE comercios ADD COLUMN funciones TEXT").run(); } catch {} // JSON: funciones apagadas por el dueño
    esquemaOk = true;
  }
  return env.REG;
}
const cache = new Map(); // slug -> {c, t}
async function comercio(env, slug) {
  const h = cache.get(slug);
  if (h && Date.now() - h.t < 30e3) return h.c;
  const c = await (await reg(env)).prepare("SELECT slug,nombre,estado,prueba_hasta,plan FROM comercios WHERE slug=?").bind(slug).first();
  cache.set(slug, { c, t: Date.now() });
  if (cache.size > 2000) cache.clear();
  return c;
}
const stub = (env, slug) => env.COMERCIO.get(env.COMERCIO.idFromName(slug));

// ---------- Alta (la usan la API admin y la web al cobrar) ----------
const dirDe = (env, sl) => `https://${sl}.${env.BASE_DOMAIN || "alitienda.com.ar"}`;
const hasta = (dias) => new Date(Date.now() - 3 * 36e5 + dias * 864e5).toISOString().slice(0, 10);
async function crearComercio(env, b) {
  const db = await reg(env), slug = String(b.slug || "").toLowerCase();
  if (!SLUG.test(slug) || RESERVADOS.has(slug)) return { error: "Dirección inválida: 3 a 30 letras minúsculas, números o guiones.", status: 400 };
  if (!b.nombre) return { error: "Falta el nombre del comercio.", status: 400 };
  if (await db.prepare("SELECT 1 FROM comercios WHERE slug=?").bind(slug).first()) return { error: "Esa dirección ya existe.", status: 409 };
  const dias = Math.max(0, Math.min(90, parseInt(b.dias_prueba ?? 14)));
  const fin = dias ? hasta(dias) : null;
  await db.prepare("INSERT INTO comercios(slug,nombre,rubro,whatsapp,email,plan,estado,prueba_hasta,suscripcion_id) VALUES(?,?,?,?,?,?,?,?,?)")
    .bind(slug, String(b.nombre).slice(0, 60), b.rubro || null, b.whatsapp || null, b.email || null, b.plan || "pro", dias ? "prueba" : "activo", fin, b.suscripcion_id || null).run();
  cache.delete(slug);
  try {
    const clave = await stub(env, slug).iniciar(b.nombre);
    const ru = rubroDe(b.rubro);
    if (ru && b.plantilla !== false) await stub(env, slug).plantilla(ru).catch((e) => console.log("plantilla", slug, e.message));
    return { ok: true, slug, direccion: dirDe(env, slug), clave, estado: dias ? "prueba" : "activo", prueba_hasta: fin };
  } catch (e) {
    await db.prepare("DELETE FROM comercios WHERE slug=?").bind(slug).run();
    return { error: "No se pudo crear: " + e.message, status: 500 };
  }
}
function rubroDe(txt) {
  const k = String(txt || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (DEMO_RUBROS[k]) return k;
  const alias = { forrajeria: "mascotas", petshop: "mascotas", "pet shop": "mascotas", maxikiosco: "kiosco", polleria: "carniceria", fiambreria: "almacen", despensa: "almacen" };
  return alias[k] || Object.keys(DEMO_RUBROS).find((r) => k.includes(r)) || null;
}
function slugDesde(nombre) {
  let s = String(nombre || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 26).replace(/-+$/, "");
  if (s.length < 3) s = "comercio" + (s ? "-" + s : "");
  return s;
}
async function slugLibre(env, nombre) {
  const db = await reg(env), base = slugDesde(nombre);
  for (let i = 1; i < 200; i++) {
    const s = i === 1 ? base : `${base}-${i}`;
    if (!RESERVADOS.has(s) && SLUG.test(s) && !(await db.prepare("SELECT 1 FROM comercios WHERE slug=?").bind(s).first())) return s;
  }
  throw new Error("No hay dirección libre para " + nombre);
}
async function guardarFunciones(env, slug, apagadas) {
  if (!Array.isArray(apagadas) || apagadas.some((k) => !TODAS.includes(k))) throw new Error("Funciones inválidas. Válidas: " + TODAS.join(", "));
  const db = await reg(env), lista = [...new Set(apagadas)];
  const r = await db.prepare("UPDATE comercios SET funciones=? WHERE slug=?").bind(JSON.stringify(lista), slug).run();
  if (!r.meta.changes) throw new Error("No existe ese comercio.");
  await stub(env, slug).guardarFunciones(lista);
  cache.delete(slug);
  const c = await db.prepare("SELECT * FROM comercios WHERE slug=?").bind(slug).first();
  return { slug, ...estadoFunciones(c) };
}
const digitos = (x) => String(x || "").replace(/\D/g, "").slice(-10);
const PLAN_DE = { basico: "basico", negocio: "negocio", fundador: "negocio", pro: "pro" };

// ---------- Entrada interna para la web (service binding, sin clave: no es accesible desde internet) ----------
export class Admin extends WorkerEntrypoint {
  // Suscripción autorizada en Mercado Pago → activa el comercio (o convierte su prueba, o lo crea).
  async activarSuscripcion({ suscripcion_id, negocio, email, whatsapp, plan }) {
    const env = this.env, db = await reg(env), pl = PLAN_DE[plan] || "negocio";
    if (!suscripcion_id) throw new Error("Falta suscripcion_id");
    let c = await db.prepare("SELECT * FROM comercios WHERE suscripcion_id=?").bind(suscripcion_id).first();
    if (!c) {
      const em = String(email || "").toLowerCase(), wa = digitos(whatsapp);
      const cands = (await db.prepare("SELECT * FROM comercios WHERE suscripcion_id IS NULL AND estado IN ('prueba','vencido','suspendido') ORDER BY creado DESC").all()).results;
      c = cands.find((x) => em && String(x.email || "").toLowerCase() === em) || cands.find((x) => wa.length >= 8 && digitos(x.whatsapp) === wa) || null;
    }
    if (c) {
      await db.prepare("UPDATE comercios SET estado='activo', plan=?, suscripcion_id=?, prueba_hasta=NULL WHERE slug=?").bind(pl, suscripcion_id, c.slug).run();
      cache.delete(c.slug);
      return { ok: true, nuevo: false, slug: c.slug, direccion: dirDe(env, c.slug), clave: null };
    }
    const r = await crearComercio(env, { slug: await slugLibre(env, negocio), nombre: negocio, email, whatsapp, plan: pl, dias_prueba: 0, suscripcion_id });
    if (r.error) throw new Error(r.error);
    return { ok: true, nuevo: true, slug: r.slug, direccion: r.direccion, clave: r.clave };
  }
  // Rubros con plantilla de productos
  rubros() { return Object.entries(DEMO_RUBROS).map(([k, r]) => ({ k, n: r.n, productos: r.p.length })); }
  // Certificado ARCA de un comercio (para el panel)
  async arca(slug, accion = {}) {
    const st = stub(this.env, String(slug || "").toLowerCase());
    if (accion.pedido) return st.arcaPedido(accion.pedido);
    if (accion.certificado) return st.arcaCertificado(accion.certificado);
    if (accion.ambiente) return st.arcaAmbiente(accion.ambiente);
    return st.arcaEstado();
  }
  // Color y logo de un comercio (para el panel). color "" o logo "" vuelven al de Alitienda.
  async marca(slug, cambios) {
    const st = stub(this.env, String(slug || "").toLowerCase());
    if (cambios) return st.setMarca(cambios);
    const m = await st.marca();
    return { color: m.color, logo: m.logo };
  }
  // Funciones por comercio (panel del dueño en alitienda.com.ar/panel-gestion/comercios)
  catalogo() { return { funciones: FUNCIONES, planes: PLANES }; }
  async listarComercios() {
    const db = await reg(this.env);
    return (await db.prepare("SELECT slug,nombre,plan,estado,prueba_hasta,suscripcion_id,funciones,creado FROM comercios WHERE estado!='baja' ORDER BY creado DESC").all())
      .results.map((c) => ({ ...c, direccion: dirDe(this.env, c.slug), funciones: estadoFunciones(c) }));
  }
  async funciones(slug) {
    const c = await (await reg(this.env)).prepare("SELECT * FROM comercios WHERE slug=?").bind(String(slug)).first();
    if (!c) throw new Error("No existe ese comercio.");
    return { slug: c.slug, nombre: c.nombre, estado: c.estado, ...estadoFunciones(c) };
  }
  async setFunciones(slug, apagadas) {
    return guardarFunciones(this.env, String(slug), apagadas);
  }
  // Cobro pausado o cancelado → se cierra el acceso (los datos quedan).
  async suspenderSuscripcion(suscripcion_id) {
    const db = await reg(this.env);
    const c = await db.prepare("SELECT slug FROM comercios WHERE suscripcion_id=? AND estado='activo'").bind(suscripcion_id).first();
    if (!c) return { ok: true, cambio: false };
    await db.prepare("UPDATE comercios SET estado='suspendido' WHERE slug=?").bind(c.slug).run();
    cache.delete(c.slug);
    return { ok: true, cambio: true, slug: c.slug };
  }
}

// ---------- Páginas simples ----------
function pagina(status, titulo, texto) {
  const wa = `https://wa.me/${WA}?text=${encodeURIComponent("Hola! " + titulo)}`;
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${titulo} · Alitienda</title>
<body style="font-family:system-ui;max-width:28rem;margin:15vh auto;padding:0 1rem;text-align:center;color:#1f2937">
<div style="width:56px;height:56px;border-radius:14px;background:#0B7A52;color:#fff;font:700 30px system-ui;line-height:56px;margin:auto">A</div>
<h1 style="font-size:1.4rem">${titulo}</h1><p>${texto}</p>
<p><a href="${wa}" style="display:inline-block;background:#0B7A52;color:#fff;padding:.7rem 1.2rem;border-radius:10px;text-decoration:none">Escribinos por WhatsApp</a></p></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

// ---------- Qué comercio pide cada request ----------
function slugDe(req, url, env) {
  const base = env.BASE_DOMAIN || "alitienda.com.ar";
  const host = url.hostname.toLowerCase();
  if (host.endsWith("." + base)) return { slug: host.slice(0, -(base.length + 1)) };
  // Modo prueba (workers.dev): ?comercio=slug queda guardado en una cookie
  const q = url.searchParams.get("comercio");
  if (q) return { slug: q.toLowerCase(), cookie: true };
  const m = /(?:^|;\s*)ali_c=([a-z0-9-]+)/.exec(req.headers.get("cookie") || "");
  return m ? { slug: m[1] } : null;
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/__admin/")) return admin(req, env, url);
    const s = slugDe(req, url, env);
    if (!s) return pagina(404, "Falta el comercio", "Entrá con la dirección de tu negocio, por ejemplo <b>tunegocio.alitienda.com.ar</b>.");
    if (s.slug === "www") return Response.redirect("https://" + (env.BASE_DOMAIN || "alitienda.com.ar") + url.pathname, 301);
    const c = SLUG.test(s.slug) ? await comercio(env, s.slug) : null;
    if (!c || c.estado === "baja") return pagina(404, "No encontramos este comercio", "Revisá la dirección o escribinos y te ayudamos.");
    if (c.estado === "suspendido") return pagina(402, "Cuenta pausada", "La cuenta de <b>" + esc(c.nombre) + "</b> está pausada. Tus datos están guardados: escribinos para reactivarla.");
    if (c.estado === "prueba" && c.prueba_hasta && c.prueba_hasta < hoy()) return pagina(402, "Terminó tu prueba gratis", "Tus datos de <b>" + esc(c.nombre) + "</b> están guardados 30 días. Elegí un plan y seguís desde donde quedaste.");
    const h = new Headers(req.headers); h.set("x-ali-plan", planEfectivo(c));
    const res = await stub(env, s.slug).fetch(new Request(req, { headers: h }));
    if (!s.cookie) return res;
    const out = new Response(res.body, res);
    out.headers.append("set-cookie", `ali_c=${s.slug}; Path=/; Max-Age=86400; HttpOnly; Secure; SameSite=Lax`);
    return out;
  },
  // Diario: pasa a "vencido" las pruebas terminadas hace más de 30 días (se borran a mano con /baja).
  async scheduled(ev, env) {
    await (await reg(env)).prepare("UPDATE comercios SET estado='vencido' WHERE estado='prueba' AND prueba_hasta < date('now','-30 day')").run();
  },
};
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- API de administración (la usa alta-comercio.mjs) ----------
async function admin(req, env, url) {
  const j = (o, st = 200) => new Response(JSON.stringify(o, null, 1), { status: st, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const key = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!env.ADMIN_KEY || !(await iguales(key, env.ADMIN_KEY))) return j({ error: "No autorizado" }, 401);
  const db = await reg(env);
  const b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const p = url.pathname.slice(9);
  const slug = String(b.slug || url.searchParams.get("slug") || "").toLowerCase();
  const dir = (sl) => dirDe(env, sl);
  cache.delete(slug);

  if (p === "comercios") return j((await db.prepare("SELECT * FROM comercios ORDER BY creado DESC").all()).results);

  if (p === "alta" && req.method === "POST") {
    const r = await crearComercio(env, { ...b, slug });
    return j(r, r.error ? r.status || 400 : 200);
  }
  const c = await db.prepare("SELECT * FROM comercios WHERE slug=?").bind(slug).first();
  if (!c) return j({ error: "No existe ese comercio." }, 404);
  if (p === "info") return j({ ...c, direccion: dir(slug), uso: await stub(env, slug).info() });
  if (p === "estado" && req.method === "POST") {
    const est = ["prueba", "activo", "suspendido", "vencido", "baja"];
    if (b.estado && !est.includes(b.estado)) return j({ error: "Estado inválido: " + est.join(", ") }, 400);
    await db.prepare("UPDATE comercios SET estado=COALESCE(?,estado), plan=COALESCE(?,plan), prueba_hasta=COALESCE(?,prueba_hasta), suscripcion_id=COALESCE(?,suscripcion_id), notas=COALESCE(?,notas) WHERE slug=?")
      .bind(b.estado || null, b.plan || null, b.prueba_hasta || null, b.suscripcion_id || null, b.notas || null, slug).run();
    return j(await db.prepare("SELECT * FROM comercios WHERE slug=?").bind(slug).first());
  }
  if (p === "arca") {
    if (req.method !== "POST") return j({ slug, ...(await stub(env, slug).arcaEstado()) });
    try {
      const st = stub(env, slug);
      if (b.cuit) return j({ ok: true, ...(await st.arcaPedido({ cuit: b.cuit, razon: b.razon || c.nombre, ambiente: b.ambiente })) });
      if (b.certificado) return j({ ok: true, ...(await st.arcaCertificado(b.certificado)) });
      if (b.ambiente) return j({ ok: true, ...(await st.arcaAmbiente(b.ambiente)) });
      return j({ error: "Mandá cuit (generar pedido), certificado o ambiente." }, 400);
    } catch (e) { return j({ error: e.message }, 400); }
  }
  if (p === "plantilla" && req.method === "POST") {
    try { return j({ ok: true, ...(await stub(env, slug).plantilla(rubroDe(b.rubro) || String(b.rubro || ""))) }); }
    catch (e) { return j({ error: e.message }, 400); }
  }
  if (p === "marca") {
    if (req.method !== "POST") { const m = await stub(env, slug).marca(); return j({ slug, color: m.color, tiene_logo: !!m.logo }); }
    try { return j({ ok: true, slug, ...(await stub(env, slug).setMarca({ color: b.color, logo: b.logo })) }); }
    catch (e) { return j({ error: e.message }, 400); }
  }
  if (p === "funciones") {
    if (req.method !== "POST") return j({ slug, ...estadoFunciones(c) });
    try { return j(await guardarFunciones(env, slug, b.apagadas)); } catch (e) { return j({ error: e.message }, 400); }
  }
  if (p === "clave" && req.method === "POST") return j({ ok: true, clave: await stub(env, slug).claveNueva(claveNueva()) });
  if (p === "borrar" && req.method === "POST") {
    if (b.confirmar !== slug) return j({ error: "Para borrar todos los datos mandá confirmar igual a la dirección." }, 400);
    await stub(env, slug).borrarTodo();
    await db.prepare("DELETE FROM comercios WHERE slug=?").bind(slug).run();
    return j({ ok: true, borrado: slug });
  }
  return j({ error: "No encontrado" }, 404);
}
async function iguales(a, b) {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
