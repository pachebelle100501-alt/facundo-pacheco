import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as A from "../src/arca.js";
// Pruebas sin conexión: firma con un certificado de prueba y simula las respuestas de ARCA.
// Correr con: npm test
const PANEL = fs.readFileSync(new URL("../src/public/arca-panel.html", import.meta.url), "utf8").split("<script>")[1].split("</script>")[0].trim();
const ok = (c, m) => { if (!c) { console.error("FALLA:", m); process.exitCode = 1; } else console.log("ok -", m); };
process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "arca-test-")));
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", "k8.pem", "-out", "cert.pem", "-days", "2", "-subj", "/C=AR/O=Prueba/CN=prueba"], { stdio: "ignore" });
execFileSync("openssl", ["rsa", "-in", "k8.pem", "-traditional", "-out", "k1.pem"], { stdio: "ignore" });
const cert = fs.readFileSync("cert.pem", "utf8");

// 1) CMS válido para openssl, con clave PKCS#1 y PKCS#8
for (const kf of ["k1.pem", "k8.pem"]) {
  const cms = await A.signCMS("<hola>tra</hola>", cert, fs.readFileSync(kf, "utf8"));
  fs.writeFileSync("cms.der", Buffer.from(cms, "base64"));
  let out = ""; try { out = execFileSync("openssl", ["cms", "-verify", "-inform", "DER", "-in", "cms.der", "-CAfile", "cert.pem", "-purpose", "any"], { stdio: ["ignore", "pipe", "pipe"] }).toString(); } catch (e) { out = "ERR " + e.stderr; }
  ok(out === "<hola>tra</hola>", "CMS verifica con openssl (" + kf + ")");
}

// 2) utilidades
ok(A.cuitValido("20123456786") && !A.cuitValido("20123456787"), "validación de CUIT");
ok(A.tipoPara("mono", 1) === 11 && A.tipoPara("ri", 5) === 6 && A.tipoPara("ri", 1) === 1 && A.tipoPara("ri", 6) === 1, "tipo de factura según condición");
const im = A.importes(6, 1210, 5); ok(im.neto === 1000 && im.iva === 210, "importes B 21%");
const im2 = A.importes(6, 999.99, 5); ok(Math.abs(im2.neto + im2.iva - 999.99) < 0.001, "neto+iva = total con redondeo");
ok(A.importes(11, 500).iva === 0, "factura C sin IVA");
ok(PANEL.startsWith("(function panel()") && PANEL.includes("arcaFacturar"), "panel se sirve como script");
new Function(PANEL.replace("new MutationObserver", "0&&new MutationObserver").replace("addButton();\n", "")); ok(true, "panel es JS válido");

// 3) flujo completo contra un ARCA simulado
const sq = new DatabaseSync(":memory:");
const wrap = (q, args = []) => ({ bind: (...a) => wrap(q, a), run: async () => { const r = sq.prepare(q).run(...args); return { meta: { last_row_id: Number(r.lastInsertRowid) } }; }, first: async () => sq.prepare(q).get(...args) ?? null, all: async () => ({ results: sq.prepare(q).all(...args) }) });
const db = { prepare: (q) => wrap(q) };
sq.exec("CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT); CREATE TABLE sales (id INTEGER PRIMARY KEY, total REAL); CREATE TABLE sale_items (sale_id INTEGER, name TEXT, qty REAL, price REAL); INSERT INTO sales VALUES (7, 1210); INSERT INTO sale_items VALUES (7,'Coca 2L',2,605);");
const getSetting = async (d, k) => (sq.prepare("SELECT v FROM settings WHERE k=?").get(k) || {}).v ?? null;
const setSetting = async (d, k, v) => sq.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k, v);
const json = (d, s = 200) => ({ s, d }), err = (m, s = 400) => ({ s, d: { error: m } });
const H = { json, err, getSetting, setSetting };
const env = { ARCA_CERT: cert, ARCA_KEY: fs.readFileSync("k1.pem", "utf8") };
const ult = {}; let logins = 0, rejectOnce = false; const reqs = [];
globalThis.fetch = async (url, o) => {
  const act = o.headers.soapaction, b = o.body; reqs.push({ url, act, b });
  const resp = (x) => new Response(`<?xml version="1.0"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${x}</soap:Body></soap:Envelope>`, { status: 200 });
  if (url.includes("wsaahomo")) {
    logins++;
    const cms = A.tag(b, "in0"); fs.writeFileSync("cms2.der", Buffer.from(cms, "base64"));
    const tra = execFileSync("openssl", ["cms", "-verify", "-inform", "DER", "-in", "cms2.der", "-CAfile", "cert.pem", "-purpose", "any"], { stdio: ["ignore", "pipe", "ignore"] }).toString();
    if (!tra.includes("<service>wsfe</service>")) throw new Error("TRA mal");
    const ta = `<loginTicketResponse><header><expirationTime>${new Date(Date.now() + 12 * 3600e3).toISOString()}</expirationTime></header><credentials><token>TOK</token><sign>SIG</sign></credentials></loginTicketResponse>`;
    return resp(`<loginCmsResponse><loginCmsReturn>${ta.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</loginCmsReturn></loginCmsResponse>`);
  }
  if (!url.includes("wswhomo")) throw new Error("URL inesperada " + url);
  if (act.includes("FEDummy")) return resp(`<FEDummyResponse><FEDummyResult><AppServer>OK</AppServer><DbServer>OK</DbServer><AuthServer>OK</AuthServer></FEDummyResult></FEDummyResponse>`);
  if (!b.includes("<Token>TOK</Token>") || !b.includes("<Cuit>20123456786</Cuit>")) throw new Error("auth mal");
  if (act.includes("FEParamGetPtosVenta")) return resp(`<FEParamGetPtosVentaResponse><FEParamGetPtosVentaResult><ResultGet><PtoVenta><Nro>3</Nro><EmisionTipo>CAE</EmisionTipo><Bloqueado>N</Bloqueado><FchBaja>NULL</FchBaja></PtoVenta></ResultGet></FEParamGetPtosVentaResult></FEParamGetPtosVentaResponse>`);
  if (act.includes("FECompUltimoAutorizado")) { const t = A.tag(b, "CbteTipo"); return resp(`<FECompUltimoAutorizadoResponse><FECompUltimoAutorizadoResult><PtoVta>3</PtoVta><CbteTipo>${t}</CbteTipo><CbteNro>${ult[t] || 0}</CbteNro></FECompUltimoAutorizadoResult></FECompUltimoAutorizadoResponse>`); }
  if (act.includes("FECAESolicitar")) {
    const t = A.tag(b, "CbteTipo"), n = Number(A.tag(b, "CbteDesde"));
    if (rejectOnce) { rejectOnce = false; ult[t] = (ult[t] || 0) + 1; return resp(`<FECAESolicitarResponse><FECAESolicitarResult><FeCabResp><Resultado>R</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>R</Resultado><Observaciones><Obs><Code>10016</Code><Msg>El numero no es el proximo</Msg></Obs></Observaciones></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse>`); }
    if (n !== (ult[t] || 0) + 1) throw new Error("número mal");
    ult[t] = n;
    return resp(`<FECAESolicitarResponse><FECAESolicitarResult><FeCabResp><Resultado>A</Resultado></FeCabResp><FeDetResp><FECAEDetResponse><Resultado>A</Resultado><CAE>7612345678901${n}</CAE><CAEFchVto>20261213</CAEFchVto></FECAEDetResponse></FeDetResp></FECAESolicitarResult></FECAESolicitarResponse>`);
  }
  throw new Error("acción inesperada " + act);
};
const call = (path, method, body = {}, qs = "") => A.handleArca(path, method, body, db, env, new URL("http://x/api/" + path + qs), H);

let r = await call("arca/emitir", "POST", { total: 100 });
ok(r.s === 400 && /CUIT/.test(r.d.error), "sin datos fiscales pide CUIT");
r = await call("arca/config", "POST", { cuit: "20123456780" }); ok(r.s === 400, "rechaza CUIT inválido");
r = await call("arca/config", "POST", { cuit: "20-12345678-6", razon: "Juan Pérez", cond: "ri", pto_vta: 3, alic_id: 5 }); ok(r.d.ok, "guarda datos fiscales");
r = await call("arca/config", "GET"); ok(r.d.listo && r.d.ambiente === "homo", "config lista, ambiente homologación");
r = await call("arca/probar", "POST"); ok(r.d.ok && r.d.ultimo === 0 && r.d.puntos[0].nro === 3, "probar conexión");
r = await call("arca/emitir", "POST", { sale_id: 7, cond_receptor: 5, doc_tipo: 99 });
ok(r.d.ok, "emite Factura B de la venta 7: " + JSON.stringify(r.d));
const sol = reqs.filter((x) => x.act.includes("FECAESolicitar")).pop().b;
ok(/<CbteTipo>6<\/CbteTipo>/.test(sol) && /<ImpNeto>1000.00<\/ImpNeto>/.test(sol) && /<ImpIVA>210.00<\/ImpIVA>/.test(sol) && /<CondicionIVAReceptorId>5<\/CondicionIVAReceptorId>/.test(sol) && /<AlicIva><Id>5<\/Id><BaseImp>1000.00<\/BaseImp><Importe>210.00<\/Importe><\/AlicIva>/.test(sol), "XML de Factura B correcto");
ok(sol.indexOf("<MonCotiz>") < sol.indexOf("<CondicionIVAReceptorId>") && sol.indexOf("<CondicionIVAReceptorId>") < sol.indexOf("<Iva>"), "orden de campos según WSDL");
r = await call("arca/emitir", "POST", { sale_id: 7 }); ok(r.s === 400 && /ya tiene factura/.test(r.d.error), "no factura dos veces la misma venta");
r = await call("arca/emitir", "POST", { total: 5000, cond_receptor: 1, doc_tipo: 96, doc_nro: "30111222" }); ok(r.s === 400 && /CUIT/.test(r.d.error), "Factura A exige CUIT");
rejectOnce = true;
r = await call("arca/emitir", "POST", { total: 5000, cond_receptor: 1, doc_tipo: 80, doc_nro: "20123456786", receptor: "Cliente SA" }); ok(r.d.ok, "Factura A, reintenta si el número se ocupó (10016)");
r = await call("arca/factura", "GET", {}, "?id=1");
ok(r.d.factura.cae && r.d.qr_svg.startsWith("<svg") && r.d.qr_url.startsWith("https://www.afip.gob.ar/fe/qr/?p="), "comprobante con QR");
const qj = JSON.parse(Buffer.from(r.d.qr_url.split("p=")[1], "base64").toString()); ok(qj.cuit === 20123456786 && qj.tipoCmp === 6 && qj.importe === 1210 && qj.tipoCodAut === "E", "datos del QR");
r = await call("arca/emitir", "POST", { anular: 1 }); ok(r.d.ok, "nota de crédito B");
const nc = reqs.filter((x) => x.act.includes("FECAESolicitar")).pop().b; ok(/<CbteTipo>8<\/CbteTipo>/.test(nc) && /<CbtesAsoc><CbteAsoc><Tipo>6<\/Tipo><PtoVta>3<\/PtoVta><Nro>1<\/Nro>/.test(nc), "NC asociada a la factura");
r = await call("arca/emitir", "POST", { anular: 1 }); ok(r.s === 400, "no anula dos veces");
r = await call("arca/emitir", "POST", { sale_id: 7, cond_receptor: 5, doc_tipo: 99 }); ok(r.d.ok, "venta anulada se puede volver a facturar");
ok(logins === 1, "un solo login a WSAA (ticket guardado): " + logins);
// sin conexión -> pendiente -> reintentar
const realFetch = globalThis.fetch; let caida = true;
globalThis.fetch = async (u, o) => { if (caida && o.headers.soapaction.includes("FECAESolicitar")) throw new Error("timeout"); return realFetch(u, o); };
r = await call("arca/emitir", "POST", { total: 300 }); ok(r.s === 502 && /pendiente/.test(r.d.error), "corte de red deja la factura pendiente");
caida = false;
const pend = sq.prepare("SELECT id FROM facturas WHERE estado='pendiente'").get();
globalThis.fetch = async (u, o) => { if (o.headers.soapaction.includes("FECompConsultar")) return new Response(`<x><FECompConsultarResult><Errors><Err><Code>602</Code><Msg>No existen datos</Msg></Err></Errors></FECompConsultarResult></x>`); return realFetch(u, o); };
r = await call("arca/reintentar", "POST", { id: pend.id }); ok(r.d.ok, "reintentar la autoriza");
r = await call("arca/facturas", "GET", {}, "?from=0"); ok(r.d.length === 5 && r.d.every((f) => f.estado === "autorizada"), "listado: " + r.d.map((f) => f.letra + f.numero + f.estado).join(","));
