
// ===== Alta automática de comercios al cobrar (se agrega al final del worker "alitienda") =====
// Usa del worker original: worker_default, mp, schema, json, err. Binding APP = alitienda-app (entrypoint Admin).
async function altaSchema(db) {
  await schema(db);
  for (const col of ["comercio_slug TEXT", "clave_temporal TEXT", "sincronizado TEXT"]) {
    try { await db.prepare("ALTER TABLE suscripciones ADD COLUMN " + col).run(); } catch {}
  }
}
let altaSchemaOk = false;
async function altaPrep(env) { if (!altaSchemaOk) { await altaSchema(env.DB); altaSchemaOk = true; } }

// Trae el estado real de Mercado Pago y deja el comercio igual: autorizada → activo; pausada/cancelada → suspendido.
async function sincronizarSuscripcion(env, sub) {
  if (!sub || !sub.preapproval_id || !env.APP) return sub;
  const pre = await mp(env, "/preapproval/" + encodeURIComponent(sub.preapproval_id));
  if (String(pre.external_reference || "") !== sub.id) throw new Error("La suscripción no coincide con Mercado Pago");
  const estado = String(pre.status || "desconocido");
  await env.DB.prepare("UPDATE suscripciones SET estado=?, sincronizado=CURRENT_TIMESTAMP WHERE id=?").bind(estado, sub.id).run();
  if (estado === "authorized") {
    const r = await env.APP.activarSuscripcion({ suscripcion_id: sub.id, negocio: sub.negocio, email: sub.email, whatsapp: sub.whatsapp, plan: sub.plan });
    await env.DB.prepare("UPDATE suscripciones SET comercio_slug=?, clave_temporal=COALESCE(?, clave_temporal) WHERE id=?").bind(r.slug, r.clave, sub.id).run();
    if (r.nuevo) await avisarDueno(env, `🟢 Nuevo comercio pago: ${sub.negocio} (${sub.plan})\n${r.direccion}\nWhatsApp: ${sub.whatsapp}`);
    else if (sub.estado !== "authorized") await avisarDueno(env, `🟢 Suscripción activa: ${sub.negocio} → ${r.direccion}`);
  } else if (estado === "paused" || estado === "cancelled") {
    const r = await env.APP.suspenderSuscripcion(sub.id);
    if (r.cambio) await avisarDueno(env, `⏸️ Cobro ${estado === "paused" ? "pausado" : "cancelado"}: ${sub.negocio}. Acceso pausado (datos guardados).`);
  }
  return env.DB.prepare("SELECT * FROM suscripciones WHERE id=?").bind(sub.id).first();
}

// Aviso al dueño por Telegram (opcional: secretos AVISO_TG_TOKEN y AVISO_TG_CHAT).
async function avisarDueno(env, texto) {
  if (!env.AVISO_TG_TOKEN || !env.AVISO_TG_CHAT) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.AVISO_TG_TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: env.AVISO_TG_CHAT, text: texto }) });
  } catch (e) { console.error("aviso telegram", e); }
}

// Página de regreso desde Mercado Pago: /api/bienvenida?s=<id secreto de la suscripción>
async function bienvenida(env, url) {
  await altaPrep(env);
  const id = String(url.searchParams.get("s") || "");
  if (!/^[0-9a-f]{24}$/.test(id)) return err("Link inválido.", 404);
  let sub = await env.DB.prepare("SELECT * FROM suscripciones WHERE id=?").bind(id).first();
  if (!sub) return err("Link inválido.", 404);
  if (sub.estado !== "authorized" || !sub.comercio_slug) {
    try { sub = await sincronizarSuscripcion(env, sub); } catch (e) { console.error("bienvenida", e); }
  }
  if (sub.estado !== "authorized" || !sub.comercio_slug) return json({ ok: true, listo: false, estado: sub.estado });
  const clave = sub.clave_temporal;
  if (clave) await env.DB.prepare("UPDATE suscripciones SET clave_temporal=NULL WHERE id=?").bind(id).run();
  return json({ ok: true, listo: true, negocio: sub.negocio, direccion: `https://${sub.comercio_slug}.alitienda.com.ar`, clave: clave || null });
}

// Página a la que vuelve el cliente desde Mercado Pago: /api/gracias?s=<id secreto>
const PAGINA_GRACIAS = `<!doctype html><html lang="es-AR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>¡Gracias! · Alitienda</title>
<body style="margin:0;background:#f2f6f3;font:16px/1.5 system-ui;color:#11291f"><main style="max-width:440px;margin:12vh auto;padding:0 16px"><div style="background:#fff;border-radius:16px;padding:28px;text-align:center;border:1px solid #d9e4dc">
<div style="width:56px;height:56px;border-radius:14px;background:#0B7A52;color:#fff;font:700 30px system-ui;line-height:56px;margin:0 auto 12px">A</div>
<h1 style="margin:0 0 8px;font-size:1.5rem">¡Gracias por suscribirte!</h1><div id="c" aria-live="polite">Estamos preparando tu Alitienda…</div>
<p style="margin-top:20px"><a href="/" style="color:#07593a">Volver a alitienda.com.ar</a></p></div></main>
<script>(function(){var s=new URLSearchParams(location.search).get('s')||'',c=document.getElementById('c'),n=0;
function esc(t){return String(t).replace(/[&<>"]/g,function(x){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]})}
function mirar(){fetch('/api/bienvenida?s='+encodeURIComponent(s),{cache:'no-store'}).then(function(r){return r.json()}).then(function(r){
if(r.listo){c.innerHTML='<p>Tu sistema ya está funcionando:</p><p><a href="'+esc(r.direccion)+'" style="font-weight:700;color:#0B7A52;font-size:1.15rem">'+esc(r.direccion.replace('https://',''))+'</a></p>'+(r.clave?'<p>Contraseña: <b style="font-size:1.25rem;letter-spacing:.05em">'+esc(r.clave)+'</b></p><p style="font-size:.9rem;color:#43564a">Anotala o sacale captura: por seguridad se muestra una sola vez. Te escribimos por WhatsApp para coordinar la carga inicial.</p>':'<p style="font-size:.9rem;color:#43564a">Entrá con la contraseña que ya tenías.</p>')}
else if(r.error){c.textContent='No encontramos tu suscripción. Escribinos por WhatsApp y lo resolvemos.'}
else if(++n<20){c.textContent='Esperando la confirmación de Mercado Pago…';setTimeout(mirar,4000)}
else c.textContent='Mercado Pago todavía no confirmó el pago. Apenas se confirme te escribimos por WhatsApp con tu acceso.'}).catch(function(){if(++n<20)setTimeout(mirar,4000)})}
mirar()})();</script></body></html>`;

const fetchAntesDeAlta = worker_default.fetch;
worker_default.fetch = async function (request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === "/api/bienvenida" && request.method === "GET") {
    try { return await bienvenida(env, url); } catch (e) { console.error("bienvenida", e); return err("Algo salió mal.", 500); }
  }
  if (url.pathname === "/api/mp/webhook" && request.method === "POST") {
    const copia = request.clone();
    const res = await fetchAntesDeAlta.call(this, request, env, ctx);
    if (res.ok) ctx.waitUntil(trasWebhook(env, url, copia).catch((e) => console.error("alta automática", e)));
    return res;
  }
  if (url.pathname === "/api/gracias" && request.method === "GET") {
    return new Response(PAGINA_GRACIAS, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-frame-options": "DENY" } });
  }
  return fetchAntesDeAlta.call(this, request, env, ctx);
};

async function trasWebhook(env, url, req) {
  await altaPrep(env);
  const cuerpo = await req.json().catch(() => ({}));
  const tipo = url.searchParams.get("type") || cuerpo.type || "";
  const dataId = String(url.searchParams.get("data.id") || (cuerpo.data && cuerpo.data.id) || "");
  if (!/^[A-Za-z0-9-]{1,64}$/.test(dataId)) return;
  let preId = null;
  if (tipo === "subscription_preapproval") preId = dataId;
  else if (tipo === "subscription_authorized_payment") preId = String((await mp(env, "/authorized_payments/" + encodeURIComponent(dataId))).preapproval_id || "");
  if (!preId) return;
  const sub = await env.DB.prepare("SELECT * FROM suscripciones WHERE preapproval_id=?").bind(preId).first();
  if (sub) await sincronizarSuscripcion(env, sub);
}

// Control cada hora (por si un webhook no llega): pendientes de los últimos 3 días; a las 9 UTC, todas las vigentes.
worker_default.scheduled = async function (ev, env, ctx) {
  await altaPrep(env);
  const todas = new Date(ev.scheduledTime || Date.now()).getUTCHours() === 9;
  const q = todas
    ? "SELECT * FROM suscripciones WHERE preapproval_id IS NOT NULL AND (estado IN ('authorized','paused') OR (estado='pendiente' AND creado > datetime('now','-3 days'))) LIMIT 900"
    : "SELECT * FROM suscripciones WHERE preapproval_id IS NOT NULL AND estado='pendiente' AND creado > datetime('now','-3 days') LIMIT 300";
  const subs = (await env.DB.prepare(q).all()).results;
  for (const s of subs) { try { await sincronizarSuscripcion(env, s); } catch (e) { console.error("sync", s.id, e && e.message); } }
  await env.DB.prepare("UPDATE suscripciones SET clave_temporal=NULL WHERE clave_temporal IS NOT NULL AND creado < datetime('now','-7 days')").run();
};
