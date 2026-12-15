
// ===== Funciones por comercio: /panel-gestion/comercios (se agrega al final del worker "alitienda") =====
// Usa el login del panel existente (misma clave): valida pidiendo HEAD /panel-gestion con la misma autorización.
// Lee y guarda vía el service binding APP (entrypoint Admin de alitienda-app): listarComercios / setFunciones.
const PANEL_FUNCIONES = "/panel-gestion/comercios";
const fetchAntesDeFunciones = worker_default.fetch;
worker_default.fetch = async function (request, env, ctx) {
  const url = new URL(request.url);
  const anterior = () => fetchAntesDeFunciones.call(this, request, env, ctx);
  // Link al panel nuevo desde el inicio y desde Suscripciones
  if (request.method === "GET" && (url.pathname === "/panel-gestion" || url.pathname === "/panel-gestion/" || url.pathname === "/panel-gestion/suscripciones")) {
    const res = await anterior();
    if (res.status !== 200 || !(res.headers.get("content-type") || "").includes("text/html")) return res;
    let html = await res.text();
    const link = '<a href="/panel-gestion/comercios">Comercios y funciones</a>';
    html = html.includes("<nav><a href=/panel-gestion/suscripciones>Suscripciones</a></nav>")
      ? html.replace("<nav><a href=/panel-gestion/suscripciones>Suscripciones</a></nav>", "<nav><a href=/panel-gestion/suscripciones>Suscripciones</a> · " + link + "</nav>")
      : html.replace('<a href="/panel-gestion">Volver al panel</a>', '<a href="/panel-gestion">Volver al panel</a> · ' + link);
    return new Response(html, res);
  }
  if (url.pathname !== PANEL_FUNCIONES && url.pathname !== PANEL_FUNCIONES + "/") return anterior();
  const cab = {
    "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex, nofollow", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  };
  if (url.hostname !== "alitienda.com.ar") return new Response("No encontrado", { status: 404, headers: cab });
  // Mismo login que el panel
  const prueba = await fetchAntesDeFunciones.call(this, new Request("https://alitienda.com.ar/panel-gestion", { method: "HEAD", headers: { Authorization: request.headers.get("Authorization") || "" } }), env, ctx);
  if (prueba.status !== 200) return new Response("Ingresá con tu usuario y contraseña.", { status: 401, headers: { ...cab, "WWW-Authenticate": 'Basic realm="Alitienda Gestion", charset="UTF-8"' } });
  if (!env.APP) return new Response("Falta conectar la app (binding APP).", { status: 500, headers: cab });

  if (request.method === "POST") {
    // Mismo sitio: Origin igual, o (si el navegador manda Origin "null") Sec-Fetch-Site same-origin
    const origen = request.headers.get("origin"), sitio = request.headers.get("sec-fetch-site");
    if (origen !== url.origin && sitio !== "same-origin") return new Response("Envío no permitido.", { status: 403, headers: cab });
    const form = await request.formData();
    const slug = String(form.get("slug") || "");
    const accion = String(form.get("accion") || "");
    const volver = (msg) => Response.redirect(new URL(PANEL_FUNCIONES + "?ok=" + encodeURIComponent(slug) + "&msg=" + encodeURIComponent(msg) + "#c-" + encodeURIComponent(slug), url), 303);
    const fallo = (e) => new Response("No se pudo guardar: " + String(e && e.message || e), { status: 400, headers: { ...cab, "Content-Type": "text/plain; charset=utf-8" } });
    if (accion === "marca") {
      try {
        const cambios = {};
        if (form.get("sin_color")) cambios.color = "";
        else if (/^#[0-9a-fA-F]{6}$/.test(String(form.get("color") || ""))) cambios.color = String(form.get("color"));
        const f = form.get("logo");
        if (form.get("sin_logo")) cambios.logo = "";
        else if (f && typeof f === "object" && f.size) {
          if (!/^image\/(png|jpeg|webp)$/.test(f.type)) throw new Error("El logo tiene que ser PNG, JPG o WEBP.");
          if (f.size > 200000) throw new Error("El logo pesa más de 200 KB. Achicalo y volvé a probar.");
          const u = new Uint8Array(await f.arrayBuffer()); let bin = "";
          for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
          cambios.logo = `data:${f.type};base64,` + btoa(bin);
        }
        await env.APP.marca(slug, cambios);
        return volver("Color y logo guardados. El comercio lo ve al recargar la app.");
      } catch (e) { return fallo(e); }
    }
    if (accion === "arca_pedido") {
      try {
        const r = await env.APP.arca(slug, { pedido: { cuit: String(form.get("cuit") || ""), razon: String(form.get("razon") || ""), ambiente: String(form.get("ambiente") || "") } });
        return new Response(r.csr, { headers: { ...cab, "Content-Type": "application/pkcs10", "Content-Disposition": `attachment; filename="${slug.replace(/[^a-z0-9-]/g, "")}-arca.csr"` } });
      } catch (e) { return fallo(e); }
    }
    if (accion === "arca_cert") {
      try {
        const f = form.get("cert");
        if (!f || typeof f !== "object" || !f.size) throw new Error("Elegí el archivo .crt que te dio ARCA.");
        if (f.size > 20000) throw new Error("Ese archivo es demasiado grande para ser un certificado.");
        await env.APP.arca(slug, { certificado: await f.text() });
        return volver("Certificado de ARCA instalado.");
      } catch (e) { return fallo(e); }
    }
    if (accion === "arca_ambiente") {
      try { await env.APP.arca(slug, { ambiente: String(form.get("ambiente") || "") }); return volver("Ambiente de ARCA cambiado."); }
      catch (e) { return fallo(e); }
    }
    const prendidas = form.getAll("f").map(String);
    try {
      const actual = await env.APP.funciones(slug);
      const enPlan = actual.lista.filter((f) => f.en_plan).map((f) => f.k);
      // Lo que está en el plan y no quedó tildado → apagado. Lo que está fuera del plan se conserva como estaba.
      const fuera = actual.apagadas.filter((k) => !enPlan.includes(k));
      await env.APP.setFunciones(slug, [...fuera, ...enPlan.filter((k) => !prendidas.includes(k))]);
    } catch (e) {
      return new Response("No se pudo guardar: " + String(e && e.message || e), { status: 400, headers: { ...cab, "Content-Type": "text/plain; charset=utf-8" } });
    }
    return Response.redirect(new URL(PANEL_FUNCIONES + "?ok=" + encodeURIComponent(slug) + "#c-" + encodeURIComponent(slug), url), 303);
  }
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { ...cab, Allow: "GET, HEAD, POST" } });

  const e = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const comercios = await env.APP.listarComercios();
  const subs = new Map();
  try {
    for (const s of (await env.DB.prepare("SELECT comercio_slug, email, estado FROM suscripciones WHERE comercio_slug IS NOT NULL").all()).results) subs.set(s.comercio_slug, s);
  } catch {}
  const ok = url.searchParams.get("ok"), msg = url.searchParams.get("msg");
  const extra = new Map(await Promise.all(comercios.map(async (c) => {
    const [m, a] = await Promise.all([env.APP.marca(c.slug).catch(() => ({})), env.APP.arca(c.slug).catch(() => ({}))]);
    return [c.slug, { color: m.color || "", logo: !!m.logo, arca: a }];
  })));
  const tarjetas = comercios.map((c) => {
    const s = subs.get(c.slug), F = c.funciones;
    const filas = F.lista.map((f) => f.en_plan
      ? `<label class="f"><input type="checkbox" name="f" value="${e(f.k)}"${f.activa ? " checked" : ""}> ${e(f.n)}</label>`
      : `<label class="f no"><input type="checkbox" disabled> ${e(f.n)} <small>🔒 requiere plan ${e(f.requiere)}</small></label>`).join("");
    return `<article id="c-${e(c.slug)}"><h2>${e(c.nombre)} <small>${e(c.slug)}.alitienda.com.ar</small></h2>
<p class="m">Plan: <b>${e(F.plan_nombre)}</b>${c.estado === "prueba" ? " (prueba gratis hasta " + e(c.prueba_hasta || "—") + ": tiene todo)" : ""} · Estado: ${e(c.estado)}${s ? " · Suscripción: " + e(s.estado) : ""} · ${F.activas.length} de ${F.lista.length} funciones activas</p>
${ok === c.slug ? `<p class="ok">✔ ${e(msg || "Guardado. El comercio lo ve al recargar la app.")}</p>` : ""}
<form method="post"><input type="hidden" name="slug" value="${e(c.slug)}"><div class="g">${filas}</div><button>Guardar funciones</button></form>
${panelExtra(c, extra.get(c.slug) || {}, e)}</article>`;
  }).join("");
  const html = `<!doctype html><html lang="es-AR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Comercios y funciones | Alitienda</title>
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui;color:#11291f;background:#f2f6f3}main{max-width:1120px;margin:auto;padding:28px 16px 60px}a{color:#07593a;font-weight:700}
h1{margin:.4rem 0}article{background:#fff;border:1px solid #d9e4dc;border-radius:14px;padding:16px 18px;margin:14px 0}h2{font-size:1.15rem;margin:0}h2 small{font-weight:400;color:#43564a;font-size:.85rem}
.m{color:#43564a;margin:.3rem 0 .8rem;font-size:.95rem}.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:6px 14px;margin-bottom:12px}
.f{display:flex;gap:8px;align-items:center}.f input{width:18px;height:18px}.no{color:#8a978f}.no small{color:#8a5a00}.ok{background:#e8f4ec;border-radius:8px;padding:6px 10px}
details{margin-top:12px;border-top:1px solid #e3ebe5;padding-top:10px}summary{cursor:pointer;font-weight:700}.x{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;margin:8px 0}
.x input[type=text],.x select{font:inherit;padding:6px 8px;border:1px solid #c9d6cd;border-radius:8px}.sw{display:inline-block;width:18px;height:18px;border-radius:5px;vertical-align:middle;border:1px solid #0002}
button{background:#0B7A52;color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer}</style>
<main><a href="/panel-gestion">Volver al panel</a> · <a href="/panel-gestion/suscripciones">Suscripciones</a><h1>Comercios y funciones</h1>
<p>Prendé o apagá funciones por comercio: lo apagado desaparece del menú y queda bloqueado. Vender, Caja, Productos, Resumen y Ajustes siempre están. El plan pone el máximo; lo que no entra se ve con candado.</p>
${tarjetas || "<p>Todavía no hay comercios.</p>"}</main></html>`;
  return new Response(request.method === "HEAD" ? null : html, { headers: { ...cab, "Content-Type": "text/html; charset=utf-8" } });
};

// Marca (color y logo) y certificado ARCA de un comercio
function panelExtra(c, x, e) {
  const a = x.arca || {}, sl = e(c.slug);
  const hid = (ac) => `<input type="hidden" name="slug" value="${sl}"><input type="hidden" name="accion" value="${ac}">`;
  const estadoArca = a.certificado ? `✔ Certificado instalado${a.cert_vence ? " (vence " + e(a.cert_vence) + ")" : ""} · Ambiente: <b>${a.ambiente === "produccion" ? "Producción" : "Homologación (prueba)"}</b>`
    : a.csr_generado ? "Pedido generado para CUIT " + e(a.cuit) + ": falta subirlo a ARCA e instalar el .crt" : "Sin certificado";
  return `<details><summary>Color y logo ${x.color ? `<span class="sw" style="background:${e(x.color)}"></span>` : ""}${x.logo ? " · con logo" : ""}</summary>
<form method="post" enctype="multipart/form-data">${hid("marca")}<div class="x">
<label>Color <input type="color" name="color" value="${e(x.color || "#0B7A52")}"></label>
<label><input type="checkbox" name="sin_color"> Volver al verde Alitienda</label></div><div class="x">
<label>Logo (PNG, JPG o WEBP, hasta 200 KB) <input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
${x.logo ? '<label><input type="checkbox" name="sin_logo"> Quitar logo</label>' : ""}</div><button>Guardar color y logo</button></form></details>
<details><summary>Factura ARCA · ${a.certificado ? "✔ lista" : a.csr_generado ? "pedido generado" : "sin certificado"}</summary><p class="m">${estadoArca}</p>
<form method="post">${hid("arca_pedido")}<div class="x"><b>1.</b> <label>CUIT <input type="text" name="cuit" inputmode="numeric" pattern="[0-9-]{11,13}" value="${e(a.cuit || "")}" required></label>
<label>Razón social <input type="text" name="razon" value="${e(c.nombre)}"></label></div>
<button>${a.csr_generado ? "Generar pedido nuevo (.csr)" : "Generar pedido (.csr)"}</button> <small>${a.certificado ? "Ojo: un pedido nuevo invalida el certificado instalado." : "Se descarga el archivo para subir en ARCA → Administración de Certificados Digitales."}</small></form>
${a.csr_generado ? `<form method="post" enctype="multipart/form-data">${hid("arca_cert")}<div class="x"><b>2.</b> <label>Certificado de ARCA (.crt) <input type="file" name="cert" accept=".crt,.pem,.cer" required></label></div><button>Instalar certificado</button></form>` : ""}
${a.certificado ? `<form method="post">${hid("arca_ambiente")}<div class="x"><b>3.</b> <label>Ambiente <select name="ambiente"><option value="homologacion"${a.ambiente !== "produccion" ? " selected" : ""}>Homologación (prueba)</option><option value="produccion"${a.ambiente === "produccion" ? " selected" : ""}>Producción (facturas reales)</option></select></label><button>Cambiar</button></div></form>` : ""}
</details>`;
}
