(function(){
"use strict";
var ICON = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M9 20v-6h6v6"/></svg>';
var CFG = null, PRODS = [], OPEN = false, BUSCA = "", SUB = "estado", FMT = "a4", PEDS = null;
var DIAS = ["Domingo","Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"];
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

function addButton(){
  var nav = document.querySelector("#root nav");
  if (!nav || nav.querySelector("[data-tienda]")) return;
  var b = document.createElement("button");
  b.setAttribute("data-tienda", "1"); b.setAttribute("aria-current", "false");
  b.innerHTML = '<span class="ic">' + ICON + '</span>Tienda online';
  var sp = nav.querySelector(".sp"); nav.insertBefore(b, sp || null);
  b.onclick = function(){
    nav.querySelectorAll("button[aria-current]").forEach(function(x){ x.setAttribute("aria-current", "false"); });
    b.setAttribute("aria-current", "true"); OPEN = true; show();
  };
  nav.querySelectorAll("button[data-view]").forEach(function(x){ x.addEventListener("click", function(){ OPEN = false; }); });
}
new MutationObserver(addButton).observe(document.getElementById("root"), { childList: true, subtree: true });
addButton();

function show(){
  var main = document.getElementById("main"); if (!main) return;
  main.innerHTML = '<h1>Tienda online</h1><div class="card">Cargando…</div>';
  Promise.all([api("tienda"), api("products")]).then(function(r){
    CFG = r[0].cfg || {}; PRODS = r[1] || [];
    if (!CFG.cat_comidas) CFG.cat_comidas = "COMIDAS";
    CFG.envio = CFG.envio || { on: true, costo: 1000, km: 2, desde: "19:00", hasta: "00:00" };
    CFG.ops = CFG.ops || {}; CFG.pagos = CFG.pagos || ["efectivo", "transferencia"]; CFG.club = CFG.club || { on: false, cada: 10, premio: "" }; CFG.recontacto = CFG.recontacto || 7;
    CFG.info = CFG.info || {}; CFG.fv = CFG.fv || {}; CFG.ocultos = CFG.ocultos || []; CFG.ocultar_cats = CFG.ocultar_cats || [];
    CFG._wa_def = r[0].wa || ""; CFG._shop = r[0].shop || "";
    if (!CFG.estado) CFG.estado = CFG.activa === false ? "cerrado" : "auto";
    if (!CFG.horarios) CFG.horarios = [[],[],[],[],[],[],[]];
    draw(); setTimeout(function(){ autoFotos(false); }, 800);
  }).catch(function(e){ main.innerHTML = '<h1>Tienda online</h1><div class="card">' + esc(e.message) + '</div>'; });
}
function cats(){ var o = {}; PRODS.forEach(function(p){ o[p.category || ""] = (o[p.category || ""] || 0) + 1; }); return Object.keys(o).sort(function(a,b){ return a === "" ? 1 : b === "" ? -1 : a.localeCompare(b); }).map(function(c){ return [c, o[c]]; }); }
function chk(id, on, label, sub){ return '<label style="display:flex;gap:10px;align-items:flex-start;margin:10px 0;cursor:pointer"><input type="checkbox" id="' + id + '"' + (on ? " checked" : "") + ' style="width:20px;height:20px;margin-top:2px;flex-shrink:0"><span><b>' + label + '</b>' + (sub ? '<br><small style="color:var(--mut)">' + sub + '</small>' : '') + '</span></label>'; }
function field(id, label, val, ph){ return '<label>' + label + '</label><input id="' + id + '" value="' + esc(val || "") + '" placeholder="' + esc(ph || "") + '" style="width:100%">'; }
function draw(){
  var main = document.getElementById("main"); if (!main || !OPEN) return;
  var c = CFG, cc = norm(c.cat_comidas);
  var com = PRODS.filter(function(p){ return norm(p.category) === cc; });
  var catOpts = cats().map(function(x){ return '<option value="' + esc(x[0]) + '"' + (norm(x[0]) === cc ? " selected" : "") + '>' + esc(x[0] || "Sin categoría") + ' (' + x[1] + ')</option>'; }).join("");
  main.innerHTML =
  '<h1>Tienda online</h1>' +
  '<div class="card" style="margin-bottom:12px"><h2>Tu tienda para clientes</h2>' +
    '<div style="font-weight:700;word-break:break-all;margin:6px 0 10px">' + esc(LINK) + '</div>' +
    '<div class="row" style="flex-wrap:wrap;gap:8px"><a class="btn" href="/tienda" target="_blank">Ver tienda</a><button class="btn sec" id="tcopy">Copiar link</button><a class="btn sec" target="_blank" href="https://wa.me/?text=' + encodeURIComponent("Mirá los productos y precios del {{RUBRO}} y hacé tu pedido acá: " + LINK) + '">Compartir por WhatsApp</a></div>' +
  '</div>' +
  '<div class="seg2" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(105px,1fr));gap:6px;margin-bottom:12px">' + [["estado","🕒 Estado y horarios"],["avisos","📣 Avisos y promos"],["contenido","🛒 Contenido"],["pagos","💳 Pagos"],["clientes","⭐ Clientes"],["qr","📱 QR y difusión"]].map(function(x){ return '<button class="btn ' + (SUB === x[0] ? "" : "sec") + '" data-sub="' + x[0] + '" style="white-space:normal;padding:10px 6px">' + x[1] + '</button>'; }).join("") + '</div>' +
  '<div data-pane="estado"' + (SUB === "estado" ? "" : ' style="display:none"') + '>' + paneEstado(c) + '</div>' +
  '<div data-pane="avisos"' + (SUB === "avisos" ? "" : ' style="display:none"') + '>' + paneAvisos() + '</div>' +
  '<div data-pane="qr"' + (SUB === "qr" ? "" : ' style="display:none"') + '>' + paneQR() + '</div>' +
  '<div data-pane="pagos"' + (SUB === "pagos" ? "" : ' style="display:none"') + '>' + panePagos(c) + '</div>' +
  '<div data-pane="clientes"' + (SUB === "clientes" ? "" : ' style="display:none"') + '>' + paneClientes(c) + '</div>' +
  '<div data-pane="contenido"' + (SUB === "contenido" ? "" : ' style="display:none"') + '>' +
  '<div class="card" style="margin-bottom:12px"><h2>Datos de la tienda</h2>' +
    field("t_tit", "Nombre que ven los clientes", c.titulo, "{{APP}}") +
    field("t_sub", "Frase debajo del nombre", c.subtitulo, "Precios y stock actualizados al momento") +
    field("t_aviso", "Aviso del día (opcional)", c.aviso, "Ej: Hoy hay empanadas de carne recién hechas 🥟") +
    field("t_wa", "WhatsApp donde llegan los pedidos", c.wa, c._wa_def || "Ej: 5493511234567") +
    '<small style="color:var(--mut)">Con código de país, sin + ni espacios. Ej: 5493511234567.</small>' +
    field("t_apptxt", "Texto del aviso “Descargá la app”", c.app_texto, "Descargá la app y pedí más rápido") +
    field("t_appurl", "Link de descarga (opcional)", c.app_url, "Vacío = se instala la tienda en el celu") +
  '</div>' +
  '<div class="card" style="margin-bottom:12px"><h2>Pestaña 1 · Comidas</h2>' +
    '<label>Categoría que se muestra como Comidas</label><select id="t_cat" style="width:100%">' + catOpts + '</select>' +
    '<p style="color:var(--mut);font-size:13px;margin:8px 0">Precio y stock salen solos de Productos. Acá agregás foto, descripción y las <b>opciones</b> que elige el cliente (aderezos, gustos, extras). Separalas con coma; si una cuesta más, poné <b>+precio</b> (ej: Huevo +500).</p>' +
    field("t_opst", "Título de las opciones", c.ops_titulo, "Elegí tus aderezos") +
    '<div style="margin:8px 0"><button class="btn sec sm" id="t_opsall">Copiar las opciones de la primera comida a todas</button></div>' +
    (com.length ? com.map(function(p){
      var ph = c.fv[p.id] ? '<img src="/tienda/f/' + p.id + '?v=' + c.fv[p.id] + '" style="width:100%;height:100%;object-fit:cover">' : '🍽️';
      return '<div style="display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)">' +
        '<label style="width:64px;height:64px;border-radius:12px;background:var(--card2);display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;flex-shrink:0;font-size:26px;margin:0" title="Cambiar foto">' + ph + '<input type="file" accept="image/*" data-foto="' + p.id + '" style="display:none"></label>' +
        '<div style="flex:1;min-width:0"><div style="font-weight:700">' + esc(p.name) + ' <span style="color:var(--mut);font-weight:500">· ' + money(p.price) + ' · stock ' + (Number(p.stock)||0) + '</span></div>' +
        '<input data-info="' + p.id + '" value="' + esc(c.info[p.id] || "") + '" placeholder="Descripción corta (ej: con jamón y queso)" style="width:100%;margin-top:6px">' +
        '<input data-ops="' + p.id + '" value="' + esc(c.ops[p.id] || "") + '" placeholder="Opciones que elige el cliente: Mayonesa, Ketchup, Mostaza, Huevo +500" style="width:100%;margin-top:6px">' +
        '<div class="row" style="gap:12px;margin-top:6px;font-size:13px"><label style="margin:0;display:flex;gap:6px;align-items:center"><input type="checkbox" data-vis="' + p.id + '"' + (c.ocultos.indexOf(p.id) < 0 ? " checked" : "") + '> Visible</label>' +
        (c.fv[p.id] ? '<button class="btn sec sm" data-delfoto="' + p.id + '">Quitar foto</button>' : '') + '</div></div></div>';
    }).join("") : '<p>No hay productos en esa categoría. Cargalos en Productos con la categoría elegida.</p>') +
  '</div>' +
  '<div class="card" style="margin-bottom:12px"><h2>📸 Fotos de productos del {{RUBRO}}</h2><p style="color:var(--mut);font-size:13px;margin:4px 0 8px">Las busco solas por código de barras o por nombre (las comidas no, esas van con tus fotos). Tocá cualquier foto para cambiarla por una tuya.</p><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><button class="btn sec sm" id="t_fauto">🔍 Buscar fotos automáticas</button><small id="t_fst" style="color:var(--mut)"></small></div><input id="t_fbusca" placeholder="Buscar producto para cambiar su foto…" value="' + esc(FBUSCA) + '" style="width:100%;margin-top:10px"><div id="t_flist"></div></div>' +
  '<div class="card" style="margin-bottom:12px"><h2>Pestaña 2 · Todo el {{RUBRO}}</h2>' +
    chk("t_stock", c.mostrar_stock !== false, "Mostrar la cantidad en stock", "Si lo apagás, solo dice “Hay” o “Sin stock”.") +
    chk("t_sinst", !!c.ocultar_sin_stock, "Ocultar productos sin stock") +
    '<label>Categorías visibles</label><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:2px 10px">' +
    cats().map(function(x){ return '<label style="display:flex;gap:6px;align-items:center;margin:4px 0;font-size:14px"><input type="checkbox" data-cat="' + esc(x[0]) + '"' + (c.ocultar_cats.indexOf(x[0]) < 0 ? " checked" : "") + '> ' + esc(x[0] || "Sin categoría (Varios)") + ' <small style="color:var(--mut)">' + x[1] + '</small></label>'; }).join("") + '</div>' +
    '<label style="margin-top:12px">Ocultar productos puntuales</label><input id="t_busca" placeholder="Buscar producto…" value="' + esc(BUSCA) + '" style="width:100%"><div id="t_list"></div>' +
  '</div>' +
  '</div>' +
  '<div style="position:sticky;bottom:calc(80px + env(safe-area-inset-bottom));z-index:5"><button class="btn" id="tsave" style="width:100%;padding:14px;font-size:16px">Guardar cambios de la tienda</button></div>';
  drawList(); drawFotos();
  var $ = function(s){ return main.querySelector(s); };
  main.querySelectorAll("[data-sub]").forEach(function(b){ b.onclick = function(){ collect(); SUB = b.dataset.sub; draw(); }; });
  main.querySelectorAll("[data-estado]").forEach(function(b){ b.onclick = function(){ collect(); CFG.estado = b.dataset.estado; save(true).then(function(){ toast(CFG.estado === "cerrado" ? "⏸️ Tienda pausada" : CFG.estado === "abierto" ? "✅ Tienda abierta" : "🕒 Tienda según horario"); draw(); }).catch(function(e){ toast(e.message); }); }; });
  var cp = $("#t_copylun"); if (cp) cp.onclick = function(){ collect(); for (var d = 0; d < 7; d++) if (d !== 1) CFG.horarios[d] = JSON.parse(JSON.stringify(CFG.horarios[1])); draw(); toast("Copiado. Acordate de guardar."); };
  if (SUB === "avisos") avisosInit(main);
  if (SUB === "qr") qrInit(main);
  if (SUB === "clientes") clientesInit(main);
  envioInit(main);
  var oa = $("#t_opsall"); if (oa) oa.onclick = function(){ collect(); var first = com.map(function(p){ return CFG.ops[p.id]; }).filter(Boolean)[0]; if (!first) { toast("Escribí las opciones en una comida primero."); return; } com.forEach(function(p){ CFG.ops[p.id] = first; }); draw(); toast("Copiado. Acordate de guardar."); };
  $("#tcopy").onclick = function(){ (navigator.clipboard ? navigator.clipboard.writeText(LINK) : Promise.reject()).then(function(){ toast("Link copiado"); }, function(){ prompt("Copiá el link:", LINK); }); };
  $("#t_cat").onchange = function(){ collect(); CFG.cat_comidas = this.value; draw(); };
  $("#t_busca").oninput = function(){ BUSCA = this.value; drawList(); };
  var fa = $("#t_fauto"); if (fa) fa.onclick = function(){ collect(); autoFotos(true); };
  var fb = $("#t_fbusca"); if (fb) fb.oninput = function(){ FBUSCA = this.value; drawFotos(); };
  main.querySelectorAll("[data-foto]").forEach(function(inp){ inp.onchange = function(){ if (inp.files[0]) foto(Number(inp.dataset.foto), inp.files[0]); }; });
  main.querySelectorAll("[data-delfoto]").forEach(function(b){ b.onclick = function(){ var id = Number(b.dataset.delfoto); api("tienda/foto", { id: id, data: "" }).then(function(){ collect(); delete CFG.fv[id]; return save(true); }).then(draw).catch(function(e){ toast(e.message); }); }; });
  $("#tsave").onclick = function(){ collect(); save().catch(function(e){ toast(e.message); }); };
}
var FBUSCA = "", AUTO = false;
function fotoSrc(id){ return CFG.fv[id] ? "/tienda/f/" + id + "?v=" + CFG.fv[id] : (CFG.img && CFG.img[id]) || ""; }
function offImg(p){
  var bc = String(p.barcode || "").replace(/\D/g, ""), pal = norm(p.name).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(function(w){ return w.length > 2 && !/^\d/.test(w); });
  var byCode = function(){ return fetch("https://world.openfoodfacts.org/api/v2/product/" + bc + "?fields=image_front_small_url,image_front_url").then(function(r){ return r.json(); }).then(function(j){ var x = j && j.product; return ((x && (x.image_front_url || x.image_front_small_url)) || "").replace(/\.(100|200)\.jpg$/, ".400.jpg"); }); };
  var byName = function(){
    if (!pal.length) return Promise.resolve("");
    return fetch("https://search.openfoodfacts.org/search?q=" + encodeURIComponent(pal.slice(0, 5).join(" ")) + "&page_size=5&langs=es&fields=code,product_name,brands,image_front_small_url,image_front_url,countries_tags").then(function(r){ return r.json(); }).then(function(j){
      var hs = (j && j.hits) || [], need = Math.min(2, pal.length);
      for (var i = 0; i < hs.length; i++) { var h = hs[i], u = h.image_front_small_url || h.image_front_url; if (!u) continue;
        var t = norm([].concat(h.product_name || "", h.brands || "").join(" ")), n = pal.filter(function(w){ return t.indexOf(w) >= 0; }).length;
        if (n >= need) return u; }
      return "";
    });
  };
  return (bc.length >= 8 ? byCode().catch(function(){ return ""; }) : Promise.resolve("")).then(function(u){ return u || byName().catch(function(){ return ""; }); });
}
function autoFotos(force){
  if (AUTO || !CFG) return; AUTO = true;
  var cc = norm(CFG.cat_comidas), img = CFG.img = CFG.img || {}, no = CFG.img_no = CFG.img_no || [];
  var list = PRODS.filter(function(p){ return norm(p.category) !== cc && Number(p.price) > 0 && !CFG.fv[p.id] && !img[p.id] && (force || no.indexOf(p.id) < 0); });
  var i = 0, ok = 0, st = function(t){ var e = document.getElementById("t_fst"); if (e) e.textContent = t; };
  if (!list.length) { AUTO = false; if (force) st("Todos los productos que encontré ya tienen foto."); return; }
  st("Buscando fotos… 0 de " + list.length);
  function next(){
    if (i >= list.length) { AUTO = false; st("Listo: encontré " + ok + " fotos de " + list.length + " productos."); save(true).then(function(){ if (ok) toast("📸 " + ok + " fotos nuevas en la tienda"); drawFotos(); }).catch(function(e){ toast(e.message); }); return; }
    var p = list[i++];
    offImg(p).then(function(u){
      if (u && /^https:\/\//.test(u)) { img[p.id] = u; ok++; var k = no.indexOf(p.id); if (k >= 0) no.splice(k, 1); } else if (no.indexOf(p.id) < 0) no.push(p.id);
      st("Buscando fotos… " + i + " de " + list.length + " (" + ok + " encontradas)");
      if (i % 20 === 0) save(true).catch(function(){});
      setTimeout(next, 400);
    });
  }
  next();
}
function usarLink(id, u, fin){
  u = String(u || "").trim();
  if (/^data:image\//.test(u)) { fetch(u).then(function(r){ return r.blob(); }).then(function(bl){ fin(); foto(id, bl); }).catch(function(){ toast("No pude leer esa imagen."); }); return; }
  if (!/^https:\/\/\S+$/.test(u) || u.length > 1500) { toast("Eso no es una imagen ni un link https://"); return; }
  toast("Revisando la foto…");
  var t = new Image(); t.onload = function(){ fin(); collect(); var pr = CFG.fv[id] ? api("tienda/foto", { id: id, data: "" }) : Promise.resolve(); pr.then(function(){ delete CFG.fv[id]; CFG.img = CFG.img || {}; CFG.img[id] = u; return save(true); }).then(function(){ toast("✅ Foto guardada"); drawFotos(); if (SUB === "avisos") draw(); }).catch(function(e){ toast(e.message); }); };
  t.onerror = function(){ toast("Ese link no abre una imagen. Probá copiar la imagen en vez del link."); }; t.src = u;
}
function pegarFoto(id, nm){
  var p = PRODS.find(function(x){ return x.id === id; }) || { name: nm || "la promo" };
  var m = document.createElement("div");
  m.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:999;display:flex;align-items:flex-end;justify-content:center";
  m.innerHTML = '<div style="background:var(--card,#1C1922);border:1px solid var(--line,#332D3D);border-radius:20px 20px 0 0;width:100%;max-width:520px;padding:18px 16px calc(18px + env(safe-area-inset-bottom))">' +
    '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:17px">Foto de ' + esc(p.name) + '</b><button data-x style="background:none;border:0;color:inherit;font-size:22px;cursor:pointer">✕</button></div>' +
    '<p style="color:var(--mut);font-size:13px;margin:6px 0 12px">En Google mantené apretada la foto y elegí <b>Copiar imagen</b>. Después tocá el botón de abajo.</p>' +
    '<button class="btn" id="pg_btn" style="width:100%;padding:14px;font-size:16px">📋 Pegar imagen copiada</button>' +
    '<div id="pg_box" contenteditable="true" style="margin-top:10px;min-height:70px;border:2px dashed var(--line,#332D3D);border-radius:14px;padding:12px;color:var(--mut);font-size:14px;text-align:center;outline:none">Si el botón no anda: mantené apretado acá y elegí <b>Pegar</b></div>' +
    '<label style="display:block;margin-top:12px;font-size:13px;color:var(--mut)">¿Mejor desde la galería?</label><label class="btn sec" style="display:block;text-align:center;margin-top:4px;cursor:pointer">🖼️ Elegir foto del celular<input type="file" accept="image/*" id="pg_file" style="display:none"></label></div>';
  document.body.appendChild(m);
  var fin = function(){ m.remove(); };
  m.addEventListener("click", function(e){ if (e.target === m || e.target.closest("[data-x]")) fin(); });
  m.querySelector("#pg_file").onchange = function(){ if (this.files[0]) { var f = this.files[0]; fin(); foto(id, f); } };
  var box = m.querySelector("#pg_box");
  box.addEventListener("focus", function(){ if (!box.dataset.v) { box.dataset.v = "1"; box.innerHTML = ""; } });
  box.addEventListener("paste", function(e){
    var cd = e.clipboardData; if (!cd) return; e.preventDefault();
    var it = Array.prototype.slice.call(cd.items || []).find(function(x){ return x.kind === "file" && /^image\//.test(x.type); });
    if (it) { var f = it.getAsFile(); if (f) { fin(); foto(id, f); return; } }
    var html = cd.getData("text/html") || "", mm = /<img[^>]+src="([^"]+)"/i.exec(html);
    var txt = mm ? mm[1].replace(/&amp;/g, "&") : (cd.getData("text/plain") || "");
    if (txt) usarLink(id, txt, fin); else toast("No encontré una imagen para pegar.");
  });
  m.querySelector("#pg_btn").onclick = function(){
    if (!navigator.clipboard || !navigator.clipboard.read) { toast("Tu celu no deja leer la imagen así: usá el recuadro de abajo."); box.focus(); return; }
    navigator.clipboard.read().then(function(items){
      for (var i = 0; i < items.length; i++) { var ty = items[i].types.find(function(t){ return /^image\//.test(t); }); if (ty) return items[i].getType(ty).then(function(bl){ fin(); foto(id, bl); }); }
      return (navigator.clipboard.readText ? navigator.clipboard.readText() : Promise.resolve("")).then(function(t){ if (t) usarLink(id, t, fin); else toast("No hay ninguna imagen copiada."); });
    }).catch(function(){ toast("No me dejó leer lo copiado: mantené apretado el recuadro y elegí Pegar."); box.focus(); });
  };
}
function drawFotos(){
  var el = document.getElementById("t_flist"); if (!el || !CFG) return;
  var cc = norm(CFG.cat_comidas), q = norm(FBUSCA);
  var list = PRODS.filter(function(p){ return norm(p.category) !== cc && Number(p.price) > 0 && (!q || norm(p.name).indexOf(q) >= 0); });
  var con = list.filter(function(p){ return fotoSrc(p.id); }).length;
  el.innerHTML = '<small style="color:var(--mut)">' + con + ' de ' + list.length + ' productos con foto' + (list.length > 40 ? ' · muestro 40, buscá para ver otros' : '') + '</small><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px;margin-top:8px">' + list.slice(0, 40).map(function(p){
    var s = fotoSrc(p.id);
    return '<div style="text-align:center;font-size:12px"><label style="display:flex;align-items:center;justify-content:center;aspect-ratio:1;border-radius:12px;background:' + (s ? '#fff' : 'var(--card2)') + ';overflow:hidden;cursor:pointer;margin:0;font-size:26px;border:1px solid var(--line)" title="Cambiar foto">' + (s ? '<img src="' + esc(s) + '" loading="lazy" alt="" style="width:100%;height:100%;object-fit:contain">' : '📷') + '<input type="file" accept="image/*" data-foto="' + p.id + '" style="display:none"></label><div style="margin-top:4px;line-height:1.2;max-height:2.4em;overflow:hidden">' + esc(p.name) + '</div>' + '<div style="display:flex;gap:4px;justify-content:center;flex-wrap:wrap;margin-top:4px"><a class="btn sec sm" target="_blank" rel="noopener" href="https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(p.name) + '" style="padding:3px 8px;font-size:11px;text-decoration:none">🔎 Google</a><button class="btn sec sm" data-lfoto="' + p.id + '" style="padding:3px 8px;font-size:11px">🔗 Pegar</button>' + (s ? '<button class="btn sec sm" data-qfoto="' + p.id + '" style="padding:3px 8px;font-size:11px">Quitar</button>' : '') + '</div></div>';
  }).join("") + '</div>';
  el.querySelectorAll("[data-foto]").forEach(function(inp){ inp.onchange = function(){ if (inp.files[0]) foto(Number(inp.dataset.foto), inp.files[0]); }; });
  el.querySelectorAll("[data-lfoto]").forEach(function(b){ b.onclick = function(){ pegarFoto(Number(b.dataset.lfoto)); }; });
  el.querySelectorAll("[data-qfoto]").forEach(function(b){ b.onclick = function(){ var id = Number(b.dataset.qfoto); collect(); var pr = CFG.fv[id] ? api("tienda/foto", { id: id, data: "" }) : Promise.resolve(); pr.then(function(){ delete CFG.fv[id]; if (CFG.img) delete CFG.img[id]; CFG.img_no = CFG.img_no || []; if (CFG.img_no.indexOf(id) < 0) CFG.img_no.push(id); return save(true); }).then(function(){ toast("Foto quitada"); drawFotos(); }).catch(function(e){ toast(e.message); }); }; });
}
function drawList(){

  var el = document.getElementById("t_list"); if (!el) return;
  var q = norm(BUSCA);
  var list = PRODS.filter(function(p){ return q ? norm(p.name).indexOf(q) >= 0 : CFG.ocultos.indexOf(p.id) >= 0; }).slice(0, 40);
  el.innerHTML = (q ? "" : (list.length ? '<small style="color:var(--mut)">Productos ocultos ahora:</small>' : '<small style="color:var(--mut)">No hay productos ocultos. Buscá uno para ocultarlo.</small>')) +
    list.map(function(p){ return '<label style="display:flex;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line);margin:0"><input type="checkbox" data-hide="' + p.id + '"' + (CFG.ocultos.indexOf(p.id) < 0 ? " checked" : "") + '><span style="flex:1">' + esc(p.name) + ' <small style="color:var(--mut)">' + esc(p.category || "Varios") + '</small></span><small>' + money(p.price) + '</small></label>'; }).join("");
  el.querySelectorAll("[data-hide]").forEach(function(x){ x.onchange = function(){ setHidden(Number(x.dataset.hide), !x.checked); }; });
}
function setHidden(id, hide){ var i = CFG.ocultos.indexOf(id); if (hide && i < 0) CFG.ocultos.push(id); if (!hide && i >= 0) CFG.ocultos.splice(i, 1); }
function collect(){
  var m = document.getElementById("main"), v = function(id){ var e = m.querySelector("#" + id); return e ? e.value.trim().slice(0, 300) : ""; }, k = function(id){ var e = m.querySelector("#" + id); return !!(e && e.checked); };
  if (!m.querySelector("#t_tit")) return;
  CFG.activa = CFG.estado !== "cerrado"; CFG.msg_cerrado = v("t_msgc"); CFG.titulo = v("t_tit"); CFG.subtitulo = v("t_sub"); CFG.aviso = v("t_aviso");
  CFG.wa = v("t_wa").replace(/\D/g, ""); if (CFG.wa.length === 10) CFG.wa = "549" + CFG.wa;
  if (m.querySelector("#e_on")) { var ev = CFG.envio; ev.on = k("e_on"); ev.costo = Math.max(0, parseInt(v("e_costo").replace(/\D/g, "")) || 0); ev.km = Math.max(0.1, parseFloat(v("e_km").replace(",", ".")) || 2); ev.desde = v("e_desde") || "19:00"; ev.hasta = v("e_hasta") || "00:00"; } CFG.app_texto = v("t_apptxt"); CFG.app_url = /^https?:\/\//.test(v("t_appurl")) ? v("t_appurl") : "";
  CFG.mostrar_stock = k("t_stock"); CFG.ocultar_sin_stock = k("t_sinst");
  m.querySelectorAll("[data-ops]").forEach(function(x){ var t = x.value.trim().slice(0, 300); if (t) CFG.ops[x.dataset.ops] = t; else delete CFG.ops[x.dataset.ops]; });
  CFG.ops_titulo = v("t_opst");
  var pg = []; m.querySelectorAll("[data-pago]").forEach(function(x){ if (x.checked) pg.push(x.dataset.pago); }); if (m.querySelector("[data-pago]")) CFG.pagos = pg.length ? pg : ["efectivo"];
  CFG.alias = v("t_alias");
  CFG.club = { on: k("t_club"), cada: Math.max(2, parseInt(v("t_cada")) || 10), premio: v("t_premio") };
  CFG.recontacto = Math.max(1, parseInt(v("t_dias")) || 7); CFG.msg_vuelta = m.querySelector("#t_msgv") ? m.querySelector("#t_msgv").value.trim().slice(0, 600) : CFG.msg_vuelta;
  m.querySelectorAll("[data-info]").forEach(function(x){ var t = x.value.trim().slice(0, 200); if (t) CFG.info[x.dataset.info] = t; else delete CFG.info[x.dataset.info]; });
  m.querySelectorAll("[data-vis]").forEach(function(x){ setHidden(Number(x.dataset.vis), !x.checked); });
  for (var d = 0; d < 7; d++) { var on = k("h_on_" + d), rr = [];
    if (on) [1,2].forEach(function(t){ var a = v("h_" + d + "_" + t + "a"), b = v("h_" + d + "_" + t + "b"); if (a && b) rr.push([a, b]); });
    if (on && !rr.length) rr.push(["00:00", "23:59"]);
    CFG.horarios[d] = rr; }
  CFG.ocultar_cats = []; m.querySelectorAll("[data-cat]").forEach(function(x){ if (!x.checked) CFG.ocultar_cats.push(x.dataset.cat); });
}
function save(quiet){
  var out = {}; Object.keys(CFG).forEach(function(k){ if (k.charAt(0) !== "_") out[k] = CFG[k]; });
  return api("tienda/config", { cfg: out }).then(function(){ if (!quiet) toast("✅ Tienda guardada"); });
}
function foto(id, file){
  toast("Subiendo foto…");
  var img = new Image(), url = URL.createObjectURL(file);
  img.onload = function(){
    var max = 800, w = img.width, h = img.height, s = Math.min(1, max / Math.max(w, h));
    var cv = document.createElement("canvas"); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
    var q = 0.82, d = cv.toDataURL("image/webp", q);
    if (d.indexOf("data:image/webp") !== 0) d = cv.toDataURL("image/jpeg", q);
    while (d.length > 200000 && q > 0.35) { q -= 0.12; d = cv.toDataURL(d.indexOf("webp") > 0 ? "image/webp" : "image/jpeg", q); }
    api("tienda/foto", { id: id, data: d }).then(function(){ collect(); CFG.fv[id] = Date.now(); return save(true); }).then(function(){ toast("✅ Foto guardada"); draw(); }).catch(function(e){ toast(e.message); });
  };
  img.onerror = function(){ toast("No pude leer esa imagen."); };
  img.src = url;
}
function paneEstado(c){
  var est = c.estado || "auto";
  var bt = function(k, t, sub){ return '<button class="btn ' + (est === k ? "" : "sec") + '" data-estado="' + k + '" style="white-space:normal;text-align:left;padding:12px"><b>' + t + '</b><br><small style="opacity:.8;font-weight:500">' + sub + '</small></button>'; };
  var dias = [1,2,3,4,5,6,0].map(function(d){
    var r = c.horarios[d] || [], on = r.length > 0, t1 = r[0] || ["", ""], t2 = r[1] || ["", ""];
    var tm = function(id, val){ return '<input type="time" id="' + id + '" value="' + esc(val) + '" style="width:100%;min-width:0">'; };
    return '<div style="padding:10px 0;border-top:1px solid var(--line)"><label style="display:flex;gap:8px;align-items:center;margin:0 0 6px;font-weight:700"><input type="checkbox" id="h_on_' + d + '"' + (on ? " checked" : "") + ' style="width:18px;height:18px"> ' + DIAS[d] + '</label>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 8px;font-size:13px;color:var(--mut)"><div>Turno 1: abre' + tm("h_" + d + "_1a", t1[0]) + '</div><div>cierra' + tm("h_" + d + "_1b", t1[1]) + '</div>' +
      '<div>Turno 2 (opcional): abre' + tm("h_" + d + "_2a", t2[0]) + '</div><div>cierra' + tm("h_" + d + "_2b", t2[1]) + '</div></div></div>';
  }).join("");
  return '<div class="card" style="margin-bottom:12px"><h2>¿La tienda está abierta?</h2>' +
    '<p style="color:var(--mut);font-size:13px;margin:4px 0 10px">Se cambia al instante y los clientes lo ven en la tienda. No tiene nada que ver con abrir o cerrar la caja.</p>' +
    '<div style="display:grid;gap:8px">' + bt("auto", "🕒 Según el horario", "Abre y cierra sola con los horarios de abajo") + bt("abierto", "🟢 Abierta ahora", "Recibe pedidos aunque esté fuera de horario") + bt("cerrado", "⏸️ Pausada / cerrada", "Muestra “Cerrado” y no deja pedir") + '</div>' +
    field("t_msgc", "Mensaje cuando está pausada (opcional)", c.msg_cerrado, "Ej: Volvemos el lunes 🙌") + '</div>' + paneEnvio(c) +
    '<div class="card" style="margin-bottom:12px"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2 style="margin:0">Horarios</h2><button class="btn sec sm" id="t_copylun">Copiar el lunes a todos</button></div>' +
    '<p style="color:var(--mut);font-size:13px;margin:6px 0">Destildá los días que no abrís. Si cierra después de medianoche (ej. 18:00 a 01:00) también funciona.</p>' + dias + '</div>';
}
function paneAvisos(){
  return '<div class="card" style="margin-bottom:12px"><h2>📣 Mandar un aviso</h2><p style="color:var(--mut);font-size:13px;margin:4px 0 8px">Les llega como notificación a los clientes que instalaron la app y tocaron <b>Activar</b> en la tienda. Al tocarla se abre la tienda.</p>' +
    '<div id="av_n" style="font-weight:700;margin:6px 0">Contando clientes…</div>' +
    '<label>Título</label><input id="av_t" maxlength="80" placeholder="Ej: 🔥 Combo hamburguesa + gaseosa $5000" style="width:100%">' +
    '<label>Texto</label><textarea id="av_b" rows="3" maxlength="240" placeholder="Ej: Solo por hoy. Pedilo desde la app." style="width:100%"></textarea>' +
    '<button class="btn" id="av_send" style="width:100%;margin-top:10px;padding:12px">Enviar aviso</button><small id="av_st" style="color:var(--mut)"></small></div>' +
    '<div class="card" style="margin-bottom:12px"><h2>🎁 Promos y combos activos</h2><p style="color:var(--mut);font-size:13px;margin:4px 0 8px">Se muestran solos arriba de todo en la tienda. Se crean y se pausan en <b>Productos → 🎁 Promos</b> (las mismas que usa la caja). Tocá <b>Avisar</b> para preparar el aviso de esa promo y la foto 📷 para cambiar la imagen que se ve en la web.</p><div id="av_pr">Cargando…</div></div>';
}
function avisosInit(main){
  var $ = function(s){ return main.querySelector(s); }, N = 0;
  api("tienda/push/n").then(function(r){ N = r.n || 0; $("#av_n").textContent = N ? "🔔 " + N + " cliente" + (N > 1 ? "s" : "") + " con avisos activados" : "Todavía ningún cliente activó los avisos. Compartí la tienda para que instalen la app."; }).catch(function(e){ $("#av_n").textContent = e.message; });
  api("promos").then(function(l){
    var by = {}; PRODS.forEach(function(p){ by[p.id] = p; });
    l = (l || []).filter(function(p){ return p.active; });
    $("#av_pr").innerHTML = l.length ? l.map(function(p){ var ps = (p.products || []).map(function(id){ return by[id]; }).filter(Boolean); var ds = p.kind === "combo" ? ps.map(function(x){ return x.name; }).join(" + ") : "Llevá " + p.qty + " de " + ps.map(function(x){ return x.name; }).join(", ");
      var fu = fotoSrc(100000 + p.id);
      return '<div style="display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)"><button data-avf="' + p.id + '" data-n="' + esc(p.name) + '" title="Cambiar foto" style="width:56px;height:56px;flex:none;border-radius:12px;border:1px dashed var(--line);background:var(--card2) center/cover no-repeat' + (fu ? ';background-image:url(&quot;' + esc(fu) + '&quot;)' : '') + ';color:var(--mut);font-size:20px;cursor:pointer">' + (fu ? '' : '📷') + '</button><div style="flex:1;min-width:0"><b>' + esc(p.name) + '</b> · ' + money(p.price) + '<br><small style="color:var(--mut)">' + esc(ds) + '</small></div><button class="btn sec sm" data-avp="' + p.id + '" data-t="' + esc("🔥 " + p.name + " " + money(p.price)) + '" data-b="' + esc(ds + ". Pedilo desde la app 👉") + '">📣 Avisar</button></div>'; }).join("")
      : '<p style="color:var(--mut)">No hay promos activas. Creá una en Productos → 🎁 Promos.</p>';
    main.querySelectorAll("[data-avf]").forEach(function(b){ b.onclick = function(){ pegarFoto(100000 + Number(b.dataset.avf), b.dataset.n); }; });
    main.querySelectorAll("[data-avp]").forEach(function(b){ b.onclick = function(){ $("#av_t").value = b.dataset.t; $("#av_b").value = b.dataset.b; $("#av_t").scrollIntoView({ behavior: "smooth", block: "center" }); }; });
  }).catch(function(e){ $("#av_pr").textContent = e.message; });
  $("#av_send").onclick = function(){
    var t = $("#av_t").value.trim(), b = $("#av_b").value.trim(), btn = this;
    if (!t) { toast("Escribí un título."); return; }
    if (!N) { toast("Todavía no hay clientes con avisos activados."); return; }
    if (!confirm("¿Mandar este aviso a " + N + " cliente" + (N > 1 ? "s" : "") + "?\n\n" + t + (b ? "\n" + b : ""))) return;
    btn.disabled = true; var ok = 0, bor = 0;
    var lote = function(from){ $("#av_st").textContent = "Enviando…"; return api("tienda/push/send", { t: t, b: b, from: from }).then(function(r){ ok += r.ok || 0; bor += r.borrados || 0; if (r.next) return lote(r.next); }); };
    lote(0).then(function(){ btn.disabled = false; $("#av_st").textContent = "✅ Enviado a " + ok + " cliente" + (ok === 1 ? "" : "s") + (bor ? " (" + bor + " ya no tenían la app y se quitaron)" : "") + "."; toast("📣 Aviso enviado"); })
      .catch(function(e){ btn.disabled = false; $("#av_st").textContent = e.message; });
  };
}
var QR_DIS = {
  neon:   { n: "Neón",          c1: "#1C1530", c2: "#BEF264", c3: "#FFFFFF", t2: "PEDÍ ONLINE" },
  kiosco: { n: "Amarillo pop",  c1: "#FFD60A", c2: "#E63946", c3: "#111111", t2: "¡PEDÍ SIN SALIR DE CASA!" },
  promo:  { n: "Promo",         c1: "#E63946", c2: "#FFD60A", c3: "#FFFFFF", t2: "PROMOS SOLO ONLINE" },
  blanco: { n: "Blanco (ahorra tinta)", c1: "#FFFFFF", c2: "#7C3AED", c3: "#111111", t2: "PEDÍ ONLINE" }
};
function qrFont(x, t, max, size, w){ do { x.font = w + " " + size + "px Inter, 'Segoe UI', system-ui, sans-serif"; size -= 2; } while (x.measureText(t).width > max && size > 12); return size + 2; }
function qrRR(x, a, y, w, h, r){ x.beginPath(); x.moveTo(a + r, y); x.arcTo(a + w, y, a + w, y + h, r); x.arcTo(a + w, y + h, a, y + h, r); x.arcTo(a, y + h, a, y, r); x.arcTo(a, y, a + w, y, r); x.closePath(); }
function qrMix(h, k){ var n = parseInt(h.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255; var f = function(v){ return Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); }; return "rgb(" + f(r) + "," + f(g) + "," + f(b) + ")"; }
function qrLum(h){ var n = parseInt(h.slice(1), 16); return ((n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114) / 255; }
// o: {d, c1, c2, c3, t1, t2, t3, t4, chips:[], url:bool, link}
function posterPro(cv, fmt, o, img){
  var dims = { a4: [1240, 1754], post: [1080, 1080], story: [1080, 1920], solo: [900, 900] }[fmt] || [1240, 1754], W = dims[0], H = dims[1];
  cv.width = W; cv.height = H; var x = cv.getContext("2d");
  if (fmt === "solo") { x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.imageSmoothingEnabled = false; x.drawImage(img, 40, 40, W - 80, H - 80); return; }
  var d = o.d || "neon", c1 = o.c1, c2 = o.c2, c3 = o.c3, U = Math.min(W, H * .72) / 1240, sq = fmt === "post";
  var chips = (o.chips || []).filter(function(s){ return s && s.trim(); }).slice(0, 3);
  var onAcc = qrLum(c2) > .55 ? "#111" : "#fff";
  // ---------- fondo ----------
  x.fillStyle = c1; x.fillRect(0, 0, W, H);
  if (d === "neon") {
    var g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, qrMix(c1, .08)); g.addColorStop(1, qrMix(c1, -.45)); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.globalAlpha = .22; x.fillStyle = c2; x.beginPath(); x.arc(W * .92, H * .06, W * .38, 0, 7); x.fill(); x.beginPath(); x.arc(W * .04, H * .96, W * .34, 0, 7); x.fill(); x.globalAlpha = 1;
  } else if (d === "promo") {
    x.save(); x.translate(W / 2, H * .42); x.fillStyle = qrMix(c1, .12);
    for (var i = 0; i < 24; i += 2) { x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, Math.max(W, H) * 1.2, i * Math.PI / 12, (i + 1) * Math.PI / 12); x.fill(); }
    x.restore();
    x.setLineDash([28 * U, 18 * U]); x.lineWidth = 8 * U; x.strokeStyle = c2; x.strokeRect(28 * U, 28 * U, W - 56 * U, H - 56 * U); x.setLineDash([]);
  } else if (d === "kiosco") {
    x.globalAlpha = .12; x.fillStyle = c3; for (var yy = 0; yy < H; yy += 46 * U) for (var xx = (yy / (46 * U)) % 2 ? 23 * U : 0; xx < W; xx += 46 * U) { x.beginPath(); x.arc(xx, yy, 6 * U, 0, 7); x.fill(); } x.globalAlpha = 1;
  } else { // blanco
    x.lineWidth = 26 * U; x.strokeStyle = c2; x.strokeRect(13 * U, 13 * U, W - 26 * U, H - 26 * U);
  }
  var q = (sq ? .40 : .58) * W, pad = 34 * U, box = q + pad * 2, maxT = W * .86, cx = W / 2;
  var fg = function(x, y){ var maxH = (o.st && !sq) ? W * .66 : maxT;
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  // ---------- nombre ----------
  if (o.t1) {
    if (d === "kiosco") {
      var fs = qrFont(x, o.t1, maxT * .8, 74 * U, "800"); var tw = x.measureText(o.t1).width + 90 * U;
      x.save(); x.translate(cx, y + fs * .35); x.rotate(-.03); x.fillStyle = c3; qrRR(x, -tw / 2, -fs * .95, tw, fs * 1.4, 18 * U); x.fill(); x.fillStyle = c1; x.fillText(o.t1, 0, fs * .2); x.restore(); y += fs * 1.25;
    } else { var fs1 = qrFont(x, o.t1, maxT, 80 * U, "800"); x.fillStyle = d === "neon" ? qrMix(c2, .35) : (d === "blanco" ? c2 : c3); y += fs1 * .5; x.fillText(o.t1, cx, y); y += fs1 * .35; }
  }
  // ---------- titular (hasta 2 líneas) ----------
  if (o.t2) { var maxT0 = maxT; maxT = maxH;
    var words = o.t2.split(" "), l1 = o.t2, l2 = ""; x.font = "900 " + (128 * U) + "px Inter, 'Segoe UI', system-ui, sans-serif";
    if (x.measureText(o.t2).width > maxT && words.length > 1) { var h = Math.ceil(words.length / 2); l1 = words.slice(0, h).join(" "); l2 = words.slice(h).join(" "); }
    var fs2 = Math.min(qrFont(x, l1, maxT, (sq ? 96 : 132) * U, "900"), l2 ? qrFont(x, l2, maxT, (sq ? 96 : 132) * U, "900") : 999);
    x.font = "900 " + fs2 + "px Inter, 'Segoe UI', system-ui, sans-serif";
    x.fillStyle = d === "neon" ? c2 : (d === "promo" ? c3 : (d === "blanco" ? c3 : c3));
    if (d === "promo") { x.save(); x.shadowColor = "rgba(0,0,0,.35)"; x.shadowOffsetY = 8 * U; }
    y += fs2 * 1.0; x.fillText(l1, cx, y); if (l2) { y += fs2 * 1.02; x.fillText(l2, cx, y); }
    if (d === "promo") x.restore();
    y += fs2 * .45; maxT = maxT0;
  }
  // ---------- cinta "ESCANEÁ ACÁ" ----------
  var rib = (o.t3 || "").trim();
  var ribH = 0;
  if (rib && !sq) {
    var fs3 = qrFont(x, rib, box * .9, 50 * U, "800"); ribH = fs3 * 1.7; var rw = Math.min(box + 40 * U, x.measureText(rib).width + 90 * U);
    x.fillStyle = d === "kiosco" ? c3 : c2; qrRR(x, cx - rw / 2, y, rw, ribH, ribH / 2); x.fill();
    x.fillStyle = d === "kiosco" ? c1 : onAcc; x.fillText(rib, cx, y + ribH * .66);
    // flechita
    x.beginPath(); x.moveTo(cx - 22 * U, y + ribH - 2); x.lineTo(cx + 22 * U, y + ribH - 2); x.lineTo(cx, y + ribH + 22 * U); x.closePath(); x.fillStyle = d === "kiosco" ? c3 : c2; x.fill();
    y += ribH + 34 * U;
  }
  // ---------- QR ----------
  var bx = cx - box / 2, by = y;
  if (d === "kiosco") { x.fillStyle = c3; qrRR(x, bx + 22 * U, by + 22 * U, box, box, 30 * U); x.fill(); x.fillStyle = "#fff"; qrRR(x, bx, by, box, box, 30 * U); x.fill(); x.lineWidth = 10 * U; x.strokeStyle = c3; x.stroke(); }
  else if (d === "neon") { x.save(); x.shadowColor = c2; x.shadowBlur = 70 * U; x.fillStyle = "#fff"; qrRR(x, bx, by, box, box, 40 * U); x.fill(); x.restore(); }
  else if (d === "promo") { x.fillStyle = "#fff"; qrRR(x, bx, by, box, box, 36 * U); x.fill(); x.lineWidth = 14 * U; x.strokeStyle = c2; x.stroke(); }
  else { x.fillStyle = "#fff"; x.fillRect(bx, by, box, box); x.strokeStyle = c2; x.lineWidth = 14 * U; var L = 80 * U, e = -10 * U;
    [[bx - e * -1, by, 1, 1], [bx + box, by, -1, 1], [bx, by + box, 1, -1], [bx + box, by + box, -1, -1]].forEach(function(p){ x.beginPath(); x.moveTo(p[0], p[1] + L * p[3]); x.lineTo(p[0], p[1]); x.lineTo(p[0] + L * p[2], p[1]); x.stroke(); }); }
  x.imageSmoothingEnabled = false; x.drawImage(img, bx + pad, by + pad, q, q);
  // sticker
  if (o.st && !sq && x.canvas.width) {
    var sr = 105 * U, sx = W - 130 * U, sy = 140 * U; x.save(); x.translate(sx, sy); x.rotate(.25);
    x.beginPath(); for (var k = 0; k < 32; k++) { var a = k * Math.PI / 16, r = k % 2 ? sr * .82 : sr; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath();
    x.fillStyle = d === "kiosco" ? c2 : c2; x.fill(); x.fillStyle = d === "kiosco" ? "#fff" : c1 === "#fff" ? "#111" : (qrLum(c2) > .55 ? "#111" : "#fff");
    var sw = o.st.split(" "); var sfs = qrFont(x, sw.length > 1 ? sw.slice(0, Math.ceil(sw.length / 2)).join(" ") : o.st, sr * 1.4, 46 * U, "900");
    if (sw.length > 1) { var h2 = Math.ceil(sw.length / 2); x.fillText(sw.slice(0, h2).join(" "), 0, -sfs * .1); x.fillText(sw.slice(h2).join(" "), 0, sfs * .9); } else x.fillText(o.st, 0, sfs * .35);
    x.restore();
  }
  y = by + box + (d === "kiosco" ? 60 : 50) * U;
  if (sq && rib) { var f3 = qrFont(x, rib, maxT, 44 * U, "800"); x.fillStyle = d === "neon" ? "#fff" : c3; y += f3; x.fillText(rib, cx, y); y += 16 * U; }
  // ---------- chips ----------
  if (chips.length) {
    var cfs = (sq ? 30 : 38) * U; x.font = "700 " + cfs + "px Inter, 'Segoe UI', system-ui, sans-serif";
    var ws = chips.map(function(s){ return x.measureText(s).width + 56 * U; }), gap = 16 * U, tot = ws.reduce(function(a, b){ return a + b; }, 0) + gap * (chips.length - 1);
    var rows = tot > W * .92 ? chips.map(function(c, i){ return [i]; }) : [chips.map(function(c, i){ return i; })];
    if (rows.length > 1 && chips.length === 3 && ws[0] + ws[1] + gap < W * .92) rows = [[0, 1], [2]];
    var chH = cfs * 1.9;
    rows.forEach(function(rw){
      var tw2 = rw.reduce(function(a, i){ return a + ws[i]; }, 0) + gap * (rw.length - 1), xx2 = cx - tw2 / 2;
      rw.forEach(function(i){
        if (d === "blanco") { x.lineWidth = 5 * U; x.strokeStyle = c2; qrRR(x, xx2, y, ws[i], chH, chH / 2); x.stroke(); x.fillStyle = c2; }
        else if (d === "kiosco") { x.fillStyle = c3; qrRR(x, xx2, y, ws[i], chH, chH / 2); x.fill(); x.fillStyle = c1; }
        else if (d === "promo") { x.fillStyle = c2; qrRR(x, xx2, y, ws[i], chH, chH / 2); x.fill(); x.fillStyle = qrLum(c2) > .55 ? "#111" : "#fff"; }
        else { x.fillStyle = "rgba(255,255,255,.10)"; qrRR(x, xx2, y, ws[i], chH, chH / 2); x.fill(); x.lineWidth = 3 * U; x.strokeStyle = c2; x.stroke(); x.fillStyle = "#fff"; }
        x.fillText(chips[i], xx2 + ws[i] / 2, y + chH * .66); xx2 += ws[i] + gap;
      });
      y += chH + 16 * U;
    });
    y += 14 * U;
  }
  // ---------- subtexto ----------
  if (o.t4) { var f4 = qrFont(x, o.t4, maxT, (sq ? 30 : 40) * U, "600"); x.fillStyle = d === "neon" ? "rgba(255,255,255,.75)" : c3; x.globalAlpha = d === "neon" ? 1 : .85; y += f4; x.fillText(o.t4, cx, y); x.globalAlpha = 1; }
  return y; };
  var top = sq ? 60 * U : H * .05, foot = (o.url && o.link && !sq) ? 110 * U : 50 * U;
  var tmp = document.createElement("canvas").getContext("2d"), hh = fg(tmp, 0);
  fg(x, Math.max(top, (H - foot - hh) / 2 + 10 * U));
  // ---------- URL ----------
  if (o.url && o.link && !sq) { var u = o.link.replace(/^https?:\/\//, ""); qrFont(x, u, W * .9, 28 * U, "600"); x.fillStyle = d === "neon" ? c2 : c3; x.globalAlpha = .8; x.fillText(u, cx, H - 60 * U); x.globalAlpha = 1; }
}
var QR_PAL = [["#1C1530","#BEF264","#FFFFFF"],["#FFD60A","#E63946","#111111"],["#E63946","#FFD60A","#FFFFFF"],["#FFFFFF","#7C3AED","#111111"],["#0B3D2E","#FFB703","#FFFFFF"],["#003049","#F77F00","#FFFFFF"],["#FF5DA2","#FFF3B0","#1A1A1A"],["#111111","#FF3B30","#FFFFFF"]];
var QR_T3 = { neon: "ESCANEÁ Y PEDÍ", kiosco: "APUNTÁ LA CÁMARA ACÁ", promo: "ESCANEÁ Y MIRÁ LAS OFERTAS", blanco: "ESCANEÁ CON LA CÁMARA" };
var QR_ST = { neon: "", kiosco: "¡NUEVO!", promo: "HOY OFERTAS", blanco: "" };
function qrO(){
  var o = CFG.qrd || {}, d = QR_DIS[o.d] ? o.d : "neon", D = QR_DIS[d], s = function(k, def){ return o[k] == null ? def : o[k]; };
  return { d: d, c1: s("c1", D.c1), c2: s("c2", D.c2), c3: s("c3", D.c3),
    t1: s("t1", (CFG.titulo || CFG._shop || "{{APP}}").trim()), t2: s("t2", CFG.qr_txt || D.t2), t3: s("t3", QR_T3[d]),
    chips: o.chips || ["🛵 Delivery", "🏪 Retiro en " + (CFG.retiro_dir || "el local"), "🎁 Promos"],
    t4: s("t4", "Precios y stock al día · Pedido por WhatsApp"), st: s("st", QR_ST[d]), url: !!o.url, link: LINK };
}
function paneQR(){
  var o = qrO(), inp = function(id, lab, v, ph){ return '<label style="display:block;margin-top:8px">' + lab + '</label><input id="' + id + '" value="' + esc(v) + '" placeholder="' + esc(ph || "") + '" maxlength="60" style="width:100%">'; };
  var col = function(id, lab, v){ return '<label style="flex:1;text-align:center;font-size:13px">' + lab + '<input type="color" id="' + id + '" value="' + v + '" style="display:block;width:100%;height:44px;padding:2px;margin-top:4px;border-radius:10px;cursor:pointer"></label>'; };
  return '<div class="card" style="margin-bottom:12px"><h2>Cartel QR de tu tienda</h2>' +
    '<p style="color:var(--mut);font-size:13px;margin:4px 0 10px">Elegí un diseño, cambiá colores y textos, y descargalo o imprimilo. Los cambios se guardan solos.</p>' +
    '<label>Diseño</label><div class="grid g2" style="gap:8px;margin:4px 0 10px">' + Object.keys(QR_DIS).map(function(k){ return '<button class="btn ' + (o.d === k ? "" : "sec") + '" data-qrd="' + k + '" style="white-space:normal;padding:10px 6px">' + QR_DIS[k].n + '</button>'; }).join("") + '</div>' +
    '<label>Formato</label><select id="qr_fmt" style="width:100%">' + [["a4","Cartel para imprimir (hoja A4)"],["post","Publicación para redes (cuadrado)"],["story","Historia / estado de WhatsApp (vertical)"],["solo","Solo el código QR"]].map(function(x){ return '<option value="' + x[0] + '"' + (FMT === x[0] ? " selected" : "") + '>' + x[1] + '</option>'; }).join("") + '</select>' +
    '<div style="margin:12px 0;text-align:center;background:var(--card2);border-radius:14px;padding:10px"><canvas id="qr_cv" style="max-width:100%;max-height:460px;border-radius:8px"></canvas></div>' +
    '<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:6px"><button class="btn" id="qr_dl">⬇️ Descargar imagen</button><button class="btn sec" id="qr_pr">🖨️ Imprimir</button><button class="btn sec" id="qr_sh">📤 Compartir</button></div>' +
    '<h3 style="margin:16px 0 6px">🎨 Colores</h3><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px">' + QR_PAL.map(function(p, i){ return '<button type="button" data-qrp="' + i + '" aria-label="Paleta ' + (i + 1) + '" style="width:54px;height:34px;border-radius:10px;border:2px solid var(--line,#ccc);cursor:pointer;background:linear-gradient(135deg,' + p[0] + ' 0 50%,' + p[1] + ' 50% 80%,' + p[2] + ' 80%)"></button>'; }).join("") + '</div>' +
    '<div style="display:flex;gap:8px">' + col("qr_c1", "Fondo", o.c1) + col("qr_c2", "Destacado", o.c2) + col("qr_c3", "Texto", o.c3) + '</div>' +
    '<h3 style="margin:16px 0 0">✏️ Textos</h3><small style="color:var(--mut)">Dejá un campo vacío para que no aparezca.</small>' +
    inp("qr_t1", "Nombre", o.t1) + inp("qr_t2", "Título grande", o.t2, "PEDÍ ONLINE") + inp("qr_t3", "Frase sobre el QR", o.t3, "ESCANEÁ Y PEDÍ") +
    inp("qr_k0", "Etiqueta 1", o.chips[0] || "") + inp("qr_k1", "Etiqueta 2", o.chips[1] || "") + inp("qr_k2", "Etiqueta 3", o.chips[2] || "") +
    inp("qr_t4", "Texto de abajo", o.t4) + inp("qr_st", "Sello en la esquina", o.st, "¡NUEVO!") +
    '<label style="display:flex;gap:10px;align-items:center;margin:12px 0;font-weight:600"><input type="checkbox" id="qr_url"' + (o.url ? " checked" : "") + ' style="width:20px;height:20px"> Mostrar la dirección web abajo</label>' +
    '<button class="btn sec" id="qr_rst" style="margin-top:4px">↩️ Volver a los textos y colores de este diseño</button></div>';
}
var QRIMG = null, QR_T = 0;
function qrInit(main){
  var cv = main.querySelector("#qr_cv"), sel = main.querySelector("#qr_fmt"), q = function(s){ return main.querySelector(s); };
  var lee = function(){
    var o = CFG.qrd || {}; o.d = o.d || "neon";
    ["c1","c2","c3","t1","t2","t3","t4","st"].forEach(function(k){ o[k] = q("#qr_" + k).value.trim ? q("#qr_" + k).value.trim() : q("#qr_" + k).value; });
    o.chips = [q("#qr_k0").value.trim(), q("#qr_k1").value.trim(), q("#qr_k2").value.trim()]; o.url = q("#qr_url").checked; CFG.qrd = o;
  };
  var pinta = function(){ FMT = sel.value; if (QRIMG && QRIMG.complete) posterPro(cv, FMT, qrO(), QRIMG); };
  var cambio = function(){ lee(); pinta(); clearTimeout(QR_T); QR_T = setTimeout(function(){ save(true).catch(function(){}); }, 900); };
  var rearmar = function(){ var p = main.querySelector('[data-pane="qr"]') || cv.closest(".card").parentNode; p.innerHTML = paneQR(); qrInit(main); };
  sel.onchange = pinta;
  main.querySelectorAll("#qr_c1,#qr_c2,#qr_c3,#qr_t1,#qr_t2,#qr_t3,#qr_t4,#qr_st,#qr_k0,#qr_k1,#qr_k2").forEach(function(e){ e.oninput = cambio; });
  q("#qr_url").onchange = cambio;
  main.querySelectorAll("[data-qrp]").forEach(function(b){ b.onclick = function(){ var p = QR_PAL[b.dataset.qrp]; q("#qr_c1").value = p[0]; q("#qr_c2").value = p[1]; q("#qr_c3").value = p[2]; cambio(); }; });
  main.querySelectorAll("[data-qrd]").forEach(function(b){ b.onclick = function(){ lee(); var d = b.dataset.qrd, D = QR_DIS[d], o = CFG.qrd; o.d = d; o.c1 = D.c1; o.c2 = D.c2; o.c3 = D.c3; o.st = QR_ST[d]; if (!o.t3 || QR_T3[o.t3] || Object.keys(QR_T3).some(function(k){ return QR_T3[k] === o.t3; })) o.t3 = QR_T3[d]; rearmar(); save(true).catch(function(){}); }; });
  q("#qr_rst").onclick = function(){ var d = (CFG.qrd || {}).d || "neon"; CFG.qrd = { d: d }; delete CFG.qr_txt; rearmar(); save(true).catch(function(){}); };
  if (QRIMG && QRIMG.complete) pinta(); else { QRIMG = new Image(); QRIMG.onload = pinta; QRIMG.onerror = function(){ toast("No pude cargar el QR."); }; QRIMG.src = "/tienda/f/0"; }
  var nombre = function(){ return "qr-tienda-" + FMT + ".png"; };
  q("#qr_dl").onclick = function(){ var a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = nombre(); document.body.appendChild(a); a.click(); a.remove(); };
  q("#qr_pr").onclick = function(){
    var w = window.open("", "_blank"); if (!w) { toast("Permití las ventanas emergentes para imprimir."); return; }
    w.document.write('<!DOCTYPE html><title>QR tienda</title><style>@page{size:A4;margin:0}html,body{margin:0}img{display:block;width:100%;' + (FMT === "a4" ? 'height:100vh;object-fit:contain' : 'max-width:150mm;margin:20mm auto') + '}</style><img src="' + cv.toDataURL("image/png") + '" onload="setTimeout(function(){print()},300)">');
    w.document.close();
  };
  q("#qr_sh").onclick = function(){
    cv.toBlob(function(b){
      var f = new File([b], nombre(), { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], text: "Pedí online acá: " + LINK }).catch(function(){});
      else { window.open("https://wa.me/?text=" + encodeURIComponent("Mirá los productos y precios del {{RUBRO}} y hacé tu pedido acá: " + LINK), "_blank"); }
    }, "image/png");
  };
}
function rr(x, a, y, w, h, r){ x.beginPath(); x.moveTo(a + r, y); x.arcTo(a + w, y, a + w, y + h, r); x.arcTo(a + w, y + h, a, y + h, r); x.arcTo(a, y + h, a, y, r); x.arcTo(a, y, a + w, y, r); x.closePath(); }
function fitText(x, t, max, size, weight){ do { x.font = weight + " " + size + "px Inter, system-ui, sans-serif"; size -= 2; } while (x.measureText(t).width > max && size > 12); }
function panePagos(c){
  var P = [["efectivo","💵 Efectivo"],["transferencia","🏦 Transferencia"],["mercadopago","📱 Mercado Pago"],["tarjeta","💳 Tarjeta (débito/crédito)"]];
  return '<div class="card" style="margin-bottom:12px"><h2>¿Cómo te pueden pagar?</h2>' +
    '<p style="color:var(--mut);font-size:13px;margin:4px 0 8px">El cliente elige una al hacer el pedido (comidas y cualquier producto) y te llega escrito en el WhatsApp. Si elige efectivo, puede poner con cuánto paga para que prepares el vuelto.</p>' +
    P.map(function(x){ return '<label style="display:flex;gap:10px;align-items:center;margin:10px 0;font-weight:600"><input type="checkbox" data-pago="' + x[0] + '"' + (c.pagos.indexOf(x[0]) >= 0 ? " checked" : "") + ' style="width:20px;height:20px"> ' + x[1] + '</label>'; }).join("") +
    field("t_alias", "Alias o CBU para transferencia / Mercado Pago", c.alias, "Ej: minegocio.mp") +
    '<small style="color:var(--mut)">Se le muestra al cliente con un botón para copiarlo.</small></div>';
}
function paneClientes(c){
  var cl = c.club;
  return '<div class="card" style="margin-bottom:12px"><h2>Para escribirles hoy</h2><p style="color:var(--mut);font-size:13px;margin:4px 0 8px">Clientes que pidieron hace ' + c.recontacto + ' días o más y no volvieron a pedir. Tocá <b>Enviar</b> y se abre WhatsApp con el mensaje listo; queda marcado como enviado.</p><div id="t_rec">Cargando…</div></div>' +
    '<div class="card" style="margin-bottom:12px"><h2>Mensaje de vuelta</h2>' + field("t_dias", "Días sin pedir para recordarle", c.recontacto, "7") +
    '<label>Mensaje</label><textarea id="t_msgv" rows="4" style="width:100%">' + esc(c.msg_vuelta || "¡Hola {nombre}! 👋 Hace unos días pediste {ultimo} en {tienda}. ¿Te tentás de nuevo? Mirá lo que hay hoy y pedí desde acá: {link}") + '</textarea>' +
    '<small style="color:var(--mut)">Se reemplaza solo: {nombre} {ultimo} (lo último que pidió) {tienda} {link} {pedidos} (cuántos pidió)</small></div>' +
    '<div class="card" style="margin-bottom:12px"><h2>Club de clientes ⭐</h2>' + chk("t_club", cl.on, "Premio por pedidos", "Cada cierta cantidad de pedidos el cliente gana un premio. Se cuenta por su número de WhatsApp y te avisa en el mensaje del pedido.") +
    '<div style="display:grid;grid-template-columns:1fr 2fr;gap:8px"><div>' + field("t_cada", "Cada", cl.cada, "10") + '</div><div>' + field("t_premio", "Premio", cl.premio, "Ej: una gaseosa gratis") + '</div></div></div>' +
    '<div class="card" style="margin-bottom:12px"><h2>Mejores clientes</h2><div id="t_top">Cargando…</div></div>' +
    '<div class="card" style="margin-bottom:12px"><h2>Últimos pedidos de la tienda</h2><div id="t_ult">Cargando…</div></div>';
}
function fd(ts){ var d = new Date(ts); return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }); }
function resumenItems(det){ try { return JSON.parse(det).map(function(x){ return x.n + " " + x.nombre + (x.op && x.op.length ? " (" + x.op.join(", ") + ")" : ""); }).join(", "); } catch(e){ return ""; } }
function clientesInit(main){
  api("tienda/clientes").then(function(rows){
    PEDS = rows; var by = {};
    rows.forEach(function(r){ if (!r.tel) return; var c = by[r.tel] = by[r.tel] || { tel: r.tel, nombre: r.nombre, n: 0, gasto: 0, ultimo: r, contactado: r.contactado || 0 }; c.n++; c.gasto += r.total || 0; if (r.ts > c.ultimo.ts) c.ultimo = r; });
    var cl = Object.keys(by).map(function(k){ return by[k]; }), lim = Date.now() - CFG.recontacto * 864e5;
    var rec = cl.filter(function(c){ return c.ultimo.ts <= lim && (!c.contactado || c.contactado < c.ultimo.ts); }).sort(function(a, b){ return b.n - a.n; });
    var el = main.querySelector("#t_rec");
    el.innerHTML = rec.length ? rec.map(function(c){ var dias = Math.floor((Date.now() - c.ultimo.ts) / 864e5);
      return '<div style="display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)"><div style="flex:1;min-width:0"><b>' + esc(c.nombre || "Cliente") + '</b> <small style="color:var(--mut)">+' + esc(c.tel) + '</small><br><small style="color:var(--mut)">' + c.n + ' pedido' + (c.n > 1 ? 's' : '') + ' · último hace ' + dias + ' días: ' + esc(resumenItems(c.ultimo.detalle)) + '</small></div><button class="btn sm" data-wa="' + esc(c.tel) + '">Enviar</button></div>'; }).join("")
      : '<p style="color:var(--mut)">Nadie para recontactar por ahora. Los pedidos que hagan los clientes con su WhatsApp van a aparecer acá a los ' + CFG.recontacto + ' días.</p>';
    el.querySelectorAll("[data-wa]").forEach(function(b){ b.onclick = function(){
      var c = by[b.dataset.wa], ult = "";
      try { ult = JSON.parse(c.ultimo.detalle).map(function(x){ return x.nombre; }).slice(0, 2).join(" y "); } catch(e){}
      var msg = (main.querySelector("#t_msgv").value || "").replace(/\{nombre\}/g, (c.nombre || "").split(" ")[0]).replace(/\{ultimo\}/g, ult || "en la tienda").replace(/\{tienda\}/g, CFG.titulo || CFG._shop || "el {{RUBRO}}").replace(/\{link\}/g, LINK).replace(/\{pedidos\}/g, c.n);
      window.open("https://wa.me/" + c.tel + "?text=" + encodeURIComponent(msg), "_blank");
      api("tienda/clientes/contactado", { tel: c.tel }).then(function(){ b.textContent = "Enviado ✓"; b.disabled = true; b.className = "btn sec sm"; }).catch(function(e){ toast(e.message); });
    }; });
    var top = cl.sort(function(a, b){ return b.n - a.n || b.gasto - a.gasto; }).slice(0, 10);
    main.querySelector("#t_top").innerHTML = top.length ? top.map(function(c, i){ return '<div style="display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid var(--line)"><span>' + (i + 1) + '. <b>' + esc(c.nombre || "Cliente") + '</b> <small style="color:var(--mut)">+' + esc(c.tel) + '</small></span><span>' + c.n + ' ped. · ' + money(c.gasto) + '</span></div>'; }).join("") : '<p style="color:var(--mut)">Todavía no hay pedidos con WhatsApp.</p>';
    main.querySelector("#t_ult").innerHTML = rows.length ? rows.slice(0, 30).map(function(r){ return '<div style="padding:8px 0;border-top:1px solid var(--line);font-size:14px"><b>' + esc(r.nombre || "Cliente") + '</b> · ' + money(r.total) + ' · ' + esc(r.pago || "") + ' <small style="color:var(--mut)">' + fd(r.ts) + '</small><br><small style="color:var(--mut)">' + esc(resumenItems(r.detalle)) + ' · ' + esc(r.modo || "") + '</small></div>'; }).join("") : '<p style="color:var(--mut)">Todavía no entraron pedidos por la tienda.</p>';
  }).catch(function(e){ main.querySelector("#t_rec").textContent = e.message; });
}
function paneEnvio(c){
  var e = c.envio, tiene = e.lat != null && e.lng != null;
  return '<div class="card" style="margin-bottom:12px"><h2>🛵 Envíos a domicilio</h2>' +
    chk("e_on", e.on !== false, "Hacer envíos", "Si lo apagás, la tienda solo ofrece pasar a retirar.") +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div>' + field("e_costo", "Costo del envío ($)", e.costo, "1000") + '</div><div>' + field("e_km", "Distancia máxima (km)", e.km, "2") + '</div>' +
    '<div><label>Envíos desde</label><input type="time" id="e_desde" value="' + esc(e.desde || "19:00") + '" style="width:100%"></div><div><label>hasta</label><input type="time" id="e_hasta" value="' + esc(e.hasta || "00:00") + '" style="width:100%"></div></div>' +
    '<small style="color:var(--mut)">Si el cliente está más lejos que la distancia máxima, la tienda le dice que es para pasar a retirar. 00:00 = medianoche.</small>' +
    '<h3 style="margin:16px 0 4px;font-size:15px">📍 Ubicación del local</h3>' +
    '<p style="color:var(--mut);font-size:13px;margin:4px 0 8px">Desde acá se mide la distancia a cada cliente. Lo más preciso: tocá el botón estando en el {{RUBRO}} con el celular.</p>' +
    '<button class="btn" id="e_gps" style="width:100%">📍 Usar la ubicación de este celular (estoy en el {{RUBRO}})</button>' +
    '<label>O buscá la dirección del {{RUBRO}}</label><div class="row" style="gap:8px"><input id="e_dir" value="' + esc(e.dir || "") + '" placeholder="Calle, número y ciudad" style="flex:1;min-width:0"><button class="btn sec" id="e_bus">Buscar</button></div>' +
    '<div id="e_map">' + (tiene ? mapaLocal(e) : '<p style="color:var(--bad);font-size:13px;margin-top:8px">⚠️ Todavía no cargaste la ubicación del local: sin eso no se puede controlar la distancia de 2 km.</p>') + '</div></div>';
}
function mapaLocal(e){ return '<p style="color:var(--ok);font-size:13px;margin:8px 0 4px">✓ Ubicación guardada' + (e.dir ? ': ' + esc(e.dir) : '') + '</p><iframe style="width:100%;height:200px;border:0;border-radius:12px" loading="lazy" src="https://maps.google.com/maps?q=' + e.lat + ',' + e.lng + '&z=15&output=embed"></iframe><small style="color:var(--mut)">Revisá que el punto esté en el {{RUBRO}} y tocá <b>Guardar</b>.</small>'; }
function envioInit(main){
  var g = main.querySelector("#e_gps"), bu = main.querySelector("#e_bus"); if (!g) return;
  var poner = function(lat, lng, dir){ collect(); CFG.envio.lat = Math.round(lat * 1e6) / 1e6; CFG.envio.lng = Math.round(lng * 1e6) / 1e6; if (dir != null) CFG.envio.dir = dir; main.querySelector("#e_map").innerHTML = mapaLocal(CFG.envio); toast("Ubicación marcada. Tocá Guardar."); };
  g.onclick = function(){
    if (!navigator.geolocation) { toast("Este dispositivo no comparte ubicación."); return; }
    g.disabled = true; g.textContent = "Buscando…";
    navigator.geolocation.getCurrentPosition(function(p){ g.disabled = false; g.textContent = "📍 Usar la ubicación de este celular (estoy en el {{RUBRO}})"; poner(p.coords.latitude, p.coords.longitude, main.querySelector("#e_dir").value.trim()); },
      function(){ g.disabled = false; g.textContent = "📍 Usar la ubicación de este celular (estoy en el {{RUBRO}})"; toast("No pude tomar la ubicación: revisá el permiso y el GPS."); }, { enableHighAccuracy: true, timeout: 15000 });
  };
  bu.onclick = function(){
    var q = main.querySelector("#e_dir").value.trim(); if (q.length < 5) { toast("Escribí calle, número y ciudad."); return; }
    bu.disabled = true;
    fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ar&accept-language=es&q=" + encodeURIComponent(q)).then(function(r){ return r.json(); }).then(function(r){
      bu.disabled = false; if (!r || !r.length) { toast("No encontré esa dirección. Probá agregando la ciudad."); return; }
      poner(Number(r[0].lat), Number(r[0].lon), q);
    }).catch(function(){ bu.disabled = false; toast("No pude buscar la dirección."); });
  };
}
})();
