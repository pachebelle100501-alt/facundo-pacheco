// Facturación electrónica ARCA (ex AFIP): WSAA (login con certificado) + WSFEv1 (CAE).
// El certificado y la clave privada de cada cliente van como secretos del Worker
// (ARCA_CERT y ARCA_KEY), nunca en el repo ni en la base. ARCA_ENV = "produccion" para
// emitir de verdad; cualquier otro valor (o vacío) usa homologación (pruebas).
import qrcode from "qrcode-generator";

const URLS = {
  homo: { wsaa: "https://wsaahomo.afip.gov.ar/ws/services/LoginCms", wsfe: "https://wswhomo.afip.gov.ar/wsfev1/service.asmx" },
  prod: { wsaa: "https://wsaa.afip.gov.ar/ws/services/LoginCms", wsfe: "https://servicios1.afip.gov.ar/wsfev1/service.asmx" },
};
export const arcaEnv = (env) => (String(env.ARCA_ENV || "").toLowerCase() === "produccion" ? "prod" : "homo");

// Tipos de comprobante y su nota de crédito
export const TIPOS = { 1: "Factura A", 6: "Factura B", 11: "Factura C", 3: "Nota de crédito A", 8: "Nota de crédito B", 13: "Nota de crédito C" };
export const LETRA = { 1: "A", 3: "A", 6: "B", 8: "B", 11: "C", 13: "C" };
const NC_DE = { 1: 3, 6: 8, 11: 13 };
// Condición frente al IVA del receptor (RG 5616, obligatoria)
export const COND_RECEPTOR = { 1: "IVA Responsable Inscripto", 4: "IVA Sujeto Exento", 5: "Consumidor Final", 6: "Responsable Monotributo", 13: "Monotributista Social", 15: "IVA No Alcanzado", 16: "Monotributo Trabajador Independiente Promovido" };
// Alícuotas de IVA: id ARCA -> %
const ALICUOTAS = { 3: 0, 4: 10.5, 5: 21, 6: 27, 8: 5, 9: 2.5 };
const DOC = { 80: "CUIT", 86: "CUIL", 96: "DNI", 99: "Consumidor final" };

// ---------- DER / ASN.1 mínimo para armar el CMS firmado ----------
const te = new TextEncoder();
function cat(...arrs) { const n = arrs.reduce((a, x) => a + x.length, 0), o = new Uint8Array(n); let i = 0; for (const x of arrs) { o.set(x, i); i += x.length; } return o; }
function len(n) { if (n < 128) return Uint8Array.of(n); const b = []; while (n) { b.unshift(n & 255); n >>= 8; } return Uint8Array.of(0x80 | b.length, ...b); }
const tlv = (tag, ...c) => { const v = cat(...c); return cat(Uint8Array.of(tag), len(v.length), v); };
const SEQ = (...c) => tlv(0x30, ...c), SET = (...c) => tlv(0x31, ...c), OCT = (b) => tlv(0x04, b), NULL = Uint8Array.of(5, 0);
const INT = (n) => tlv(0x02, Uint8Array.of(n));
function OID(s) {
  const p = s.split(".").map(Number), out = [40 * p[0] + p[1]];
  for (const v of p.slice(2)) { const b = [v & 127]; let x = v >> 7; while (x) { b.unshift((x & 127) | 128); x >>= 7; } out.push(...b); }
  return tlv(0x06, Uint8Array.from(out));
}
function readTLV(b, i) { // -> {tag, start (contenido), end, hdr (inicio)}
  const tag = b[i]; let l = b[i + 1], p = i + 2;
  if (l & 0x80) { const k = l & 127; l = 0; for (let j = 0; j < k; j++) l = l * 256 + b[p + j]; p += k; }
  return { tag, hdr: i, start: p, end: p + l };
}
function children(b, node) { const out = []; let i = node.start; while (i < node.end) { const c = readTLV(b, i); out.push(c); i = c.end; } return out; }
function pemToDer(pem, label) {
  const m = new RegExp("-----BEGIN " + label + "-----([\\s\\S]+?)-----END " + label + "-----").exec(String(pem || ""));
  if (!m) return null;
  return Uint8Array.from(atob(m[1].replace(/\s+/g, "")), (c) => c.charCodeAt(0));
}
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };

async function importKey(keyPem) {
  let pk8 = pemToDer(keyPem, "PRIVATE KEY");
  if (!pk8) { // PKCS#1 (openssl genrsa) -> envolver en PKCS#8
    const p1 = pemToDer(keyPem, "RSA PRIVATE KEY");
    if (!p1) throw new Error("La clave privada (ARCA_KEY) no tiene un formato válido.");
    pk8 = SEQ(INT(0), SEQ(OID("1.2.840.113549.1.1.1"), NULL), OCT(p1));
  }
  return crypto.subtle.importKey("pkcs8", pk8, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

// Firma PKCS#7/CMS (SignedData con el contenido adentro), como pide el WSAA.
export async function signCMS(content, certPem, keyPem) {
  const cert = pemToDer(certPem, "CERTIFICATE");
  if (!cert) throw new Error("El certificado (ARCA_CERT) no tiene un formato válido.");
  const tbs = children(cert, readTLV(cert, 0))[0];
  let f = children(cert, tbs); if (f[0].tag === 0xa0) f = f.slice(1); // saltear [0] version
  const serial = cert.slice(f[0].hdr, f[0].end), issuer = cert.slice(f[2].hdr, f[2].end);
  const data = te.encode(content);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const utc = `${z(d.getUTCFullYear() % 100)}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}Z`;
  const attrs = [
    SEQ(OID("1.2.840.113549.1.9.3"), SET(OID("1.2.840.113549.1.7.1"))),
    SEQ(OID("1.2.840.113549.1.9.5"), SET(tlv(0x17, te.encode(utc)))),
    SEQ(OID("1.2.840.113549.1.9.4"), SET(OCT(digest))),
  ].sort((a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; });
  const attrsBody = cat(...attrs);
  const key = await importKey(keyPem);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, tlv(0x31, attrsBody)));
  const sha256 = SEQ(OID("2.16.840.1.101.3.4.2.1"), NULL);
  const signerInfo = SEQ(INT(1), SEQ(issuer, serial), sha256, tlv(0xa0, attrsBody), SEQ(OID("1.2.840.113549.1.1.1"), NULL), OCT(sig));
  const signedData = SEQ(INT(1), SET(sha256), SEQ(OID("1.2.840.113549.1.7.1"), tlv(0xa0, OCT(data))), tlv(0xa0, cert), SET(signerInfo));
  return b64(SEQ(OID("1.2.840.113549.1.7.2"), tlv(0xa0, signedData)));
}

// ---------- utilidades XML/SOAP ----------
const xesc = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]);
const unesc = (s) => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#xD;|&#13;/g, "").replace(/&amp;/g, "&");
export const tag = (xml, name) => { const m = new RegExp("<(?:\\w+:)?" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?" + name + ">").exec(xml); return m ? m[1] : null; };
const tags = (xml, name) => [...String(xml || "").matchAll(new RegExp("<(?:\\w+:)?" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?" + name + ">", "g"))].map((m) => m[1]);
const el = (name, v) => `<${name}>${xesc(v)}</${name}>`;

async function soap(url, action, body, timeoutMs = 25000) {
  const env = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;
  let r;
  try {
    r = await fetch(url, { method: "POST", headers: { "content-type": "text/xml; charset=utf-8", soapaction: `"${action}"` }, body: env, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const x = new Error("No hay conexión con ARCA (" + (e && e.message) + "). Probá de nuevo en unos minutos."); x.net = true; throw x;
  }
  const txt = await r.text();
  const fault = tag(txt, "faultstring");
  if (fault) throw new Error("ARCA: " + unesc(fault).trim());
  if (!r.ok) { const x = new Error("ARCA respondió " + r.status + ". Probá de nuevo en unos minutos."); x.net = r.status >= 500; throw x; }
  return txt;
}

// Hora argentina en ISO con -03:00
function isoAR(ms) { return new Date(ms - 3 * 3600e3).toISOString().slice(0, 19) + "-03:00"; }
export function hoyAR(ms = Date.now()) { return new Date(ms - 3 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ""); }

// ---------- WSAA: ticket de acceso (dura 12 h, se guarda en la base) ----------
async function ticket(env, db, getSetting, setSetting, force) {
  const amb = arcaEnv(env);
  const cached = JSON.parse((await getSetting(db, "arca_ta_" + amb)) || "null");
  if (!force && cached && cached.exp - Date.now() > 10 * 60e3) return cached;
  if (!env.ARCA_CERT || !env.ARCA_KEY) throw new Error("Falta cargar el certificado de ARCA en esta app (secretos ARCA_CERT y ARCA_KEY).");
  const t = Date.now();
  const tra = `<?xml version="1.0" encoding="UTF-8"?><loginTicketRequest version="1.0"><header><uniqueId>${Math.floor(t / 1000)}</uniqueId><generationTime>${isoAR(t - 10 * 60e3)}</generationTime><expirationTime>${isoAR(t + 10 * 60e3)}</expirationTime></header><service>wsfe</service></loginTicketRequest>`;
  const cms = await signCMS(tra, env.ARCA_CERT, env.ARCA_KEY);
  let xml;
  try {
    xml = await soap(URLS[amb].wsaa, "", `<loginCms xmlns="http://wsaa.view.sua.dvadac.desein.afip.gov"><in0>${cms}</in0></loginCms>`);
  } catch (e) {
    if (/alreadyAuthenticated|ya posee un TA/i.test(e.message) && cached && cached.exp > Date.now()) return cached;
    if (/alreadyAuthenticated|ya posee un TA/i.test(e.message)) throw new Error("ARCA ya entregó un permiso hace poco y no lo tenemos guardado. Esperá unos minutos (hasta 12 h en el peor caso) y probá de nuevo.");
    if (/cms\.cert|certificado/i.test(e.message)) throw new Error("ARCA rechazó el certificado: " + e.message.replace(/^ARCA: /, "") + ". Revisá que sea del ambiente correcto (" + (amb === "prod" ? "producción" : "homologación") + ") y que no esté vencido.");
    throw e;
  }
  const ta = unesc(tag(xml, "loginCmsReturn") || "");
  const token = tag(ta, "token"), sign = tag(ta, "sign"), exp = Date.parse(tag(ta, "expirationTime") || "");
  if (!token || !sign) throw new Error("ARCA no devolvió el permiso de acceso.");
  const out = { token, sign, exp: exp || t + 11 * 3600e3 };
  await setSetting(db, "arca_ta_" + amb, JSON.stringify(out));
  return out;
}

// ---------- WSFEv1 ----------
const NS = "http://ar.gov.afip.dif.FEV1/";
async function wsfe(ctx, method, inner) {
  const { env, db, cfg, getSetting, setSetting } = ctx;
  const call = async (force) => {
    const ta = await ticket(env, db, getSetting, setSetting, force);
    const xml = await soap(URLS[arcaEnv(env)].wsfe, NS + method, `<${method} xmlns="${NS}"><Auth>${el("Token", ta.token)}${el("Sign", ta.sign)}${el("Cuit", cfg.cuit)}</Auth>${inner}</${method}>`);
    return tag(xml, method + "Result") || "";
  };
  let res = await call(false);
  const errs = arcaErrors(res);
  // token vencido o inválido -> pedir otro una vez
  if (errs.some((e) => /^(600|601|602)$/.test(e.code))) res = await call(true);
  return res;
}
export function arcaErrors(xml) {
  return tags(tag(xml, "Errors") || "", "Err").map((e) => ({ code: (tag(e, "Code") || "").trim(), msg: unesc(tag(e, "Msg") || "").trim() }));
}
function arcaObs(xml) { return tags(tag(xml, "Observaciones") || "", "Obs").map((e) => ({ code: (tag(e, "Code") || "").trim(), msg: unesc(tag(e, "Msg") || "").trim() })); }
const errText = (l) => l.map((e) => `${e.msg} (código ${e.code})`).join(" · ");

export async function ultimoAutorizado(ctx, ptoVta, tipo) {
  const r = await wsfe(ctx, "FECompUltimoAutorizado", el("PtoVta", ptoVta) + el("CbteTipo", tipo));
  const e = arcaErrors(r); if (e.length) throw new Error("ARCA: " + errText(e));
  return Number(tag(r, "CbteNro") || 0);
}
export async function consultar(ctx, ptoVta, tipo, nro) {
  const r = await wsfe(ctx, "FECompConsultar", `<FeCompConsReq>${el("CbteTipo", tipo)}${el("CbteNro", nro)}${el("PtoVta", ptoVta)}</FeCompConsReq>`);
  const e = arcaErrors(r);
  if (e.some((x) => x.code === "602")) return null; // no existe
  if (e.length) throw new Error("ARCA: " + errText(e));
  const cae = tag(r, "CodAutorizacion");
  return cae ? { cae: cae.trim(), cae_vto: (tag(r, "FchVto") || "").trim(), total: Number(tag(r, "ImpTotal") || 0), fecha: (tag(r, "CbteFch") || "").trim() } : null;
}
export async function dummy(env) {
  const xml = await soap(URLS[arcaEnv(env)].wsfe, NS + "FEDummy", `<FEDummy xmlns="${NS}"/>`, 15000);
  return { app: tag(xml, "AppServer"), db: tag(xml, "DbServer"), auth: tag(xml, "AuthServer") };
}
export async function puntosDeVenta(ctx) {
  const r = await wsfe(ctx, "FEParamGetPtosVenta", "");
  const e = arcaErrors(r).filter((x) => x.code !== "602"); if (e.length) throw new Error("ARCA: " + errText(e));
  return tags(tag(r, "ResultGet") || "", "PtoVenta").map((p) => ({ nro: Number(tag(p, "Nro")), tipo: tag(p, "EmisionTipo"), baja: tag(p, "Bloqueado") === "S" || (tag(p, "FchBaja") || "NULL") !== "NULL" }));
}

// Calcula importes. Los precios de venta ya incluyen IVA.
export function importes(tipo, total, alicId) {
  total = Math.round(total * 100) / 100;
  if (LETRA[tipo] === "C") return { total, neto: total, iva: 0, alic: null };
  const pct = ALICUOTAS[alicId] ?? 21;
  const neto = Math.round((total / (1 + pct / 100)) * 100) / 100;
  return { total, neto, iva: Math.round((total - neto) * 100) / 100, alic: { id: alicId in ALICUOTAS ? alicId : 5, pct } };
}

// Arma el detalle del comprobante en el orden que pide el WSDL.
export function detalleXML(f, asoc) {
  const im = importes(f.tipo, f.total, f.alic_id);
  let x = el("Concepto", 1) + el("DocTipo", f.doc_tipo) + el("DocNro", f.doc_nro) + el("CbteDesde", f.numero) + el("CbteHasta", f.numero) + el("CbteFch", f.fecha) +
    el("ImpTotal", im.total.toFixed(2)) + el("ImpTotConc", "0") + el("ImpNeto", im.neto.toFixed(2)) + el("ImpOpEx", "0") + el("ImpTrib", "0") + el("ImpIVA", im.iva.toFixed(2)) +
    el("MonId", "PES") + el("MonCotiz", "1") + el("CondicionIVAReceptorId", f.cond_receptor);
  if (asoc) x += `<CbtesAsoc><CbteAsoc>${el("Tipo", asoc.tipo)}${el("PtoVta", asoc.pto_vta)}${el("Nro", asoc.numero)}${el("Cuit", asoc.cuit)}${el("CbteFch", asoc.fecha)}</CbteAsoc></CbtesAsoc>`;
  if (im.alic) x += `<Iva><AlicIva>${el("Id", im.alic.id)}${el("BaseImp", im.neto.toFixed(2))}${el("Importe", im.iva.toFixed(2))}</AlicIva></Iva>`;
  return `<FeCAEReq><FeCabReq>${el("CantReg", 1)}${el("PtoVta", f.pto_vta)}${el("CbteTipo", f.tipo)}</FeCabReq><FeDetReq><FECAEDetRequest>${x}</FECAEDetRequest></FeDetReq></FeCAEReq>`;
}

export async function solicitarCAE(ctx, f, asoc) {
  const r = await wsfe(ctx, "FECAESolicitar", detalleXML(f, asoc));
  const det = tag(r, "FECAEDetResponse") || "";
  const res = (tag(det, "Resultado") || tag(r, "Resultado") || "").trim();
  const errs = arcaErrors(r), obs = arcaObs(det);
  if (res === "A") return { ok: true, cae: (tag(det, "CAE") || "").trim(), cae_vto: (tag(det, "CAEFchVto") || "").trim(), obs: errText(obs) };
  return { ok: false, msg: errText(errs.concat(obs)) || "ARCA rechazó el comprobante.", codes: errs.concat(obs).map((e) => e.code) };
}

// ---------- QR (RG 4892) ----------
export function qrURL(f, cuitEmisor) {
  const fch = String(f.fecha); // yyyymmdd
  const data = { ver: 1, fecha: `${fch.slice(0, 4)}-${fch.slice(4, 6)}-${fch.slice(6, 8)}`, cuit: Number(cuitEmisor), ptoVta: Number(f.pto_vta), tipoCmp: Number(f.tipo), nroCmp: Number(f.numero), importe: Number(f.total), moneda: "PES", ctz: 1, tipoDocRec: Number(f.doc_tipo), nroDocRec: Number(f.doc_nro), tipoCodAut: "E", codAut: Number(f.cae) };
  return "https://www.afip.gob.ar/fe/qr/?p=" + btoa(JSON.stringify(data));
}
export function qrSVG(text) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true });
}

// ---------- validaciones ----------
export function cuitValido(c) {
  const s = String(c || "").replace(/\D/g, "");
  if (s.length !== 11) return false;
  const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let t = 0; for (let i = 0; i < 10; i++) t += Number(s[i]) * w[i];
  let d = 11 - (t % 11); if (d === 11) d = 0; if (d === 10) d = 9;
  return d === Number(s[10]);
}
// Qué tipo de factura corresponde
export function tipoPara(condEmisor, condReceptor) {
  if (condEmisor !== "ri") return 11; // monotributo / exento -> C
  return [1, 6, 13, 16].includes(Number(condReceptor)) ? 1 : 6;
}

// ---------- API: /api/arca/... ----------
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS facturas (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, sale_id INTEGER, tipo INTEGER, pto_vta INTEGER, numero INTEGER, fecha TEXT, doc_tipo INTEGER, doc_nro TEXT, receptor TEXT, cond_receptor INTEGER, total REAL, neto REAL, iva REAL, alic_id INTEGER, cae TEXT, cae_vto TEXT, estado TEXT, ambiente TEXT, items TEXT, asoc_id INTEGER, obs TEXT)",
  "CREATE INDEX IF NOT EXISTS facturas_sale ON facturas(sale_id)",
];
let schemaOk = false;
async function schema(db) { if (schemaOk) return; for (const q of SCHEMA) { try { await db.prepare(q).run(); } catch (e) {} } schemaOk = true; }

export async function handleArca(path, method, body, db, env, url, h) {
  if (!path.startsWith("arca")) return null;
  const { json, err, getSetting, setSetting } = h;
  await schema(db);
  const cfg = JSON.parse((await getSetting(db, "arca")) || "{}");
  const amb = arcaEnv(env);
  const ctx = { env, db, cfg, getSetting, setSetting };
  const listo = () => {
    if (!env.ARCA_CERT || !env.ARCA_KEY) return "Falta cargar el certificado de ARCA en esta app. Pedíselo a quien te instaló el sistema.";
    if (!cuitValido(cfg.cuit)) return "Cargá tu CUIT en Facturas → Datos fiscales.";
    if (!(Number(cfg.pto_vta) > 0)) return "Cargá el punto de venta (el que diste de alta en ARCA para factura electrónica por web service).";
    return null;
  };

  if (path === "arca/config" && method === "GET") {
    return json({ ...cfg, ambiente: amb, cert: !!(env.ARCA_CERT && env.ARCA_KEY), listo: !listo(), falta: listo() });
  }
  if (path === "arca/config" && method === "POST") {
    const c = {
      cuit: String(body.cuit || "").replace(/\D/g, "").slice(0, 11), razon: String(body.razon || "").slice(0, 120), domicilio: String(body.domicilio || "").slice(0, 160),
      cond: body.cond === "ri" ? "ri" : body.cond === "exento" ? "exento" : "mono", pto_vta: Math.max(0, Math.min(99998, Number(body.pto_vta) || 0)),
      iibb: String(body.iibb || "").slice(0, 30), inicio: String(body.inicio || "").slice(0, 10), alic_id: ALICUOTAS[Number(body.alic_id)] !== undefined ? Number(body.alic_id) : 5,
      auto: !!body.auto,
    };
    if (c.cuit && !cuitValido(c.cuit)) return err("El CUIT no es válido. Revisá los 11 números.");
    await setSetting(db, "arca", JSON.stringify(c));
    return json({ ok: true });
  }
  if (path === "arca/probar" && method === "POST") {
    const out = { ambiente: amb };
    try { out.servidor = await dummy(env); } catch (e) { return err(e.message, 502); }
    const f = listo(); if (f) return json({ ...out, ok: false, msg: f });
    try {
      out.puntos = await puntosDeVenta(ctx);
      out.ultimo = await ultimoAutorizado(ctx, cfg.pto_vta, tipoPara(cfg.cond, 5));
      return json({ ...out, ok: true });
    } catch (e) { return json({ ...out, ok: false, msg: e.message }); }
  }
  if (path === "arca/facturas" && method === "GET") {
    const sale = Number(url.searchParams.get("sale"));
    const q = sale ? db.prepare("SELECT * FROM facturas WHERE sale_id=? ORDER BY id DESC").bind(sale) : db.prepare("SELECT * FROM facturas WHERE ts>=? ORDER BY id DESC LIMIT 300").bind(Number(url.searchParams.get("from")) || 0);
    return json((await q.all()).results.map((f) => ({ ...f, nombre: TIPOS[f.tipo], letra: LETRA[f.tipo] })));
  }
  if (path === "arca/factura" && method === "GET") {
    const f = await db.prepare("SELECT * FROM facturas WHERE id=?").bind(Number(url.searchParams.get("id"))).first();
    if (!f) return err("No encontré esa factura.", 404);
    const asoc = f.asoc_id ? await db.prepare("SELECT tipo, pto_vta, numero FROM facturas WHERE id=?").bind(f.asoc_id).first() : null;
    const qr = f.cae ? qrURL(f, cfg.cuit) : null;
    return json({ factura: { ...f, nombre: TIPOS[f.tipo], letra: LETRA[f.tipo], items: JSON.parse(f.items || "[]"), doc: DOC[f.doc_tipo] || "Doc.", cond: COND_RECEPTOR[f.cond_receptor] || "", ...importes(f.tipo, f.total, f.alic_id) },
      asoc: asoc ? { ...asoc, nombre: TIPOS[asoc.tipo] } : null, emisor: { ...cfg, shop: (await getSetting(db, "shop_name")) || "" }, ambiente: f.ambiente, qr_url: qr, qr_svg: qr ? qrSVG(qr) : null });
  }

  // Emitir factura (de una venta o por un monto) o nota de crédito (anular una factura)
  if ((path === "arca/emitir" || path === "arca/reintentar") && method === "POST") {
    const falta = listo(); if (falta) return err(falta);
    let f, asoc = null;
    if (path === "arca/reintentar") {
      f = await db.prepare("SELECT * FROM facturas WHERE id=? AND estado!='autorizada'").bind(Number(body.id)).first();
      if (!f) return err("Esa factura ya está autorizada o no existe.");
      if (f.ambiente !== amb) return err("Esa factura quedó de otro ambiente de ARCA.");
      if (f.asoc_id) asoc = { ...(await db.prepare("SELECT * FROM facturas WHERE id=?").bind(f.asoc_id).first()), cuit: cfg.cuit };
      // ¿ya la había autorizado ARCA y se cortó la respuesta?
      if (f.numero) {
        try {
          const ya = await consultar(ctx, f.pto_vta, f.tipo, f.numero);
          if (ya && Math.abs(ya.total - f.total) < 0.01) {
            await db.prepare("UPDATE facturas SET cae=?, cae_vto=?, fecha=?, estado='autorizada', obs='' WHERE id=?").bind(ya.cae, ya.cae_vto, ya.fecha, f.id).run();
            return json({ ok: true, id: f.id });
          }
        } catch (e) { if (e.net) return err(e.message, 502); }
      }
    } else if (body.anular) {
      const orig = await db.prepare("SELECT * FROM facturas WHERE id=? AND estado='autorizada'").bind(Number(body.anular)).first();
      if (!orig || !NC_DE[orig.tipo]) return err("Solo se puede anular una factura autorizada.");
      if (await db.prepare("SELECT id FROM facturas WHERE asoc_id=? AND estado='autorizada'").bind(orig.id).first()) return err("Esa factura ya tiene una nota de crédito.");
      if (orig.ambiente !== amb) return err("Esa factura es de otro ambiente de ARCA.");
      asoc = { ...orig, cuit: cfg.cuit };
      f = { sale_id: orig.sale_id, tipo: NC_DE[orig.tipo], doc_tipo: orig.doc_tipo, doc_nro: orig.doc_nro, receptor: orig.receptor, cond_receptor: orig.cond_receptor, total: orig.total, alic_id: orig.alic_id, items: orig.items, asoc_id: orig.id };
    } else {
      let total = Number(body.total) || 0, items = Array.isArray(body.items) ? body.items : [];
      const saleId = Number(body.sale_id) || null;
      if (saleId) {
        const s = await db.prepare("SELECT id, total FROM sales WHERE id=?").bind(saleId).first();
        if (!s) return err("No encontré esa venta (¿la anularon?).");
        if (await db.prepare("SELECT id FROM facturas WHERE sale_id=? AND estado='autorizada' AND tipo IN (1,6,11) AND id NOT IN (SELECT asoc_id FROM facturas WHERE asoc_id IS NOT NULL AND estado='autorizada')").bind(saleId).first()) return err("Esa venta ya tiene factura.");
        total = s.total;
        items = (await db.prepare("SELECT name, qty, price FROM sale_items WHERE sale_id=?").bind(saleId).all()).results;
      }
      total = Math.round(total * 100) / 100;
      if (!(total > 0)) return err("El total tiene que ser mayor a cero.");
      let docTipo = Number(body.doc_tipo) || 99, docNro = String(body.doc_nro || "").replace(/\D/g, "");
      if (docTipo === 99) docNro = "0";
      if ((docTipo === 80 || docTipo === 86) && !cuitValido(docNro)) return err("El CUIT/CUIL del cliente no es válido.");
      if (docTipo === 96 && !(docNro.length >= 7 && docNro.length <= 8)) return err("El DNI tiene que tener 7 u 8 números.");
      const cond = COND_RECEPTOR[Number(body.cond_receptor)] ? Number(body.cond_receptor) : 5;
      const tipo = tipoPara(cfg.cond, cond);
      if (tipo === 1 && docTipo !== 80) return err("Para Factura A necesitás el CUIT del cliente.");
      f = { sale_id: saleId, tipo, doc_tipo: docTipo, doc_nro: docNro, receptor: String(body.receptor || "").slice(0, 120), cond_receptor: cond, total, alic_id: cfg.alic_id || 5,
        items: JSON.stringify(items.slice(0, 200).map((i) => ({ name: String(i.name || "").slice(0, 80), qty: Number(i.qty) || 1, price: Math.round((Number(i.price) || 0) * 100) / 100 }))) };
      if (!items.length) f.items = JSON.stringify([{ name: String(body.detalle || "Venta").slice(0, 80), qty: 1, price: total }]);
    }

    // Numerar y pedir CAE. Si dos se piden a la vez y ARCA rechaza por número, se reintenta una vez.
    let lastErr = null;
    for (let intento = 0; intento < 2; intento++) {
      let numero;
      try { numero = (await ultimoAutorizado(ctx, cfg.pto_vta, f.tipo)) + 1; } catch (e) { return err(e.message, e.net ? 502 : 400); }
      f.pto_vta = cfg.pto_vta; f.numero = numero; f.fecha = hoyAR();
      const im = importes(f.tipo, f.total, f.alic_id);
      if (!f.id) {
        const r = await db.prepare("INSERT INTO facturas(ts,sale_id,tipo,pto_vta,numero,fecha,doc_tipo,doc_nro,receptor,cond_receptor,total,neto,iva,alic_id,estado,ambiente,items,asoc_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(Date.now(), f.sale_id, f.tipo, f.pto_vta, f.numero, f.fecha, f.doc_tipo, f.doc_nro, f.receptor, f.cond_receptor, f.total, im.neto, im.iva, f.alic_id, "pendiente", amb, f.items, f.asoc_id || null).run();
        f.id = r.meta.last_row_id;
      } else {
        await db.prepare("UPDATE facturas SET pto_vta=?, numero=?, fecha=?, estado='pendiente' WHERE id=?").bind(f.pto_vta, f.numero, f.fecha, f.id).run();
      }
      let r;
      try { r = await solicitarCAE(ctx, f, asoc ? { tipo: asoc.tipo, pto_vta: asoc.pto_vta, numero: asoc.numero, cuit: cfg.cuit, fecha: asoc.fecha } : null); }
      catch (e) {
        await db.prepare("UPDATE facturas SET obs=? WHERE id=?").bind(e.message.slice(0, 500), f.id).run();
        return err(e.message + (e.net ? " La factura quedó pendiente: tocá Reintentar en Facturas." : ""), e.net ? 502 : 400);
      }
      if (r.ok) {
        await db.prepare("UPDATE facturas SET cae=?, cae_vto=?, estado='autorizada', obs=? WHERE id=?").bind(r.cae, r.cae_vto, r.obs || "", f.id).run();
        return json({ ok: true, id: f.id, cae: r.cae });
      }
      lastErr = r;
      if (!r.codes.includes("10016")) break; // 10016: número fuera de secuencia
    }
    await db.prepare("UPDATE facturas SET estado='rechazada', obs=? WHERE id=?").bind(lastErr.msg.slice(0, 500), f.id).run();
    return err("ARCA rechazó el comprobante: " + lastErr.msg);
  }
  if (path === "arca/borrar" && method === "POST") { // solo rechazadas/pendientes, nunca autorizadas
    await db.prepare("DELETE FROM facturas WHERE id=? AND estado!='autorizada'").bind(Number(body.id)).run();
    return json({ ok: true });
  }
  return null;
}
