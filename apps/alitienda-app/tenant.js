// Alitienda multi-comercio: una sola app, una base SQLite (Durable Object) por comercio.
// El código de la app es el de "gestion-demo" (versión maestra); desplegar.mjs lo envuelve con este archivo.
import base, { app, DemoDB, ensureSchema, setSetting, hashPass, randToken } from "./worker.js";
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const RESERVADOS = new Set(["www", "demo", "app", "admin", "api", "mail", "panel", "soporte", "ayuda", "blog", "tienda", "status", "docs"]);
const HORA_RESUMEN_UTC = 1; // 22:00 Argentina
const WA = "5493417076730";

// ---------- Un comercio = un Durable Object con su propia base ----------
export class Comercio extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.e = { ...env, DB: new DemoDB(ctx.storage), DEMO: "0" };
  }
  async fetch(req) {
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(proximoResumen());
    const m = await this.marca();
    const path = new URL(req.url).pathname;
    if (m.logo && ICONOS.has(path)) {
      const [, tipo, b64] = /^data:([^;]+);base64,(.+)$/.exec(m.logo);
      return new Response(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { headers: { "content-type": tipo, "cache-control": "public, max-age=3600" } });
    }
    const res = await app.fetch(req, this.e);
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
  async alarm() {
    try { await app.scheduled({}, this.e, { waitUntil: (p) => this.ctx.waitUntil(p) }); }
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
  async borrarTodo() {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    return true;
  }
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
  if (!esquemaOk) { await env.REG.prepare(ESQUEMA).run(); esquemaOk = true; }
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
    return { ok: true, slug, direccion: dirDe(env, slug), clave, estado: dias ? "prueba" : "activo", prueba_hasta: fin };
  } catch (e) {
    await db.prepare("DELETE FROM comercios WHERE slug=?").bind(slug).run();
    return { error: "No se pudo crear: " + e.message, status: 500 };
  }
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
  // Color y logo de un comercio (para el panel). color "" o logo "" vuelven al de Alitienda.
  async marca(slug, cambios) {
    const st = stub(this.env, String(slug || "").toLowerCase());
    if (cambios) return st.setMarca(cambios);
    const m = await st.marca();
    return { color: m.color, logo: m.logo };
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
    const res = await stub(env, s.slug).fetch(req);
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
  if (p === "marca") {
    if (req.method !== "POST") { const m = await stub(env, slug).marca(); return j({ slug, color: m.color, tiene_logo: !!m.logo }); }
    try { return j({ ok: true, slug, ...(await stub(env, slug).setMarca({ color: b.color, logo: b.logo })) }); }
    catch (e) { return j({ error: e.message }, 400); }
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
