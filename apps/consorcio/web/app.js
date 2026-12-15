"use strict";
/* Consorcio al Día · app pública + administración sobre Supabase */
const sb = supabase.createClient(CONSORCIO.url, CONSORCIO.key);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => "$ " + Math.round(Number(n) || 0).toLocaleString("es-AR");
const fdate = d => { if (!d) return ""; const [y, m, dd] = String(d).slice(0, 10).split("-"); return dd + "/" + m + "/" + y };
const hoyISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10) };
const mesActual = () => hoyISO().slice(0, 7);
const num = v => { if (typeof v === "number") return v; let s = String(v ?? "").replace(/[^\d,.-]/g, ""); if (s.includes(",")) s = s.replace(/\./g, "").replace(",", "."); return Number(s) || 0 };
const suma = a => a.reduce((t, x) => t + (Number(x.monto) || 0), 0);
const RUBROS = { expensas: "Expensas", cochera: "Cochera", extraord: "Gastos extraordinarios", recargo: "Recargo / intereses" };
const MAXC = 10;

function toast(t) { const el = $("toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 2600) }
function abrir(html) { $("card").innerHTML = html; $("sheet").hidden = false }
function cerrar() { $("sheet").hidden = true }
$("sheet").onclick = e => { if (e.target.id === "sheet") cerrar() };
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("sheet").hidden) cerrar() });
function confirmar(txt, ok) {
  abrir(`<b>${esc(txt)}</b><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" id="bNo">Cancelar</button><button class="btn" id="bSi">Confirmar</button></div>`);
  $("bNo").onclick = cerrar; $("bSi").onclick = () => { cerrar(); ok() };
}
function formulario(titulo, campos, ok) {
  abrir(`<b>${esc(titulo)}</b>${campos.map(c => `<label class="field"><span>${esc(c.label)}</span>${c.type === "select"
    ? `<select id="fm-${c.id}">${c.options.map(o => `<option value="${esc(o[0])}" ${o[0] === c.value ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select>`
    : `<input id="fm-${c.id}" type="${c.type || "text"}" ${c.type === "number" ? 'inputmode="decimal"' : ""} value="${esc(c.value ?? "")}" ${c.ph ? `placeholder="${esc(c.ph)}"` : ""}>`}</label>`).join("")}
    <p class="err" id="fmErr"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn ghost" id="bNo">Cancelar</button><button class="btn" id="bSi">Aceptar</button></div>`);
  $("bNo").onclick = cerrar;
  $("bSi").onclick = async () => {
    const v = {}; campos.forEach(c => v[c.id] = $("fm-" + c.id).value.trim());
    const b = $("bSi"); b.disabled = true;
    try { const r = await ok(v); if (r === false) { b.disabled = false; return } if (typeof r === "string") { $("fmErr").textContent = r; b.disabled = false; return } cerrar() }
    catch (e) { $("fmErr").textContent = "No se pudo guardar: " + (e?.message || e); b.disabled = false }
  };
  $("fm-" + campos[0].id)?.focus();
}
async function ok_(p) { const r = await p; if (r.error) throw r.error; return r.data }
async function copiar(txt, msg) { try { await navigator.clipboard.writeText(txt); toast(msg || "Copiado") } catch (e) { toast("No se pudo copiar") } }

/* ---------- Estado ---------- */
let cfg = { edificio: "Consorcio", alias: "", titular: "", cbu: "", whatsapp: "", dia: 15, recargo: 10 };
let units = [], movs = [], meses = [], ingresos = {}, priv = {};
let isAdmin = false, viewAsNeighbor = false, user = null, vecinos = [];
const esVecino = () => !!user?.user_metadata?.vecino;
let sel = null, pubTab = "res", vista = "servicios", filtro = "debe";
let selI = null, selR = null;
const editing = () => isAdmin && !viewAsNeighbor;
const mes = () => meses.find(m => m.id === sel);
const unidad = id => units.find(u => u.id === id);
const tot = u => Number(u?.total) || 0;

function tituloMes(id) { const m = meses.find(x => x.id === id); if (m) return m.titulo; const [y, mm] = id.split("-").map(Number); let t = new Date(y, mm - 1, 1).toLocaleDateString("es-AR", { month: "long", year: "numeric" }).replace(" de ", " "); return t[0].toUpperCase() + t.slice(1) }
const compUrl = c => sb.storage.from("comprobantes").getPublicUrl(c.path).data.publicUrl;

async function cargar() {
  const q = [
    sb.from("config").select("*").eq("id", 1).maybeSingle(),
    sb.from("saldos").select("*").order("orden"),
    sb.from("movimientos").select("*").order("fecha", { ascending: false }).order("id", { ascending: false }).limit(10000),
    sb.from("meses").select("*"),
    sb.from("servicios").select("*").order("orden"),
    sb.from("comprobantes").select("*").order("creado"),
    sb.from("ingresos").select("*"),
    sb.from("unidades").select("id,propietario")
  ];
  if (isAdmin) q.push(sb.from("unidades_privado").select("*"));
  const r = await Promise.all(q);
  const err = r.find(x => x.error); if (err) throw err.error;
  if (r[0].data) cfg = { ...cfg, ...r[0].data };
  const props = Object.fromEntries((r[7].data || []).map(x => [x.id, x.propietario]));
  priv = isAdmin ? Object.fromEntries((r[8].data || []).map(x => [x.unidad, x])) : {};
  units = r[1].data.map(s => ({ ...s, id: s.unidad, propietario: props[s.unidad] || "", tel: priv[s.unidad]?.tel || "", email: priv[s.unidad]?.email || "", ultimoAviso: priv[s.unidad]?.ultimo_aviso || null }));
  movs = r[2].data;
  const comps = r[5].data;
  meses = r[3].data.map(m => ({ ...m, servicios: r[4].data.filter(s => s.mes === m.id).map(s => ({ ...s, comps: comps.filter(c => c.mes === m.id && c.servicio === s.id) })) }));
  ingresos = Object.fromEntries(r[6].data.map(x => [x.mes, { items: Array.isArray(x.items) ? x.items : [], saldo_anterior: x.saldo_anterior }]));
}
// Si llega un pedido mientras se está cargando, se vuelve a cargar al terminar
// (así nunca se muestran datos anteriores a un cambio recién guardado).
let recargando = null, otraVez = null;
async function refrescar() {
  if (recargando) return otraVez ||= recargando.then(() => { otraVez = null; return refrescar() });
  recargando = (async () => {
    try { await cargar(); $("sync").textContent = "Actualizado " + new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }); renderTodo() }
    catch (e) { $("sync").textContent = "Sin conexión con los datos. Reintentá en un momento."; console.error(e) }
  })();
  try { await recargando } finally { recargando = null }
}
let rt = null;
function tiempoReal() {
  if (rt) return;
  let t = null;
  rt = sb.channel("cambios").on("postgres_changes", { event: "*", schema: "public" }, () => { clearTimeout(t); t = setTimeout(() => { if (!document.activeElement || !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) refrescar() }, 700) }).subscribe();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) refrescar() });

/* ---------- Render general ---------- */
function renderTodo() {
  render();
  if (isAdmin) { renderUnits(); renderMovs(); renderIngresos(); renderResumen(); renderAvisos(); cargarVecinos() }
}
const views = ["servicios", "deudas", "movs", "ingresos", "resumen", "avisos", "excel", "accesos"];
function show(v) { vista = v; views.forEach(x => { $("v-" + x).hidden = x !== v; $("t-" + x).setAttribute("aria-selected", x === v) }); try { localStorage.setItem("tab", v) } catch (e) {} }
views.forEach(v => $("t-" + v).onclick = () => show(v));

function render() {
  document.title = (cfg.edificio || "Consorcio") + " · Consorcio al Día";
  $("edif").textContent = cfg.edificio || "Consorcio";
  $("adminTools").hidden = !isAdmin;
  $("adminTabs").hidden = !editing();
  $("admBadge").hidden = !isAdmin;
  $("bLogin").textContent = user ? "Salir" : "Ingresar";
  const bloqueado = cfg.acceso_privado && !isAdmin && !user;
  $("gate").hidden = !bloqueado; $("v-servicios").hidden = bloqueado || (editing() && vista !== "servicios");
  if (bloqueado) { $("pay").hidden = true; return }
  if (!editing() && vista !== "servicios") show("servicios");
  $("bView").textContent = viewAsNeighbor ? "Volver a editar" : "Ver como vecino";
  renderPago();
  $("p-res").setAttribute("aria-selected", pubTab === "res"); $("p-deu").setAttribute("aria-selected", pubTab === "deu");
  const m = pubTab === "res" ? mes() : null;
  $("months").hidden = pubTab !== "res" || !!m; $("pubDeu").hidden = pubTab !== "deu";
  $("bBack").hidden = $("hero").hidden = $("list").hidden = !m;
  $("foot").textContent = "Administración del consorcio · los datos se actualizan solos.";
  if (pubTab === "deu") { renderDeudasPub(); return }
  if (!m) { renderMeses(); return }
  renderServicios(m);
}

function renderPago() {
  const wa = String(cfg.whatsapp || "").replace(/\D/g, "");
  if (cfg.alias) {
    $("pay").hidden = false;
    $("pay").innerHTML = `<div class="eyebrow">Pagar expensas</div>
      <div>Transferí al alias de la administración:</div>
      <div class="alias" id="payAlias">${esc(cfg.alias)}</div>
      ${cfg.titular ? `<div class="note">Titular: ${esc(cfg.titular)}${cfg.cbu ? " · CBU " + esc(cfg.cbu) : ""}</div>` : ""}
      <div class="acts"><button class="btn" id="bCopyAlias">Copiar alias</button>${wa ? `<a class="btn ghost" style="text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${wa.startsWith("54") ? wa : "549" + wa}?text=${encodeURIComponent("Hola! Envío el comprobante de pago de expensas de la unidad: ")}">Enviar comprobante por WhatsApp</a>` : ""}</div>
      <div><span class="tag ok">Del 1 al ${cfg.dia || 15}: sin recargo</span> <span class="tag pend">Desde el ${(cfg.dia || 15) + 1}: ${cfg.recargo ?? 10}% de recargo</span></div>
      <div class="note">Indicá tu unidad en el concepto de la transferencia. Tu deuda y tus pagos están en la pestaña Deudas.</div>`;
    $("bCopyAlias").onclick = () => copiar(cfg.alias, "Alias copiado");
  } else {
    $("pay").hidden = !editing();
    $("pay").innerHTML = `<div class="eyebrow">Pagar expensas</div><div class="note">Cargá el alias con el botón "Datos de pago" para que los vecinos puedan pagar desde acá.</div>`;
  }
}

function renderMeses() {
  const ms = [...meses].sort((a, b) => b.id.localeCompare(a.id));
  $("months").innerHTML = ms.length ? ms.map(x => {
    const sv = x.servicios, pg = sv.filter(s => s.pagado), nc = sv.reduce((a, s) => a + s.comps.length, 0);
    return `<button class="mcard" data-m="${esc(x.id)}"><b>${esc(x.titulo)}</b><span class="arr" aria-hidden="true">›</span><span class="note num">Pagado ${fmt(suma(pg))} · ${pg.length} de ${sv.length} servicios · ${nc} comprobante${nc === 1 ? "" : "s"}</span></button>`
  }).join("") : '<div class="empty">Todavía no hay meses cargados.</div>';
  $("months").querySelectorAll("[data-m]").forEach(b => b.onclick = () => { sel = b.dataset.m; render(); window.scrollTo(0, 0) });
}

function renderServicios(m) {
  const sv = m.servicios, pag = sv.filter(s => s.pagado), conComp = pag.filter(s => s.comps.length).length;
  $("hero").innerHTML = `<div><div class="eyebrow">${esc(m.titulo)} · pagado a proveedores</div><div class="big num">${fmt(suma(pag))}</div></div>
    <div class="stats num"><div><span class="eyebrow">Servicios pagados</span><b>${pag.length} de ${sv.length}</b></div><div><span class="eyebrow">Con comprobante</span><b>${conComp} de ${pag.length}</b></div><div><span class="eyebrow">Total del mes</span><b>${fmt(suma(sv))}</b></div></div>`;
  if (!sv.length) { $("list").innerHTML = '<div class="empty">No hay servicios cargados en este mes.</div>'; return }
  $("list").innerHTML = sv.map((s, i) => {
    const cs = s.comps, img1 = cs.find(c => String(c.tipo).startsWith("image/"));
    const comp = cs.length ? `<button class="comp" data-ver="${i}">${img1 ? `<img src="${esc(compUrl(img1))}" alt="" loading="lazy">` : ""}${cs.length > 1 ? `Ver ${cs.length} comprobantes` : "Ver comprobante"}</button>` : "";
    const lista = editing() && cs.length ? `<div class="clist">${cs.map((c, k) => `<span class="cit">${String(c.tipo).startsWith("image/") ? `<img src="${esc(compUrl(c))}" alt="" loading="lazy">` : "<b>PDF</b>"}<button class="x" data-rmc="${i}" data-k="${k}" aria-label="Quitar comprobante ${k + 1}">×</button></span>`).join("")}</div>` : "";
    const estado = s.pagado ? `<span class="tag ok">Pagado${s.fecha ? " el " + fdate(s.fecha) : ""}</span>` : `<span class="tag pend">Pendiente</span>`;
    const adm = editing() ? `<div class="admin">
      <div class="r"><label>Concepto<input type="text" data-f="concepto" data-i="${i}" value="${esc(s.concepto)}"></label>
      <label>Monto<input type="number" inputmode="decimal" data-f="monto" data-i="${i}" value="${Number(s.monto) || 0}"></label></div>
      <div class="r"><label>Alias / CBU para pagar<input type="text" data-f="alias" data-i="${i}" value="${esc(s.alias)}" placeholder="ej. prosegur.pagos"></label>
      <label>Fecha de pago<input type="date" data-f="fecha" data-i="${i}" value="${esc(s.fecha || "")}"></label></div>
      <div class="acts">
        <label class="chk"><input type="checkbox" data-pag="${i}" ${s.pagado ? "checked" : ""}>Pagado</label>
        ${s.alias ? `<button class="btn ghost sm" data-copy="${i}">Copiar alias</button>` : ""}
        ${cs.length < MAXC ? `<label class="btn ghost sm" style="display:inline-block">Subir comprobantes (${cs.length}/${MAXC})<input type="file" data-up="${i}" accept="image/*,application/pdf" multiple hidden></label>` : `<span class="note">Máximo ${MAXC} comprobantes</span>`}
        <button class="btn ghost sm danger" data-del="${i}">Borrar servicio</button>
      </div>${lista}</div>` : "";
    return `<div class="svc"><div class="name">${esc(s.concepto)}</div><div class="amt num">${fmt(s.monto)}</div><div class="meta">${estado}${comp}</div>${adm}</div>`;
  }).join("");
  const L = $("list");
  L.querySelectorAll("[data-ver]").forEach(b => b.onclick = () => verComp(sv[+b.dataset.ver]));
  L.querySelectorAll("[data-f]").forEach(inp => inp.onchange = () => {
    const s = sv[+inp.dataset.i], f = inp.dataset.f;
    const v = f === "monto" ? Math.max(0, num(inp.value)) : f === "fecha" ? (inp.value || null) : inp.value.trim().slice(0, 120);
    guardarServicio(s, { [f]: v });
  });
  L.querySelectorAll("[data-pag]").forEach(cb => cb.onchange = () => { const s = sv[+cb.dataset.pag]; guardarServicio(s, { pagado: cb.checked, fecha: cb.checked ? (s.fecha || hoyISO()) : null }) });
  L.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copiar(sv[+b.dataset.copy].alias, "Alias copiado"));
  L.querySelectorAll("[data-up]").forEach(inp => inp.onchange = () => subir(sv[+inp.dataset.up], [...inp.files]));
  L.querySelectorAll("[data-rmc]").forEach(b => b.onclick = () => confirmar("¿Quitar este comprobante?", () => quitarComp(sv[+b.dataset.rmc].comps[+b.dataset.k])));
  L.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { const s = sv[+b.dataset.del]; confirmar(`¿Borrar "${s.concepto}" de ${m.titulo}?`, async () => { try { await ok_(sb.from("servicios").delete().match({ mes: s.mes, id: s.id })); toast("Servicio borrado"); refrescar() } catch (e) { toast("No se pudo borrar") } }) });
}
async function guardarServicio(s, cambios) {
  Object.assign(s, cambios); render();
  try { await ok_(sb.from("servicios").update(cambios).match({ mes: s.mes, id: s.id })); toast("Guardado") }
  catch (e) { toast("No se pudo guardar: " + e.message); refrescar() }
}
function verComp(s) {
  abrir(`<div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><b>${esc(s.concepto)} · ${fmt(s.monto)}</b><button class="btn ghost sm" id="bX">Cerrar</button></div>` + s.comps.map((c, k) => `<div class="note">Comprobante ${k + 1} de ${s.comps.length}</div>` + (String(c.tipo).startsWith("image/") ? `<img src="${esc(compUrl(c))}" alt="Comprobante ${k + 1} de ${esc(s.concepto)}">` : `<a class="comp" href="${esc(compUrl(c))}" target="_blank" rel="noopener">Abrir PDF</a>`)).join(""));
  $("bX").onclick = cerrar;
}
async function subir(s, files) {
  const libres = MAXC - s.comps.length;
  if (libres <= 0) { toast("Ya hay " + MAXC + " comprobantes en este servicio"); return }
  const lote = files.slice(0, libres); let ok = 0, err = 0;
  for (const [k, file] of lote.entries()) {
    if (file.size > 20 * 1024 * 1024) { err++; continue }
    toast(`Subiendo ${k + 1} de ${lote.length}…`);
    const id = crypto.randomUUID().replace(/-/g, "");
    const ext = (file.name.match(/\.[a-z0-9]{1,5}$/i) || [""])[0].toLowerCase();
    const path = `${s.mes}/${s.id}/${id}${ext}`;
    try {
      await ok_(sb.storage.from("comprobantes").upload(path, file, { contentType: file.type, upsert: false }));
      await ok_(sb.from("comprobantes").insert({ id, mes: s.mes, servicio: s.id, nombre: file.name.slice(0, 120), tipo: file.type, path }));
      ok++;
    } catch (e) { err++ }
  }
  if (ok && !s.pagado) await sb.from("servicios").update({ pagado: true, fecha: s.fecha || hoyISO() }).match({ mes: s.mes, id: s.id });
  toast(`${ok} comprobante${ok === 1 ? "" : "s"} cargado${ok === 1 ? "" : "s"}` + (err ? ` · ${err} no se pudo subir (máx. 20 MB)` : "") + (files.length > libres ? ` · se ignoraron ${files.length - libres} por superar ${MAXC}` : ""));
  refrescar();
}
async function quitarComp(c) {
  try {
    await ok_(sb.from("comprobantes").delete().eq("id", c.id));
    await sb.storage.from("comprobantes").remove([c.path]);
    toast("Comprobante quitado"); refrescar();
  } catch (e) { toast("No se pudo quitar") }
}

/* ---------- Deudas públicas y estado de cuenta ---------- */
$("p-res").onclick = () => { pubTab = "res"; sel = null; render() };
$("p-deu").onclick = () => { pubTab = "deu"; render() };
$("bBack").onclick = () => { sel = null; render(); window.scrollTo(0, 0) };

function renderDeudasPub() {
  const items = units.filter(u => tot(u) > 0), T = items.reduce((a, u) => a + tot(u), 0);
  $("pubDeu").innerHTML = `<div class="hero"><div><div class="eyebrow">Deuda total del edificio</div><div class="big num">${fmt(T)}</div></div><div class="stats num"><div><span class="eyebrow">Unidades con deuda</span><b>${items.length}</b></div><div><span class="eyebrow">Al día</span><b>${units.length - items.length}</b></div><div><span class="eyebrow">Actualizado</span><b>${esc(fdate(hoyISO()))}</b></div></div></div>
    <input type="search" id="pq" placeholder="Buscá tu unidad (ej. 7D)" autocomplete="off" style="width:100%;font:inherit;padding:11px;border-radius:10px;border:1px solid var(--line);background:var(--surface);color:var(--fg)">
    <div class="dlist" id="pdl"></div>
    <p class="note">Montos sin recargo. Del 1 al ${cfg.dia || 15} de cada mes se paga sin recargo; desde el ${(cfg.dia || 15) + 1} se suma un ${cfg.recargo ?? 10}%. Tocá tu unidad para ver tus pagos y deudas mes a mes.</p>`;
  const pinta = () => {
    const q = $("pq").value.trim().toUpperCase().replace(/\s/g, "");
    const l = q ? units.filter(u => u.id.includes(q)) : items;
    $("pdl").innerHTML = l.length ? l.map(u => `<button class="row" data-eu="${esc(u.id)}" style="width:100%;font:inherit;background:none;border:0;border-bottom:1px solid var(--line);color:inherit;cursor:pointer;text-align:left"><b>${esc(u.id)}</b><span class="num">${tot(u) > 0 ? fmt(tot(u)) : '<span class="tag ok">Al día</span>'} ›</span></button>`).join("") : '<div class="empty">No hay unidades que coincidan.</div>';
    $("pdl").querySelectorAll("[data-eu]").forEach(b => b.onclick = () => estadoCuenta(b.dataset.eu));
  };
  $("pq").oninput = pinta; pinta();
}

function movsDe(id) { return movs.filter(m => m.unidad === id) }
function linkUnidad(id) { return location.origin + location.pathname + "?u=" + encodeURIComponent(id) }
function textoEstado(u) {
  const ms = movsDe(u.id).slice(0, 12);
  let t = `Estado de cuenta · Unidad ${u.id} · ${cfg.edificio || "Consorcio"}\nAl ${fdate(hoyISO())}\n\n`;
  Object.keys(RUBROS).forEach(r => { if (Number(u[r])) t += `${RUBROS[r]}: ${fmt(u[r])}\n` });
  t += `SALDO ADEUDADO: ${fmt(Math.max(0, tot(u)))}\n`;
  if (pctRecargo() && tot(u) > 0) t += `Con recargo del ${pctRecargo()}%: ${fmt(totPagar(u))}\n`;
  if (ms.length) { t += `\nÚltimos movimientos:\n`; ms.forEach(m => t += `${fdate(m.fecha)} · ${m.tipo === "pago" ? "Pago" : "Deuda"} ${RUBROS[m.rubro].toLowerCase()}: ${m.tipo === "pago" ? "-" : ""}${fmt(m.monto)}${m.nota ? " (" + m.nota + ")" : ""}\n`) }
  if (cfg.alias) t += `\nPagá por transferencia al alias ${cfg.alias}${cfg.titular ? " (titular: " + cfg.titular + ")" : ""}.`;
  return t + `\nVer online: ${linkUnidad(u.id)}`;
}
function listaMovs(lista, editable) {
  if (!lista.length) return '<div class="empty">Sin movimientos registrados.</div>';
  return lista.map(m => `<div class="mov"><span class="d">${fdate(m.fecha)}</span><span class="n">${m.tipo === "pago" ? "Pago" : "Deuda"} · ${esc(RUBROS[m.rubro])}${m.nota ? `<br><span class="note">${esc(m.nota)}</span>` : ""}</span><span class="m num ${m.tipo}">${m.tipo === "pago" ? "−" : "+"}${fmt(m.monto)}</span>${editable ? `<div class="acc"><span class="note" style="margin-right:auto">${esc(m.unidad)} · ${esc(m.mes)}</span><button class="btn ghost sm" data-edm="${m.id}">Editar</button><button class="btn ghost sm danger" data-dlm="${m.id}">Borrar</button></div>` : ""}</div>`).join("");
}
function conectarMovs(el, despues) {
  el.querySelectorAll("[data-edm]").forEach(b => b.onclick = () => editarMov(movs.find(m => m.id == b.dataset.edm), despues));
  el.querySelectorAll("[data-dlm]").forEach(b => b.onclick = () => { const m = movs.find(x => x.id == b.dataset.dlm); confirmar(`¿Borrar ${m.tipo === "pago" ? "el pago" : "la deuda"} de ${fmt(m.monto)} (${m.unidad}, ${fdate(m.fecha)})?`, async () => { try { await ok_(sb.from("movimientos").delete().eq("id", m.id)); toast("Borrado"); await refrescar(); despues && despues() } catch (e) { toast("No se pudo borrar") } }) });
}
function compartirBtns(u) {
  return `<div class="btns"><button class="btn" id="bShare">Compartir</button><button class="btn ghost" id="bCopyEC">Copiar texto</button></div>`;
}
function conectarCompartir(u) {
  $("bShare").onclick = async () => {
    const txt = textoEstado(u), tel = String(u.tel || "").replace(/\D/g, "");
    if (navigator.share) { try { await navigator.share({ title: "Estado de cuenta " + u.id, text: txt }); return } catch (e) { if (e.name === "AbortError") return } }
    window.open("https://wa.me/" + (tel ? (tel.startsWith("54") ? tel : "549" + tel) : "") + "?text=" + encodeURIComponent(txt), "_blank", "noopener");
  };
  $("bCopyEC").onclick = () => copiar(textoEstado(u), "Estado de cuenta copiado");
}
function resumenUnidad(u) {
  return `<div>${Object.keys(RUBROS).filter(r => r !== "recargo" || Number(u.recargo)).map(r => `<div class="row"><span>${RUBROS[r]}</span><b class="num">${fmt(u[r])}</b></div>`).join("")}
    <div class="row"><span>Recargo ${pctRecargo() ? pctRecargo() + "% (desde el día " + ((cfg.dia || 15) + 1) + ")" : "(sin recargo hasta el día " + (cfg.dia || 15) + ")"}</span><b class="num">${fmt(totPagar(u) - Math.max(0, tot(u)))}</b></div>
    <div class="row total"><span>Total a pagar hoy</span><span class="num">${fmt(totPagar(u))}</span></div></div>`;
}
function estadoCuenta(id) {
  const u = unidad(id); if (!u) { toast("No existe la unidad " + id); return }
  const t = tot(u);
  abrir(`<div class="head"><div><div class="eyebrow">Estado de cuenta</div><h1>Unidad ${esc(u.id)}</h1></div><span class="tag ${t > 0 ? "debe" : "ok"}">${t > 0 ? "Debe" : "Al día"}</span></div>
    ${resumenUnidad(u)}
    <div class="eyebrow">Pagos y deudas</div><div>${listaMovs(movsDe(u.id), false)}</div>
    ${compartirBtns(u)}<button class="btn ghost" id="bClose">Cerrar</button>`);
  conectarCompartir(u); $("bClose").onclick = cerrar;
}

/* ---------- Administración: deudas por unidad ---------- */
$("f-all").onclick = () => { filtro = "all"; renderUnits() };
$("f-debe").onclick = () => { filtro = "debe"; renderUnits() };
$("q").oninput = () => renderUnits();
function renderUnits() {
  $("f-all").setAttribute("aria-pressed", filtro === "all"); $("f-debe").setAttribute("aria-pressed", filtro === "debe");
  const s = { e: 0, c: 0, x: 0, r: 0 }; units.forEach(u => { s.e += +u.expensas; s.c += +u.cochera; s.x += +u.extraord; s.r += +u.recargo });
  $("tot").textContent = fmt(s.e + s.c + s.x + s.r);
  $("totSplit").innerHTML = `<div><div class="eyebrow">Expensas</div><div class="v">${fmt(s.e)}</div></div><div><div class="eyebrow">Cocheras</div><div class="v">${fmt(s.c)}</div></div><div><div class="eyebrow">Gto. extraord.</div><div class="v">${fmt(s.x + s.r)}</div></div>`;
  const q = $("q").value.trim().toUpperCase().replace(/\s/g, "");
  const list = units.filter(u => q ? u.id.includes(q) : (filtro === "all" || tot(u) > 0));
  $("ugrid").innerHTML = !units.length ? '<div class="empty" style="grid-column:1/-1">Todavía no hay unidades cargadas.</div>' : !list.length ? '<div class="empty" style="grid-column:1/-1">No hay unidades que coincidan.</div>'
    : list.map(u => `<button class="chip ${tot(u) > 0 ? "debe" : ""}" data-u="${esc(u.id)}">${esc(u.id)}<small class="num">${tot(u) > 0 ? fmt(tot(u)).replace("$ ", "$") : tot(u) < 0 ? "a favor" : "al día"}</small></button>`).join("");
  $("ugrid").querySelectorAll("[data-u]").forEach(b => b.onclick = () => openUnit(b.dataset.u));
}
function openUnit(id) {
  const u = unidad(id); if (!u) return; const t = tot(u);
  abrir(`<div class="head"><div><div class="eyebrow">Unidad</div><h1>${esc(u.id)}</h1></div><span class="tag ${t > 0 ? "debe" : "ok"}">${t > 0 ? "Debe" : t < 0 ? "Saldo a favor" : "Al día"}</span></div>
    ${resumenUnidad(u)}
    <div class="note">Cuota mensual: expensas ${fmt(u.cuota_expensas)}${Number(u.cuota_cochera) ? " · cochera " + fmt(u.cuota_cochera) : ""} <button class="btn ghost sm" id="bCuotaU">Cambiar</button></div>
    <div class="btns"><button class="btn" id="bPago">Registrar pago</button><button class="btn ghost" id="bCargo">Agregar deuda</button></div>
    ${compartirBtns(u)}
    <div class="eyebrow">Historial</div><div id="uMovs">${listaMovs(movsDe(u.id), true)}</div>
    <button class="btn ghost" id="bClose">Cerrar</button>`);
  $("bPago").onclick = () => pagoForm(u.id);
  $("bCargo").onclick = () => cargoForm(u.id);
  $("bCuotaU").onclick = () => formulario("Cuota mensual · " + u.id, [{ id: "e", label: "Expensas por mes", type: "number", value: u.cuota_expensas }, { id: "c", label: "Cochera por mes", type: "number", value: u.cuota_cochera }], async v => { await ok_(sb.from("unidades").update({ cuota_expensas: Math.max(0, num(v.e)), cuota_cochera: Math.max(0, num(v.c)) }).eq("id", u.id)); toast("Cuota guardada"); await refrescar(); openUnit(u.id); return false });
  conectarCompartir(u); conectarMovs($("uMovs"), () => openUnit(u.id));
  $("bClose").onclick = cerrar;
}
const optsUnidades = () => units.map(u => [u.id, u.id + (tot(u) > 0 ? " · debe " + fmt(tot(u)) : "")]);
function pagoForm(id) {
  const u = id ? unidad(id) : null;
  abrir(`<div><div class="eyebrow">Registrar pago</div><h1>${u ? "Unidad " + esc(u.id) : "Nuevo pago"}</h1></div>
    ${u ? "" : `<label class="field"><span>Unidad</span><select id="pU">${optsUnidades().map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join("")}</select></label>`}
    <label class="field"><span>Fecha del pago</span><input type="date" id="pF" value="${hoyISO()}"></label>
    <div id="pRub"></div>
    <button class="btn ghost sm" id="pTodo" style="justify-self:start">Completar con toda la deuda</button>
    <label class="field"><span>Nota (opcional)</span><input type="text" id="pN" placeholder="Transferencia, efectivo, nº de operación…"></label>
    <div class="btns"><button class="btn" id="bPagoSave">Guardar pago</button><button class="btn ghost" id="bBack2">${u ? "Volver" : "Cancelar"}</button></div>
    <p class="err" id="pErr"></p>`);
  const cur = () => unidad(u ? u.id : $("pU").value);
  const pintar = () => { const x = cur(); $("pRub").innerHTML = Object.keys(RUBROS).filter(r => r !== "recargo" || Number(x.recargo) > 0).map(r => `<label class="field"><span>${RUBROS[r]} (debe ${fmt(Math.max(0, x[r]))})</span><input type="number" id="p-${r}" min="0" inputmode="decimal" placeholder="0"></label>`).join("") };
  pintar(); if (!u) $("pU").onchange = pintar;
  $("pTodo").onclick = () => { const x = cur(); Object.keys(RUBROS).forEach(r => { const i = $("p-" + r); if (i) i.value = Math.max(0, Number(x[r]) || 0) || "" }) };
  $("bBack2").onclick = () => u ? openUnit(u.id) : cerrar();
  $("bPagoSave").onclick = async () => {
    const x = cur(), f = $("pF").value || hoyISO(), nota = $("pN").value.trim().slice(0, 200);
    const rows = Object.keys(RUBROS).map(r => ({ r, m: Math.max(0, num($("p-" + r)?.value)) })).filter(o => o.m > 0)
      .map(o => ({ unidad: x.id, fecha: f, mes: f.slice(0, 7), tipo: "pago", rubro: o.r, monto: o.m, nota }));
    if (!rows.length) { $("pErr").textContent = "Ingresá al menos un monto."; return }
    const b = $("bPagoSave"); b.disabled = true; b.textContent = "Guardando…";
    try { await ok_(sb.from("movimientos").insert(rows)); toast("Pago registrado: " + fmt(suma(rows))); await refrescar(); u ? openUnit(x.id) : cerrar() }
    catch (e) { $("pErr").textContent = "No se pudo guardar: " + e.message; b.disabled = false; b.textContent = "Guardar pago" }
  };
}
function sumarMes(id, n) { let [y, m] = id.split("-").map(Number); m += n; while (m > 12) { m -= 12; y++ } while (m < 1) { m += 12; y-- } return y + "-" + String(m).padStart(2, "0") }
function cargoForm(id) {
  const u = id ? unidad(id) : null;
  abrir(`<div><div class="eyebrow">Agregar deuda / cargo</div><h1>${u ? "Unidad " + esc(u.id) : "Nueva deuda"}</h1></div>
    ${u ? "" : `<label class="field"><span>Unidad</span><select id="cU"><option value="*">Todas las unidades activas</option>${units.map(x => `<option value="${esc(x.id)}">${esc(x.id)}</option>`).join("")}</select></label>`}
    <label class="field"><span>Concepto</span><select id="cR">${Object.entries(RUBROS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
    <div class="grid2"><label class="field"><span>Monto por mes</span><input type="number" id="cM" min="0" inputmode="decimal" placeholder="0"></label>
    <label class="field"><span>Desde el mes</span><input type="month" id="cMes" value="${mesActual()}"></label></div>
    <label class="field"><span>Cantidad de meses (para cuotas o deudas futuras)</span><input type="number" id="cN" min="1" max="60" value="1" inputmode="numeric"></label>
    <label class="field"><span>Nota (opcional)</span><input type="text" id="cNo" placeholder="ej. Cuota 1/6 arreglo ascensor"></label>
    <p class="note">Usalo para deudas que no son la cuota fija (gastos extraordinarios, multas, deuda anterior) o para dejar cargadas cuotas de meses que vienen. La cuota fija de cada mes se suma sola.</p>
    <div class="btns"><button class="btn" id="bCSave">Guardar</button><button class="btn ghost" id="bBack3">${u ? "Volver" : "Cancelar"}</button></div>
    <p class="err" id="cErr"></p>`);
  $("bBack3").onclick = () => u ? openUnit(u.id) : cerrar();
  $("bCSave").onclick = async () => {
    const m = Math.max(0, num($("cM").value)), n = Math.min(60, Math.max(1, Math.round(num($("cN").value)) || 1)), desde = $("cMes").value, r = $("cR").value, nota = $("cNo").value.trim().slice(0, 180);
    if (!m) { $("cErr").textContent = "Ingresá el monto."; return }
    if (!/^\d{4}-\d{2}$/.test(desde)) { $("cErr").textContent = "Elegí el mes."; return }
    const ids = u ? [u.id] : $("cU").value === "*" ? units.filter(x => x.activa !== false).map(x => x.id) : [$("cU").value];
    const rows = [];
    ids.forEach(uid => { for (let k = 0; k < n; k++) { const mm = sumarMes(desde, k); rows.push({ unidad: uid, mes: mm, fecha: mm + "-01", tipo: "cargo", rubro: r, monto: m, nota: (nota || RUBROS[r]) + (n > 1 ? ` (${k + 1}/${n})` : "") }) } });
    const b = $("bCSave"); b.disabled = true; b.textContent = "Guardando…";
    try { await ok_(sb.from("movimientos").insert(rows)); toast(`${rows.length} cargo${rows.length === 1 ? "" : "s"} agregado${rows.length === 1 ? "" : "s"}`); await refrescar(); u ? openUnit(u.id) : cerrar() }
    catch (e) { $("cErr").textContent = "No se pudo guardar: " + e.message; b.disabled = false; b.textContent = "Guardar" }
  };
}
function editarMov(m, despues) {
  if (!m) return;
  formulario(`Editar ${m.tipo === "pago" ? "pago" : "deuda"} · ${m.unidad}`, [
    { id: "u", label: "Unidad", type: "select", value: m.unidad, options: units.map(u => [u.id, u.id]) },
    { id: "t", label: "Tipo", type: "select", value: m.tipo, options: [["pago", "Pago"], ["cargo", "Deuda / cargo"]] },
    { id: "r", label: "Concepto", type: "select", value: m.rubro, options: Object.entries(RUBROS) },
    { id: "m", label: "Monto", type: "number", value: m.monto },
    { id: "f", label: "Fecha", type: "date", value: m.fecha },
    { id: "me", label: "Mes al que corresponde", type: "month", value: m.mes },
    { id: "n", label: "Nota", value: m.nota }
  ], async v => {
    if (!/^\d{4}-\d{2}$/.test(v.me)) return "Elegí el mes.";
    await ok_(sb.from("movimientos").update({ unidad: v.u, tipo: v.t, rubro: v.r, monto: Math.max(0, num(v.m)), fecha: v.f || m.fecha, mes: v.me, nota: v.n.slice(0, 200), auto: false }).eq("id", m.id));
    toast("Guardado"); await refrescar(); despues && despues(); return !despues;
  });
}

/* ---------- Pagos y movimientos ---------- */
$("bNewPago").onclick = () => pagoForm(null);
$("bNewCargo").onclick = () => cargoForm(null);
["mvMes", "mvU", "mvTipo"].forEach(i => $(i).oninput = renderMovs);
function renderMovs() {
  const fm = $("mvMes").value, fu = $("mvU").value.trim().toUpperCase().replace(/\s/g, ""), ft = $("mvTipo").value;
  const l = movs.filter(m => (!fm || m.mes === fm) && (!fu || m.unidad.includes(fu)) && (!ft || m.tipo === ft));
  const pg = suma(l.filter(m => m.tipo === "pago")), cg = suma(l.filter(m => m.tipo === "cargo"));
  $("mvInfo").textContent = `${l.length} movimientos · pagos ${fmt(pg)} · deudas ${fmt(cg)}`;
  $("mvList").innerHTML = listaMovs(l.slice(0, 300), true) + (l.length > 300 ? `<p class="note">Mostrando 300 de ${l.length}. Filtrá por mes o unidad, o descargá el Excel.</p>` : "");
  conectarMovs($("mvList"));
}
$("bGenCargos").onclick = () => formulario("Generar cuotas del mes", [{ id: "m", label: "Mes", type: "month", value: mesActual() }], async v => {
  if (!/^\d{4}-\d{2}$/.test(v.m)) return "Elegí el mes.";
  if (!units.some(u => Number(u.cuota_expensas) || Number(u.cuota_cochera))) return "Primero cargá las cuotas mensuales de las unidades.";
  const n = await ok_(sb.rpc("generar_cargos", { p_mes: v.m }));
  toast(n ? `${n} cuotas agregadas a ${tituloMes(v.m)}` : "Las cuotas de ese mes ya estaban generadas"); refrescar();
});
$("bCuotas").onclick = () => {
  abrir(`<div class="head"><div><div class="eyebrow">Cuotas mensuales</div><h2>Se suman solas el día 1</h2></div><button class="btn ghost sm" id="bX">Cerrar</button></div>
    <div class="grid3"><input type="number" id="qAllE" inputmode="decimal" placeholder="Expensas p/ todas"><input type="number" id="qAllC" inputmode="decimal" placeholder="Cochera p/ todas"><button class="btn ghost sm" id="bQAll">Aplicar a todas</button></div>
    <div class="scroll"><table class="tbl"><thead><tr><th>Unidad</th><th>Expensas</th><th>Cochera</th><th>Activa</th></tr></thead><tbody>
    ${units.map(u => `<tr><td><b>${esc(u.id)}</b></td><td><input type="number" inputmode="decimal" data-qe="${esc(u.id)}" value="${Number(u.cuota_expensas) || ""}" placeholder="0"></td><td><input type="number" inputmode="decimal" data-qc="${esc(u.id)}" value="${Number(u.cuota_cochera) || ""}" placeholder="0"></td><td><input type="checkbox" data-qa="${esc(u.id)}" ${u.activa !== false ? "checked" : ""} style="width:20px;height:20px"></td></tr>`).join("")}
    </tbody></table></div><button class="btn" id="bQSave">Guardar cuotas</button><p class="err" id="qErr"></p>`);
  $("bX").onclick = cerrar;
  $("bQAll").onclick = () => { const e = $("qAllE").value, c = $("qAllC").value; if (e !== "") document.querySelectorAll("[data-qe]").forEach(i => i.value = e); if (c !== "") document.querySelectorAll("[data-qc]").forEach(i => i.value = c) };
  $("bQSave").onclick = async () => {
    const cambios = units.map(u => ({ id: u.id, cuota_expensas: Math.max(0, num(document.querySelector(`[data-qe="${CSS.escape(u.id)}"]`).value)), cuota_cochera: Math.max(0, num(document.querySelector(`[data-qc="${CSS.escape(u.id)}"]`).value)), activa: document.querySelector(`[data-qa="${CSS.escape(u.id)}"]`).checked }))
      .filter(c => { const u = unidad(c.id); return c.cuota_expensas !== Number(u.cuota_expensas) || c.cuota_cochera !== Number(u.cuota_cochera) || c.activa !== (u.activa !== false) });
    if (!cambios.length) { cerrar(); return }
    $("bQSave").disabled = true;
    try { for (const c of cambios) await ok_(sb.from("unidades").update({ cuota_expensas: c.cuota_expensas, cuota_cochera: c.cuota_cochera, activa: c.activa }).eq("id", c.id)); toast(`${cambios.length} unidades actualizadas`); cerrar(); refrescar() }
    catch (e) { $("qErr").textContent = "No se pudo guardar: " + e.message; $("bQSave").disabled = false }
  };
};

/* ---------- Ingresos y resumen ---------- */
const mesesIds = () => [...new Set([...meses.map(m => m.id), ...Object.keys(ingresos)])].sort().reverse();
const existeMes = id => !!ingresos[id] || meses.some(m => m.id === id);
function calc(id, depth = 0) {
  const ing = ingresos[id] || { items: [] }, items = ing.items || [];
  const egr = meses.find(m => m.id === id)?.servicios || [];
  const manual = typeof ing.saldo_anterior === "number" || (ing.saldo_anterior !== null && ing.saldo_anterior !== undefined && ing.saldo_anterior !== "");
  const p = sumarMes(id, -1);
  const sa = manual ? Number(ing.saldo_anterior) : (depth < 60 && existeMes(p) ? calc(p, depth + 1).saldo : 0);
  const tIng = suma(items), tE = suma(egr);
  return { items, egr, sa, manual, tIng, total: tIng + sa, tE, saldo: tIng + sa - tE };
}
function pillsMeses(el, s, fn) {
  $(el).innerHTML = mesesIds().map(id => `<button class="pill" data-mm="${esc(id)}" aria-pressed="${id === s}">${esc(tituloMes(id))}</button>`).join("");
  $(el).querySelectorAll("[data-mm]").forEach(b => b.onclick = () => fn(b.dataset.mm));
}
let wq = Promise.resolve();
function guardarIng(id) {
  const d = ingresos[id] || { items: [] };
  const row = { mes: id, items: d.items, saldo_anterior: d.saldo_anterior ?? null };
  wq = wq.then(() => ok_(sb.from("ingresos").upsert(row))).catch(() => toast("No se pudo guardar el ingreso"));
}
function renderIngresos() {
  const ids = mesesIds(); if (!selI || !ids.includes(selI)) selI = ids[0];
  pillsMeses("iMonths", selI, id => { selI = id; renderIngresos() });
  if (!selI) { $("iList").innerHTML = '<div class="empty">Creá un mes en la pestaña Servicios.</div>'; return }
  if (document.activeElement && $("v-ingresos").contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
  const c = calc(selI); const ing = ingresos[selI] || (ingresos[selI] = { items: [] });
  $("iTit").textContent = "Ingresos · " + tituloMes(selI); $("iTot").textContent = fmt(c.total);
  $("iList").innerHTML = c.items.length ? c.items.map((x, k) => `<div class="row" style="display:grid;grid-template-columns:1fr 130px 36px;gap:8px">
      <input type="text" id="ic-${k}" data-ic="${k}" value="${esc(x.concepto)}" aria-label="Concepto">
      <input type="number" inputmode="decimal" data-im="${k}" value="${Number(x.monto) || 0}" aria-label="Monto">
      <button class="btn ghost sm danger" data-idel="${k}" aria-label="Borrar ingreso">×</button></div>`).join("") + `<div class="row total"><span>Subtotal ingresos del mes</span><span class="num">${fmt(c.tIng)}</span></div>`
    : '<div class="empty">Todavía no hay ingresos en este mes. Agregá uno o copiá los conceptos del mes anterior.</div>';
  const pi = ingresos[sumarMes(selI, -1)]; $("bIngCopy").hidden = !!c.items.length || !(pi && pi.items && pi.items.length);
  const pm = movs.filter(m => m.tipo === "pago" && m.mes === selI), por = {};
  pm.forEach(m => por[m.rubro] = (por[m.rubro] || 0) + Number(m.monto));
  $("iPagos").innerHTML = `<div class="eyebrow">Cobrado a vecinos en ${esc(tituloMes(selI))} (pagos registrados)</div>` + (pm.length ? Object.entries(por).map(([r, v]) => `<div class="row"><span>${RUBROS[r]}</span><b class="num">${fmt(v)}</b></div>`).join("") + `<div class="row total"><span>Total cobrado (${pm.length} pagos)</span><span class="num">${fmt(suma(pm))}</span></div><button class="btn ghost sm" id="bIngPagos">Agregar estos totales como ingresos</button>` : '<div class="note">No hay pagos registrados en este mes.</div>');
  if ($("bIngPagos")) $("bIngPagos").onclick = () => { Object.entries(por).forEach(([r, v]) => ing.items.push({ concepto: "Cobro " + RUBROS[r].toLowerCase() + " (pagos registrados)", monto: Math.round(v * 100) / 100 })); guardarIng(selI); renderIngresos(); renderResumen(); toast("Ingresos agregados") };
  $("iSaldo").innerHTML = `<div class="row"><span>Saldo del mes anterior ${c.manual ? "(cargado a mano)" : "(automático)"}</span><b class="num">${fmt(c.sa)}</b></div>
    <label class="field"><span>Cargar el saldo a mano (solo si el automático no corresponde)</span><input type="number" inputmode="decimal" id="iSA" value="${c.manual ? c.sa : ""}" placeholder="Automático"></label>
    ${c.manual ? '<button class="btn ghost sm" id="bSAauto">Volver al automático</button>' : ""}`;
  const L = $("iList");
  L.querySelectorAll("[data-ic]").forEach(i => i.onchange = () => { ing.items[+i.dataset.ic].concepto = i.value.trim().slice(0, 120); guardarIng(selI) });
  L.querySelectorAll("[data-im]").forEach(i => i.onchange = () => { ing.items[+i.dataset.im].monto = Math.max(0, num(i.value)); guardarIng(selI); i.blur(); renderIngresos(); renderResumen() });
  L.querySelectorAll("[data-idel]").forEach(b => b.onclick = () => confirmar(`¿Borrar "${ing.items[+b.dataset.idel].concepto || "este ingreso"}"?`, () => { ing.items.splice(+b.dataset.idel, 1); guardarIng(selI); renderIngresos(); renderResumen() }));
  $("iSA").onchange = () => { const v = $("iSA").value.trim(); ing.saldo_anterior = v === "" ? null : num(v); guardarIng(selI); $("iSA").blur(); renderIngresos(); renderResumen() };
  if ($("bSAauto")) $("bSAauto").onclick = () => { ing.saldo_anterior = null; guardarIng(selI); renderIngresos(); renderResumen() };
}
$("bIngAdd").onclick = () => { if (!selI) return; const ing = ingresos[selI] || (ingresos[selI] = { items: [] }); ing.items.push({ concepto: "", monto: 0 }); guardarIng(selI); renderIngresos(); $("ic-" + (ing.items.length - 1))?.focus() };
$("bIngCopy").onclick = () => { const pi = ingresos[sumarMes(selI, -1)]; if (!pi) return; ingresos[selI] = { items: pi.items.map(x => ({ concepto: x.concepto, monto: 0 })), saldo_anterior: null }; guardarIng(selI); renderIngresos(); toast("Conceptos copiados: completá los montos") };
function deudasTot() { const d = { c: 0, e: 0, x: 0 }; units.forEach(u => { d.c += +u.cochera; d.e += +u.expensas; d.x += +u.extraord + +u.recargo }); return d }
function textoResumen(id) {
  const c = calc(id); let t = `RESUMEN ${tituloMes(id).toUpperCase()}\n\nINGRESOS\n`;
  c.items.forEach(x => t += `${x.concepto}: ${fmt(x.monto)}\n`);
  t += `Saldo mes anterior: ${fmt(c.sa)}\nTOTAL INGRESOS: ${fmt(c.total)}\n\nEGRESOS\n`;
  c.egr.forEach(x => t += `${x.concepto}: ${fmt(x.monto)}\n`);
  return t + `TOTAL EGRESOS: ${fmt(c.tE)}\n\nSALDO DE CAJA: ${fmt(c.saldo)}`;
}
function renderResumen() {
  const ids = mesesIds(); if (!selR || !ids.includes(selR)) selR = ids[0];
  pillsMeses("rMonths", selR, id => { selR = id; renderResumen() });
  if (!selR) return;
  const c = calc(selR);
  $("mTit").textContent = "Resumen " + tituloMes(selR); $("mSaldo").textContent = fmt(c.saldo);
  $("mIng").innerHTML = c.items.map(x => `<div class="row"><span class="c">${esc(x.concepto)}</span><span class="num">${fmt(x.monto)}</span></div>`).join("") + `<div class="row"><span class="c">Saldo mes anterior</span><span class="num">${fmt(c.sa)}</span></div><div class="row total"><span>Total ingresos</span><span class="num">${fmt(c.total)}</span></div>`;
  $("mEgr").innerHTML = c.egr.map(x => `<div class="row"><span class="c">${esc(x.concepto)} ${x.pagado ? '<span class="tag ok">Pagado</span>' : '<span class="tag pend">Pendiente</span>'}</span><span class="num">${fmt(x.monto)}</span></div>`).join("") + `<div class="row total"><span>Total egresos</span><span class="num">${fmt(c.tE)}</span></div>`;
  const d = deudasTot();
  $("mDeu").innerHTML = `<div class="row"><span>Deudas cocheras</span><span class="num">${fmt(d.c)}</span></div><div class="row"><span>Deudas edificio (expensas)</span><span class="num">${fmt(d.e)}</span></div><div class="row"><span>Deudas gastos extraordinarios</span><span class="num">${fmt(d.x)}</span></div><div class="row total"><span>Total adeudado</span><span class="num">${fmt(d.c + d.e + d.x)}</span></div>`;
}
$("bCopyRes").onclick = () => copiar(textoResumen(selR), "Resumen copiado");

/* ---------- Avisos ---------- */
const NIVELES = { 1: "Recordatorio", 2: "Aviso de mora", 3: "Aviso previo a acciones legales" };
function vencido() { return new Date().getDate() > (cfg.dia || 15) }
function pctRecargo() { return vencido() ? Number(cfg.recargo ?? 10) || 0 : 0 }
function totPagar(u) { return Math.round(Math.max(0, tot(u)) * (1 + pctRecargo() / 100)) }
function recargoTxt(u) { return pctRecargo() ? ` Por pago fuera de término (después del día ${cfg.dia || 15}) corresponde un recargo del ${pctRecargo()}%: total a pagar ${fmt(totPagar(u))}.` : ` Pagando hasta el día ${cfg.dia || 15} no tiene recargo; desde el día ${(cfg.dia || 15) + 1} se aplica un ${cfg.recargo ?? 10}%.` }
function nivelSugerido(u) {
  const ult = u.ultimoAviso;
  if (!ult) return vencido() ? 2 : 1;
  const dias = (Date.now() - new Date(ult.fecha).getTime()) / 864e5;
  return Math.min(3, (ult.nivel || 1) + (dias >= 7 ? 1 : 0)) || 1;
}
function detalle(u) { return Object.keys(RUBROS).filter(r => Number(u[r]) > 0).map(r => RUBROS[r].toLowerCase() + " " + fmt(u[r])).join(", ") }
function pagoTxt() { return cfg.alias ? `por transferencia al alias ${cfg.alias}${cfg.titular ? " (titular: " + cfg.titular + ")" : ""}` : "por los medios habituales de la administración" }
function textoAviso(u, n) {
  const T = fmt(tot(u)), L = `\nVer detalle: ${linkUnidad(u.id)}`;
  if (n === 1) return `Hola! Le recordamos que la unidad ${u.id} registra un saldo pendiente de ${T} (${detalle(u)}).${recargoTxt(u)}\nPuede abonarlo ${pagoTxt()}.\nSi ya pagó, envíenos el comprobante y desestime este mensaje. ¡Muchas gracias!${L}\nAdministración del consorcio`;
  if (n === 2) return `Estimado/a propietario/a de la unidad ${u.id}:\nVencido el plazo de pago (día ${cfg.dia || 15} de cada mes), la unidad registra una deuda de ${T} (${detalle(u)}).${recargoTxt(u)}\nLe recordamos que, según el reglamento de copropiedad, las sumas en mora generan los intereses que fija el reglamento o la asamblea.\nLe solicitamos regularizar dentro de los próximos 10 días ${pagoTxt()}. Si necesita un plan de pagos, comuníquese con la administración.${L}\nAdministración del consorcio`;
  return `Estimado/a propietario/a de la unidad ${u.id}:\nA la fecha la unidad registra una deuda de ${T} (${detalle(u)}), pese a los avisos enviados.${recargoTxt(u)}\nLe informamos que, conforme al art. 2048 del Código Civil y Comercial de la Nación, el certificado de deuda emitido por la administración constituye título ejecutivo, lo que habilita su cobro por vía judicial (juicio ejecutivo), con intereses y costas a cargo del deudor.\nAntes de enviar la intimación formal por carta documento, lo invitamos a regularizar o acordar un plan de pagos dentro de los próximos 5 días hábiles, ${pagoTxt()}.${L}\nAdministración del consorcio`;
}
const telLimpio = t => String(t || "").replace(/\D/g, "");
const waNum = t => { const tel = telLimpio(t); return tel.startsWith("54") ? tel : "549" + tel };
async function guardarPriv(id, cambios) { await ok_(sb.from("unidades_privado").upsert({ unidad: id, ...(priv[id] || {}), ...cambios })); priv[id] = { ...(priv[id] || { unidad: id }), ...cambios }; const u = unidad(id); if (u) { if ("tel" in cambios) u.tel = cambios.tel; if ("email" in cambios) u.email = cambios.email; if ("ultimo_aviso" in cambios) u.ultimoAviso = cambios.ultimo_aviso } }
let avisosIni = false;
function renderAvisos() {
  if (!avisosIni) { $("cDia").value = cfg.dia || 15; $("cRec").value = cfg.recargo ?? 10; avisosIni = true }
  if (document.activeElement && $("aList").contains(document.activeElement)) return;
  const deudores = units.filter(u => tot(u) > 0).sort((a, b) => tot(b) - tot(a));
  $("aTit").textContent = `${deudores.length} unidades con deuda` + (vencido() ? " · vencido" : "");
  if (!deudores.length) { $("aList").innerHTML = '<div class="empty">No hay unidades con deuda.</div>'; return }
  $("aList").innerHTML = deudores.map(u => {
    const n = nivelSugerido(u), ult = u.ultimoAviso;
    return `<div class="row" style="display:grid;gap:8px">
      <div style="display:flex;justify-content:space-between;gap:12px"><b>${esc(u.id)}</b><b class="num">${fmt(totPagar(u))}</b></div>
      <div class="note">${ult ? `Último aviso: nivel ${ult.nivel} el ${new Date(ult.fecha).toLocaleDateString("es-AR")}` : "Sin avisos enviados"}</div>
      <div class="btns"><input type="text" inputmode="tel" id="tel-${esc(u.id)}" data-tel="${esc(u.id)}" placeholder="WhatsApp (ej. 3415551234)" value="${esc(u.tel)}">
      <select id="niv-${esc(u.id)}">${[1, 2, 3].map(k => `<option value="${k}" ${k === n ? "selected" : ""}>${k}. ${NIVELES[k]}</option>`).join("")}</select></div>
      <input type="email" inputmode="email" data-mail="${esc(u.id)}" placeholder="Correo del propietario/inquilino" value="${esc(u.email)}">
      <div class="btns"><a class="btn" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="#" data-wa="${esc(u.id)}">Enviar por WhatsApp</a><button class="btn ghost" data-cp="${esc(u.id)}">Copiar texto</button></div>
    </div>` }).join("");
  const L = $("aList");
  L.querySelectorAll("[data-tel]").forEach(i => i.onchange = async () => { try { await guardarPriv(i.dataset.tel, { tel: i.value.trim().slice(0, 30) }); toast("Teléfono guardado") } catch (e) { toast("No se pudo guardar el teléfono") } });
  L.querySelectorAll("[data-mail]").forEach(i => i.onchange = async () => { const v = i.value.trim().slice(0, 120); if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast("Revisá el correo: no parece válido"); return } try { await guardarPriv(i.dataset.mail, { email: v }); toast("Correo guardado") } catch (e) { toast("No se pudo guardar el correo") } });
  const nivelDe = id => Number($("niv-" + id).value) || 1;
  L.querySelectorAll("[data-cp]").forEach(b => b.onclick = () => { const u = unidad(b.dataset.cp); copiar(textoAviso(u, nivelDe(u.id)), "Texto copiado"); registrar(u, nivelDe(u.id)) });
  L.querySelectorAll("[data-wa]").forEach(a => {
    const u = unidad(a.dataset.wa);
    const upd = () => { const tel = telLimpio($("tel-" + u.id).value); a.href = tel ? "https://wa.me/" + waNum(tel) + "?text=" + encodeURIComponent(textoAviso(u, nivelDe(u.id))) : "#" }; upd();
    $("tel-" + u.id).addEventListener("input", upd); $("niv-" + u.id).addEventListener("change", upd);
    a.onclick = e => { if (a.getAttribute("href") === "#") { e.preventDefault(); toast("Cargá el WhatsApp de la unidad"); return } registrar(u, nivelDe(u.id)) };
  });
}
async function registrar(u, n) { const f = new Date().toISOString(); try { await guardarPriv(u.id, { ultimo_aviso: { nivel: n, fecha: f, canal: "whatsapp" } }); await sb.from("avisos").insert({ unidad: u.id, nivel: n, monto: tot(u), canal: "whatsapp", fecha: f }) } catch (e) {} }
let colaSaltadas = new Set();
function pendientesRapido() { return units.filter(u => tot(u) > 0 && telLimpio(u.tel) && !colaSaltadas.has(u.id) && (!u.ultimoAviso || (Date.now() - new Date(u.ultimoAviso.fecha).getTime()) / 864e5 >= 7)).sort((a, b) => tot(b) - tot(a)) }
function abrirRapido() {
  const cola = pendientesRapido(), sinTel = units.filter(u => tot(u) > 0 && !telLimpio(u.tel)).length;
  if (!cola.length) { abrir(`<h2>No quedan avisos por enviar</h2><p class="note">${sinTel ? `${sinTel} unidades con deuda no tienen WhatsApp cargado.` : "Todas las unidades con deuda recibieron aviso en los últimos 7 días."}</p><button class="btn ghost" id="rClose">Cerrar</button>`); $("rClose").onclick = () => { colaSaltadas.clear(); cerrar() }; return }
  const u = cola[0], n = nivelSugerido(u);
  abrir(`<div class="head"><div><div class="eyebrow">Envío rápido · quedan ${cola.length}</div><h1>Unidad ${esc(u.id)} · ${fmt(totPagar(u))}</h1></div><span class="tag debe">Nivel ${n}</span></div>
    <div class="msg" id="rMsg"></div>
    <a class="btn" id="rSend" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${waNum(u.tel)}?text=${encodeURIComponent(textoAviso(u, n))}">Enviar por WhatsApp</a>
    <div class="btns"><button class="btn ghost" id="rSkip">Saltar</button><button class="btn ghost" id="rClose">Terminar</button></div>`);
  $("rMsg").textContent = textoAviso(u, n);
  $("rSend").onclick = () => { registrar(u, n); colaSaltadas.add(u.id); setTimeout(abrirRapido, 400) };
  $("rSkip").onclick = () => { colaSaltadas.add(u.id); abrirRapido() };
  $("rClose").onclick = () => { colaSaltadas.clear(); cerrar() };
}
$("bRapido").onclick = () => { colaSaltadas.clear(); abrirRapido() };
$("cSave").onclick = async () => {
  const d = { dia: Math.min(28, Math.max(1, Math.round(num($("cDia").value)) || 15)), recargo: Math.min(100, Math.max(0, num($("cRec").value))) };
  try { await ok_(sb.from("config").update(d).eq("id", 1)); Object.assign(cfg, d); toast("Guardado"); renderTodo() } catch (e) { toast("No se pudo guardar") }
};

/* ---------- Herramientas de servicios ---------- */
$("bView").onclick = () => { viewAsNeighbor = !viewAsNeighbor; render() };
$("bName").onclick = () => formulario("Nombre del edificio", [{ id: "n", label: "Nombre", value: cfg.edificio }], async v => { if (!v.n) return "Escribí un nombre."; await ok_(sb.from("config").update({ edificio: v.n.slice(0, 80) }).eq("id", 1)); cfg.edificio = v.n.slice(0, 80); render() });
$("bPay").onclick = () => formulario("Datos de pago para los vecinos", [{ id: "a", label: "Alias", value: cfg.alias }, { id: "t", label: "Titular", value: cfg.titular }, { id: "c", label: "CBU (opcional)", value: cfg.cbu }, { id: "w", label: "WhatsApp de la administración (opcional)", value: cfg.whatsapp }], async v => {
  const d = { alias: v.a.slice(0, 80), titular: v.t.slice(0, 80), cbu: v.c.replace(/\D/g, "").slice(0, 22), whatsapp: v.w.slice(0, 30) };
  await ok_(sb.from("config").update(d).eq("id", 1)); Object.assign(cfg, d); renderTodo(); toast("Datos de pago guardados");
});
$("bAdd").onclick = () => {
  if (!mes()) { toast("Primero abrí un mes"); return }
  const m = mes();
  formulario("Agregar servicio a " + m.titulo, [{ id: "c", label: "Concepto" }, { id: "m", label: "Monto", type: "number" }, { id: "a", label: "Alias / CBU (opcional)" }], async v => {
    if (!v.c) return "Escribí el concepto.";
    await ok_(sb.from("servicios").insert({ mes: m.id, id: "s" + Date.now(), orden: m.servicios.length, concepto: v.c.slice(0, 120), monto: Math.max(0, num(v.m)), alias: v.a.slice(0, 80) }));
    toast("Servicio agregado"); refrescar();
  });
};
$("bMonth").onclick = () => formulario("Nuevo mes (copia los servicios y alias del mes abierto o del último, sin pagos)", [{ id: "m", label: "Mes", type: "month", value: mesActual() }], async v => {
  if (!/^\d{4}-\d{2}$/.test(v.m)) return "Elegí el mes.";
  if (meses.some(x => x.id === v.m)) return "Ese mes ya existe.";
  const base = (mes() || [...meses].sort((a, b) => b.id.localeCompare(a.id))[0])?.servicios || [];
  await ok_(sb.from("meses").insert({ id: v.m, titulo: tituloMes(v.m) }));
  if (base.length) await ok_(sb.from("servicios").insert(base.map((s, i) => ({ mes: v.m, id: "s" + (i + 1), orden: i, concepto: s.concepto, monto: s.monto, alias: s.alias }))));
  sel = v.m; toast("Mes creado"); await refrescar();
});

/* ---------- Ingreso de administración ---------- */
/* ---------- Accesos de vecinos (administración) ---------- */
async function cargarVecinos() {
  const { data, error } = await sb.rpc("listar_vecinos");
  if (error) { $("acList").innerHTML = '<div class="empty">No se pudo cargar la lista de accesos.</div>'; return }
  vecinos = data || []; renderAccesos();
}
const telVer = t => { const s = String(t || ""); return s.length === 10 ? s.slice(0, 3) + " " + s.slice(3, 6) + "-" + s.slice(6) : s };
function textoCodigo(v, cod) {
  return `Hola${v.nombre ? " " + v.nombre : ""}! Este es tu acceso a la app del ${cfg.edificio || "consorcio"}${v.unidad ? " (unidad " + v.unidad + ")" : ""}.\n\nEntrá a ${location.origin + location.pathname}, tocá "Ingresar" y usá:\n• Número: ${v.telefono}\n• Código: ${cod}\n\nNo compartas el código.`;
}
function mostrarCodigo(v, cod) {
  abrir(`<div class="head"><div><div class="eyebrow">Acceso de ${esc(v.unidad || "vecino")}</div><h2>Código: <span class="num">${esc(cod)}</span></h2></div><button class="btn ghost sm" id="bX">Cerrar</button></div>
    <p class="note">Mandáselo a <b>${esc(v.nombre || telVer(v.telefono))}</b>. Por seguridad no se vuelve a mostrar: si lo pierde, generá uno nuevo.</p>
    <div class="btns"><a class="btn" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/${waNum(v.telefono)}?text=${encodeURIComponent(textoCodigo(v, cod))}">Enviar por WhatsApp</a><button class="btn ghost" id="bCpCod">Copiar mensaje</button></div>`);
  $("bX").onclick = cerrar; $("bCpCod").onclick = () => copiar(textoCodigo(v, cod), "Mensaje copiado");
}
function altaVecino(v0) {
  const v = v0 || {};
  formulario(v0 ? "Editar vecino · genera un código nuevo" : "Agregar vecino", [
    { id: "t", label: "WhatsApp (10 dígitos, ej. 3415551234)", value: v.telefono || "", type: "tel" },
    { id: "u", label: "Unidad", type: "select", value: v.unidad || "", options: [["", "Sin unidad"], ...units.map(u => [u.id, u.id + (u.propietario ? " · " + u.propietario : "")])] },
    { id: "n", label: "Nombre (opcional)", value: v.nombre || "" }
  ], async x => {
    const tel = telLimpio(x.t).slice(-10);
    if (tel.length !== 10) return "Escribí el número con característica, sin 0 ni 15 (10 dígitos).";
    if (!v0 && vecinos.some(y => y.telefono === tel)) return "Ese número ya tiene acceso. Usá \"Nuevo código\" en su fila.";
    const cod = await ok_(sb.rpc("alta_vecino", { p_tel: tel, p_unidad: x.u, p_nombre: x.n.slice(0, 80) }));
    await cargarVecinos();
    setTimeout(() => mostrarCodigo({ telefono: tel, unidad: x.u, nombre: x.n }, cod), 0);
  });
}
function renderAccesos() {
  $("cPriv").checked = !!cfg.acceso_privado;
  const act = vecinos.filter(v => !v.bloqueado).length;
  $("acTit").textContent = `${act} con acceso` + (vecinos.length - act ? ` · ${vecinos.length - act} bloqueado${vecinos.length - act === 1 ? "" : "s"}` : "");
  const q = $("acQ").value.trim().toLowerCase(), qd = q.replace(/\D/g, "");
  const list = vecinos.filter(v => !q || (v.unidad || "").toLowerCase().includes(q) || (v.nombre || "").toLowerCase().includes(q) || (qd && v.telefono.includes(qd)));
  if (!vecinos.length) { $("acList").innerHTML = '<div class="empty">Todavía no cargaste vecinos. Tocá "Agregar vecino".</div>'; return }
  if (!list.length) { $("acList").innerHTML = '<div class="empty">No hay vecinos que coincidan.</div>'; return }
  $("acList").innerHTML = list.map((v, i) => `<div class="row" style="display:grid;gap:8px;${v.bloqueado ? "opacity:.7" : ""}">
    <div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><b>${esc(v.unidad || "Sin unidad")}${v.nombre ? " · " + esc(v.nombre) : ""}</b>
      <span class="tag ${v.bloqueado ? "" : "ok"}" ${v.bloqueado ? 'style="background:var(--debt-bg);color:var(--debt)"' : ""}>${v.bloqueado ? "Bloqueado" : "Activo"}</span></div>
    <div class="note">WhatsApp <a href="https://wa.me/${waNum(v.telefono)}" target="_blank" rel="noopener" class="num">${esc(telVer(v.telefono))}</a> · ${v.bloqueado ? "Bloqueado el " + new Date(v.bloqueado_en).toLocaleDateString("es-AR") : v.ultimo_ingreso ? "Último ingreso " + new Date(v.ultimo_ingreso).toLocaleDateString("es-AR") : "Todavía no ingresó"}</div>
    <div class="btns">${v.bloqueado ? `<button class="btn" data-ac-desb="${i}">Desbloquear</button>` : `<button class="btn" data-ac-bloq="${i}" style="background:var(--danger)">Bloquear</button>`}
      <button class="btn ghost" data-ac-cod="${i}">Nuevo código</button><button class="btn ghost" data-ac-ed="${i}">Editar</button><button class="btn ghost" data-ac-del="${i}">Borrar</button></div>
  </div>`).join("");
  const L = $("acList"), V = el => list[+el.dataset[Object.keys(el.dataset)[0]]];
  const bloquear = async (v, b) => { try { await ok_(sb.rpc("bloquear_vecino", { p_tel: v.telefono, p_bloquear: b })); toast(b ? "Acceso bloqueado" : "Acceso reactivado"); cargarVecinos() } catch (e) { toast("No se pudo cambiar el acceso") } };
  L.querySelectorAll("[data-ac-bloq]").forEach(b => b.onclick = () => { const v = V(b); confirmar(`¿Bloquear el acceso de ${v.unidad || ""} ${v.nombre || telVer(v.telefono)}? Se cierra su sesión y ya no podrá ingresar.`, () => bloquear(v, true)) });
  L.querySelectorAll("[data-ac-desb]").forEach(b => b.onclick = () => bloquear(V(b), false));
  L.querySelectorAll("[data-ac-cod]").forEach(b => b.onclick = () => { const v = V(b); confirmar(`¿Generar un código nuevo para ${v.nombre || telVer(v.telefono)}? El anterior deja de servir.`, async () => { try { const cod = await ok_(sb.rpc("alta_vecino", { p_tel: v.telefono, p_unidad: v.unidad || "", p_nombre: v.nombre || "" })); await cargarVecinos(); mostrarCodigo(v, cod) } catch (e) { toast("No se pudo generar el código") } }) });
  L.querySelectorAll("[data-ac-ed]").forEach(b => b.onclick = () => altaVecino(V(b)));
  L.querySelectorAll("[data-ac-del]").forEach(b => b.onclick = () => { const v = V(b); confirmar(`¿Borrar a ${v.nombre || telVer(v.telefono)} de la lista? Pierde el acceso. (Para alguien que se mudó conviene Bloquear: queda el registro.)`, async () => { try { await ok_(sb.rpc("borrar_vecino", { p_tel: v.telefono })); toast("Vecino borrado"); cargarVecinos() } catch (e) { toast("No se pudo borrar") } }) });
}
$("bAltaV").onclick = () => altaVecino();
$("acQ").oninput = renderAccesos;
$("cPriv").onchange = () => {
  const on = $("cPriv").checked;
  const aplicar = async () => { try { await ok_(sb.from("config").update({ acceso_privado: on }).eq("id", 1)); cfg.acceso_privado = on; $("cPriv").checked = on; toast(on ? "Ahora solo ven los vecinos con acceso" : "La app vuelve a ser pública") } catch (e) { $("cPriv").checked = !on; toast("No se pudo cambiar: " + (e?.message || "error")) } };
  if (on) { $("cPriv").checked = false; confirmar(`¿Exigir ingreso? Solo van a poder ver la app los ${vecinos.filter(v => !v.bloqueado).length} vecinos con acceso activo.`, aplicar) }
  else aplicar();
};

/* ---------- Ingreso de vecinos (WhatsApp + código) ---------- */
function ingresoVecino() {
  abrir(`<div class="head"><div><div class="eyebrow">Vecinos</div><h2>Ingresar</h2></div><button class="btn ghost sm" id="bX">Cerrar</button></div>
    <div class="login"><label class="field"><span>Tu número de WhatsApp</span><input type="tel" inputmode="tel" id="vT" autocomplete="tel" placeholder="ej. 3415551234"></label>
    <label class="field"><span>Código de 6 dígitos</span><input type="text" inputmode="numeric" id="vC" maxlength="6" autocomplete="one-time-code" placeholder="123456"></label>
    <button class="btn" id="vIn">Ingresar</button>
    <p class="err" id="vErr"></p><p class="note">El código te lo da la administración. Si no lo tenés o no funciona, pedíselo por WhatsApp.</p>
    <button class="btn ghost sm" id="vAdm">Soy de la administración</button></div>`);
  $("bX").onclick = cerrar; $("vAdm").onclick = ingresoAdmin;
  $("vIn").onclick = async () => {
    const b = $("vIn"); b.disabled = true; $("vErr").textContent = "";
    try {
      const r = await fetch(CONSORCIO.url + "/functions/v1/ingreso-vecino", { method: "POST", headers: { "content-type": "application/json", apikey: CONSORCIO.key }, body: JSON.stringify({ telefono: $("vT").value, codigo: $("vC").value }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.access_token) { $("vErr").textContent = d.error || "No se pudo ingresar. Probá de nuevo."; b.disabled = false; return }
      await ok_(sb.auth.setSession({ access_token: d.access_token, refresh_token: d.refresh_token }));
      cerrar(); toast("¡Listo! Ya ingresaste");
    } catch (e) { $("vErr").textContent = "Sin conexión. Probá de nuevo en un momento."; b.disabled = false }
  };
}
$("bGate").onclick = ingresoVecino;
$("bLogin").onclick = () => {
  if (user) { confirmar(esVecino() ? "¿Cerrar tu sesión?" : "¿Cerrar la sesión de administración?", async () => { await sb.auth.signOut(); location.reload() }); return }
  ingresoVecino();
};
function ingresoAdmin() {
  abrir(`<div class="head"><div><div class="eyebrow">Administración</div><h2>Ingresar</h2></div><button class="btn ghost sm" id="bX">Cerrar</button></div>
    <div class="login"><label class="field"><span>Correo</span><input type="email" id="lE" autocomplete="username"></label>
    <label class="field"><span>Contraseña</span><input type="password" id="lP" autocomplete="current-password"></label>
    <button class="btn" id="lIn">Ingresar</button>
    <div class="btns"><button class="btn ghost sm" id="lUp">Crear cuenta</button><button class="btn ghost sm" id="lRe">Olvidé mi contraseña</button></div>
    <p class="err" id="lErr"></p><button class="btn ghost sm" id="lVec">Soy vecino: ingresar con WhatsApp</button></div>`);
  $("lVec").onclick = ingresoVecino;
  $("bX").onclick = cerrar;
  const vals = () => ({ email: $("lE").value.trim(), password: $("lP").value });
  $("lIn").onclick = async () => { const { error } = await sb.auth.signInWithPassword(vals()); if (error) $("lErr").textContent = /confirm/i.test(error.message) ? "Confirmá tu correo con el link que te enviamos y volvé a ingresar." : "Correo o contraseña incorrectos."; else cerrar() };
  $("lUp").onclick = async () => { const v = vals(); if (v.password.length < 8) { $("lErr").textContent = "La contraseña debe tener al menos 8 caracteres."; return } const { data, error } = await sb.auth.signUp({ ...v, options: { emailRedirectTo: location.origin + location.pathname } }); if (error) $("lErr").textContent = "No se pudo crear: " + error.message; else if (!data.session) $("lErr").textContent = "Te enviamos un correo para confirmar la cuenta. Abrí el link y después ingresá acá."; else cerrar() };
  $("lRe").onclick = async () => { const e = $("lE").value.trim(); if (!e) { $("lErr").textContent = "Escribí tu correo."; return } await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + location.pathname }); $("lErr").textContent = "Si el correo está registrado, te llegó un link para cambiar la contraseña." };
}
async function aplicarSesion(session, evento) {
  user = session?.user || null;
  if (evento === "PASSWORD_RECOVERY") formulario("Nueva contraseña", [{ id: "p", label: "Contraseña nueva (mínimo 8)", type: "password" }], async v => { if (v.p.length < 8) return "Mínimo 8 caracteres."; await ok_(sb.auth.updateUser({ password: v.p })); toast("Contraseña cambiada") });
  let adm = false;
  if (user) {
    const { data } = await sb.rpc("claim_admin"); adm = !!data;
    if (!adm && esVecino()) { const { data: pv } = await sb.rpc("puede_ver"); if (pv === false) { await sb.auth.signOut(); toast("Tu acceso fue dado de baja. Consultá con la administración."); return } }
    if (!adm && !esVecino()) formulario("Activar administración: ingresá el código de administración (se usa una sola vez)", [{ id: "c", label: "Código", ph: "XXXX-XXXX-XXXX" }], async v => {
      const { data: okc, error } = await sb.rpc("claim_admin", { p_codigo: v.c });
      if (error) return "No se pudo verificar el código: " + error.message;
      if (!okc) return "Código incorrecto o ya usado. Esta cuenta no tiene permiso de administración.";
      toast("Administración activada"); setTimeout(() => aplicarSesion({ user }, "SIGNED_IN"), 0);
    });
  }
  if (adm !== isAdmin || evento === "SIGNED_IN" || evento === "SIGNED_OUT") { isAdmin = adm; await refrescar(); if (isAdmin) { let t = null; try { t = localStorage.getItem("tab") } catch (e) {} if (views.includes(t)) show(t) } }
  else render();
}
sb.auth.onAuthStateChange((ev, session) => { if (["SIGNED_IN", "SIGNED_OUT", "PASSWORD_RECOVERY", "INITIAL_SESSION"].includes(ev)) setTimeout(() => aplicarSesion(session, ev), 0) });

/* ---------- Instalar como app ---------- */
const UA = navigator.userAgent || "";
const esIOS = /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const esAndroid = /Android/i.test(UA);
const standalone = window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone;
const PASOS = {
  android: `<ol class="steps"><li>Abrí este link en <b>Chrome</b>.</li><li>Tocá el menú <span class="ico">⋮</span> arriba a la derecha.</li><li>Elegí <b>"Agregar a la pantalla principal"</b> o <b>"Instalar app"</b>.</li><li>Confirmá con <b>"Agregar"</b>. Va a aparecer el ícono junto a tus otras apps.</li></ol>`,
  ios: `<ol class="steps"><li>Abrí este link en <b>Safari</b> (si lo abriste desde WhatsApp, tocá los tres puntos y elegí "Abrir en Safari").</li><li>Tocá el botón <b>Compartir</b> <span class="ico">⬆</span> abajo en el centro.</li><li>Deslizá y elegí <b>"Agregar a inicio"</b>.</li><li>Tocá <b>"Agregar"</b>. Va a aparecer el ícono en tu pantalla.</li></ol>`
};
function abrirInstalar() {
  let os = esIOS ? "ios" : "android";
  const pintar = () => {
    abrir(`<div style="display:flex;justify-content:space-between;gap:12px;align-items:center"><b>Instalar en tu celular</b><button class="btn ghost sm" id="bIX">Cerrar</button></div>
      <div class="os"><button class="pill" id="osA" aria-pressed="${os === "android"}">Android</button><button class="pill" id="osI" aria-pressed="${os === "ios"}">iPhone</button></div>
      ${PASOS[os]}<p class="note">Es gratis y no ocupa espacio: se abre siempre la versión actualizada.</p>`);
    $("bIX").onclick = cerrar; $("osA").onclick = () => { os = "android"; pintar() }; $("osI").onclick = () => { os = "ios"; pintar() };
  };
  pintar();
}
$("bInstall").onclick = abrirInstalar; $("bInstall2").onclick = abrirInstalar;
$("bInstallX").onclick = () => { $("installBanner").hidden = true; try { localStorage.setItem("installX", "1") } catch (e) {} };
if (standalone) $("bInstall").hidden = true;
else { let x = null; try { x = localStorage.getItem("installX") } catch (e) {} if (!x && (esIOS || esAndroid)) $("installBanner").hidden = false }

/* ---------- Inicio ---------- */
(async () => {
  await refrescar(); tiempoReal();
  const u = new URLSearchParams(location.search).get("u");
  if (u) { pubTab = "deu"; render(); estadoCuenta(u.toUpperCase()) }
})();
