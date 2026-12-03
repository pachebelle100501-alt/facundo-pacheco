// ===== Gestión de negocios — servidor (Cloudflare Worker + D1 + Workers AI) =====
// Plantilla basada en Mi Kiosco. La marca de cada cliente sale de las variables
// APP_NAME, RUBRO y ACCENT de su wrangler.toml (ver README.md).
import APP_HTML_RAW from "./public/app.html";
import TIENDA_HTML_RAW from "./public/tienda.html";
import TIENDA_JS_RAW from "./public/tienda-panel.js";
import MAY_JS_RAW from "./public/mayoristas-panel.js";
import ARCA_PANEL_RAW from "./public/arca-panel.html";
import { handleArca } from "./arca.js";
import TIENDA_MANIFEST_RAW from "./public/tienda.webmanifest";
import PNG180 from "./public/icon-180.png";
import PNG192 from "./public/icon-192.png";
import PNG512 from "./public/icon-512.png";

let RUBRO_TXT = "negocio", APP_NAME = "Mi Negocio", APP_HTML = "", TIENDA_HTML = "", TIENDA_JS = "", MAY_JS = "", ARCA_PANEL = "", TIENDA_MANIFEST = "", MANIFEST = "";
const cleanBrand = (s, d) => String(s || d).replace(/[\\"'<>`{}]/g, "").trim().slice(0, 40) || d;
function brand(env) {
  if (APP_HTML) return;
  APP_NAME = cleanBrand(env.APP_NAME, "Mi Negocio");
  const rubro = cleanBrand(env.RUBRO, "negocio").toLowerCase(); RUBRO_TXT = rubro;
  const acc = /^#[0-9a-fA-F]{6}$/.test(env.ACCENT || "") ? env.ACCENT : "#8B5CF6";
  // variantes del color: oscura (degradados), clara (textos) y suave (fondos sobre el tema oscuro #121016)
  const rgb = [1, 3, 5].map((i) => parseInt(acc.slice(i, i + 2), 16));
  const mix = (to, k) => "#" + rgb.map((c, i) => Math.round(c + (to[i] - c) * k).toString(16).padStart(2, "0")).join("");
  const vars = { "{{ACC}}": acc, "{{ACC_D}}": mix([0, 0, 0], 0.25), "{{ACC_L}}": mix([255, 255, 255], 0.55), "{{ACC2}}": mix([18, 16, 22], 0.8), "{{ACC_X}}": mix([0, 0, 0], 0.5), "{{ACC_M}}": mix([18, 16, 22], 0.55), "{{ACC_B}}": mix([18, 16, 22], 0.6), "{{ACC_S}}": mix([18, 16, 22], 0.68), "{{ACC_RGB}}": rgb.join(","), "{{APP}}": APP_NAME, "{{RUBRO}}": rubro };
  const f = (s) => Object.entries(vars).reduce((t, [k, v]) => t.split(k).join(v), s);
  APP_HTML = f(APP_HTML_RAW); TIENDA_HTML = f(TIENDA_HTML_RAW); TIENDA_JS = f(TIENDA_JS_RAW); MAY_JS = f(MAY_JS_RAW); ARCA_PANEL = f(ARCA_PANEL_RAW); TIENDA_MANIFEST = f(TIENDA_MANIFEST_RAW);
  MANIFEST = JSON.stringify({ name: APP_NAME, short_name: APP_NAME, start_url: "/", display: "standalone", background_color: "#121016", theme_color: "#121016", lang: "es",
    id: "/", scope: "/", orientation: "any",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }, { src: "/icon.svg", sizes: "any", type: "image/svg+xml" }] });
}
const SCHEMA = `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, created_at INTEGER);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, barcode TEXT, category TEXT DEFAULT '',
  price REAL DEFAULT 0, cost REAL DEFAULT 0,
  stock REAL DEFAULT 0, min_stock REAL DEFAULT 0,
  unit TEXT DEFAULT 'u', quick INTEGER DEFAULT 0, active INTEGER DEFAULT 1, pack_size REAL DEFAULT 1,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS ix_prod_barcode ON products(barcode);
CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, opened_at INTEGER, closed_at INTEGER,
  opening_cash REAL DEFAULT 0, closing_cash REAL, expected_cash REAL
);
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, total REAL, cost REAL,
  method TEXT, customer_id INTEGER, shift_id INTEGER, note TEXT
);
CREATE INDEX IF NOT EXISTS ix_sales_ts ON sales(ts);
CREATE TABLE IF NOT EXISTS sale_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER, product_id INTEGER,
  name TEXT, qty REAL, price REAL, cost REAL
);
CREATE INDEX IF NOT EXISTS ix_si_sale ON sale_items(sale_id);
CREATE TABLE IF NOT EXISTS cash_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, shift_id INTEGER, ts INTEGER,
  amount REAL, note TEXT
);
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, balance REAL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS customer_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, ts INTEGER,
  amount REAL, sale_id INTEGER, note TEXT
);
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, phone TEXT, notes TEXT
);
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT, supplier_id INTEGER, ts INTEGER,
  total REAL, paid INTEGER DEFAULT 1, note TEXT
);
CREATE TABLE IF NOT EXISTS purchase_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_id INTEGER, product_id INTEGER,
  supplier_id INTEGER, ts INTEGER, raw_name TEXT, qty REAL, unit_cost REAL
);
CREATE INDEX IF NOT EXISTS ix_pi_prod ON purchase_items(product_id, ts);
CREATE TABLE IF NOT EXISTS ref_prices (
  barcode TEXT PRIMARY KEY, data TEXT, fetched_at INTEGER
);
`;
const PAY_METHODS = ["efectivo", "transferencia", "tarjeta", "mercadopago", "fiado"];
const REF_API = "https://superprecios-claros.up.railway.app/v1";
let schemaReady = false;

const now = () => Date.now();
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const err = (m, s = 400) => json({ error: m }, s);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function ensureSchema(db) {
  if (schemaReady || db.demoReady) return;
  const stmts = SCHEMA.split(";").map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s));
  await db.batch(stmts);
  try { await db.prepare("ALTER TABLE products ADD COLUMN pack_size REAL DEFAULT 1").run(); } catch (e) {}
  try { await db.prepare("ALTER TABLE sales ADD COLUMN ext_id TEXT").run(); } catch (e) {}
  try { await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS ix_sales_ext ON sales(ext_id)").run(); } catch (e) {}
  try { await db.prepare("CREATE TABLE IF NOT EXISTS product_aliases (alias TEXT, supplier_id INTEGER, product_id INTEGER, pack REAL, ts INTEGER, PRIMARY KEY (alias, supplier_id))").run(); } catch (e) {}
  for (const q of [
    "ALTER TABLE products ADD COLUMN expires TEXT",
    "ALTER TABLE customers ADD COLUMN credit_limit REAL DEFAULT 0",
    "ALTER TABLE shifts ADD COLUMN count_json TEXT",
    "ALTER TABLE purchases ADD COLUMN paid_amount REAL",
    "CREATE TABLE IF NOT EXISTS voids (id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER, ts INTEGER, voided_at INTEGER, total REAL, method TEXT, customer TEXT, items TEXT, reason TEXT)",
    "CREATE TABLE IF NOT EXISTS promos (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, kind TEXT, products TEXT, qty REAL, price REAL, active INTEGER DEFAULT 1)",
    "CREATE TABLE IF NOT EXISTS fixed_costs (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, amount REAL)",
    "CREATE TABLE IF NOT EXISTS stock_adjust (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER, ts INTEGER, before REAL, after REAL, cost REAL, note TEXT)",
    // Tienda online (en Mi Kiosco se habían creado a mano)
    "CREATE TABLE IF NOT EXISTS tienda_pedidos (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, nombre TEXT, tel TEXT, total REAL, detalle TEXT, pago TEXT, modo TEXT)",
    "CREATE INDEX IF NOT EXISTS ix_tp_tel ON tienda_pedidos(tel)",
    "CREATE TABLE IF NOT EXISTS tienda_contactos (tel TEXT PRIMARY KEY, ts INTEGER)",
    "CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, sub TEXT, ts INTEGER)",
    // Fidelización
    "ALTER TABLE customers ADD COLUMN points REAL DEFAULT 0",
    "CREATE TABLE IF NOT EXISTS loyalty_moves (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, ts INTEGER, points REAL, sale_id INTEGER, note TEXT)",
    "CREATE INDEX IF NOT EXISTS ix_lm_cust ON loyalty_moves(customer_id)",
    "CREATE TABLE IF NOT EXISTS coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, kind TEXT, value REAL, min_total REAL DEFAULT 0, max_uses INTEGER DEFAULT 0, uses INTEGER DEFAULT 0, expires TEXT, active INTEGER DEFAULT 1)",
    "CREATE INDEX IF NOT EXISTS ix_sales_cust ON sales(customer_id)",
    // Mayoristas: listas de precios y acceso con código por cliente
    "CREATE TABLE IF NOT EXISTS price_lists (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, pct REAL DEFAULT 0, min_total REAL DEFAULT 0, active INTEGER DEFAULT 1)",
    "CREATE TABLE IF NOT EXISTS price_list_items (list_id INTEGER, product_id INTEGER, price REAL, PRIMARY KEY (list_id, product_id))",
    "ALTER TABLE customers ADD COLUMN cuit TEXT",
    "ALTER TABLE customers ADD COLUMN wh_code TEXT",
    "ALTER TABLE customers ADD COLUMN wh_list INTEGER",
    "ALTER TABLE customers ADD COLUMN wh_active INTEGER DEFAULT 0",
    "CREATE UNIQUE INDEX IF NOT EXISTS ix_cust_whcode ON customers(wh_code)",
    "CREATE TABLE IF NOT EXISTS wh_sessions (token TEXT PRIMARY KEY, customer_id INTEGER, ts INTEGER)",
    "CREATE TABLE IF NOT EXISTS wh_fails (ip TEXT, ts INTEGER)",
    "ALTER TABLE tienda_pedidos ADD COLUMN customer_id INTEGER",
    "ALTER TABLE tienda_pedidos ADD COLUMN lista TEXT",
  ]) { try { await db.prepare(q).run(); } catch (e) {} }
  if (db.isDemo) db.demoReady = true; else schemaReady = true;
}
async function getSetting(db, k) { const r = await db.prepare("SELECT v FROM settings WHERE k=?").bind(k).first(); return r ? r.v : null; }
async function setSetting(db, k, v) { await db.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, v).run(); }

function hex(buf) { return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function hashPass(pass, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256);
  return hex(bits);
}
function randToken() { const a = new Uint8Array(24); crypto.getRandomValues(a); return hex(a); }

async function authed(req, db) {
  const t = (req.headers.get("authorization") || "").replace("Bearer ", "");
  if (!t) return false;
  const r = await db.prepare("SELECT token FROM sessions WHERE token=?").bind(t).first();
  return !!r;
}

async function openShift(db) { return db.prepare("SELECT * FROM shifts WHERE closed_at IS NULL ORDER BY id DESC LIMIT 1").first(); }

function dayStart(offsetDays = 0) {
  // Argentina UTC-3
  const d = new Date(Date.now() - 3 * 3600e3);
  d.setUTCHours(0, 0, 0, 0);
  return d.getTime() + 3 * 3600e3 - offsetDays * 86400e3;
}

// ---------- precios de referencia (súper, datos SEPA) ----------
async function refPrice(db, barcode, region) {
  if (!barcode || !/^\d{8,14}$/.test(barcode)) return null;
  const c = await db.prepare("SELECT data, fetched_at FROM ref_prices WHERE barcode=?").bind(barcode).first();
  if (c && now() - c.fetched_at < 3 * 86400e3) return c.data ? JSON.parse(c.data) : null;
  let out = null;
  try {
    const r = await fetch(`${REF_API}/sku/${barcode}?region=${encodeURIComponent(region || "NACIONAL")}`, { cf: { cacheTtl: 3600 } });
    if (r.ok) {
      const d = await r.json();
      out = summarizeRef(d);
    }
  } catch (e) { out = null; }
  await db.prepare("INSERT INTO ref_prices(barcode,data,fetched_at) VALUES(?,?,?) ON CONFLICT(barcode) DO UPDATE SET data=excluded.data, fetched_at=excluded.fetched_at").bind(barcode, out ? JSON.stringify(out) : "", now()).run();
  return out;
}
// La API devuelve precios por cadena; extraemos el mínimo y el promedio sin depender de la forma exacta.
function summarizeRef(d) {
  const prices = [];
  const walk = (o, chain) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, chain)); return; }
    const ch = o.cadena || o.chain || o.comercio || o.banner || o.name || chain;
    for (const k of ["precio", "price", "precio_min", "min", "precio_lista", "last_price"]) {
      const v = Number(o[k]);
      if (v > 0 && typeof o[k] !== "object") { prices.push({ chain: typeof ch === "string" ? ch : "", price: v }); break; }
    }
    for (const k in o) if (o[k] && typeof o[k] === "object" && !/hist/i.test(k)) walk(o[k], typeof ch === "string" ? ch : chain);
  };
  walk(d, "");
  if (!prices.length) return null;
  prices.sort((a, b) => a.price - b.price);
  const avg = prices.reduce((s, p) => s + p.price, 0) / prices.length;
  return { name: d.nombre || d.name || d.descripcion || "", min: prices[0].price, minChain: prices[0].chain, avg: r2(avg), n: prices.length };
}

// ---------- comparador de compras ----------
async function compareItem(db, productId, supplierId, unitCost, excludePurchaseId) {
  const res = { alerts: [] };
  if (!productId) return res;
  const ex = excludePurchaseId || 0;
  const lastSame = await db.prepare("SELECT unit_cost, ts FROM purchase_items WHERE product_id=? AND supplier_id=? AND purchase_id<>? ORDER BY ts DESC LIMIT 1").bind(productId, supplierId || 0, ex).first();
  const since = now() - 120 * 86400e3;
  const best = await db.prepare(`SELECT pi.unit_cost, pi.ts, pi.supplier_id, s.name AS supplier FROM purchase_items pi LEFT JOIN suppliers s ON s.id=pi.supplier_id
     WHERE pi.product_id=? AND pi.supplier_id<>? AND pi.ts>? AND pi.purchase_id<>? ORDER BY pi.unit_cost ASC LIMIT 1`).bind(productId, supplierId || 0, since, ex).first();
  const p = await db.prepare("SELECT name, barcode, price FROM products WHERE id=?").bind(productId).first();
  if (lastSame && lastSame.unit_cost > 0) {
    const diff = (unitCost - lastSame.unit_cost) / lastSame.unit_cost;
    res.lastSame = lastSame;
    if (diff > 0.05) res.alerts.push({ level: diff > 0.2 ? "high" : "mid", text: `Subió ${Math.round(diff * 100)}% vs. la última compra a este proveedor ($${r2(lastSame.unit_cost)}).` });
  }
  if (best && best.unit_cost > 0 && best.unit_cost < unitCost * 0.97) {
    const save = Math.round((1 - best.unit_cost / unitCost) * 100);
    res.best = best;
    res.alerts.push({ level: save >= 10 ? "high" : "mid", text: `${best.supplier || "Otro proveedor"} te lo dejó a $${r2(best.unit_cost)} (${save}% menos) el ${new Date(best.ts - 3 * 3600e3).toISOString().slice(0, 10).split("-").reverse().join("/")}.` });
  }
  if (p && p.barcode) {
    const region = (await getSetting(db, "region")) || "NACIONAL";
    const ref = await refPrice(db, p.barcode, region);
    if (ref) {
      res.ref = ref;
      if (ref.min > 0 && unitCost > ref.min * 0.97) res.alerts.push({ level: "high", text: `Pagás $${r2(unitCost)} y en el súper ${ref.minChain ? "(" + ref.minChain + ") " : ""}está a $${r2(ref.min)} al público.` });
    }
  }
  if (p && p.price > 0) {
    const margin = (p.price - unitCost) / p.price;
    res.margin = r2(margin * 100);
    if (margin < 0.2) res.alerts.push({ level: "mid", text: `Con este costo tu margen queda en ${Math.round(margin * 100)}% (vendés a $${r2(p.price)}).` });
  }
  return res;
}

// ---------- lectura de factura con IA ----------
const INVOICE_PROMPT = `Leé esta factura, remito o presupuesto de un proveedor de un comercio argentino y transcribí cada renglón de artículos.
Devolvé SOLO un JSON válido, sin texto antes ni después, con esta forma:
{"proveedor":"","fecha":"DD/MM/AAAA","items":[{"codigo":"","cantidad":"","descripcion":"","bonificacion_pct":"","precio":"","subtotal":"","unidades_por_bulto":0}],"total":""}
Cómo leer las columnas:
- "cantidad": la columna CANTIDAD tal como está impresa (ej "1.000" o "2.000"). Son bultos/cajas/displays, NO unidades sueltas.
- "precio": la columna PRECIO del renglón (precio de UN bulto), tal como está impresa, ej "14400.00". Nunca pongas acá el porcentaje de bonificación.
- "bonificacion_pct": el porcentaje de la columna BONIFICACION/DESCUENTO si existe (ej "10.00"), si no "".
- "subtotal": la columna SUBTOTAL/IMPORTE tal como está impresa.
- "unidades_por_bulto": cuántas unidades trae cada bulto. Sale de la descripción cuando dice "X 24 U", "X 35 U", "x12un", "pack 6", o de una anotación escrita a mano con birome al lado del renglón como "24U", "35U" o "12U" (prestale atención a esas anotaciones). Las otras anotaciones a mano (precios de venta como "1100" o "800") ignoralas.
- Cada renglón tiene sus propios valores: no mezcles el precio de un renglón con el de otro. Verificá que cantidad × precio dé el subtotal del mismo renglón. Los gramos o mililitros ("X 60 G", "X 500 ML") NO son unidades por bulto. Si no se sabe, 0.
- Copiá la descripción completa del artículo.
- Incluí todos los renglones, también los de precio 0.
- "proveedor": el nombre de la distribuidora o empresa que emite el documento (no el cliente).
- "total": el total impreso del documento.`;

function extractJson(text) {
  if (!text) return null;
  if (typeof text === "object") return text;
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e < 0) return null;
  const raw = text.slice(s, e + 1);
  try { return JSON.parse(raw); } catch (x) {}
  try { return JSON.parse(raw.replace(/,\s*([}\]])/g, "$1")); } catch (x) { return null; }
}

const VISION_MODELS = {
  scout: (env, dataUrl, pr) => env.AI.run("@cf/meta/llama-4-scout-17b-16e-instruct", { messages: [{ role: "user", content: [{ type: "text", text: pr || INVOICE_PROMPT }, { type: "image_url", image_url: { url: dataUrl } }] }], max_tokens: 3000, temperature: 0 }),
  mistral: (env, dataUrl, pr) => env.AI.run("@cf/mistralai/mistral-small-3.1-24b-instruct", { messages: [{ role: "user", content: [{ type: "text", text: pr || INVOICE_PROMPT }, { type: "image_url", image_url: { url: dataUrl } }] }], max_tokens: 3000, temperature: 0 }),
  gemma: (env, dataUrl, pr) => env.AI.run("@cf/google/gemma-3-12b-it", { messages: [{ role: "user", content: [{ type: "text", text: pr || INVOICE_PROMPT }, { type: "image_url", image_url: { url: dataUrl } }] }], max_tokens: 3000, temperature: 0 }),
  llama32: async (env, dataUrl) => {
    const bytes = Uint8Array.from(atob(dataUrl.split(",")[1] || ""), (c) => c.charCodeAt(0));
    try { await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", { prompt: "agree" }); } catch (e) {}
    return env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", { messages: [{ role: "user", content: INVOICE_PROMPT }], image: [...bytes], max_tokens: 3000, temperature: 0 });
  },
};
const MODEL_ORDER = ["mistral", "scout"];
const OCR_PROMPT = 'Transcribí exactamente, renglón por renglón, la tabla de artículos de este documento (puede estar impreso o escrito a mano), separando las columnas con " | " en este orden: código (si hay) | cantidad | descripción | bonificación (si hay) | precio | subtotal o importe. Copiá las palabras letra por letra como están escritas y los números tal cual. Si al lado de un renglón hay una anotación escrita a mano, agregala al final del renglón entre corchetes, por ejemplo [24U]. No resumas ni corrijas. Al final escribí en una línea "TOTAL: " con el total del documento y en otra "PROVEEDOR: " con el nombre de la distribuidora o empresa que emite el documento (no el cliente; si no figura, dejalo vacío).';

const NOT_SUPPLIER = /gracias|presupuesto|documento|factura|remito|original|duplicado|cliente|valido|v[aá]lido|vac[ií]o|no figura|^\W*$/i;
function cleanSupplier(s) { const t = String(s || "").replace(/[*_`"]/g, "").trim(); return NOT_SUPPLIER.test(t) || t.replace(/[^a-zA-Zñáéíóú]/g, "").length < 4 ? "" : t.slice(0, 80); }

// Convierte la transcripción "código | cantidad | descripción | bonif% | precio | subtotal [nota]" en renglones.
// También sirve para presupuestos a mano: "cantidad | descripción | importe".
function parseTranscript(text) {
  const t = String(text || "");
  const items = [];
  for (const raw of t.split(/\r?\n/)) {
    if (raw.indexOf("|") < 0 || /^[\s|:-]+$/.test(raw)) continue;
    const notes = [...raw.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1]).join(" ");
    const cols = raw.replace(/\[[^\]]*\]/g, " ").split("|").map((c) => c.trim()).filter((c) => c !== "" && !/^-+$/.test(c));
    if (cols.length < 2) continue;
    if (/^total/i.test(cols[0]) || cols.some((c) => /^total\b/i.test(c))) continue;
    const di = cols.findIndex((c) => /[a-zñáéíóú]{3,}/i.test(c.replace(/\d+\s?u\b/i, "")) && !/%/.test(c));
    if (di < 0) continue;
    const desc = cols[di];
    if (/^(descripci[oó]n|art[ií]culo|detalle|producto)s?$/i.test(desc)) continue;
    const before = cols.slice(0, di).filter((c) => /\d/.test(c));
    let qty = "1", code = "";
    if (before.length >= 2) { code = before[0]; qty = before[before.length - 1]; }
    else if (before.length === 1) { if (/^\d{5,}$/.test(before[0].replace(/\s/g, ""))) code = before[0]; else qty = before[0]; }
    const after = cols.slice(di + 1);
    const nums = after.map((c) => c.replace(/\s?\b\d{1,3}\s?u\b/i, "").replace(/[$\s]/g, "").trim()).filter((c) => /^[\d.,]+$/.test(c) && /\d/.test(c));
    const bon = after.find((c) => /%/.test(c)) || "";
    const hint = [bon, notes, ...after].join(" ").match(/\b(\d{1,3})\s?u\b/i);
    if (!nums.length) continue;
    const precio = nums.length >= 2 ? nums[nums.length - 2] : "";
    const subtotal = nums[nums.length - 1];
    items.push({ codigo: code, cantidad: qty, descripcion: desc, bonificacion_pct: (bon.match(/[\d.,]+(?=\s*%)/) || [""])[0], precio, subtotal, unidades_por_bulto: hint && +hint[1] > 1 ? +hint[1] : 0 });
  }
  const tot = t.match(/TOTAL[^0-9\n]*\$?\s*([\d.,]+)/i);
  const prov = t.match(/PROVEEDOR\s*:?\s*\**\s*([^\n*]*)/i) || t.match(/Distribuidora\s*:\s*([^\n*]+)/i);
  return { proveedor: cleanSupplier(prov ? prov[1] : ""), items, total: tot ? tot[1] : "" };
}

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
function similar(a, b) { a = norm(a); b = norm(b); if (!a || !b) return 0; return 1 - lev(a, b) / Math.max(a.length, b.length); }

function lineAmount(it) {
  const q = parseNum(it.cantidad, true) || 1, pr = parseNum(it.precio), sub = parseNum(it.subtotal);
  return pr || (sub ? sub / q : 0);
}

async function ocrWith(env, k, dataUrl) {
  const out = await VISION_MODELS[k](env, dataUrl, OCR_PROMPT);
  const txt = out && (out.response ?? out.result?.response ?? out);
  return { k, text: String(txt), parsed: parseTranscript(txt) };
}

async function readInvoice(env, dataUrl, only, debug) {
  const order = only && VISION_MODELS[only] ? [only] : MODEL_ORDER;
  const errors = [], raws = [];
  // 1) dos lecturas en paralelo, renglón por renglón; donde no coinciden, se ofrecen las dos opciones
  const res = await Promise.allSettled(order.slice(0, 2).map((k) => ocrWith(env, k, dataUrl)));
  const reads = [];
  res.forEach((r, i) => {
    if (r.status === "fulfilled") { if (debug) raws.push({ model: r.value.k + "/ocr", text: r.value.text }); if (r.value.parsed.items.length) reads.push(r.value); else errors.push(r.value.k + "/ocr: sin renglones"); }
    else errors.push(order[i] + "/ocr: " + String(r.reason && r.reason.message || r.reason).slice(0, 120));
  });
  if (reads.length) {
    const totals = reads.map((r) => parseNum(r.parsed.total)).filter((x) => x > 0);
    const agreedTotal = totals.length === 2 && Math.abs(totals[0] - totals[1]) < 1 ? totals[0] : 0;
    const fit = (r) => { const T = agreedTotal || parseNum(r.parsed.total); const sum = r.parsed.items.reduce((a, it) => a + (parseNum(it.cantidad, true) || 1) * lineAmount(it), 0); return T ? Math.abs(sum - T) / T : 0.5; };
    reads.sort((x, y) => fit(x) - fit(y) || (order.indexOf(x.k) - order.indexOf(y.k)));
    const main = reads[0], other = reads[1];
    const j = main.parsed;
    if (!j.proveedor && other) j.proveedor = other.parsed.proveedor;
    if (agreedTotal) j.total = String(agreedTotal);
    else if (!parseNum(j.total) && other) j.total = other.parsed.total;
    if (other) {
      const used = new Set();
      j.items.forEach((it, idx) => {
        let o = other.parsed.items.length === j.items.length ? other.parsed.items[idx] : null;
        if (!o) { let best = -1, bs = 0.5; other.parsed.items.forEach((x, k) => { if (used.has(k)) return; const sc = similar(x.descripcion, it.descripcion); if (sc > bs) { bs = sc; best = k; } }); if (best >= 0) { o = other.parsed.items[best]; used.add(best); } }
        if (!o) return;
        if (norm(o.descripcion) !== norm(it.descripcion)) it.alt_desc = o.descripcion;
        const a1 = lineAmount(it), a2 = lineAmount(o);
        if (a2 > 0 && Math.abs(a1 - a2) > 0.5) it.alt_price = a2;
        if (!it.unidades_por_bulto && o.unidades_por_bulto) it.unidades_por_bulto = o.unidades_por_bulto;
      });
    }
    // si eligiendo entre las dos lecturas la suma da justo el total, se toma esa combinación
    const T = parseNum(j.total);
    const amb = j.items.map((it, i) => (it.alt_price ? i : -1)).filter((i) => i >= 0);
    if (T > 0 && amb.length && amb.length <= 6) {
      const q = j.items.map((it) => parseNum(it.cantidad, true) || 1);
      const base = j.items.map(lineAmount);
      let found = null;
      for (let mask = 1; mask < 1 << amb.length; mask++) {
        let sum = 0; base.forEach((v, i) => { const k = amb.indexOf(i); sum += q[i] * (k >= 0 && mask & (1 << k) ? j.items[i].alt_price : v); });
        if (Math.abs(sum - T) <= Math.max(1, T * 0.001)) { found = mask; break; }
      }
      if (found) amb.forEach((i, k) => { if (found & (1 << k)) { const it = j.items[i]; const old = lineAmount(it); it.precio = String(it.alt_price); it.subtotal = String(it.alt_price * q[i]); it.alt_price = old; it.total_fit = true; } else j.items[i].total_fit = true; });
    }
    j._model = main.k + "/ocr" + (other ? "+" + other.k : "");
    if (debug) j._raw = raws;
    return j;
  }
  // 2) respaldo: pedirle el JSON directo
  for (const k of order) {
    try {
      const out = await VISION_MODELS[k](env, dataUrl);
      const txt = out && (out.response ?? out.result?.response ?? out);
      if (debug) raws.push({ model: k, text: typeof txt === "string" ? txt : JSON.stringify(txt) });
      const j = extractJson(txt);
      if (j && Array.isArray(j.items) && j.items.length) { j._model = k; j.proveedor = cleanSupplier(j.proveedor); if (debug) j._raw = raws; return j; }
      errors.push(k + ": sin JSON");
    } catch (e) { errors.push(k + ": " + String(e.message || e).slice(0, 120)); }
  }
  const er = new Error("No se pudo leer la factura: " + errors.join(" | ")); er.raws = raws; throw er;
}

// Números como vienen impresos en facturas argentinas: "14400.00", "14.400,00", "1.000" (cantidad = 1)
function parseNum(v, isQty) {
  if (typeof v === "number") return isQty && v >= 1000 && v % 1000 === 0 ? v / 1000 : v;
  let t = String(v == null ? "" : v).replace(/[$\s%]/g, "");
  if (!t) return 0;
  if (isQty && /^\d{1,3}[.,]\d{3}$/.test(t) && /[.,]000$/.test(t)) return Number(t.slice(0, -4)) || 0;
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  else t = t.replace(/,/g, "");
  const n = Number(t) || 0;
  return isQty && n >= 1000 && n % 1000 === 0 ? n / 1000 : n;
}
function packFromText(s) {
  const t = String(s || "");
  const g = t.match(/\bx\s?(\d{1,3})\s?(u|un|unid|unidades|uds?)\b/i) || t.match(/\b(\d{1,3})\s?(u|un|unid|unidades)\b(?!\w)/i) || t.match(/\bpack\s?x?\s?(\d{1,3})\b/i) || t.match(/\bx\s?(\d{1,3})\b(?![.,]\d)(?!\s?(g|gr|grs|gramos|ml|cc|l|lt|lts|kg|cm|mm|mts?|m)\b)/i);
  return g && +g[1] > 1 && +g[1] <= 200 ? +g[1] : 0;
}

function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(); }
const STOP = new Set(["cc", "x", "u", "un", "unid", "unidad", "unidades", "g", "gr", "grs", "gramos", "ml", "l", "lt", "lts", "kg", "de", "del", "la", "el", "los", "las", "con", "sin", "y", "en", "por", "p", "pie", "ver",
  "cajon", "cajones", "caja", "cajas", "pack", "packs", "bulto", "bultos", "display", "fardo", "fardos", "botella", "botellas", "paquete", "paq", "pq", "uni", "und", "doc", "docena"]);
function toks(s) {
  return norm(String(s || "").replace(/^[A-Za-z]{2}-/, " ").replace(/-/g, " ")).split(" ")
    .map((w) => w.replace(/^(\d+)(g|gr|grs|ml|cc|u|un|kg|l|lts?)$/, "$1"))
    .filter((w) => w.length > 1 && !STOP.has(w) && !(w.length >= 4 && BULK_WORDS.some((b) => w[0] === b[0] && lev(w, b) <= 1)));
}
const BULK_WORDS = ["cajon", "caja", "pack", "bulto", "fardo", "display", "paquete"];
// Coincidencia de palabras tolerando errores de lectura (Balmo ~ Balbo, Camiller ~ Canciller)
function wordHit(w, x) {
  if (w === x) return 1;
  if (w.length >= 4 && x.length >= 4 && (w.startsWith(x) || x.startsWith(w))) return 1;
  if (w.length >= 5 && x.length >= 5 && w[0] === x[0]) { const d = lev(w, x); if (d <= (Math.max(w.length, x.length) >= 7 ? 3 : 2)) return 0.8; }
  if (w.length === 4 && x.length === 4 && w.slice(0, 2) === x.slice(0, 2) && lev(w, x) <= 1) return 0.8;
  return 0;
}
function scoreProduct(t, p) {
  const words = t.filter((w) => !/^\d+$/.test(w));
  const pt = toks(p.name);
  if (!pt.length || !words.length) return 0;
  let hitW = 0, hitN = 0; const missed = [];
  for (const w of t) {
    const h = Math.max(0, ...pt.map((x) => wordHit(w, x)));
    if (/^\d+$/.test(w)) { if (h === 1) hitN++; } else if (h) hitW += h; else missed.push(w);
  }
  if (!hitW) return 0;
  const pw = pt.filter((w) => !/^\d+$/.test(w)).length || 1;
  // las palabras que no coinciden tienen que ser cortas (ruido de lectura), no otra variedad del producto
  if (missed.some((w) => w.length > 5)) return 0;
  return 0.75 * (hitW / words.length) + 0.25 * Math.min(1, hitW / pw) + hitN * 0.03;
}
function matchProduct(products, desc, code, ctx) {
  if (code) { const p = products.find((x) => x.barcode && x.barcode === String(code).trim()); if (p) return { id: p.id, score: 1 }; }
  const t = toks(desc);
  if (!t.some((w) => !/^\d+$/.test(w))) return null;
  const scored = [];
  for (const p of products) { const sc = scoreProduct(t, p); if (sc >= 0.5) scored.push({ p, sc }); }
  if (!scored.length) return null;
  scored.sort((a, b) => b.sc - a.sc);
  // empate: preferí el que tiene un costo coherente con el precio del bulto y el que más se vende
  const top = scored.filter((x) => x.sc >= scored[0].sc - 0.06);
  if (top.length > 1 && ctx) {
    top.forEach((x) => { const c = x.p.cost, lp = ctx.linePrice; x.fit = c > 0 && lp > 0 && (ctx.pack > 1 ? Math.abs(lp / ctx.pack / c - 1) < 0.15 : (guessPack(lp, c) || Math.abs(lp / c - 1) < 0.15)) ? 1 : 0; x.sold = (ctx.sold && ctx.sold[x.p.id]) || 0; });
    top.sort((a, b) => b.fit - a.fit || b.sold - a.sold || b.sc - a.sc);
  }
  return { id: top[0].p.id, score: r2(Math.min(1, top[0].sc)), ambiguous: top.length > 1 };
}
// Si no se sabe cuántas unidades trae el bulto, lo estima con el costo que ya tenía el producto.
const COMMON_PACKS = [2, 3, 4, 5, 6, 8, 10, 12, 15, 16, 18, 20, 24, 25, 30, 32, 35, 36, 40, 48, 50, 60, 64, 72, 80, 96, 100];
function guessPack(linePrice, cost) {
  if (!(cost > 0) || !(linePrice > cost * 1.8)) return 0;
  const r = linePrice / cost;
  let best = 0, err = 1;
  for (const p of COMMON_PACKS) { const e = Math.abs(r / p - 1); if (e < err) { err = e; best = p; } }
  return err <= 0.06 ? best : 0;
}

// ---------- copia de seguridad ----------
const BACKUP_TABLES = ["settings", "products", "shifts", "sales", "sale_items", "cash_moves", "customers", "customer_moves", "suppliers", "purchases", "purchase_items", "product_aliases", "voids", "promos", "fixed_costs", "stock_adjust", "loyalty_moves", "coupons", "tienda_pedidos", "tienda_contactos"];
const SECRET_SETTINGS = ["pass_hash", "pass_salt", "tg_token", "mp_token"];

// ---------- resumen diario ----------
async function dailyText(db, offsetDays = 0) {
  const t0 = dayStart(offsetDays), t1 = t0 + 86400e3;
  const shop = (await getSetting(db, "shop_name")) || APP_NAME;
  const t = await db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) total, COALESCE(SUM(cost),0) cost FROM sales WHERE ts>=? AND ts<?").bind(t0, t1).first();
  const methods = (await db.prepare("SELECT method, SUM(total) t FROM sales WHERE ts>=? AND ts<? GROUP BY method ORDER BY t DESC").bind(t0, t1).all()).results;
  const top = (await db.prepare("SELECT si.name, SUM(si.qty) q FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>=? AND s.ts<? AND si.price>0 GROUP BY si.name ORDER BY SUM(si.qty*si.price) DESC LIMIT 3").bind(t0, t1).all()).results;
  const low = (await db.prepare("SELECT name, stock FROM products WHERE active=1 AND stock<=min_stock AND min_stock>0 ORDER BY stock ASC LIMIT 8").all()).results;
  const lowN = (await db.prepare("SELECT COUNT(*) n FROM products WHERE active=1 AND stock<=min_stock AND min_stock>0").first()).n;
  const debt = await db.prepare("SELECT COALESCE(SUM(balance),0) t, COUNT(*) n FROM customers WHERE balance>0.5").first();
  const today = new Date(t0 - 3 * 3600e3).toISOString().slice(0, 10), in7 = new Date(t0 - 3 * 3600e3 + 7 * 86400e3).toISOString().slice(0, 10);
  const exp = (await db.prepare("SELECT name, expires FROM products WHERE active=1 AND expires IS NOT NULL AND expires<>'' AND expires<=? AND stock>0 ORDER BY expires LIMIT 6").bind(in7).all()).results;
  const voids = await db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM voids WHERE voided_at>=? AND voided_at<?").bind(t0, t1).first();
  const money = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-AR");
  const L = [];
  L.push("🏪 " + shop + " — resumen del " + today.slice(8) + "/" + today.slice(5, 7));
  L.push("");
  L.push("💰 Vendiste " + money(t.total) + " en " + t.n + " ventas");
  if (t.total) L.push("📈 Ganancia estimada " + money(t.total - t.cost) + " (" + Math.round((t.total - t.cost) / t.total * 100) + "%)");
  if (methods.length) L.push(methods.map((m) => "   • " + m.method + ": " + money(m.t)).join("\n"));
  if (top.length) L.push("🔥 Lo más vendido: " + top.map((x) => x.name).join(", "));
  if (voids.n) L.push("❌ Anulaste " + voids.n + " venta(s) por " + money(voids.t));
  if (lowN) L.push("📦 Stock bajo (" + lowN + "): " + low.map((x) => x.name + " (" + (+x.stock) + ")").join(", ") + (lowN > low.length ? "…" : ""));
  if (exp.length) L.push("⏰ Por vencer: " + exp.map((x) => x.name + " (" + x.expires.slice(8) + "/" + x.expires.slice(5, 7) + ")").join(", "));
  if (debt.n) L.push("📒 Fiado pendiente: " + money(debt.t) + " (" + debt.n + " clientes)");
  return L.join("\n");
}
async function tgSend(token, chat, text) {
  const r = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text }) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || "Telegram no respondió");
  return j;
}

// ---------- rutas ----------
const PAID_SQL = "COALESCE(p.paid_amount, CASE WHEN p.paid=1 THEN p.total ELSE 0 END)";
function monthStart() { const d = new Date(Date.now() - 3 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + 3 * 3600e3; }
// arma los INSERT/UPDATE de los renglones de una compra (stock, costo, precio, alias)
async function purchaseItemStmts(db, pid, supplierId, ts, items) {
  const st = [];
  for (const i of items) {
    let prodId = i.product_id;
    if (!prodId && i.create) {
      const r = await db.prepare("INSERT INTO products(name,barcode,price,cost,stock,pack_size,updated_at) VALUES(?,?,?,?,0,?,?)").bind(i.raw_name, i.code || null, r2(i.new_price || 0), r2(i.unit_cost), Math.max(1, Number(i.pack) || 1), ts).run();
      prodId = r.meta.last_row_id;
    }
    st.push(db.prepare("INSERT INTO purchase_items(purchase_id,product_id,supplier_id,ts,raw_name,qty,unit_cost) VALUES(?,?,?,?,?,?,?)").bind(pid, prodId || null, supplierId || null, ts, i.raw_name || "", i.qty, r2(i.unit_cost)));
    if (prodId) for (const nm of [i.raw_name, i.alt_name]) { const al = norm(nm); if (al && al.length >= 3) st.push(db.prepare("INSERT INTO product_aliases(alias,supplier_id,product_id,pack,ts) VALUES(?,?,?,?,?) ON CONFLICT(alias,supplier_id) DO UPDATE SET product_id=excluded.product_id, pack=excluded.pack, ts=excluded.ts").bind(al, supplierId || 0, prodId, Math.max(1, Number(i.pack) || 1), ts)); }
    if (prodId) {
      st.push(db.prepare("UPDATE products SET stock=stock+?, cost=?, updated_at=? WHERE id=?").bind(i.qty, r2(i.unit_cost), now(), prodId));
      if (Number(i.pack) > 1) st.push(db.prepare("UPDATE products SET pack_size=? WHERE id=?").bind(Number(i.pack), prodId));
      if (i.new_price) st.push(db.prepare("UPDATE products SET price=? WHERE id=?").bind(r2(i.new_price), prodId));
    }
  }
  return st;
}
// deshace el stock que sumó una compra (para editarla o borrarla)
async function revertPurchaseStmts(db, pid) {
  const old = (await db.prepare("SELECT product_id, SUM(qty) q FROM purchase_items WHERE purchase_id=? AND product_id IS NOT NULL GROUP BY product_id").bind(pid).all()).results;
  const st = old.map((o) => db.prepare("UPDATE products SET stock=stock-?, updated_at=? WHERE id=?").bind(o.q, now(), o.product_id));
  st.push(db.prepare("DELETE FROM purchase_items WHERE purchase_id=?").bind(pid));
  return st;
}
async function supplierFor(db, body) {
  if (body.supplier_id) return Number(body.supplier_id);
  if (body.supplier_name) { const r = await db.prepare("INSERT INTO suppliers(name) VALUES(?)").bind(String(body.supplier_name).slice(0, 80)).run(); return r.meta.last_row_id; }
  return null;
}
// ===== Fidelización (puntos, cupones, volver a traer clientes) e Ideas para mejorar =====
async function loyCfg(db) {
  const g = async (k, d) => { const v = await getSetting(db, k); return v == null || v === "" ? d : v; };
  return {
    loy_rate: Number(await g("loy_rate", "0")) || 0,      // $ de compra por cada punto (0 = apagado)
    loy_value: Number(await g("loy_value", "0")) || 0,    // $ de descuento por punto al canjear
    loy_days: Number(await g("loy_days", "30")) || 30,    // días sin comprar para "volver a traer"
    loy_msg: await g("loy_msg", "¡Hola {nombre}! Hace un tiempo no te vemos por {negocio} 😊 Te esperamos esta semana{cupon}."),
  };
}
const tel10 = (t) => String(t || "").replace(/\D/g, "").slice(-10);
const AR = 10800; // UTC-3 en segundos

async function couponFor(db, code, total) {
  const c = await db.prepare("SELECT * FROM coupons WHERE code=? AND active=1").bind(String(code || "").toUpperCase().trim()).first();
  if (!c) return { error: "Ese cupón no existe o está pausado." };
  if (c.expires && c.expires < new Date(now() - AR * 1000).toISOString().slice(0, 10)) return { error: "Ese cupón ya venció." };
  if (c.max_uses > 0 && c.uses >= c.max_uses) return { error: "Ese cupón ya se usó todas las veces permitidas." };
  if (c.min_total > 0 && total < c.min_total) return { error: "El cupón es para compras desde $" + c.min_total + "." };
  const amount = r2(c.kind === "%" ? (total * Math.min(100, c.value)) / 100 : Math.min(total, c.value));
  return { code: c.code, kind: c.kind, value: c.value, amount };
}

async function inactiveCustomers(db, days) {
  const lim = now() - days * 86400e3;
  const map = new Map();
  const add = (key, o) => { const e = map.get(key); if (!e) map.set(key, o); else { e.last = Math.max(e.last, o.last); e.n += o.n; e.spent += o.spent; e.id = e.id || o.id; e.name = e.id ? e.name : o.name || e.name; e.src = e.src === o.src ? e.src : "ambos"; } };
  const cs = (await db.prepare(`SELECT c.id, c.name, c.phone, c.points,
      (SELECT MAX(ts) FROM sales s WHERE s.customer_id=c.id) ls, (SELECT COUNT(*) FROM sales s WHERE s.customer_id=c.id) n, (SELECT COALESCE(SUM(total),0) FROM sales s WHERE s.customer_id=c.id) spent,
      (SELECT MAX(ts) FROM customer_moves m WHERE m.customer_id=c.id AND m.amount>0) lm
    FROM customers c WHERE c.phone IS NOT NULL AND c.phone<>''`).all()).results;
  for (const c of cs) { const last = Math.max(c.ls || 0, c.lm || 0); if (!last) continue; add(tel10(c.phone) || "c" + c.id, { id: c.id, name: c.name, phone: c.phone, points: c.points || 0, last, n: c.n || 0, spent: r2(c.spent), src: "local" }); }
  const tp = (await db.prepare("SELECT tel, MAX(nombre) nombre, MAX(ts) last, COUNT(*) n, COALESCE(SUM(total),0) spent FROM tienda_pedidos WHERE tel<>'' GROUP BY tel").all()).results;
  for (const t of tp) add(tel10(t.tel), { id: null, name: t.nombre || "Cliente tienda", phone: t.tel, points: 0, last: t.last, n: t.n, spent: r2(t.spent), src: "tienda" });
  return [...map.values()].filter((x) => x.last < lim).sort((a, b) => b.spent - a.spent).slice(0, 300);
}

async function ideasData(db) {
  const d30 = now() - 30 * 86400e3, d60 = now() - 60 * 86400e3, d45 = now() - 45 * 86400e3;
  const q = (sql, ...b) => db.prepare(sql).bind(...b);
  const cur = await q("SELECT COALESCE(SUM(total),0) t, COALESCE(SUM(cost),0) c, COUNT(*) n FROM sales WHERE ts>=?", d30).first();
  const prev = await q("SELECT COALESCE(SUM(total),0) t, COALESCE(SUM(cost),0) c, COUNT(*) n FROM sales WHERE ts>=? AND ts<?", d60, d30).first();
  const top = (await q(`SELECT si.product_id id, si.name, SUM(si.qty) q, SUM(si.qty*si.price) t, SUM(si.qty*si.cost) c, p.stock, p.min_stock FROM sale_items si JOIN sales s ON s.id=si.sale_id LEFT JOIN products p ON p.id=si.product_id
    WHERE s.ts>=? AND si.price>0 GROUP BY si.name ORDER BY t DESC LIMIT 10`, d30).all()).results;
  const lowMargin = (await q(`SELECT p.id, p.name, p.price, p.cost, SUM(si.qty) q FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
    WHERE s.ts>=? AND p.cost>0 AND p.price>0 AND (p.price-p.cost)/p.price < 0.15 GROUP BY p.id ORDER BY q DESC LIMIT 8`, d30).all()).results;
  const dead = (await q(`SELECT p.id, p.name, p.stock, p.cost, p.stock*p.cost v FROM products p WHERE p.active=1 AND p.stock>0 AND p.cost>0
    AND NOT EXISTS (SELECT 1 FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE si.product_id=p.id AND s.ts>=?) ORDER BY v DESC LIMIT 8`, d45).all()).results;
  const deadTotal = (await q(`SELECT COALESCE(SUM(p.stock*p.cost),0) v, COUNT(*) n FROM products p WHERE p.active=1 AND p.stock>0 AND p.cost>0
    AND NOT EXISTS (SELECT 1 FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE si.product_id=p.id AND s.ts>=?)`, d45).first());
  const byDay = (await q("SELECT CAST(strftime('%w', ts/1000-?, 'unixepoch') AS INTEGER) d, SUM(total) t, COUNT(*) n FROM sales WHERE ts>=? GROUP BY d", AR, d60).all()).results;
  const byHour = (await q("SELECT CAST(strftime('%H', ts/1000-?, 'unixepoch') AS INTEGER) h, SUM(total) t, COUNT(*) n FROM sales WHERE ts>=? GROUP BY h", AR, d60).all()).results;
  const methods = (await q("SELECT method, SUM(total) t FROM sales WHERE ts>=? GROUP BY method", d30).all()).results;
  const fixed = (await q("SELECT COALESCE(SUM(amount),0) t FROM fixed_costs").first()).t;
  const supDebt = (await q("SELECT COALESCE(SUM(total-COALESCE(paid_amount, CASE WHEN paid=1 THEN total ELSE 0 END)),0) t FROM purchases").first()).t;
  const fiado = await q("SELECT COALESCE(SUM(balance),0) t, COUNT(*) n FROM customers WHERE balance>0.5").first();
  const custSales = await q("SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM sales WHERE ts>=? AND customer_id IS NOT NULL", d30).first();
  const shop = await q("SELECT COUNT(*) n, COALESCE(SUM(total),0) t FROM tienda_pedidos WHERE ts>=?", d30).first();
  const loy = await loyCfg(db);
  const inactive = (await inactiveCustomers(db, loy.loy_days)).length;
  const coupons = (await q("SELECT COUNT(*) n FROM coupons WHERE active=1").first()).n;
  const nProducts = (await q("SELECT COUNT(*) n FROM products WHERE active=1").first()).n;
  const noCost = (await q("SELECT COUNT(*) n FROM products WHERE active=1 AND (cost IS NULL OR cost=0)").first()).n;
  return { cur, prev, top, lowMargin, dead, deadTotal, byDay, byHour, methods, fixed, supDebt: r2(supDebt), fiado, custSales, shop, loy, inactive, coupons, nProducts, noCost };
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const $m = (n) => "$" + Math.round(n || 0).toLocaleString("es-AR");
function ideasRules(m) {
  const out = [], add = (prio, area, title, text) => out.push({ prio, area, title, text });
  const gp = m.cur.t - m.cur.c, gpPrev = m.prev.t - m.prev.c;
  if (m.cur.n < 5) add(1, "Empezar", "Cargá ventas para recibir ideas", "Con unas semanas de ventas registradas te muestro qué conviene cambiar.");
  if (m.prev.t > 0) {
    const ch = (m.cur.t - m.prev.t) / m.prev.t;
    if (ch <= -0.1) add(1, "Ventas", "Las ventas bajaron " + Math.round(-ch * 100) + "%", "Vendiste " + $m(m.cur.t) + " en 30 días contra " + $m(m.prev.t) + " el mes anterior. Mandá un mensaje a los clientes que no vienen y probá una promo en tus productos más vendidos.");
    else if (ch >= 0.1) add(3, "Ventas", "Las ventas subieron " + Math.round(ch * 100) + "%", "Buen mes: " + $m(m.cur.t) + ". Revisá que no te falte stock de lo que más sale.");
  }
  if (m.noCost > 0 && m.noCost / Math.max(1, m.nProducts) > 0.2) add(1, "Datos", m.noCost + " productos sin costo cargado", "Sin el costo no se puede saber cuánto ganás. Cargalo en Productos o escaneá las facturas en Compras.");
  if (m.fixed > 0 && gp > 0 && gp < m.fixed) add(1, "Ganancia", "La ganancia no cubre los gastos fijos", "En 30 días ganaste " + $m(gp) + " y tus gastos fijos son " + $m(m.fixed) + ". Necesitás vender " + $m(((m.fixed - gp) / Math.max(0.05, gp / m.cur.t))) + " más al mes, o subir márgenes.");
  if (m.cur.t > 0 && gp / m.cur.t < 0.2 && m.noCost < m.nProducts * 0.2) add(gp < 0 ? 1 : 2, "Ganancia", (gp < 0 ? "Estás perdiendo plata: margen " : "Margen bajo: ") + Math.round((gp / m.cur.t) * 100) + "%", gp < 0 ? "Lo que vendiste te costó más de lo que cobraste. Revisá precios y costos en Productos." : "Ganás poco por cada venta. Revisá precios con el comparador de Precios.");
  for (const p of m.lowMargin.slice(0, 3)) add(p.price < p.cost ? 1 : 2, "Precios", (p.price < p.cost ? "Vendés a pérdida: " : "Margen muy bajo: ") + p.name, "Lo vendés a " + $m(p.price) + " y te cuesta " + $m(p.cost) + ". Vendiste " + Math.round(p.q) + " en 30 días.");
  const risk = m.top.filter((p) => p.id && p.stock != null && p.stock <= Math.max(p.min_stock || 0, 0)).slice(0, 3);
  if (risk.length) add(1, "Stock", "Se te acaban productos que más venden", risk.map((p) => p.name + " (quedan " + Math.max(0, p.stock) + ")").join(", ") + ". Pedilos ya al proveedor.");
  if (m.deadTotal.v > 0 && m.deadTotal.n >= 3) add(2, "Stock", $m(m.deadTotal.v) + " en mercadería que no se vende", m.deadTotal.n + " productos sin ventas en 45 días, como " + m.dead.slice(0, 3).map((p) => p.name).join(", ") + ". Armá una promo o combo para liberar esa plata.");
  if (m.byDay.length >= 5) {
    const s = [...m.byDay].sort((a, b) => a.t - b.t), lo = s[0], hi = s[s.length - 1];
    if (hi.t > lo.t * 1.8) add(3, "Horarios", "Los " + DIAS[lo.d] + " vendés mucho menos", "Tu mejor día es el " + DIAS[hi.d] + ". Probá una promo solo para los " + DIAS[lo.d] + ".");
  }
  if (m.byHour.length >= 4) { const h = [...m.byHour].sort((a, b) => b.t - a.t)[0]; add(3, "Horarios", "Tu hora pico es a las " + h.h + " hs", "Tené todo repuesto y la caja lista antes de esa hora."); }
  if (m.supDebt > 0) add(2, "Proveedores", "Le debés " + $m(m.supDebt) + " a proveedores", "Revisá en Compras qué vence primero.");
  if (m.fiado.t > 0 && m.cur.t > 0 && m.fiado.t > m.cur.t * 0.15) add(2, "Fiado", "Mucha plata en la calle: " + $m(m.fiado.t), m.fiado.n + " clientes te deben. En Fiado → Para cobrar mandás recordatorios por WhatsApp.");
  if (!m.loy.loy_rate) add(2, "Clientes", "Activá los puntos para que vuelvan", "Con un programa de puntos simple los clientes vuelven más seguido. Se configura en Clientes → Ajustes.");
  else if (m.cur.n > 20 && m.custSales.n / m.cur.n < 0.1) add(3, "Clientes", "Pocas ventas con cliente identificado", "Solo " + m.custSales.n + " de " + m.cur.n + " ventas sumaron puntos. Preguntá el nombre al cobrar para que acumulen.");
  if (m.inactive > 0) add(2, "Clientes", m.inactive + " clientes dejaron de venir", "No compran hace " + m.loy.loy_days + " días o más. En Clientes → Volver a traer les mandás un mensaje" + (m.coupons ? " con un cupón." : ". Sumá un cupón de descuento para que vuelvan."));
  if (!m.shop.n) add(3, "Tienda online", "Todavía no recibiste pedidos online", "Compartí el link de tu tienda en tu estado de WhatsApp e Instagram, y poné el QR en el mostrador.");
  const cash = m.methods.find((x) => x.method === "efectivo");
  if (cash && m.cur.t > 0 && cash.t / m.cur.t > 0.85) add(3, "Cobros", "Casi todo es en efectivo", "Ofrecé QR de Mercado Pago o transferencia: hay clientes que compran más si pueden pagar con el celular.");
  return out.sort((a, b) => a.prio - b.prio);
}

async function handleGrowth(path, method, body, db, env, url) {
  // --- fidelización ---
  if (path === "loyalty" && method === "GET") {
    const cfg = await loyCfg(db);
    const top = (await db.prepare(`SELECT c.id, c.name, c.phone, COALESCE(c.points,0) points, (SELECT MAX(ts) FROM sales s WHERE s.customer_id=c.id) last,
      (SELECT COALESCE(SUM(total),0) FROM sales s WHERE s.customer_id=c.id) spent FROM customers c ORDER BY points DESC, spent DESC LIMIT 200`).all()).results;
    const days = Number(url.searchParams.get("days")) || cfg.loy_days;
    return json({ cfg, customers: top, inactive: await inactiveCustomers(db, days), days, coupons: (await db.prepare("SELECT * FROM coupons ORDER BY active DESC, id DESC").all()).results });
  }
  if (path === "loyalty/adjust" && method === "POST") {
    const pts = Math.round(Number(body.points) || 0);
    if (!pts || !body.id) return err("Poné los puntos.");
    const c = await db.prepare("SELECT COALESCE(points,0) p FROM customers WHERE id=?").bind(body.id).first();
    if (!c) return err("No existe el cliente.");
    if (c.p + pts < 0) return err("No tiene tantos puntos.");
    await db.batch([
      db.prepare("INSERT INTO loyalty_moves(customer_id,ts,points,note) VALUES(?,?,?,?)").bind(body.id, now(), pts, String(body.note || (pts < 0 ? "Canje" : "Ajuste")).slice(0, 80)),
      db.prepare("UPDATE customers SET points=COALESCE(points,0)+? WHERE id=?").bind(pts, body.id),
    ]);
    return json({ ok: true });
  }
  if (path === "loyalty/moves") return json((await db.prepare("SELECT * FROM loyalty_moves WHERE customer_id=? ORDER BY ts DESC LIMIT 100").bind(Number(url.searchParams.get("id"))).all()).results);
  if (path === "coupons" && method === "POST") {
    const code = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
    const value = r2(body.value);
    if (code.length < 3) return err("El código necesita al menos 3 letras o números.");
    if (!(value > 0) || (body.kind === "%" && value > 100)) return err("Valor inválido.");
    const vals = [code, body.kind === "%" ? "%" : "$", value, r2(body.min_total), Math.max(0, Math.floor(Number(body.max_uses) || 0)), /^\d{4}-\d{2}-\d{2}$/.test(body.expires || "") ? body.expires : null, body.active === 0 ? 0 : 1];
    try {
      if (body.id) await db.prepare("UPDATE coupons SET code=?, kind=?, value=?, min_total=?, max_uses=?, expires=?, active=? WHERE id=?").bind(...vals, body.id).run();
      else await db.prepare("INSERT INTO coupons(code,kind,value,min_total,max_uses,expires,active) VALUES(?,?,?,?,?,?,?)").bind(...vals).run();
    } catch (e) { return err("Ya existe un cupón con ese código."); }
    return json({ ok: true });
  }
  if (path === "coupons/delete" && method === "POST") { await db.prepare("DELETE FROM coupons WHERE id=?").bind(Number(body.id)).run(); return json({ ok: true }); }
  if (path === "coupons/check") {
    const r = await couponFor(db, url.searchParams.get("code"), Number(url.searchParams.get("total")) || 0);
    return r.error ? err(r.error) : json(r);
  }

  // --- ideas para mejorar ---
  if (path === "ideas" && method === "GET") {
    const m = await ideasData(db);
    const ai = JSON.parse((await getSetting(db, "ideas_ai")) || "null");
    return json({ ideas: ideasRules(m), ai, metrics: { ventas30: r2(m.cur.t), ventasPrev: r2(m.prev.t), ganancia30: r2(m.cur.t - m.cur.c), tickets: m.cur.n, ticketProm: m.cur.n ? r2(m.cur.t / m.cur.n) : 0, stockQuieto: r2(m.deadTotal.v), inactivos: m.inactive, pedidosOnline: m.shop.n } });
  }
  if (path === "ideas/ai" && method === "POST") {
    if (!env.AI) return err("La IA no está conectada en esta app.", 500);
    const m = await ideasData(db);
    if (m.cur.n < 5) return err("Necesito al menos unas ventas cargadas para analizar.");
    const resumen = {
      rubro: RUBRO_TXT, ventas_ult_30_dias: r2(m.cur.t), ventas_30_dias_anteriores: r2(m.prev.t), ganancia_bruta_30: r2(m.cur.t - m.cur.c), tickets_30: m.cur.n, gastos_fijos_mes: m.fixed,
      mas_vendidos: m.top.slice(0, 8).map((p) => ({ nombre: p.name, unidades: Math.round(p.q), ventas: Math.round(p.t), margen_pct: p.t ? Math.round(((p.t - p.c) / p.t) * 100) : null, stock: p.stock })),
      margen_bajo: m.lowMargin.map((p) => ({ nombre: p.name, precio: p.price, costo: p.cost })), sin_ventas_45_dias: m.dead.map((p) => ({ nombre: p.name, plata_parada: Math.round(p.v) })),
      ventas_por_dia_semana: m.byDay.map((x) => ({ dia: DIAS[x.d], ventas: Math.round(x.t) })), ventas_por_hora: m.byHour.map((x) => ({ hora: x.h, ventas: Math.round(x.t) })),
      medios_de_pago: m.methods.map((x) => ({ medio: x.method, ventas: Math.round(x.t) })), deuda_proveedores: m.supDebt, fiado_a_cobrar: r2(m.fiado.t), clientes_que_dejaron_de_venir: m.inactive, pedidos_tienda_online_30: m.shop.n,
      puntos_activos: m.loy.loy_rate > 0, cupones_activos: m.coupons,
    };
    const prompt = "Sos un asesor de comercios minoristas en Argentina. Con estos datos reales de un " + RUBRO_TXT + ", escribí 5 recomendaciones concretas y accionables para esta semana, para vender más o ganar más. Usá los números y nombres de productos de los datos. Español rioplatense, simple, sin tecnicismos. Respondé SOLO un array JSON: [{\"titulo\":\"máx 8 palabras\",\"accion\":\"qué hacer, 1-2 oraciones\",\"por_que\":\"dato que lo justifica\"}].\n\nDatos:\n" + JSON.stringify(resumen);
    let items = null;
    try {
      const r = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", { messages: [{ role: "user", content: prompt }], max_tokens: 1200, temperature: 0.4 });
      const txt = typeof r.response === "string" ? r.response : JSON.stringify(r.response);
      const a = txt.indexOf("["), b = txt.lastIndexOf("]");
      items = JSON.parse(txt.slice(a, b + 1)).filter((x) => x && x.titulo).slice(0, 6).map((x) => ({ titulo: String(x.titulo).slice(0, 90), accion: String(x.accion || "").slice(0, 400), por_que: String(x.por_que || "").slice(0, 300) }));
    } catch (e) { return err("La IA no pudo armar las ideas. Probá de nuevo en un rato.", 502); }
    if (!items || !items.length) return err("La IA no devolvió ideas. Probá de nuevo.", 502);
    const out = { ts: now(), items };
    await setSetting(db, "ideas_ai", JSON.stringify(out));
    return json(out);
  }
  return null;
}

function paidOf(body, total) {
  if (body.pay_from_cash || body.pay_status === "pagada" || (body.pay_status == null && body.paid)) return total;
  if (body.pay_status === "parcial") return Math.min(total, Math.max(0, r2(body.paid_amount)));
  return 0;
}
function parseDay(s, fallback) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], 12 + 3) : fallback; }
async function handleApi(req, env, url) {
  const db = env.DB;
  if (!db) return err("Falta conectar la base de datos (binding DB).", 500);
  await ensureSchema(db);
  const path = url.pathname.replace(/^\/api\//, "");
  const method = req.method;
  const body = method === "POST" || method === "PUT" ? await req.json().catch(() => ({})) : {};

  // --- acceso ---
  if (path === "status") {
    const has = await getSetting(db, "pass_hash");
    return json({ setup: !has, authed: await authed(req, db), name: (await getSetting(db, "shop_name")) || APP_NAME });
  }
  if (path === "setup" && method === "POST") {
    if (await getSetting(db, "pass_hash")) return err("Ya está configurado.");
    if (!body.password || body.password.length < 6) return err("La contraseña debe tener al menos 6 caracteres.");
    const salt = randToken();
    await setSetting(db, "pass_salt", salt);
    await setSetting(db, "pass_hash", await hashPass(body.password, salt));
    if (body.name) await setSetting(db, "shop_name", String(body.name).slice(0, 60));
    const t = randToken();
    await db.prepare("INSERT INTO sessions(token,created_at) VALUES(?,?)").bind(t, now()).run();
    return json({ token: t });
  }
  if (path === "login" && method === "POST") {
    const salt = await getSetting(db, "pass_salt"), h = await getSetting(db, "pass_hash");
    if (!h || (await hashPass(body.password || "", salt)) !== h) return err("Contraseña incorrecta.", 401);
    const t = randToken();
    await db.prepare("INSERT INTO sessions(token,created_at) VALUES(?,?)").bind(t, now()).run();
    return json({ token: t });
  }
  if (!(await authed(req, db))) return err("Sesión vencida. Volvé a entrar.", 401);
  if (path === "logout" && method === "POST") {
    await db.prepare("DELETE FROM sessions WHERE token=?").bind((req.headers.get("authorization") || "").replace("Bearer ", "")).run();
    return json({ ok: true });
  }

  // --- ajustes ---
  if (path === "settings") {
    if (method === "POST") {
      if (body.name) await setSetting(db, "shop_name", String(body.name).slice(0, 60));
      if (body.region) await setSetting(db, "region", body.region);
      for (const k of ["auto_margin", "fiado_days", "mp_qr", "mp_alias", "owner_phone", "loy_rate", "loy_value", "loy_msg", "loy_days"]) if (body[k] !== undefined) await setSetting(db, k, String(body[k]).slice(0, 400000));
      if (body.mp_token !== undefined) await setSetting(db, "mp_token", String(body.mp_token).trim());
      if (body.tg_off) { await setSetting(db, "tg_token", ""); await setSetting(db, "tg_chat", ""); }
      if (body.newPassword) {
        if (body.newPassword.length < 6) return err("La contraseña debe tener al menos 6 caracteres.");
        const salt = randToken();
        await setSetting(db, "pass_salt", salt);
        await setSetting(db, "pass_hash", await hashPass(body.newPassword, salt));
        await db.prepare("DELETE FROM sessions WHERE token<>?").bind((req.headers.get("authorization") || "").replace("Bearer ", "")).run();
      }
      return json({ ok: true });
    }
    const g = async (k, d) => { const v = await getSetting(db, k); return v == null ? d : v; };
    return json({ name: await g("shop_name", APP_NAME), region: await g("region", "NACIONAL"), auto_margin: await g("auto_margin", "1"), fiado_days: Number(await g("fiado_days", "15")) || 15,
      mp_qr: await g("mp_qr", ""), mp_alias: await g("mp_alias", ""), owner_phone: await g("owner_phone", ""), ...(await loyCfg(db)), mp_ready: !!(env.MP_ACCESS_TOKEN || (await g("mp_token", ""))), tg_ready: !!((await g("tg_token", "")) && (await g("tg_chat", ""))) });
  }

  const extra = await handleGrowth(path, method, body, db, env, url);
  if (extra) return extra;
  const fe = await handleArca(path, method, body, db, env, url, { json, err, getSetting, setSetting });
  if (fe) return fe;

  // --- productos ---
  if (path === "products" && method === "GET") {
    const r = await db.prepare("SELECT * FROM products WHERE active=1 ORDER BY name COLLATE NOCASE").all();
    return json(r.results);
  }
  if (path === "products" && method === "POST") {
    const p = body;
    if (!p.name) return err("Falta el nombre.");
    const vals = [String(p.name).trim(), p.barcode ? String(p.barcode).trim() : null, p.category || "", r2(p.price), r2(p.cost), Number(p.stock) || 0, Number(p.min_stock) || 0, p.unit === "kg" ? "kg" : "u", p.quick ? 1 : 0, Math.max(1, Number(p.pack_size) || 1), now(), p.expires ? String(p.expires).slice(0, 10) : null];
    if (p.barcode) {
      const dup = await db.prepare("SELECT id FROM products WHERE barcode=? AND active=1 AND id<>?").bind(String(p.barcode).trim(), p.id || 0).first();
      if (dup) return err("Ya hay otro producto con ese código de barras.");
    }
    if (p.id) {
      await db.prepare("UPDATE products SET name=?,barcode=?,category=?,price=?,cost=?,stock=?,min_stock=?,unit=?,quick=?,pack_size=?,updated_at=?,expires=? WHERE id=?").bind(...vals, p.id).run();
      return json({ id: p.id });
    }
    const r = await db.prepare("INSERT INTO products(name,barcode,category,price,cost,stock,min_stock,unit,quick,pack_size,updated_at,expires) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(...vals).run();
    return json({ id: r.meta.last_row_id });
  }
  if (path === "products/delete" && method === "POST") {
    await db.prepare("UPDATE products SET active=0, updated_at=? WHERE id=?").bind(now(), body.id).run();
    return json({ ok: true });
  }
  if (path === "products/bulk" && method === "POST") {
    // importación: [{name, barcode, category, price, cost, stock}]
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000) : [];
    const existing = (await db.prepare("SELECT name, barcode FROM products WHERE active=1").all()).results;
    const names = new Set(existing.map((x) => norm(x.name))), codes = new Set(existing.map((x) => x.barcode).filter(Boolean));
    let skipped = 0;
    const stmts = [];
    for (const x of rows) {
      if (!x.name) continue;
      const code = x.barcode ? String(x.barcode).trim() : null;
      if ((code && codes.has(code)) || names.has(norm(x.name))) { skipped++; continue; }
      names.add(norm(x.name)); if (code) codes.add(code);
      stmts.push(db.prepare("INSERT INTO products(name,barcode,category,price,cost,stock,min_stock,unit,quick,pack_size,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
        .bind(String(x.name).trim(), code, x.category || "", r2(x.price), r2(x.cost), Number(x.stock) || 0, Number(x.min_stock) || 0, x.unit === "kg" ? "kg" : "u", x.quick ? 1 : 0, Math.max(1, Number(x.pack_size) || 1), now()));
    }
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    return json({ ok: true, n: stmts.length, skipped });
  }
  if (path === "products/prices" && method === "POST") {
    // aumento en bloque: [{id, price, cost?}]
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000) : [];
    const ts = now(), st = [];
    for (const x of rows) {
      if (!x.id || !(Number(x.price) >= 0)) continue;
      if (x.cost != null) st.push(db.prepare("UPDATE products SET price=?, cost=?, updated_at=? WHERE id=?").bind(r2(x.price), r2(x.cost), ts, x.id));
      else st.push(db.prepare("UPDATE products SET price=?, updated_at=? WHERE id=?").bind(r2(x.price), ts, x.id));
    }
    for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    return json({ ok: true, n: st.length });
  }
  if (path === "products/stats") {
    // por producto: última venta, vendido 28 y 60 días, último proveedor
    const a = now() - 28 * 86400e3, b = now() - 60 * 86400e3;
    const sold = (await db.prepare("SELECT si.product_id id, MAX(s.ts) last, SUM(CASE WHEN s.ts>=? THEN si.qty ELSE 0 END) q28, SUM(CASE WHEN s.ts>=? THEN si.qty ELSE 0 END) q60 FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE si.product_id IS NOT NULL GROUP BY si.product_id").bind(a, b).all()).results;
    const sup = (await db.prepare("SELECT product_id id, supplier_id FROM (SELECT product_id, supplier_id, ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY ts DESC) rn FROM purchase_items WHERE product_id IS NOT NULL AND supplier_id IS NOT NULL) WHERE rn=1").all()).results;
    const out = {};
    sold.forEach((x) => (out[x.id] = { last: x.last, q28: r2(x.q28), q60: r2(x.q60) }));
    sup.forEach((x) => ((out[x.id] = out[x.id] || { last: null, q28: 0, q60: 0 }).sup = x.supplier_id));
    return json(out);
  }
  if (path === "products/count" && method === "POST") {
    // inventario: [{id, counted}] → ajusta stock y deja registro
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 5000) : [];
    const ids = rows.map((x) => Number(x.id)).filter(Boolean);
    if (!ids.length) return err("No hay productos contados.");
    const cur = {};
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      (await db.prepare(`SELECT id, stock, cost FROM products WHERE id IN (${part.map(() => "?").join(",")})`).bind(...part).all()).results.forEach((p) => (cur[p.id] = p));
    }
    const ts = now(), st = [];
    let diffUnits = 0, diffMoney = 0, changed = 0;
    for (const x of rows) {
      const p = cur[x.id]; const c = Number(x.counted);
      if (!p || !(c >= 0)) continue;
      const d = c - p.stock;
      if (Math.abs(d) < 0.0005) continue;
      changed++; diffUnits += d; diffMoney += d * (p.cost || 0);
      st.push(db.prepare("UPDATE products SET stock=?, updated_at=? WHERE id=?").bind(c, ts, p.id));
      st.push(db.prepare("INSERT INTO stock_adjust(product_id,ts,before,after,cost,note) VALUES(?,?,?,?,?,?)").bind(p.id, ts, p.stock, c, p.cost || 0, String(body.note || "Conteo de stock").slice(0, 80)));
    }
    for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    return json({ ok: true, changed, diffUnits: r2(diffUnits), diffMoney: r2(diffMoney) });
  }

  // --- promos ---
  if (path === "promos" && method === "GET") return json((await db.prepare("SELECT * FROM promos ORDER BY active DESC, name COLLATE NOCASE").all()).results.map((p) => ({ ...p, products: JSON.parse(p.products || "[]") })));
  if (path === "promos" && method === "POST") {
    const kind = body.kind === "combo" ? "combo" : "cantidad";
    const prods = (Array.isArray(body.products) ? body.products : []).map(Number).filter(Boolean).slice(0, 50);
    if (!body.name || !prods.length || !(Number(body.price) > 0)) return err("Completá nombre, productos y precio.");
    if (kind === "cantidad" && !(Number(body.qty) >= 2)) return err("La cantidad tiene que ser 2 o más.");
    const vals = [String(body.name).slice(0, 60), kind, JSON.stringify(prods), kind === "cantidad" ? Number(body.qty) : 1, r2(body.price), body.active === false ? 0 : 1];
    if (body.id) { await db.prepare("UPDATE promos SET name=?, kind=?, products=?, qty=?, price=?, active=? WHERE id=?").bind(...vals, body.id).run(); return json({ id: body.id }); }
    const r = await db.prepare("INSERT INTO promos(name,kind,products,qty,price,active) VALUES(?,?,?,?,?,?)").bind(...vals).run();
    return json({ id: r.meta.last_row_id });
  }
  if (path === "promos/delete" && method === "POST") { await db.prepare("DELETE FROM promos WHERE id=?").bind(Number(body.id)).run(); return json({ ok: true }); }

  // --- gastos fijos ---
  if (path === "fixed" && method === "GET") return json((await db.prepare("SELECT * FROM fixed_costs ORDER BY amount DESC").all()).results);
  if (path === "fixed" && method === "POST") {
    const rows = (Array.isArray(body.rows) ? body.rows : []).filter((x) => x.name && Number(x.amount) > 0).slice(0, 60);
    await db.batch([db.prepare("DELETE FROM fixed_costs"), ...rows.map((x) => db.prepare("INSERT INTO fixed_costs(name,amount) VALUES(?,?)").bind(String(x.name).slice(0, 60), r2(x.amount)))]);
    return json({ ok: true });
  }

  // --- copia de seguridad ---
  if (path === "backup" && method === "GET") {
    const out = { app: "mi-kiosco", version: 2, created_at: now(), tables: {} };
    for (const t of BACKUP_TABLES) {
      let rows = (await db.prepare("SELECT * FROM " + t).all()).results;
      if (t === "settings") rows = rows.filter((r) => !SECRET_SETTINGS.includes(r.k));
      out.tables[t] = rows;
    }
    return json(out);
  }
  if (path === "restore" && method === "POST") {
    const t = String(body.table || "");
    if (!BACKUP_TABLES.includes(t)) return err("Tabla desconocida.");
    const cols = (await db.prepare("PRAGMA table_info(" + t + ")").all()).results.map((c) => c.name);
    const st = [];
    if (body.first) st.push(t === "settings" ? db.prepare("DELETE FROM settings WHERE k NOT IN ('" + SECRET_SETTINGS.join("','") + "')") : db.prepare("DELETE FROM " + t));
    for (const r of (Array.isArray(body.rows) ? body.rows : []).slice(0, 500)) {
      if (t === "settings" && SECRET_SETTINGS.includes(r.k)) continue;
      const ks = Object.keys(r).filter((k) => cols.includes(k));
      if (!ks.length) continue;
      st.push(db.prepare("INSERT OR REPLACE INTO " + t + "(" + ks.join(",") + ") VALUES(" + ks.map(() => "?").join(",") + ")").bind(...ks.map((k) => r[k] === undefined ? null : r[k])));
    }
    for (let i = 0; i < st.length; i += 50) await db.batch(st.slice(i, i + 50));
    return json({ ok: true, n: st.length - (body.first ? 1 : 0) });
  }

  // --- turnos / caja ---
  if (path === "shift" && method === "GET") {
    const s = await openShift(db);
    if (!s) return json({ open: null });
    const sales = await db.prepare("SELECT method, SUM(total) t, COUNT(*) n FROM sales WHERE shift_id=? GROUP BY method").bind(s.id).all();
    const moves = await db.prepare("SELECT * FROM cash_moves WHERE shift_id=? ORDER BY ts DESC").bind(s.id).all();
    const cashSales = (sales.results.find((x) => x.method === "efectivo") || {}).t || 0;
    const movesSum = moves.results.reduce((a, m) => a + m.amount, 0);
    const fiadoCash = await db.prepare("SELECT COALESCE(SUM(-amount),0) t FROM customer_moves WHERE amount<0 AND ts>=? AND note LIKE 'Pago efectivo%'").bind(s.opened_at).first();
    const movesIn = moves.results.filter((m) => m.amount > 0).reduce((a, m) => a + m.amount, 0);
    return json({ open: s, byMethod: sales.results, moves: moves.results, expected: r2(s.opening_cash + cashSales + movesSum + (fiadoCash.t || 0)),
      parts: { opening: s.opening_cash, cashSales: r2(cashSales), movesIn: r2(movesIn), movesOut: r2(movesIn - movesSum), fiadoCash: r2(fiadoCash.t || 0) } });
  }
  if (path === "shift/open" && method === "POST") {
    if (await openShift(db)) return err("Ya hay un turno abierto.");
    const r = await db.prepare("INSERT INTO shifts(opened_at, opening_cash) VALUES(?,?)").bind(now(), r2(body.opening_cash)).run();
    return json({ id: r.meta.last_row_id });
  }
  if (path === "shift/close" && method === "POST") {
    const s = await openShift(db);
    if (!s) return err("No hay turno abierto.");
    await db.prepare("UPDATE shifts SET closed_at=?, closing_cash=?, expected_cash=?, count_json=? WHERE id=?").bind(now(), r2(body.closing_cash), r2(body.expected), body.count ? JSON.stringify(body.count).slice(0, 2000) : null, s.id).run();
    return json({ ok: true });
  }
  if (path === "cash/log") {
    const from = Number(url.searchParams.get("from")), to = Number(url.searchParams.get("to")) || now() + 60000;
    if (!(from > 0)) return err("Período inválido.");
    const sales = (await db.prepare("SELECT s.id, s.ts, s.total, s.method, s.note, c.name AS customer FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.ts>=? AND s.ts<? ORDER BY s.ts DESC LIMIT 500").bind(from, to).all()).results;
    let items = [];
    if (sales.length) {
      const its = (await db.prepare("SELECT si.sale_id, si.name, si.qty, si.price FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>=? AND s.ts<?").bind(from, to).all()).results;
      items = its;
    }
    const moves = (await db.prepare("SELECT id, ts, amount, note FROM cash_moves WHERE ts>=? AND ts<? ORDER BY ts DESC").bind(from, to).all()).results;
    const pays = (await db.prepare("SELECT m.id, m.ts, -m.amount AS amount, m.note, c.name AS customer FROM customer_moves m LEFT JOIN customers c ON c.id=m.customer_id WHERE m.ts>=? AND m.ts<? AND m.amount<0 AND m.sale_id IS NULL AND m.note NOT LIKE 'Saldo%' ORDER BY m.ts DESC").bind(from, to).all()).results;
    const byId = {}; items.forEach((i) => (byId[i.sale_id] = byId[i.sale_id] || []).push({ name: i.name, qty: i.qty, price: i.price }));
    return json({ sales: sales.map((x) => ({ ...x, items: byId[x.id] || [] })), moves, pays });
  }
  if (path === "cash/move/delete" && method === "POST") {
    await db.prepare("DELETE FROM cash_moves WHERE id=?").bind(Number(body.id)).run();
    return json({ ok: true });
  }
  if (path === "cash/move" && method === "POST") {
    if (!r2(body.amount)) return err("Poné un importe.");
    let s = await openShift(db);
    if (!s) { await db.prepare("INSERT INTO shifts(opened_at, opening_cash) VALUES(?,0)").bind(now()).run(); s = await openShift(db); }
    await db.prepare("INSERT INTO cash_moves(shift_id,ts,amount,note) VALUES(?,?,?,?)").bind(s.id, now(), r2(body.amount), String(body.note || "").slice(0, 120)).run();
    return json({ ok: true });
  }

  // --- ventas ---
  if (path === "sales" && method === "POST") {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return err("El carrito está vacío.");
    const methodPay = PAY_METHODS.includes(body.method) ? body.method : "efectivo";
    if (methodPay === "fiado" && !body.customer_id) return err("Elegí el cliente para el fiado.");
    // ventas hechas sin conexión: llegan con un id propio para no duplicarse y con su hora real
    const extId = body.client_id ? "c:" + String(body.client_id).slice(0, 60) : null;
    if (extId) { const dup = await db.prepare("SELECT id, total FROM sales WHERE ext_id=?").bind(extId).first(); if (dup) return json({ id: dup.id, total: dup.total, dup: true }); }
    let s = await openShift(db);
    if (!s) { await db.prepare("INSERT INTO shifts(opened_at, opening_cash) VALUES(?,0)").bind(now()).run(); s = await openShift(db); }
    const ids = items.filter((i) => i.product_id).map((i) => i.product_id);
    const prods = ids.length ? (await db.prepare(`SELECT id, cost FROM products WHERE id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all()).results : [];
    const costOf = (id) => (prods.find((p) => p.id === id) || {}).cost || 0;
    const total = r2(items.reduce((a, i) => a + r2(i.qty * i.price), 0));
    const cost = r2(items.reduce((a, i) => a + i.qty * costOf(i.product_id), 0));
    const bts = Number(body.ts);
    const ts = bts > now() - 14 * 86400e3 && bts < now() + 300e3 ? bts : now();
    const custId = Number(body.customer_id) || null;
    const loy = custId ? await loyCfg(db) : null;
    const redeem = custId && loy.loy_rate > 0 ? Math.max(0, Math.floor(Number(body.redeem_points) || 0)) : 0;
    if (redeem) { const c = await db.prepare("SELECT points FROM customers WHERE id=?").bind(custId).first(); if (!c || (c.points || 0) < redeem) return err("El cliente no tiene esos puntos."); }
    const r = await db.prepare("INSERT INTO sales(ts,total,cost,method,customer_id,shift_id,note,ext_id) VALUES(?,?,?,?,?,?,?,?)").bind(ts, total, cost, methodPay, custId, s.id, String(body.note || "").slice(0, 200), extId).run();
    const sid = r.meta.last_row_id;
    const st = [];
    for (const i of items) {
      st.push(db.prepare("INSERT INTO sale_items(sale_id,product_id,name,qty,price,cost) VALUES(?,?,?,?,?,?)").bind(sid, i.product_id || null, i.name, i.qty, r2(i.price), costOf(i.product_id)));
      if (i.product_id) st.push(db.prepare("UPDATE products SET stock=stock-?, updated_at=? WHERE id=?").bind(i.qty, ts, i.product_id));
    }
    if (methodPay === "fiado") {
      st.push(db.prepare("INSERT INTO customer_moves(customer_id,ts,amount,sale_id,note) VALUES(?,?,?,?,?)").bind(body.customer_id, ts, total, sid, "Compra"));
      st.push(db.prepare("UPDATE customers SET balance=balance+? WHERE id=?").bind(total, body.customer_id));
    }
    let earned = 0;
    if (custId && loy.loy_rate > 0) {
      earned = Math.floor(Math.max(0, total) / loy.loy_rate);
      const net = earned - redeem;
      if (redeem) st.push(db.prepare("INSERT INTO loyalty_moves(customer_id,ts,points,sale_id,note) VALUES(?,?,?,?,?)").bind(custId, ts, -redeem, sid, "Canje"));
      if (earned) st.push(db.prepare("INSERT INTO loyalty_moves(customer_id,ts,points,sale_id,note) VALUES(?,?,?,?,?)").bind(custId, ts, earned, sid, "Compra"));
      if (net) st.push(db.prepare("UPDATE customers SET points=COALESCE(points,0)+? WHERE id=?").bind(net, custId));
    }
    if (body.coupon) st.push(db.prepare("UPDATE coupons SET uses=uses+1 WHERE code=?").bind(String(body.coupon).toUpperCase().slice(0, 30)));
    await db.batch(st);
    return json({ id: sid, total, earned });
  }
  if (path === "sales/import" && method === "POST") {
    // Historial traído de otro sistema: respeta fecha original y NO toca stock, caja ni saldos de fiado.
    const rows = Array.isArray(body.sales) ? body.sales.slice(0, 5000) : [];
    const products = (await db.prepare("SELECT id, name, barcode FROM products").all()).results;
    const byCode = {}, byName = {};
    products.forEach((p) => { if (p.barcode) byCode[p.barcode] = p.id; byName[norm(p.name)] = p.id; });
    const custs = {}; (await db.prepare("SELECT id, name FROM customers").all()).results.forEach((c) => custs[norm(c.name)] = c.id);
    const have = new Set((await db.prepare("SELECT ext_id FROM sales WHERE ext_id IS NOT NULL").all()).results.map((x) => x.ext_id));
    const okMethods = PAY_METHODS;
    let n = 0, skipped = 0, unmatched = 0;
    for (const s of rows) {
      if (!s.ext_id || have.has(s.ext_id) || !(Number(s.ts) > 0)) { skipped++; continue; }
      have.add(s.ext_id);
      const its = Array.isArray(s.items) ? s.items : [];
      const cost = r2(its.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.cost) || 0), 0));
      const cid = s.customer_name ? custs[norm(s.customer_name)] || null : null;
      const r = await db.prepare("INSERT INTO sales(ts,total,cost,method,customer_id,shift_id,note,ext_id) VALUES(?,?,?,?,?,NULL,?,?)")
        .bind(Number(s.ts), r2(s.total), cost, okMethods.includes(s.method) ? s.method : "efectivo", cid, String(s.note || "").slice(0, 200), s.ext_id).run();
      const sid = r.meta.last_row_id;
      const st = its.map((i) => {
        const pid = (i.ref_barcode && byCode[i.ref_barcode]) || byName[norm(i.ref_name || i.name)] || null;
        if (!pid) unmatched++;
        return db.prepare("INSERT INTO sale_items(sale_id,product_id,name,qty,price,cost) VALUES(?,?,?,?,?,?)").bind(sid, pid, String(i.name || "Varios").slice(0, 120), Number(i.qty) || 0, r2(i.price), r2(i.cost));
      });
      if (st.length) await db.batch(st);
      n++;
    }
    return json({ ok: true, n, skipped, unmatched });
  }
  if (path === "report") {
    const from = Number(url.searchParams.get("from")), to = Number(url.searchParams.get("to"));
    if (!(from > 0) || !(to > from)) return err("Período inválido.");
    const tot = await db.prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) total, COALESCE(SUM(cost),0) cost FROM sales WHERE ts>=? AND ts<?").bind(from, to).first();
    const methods = (await db.prepare("SELECT method, COUNT(*) n, SUM(total) t FROM sales WHERE ts>=? AND ts<? GROUP BY method ORDER BY t DESC").bind(from, to).all()).results;
    const list = (await db.prepare("SELECT ts, total, cost FROM sales WHERE ts>=? AND ts<?").bind(from, to).all()).results;
    const days = {};
    for (const s of list) { const k = new Date(s.ts - 3 * 3600e3).toISOString().slice(0, 10); const d = days[k] || (days[k] = { day: k, n: 0, total: 0, cost: 0 }); d.n++; d.total += s.total; d.cost += s.cost; }
    const top = (await db.prepare("SELECT si.name, SUM(si.qty) q, SUM(si.qty*si.price) t, SUM(si.qty*(si.price-si.cost)) g FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>=? AND s.ts<? GROUP BY si.name ORDER BY t DESC LIMIT 15").bind(from, to).all()).results;
    const moves = (await db.prepare("SELECT ts, amount, note FROM cash_moves WHERE ts>=? AND ts<? ORDER BY ts").bind(from, to).all()).results;
    const purchases = (await db.prepare("SELECT p.ts, p.total, s.name supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.ts>=? AND p.ts<? ORDER BY p.ts").bind(from, to).all()).results;
    const fiado = await db.prepare("SELECT COALESCE(SUM(CASE WHEN amount<0 AND sale_id IS NULL AND note NOT LIKE 'Saldo%' THEN -amount END),0) cobrado FROM customer_moves WHERE ts>=? AND ts<?").bind(from, to).first();
    const cats = (await db.prepare("SELECT COALESCE(NULLIF(p.category,''),'Sin categoría') cat, SUM(si.qty*si.price) t, SUM(si.qty*(si.price-si.cost)) g FROM sale_items si JOIN sales s ON s.id=si.sale_id LEFT JOIN products p ON p.id=si.product_id WHERE s.ts>=? AND s.ts<? AND si.price>0 GROUP BY cat ORDER BY t DESC LIMIT 12").bind(from, to).all()).results;
    const promo = await db.prepare("SELECT COALESCE(SUM(-si.price*si.qty),0) t FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>=? AND s.ts<? AND si.price<0").bind(from, to).first();
    const voids = (await db.prepare("SELECT * FROM voids WHERE voided_at>=? AND voided_at<? ORDER BY voided_at DESC").bind(from, to).all()).results;
    const fixed = (await db.prepare("SELECT * FROM fixed_costs ORDER BY amount DESC").all()).results;
    const adj = await db.prepare("SELECT COALESCE(SUM((after-before)*cost),0) t, COUNT(*) n FROM stock_adjust WHERE ts>=? AND ts<?").bind(from, to).first();
    return json({ totals: tot, methods, days: Object.values(days).sort((a, b) => a.day < b.day ? -1 : 1), top, moves, purchases, fiadoCobrado: fiado.cobrado, cats, promo: promo.t, voids, fixed, stockAdj: adj });
  }
  if (path === "export/sales") {
    const from = Number(url.searchParams.get("from")), to = Number(url.searchParams.get("to")) || now() + 60000;
    if (!(from > 0)) return err("Período inválido.");
    const sales = (await db.prepare("SELECT s.id, s.ts, s.total, s.cost, s.method, s.note, c.name customer FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.ts>=? AND s.ts<? ORDER BY s.ts").bind(from, to).all()).results;
    const its = (await db.prepare("SELECT si.sale_id, si.name, si.qty, si.price FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>=? AND s.ts<?").bind(from, to).all()).results;
    const by = {}; its.forEach((i) => (by[i.sale_id] = by[i.sale_id] || []).push(i));
    return json(sales.map((x) => ({ ...x, items: by[x.id] || [] })));
  }
  if (path === "voids" && method === "GET") {
    const from = Number(url.searchParams.get("from")) || dayStart(29);
    return json((await db.prepare("SELECT * FROM voids WHERE voided_at>=? ORDER BY voided_at DESC LIMIT 200").bind(from).all()).results);
  }
  if (path === "sales/delete" && method === "POST") {
    const sale = await db.prepare("SELECT * FROM sales WHERE id=?").bind(body.id).first();
    if (!sale) return err("No existe la venta.");
    const reason = String(body.reason || "").trim().slice(0, 160);
    if (!reason) return err("Poné el motivo de la anulación.");
    const its = (await db.prepare("SELECT * FROM sale_items WHERE sale_id=?").bind(sale.id).all()).results;
    const cust = sale.customer_id ? await db.prepare("SELECT name FROM customers WHERE id=?").bind(sale.customer_id).first() : null;
    const st = its.filter((i) => i.product_id).map((i) => db.prepare("UPDATE products SET stock=stock+? WHERE id=?").bind(i.qty, i.product_id));
    if (sale.method === "fiado" && sale.customer_id) {
      st.push(db.prepare("UPDATE customers SET balance=balance-? WHERE id=?").bind(sale.total, sale.customer_id));
      st.push(db.prepare("DELETE FROM customer_moves WHERE sale_id=?").bind(sale.id));
    }
    if (sale.customer_id) {
      const lp = await db.prepare("SELECT COALESCE(SUM(points),0) p FROM loyalty_moves WHERE sale_id=?").bind(sale.id).first();
      if (lp.p) st.push(db.prepare("UPDATE customers SET points=COALESCE(points,0)-? WHERE id=?").bind(lp.p, sale.customer_id));
      st.push(db.prepare("DELETE FROM loyalty_moves WHERE sale_id=?").bind(sale.id));
    }
    st.push(db.prepare("INSERT INTO voids(sale_id,ts,voided_at,total,method,customer,items,reason) VALUES(?,?,?,?,?,?,?,?)").bind(sale.id, sale.ts, now(), sale.total, sale.method, cust ? cust.name : null, JSON.stringify(its.map((i) => ({ product_id: i.product_id, name: i.name, qty: i.qty, price: i.price }))), reason));
    st.push(db.prepare("DELETE FROM sale_items WHERE sale_id=?").bind(sale.id));
    st.push(db.prepare("DELETE FROM sales WHERE id=?").bind(sale.id));
    await db.batch(st);
    return json({ ok: true, items: its.map((i) => ({ product_id: i.product_id, name: i.name, qty: i.qty, price: i.price })), method: sale.method, customer_id: sale.customer_id });
  }
  if (path === "sales" && method === "GET") {
    const from = Number(url.searchParams.get("from")) || dayStart();
    const r = await db.prepare("SELECT s.*, c.name AS customer FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.ts>=? ORDER BY s.ts DESC LIMIT 300").bind(from).all();
    const ids = r.results.map((x) => x.id);
    let items = [];
    if (ids.length) items = (await db.prepare(`SELECT sale_id, name, qty, price FROM sale_items WHERE sale_id IN (${ids.slice(0, 90).map(() => "?").join(",")})`).bind(...ids.slice(0, 90)).all()).results;
    return json(r.results.map((s) => ({ ...s, items: items.filter((i) => i.sale_id === s.id) })));
  }

  // --- resumen ---
  if (path === "summary") {
    const t0 = dayStart(), y0 = dayStart(1), w0 = dayStart(6);
    const today = await db.prepare("SELECT COALESCE(SUM(total),0) total, COALESCE(SUM(cost),0) cost, COUNT(*) n FROM sales WHERE ts>=?").bind(t0).first();
    const yest = await db.prepare("SELECT COALESCE(SUM(total),0) total FROM sales WHERE ts>=? AND ts<?").bind(y0, y0 + (now() - t0)).first();
    const week = await db.prepare("SELECT ts, total FROM sales WHERE ts>=?").bind(w0).all();
    const days = [];
    for (let i = 6; i >= 0; i--) { const a = dayStart(i), b = a + 86400e3; days.push({ start: a, total: r2(week.results.filter((s) => s.ts >= a && s.ts < b).reduce((x, s) => x + s.total, 0)) }); }
    const top = await db.prepare("SELECT si.name, SUM(si.qty) q, SUM(si.qty*si.price) t FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>=? GROUP BY si.name ORDER BY t DESC LIMIT 5").bind(t0).all();
    const low = await db.prepare("SELECT id, name, stock, min_stock FROM products WHERE active=1 AND stock<=min_stock ORDER BY stock ASC LIMIT 12").all();
    const lowN = await db.prepare("SELECT COUNT(*) n FROM products WHERE active=1 AND stock<=min_stock").first();
    const debt = await db.prepare("SELECT COALESCE(SUM(balance),0) t, COUNT(*) n FROM customers WHERE balance>0.5").first();
    const methods = await db.prepare("SELECT method, SUM(total) t FROM sales WHERE ts>=? GROUP BY method").bind(t0).all();
    const buys = await db.prepare("SELECT COALESCE(SUM(total),0) t FROM purchases WHERE ts>=?").bind(dayStart(29)).first();
    const in7 = new Date(t0 - 3 * 3600e3 + 7 * 86400e3).toISOString().slice(0, 10);
    const exp = (await db.prepare("SELECT id, name, expires, stock FROM products WHERE active=1 AND expires IS NOT NULL AND expires<>'' AND expires<=? AND stock>0 ORDER BY expires LIMIT 20").bind(in7).all()).results;
    return json({ today, yesterday: yest.total, days, top: top.results, low: low.results, lowN: lowN.n, debt, methods: methods.results, buys30: buys.t, shift: await openShift(db), expiring: exp });
  }

  // --- clientes / fiado ---
  if (path === "customers" && method === "GET") return json((await db.prepare(`SELECT c.*, (SELECT MAX(ts) FROM customer_moves m WHERE m.customer_id=c.id AND m.amount<0 AND m.note NOT LIKE 'Saldo%') last_pay,
    (SELECT MAX(ts) FROM customer_moves m WHERE m.customer_id=c.id AND m.amount>0) last_buy, (SELECT MIN(ts) FROM customer_moves m WHERE m.customer_id=c.id) first_move FROM customers c ORDER BY c.balance DESC, c.name COLLATE NOCASE`).all()).results);
  if (path === "customers" && method === "POST") {
    if (!body.name) return err("Falta el nombre.");
    if (body.id) { await db.prepare("UPDATE customers SET name=?, phone=?, credit_limit=? WHERE id=?").bind(body.name, body.phone || "", r2(body.credit_limit), body.id).run(); return json({ id: body.id }); }
    const r = await db.prepare("INSERT INTO customers(name,phone,balance,credit_limit) VALUES(?,?,?,?)").bind(body.name, body.phone || "", r2(body.balance), r2(body.credit_limit)).run();
    if (r2(body.balance)) await db.prepare("INSERT INTO customer_moves(customer_id,ts,amount,note) VALUES(?,?,?,?)").bind(r.meta.last_row_id, now(), r2(body.balance), "Saldo inicial").run();
    return json({ id: r.meta.last_row_id });
  }
  if (path === "customers/bulk" && method === "POST") {
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 2000) : [];
    const existing = new Set((await db.prepare("SELECT name FROM customers").all()).results.map((c) => norm(c.name)));
    let n = 0, skipped = 0;
    for (const c of rows) {
      if (!c.name || existing.has(norm(c.name))) { skipped++; continue; }
      existing.add(norm(c.name));
      const r = await db.prepare("INSERT INTO customers(name,phone,balance) VALUES(?,?,?)").bind(String(c.name).trim(), c.phone || "", r2(c.balance)).run();
      if (r2(c.balance)) await db.prepare("INSERT INTO customer_moves(customer_id,ts,amount,note) VALUES(?,?,?,?)").bind(r.meta.last_row_id, now(), r2(c.balance), c.note || "Saldo inicial").run();
      n++;
    }
    return json({ ok: true, n, skipped });
  }
  if (path === "customers/move" && method === "POST") {
    const amt = r2(body.amount);
    if (!amt || !body.id) return err("Monto inválido.");
    await db.batch([
      db.prepare("INSERT INTO customer_moves(customer_id,ts,amount,note) VALUES(?,?,?,?)").bind(body.id, now(), amt, body.note || (amt < 0 ? "Pago" : "Cargo")),
      db.prepare("UPDATE customers SET balance=balance+? WHERE id=?").bind(amt, body.id),
    ]);
    return json({ ok: true });
  }
  if (path === "customers/moves") {
    const id = Number(url.searchParams.get("id"));
    return json((await db.prepare("SELECT * FROM customer_moves WHERE customer_id=? ORDER BY ts DESC LIMIT 100").bind(id).all()).results);
  }

  // --- proveedores ---
  if (path === "suppliers" && method === "GET") {
    const r = await db.prepare(`SELECT s.*,
      (SELECT COALESCE(SUM(total),0) FROM purchases p WHERE p.supplier_id=s.id AND p.ts>?) AS spent30,
      (SELECT COALESCE(SUM(total),0) FROM purchases p WHERE p.supplier_id=s.id AND p.ts>=?) AS spent_month,
      (SELECT COALESCE(SUM(total),0) FROM purchases p WHERE p.supplier_id=s.id) AS spent_total,
      (SELECT COUNT(*) FROM purchases p WHERE p.supplier_id=s.id) AS n,
      (SELECT COALESCE(SUM(MAX(p.total - ${PAID_SQL}, 0)),0) FROM purchases p WHERE p.supplier_id=s.id) AS debt,
      (SELECT MAX(ts) FROM purchases p WHERE p.supplier_id=s.id) AS last FROM suppliers s ORDER BY s.name COLLATE NOCASE`).bind(dayStart(29), monthStart()).all();
    return json(r.results.map((x) => ({ ...x, debt: r2(x.debt) })));
  }
  if (path === "suppliers" && method === "POST") {
    if (!body.name) return err("Falta el nombre.");
    if (body.id) { await db.prepare("UPDATE suppliers SET name=?, phone=?, notes=? WHERE id=?").bind(body.name, body.phone || "", body.notes || "", body.id).run(); return json({ id: body.id }); }
    const r = await db.prepare("INSERT INTO suppliers(name,phone,notes) VALUES(?,?,?)").bind(body.name, body.phone || "", body.notes || "").run();
    return json({ id: r.meta.last_row_id });
  }

  // --- compras ---
  if (path === "invoice/raw" && method === "POST") {
    // diagnóstico: corre un modelo con una instrucción dada y devuelve el texto tal cual
    const k = VISION_MODELS[body.model] ? body.model : "mistral";
    try { const out = await VISION_MODELS[k](env, body.image, String(body.prompt || "")); return json({ model: k, text: out && (out.response ?? out.result?.response ?? out) }); }
    catch (e) { return err(String(e.message || e), 502); }
  }
  if (path === "invoice/scan" && method === "POST") {
    if (!env.AI) return err("Falta conectar la IA (binding AI).", 500);
    if (!body.image || body.image.length > 6_000_000) return err("Imagen inválida o muy grande.");
    let inv;
    try { inv = await readInvoice(env, body.image, body.model, !!body.debug); }
    catch (e) { return body.debug ? json({ error: e.message, raws: e.raws || [] }, 502) : err(e.message, 502); }
    const products = (await db.prepare("SELECT id, name, barcode, cost, price, pack_size FROM products WHERE active=1").all()).results;
    const suppliers = (await db.prepare("SELECT id, name FROM suppliers").all()).results;
    const aliases = (await db.prepare("SELECT alias, supplier_id, product_id, pack FROM product_aliases ORDER BY ts DESC LIMIT 2000").all()).results;
    const soldRows = (await db.prepare("SELECT si.product_id, SUM(si.qty) q FROM sale_items si JOIN sales s ON s.id=si.sale_id WHERE s.ts>? AND si.product_id IS NOT NULL GROUP BY si.product_id").bind(now() - 90 * 86400e3).all()).results;
    const sold = {}; soldRows.forEach((r) => (sold[r.product_id] = r.q));
    const provName = cleanSupplier(inv.proveedor);
    const sup = provName ? suppliers.find((s) => norm(s.name) && (norm(provName).includes(norm(s.name)) || norm(s.name).includes(norm(provName)) || similar(s.name, provName) >= 0.8)) : null;
    const byId = {}; products.forEach((p) => (byId[p.id] = p));
    const findAlias = (desc) => {
      const n = norm(desc); if (!n) return null;
      const cand = aliases.filter((a) => byId[a.product_id]);
      const exact = cand.find((a) => a.alias === n && (!sup || a.supplier_id === sup.id)) || cand.find((a) => a.alias === n);
      if (exact) return exact;
      let best = null, bs = 0.78;
      for (const a of cand) { const sc = similar(a.alias, n) + (sup && a.supplier_id === sup.id ? 0.04 : 0); if (sc > bs) { bs = sc; best = a; } }
      return best;
    };
    const items = [];
    const bonifs = {};
    for (const it of inv.items || []) {
      const bultos = parseNum(it.cantidad, true) || 1;
      let linePrice = parseNum(it.precio ?? it.precio_unitario);
      const sub = parseNum(it.subtotal);
      if (!linePrice && sub) linePrice = sub / bultos;
      const bon = parseNum(it.bonificacion_pct);
      if (!linePrice || bon >= 99.9) continue; // displays, banderas y regalos sin costo
      if (bon > 0) bonifs[bon] = (bonifs[bon] || 0) + 1;
      // 1) lo que ya aprendió de compras anteriores, 2) por nombre (con las dos lecturas)
      let m = null, fromAlias = null;
      for (const d of [it.descripcion, it.alt_desc]) { if (!m && d) { fromAlias = findAlias(d); if (fromAlias) m = { id: fromAlias.product_id, score: 1, learned: true }; } }
      const ctx = { linePrice, sold, pack: packFromText(it.descripcion) || Math.round(Number(it.unidades_por_bulto) || 0) };
      if (!m) m = matchProduct(products, it.descripcion, it.codigo, ctx);
      if (!m && it.alt_desc) m = matchProduct(products, it.alt_desc, "", ctx);
      const prod = m ? byId[m.id] : null;
      let pack = Math.round(Number(it.unidades_por_bulto) || 0);
      if (pack > 100 || pack < 0) pack = 0;
      const fromText = packFromText(it.descripcion);
      if (fromText) pack = fromText;
      if (!pack && fromAlias && fromAlias.pack > 1) pack = fromAlias.pack;
      if (!pack && prod && prod.pack_size > 1) pack = prod.pack_size;
      let guessed = false;
      // unidades por bulto leídas de una anotación que no cierran para nada con el costo que tenías: se descartan
      if (pack > 1 && !fromText && prod && prod.cost > 0 && Math.abs(linePrice / pack / prod.cost - 1) > 0.5) pack = 0;
      if (!pack && prod) { const gp = guessPack(linePrice, prod.cost) || (it.alt_price ? guessPack(it.alt_price, prod.cost) : 0); if (gp) { pack = gp; guessed = true; } }
      if (!pack) pack = 1;
      // dos lecturas distintas del precio: si una es coherente con el costo que ya tenías y la otra no, tomá la coherente
      let alt = it.alt_price ? r2(it.alt_price) : 0;
      if (alt && prod && prod.cost > 0 && pack > 1 && !it.total_fit) {
        const e1 = Math.abs(linePrice / pack / prod.cost - 1), e2 = Math.abs(alt / pack / prod.cost - 1);
        if (e2 < 0.12 && e1 > 0.25) { const t = linePrice; linePrice = alt; alt = r2(t); }
      }
      const lineBad = sub > 0 && parseNum(it.precio) > 0 && Math.abs(bultos * linePrice - sub) > Math.max(2, sub * 0.01);
      items.push({ guessed, lineBad, printedSub: sub, alt_price: alt, raw_name: it.descripcion || "", alt_name: it.alt_desc || "", code: it.codigo || "", bultos, pack, line_cost: r2(linePrice), bonif: bon, qty: bultos * pack, unit_cost: r2(linePrice / pack), product_id: m ? m.id : null, match: m ? r2(m.score) : 0, learned: !!(m && m.learned), ambiguous: !!(m && m.ambiguous) });
    }
    const bonifTop = Object.keys(bonifs).sort((a, b) => bonifs[b] - bonifs[a])[0];
    const total = parseNum(inv.total), sumLines = r2(items.reduce((a, i) => a + i.bultos * i.line_cost, 0));
    // Si la suma de cantidad × precio da el total impreso, la bonificación ya está dentro del precio.
    const bonifIncluded = total > 0 && Math.abs(sumLines - total) / total < 0.02;
    const out = { supplier_name: provName, supplier_id: sup ? sup.id : null, date: inv.fecha || "", total, sumLines, bonif: bonifTop ? Number(bonifTop) : 0, bonifIncluded, model: inv._model, items };
    if (body.debug) out.raw = inv._raw;
    return json(out);
  }
  if (path === "purchases/check" && method === "POST") {
    const out = [];
    for (const it of body.items || []) out.push(await compareItem(db, it.product_id, body.supplier_id, Number(it.unit_cost) || 0, 0));
    return json(out);
  }
  if (path === "purchases" && method === "POST") {
    const items = (body.items || []).filter((i) => i.qty > 0);
    if (!items.length) return err("No hay renglones para guardar.");
    const supplierId = await supplierFor(db, body);
    const ts = parseDay(body.date, now());
    const total = r2(body.total || items.reduce((a, i) => a + i.qty * i.unit_cost, 0));
    const paidAmt = paidOf(body, total);
    const pr = await db.prepare("INSERT INTO purchases(supplier_id,ts,total,paid,note,paid_amount) VALUES(?,?,?,?,?,?)").bind(supplierId || null, ts, total, paidAmt >= total - 0.5 ? 1 : 0, body.note || "", paidAmt).run();
    const pid = pr.meta.last_row_id;
    const st = await purchaseItemStmts(db, pid, supplierId, ts, items);
    if (body.pay_from_cash) {
      const s = await openShift(db);
      if (s) st.push(db.prepare("INSERT INTO cash_moves(shift_id,ts,amount,note) VALUES(?,?,?,?)").bind(s.id, now(), -total, "Pago a proveedor"));
    }
    if (st.length) await db.batch(st);
    return json({ id: pid });
  }
  if (path === "purchases/update" && method === "POST") {
    const pid = Number(body.id);
    const old = await db.prepare("SELECT * FROM purchases WHERE id=?").bind(pid).first();
    if (!old) return err("No encontré esa factura.", 404);
    const items = (body.items || []).filter((i) => i.qty > 0);
    if (!items.length) return err("No hay renglones para guardar.");
    const supplierId = await supplierFor(db, body);
    const ts = parseDay(body.date, old.ts);
    const total = r2(body.total || items.reduce((a, i) => a + i.qty * i.unit_cost, 0));
    const paidAmt = paidOf(body, total);
    const st = await revertPurchaseStmts(db, pid);
    st.push(db.prepare("UPDATE purchases SET supplier_id=?, ts=?, total=?, paid=?, paid_amount=?, note=? WHERE id=?").bind(supplierId || null, ts, total, paidAmt >= total - 0.5 ? 1 : 0, paidAmt, body.note || "", pid));
    st.push(...(await purchaseItemStmts(db, pid, supplierId, ts, items)));
    await db.batch(st);
    return json({ id: pid });
  }
  if (path === "purchases/delete" && method === "POST") {
    const pid = Number(body.id);
    const st = await revertPurchaseStmts(db, pid);
    st.push(db.prepare("DELETE FROM purchases WHERE id=?").bind(pid));
    await db.batch(st);
    return json({ ok: true });
  }
  if (path === "purchases/pay" && method === "POST") {
    const p = await db.prepare(`SELECT p.*, ${PAID_SQL} AS pa, s.name AS supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?`).bind(Number(body.id)).first();
    if (!p) return err("No encontré esa factura.", 404);
    const debt = r2(p.total - p.pa);
    const amt = body.full ? debt : Math.min(debt, r2(body.amount));
    if (!(amt > 0)) return err("Esa factura ya está paga.");
    const np = r2(p.pa + amt);
    const st = [db.prepare("UPDATE purchases SET paid_amount=?, paid=? WHERE id=?").bind(np, np >= p.total - 0.5 ? 1 : 0, p.id)];
    if (body.from_cash) { const s = await openShift(db); if (!s) return err("No hay caja abierta para sacar la plata."); st.push(db.prepare("INSERT INTO cash_moves(shift_id,ts,amount,note) VALUES(?,?,?,?)").bind(s.id, now(), -amt, "Pago a proveedor" + (p.supplier ? " " + p.supplier : ""))); }
    await db.batch(st);
    return json({ ok: true, paid_amount: np });
  }
  if (path === "purchases/one" && method === "GET") {
    const id = Number(url.searchParams.get("id"));
    const p = await db.prepare(`SELECT p.*, ${PAID_SQL} AS paid_amount, s.name AS supplier FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id WHERE p.id=?`).bind(id).first();
    if (!p) return err("No encontré esa factura.", 404);
    const items = (await db.prepare("SELECT pi.*, pr.name AS product_name, pr.pack_size FROM purchase_items pi LEFT JOIN products pr ON pr.id=pi.product_id WHERE pi.purchase_id=? ORDER BY pi.id").bind(id).all()).results;
    return json({ ...p, items });
  }
  if (path === "purchases" && method === "GET") {
    const sup = url.searchParams.get("supplier");
    const q = `SELECT p.*, ${PAID_SQL} AS paid_amount, s.name AS supplier, (SELECT COUNT(*) FROM purchase_items i WHERE i.purchase_id=p.id) AS n_items FROM purchases p LEFT JOIN suppliers s ON s.id=p.supplier_id` + (sup ? " WHERE p.supplier_id=?" : "") + " ORDER BY p.ts DESC LIMIT " + (sup ? 500 : 200);
    const r = await (sup ? db.prepare(q).bind(Number(sup)) : db.prepare(q)).all();
    return json(r.results.map((x) => ({ ...x, debt: r2(Math.max(0, x.total - x.paid_amount)) })));
  }
  if (path === "prices") {
    // comparador: por producto, último costo por proveedor + referencia súper
    const pid = Number(url.searchParams.get("product"));
    if (pid) {
      const rows = (await db.prepare(`SELECT pi.supplier_id, s.name supplier, pi.unit_cost, pi.ts FROM purchase_items pi LEFT JOIN suppliers s ON s.id=pi.supplier_id
        WHERE pi.product_id=? ORDER BY pi.ts DESC LIMIT 60`).bind(pid).all()).results;
      const p = await db.prepare("SELECT * FROM products WHERE id=?").bind(pid).first();
      const ref = p && p.barcode ? await refPrice(db, p.barcode, (await getSetting(db, "region")) || "NACIONAL") : null;
      return json({ product: p, history: rows, ref });
    }
    // oportunidades: productos donde el último costo pagado supera al mejor de otro proveedor
    const r = await db.prepare(`WITH last AS (
        SELECT product_id, supplier_id, unit_cost, ts, ROW_NUMBER() OVER (PARTITION BY product_id ORDER BY ts DESC) rn FROM purchase_items WHERE product_id IS NOT NULL AND ts>?),
      best AS (SELECT product_id, supplier_id, MIN(unit_cost) unit_cost FROM purchase_items WHERE product_id IS NOT NULL AND ts>? GROUP BY product_id, supplier_id)
      SELECT p.id, p.name, l.unit_cost last_cost, ls.name last_supplier, b.unit_cost best_cost, bs.name best_supplier
      FROM last l JOIN products p ON p.id=l.product_id
      JOIN best b ON b.product_id=l.product_id AND b.supplier_id<>l.supplier_id
      LEFT JOIN suppliers ls ON ls.id=l.supplier_id LEFT JOIN suppliers bs ON bs.id=b.supplier_id
      WHERE l.rn=1 AND b.unit_cost < l.unit_cost*0.97 ORDER BY (l.unit_cost-b.unit_cost)/l.unit_cost DESC LIMIT 50`).bind(dayStart(119), dayStart(119)).all();
    return json({ opportunities: r.results });
  }

  // --- Mercado Pago: buscar un pago aprobado por el importe exacto ---
  if (path === "mp/check") {
    const tok = env.MP_ACCESS_TOKEN || (await getSetting(db, "mp_token"));
    if (!tok) return err("Falta el token de Mercado Pago (Ajustes).");
    const amount = r2(url.searchParams.get("amount")), since = Number(url.searchParams.get("since")) || now() - 15 * 60e3;
    const begin = new Date(since - 60e3).toISOString();
    const r = await fetch("https://api.mercadopago.com/v1/payments/search?sort=date_created&criteria=desc&limit=30&range=date_created&begin_date=" + encodeURIComponent(begin) + "&end_date=NOW", { headers: { authorization: "Bearer " + tok } });
    if (r.status === 401) return err("El token de Mercado Pago no es válido.", 400);
    const j = await r.json().catch(() => ({}));
    const used = new Set((await db.prepare("SELECT note FROM sales WHERE ts>=? AND method='mercadopago' AND note LIKE 'MP #%'").bind(since - 3600e3).all()).results.map((x) => x.note.slice(4).split(" ")[0]));
    const hit = (j.results || []).find((p) => p.status === "approved" && Math.abs(Number(p.transaction_amount) - amount) < 0.01 && !used.has(String(p.id)));
    return json({ paid: !!hit, id: hit ? String(hit.id) : null, payer: hit && hit.payer ? (hit.payer.first_name || hit.payer.email || "") : "" });
  }

  // --- resumen diario (WhatsApp / Telegram) ---
  if (path === "daily") return json({ text: await dailyText(db, Number(url.searchParams.get("ago")) || 0) });
  if (path === "telegram/connect" && method === "POST") {
    const tok = String(body.token || "").trim() || (await getSetting(db, "tg_token"));
    if (!/^\d+:[\w-]{20,}$/.test(tok || "")) return err("El token del bot no parece válido. Copialo entero de @BotFather.");
    const u = await (await fetch("https://api.telegram.org/bot" + tok + "/getUpdates")).json().catch(() => ({}));
    if (!u.ok) return err("Telegram rechazó el token: " + (u.description || "revisalo"));
    const last = (u.result || []).map((x) => x.message || x.edited_message).filter(Boolean).pop();
    if (!last) return err("Primero mandale cualquier mensaje a tu bot desde Telegram (por ejemplo \"hola\") y después tocá Conectar.");
    await setSetting(db, "tg_token", tok); await setSetting(db, "tg_chat", String(last.chat.id));
    await tgSend(tok, last.chat.id, "✅ Listo, " + APP_NAME + " te va a mandar acá el resumen de cada día.\n\n" + (await dailyText(db)));
    return json({ ok: true });
  }
  if (path === "telegram/test" && method === "POST") {
    const tok = await getSetting(db, "tg_token"), chat = await getSetting(db, "tg_chat");
    if (!tok || !chat) return err("Telegram no está conectado.");
    await tgSend(tok, chat, await dailyText(db));
    return json({ ok: true });
  }

  return err("No encontrado.", 404);
}

async function scheduledDaily(env) {
  const db = env.DB; if (!db) return;
  await ensureSchema(db);
  const tok = await getSetting(db, "tg_token"), chat = await getSetting(db, "tg_chat");
  if (!tok || !chat) return;
  // si corre después de medianoche (hora Argentina) manda el día anterior
  const h = new Date(Date.now() - 3 * 3600e3).getUTCHours();
  await tgSend(tok, chat, await dailyText(db, h < 6 ? 1 : 0));
}

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="110" fill="#14213d"/><path d="M128 200h256l-22 180a24 24 0 0 1-24 21H174a24 24 0 0 1-24-21z" fill="#f26b1d"/><path d="M190 200v-30a66 66 0 0 1 132 0v30" fill="none" stroke="#fff" stroke-width="28" stroke-linecap="round"/></svg>`;

const SW = `const C="mk-v4";self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(["/","/icon.svg","/icon-192.png","/apple-touch-icon.png","/manifest.webmanifest"])).catch(()=>{}))});
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method==="GET"&&u.hostname==="cdn.jsdelivr.net"){e.respondWith(caches.match(e.request).then(h=>h||fetch(e.request).then(r=>{const k=r.clone();caches.open(C).then(c=>c.put(e.request,k));return r})));return}if(e.request.method!=="GET"||u.origin!==location.origin||u.pathname.startsWith("/api/"))return;
e.respondWith(fetch(e.request).then(r=>{const k=r.clone();caches.open(C).then(c=>c.put(e.request,k));return r}).catch(()=>caches.match(e.request)))});
self.addEventListener("push",e=>{e.waitUntil(fetch("/api/tienda/push/last",{cache:"no-store"}).then(r=>r.json()).catch(()=>({})).then(m=>self.registration.showNotification(m.t||"Novedades en la tienda",{body:m.b||"Entrá a ver las promos",icon:"/icon-192.png",badge:"/icon-192.png",tag:"promo",renotify:true,data:{url:m.url||"/tienda"}})))});
self.addEventListener("notificationclick",e=>{e.notification.close();const u=(e.notification.data&&e.notification.data.url)||"/tienda";e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(l=>{for(const c of l){if(c.url.indexOf("/tienda")>=0&&"focus" in c){return c.focus().then(w=>w.navigate?w.navigate(u):w).catch(()=>clients.openWindow(u))}}return clients.openWindow(u)}))});`;

const app = {
  async scheduled(event, env, ctx) {
    brand(env);
    ctx.waitUntil(scheduledDaily(env).catch((e) => console.log("resumen diario:", e && e.message)));
  },
  async fetch(req, env) {
    brand(env);
    const url = new URL(req.url);
    try { const xr = await tx(req, env, url); if (xr) return xr;
      if (url.pathname.startsWith("/api/")) return await handleApi(req, env, url);
      if (url.pathname === "/manifest.webmanifest") return new Response(MANIFEST, { headers: { "content-type": "application/manifest+json" } });
      if (url.pathname === "/icon.svg") return new Response(ICON, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });
      const pngMap = { "/icon-192.png": PNG192, "/icon-512.png": PNG512, "/apple-touch-icon.png": PNG180, "/apple-touch-icon-precomposed.png": PNG180 };
      if (pngMap[url.pathname]) return new Response(pngMap[url.pathname], { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800" } });
      if (url.pathname === "/sw.js") return new Response(SW, { headers: { "content-type": "text/javascript", "cache-control": "no-cache" } });
      return new Response(APP_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-frame-options": "DENY" } });
    } catch (e) {
      return new Response(JSON.stringify({ error: "Error interno: " + (e && e.message) }), { status: 500, headers: { "content-type": "application/json" } });
    }
  },
};

async function tx(req, env, url) {
const p = url.pathname, db = env.DB;
const H = (b, t, c) => new Response(b, { headers: { "content-type": t, "cache-control": c || "no-cache", "x-frame-options": "DENY" } });
if (p.startsWith("/api/tienda")) {
await ensureSchema(db);
const cfg = JSON.parse((await getSetting(db, "tienda")) || "{}");
if (p.startsWith("/api/tienda/push/")) return txPush(req, db, p, url);
if (p.startsWith("/api/tienda/may/")) return txMay(req, db, p);
if (p === "/api/tienda/pedido") return txPedido(req, db, cfg); if (p === "/api/tienda") {
const r = (await db.prepare("SELECT id,name,category,price,stock,unit FROM products WHERE active=1 AND price>0 ORDER BY name COLLATE NOCASE").all()).results;
const oc = cfg.ocultos || [], cc = cfg.ocultar_cats || [];
const may = await mayCtx(req, db);
let items = r.filter((x) => !oc.includes(x.id) && !cc.includes(x.category || ""));
let promos = (await db.prepare("SELECT id,name,kind,products,qty,price FROM promos WHERE active=1 ORDER BY name COLLATE NOCASE").all()).results.map((x) => ({ ...x, products: JSON.parse(x.products || "[]") }));
// Mayorista con sesión: precios de su lista (calculados acá, nunca en el navegador) y sin promos minoristas.
if (may) { items = items.map((x) => ({ ...x, reg: x.price, price: mayPrecio(may, x) })); promos = []; }
return json({ promos, cfg, shop: (await getSetting(db, "shop_name")) || APP_NAME, wa: cfg.wa || (await getSetting(db, "owner_phone")) || "", items,
  may: may ? { nombre: may.name, lista: may.lista, minimo: may.min_total || 0 } : null });
}
if (!(await authed(req, db))) return err("Sesión vencida. Volvé a entrar.", 401);
if (p.startsWith("/api/tienda/cli")) return txCli(db, p, req); const b = await req.json().catch(() => ({}));
if (p === "/api/tienda/config") {
const s = JSON.stringify(b.cfg || 0);
if (!b.cfg || typeof b.cfg !== "object" || s.length > 200000) return err("Datos inválidos.");
await setSetting(db, "tienda", s);
return json({ ok: true });
}
if (p === "/api/tienda/foto") {
const id = parseInt(b.id) || 0, d = String(b.data || "");
if (!id || (d && (!/^data:image\/(webp|jpeg|png);base64,/.test(d) || d.length > 220000))) return err("Foto inválida o muy pesada.");
await setSetting(db, "tf_" + id, d);
return json({ ok: true });
}
return err("No encontrado", 404);
}
if (p === "/tienda" || p === "/tienda/") return H(TIENDA_HTML, "text/html; charset=utf-8");
if (p.startsWith("/tienda/f/")) {
const v = await getSetting(db, "tf_" + (parseInt(p.slice(10)) || 0));
const m = v && v.match(/^data:([^;]+);base64,(.*)$/);
if (!m) return new Response("", { status: 404 });
return H(Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)), m[1], "public, max-age=300");
}
if (p === "/tienda.webmanifest") return H(TIENDA_MANIFEST, "application/manifest+json");
if (p === "/tp.js") return H(TIENDA_JS, "text/javascript; charset=utf-8");
if (p === "/mp.js") return H(MAY_JS, "text/javascript; charset=utf-8");
if (p.startsWith("/api/") || /\.\w+$/.test(p)) return null;
return H(APP_HTML.replace("</body>", () => '<script src="/tp.js"></script><script src="/mp.js"></script>' + ARCA_PANEL + '</body>'), "text/html; charset=utf-8");
}
async function txPedido(req, db, cfg) {
  const b = await req.json().catch(() => ({}));
  const t = (v, n) => String(v == null ? "" : v).slice(0, n);
  let tel = t(b.tel, 20).replace(/\D/g, ""), nombre = t(b.nombre, 60), total = Number(b.total) || 0, detalle = Array.isArray(b.items) ? b.items.slice(0, 40) : [];
  if (!detalle.length) return err("Pedido vacío.");
  const may = await mayCtx(req, db);
  if (may) {
    // El pedido mayorista se recalcula con la lista del cliente y sale a su nombre (no a lo que escriba en el formulario).
    const ids = [...new Set(detalle.map((x) => parseInt(x.id) || 0).filter(Boolean))];
    if (!ids.length) return err("Pedido vacío.");
    const prods = new Map((await db.prepare("SELECT id,name,price FROM products WHERE active=1 AND id IN (" + ids.map(() => "?").join(",") + ")").bind(...ids).all()).results.map((x) => [x.id, x]));
    const ops = (cfg && cfg.ops) || {};
    let sub = 0;
    detalle = detalle.map((x) => {
      const pr = prods.get(parseInt(x.id) || 0), n = Math.max(0, Math.min(9999, Number(x.n) || 0));
      if (!pr || !n) return null;
      const extra = (Array.isArray(x.op) ? x.op : []).reduce((a, o) => a + opExtra(ops[pr.id], o), 0);
      const u = r2(mayPrecio(may, pr) + extra); sub += u * n;
      return { id: pr.id, n, nombre: pr.name, op: Array.isArray(x.op) ? x.op.slice(0, 10).map((o) => t(o, 60)) : [], u };
    }).filter(Boolean);
    if (!detalle.length) return err("Los productos del pedido ya no están disponibles.");
    sub = r2(sub);
    if (may.min_total > 0 && sub < may.min_total) return err("El pedido mínimo de tu lista es " + "$" + Number(may.min_total).toLocaleString("es-AR") + ". Te faltan $" + r2(may.min_total - sub).toLocaleString("es-AR") + ".");
    const env = Math.max(0, r2(b.env));
    total = r2(sub + Math.min(env, Number((cfg && cfg.envio && cfg.envio.costo) || 0)));
    nombre = t(may.name, 60); tel = t(may.phone, 20).replace(/\D/g, "");
  }
  const c = tel ? (await db.prepare("SELECT COUNT(*) c FROM tienda_pedidos WHERE tel=?").bind(tel).first()).c : 0;
  await db.prepare("INSERT INTO tienda_pedidos(ts,nombre,tel,total,detalle,pago,modo,customer_id,lista) VALUES(?,?,?,?,?,?,?,?,?)").bind(Date.now(), nombre, tel, total, t(JSON.stringify(detalle), 4000), t(b.pago, 60), t(b.modo, 200), may ? may.id : null, may ? t(may.lista, 60) : null).run();
  return json({ ok: true, n: c + 1, total, items: may ? detalle : undefined });
  }
  async function txCli(db, p, req) {
  if (p === "/api/tienda/clientes") return json((await db.prepare("SELECT p.*, c.ts AS contactado FROM tienda_pedidos p LEFT JOIN tienda_contactos c ON c.tel = p.tel ORDER BY p.ts DESC LIMIT 1000").all()).results);
  if (p === "/api/tienda/clientes/contactado") { const b = await req.json().catch(() => ({})); await db.prepare("INSERT INTO tienda_contactos(tel,ts) VALUES(?,?) ON CONFLICT(tel) DO UPDATE SET ts=excluded.ts").bind(String(b.tel || "").replace(/\D/g, "").slice(0, 20), Date.now()).run(); return json({ ok: true }); }
  return err("No encontrado", 404);
  }

// ===== Avisos push a clientes de la tienda =====
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function pushKeys(db) {
  let k = await getSetting(db, "push_vapid");
  if (k) return JSON.parse(k);
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const o = { pub: b64u(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
  await setSetting(db, "push_vapid", JSON.stringify(o));
  return o;
}
async function vapidJwt(keys, aud, sub) {
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const data = enc({ typ: "JWT", alg: "ES256" }) + "." + enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub });
  const key = await crypto.subtle.importKey("jwk", keys.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return data + "." + b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(data)));
}
async function txPush(req, db, p, url) {
  await db.prepare("CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, sub TEXT, ts INTEGER)").run();
  if (p === "/api/tienda/push/key") return json({ key: (await pushKeys(db)).pub });
  if (p === "/api/tienda/push/last") return json(JSON.parse((await getSetting(db, "push_last")) || "{}"));
  if (p === "/api/tienda/push/sub" && req.method === "POST") {
    const b = await req.json().catch(() => ({})), e = String((b.sub && b.sub.endpoint) || "");
    if (!/^https:\/\//.test(e) || e.length > 1000) return err("Suscripción inválida.");
    if (b.off) { await db.prepare("DELETE FROM push_subs WHERE endpoint=?").bind(e).run(); return json({ ok: true }); }
    await db.prepare("INSERT INTO push_subs(endpoint,sub,ts) VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET ts=excluded.ts").bind(e, JSON.stringify(b.sub).slice(0, 2000), Date.now()).run();
    return json({ ok: true });
  }
  if (!(await authed(req, db))) return err("Sesión vencida. Volvé a entrar.", 401);
  if (p === "/api/tienda/push/n") return json({ n: (await db.prepare("SELECT COUNT(*) n FROM push_subs").first()).n });
  if (p === "/api/tienda/push/send" && req.method === "POST") {
    const b = await req.json().catch(() => ({})), from = Math.max(0, parseInt(b.from) || 0), LOTE = 40;
    if (!from) {
      const t = String(b.t || "").trim().slice(0, 80), body = String(b.b || "").trim().slice(0, 240);
      if (!t) return err("Escribí un título para el aviso.");
      await setSetting(db, "push_last", JSON.stringify({ t, b: body, url: "/tienda", ts: Date.now() }));
    }
    const keys = await pushKeys(db), subs = (await db.prepare("SELECT endpoint FROM push_subs ORDER BY ts LIMIT ? OFFSET ?").bind(LOTE, from).all()).results;
    const total = (await db.prepare("SELECT COUNT(*) n FROM push_subs").first()).n, jwts = {};
    let ok = 0, malos = [];
    await Promise.all(subs.map(async (x) => {
      try {
        const aud = new URL(x.endpoint).origin;
        jwts[aud] = jwts[aud] || (await vapidJwt(keys, aud, url.origin));
        const r = await fetch(x.endpoint, { method: "POST", headers: { TTL: "86400", Urgency: "high", Authorization: "vapid t=" + jwts[aud] + ", k=" + keys.pub, "Content-Length": "0" } });
        if (r.status === 404 || r.status === 410) malos.push(x.endpoint); else if (r.ok) ok++;
      } catch (e) {}
    }));
    for (const e of malos) await db.prepare("DELETE FROM push_subs WHERE endpoint=?").bind(e).run();
    const sig = from + subs.length - malos.length;
    return json({ ok, borrados: malos.length, total, next: subs.length === LOTE ? sig : 0 });
  }
  return err("No encontrado", 404);
}

// ===== Mayoristas: listas de precios privadas con código por cliente =====
const MAY_DIAS = 30;
const digits = (v) => String(v || "").replace(/\D/g, "");
function mayPrecio(may, p) {
  const f = may.fijos && may.fijos[p.id];
  if (f != null && f > 0) return r2(f);
  return r2((Number(p.price) || 0) * (1 - (Number(may.pct) || 0) / 100));
}
function opExtra(txt, nombre) {
  for (const x of String(txt || "").split(",")) {
    const m = /^(.*?)\s*\+\s*\$?\s*(\d+(?:[.,]\d+)?)$/.exec(x.trim());
    if (m && m[1].trim() === String(nombre || "").trim()) return Number(m[2].replace(",", ".")) || 0;
  }
  return 0;
}
function cookieGet(req, k) { const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + k + "=([a-f0-9]{48})")); return m ? m[1] : ""; }
const mayCookie = (v, age) => "may=" + v + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age;
// Devuelve el cliente mayorista de la sesión, o null. Se revisa en cada pedido: si lo pausás o cambiás de lista, aplica al instante.
async function mayCtx(req, db) {
  const tk = cookieGet(req, "may"); if (!tk) return null;
  const r = await db.prepare(`SELECT c.id, c.name, c.phone, c.cuit, l.id list_id, l.name lista, l.pct, l.min_total FROM wh_sessions s
    JOIN customers c ON c.id=s.customer_id JOIN price_lists l ON l.id=c.wh_list
    WHERE s.token=? AND s.ts>? AND c.wh_active=1 AND l.active=1`).bind(tk, Date.now() - MAY_DIAS * 86400e3).first();
  if (!r) return null;
  r.fijos = {};
  for (const x of (await db.prepare("SELECT product_id, price FROM price_list_items WHERE list_id=?").bind(r.list_id).all()).results) r.fijos[x.product_id] = x.price;
  return r;
}
function mayCodigo(name) {
  const base = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 14).replace(/-$/, "") || "CLIENTE";
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", a = new Uint8Array(4); crypto.getRandomValues(a);
  return base + "-" + [...a].map((x) => A[x % A.length]).join("");
}
async function txMay(req, db, p) {
  const b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  // --- públicos (tienda) ---
  if (p === "/api/tienda/may/login") {
    const ip = req.headers.get("cf-connecting-ip") || "x", t0 = Date.now() - 15 * 60e3;
    await db.prepare("DELETE FROM wh_fails WHERE ts<?").bind(t0).run();
    if ((await db.prepare("SELECT COUNT(*) n FROM wh_fails WHERE ip=?").bind(ip).first()).n >= 8) return err("Demasiados intentos. Probá de nuevo en 15 minutos.", 429);
    const code = String(b.code || "").trim().toUpperCase().slice(0, 40), dato = digits(b.dato).slice(0, 20);
    const c = code && dato.length >= 6 ? await db.prepare("SELECT c.id, c.phone, c.cuit FROM customers c JOIN price_lists l ON l.id=c.wh_list WHERE c.wh_code=? AND c.wh_active=1 AND l.active=1").bind(code).first() : null;
    // Tiene que coincidir con el teléfono o el CUIT cargados en la ficha del cliente. Del teléfono se comparan los últimos
    // 6 dígitos para aceptar cualquier forma de escribirlo (+54 9, 0351, con o sin 15).
    const tel = digits(c && c.phone), cuit = digits(c && c.cuit);
    const ok = c && ((tel.length >= 8 && dato.length >= 8 && dato.slice(-6) === tel.slice(-6)) || (cuit.length === 11 && dato === cuit));
    if (!ok) { await db.prepare("INSERT INTO wh_fails(ip,ts) VALUES(?,?)").bind(ip, Date.now()).run(); return err("El código o el dato no coinciden con un cliente mayorista registrado."); }
    const tk = randToken();
    await db.prepare("DELETE FROM wh_sessions WHERE ts<?").bind(Date.now() - MAY_DIAS * 86400e3).run();
    await db.prepare("INSERT INTO wh_sessions(token,customer_id,ts) VALUES(?,?,?)").bind(tk, c.id, Date.now()).run();
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json", "cache-control": "no-store", "set-cookie": mayCookie(tk, MAY_DIAS * 86400) } });
  }
  if (p === "/api/tienda/may/salir") {
    const tk = cookieGet(req, "may"); if (tk) await db.prepare("DELETE FROM wh_sessions WHERE token=?").bind(tk).run();
    return new Response('{"ok":true}', { headers: { "content-type": "application/json", "set-cookie": mayCookie("", 0) } });
  }
  // --- panel ---
  if (!(await authed(req, db))) return err("Sesión vencida. Volvé a entrar.", 401);
  if (p === "/api/tienda/may/data") {
    const lists = (await db.prepare("SELECT l.*, (SELECT COUNT(*) FROM price_list_items i WHERE i.list_id=l.id) fijos, (SELECT COUNT(*) FROM customers c WHERE c.wh_list=l.id AND c.wh_active=1) clientes FROM price_lists l ORDER BY l.id").all()).results;
    const clientes = (await db.prepare("SELECT id,name,phone,cuit,wh_code,wh_list,wh_active FROM customers ORDER BY (wh_code IS NULL), name COLLATE NOCASE").all()).results;
    const pedidos = (await db.prepare("SELECT id,ts,nombre,total,lista,detalle FROM tienda_pedidos WHERE customer_id IS NOT NULL ORDER BY ts DESC LIMIT 50").all()).results;
    return json({ lists, clientes, pedidos });
  }
  if (p === "/api/tienda/may/lista/precios") return json((await db.prepare("SELECT product_id, price FROM price_list_items WHERE list_id=?").bind(parseInt(new URL(req.url).searchParams.get("id")) || 0).all()).results);
  if (req.method !== "POST") return err("No encontrado", 404);
  if (p === "/api/tienda/may/lista") {
    const name = String(b.name || "").trim().slice(0, 40), pct = Math.max(0, Math.min(90, Number(b.pct) || 0)), min = Math.max(0, r2(b.min_total)), act = b.active === false ? 0 : 1;
    if (!name) return err("Poné un nombre para la lista.");
    if (b.id) { await db.prepare("UPDATE price_lists SET name=?, pct=?, min_total=?, active=? WHERE id=?").bind(name, pct, min, act, b.id).run(); return json({ id: b.id }); }
    if ((await db.prepare("SELECT COUNT(*) n FROM price_lists").first()).n >= 20) return err("Máximo 20 listas.");
    const r = await db.prepare("INSERT INTO price_lists(name,pct,min_total,active) VALUES(?,?,?,?)").bind(name, pct, min, act).run();
    return json({ id: r.meta.last_row_id });
  }
  if (p === "/api/tienda/may/lista/borrar") {
    const id = parseInt(b.id) || 0;
    if ((await db.prepare("SELECT COUNT(*) n FROM customers WHERE wh_list=?").bind(id).first()).n) return err("Hay clientes en esta lista. Pasalos a otra antes de borrarla.");
    await db.batch([db.prepare("DELETE FROM price_list_items WHERE list_id=?").bind(id), db.prepare("DELETE FROM price_lists WHERE id=?").bind(id)]);
    return json({ ok: true });
  }
  if (p === "/api/tienda/may/lista/precio") {
    const lid = parseInt(b.list_id) || 0, pid = parseInt(b.product_id) || 0, pr = r2(b.price);
    if (!lid || !pid) return err("Datos inválidos.");
    if (pr > 0) await db.prepare("INSERT INTO price_list_items(list_id,product_id,price) VALUES(?,?,?) ON CONFLICT(list_id,product_id) DO UPDATE SET price=excluded.price").bind(lid, pid, pr).run();
    else await db.prepare("DELETE FROM price_list_items WHERE list_id=? AND product_id=?").bind(lid, pid).run();
    return json({ ok: true });
  }
  if (p === "/api/tienda/may/cliente") {
    let id = parseInt(b.id) || 0;
    const cuit = digits(b.cuit).slice(0, 11), list = parseInt(b.wh_list) || null, act = b.wh_active ? 1 : 0;
    if (cuit && cuit.length !== 11) return err("El CUIT tiene que tener 11 números.");
    if (!id) {
      const name = String(b.name || "").trim().slice(0, 60); if (!name) return err("Falta el nombre.");
      id = (await db.prepare("INSERT INTO customers(name,phone,balance) VALUES(?,?,0)").bind(name, String(b.phone || "").slice(0, 30)).run()).meta.last_row_id;
    } else if (b.phone != null) await db.prepare("UPDATE customers SET phone=? WHERE id=?").bind(String(b.phone).slice(0, 30), id).run();
    const c = await db.prepare("SELECT name, phone, wh_code FROM customers WHERE id=?").bind(id).first();
    if (!c) return err("Cliente no encontrado.", 404);
    if (act && !list) return err("Elegí una lista de precios.");
    if (act && digits(c.phone).length < 8 && !cuit) return err("Para darle acceso, el cliente tiene que tener teléfono o CUIT cargado: es lo que se le pide junto con el código.");
    let code = c.wh_code;
    if (!code || b.regen) { code = mayCodigo(c.name); await db.prepare("DELETE FROM wh_sessions WHERE customer_id=?").bind(id).run(); }
    if (!act) await db.prepare("DELETE FROM wh_sessions WHERE customer_id=?").bind(id).run();
    await db.prepare("UPDATE customers SET cuit=?, wh_list=?, wh_active=?, wh_code=? WHERE id=?").bind(cuit || null, list, act, code, id).run();
    return json({ id, code });
  }
  return err("No encontrado", 404);
}

// ===== Modo demo (DEMO = "1") =====
// Cada visitante tiene su propia base (un Durable Object con SQLite), así siempre arranca de cero
// y nadie ve los datos de otro. La base se borra sola tras DEMO_TTL_H horas sin uso.
const DEMO_TTL_H = 6;
class DemoStmt {
  constructor(db, q, args = []) { this.db = db; this.q = q; this.args = args; }
  bind(...a) { return new DemoStmt(this.db, this.q, a); }
  _cur() { return this.db.sql.exec(this.q, ...this.args.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v))); }
  _all() { const c = this._cur(); const results = c.toArray(); return { results, success: true, meta: { changes: c.rowsWritten, rows_written: c.rowsWritten, last_row_id: this.db.lastId() } }; }
  async all() { return this._all(); }
  async run() { return this._all(); }
  async first(col) { const r = this._cur().toArray()[0]; return r ? (col ? r[col] : r) : null; }
  async raw() { return this._cur().raw().toArray(); }
}
class DemoDB {
  constructor(storage) { this.storage = storage; this.sql = storage.sql; this.isDemo = true; }
  lastId() { return this.sql.exec("SELECT last_insert_rowid() AS id").one().id; }
  prepare(q) { return new DemoStmt(this, q); }
  async batch(stmts) { return this.storage.transactionSync(() => stmts.map((s) => s._all())); }
  async exec(q) { for (const x of String(q).split(";").map((t) => t.trim()).filter(Boolean)) this.sql.exec(x); return { count: 1 }; }
}
export class DemoSession {
  constructor(ctx, env) { this.ctx = ctx; this.env = { ...env, DB: new DemoDB(ctx.storage) }; }
  async fetch(req) {
    await this.ctx.storage.setAlarm(Date.now() + DEMO_TTL_H * 3600e3);
    return app.fetch(req, this.env);
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
export default {
  async scheduled(event, env, ctx) { if (env.DEMO !== "1") return app.scheduled(event, env, ctx); },
  async fetch(req, env) {
    if (env.DEMO !== "1" || !env.DEMO_SESSION) return app.fetch(req, env);
    const url = new URL(req.url);
    if (url.pathname === "/demo/nueva") return new Response(null, { status: 302, headers: { location: "/", "set-cookie": "demo_id=; Path=/; Max-Age=0; Secure; SameSite=Lax" } });
    const m = /(?:^|;\s*)demo_id=([a-f0-9]{48})/.exec(req.headers.get("cookie") || "");
    const id = m ? m[1] : randToken();
    const res = await env.DEMO_SESSION.get(env.DEMO_SESSION.idFromName(id)).fetch(req);
    if (m) return res;
    const out = new Response(res.body, res);
    out.headers.append("set-cookie", `demo_id=${id}; Path=/; Max-Age=${DEMO_TTL_H * 3600}; HttpOnly; Secure; SameSite=Lax`);
    return out;
  },
};
