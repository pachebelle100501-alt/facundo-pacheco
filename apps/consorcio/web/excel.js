"use strict";
/* Excel: exportar todo, exportar resumen e importar cambios (usa SheetJS, se carga al usarlo) */
let XLSXp = null;
function cargarXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return XLSXp ||= new Promise((ok, mal) => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = () => ok(window.XLSX); s.onerror = () => { XLSXp = null; mal(new Error("No se pudo cargar el lector de Excel")) }; document.head.appendChild(s) });
}
const SN = v => v ? "SI" : "NO";
const esSi = v => /^(si|sí|s|x|1|true|verdadero)$/i.test(String(v ?? "").trim());
const TIPO_TXT = { pago: "Pago", cargo: "Deuda" };
const txtTipo = v => /^p/i.test(String(v).trim()) ? "pago" : /^(d|c)/i.test(String(v).trim()) ? "cargo" : null;
const txtRubro = v => { const s = String(v ?? "").trim().toLowerCase(); if (!s) return null; if (s.startsWith("exp")) return "expensas"; if (s.startsWith("coch")) return "cochera"; if (s.startsWith("rec") || s.startsWith("int")) return "recargo"; if (s.startsWith("ext") || s.startsWith("gas") || s.startsWith("gto")) return "extraord"; return null };
function aISO(v) { if (v instanceof Date && !isNaN(v)) { const d = new Date(v.getTime() - v.getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 10) } const s = String(v ?? "").trim(); let m; if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[0]; if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; return null }
function aMes(v) { if (v instanceof Date && !isNaN(v)) return aISO(v).slice(0, 7); const s = String(v ?? "").trim(); let m; if ((m = s.match(/^(\d{4})-(\d{1,2})/))) return m[1] + "-" + m[2].padStart(2, "0"); if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return m[2] + "-" + m[1].padStart(2, "0"); return null }
const moneda = '"$" #,##0.00';

function hoja(X, filas, cols, opts = {}) {
  const ws = X.utils.aoa_to_sheet([cols.map(c => c.h), ...filas.map(f => cols.map(c => f[c.k] ?? ""))]);
  ws["!cols"] = cols.map(c => ({ wch: c.w || 14 }));
  const R = X.utils.decode_range(ws["!ref"]);
  cols.forEach((c, ci) => { for (let r = 1; r <= R.e.r; r++) { const cell = ws[X.utils.encode_cell({ r, c: ci })]; if (!cell) continue; if (c.money && cell.t === "n") cell.z = moneda; if (c.text) { cell.t = "s"; cell.v = String(cell.v) } } });
  if (opts.filtro !== false) ws["!autofilter"] = { ref: ws["!ref"] };
  return ws;
}
function hojaResumen(X, id) {
  const c = calc(id), aoa = [[`RESUMEN ${tituloMes(id).toUpperCase()}`, ""], [cfg.edificio || "", ""], [], ["INGRESOS", "Monto"]];
  c.items.forEach(x => aoa.push([x.concepto, Number(x.monto) || 0]));
  aoa.push(["Saldo mes anterior", c.sa], ["TOTAL INGRESOS", c.total], [], ["EGRESOS", "Monto", "Estado", "Fecha de pago"]);
  c.egr.forEach(x => aoa.push([x.concepto, Number(x.monto) || 0, x.pagado ? "Pagado" : "Pendiente", x.fecha ? fdate(x.fecha) : ""]));
  aoa.push(["TOTAL EGRESOS", c.tE], [], ["SALDO DE CAJA", c.saldo], []);
  const d = deudasTot();
  aoa.push(["DEUDAS A HOY", ""], ["Cocheras", d.c], ["Expensas", d.e], ["Gastos extraordinarios", d.x], ["TOTAL ADEUDADO", d.c + d.e + d.x]);
  const ws = X.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 42 }, { wch: 16 }, { wch: 11 }, { wch: 13 }];
  Object.keys(ws).forEach(k => { if (k[0] !== "!" && ws[k].t === "n") ws[k].z = moneda });
  return ws;
}
const nombreHoja = s => s.replace(/[\\/?*[\]:]/g, "").slice(0, 31);
const archivo = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_");

async function exportarTodo() {
  const X = await cargarXLSX(), wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, hoja(X, units.map(u => ({ u: u.id, e: +u.expensas, c: +u.cochera, x: +u.extraord, r: +u.recargo, t: +u.total, tp: totPagar(u) })),
    [{ h: "Unidad", k: "u", w: 8 }, { h: "Expensas", k: "e", money: 1 }, { h: "Cochera", k: "c", money: 1 }, { h: "Gto. extraord.", k: "x", money: 1 }, { h: "Recargo / int.", k: "r", money: 1 }, { h: "Total adeudado", k: "t", money: 1, w: 16 }, { h: "A pagar hoy (con recargo)", k: "tp", money: 1, w: 22 }]), "Saldos");
  X.utils.book_append_sheet(wb, hoja(X, [...movs].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id).map(m => ({ id: m.id, u: m.unidad, f: fdate(m.fecha), me: m.mes, t: TIPO_TXT[m.tipo], r: RUBROS[m.rubro], m: Number(m.monto), n: m.nota || "", b: "" })),
    [{ h: "ID", k: "id", w: 7 }, { h: "Unidad", k: "u", w: 8 }, { h: "Fecha", k: "f", w: 11, text: 1 }, { h: "Mes", k: "me", w: 9, text: 1 }, { h: "Tipo", k: "t", w: 8 }, { h: "Concepto", k: "r", w: 22 }, { h: "Monto", k: "m", money: 1 }, { h: "Nota", k: "n", w: 40 }, { h: "Borrar", k: "b", w: 8 }]), "Movimientos");
  X.utils.book_append_sheet(wb, hoja(X, units.map(u => ({ u: u.id, o: u.orden, qe: +u.cuota_expensas, qc: +u.cuota_cochera, a: SN(u.activa !== false), p: u.propietario || "", t: u.tel || "", e: u.email || "" })),
    [{ h: "Unidad", k: "u", w: 8 }, { h: "Orden", k: "o", w: 7 }, { h: "Cuota expensas", k: "qe", money: 1, w: 16 }, { h: "Cuota cochera", k: "qc", money: 1, w: 15 }, { h: "Activa", k: "a", w: 7 }, { h: "Propietario", k: "p", w: 24 }, { h: "Teléfono", k: "t", w: 16, text: 1 }, { h: "Correo", k: "e", w: 28 }]), "Unidades");
  const sv = []; [...meses].sort((a, b) => a.id.localeCompare(b.id)).forEach(m => m.servicios.forEach(s => sv.push({ me: m.id, id: s.id, c: s.concepto, m: Number(s.monto) || 0, a: s.alias || "", p: SN(s.pagado), f: s.fecha ? fdate(s.fecha) : "", n: s.comps.length, b: "" })));
  X.utils.book_append_sheet(wb, hoja(X, sv, [{ h: "Mes", k: "me", w: 9, text: 1 }, { h: "ID", k: "id", w: 16 }, { h: "Concepto", k: "c", w: 36 }, { h: "Monto", k: "m", money: 1 }, { h: "Alias", k: "a", w: 18 }, { h: "Pagado", k: "p", w: 8 }, { h: "Fecha de pago", k: "f", w: 13, text: 1 }, { h: "Comprobantes", k: "n", w: 13 }, { h: "Borrar", k: "b", w: 8 }]), "Servicios");
  const ig = []; Object.keys(ingresos).sort().forEach(id => (ingresos[id].items || []).forEach(x => ig.push({ me: id, c: x.concepto, m: Number(x.monto) || 0 })));
  X.utils.book_append_sheet(wb, hoja(X, ig, [{ h: "Mes", k: "me", w: 9, text: 1 }, { h: "Concepto", k: "c", w: 40 }, { h: "Monto", k: "m", money: 1 }]), "Ingresos");
  X.utils.book_append_sheet(wb, hoja(X, mesesIds().slice().reverse().map(id => { const c = calc(id); return { me: id, t: tituloMes(id), sm: c.manual ? c.sa : "", i: c.total, e: c.tE, s: c.saldo } }),
    [{ h: "Mes", k: "me", w: 9, text: 1 }, { h: "Título", k: "t", w: 18 }, { h: "Saldo anterior (a mano)", k: "sm", money: 1, w: 22 }, { h: "Total ingresos", k: "i", money: 1, w: 16 }, { h: "Total egresos", k: "e", money: 1, w: 16 }, { h: "Saldo de caja", k: "s", money: 1, w: 16 }]), "Meses");
  mesesIds().forEach(id => X.utils.book_append_sheet(wb, hojaResumen(X, id), nombreHoja("Resumen " + tituloMes(id))));
  X.writeFile(wb, archivo(`${cfg.edificio || "Consorcio"} ${hoyISO()}.xlsx`));
}
async function exportarResumen(id) {
  const X = await cargarXLSX(), wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, hojaResumen(X, id), nombreHoja("Resumen " + tituloMes(id)));
  X.utils.book_append_sheet(wb, hoja(X, units.filter(u => tot(u) > 0).map(u => ({ u: u.id, e: +u.expensas, c: +u.cochera, x: +u.extraord + +u.recargo, t: +u.total })),
    [{ h: "Unidad", k: "u", w: 8 }, { h: "Expensas", k: "e", money: 1 }, { h: "Cochera", k: "c", money: 1 }, { h: "Gto. extraord.", k: "x", money: 1 }, { h: "Total", k: "t", money: 1 }]), "Deudas por unidad");
  X.writeFile(wb, archivo(`Resumen ${tituloMes(id)} ${cfg.edificio || ""}.xlsx`));
}

/* ---- Importar ---- */
function filas(X, wb, nombre) { const ws = wb.Sheets[nombre]; if (!ws) return null; return X.utils.sheet_to_json(ws, { defval: "", raw: true }) }
const col = (f, ...names) => { for (const n of names) { const k = Object.keys(f).find(k => k.trim().toLowerCase() === n.toLowerCase()); if (k !== undefined) return f[k] } return "" };
const eqN = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.005;

function analizar(X, wb) {
  const ops = [], avisos = [];
  const uRows = filas(X, wb, "Unidades");
  const idsU = new Set(units.map(u => u.id));
  if (uRows) uRows.forEach((f, i) => {
    const id = String(col(f, "Unidad")).trim().toUpperCase(); if (!id) return;
    const d = { cuota_expensas: Math.max(0, num(col(f, "Cuota expensas"))), cuota_cochera: Math.max(0, num(col(f, "Cuota cochera"))), activa: col(f, "Activa") === "" ? true : esSi(col(f, "Activa")), propietario: String(col(f, "Propietario")).trim().slice(0, 120) };
    const o = col(f, "Orden"); if (o !== "") d.orden = Math.round(num(o));
    const p = { tel: String(col(f, "Teléfono", "Telefono")).trim().slice(0, 30), email: String(col(f, "Correo")).trim().slice(0, 120) };
    const u = units.find(x => x.id === id);
    if (!u) { ops.push({ t: "Unidad nueva " + id, run: async () => { await ok_(sb.from("unidades").insert({ id, ...d })); if (p.tel || p.email) await ok_(sb.from("unidades_privado").upsert({ unidad: id, ...p })) } }); idsU.add(id); return }
    const cambia = Object.keys(d).filter(k => k === "activa" ? d[k] !== (u.activa !== false) : k === "propietario" ? d[k] !== (u.propietario || "") : !eqN(d[k], u[k]));
    if (cambia.length) ops.push({ t: `Unidad ${id}: ${cambia.join(", ").replace(/_/g, " ")}`, run: () => ok_(sb.from("unidades").update(d).eq("id", id)) });
    // Una celda vacía no borra el dato guardado (la planilla de Google Sheets no trae los contactos)
    if (!p.tel) p.tel = u.tel || ""; if (!p.email) p.email = u.email || "";
    if (p.tel !== (u.tel || "") || p.email !== (u.email || "")) ops.push({ t: `Contacto ${id}`, run: () => ok_(sb.from("unidades_privado").upsert({ unidad: id, ...(priv[id] || {}), ...p })) });
  });
  const mRows = filas(X, wb, "Movimientos");
  if (mRows) mRows.forEach((f, i) => {
    const fila = i + 2, idRaw = col(f, "ID"), id = idRaw === "" ? null : Number(idRaw);
    const ex = id ? movs.find(m => m.id === id) : null;
    if (id && !ex) { avisos.push(`Movimientos fila ${fila}: el ID ${idRaw} no existe, se ignora.`); return }
    if (ex && esSi(col(f, "Borrar"))) { ops.push({ t: `Borrar ${TIPO_TXT[ex.tipo].toLowerCase()} ${ex.unidad} ${fmt(ex.monto)} (${fdate(ex.fecha)})`, run: () => ok_(sb.from("movimientos").delete().eq("id", id)) }); return }
    const u = String(col(f, "Unidad")).trim().toUpperCase(), t = txtTipo(col(f, "Tipo")), r = txtRubro(col(f, "Concepto", "Rubro")), m = num(col(f, "Monto")), fe = aISO(col(f, "Fecha")), me = aMes(col(f, "Mes")) || fe?.slice(0, 7), n = String(col(f, "Nota")).trim().slice(0, 200);
    if (!u && !m && !ex) return;
    const mal = [!idsU.has(u) && "unidad", !t && "tipo (Pago/Deuda)", !r && "concepto", !(m > 0) && "monto", !fe && "fecha (dd/mm/aaaa)", !me && "mes"].filter(Boolean);
    if (mal.length) { avisos.push(`Movimientos fila ${fila}: revisá ${mal.join(", ")}.`); return }
    const d = { unidad: u, tipo: t, rubro: r, monto: m, fecha: fe, mes: me, nota: n };
    if (!ex) { ops.push({ t: `Nuevo ${TIPO_TXT[t].toLowerCase()} ${u} ${fmt(m)} (${fdate(fe)})`, ins: d }); return }
    const cambia = Object.keys(d).filter(k => k === "monto" ? !eqN(d[k], ex[k]) : String(d[k] ?? "") !== String(ex[k] ?? ""));
    if (cambia.length) ops.push({ t: `Editar ${TIPO_TXT[ex.tipo].toLowerCase()} #${id} ${ex.unidad}: ${cambia.join(", ")}`, run: () => ok_(sb.from("movimientos").update({ ...d, auto: false }).eq("id", id)) });
  });
  const nuevos = ops.filter(o => o.ins);
  if (nuevos.length) { const datos = nuevos.map(o => o.ins); ops.splice(0, ops.length, ...ops.filter(o => !o.ins), { t: datos.length === 1 ? "1 pago/deuda nuevo" : `${datos.length} pagos/deudas nuevos`, detalle: nuevos.map(o => o.t), run: () => ok_(sb.from("movimientos").insert(datos)) }) }
  const sRows = filas(X, wb, "Servicios"), mesesNuevos = new Set();
  if (sRows) sRows.forEach((f, i) => {
    const fila = i + 2, me = aMes(col(f, "Mes")), id = String(col(f, "ID")).trim();
    if (!me) { if (col(f, "Concepto") !== "") avisos.push(`Servicios fila ${fila}: falta el mes (aaaa-mm).`); return }
    const mm = meses.find(x => x.id === me), ex = mm?.servicios.find(s => s.id === id);
    if (ex && esSi(col(f, "Borrar"))) { ops.push({ t: `Borrar servicio ${ex.concepto} (${me})`, run: () => ok_(sb.from("servicios").delete().match({ mes: me, id })) }); return }
    const fe = col(f, "Fecha de pago", "Fecha") === "" ? null : aISO(col(f, "Fecha de pago", "Fecha"));
    const d = { concepto: String(col(f, "Concepto")).trim().slice(0, 120), monto: Math.max(0, num(col(f, "Monto"))), alias: String(col(f, "Alias")).trim().slice(0, 80), pagado: esSi(col(f, "Pagado")), fecha: fe };
    if (!d.concepto) return;
    if (!ex) {
      if (!mm && !mesesNuevos.has(me)) { mesesNuevos.add(me); ops.push({ t: "Mes nuevo " + tituloMes(me), run: () => ok_(sb.from("meses").upsert({ id: me, titulo: tituloMes(me) })), pri: 1 }) }
      const nid = id || "s" + Date.now() + i;
      ops.push({ t: `Servicio nuevo ${d.concepto} (${me})`, run: () => ok_(sb.from("servicios").insert({ mes: me, id: nid, orden: 999 + i, ...d })) }); return
    }
    const cambia = Object.keys(d).filter(k => k === "monto" ? !eqN(d[k], ex[k]) : String(d[k] ?? "") !== String(ex[k] ?? ""));
    if (cambia.length) ops.push({ t: `Servicio ${ex.concepto} (${me}): ${cambia.join(", ")}`, run: () => ok_(sb.from("servicios").update(d).match({ mes: me, id })) });
  });
  const iRows = filas(X, wb, "Ingresos");
  if (iRows) {
    const por = {}; iRows.forEach(f => { const me = aMes(col(f, "Mes")); if (!me) return; const c = String(col(f, "Concepto")).trim().slice(0, 120), m = Math.max(0, num(col(f, "Monto"))); if (!c && !m) return; (por[me] ||= []).push({ concepto: c, monto: m }) });
    const todos = new Set([...Object.keys(por), ...Object.keys(ingresos).filter(k => (ingresos[k].items || []).length)]);
    todos.forEach(me => { const nuevo = por[me] || [], viejo = ingresos[me]?.items || []; if (JSON.stringify(nuevo.map(x => [x.concepto, +x.monto])) !== JSON.stringify(viejo.map(x => [x.concepto, +x.monto]))) ops.push({ t: `Ingresos de ${tituloMes(me)} (${nuevo.length} conceptos)`, run: () => ok_(sb.from("ingresos").upsert({ mes: me, items: nuevo, saldo_anterior: ingresos[me]?.saldo_anterior ?? null })) }) });
  }
  const meRows = filas(X, wb, "Meses");
  if (meRows) meRows.forEach(f => { const me = aMes(col(f, "Mes")); if (!me) return; const v = col(f, "Saldo anterior (a mano)"), sa = v === "" ? null : num(v), act = ingresos[me]?.saldo_anterior ?? null; if (!(sa === null && act === null) && !(sa !== null && act !== null && eqN(sa, act))) ops.push({ t: `Saldo anterior de ${tituloMes(me)}: ${sa === null ? "automático" : fmt(sa)}`, run: () => ok_(sb.from("ingresos").upsert({ mes: me, items: ingresos[me]?.items || [], saldo_anterior: sa })) }) });
  if (!uRows && !mRows && !sRows && !iRows) avisos.push("No se encontraron las hojas Unidades, Movimientos, Servicios o Ingresos. Usá la planilla descargada desde la app.");
  ops.sort((a, b) => (b.pri || 0) - (a.pri || 0));
  return { ops, avisos };
}
async function importar(file) {
  const out = $("xlsPrev"); out.innerHTML = '<p class="note">Leyendo la planilla…</p>';
  try {
    const X = await cargarXLSX(), wb = X.read(await file.arrayBuffer(), { cellDates: true });
    await refrescar();
    const { ops, avisos } = analizar(X, wb);
    if (!ops.length) { out.innerHTML = `<p><b>No hay cambios para aplicar.</b></p>${avisos.map(a => `<p class="err">${esc(a)}</p>`).join("")}`; return }
    out.innerHTML = `<div class="panel stack"><b>${ops.length} cambio${ops.length === 1 ? "" : "s"} para aplicar</b>
      <ul class="note" style="margin:0;padding-left:18px;max-height:240px;overflow:auto">${ops.map(o => `<li>${esc(o.t)}${o.detalle ? `<ul>${o.detalle.slice(0, 50).map(d => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>
      ${avisos.map(a => `<p class="err">${esc(a)}</p>`).join("")}
      <div class="btns"><button class="btn" id="xlsOk">Aplicar cambios</button><button class="btn ghost" id="xlsNo">Cancelar</button></div><p class="note" id="xlsSt"></p></div>`;
    $("xlsNo").onclick = () => out.innerHTML = "";
    $("xlsOk").onclick = async () => {
      $("xlsOk").disabled = true; let ok = 0; const errs = [];
      for (const o of ops) { $("xlsSt").textContent = `Aplicando ${ok + errs.length + 1} de ${ops.length}…`; try { await o.run(); ok++ } catch (e) { errs.push(o.t + ": " + e.message) } }
      await refrescar();
      out.innerHTML = `<p><b>${ok} cambio${ok === 1 ? "" : "s"} aplicado${ok === 1 ? "" : "s"}.</b></p>${errs.map(e => `<p class="err">${esc(e)}</p>`).join("")}`;
      toast("Planilla importada");
    };
  } catch (e) { out.innerHTML = `<p class="err">No se pudo leer el archivo: ${esc(e.message)}</p>` }
}

$("bXlsAll").onclick = async () => { const b = $("bXlsAll"); b.disabled = true; try { await exportarTodo(); toast("Planilla descargada") } catch (e) { toast(e.message) } b.disabled = false };
$("bXlsRes").onclick = async () => { if (!selR) return; try { await exportarResumen(selR); toast("Resumen descargado") } catch (e) { toast(e.message) } };
$("xlsIn").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importar(f) };
