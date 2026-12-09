// Alitienda multi-comercio: una sola app, una base SQLite (Durable Object) por comercio.
// El código de la app es el de "gestion-demo" (versión maestra); desplegar.mjs lo envuelve con este archivo.
import base, { app, DemoDB, ensureSchema, setSetting, hashPass, randToken } from "./worker.js";
import { DurableObject } from "cloudflare:workers";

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
    return app.fetch(req, this.e);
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
  const dir = (sl) => `https://${sl}.${env.BASE_DOMAIN || "alitienda.com.ar"}`;
  cache.delete(slug);

  if (p === "comercios") return j((await db.prepare("SELECT * FROM comercios ORDER BY creado DESC").all()).results);

  if (p === "alta" && req.method === "POST") {
    if (!SLUG.test(slug) || RESERVADOS.has(slug)) return j({ error: "Dirección inválida: 3 a 30 letras minúsculas, números o guiones." }, 400);
    if (!b.nombre) return j({ error: "Falta el nombre del comercio." }, 400);
    if (await db.prepare("SELECT 1 FROM comercios WHERE slug=?").bind(slug).first()) return j({ error: "Esa dirección ya existe." }, 409);
    const dias = Math.max(0, Math.min(90, parseInt(b.dias_prueba ?? 14)));
    const hasta = dias ? new Date(Date.now() - 3 * 36e5 + dias * 864e5).toISOString().slice(0, 10) : null;
    await db.prepare("INSERT INTO comercios(slug,nombre,rubro,whatsapp,email,plan,estado,prueba_hasta) VALUES(?,?,?,?,?,?,?,?)")
      .bind(slug, String(b.nombre).slice(0, 60), b.rubro || null, b.whatsapp || null, b.email || null, b.plan || "pro", dias ? "prueba" : "activo", hasta).run();
    try {
      const clave = await stub(env, slug).iniciar(b.nombre);
      return j({ ok: true, slug, direccion: dir(slug), clave, estado: dias ? "prueba" : "activo", prueba_hasta: hasta });
    } catch (e) {
      await db.prepare("DELETE FROM comercios WHERE slug=?").bind(slug).run();
      return j({ error: "No se pudo crear: " + e.message }, 500);
    }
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
