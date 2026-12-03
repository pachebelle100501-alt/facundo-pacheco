(function(){
"use strict";
// Sección "Mayoristas" del panel: listas de precios y clientes con código privado para la tienda online.
var ICON = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h13v10H3z"/><path d="M16 10h4l1 3v4h-5"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/></svg>';
var OPEN = false, D = null, PRODS = [], LSEL = 0, FIJOS = {}, BUSCA = "", EDIT = null;
var esc = function(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];}); };
var norm = function(s){ return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,""); };
var money = function(n){ n = Number(n)||0; return "$" + n.toLocaleString("es-AR",{maximumFractionDigits:2}); };
var LINK = location.origin + "/tienda";
function token(){ try { return localStorage.getItem("mk_token"); } catch(e){ return null; } }
function api(path, data){
  var o = { method: data ? "POST" : "GET", headers: { "content-type": "application/json" } };
  var t = token(); if (t) o.headers.authorization = "Bearer " + t;
  if (data) o.body = JSON.stringify(data);
  return fetch("/api/" + path, o).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if (!r.ok) throw new Error(j.error || ("Error " + r.status)); return j; }); });
}
function toast(m){ var t = document.createElement("div"); t.className = "toast"; t.textContent = m; document.body.appendChild(t); setTimeout(function(){ t.remove(); }, 2600); }
function falla(e){ toast(e.message || "No se pudo guardar."); }

function addButton(){
  var nav = document.querySelector("#root nav");
  if (!nav || nav.querySelector("[data-may]")) return;
  var b = document.createElement("button");
  b.setAttribute("data-may", "1"); b.setAttribute("aria-current", "false");
  b.innerHTML = '<span class="ic">' + ICON + '</span>Mayoristas';
  var sp = nav.querySelector(".sp"); nav.insertBefore(b, sp || null);
  b.onclick = function(){
    nav.querySelectorAll("button[aria-current]").forEach(function(x){ x.setAttribute("aria-current", "false"); });
    b.setAttribute("aria-current", "true"); OPEN = true; cargar();
  };
  nav.querySelectorAll("button[data-view],button[data-tienda]").forEach(function(x){ if (!x.__may) { x.__may = 1; x.addEventListener("click", function(){ OPEN = false; }); } });
}
new MutationObserver(addButton).observe(document.getElementById("root"), { childList: true, subtree: true });
addButton();

function cargar(){
  var main = document.getElementById("main"); if (!main) return;
  if (!D) main.innerHTML = '<h1>Mayoristas</h1><div class="card">Cargando…</div>';
  Promise.all([api("tienda/may/data"), api("products")]).then(function(r){
    D = r[0]; PRODS = (r[1] || []).filter(function(p){ return p.active !== 0 && Number(p.price) > 0; });
    if (!D.lists.some(function(l){ return l.id === LSEL; })) LSEL = D.lists.length ? D.lists[0].id : 0;
    return LSEL ? api("tienda/may/lista/precios?id=" + LSEL) : [];
  }).then(function(f){ FIJOS = {}; (f || []).forEach(function(x){ FIJOS[x.product_id] = x.price; }); draw(); })
    .catch(function(e){ main.innerHTML = '<h1>Mayoristas</h1><div class="card">' + esc(e.message) + '</div>'; });
}
function lista(id){ return D.lists.find(function(l){ return l.id === id; }); }
function precioLista(l, p){ var f = FIJOS[p.id]; return f > 0 ? f : Math.round(p.price * (1 - (l.pct || 0) / 100) * 100) / 100; }
function msgWa(c){ var l = lista(c.wh_list); return "¡Hola " + c.name + "! Ya tenés acceso a nuestros precios mayoristas" + (l ? " (" + l.name + ")" : "") + ".\n\n1. Entrá a " + LINK + "\n2. Tocá “Soy mayorista”\n3. Poné tu código: " + c.wh_code + "\n   y tu " + (c.cuit ? "CUIT o teléfono" : "teléfono") + " registrado.\n\nEl código es personal, no lo compartas."; }

function draw(){
  var main = document.getElementById("main"); if (!main || !OPEN) return;
  var L = lista(LSEL), may = D.clientes.filter(function(c){ return c.wh_code; });
  var h = '<h1>Mayoristas</h1>' +
  '<p style="color:var(--mut);margin:-4px 0 12px">Cada cliente mayorista entra a la tienda con su código y su teléfono o CUIT, y ve los precios de su lista. Sin código, la tienda muestra los precios normales.</p>' +
  // --- listas ---
  '<div class="card" style="margin-bottom:12px"><h2>Listas de precios</h2>' +
  (D.lists.length ? '<table><tr><th>Lista</th><th>Descuento</th><th>Mínimo</th><th>Clientes</th><th></th></tr>' + D.lists.map(function(l){
    return '<tr><td><b>' + esc(l.name) + '</b>' + (l.active ? '' : ' <span class="tag">pausada</span>') + (l.fijos ? '<br><small style="color:var(--mut)">' + l.fijos + ' precio' + (l.fijos > 1 ? 's' : '') + ' fijo' + (l.fijos > 1 ? 's' : '') + '</small>' : '') + '</td><td>' + (l.pct || 0) + '%</td><td>' + (l.min_total ? money(l.min_total) : '—') + '</td><td>' + l.clientes + '</td><td><button class="btn sec" data-ledit="' + l.id + '">Editar</button></td></tr>';
  }).join("") + '</table>' : '<p style="color:var(--mut)">Todavía no hay listas. Creá la primera (por ejemplo “Mayorista A”, 15% de descuento).</p>') +
  '<div id="lform" style="margin-top:10px">' + formLista() + '</div></div>';
  // --- precios por producto ---
  if (L) {
    var q = norm(BUSCA), ps = PRODS.filter(function(p){ return !q || norm(p.name + " " + p.category + " " + (p.barcode || "")).indexOf(q) >= 0; });
    var conFijo = ps.filter(function(p){ return FIJOS[p.id] > 0; }), resto = ps.filter(function(p){ return !(FIJOS[p.id] > 0); });
    ps = conFijo.concat(resto).slice(0, 60);
    h += '<div class="card" style="margin-bottom:12px"><h2>Precios de la lista</h2>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><select id="lsel">' + D.lists.map(function(l){ return '<option value="' + l.id + '"' + (l.id === LSEL ? ' selected' : '') + '>' + esc(l.name) + '</option>'; }).join("") + '</select>' +
      '<input id="lq" placeholder="Buscar producto" value="' + esc(BUSCA) + '" style="flex:1;min-width:160px"></div>' +
      '<small style="color:var(--mut)">Por defecto cada producto lleva el ' + (L.pct || 0) + '% de descuento. Si ponés un precio fijo, ese reemplaza al descuento. Dejalo vacío para volver al %.</small>' +
      '<table style="margin-top:8px"><tr><th>Producto</th><th>Tienda</th><th>Lista</th><th>Precio fijo</th></tr>' + ps.map(function(p){
        return '<tr><td>' + esc(p.name) + '</td><td>' + money(p.price) + '</td><td><b>' + money(precioLista(L, p)) + '</b></td><td><input data-fijo="' + p.id + '" inputmode="decimal" value="' + (FIJOS[p.id] > 0 ? FIJOS[p.id] : '') + '" placeholder="—" style="width:100px"></td></tr>';
      }).join("") + '</table>' + (PRODS.length > 60 && !q ? '<small style="color:var(--mut)">Mostrando 60 productos. Usá el buscador para encontrar el resto.</small>' : '') + '</div>';
  }
  // --- clientes ---
  h += '<div class="card" style="margin-bottom:12px"><h2>Clientes mayoristas</h2>' +
    (may.length ? '<table><tr><th>Cliente</th><th>Lista</th><th>Código</th><th></th></tr>' + may.map(function(c){
      var l = lista(c.wh_list);
      return '<tr><td><b>' + esc(c.name) + '</b><br><small style="color:var(--mut)">' + esc(c.phone || "sin teléfono") + (c.cuit ? ' · CUIT ' + esc(c.cuit) : '') + '</small></td><td>' + (l ? esc(l.name) : '—') + (c.wh_active ? '' : ' <span class="tag">pausado</span>') + '</td><td><code style="font-weight:700">' + esc(c.wh_code) + '</code></td>' +
        '<td style="white-space:nowrap"><button class="btn sec" data-cedit="' + c.id + '">Editar</button> <a class="btn sec" target="_blank" href="https://wa.me/' + waNum(c.phone) + '?text=' + encodeURIComponent(msgWa(c)) + '">Enviar código</a></td></tr>';
    }).join("") + '</table>' : '<p style="color:var(--mut)">Todavía no hay clientes mayoristas.</p>') +
    '<div id="cform" style="margin-top:10px">' + formCliente() + '</div></div>';
  // --- pedidos ---
  h += '<div class="card" style="margin-bottom:12px"><h2>Últimos pedidos mayoristas</h2>' + (D.pedidos.length ? '<table><tr><th>Fecha</th><th>Cliente</th><th>Lista</th><th>Total</th></tr>' + D.pedidos.map(function(x){
    var it = []; try { it = JSON.parse(x.detalle || "[]"); } catch(e){}
    return '<tr><td>' + new Date(x.ts).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + '</td><td>' + esc(x.nombre) + '<br><small style="color:var(--mut)">' + esc(it.map(function(i){ return i.n + " x " + i.nombre; }).join(", ")) + '</small></td><td>' + esc(x.lista || "") + '</td><td><b>' + money(x.total) + '</b></td></tr>';
  }).join("") + '</table>' : '<p style="color:var(--mut)">Cuando un mayorista haga un pedido desde la tienda, aparece acá.</p>') + '</div>';
  main.innerHTML = h;
  wire(main);
}
function waNum(t){ var w = String(t || "").replace(/\D/g, ""); if (w.length === 10) w = "549" + w; return w; }
function formLista(){
  var l = EDIT && EDIT.t === "l" ? (lista(EDIT.id) || {}) : null;
  if (!l) return '<button class="btn" id="lnew">+ Nueva lista</button>';
  return '<div style="border-top:1px solid var(--line,#333);padding-top:10px"><b>' + (l.id ? 'Editar lista' : 'Nueva lista') + '</b>' +
    '<label>Nombre</label><input id="ln" value="' + esc(l.name || "") + '" placeholder="Ej: Mayorista A" style="width:100%">' +
    '<div class="row" style="gap:10px"><div style="flex:1"><label>Descuento sobre el precio de la tienda (%)</label><input id="lp" inputmode="decimal" value="' + (l.pct != null ? l.pct : "") + '" placeholder="Ej: 15" style="width:100%"></div>' +
    '<div style="flex:1"><label>Compra mínima ($, opcional)</label><input id="lm" inputmode="decimal" value="' + (l.min_total || "") + '" placeholder="Ej: 50000" style="width:100%"></div></div>' +
    '<label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="la"' + (l.active === 0 ? '' : ' checked') + ' style="width:20px;height:20px"> Lista activa</label>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="lsave">Guardar</button><button class="btn sec" id="lcancel">Cancelar</button>' + (l.id ? '<button class="btn sec" id="ldel">Borrar lista</button>' : '') + '</div></div>';
}
function formCliente(){
  var c = EDIT && EDIT.t === "c" ? EDIT : null;
  if (!c) return '<button class="btn" id="cnew"' + (D.lists.length ? '' : ' disabled title="Primero creá una lista"') + '>+ Agregar cliente mayorista</button>';
  var x = D.clientes.find(function(k){ return k.id === c.id; }) || {};
  var otros = D.clientes.filter(function(k){ return !k.wh_code; });
  return '<div style="border-top:1px solid var(--line,#333);padding-top:10px"><b>' + (x.id ? esc(x.name) : 'Nuevo cliente mayorista') + '</b>' +
    (x.id ? '' : '<label>Cliente</label><select id="cid" style="width:100%"><option value="">➕ Cliente nuevo</option>' + otros.map(function(k){ return '<option value="' + k.id + '">' + esc(k.name) + (k.phone ? ' · ' + esc(k.phone) : '') + '</option>'; }).join("") + '</select>' +
      '<div id="cnuevo"><label>Nombre o razón social</label><input id="cnm" style="width:100%"></div>') +
    '<div class="row" style="gap:10px"><div style="flex:1"><label>Teléfono (WhatsApp)</label><input id="ctel" inputmode="tel" value="' + esc(x.phone || "") + '" placeholder="Ej: 351 1234567" style="width:100%"></div>' +
    '<div style="flex:1"><label>CUIT (opcional)</label><input id="ccuit" inputmode="numeric" value="' + esc(x.cuit || "") + '" placeholder="11 números" style="width:100%"></div></div>' +
    '<small style="color:var(--mut)">Para entrar se le pide el código y este teléfono o CUIT: así, aunque pase el código, otra persona no puede usarlo.</small>' +
    '<label>Lista de precios</label><select id="clist" style="width:100%">' + D.lists.map(function(l){ return '<option value="' + l.id + '"' + (l.id === x.wh_list ? ' selected' : '') + '>' + esc(l.name) + ' (' + (l.pct || 0) + '%)</option>'; }).join("") + '</select>' +
    '<label style="display:flex;gap:8px;align-items:center;margin:10px 0"><input type="checkbox" id="cact"' + (x.id && !x.wh_active ? '' : ' checked') + ' style="width:20px;height:20px"> Acceso habilitado</label>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" id="csave">Guardar</button><button class="btn sec" id="ccancel">Cancelar</button>' + (x.wh_code ? '<button class="btn sec" id="cregen">Generar código nuevo</button>' : '') + '</div></div>';
}
function wire(m){
  var $ = function(s){ return m.querySelector(s); };
  m.querySelectorAll("[data-ledit]").forEach(function(b){ b.onclick = function(){ EDIT = { t: "l", id: +b.dataset.ledit }; draw(); }; });
  m.querySelectorAll("[data-cedit]").forEach(function(b){ b.onclick = function(){ EDIT = { t: "c", id: +b.dataset.cedit }; draw(); $("#cform").scrollIntoView({ block: "center" }); }; });
  if ($("#lnew")) $("#lnew").onclick = function(){ EDIT = { t: "l", id: 0 }; draw(); };
  if ($("#lcancel")) $("#lcancel").onclick = function(){ EDIT = null; draw(); };
  if ($("#lsave")) $("#lsave").onclick = function(){
    api("tienda/may/lista", { id: EDIT.id || 0, name: $("#ln").value, pct: Number($("#lp").value.replace(",", ".")) || 0, min_total: Number($("#lm").value.replace(/\./g, "").replace(",", ".")) || 0, active: $("#la").checked })
      .then(function(r){ if (!EDIT.id) LSEL = r.id; EDIT = null; toast("Lista guardada"); cargar(); }, falla);
  };
  if ($("#ldel")) $("#ldel").onclick = function(){ if (!confirm("¿Borrar esta lista y sus precios fijos?")) return; api("tienda/may/lista/borrar", { id: EDIT.id }).then(function(){ EDIT = null; toast("Lista borrada"); cargar(); }, falla); };
  if ($("#lsel")) $("#lsel").onchange = function(){ LSEL = +this.value; cargar(); };
  if ($("#lq")) $("#lq").oninput = function(){ BUSCA = this.value; var p = this.selectionStart; draw(); var q = document.getElementById("lq"); q.focus(); q.setSelectionRange(p, p); };
  m.querySelectorAll("[data-fijo]").forEach(function(i){ i.onchange = function(){
    var pid = +i.dataset.fijo, v = Number(i.value.replace(/\./g, "").replace(",", ".")) || 0;
    api("tienda/may/lista/precio", { list_id: LSEL, product_id: pid, price: v }).then(function(){ if (v > 0) FIJOS[pid] = v; else delete FIJOS[pid]; toast(v > 0 ? "Precio fijo guardado" : "Vuelve al descuento de la lista"); draw(); }, falla);
  }; });
  if ($("#cnew")) $("#cnew").onclick = function(){ EDIT = { t: "c", id: 0 }; draw(); };
  if ($("#ccancel")) $("#ccancel").onclick = function(){ EDIT = null; draw(); };
  if ($("#cid")) $("#cid").onchange = function(){ var k = D.clientes.find(function(x){ return x.id === +$("#cid").value; }); $("#cnuevo").style.display = k ? "none" : "block"; if (k) { $("#ctel").value = k.phone || ""; $("#ccuit").value = k.cuit || ""; } };
  function guardar(regen){
    var id = EDIT.id || (($("#cid") && +$("#cid").value) || 0);
    api("tienda/may/cliente", { id: id, name: $("#cnm") ? $("#cnm").value : "", phone: $("#ctel").value.trim(), cuit: $("#ccuit").value, wh_list: +$("#clist").value, wh_active: $("#cact").checked, regen: !!regen })
      .then(function(r){ EDIT = null; toast(regen ? "Código nuevo: " + r.code + " (el anterior ya no sirve)" : "Cliente guardado · código " + r.code); cargar(); }, falla);
  }
  if ($("#csave")) $("#csave").onclick = function(){ guardar(false); };
  if ($("#cregen")) $("#cregen").onclick = function(){ if (confirm("¿Generar un código nuevo? El actual deja de funcionar y el cliente tiene que volver a entrar.")) guardar(true); };
}
})();
