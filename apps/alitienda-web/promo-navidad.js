
// ===== Promo Navidad: 20% off los primeros 6 meses (Básico, Negocio, Pro; mensual y anual) =====
// Mensual: Mercado Pago cobra el 80% en las cuotas 1 a 6; tras la 6ª, el control horario sube el monto al precio normal.
// Anual: el 1er pago anual sale 10% menos (= 20% off en 6 de 12 meses); tras ese cobro se sube al precio normal.
// Vale para suscripciones creadas hasta el 31/12/2026 23:59 (Argentina). El precio fundador no participa.
const PROMO_FIN_MS = Date.parse("2027-01-01T03:00:00Z");
const PROMO_OFF = 0.2, PROMO_MESES = 6;
const promoActiva = () => Date.now() < PROMO_FIN_MS;
const montoNormal = (plan, periodo) => periodo === "anual" ? PLANES[plan] * 10 : PLANES[plan];
const montoPromo = (plan, periodo) => periodo === "anual"
  ? Math.round(PLANES[plan] * 10 * (1 - PROMO_OFF * PROMO_MESES / 12))
  : Math.round(PLANES[plan] * (1 - PROMO_OFF));
let promoSchemaOk = false;
async function promoPrep(env) {
  if (promoSchemaOk) return;
  await schema(env.DB);
  for (const col of ["promo TEXT", "monto_normal REAL", "promo_ajustada TEXT"]) {
    try { await env.DB.prepare("ALTER TABLE suscripciones ADD COLUMN " + col).run(); } catch {}
  }
  promoSchemaOk = true;
}

// Sube al precio normal las suscripciones en promo que ya pagaron sus cuotas con descuento.
async function ajustarPromos(env) {
  await promoPrep(env);
  const subs = (await env.DB.prepare(
    "SELECT * FROM suscripciones WHERE promo='navidad2026' AND promo_ajustada IS NULL AND preapproval_id IS NOT NULL AND estado IN ('authorized','paused') LIMIT 300"
  ).all()).results;
  for (const s of subs) {
    try {
      const ruta = "/preapproval/" + encodeURIComponent(s.preapproval_id);
      const pre = await mp(env, ruta);
      if (String(pre.external_reference || "") !== s.id) continue;
      const cobradas = Number(pre.summarized && pre.summarized.charged_quantity || 0);
      const limite = s.periodo === "anual" ? 1 : PROMO_MESES;
      if (cobradas < limite) continue;
      await mp(env, ruta, { method: "PUT", body: JSON.stringify({ auto_recurring: { transaction_amount: s.monto_normal, currency_id: "ARS" } }) });
      await env.DB.prepare("UPDATE suscripciones SET monto=?, promo_ajustada=CURRENT_TIMESTAMP WHERE id=?").bind(s.monto_normal, s.id).run();
      await avisarDueno(env, `🎄 Fin de promo: ${s.negocio} pasa a ${s.monto_normal} (${s.periodo})`);
    } catch (e) { console.error("ajuste promo", s.id, e && e.message); }
  }
}

const scheduledAntesDePromo = worker_default.scheduled;
worker_default.scheduled = async function (ev, env, ctx) {
  await scheduledAntesDePromo.call(this, ev, env, ctx);
  await ajustarPromos(env);
};

const fetchAntesDePromo = worker_default.fetch;
worker_default.fetch = async function (request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === "/api/config" && request.method === "GET") {
    const res = await fetchAntesDePromo.call(this, request, env, ctx);
    const d = await res.clone().json().catch(() => null);
    if (!d) return res;
    return json({ ...d, promo: promoActiva() ? { off: PROMO_OFF, meses: PROMO_MESES, hasta: "31 de diciembre" } : null });
  }
  if (url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/inicio") {
    const res = await fetchAntesDePromo.call(this, request, env, ctx);
    if (!promoActiva() || request.method !== "GET" || !res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return res;
    let faq = false;
    return new HTMLRewriter()
      .on("head", { element: (e) => e.append(PROMO_CSS, { html: true }) })
      .on("meta[name=theme-color]", { element: (e) => e.setAttribute("content", "#B3122E") })
      .on("body", { element: (e) => { e.prepend(PROMO_BAR, { html: true }); e.append(PROMO_JS, { html: true }); } })
      .on(".hero .pill", { element: (e) => { e.setAttribute("class", "pill xpill"); e.setInnerContent("<b>🎁 Navidad</b> 20% off los primeros 6 meses, en todos los planes", { html: true }); } })
      .on("#planes h2", { element: (e) => e.setInnerContent("Tu regalo: 20% off durante 6 meses.") })
      .on("#planes .lead", { element: (e) => e.after(PROMO_BOX, { html: true }) })
      .on("#preguntas details", { element: (e) => { if (!faq) { faq = true; e.before(PROMO_FAQ, { html: true }); } } })
      .transform(res);
  }
  return fetchAntesDePromo.call(this, request, env, ctx);
};

const PROMO_CSS = `<style>
:root{--xr:#B3122E;--xrD:#8C0D23;--xrL:#FBE6E9;--xgold:#FFE3A3}
.xbar{background:linear-gradient(90deg,var(--xrD),var(--xr),var(--xrD));color:#fff;font:500 14.5px/1.4 Figtree,system-ui,sans-serif;text-align:center;padding:9px 16px;position:relative;z-index:60}
.xbar b{color:var(--xgold)}.xbar a{color:#fff;font-weight:700;margin-left:6px}
header#top{border-bottom:0;box-shadow:0 10px 0 -0px transparent}
header#top::after{content:"";position:absolute;left:0;right:0;bottom:-8px;height:8px;background:repeating-linear-gradient(90deg,var(--xr) 0 14px,#0B7A52 14px 28px,#D9A441 28px 42px);pointer-events:none}
.xsnow{position:fixed;inset:0;pointer-events:none;z-index:40;overflow:hidden}
.xsnow i{position:absolute;top:-12px;border-radius:50%;background:#fff;box-shadow:0 0 4px rgba(0,0,0,.15);animation:xfall linear infinite}
@keyframes xfall{to{transform:translate3d(var(--dx,20px),105vh,0)}}
@media(prefers-reduced-motion:reduce){.xsnow{display:none}}
.pill.xpill b{background:var(--xrL);color:var(--xr)}
.xoff{display:inline-flex;align-self:flex-start;gap:6px;background:var(--xr);color:#fff;font-size:12.5px;font-weight:700;padding:4px 10px;border-radius:99px;margin-bottom:8px}
.xold{font-size:15px;color:#7A808C;text-decoration:line-through;min-height:22px}
#planes .plan.feat{border-color:var(--xr)}#planes .plan.feat .badge{background:var(--xr);color:#fff}
#planes .plan .btn-p,.hero .btn-p,.close .btn-p{background:var(--xr);border-color:var(--xr);color:#fff}
.xbox{background:linear-gradient(120deg,var(--xr),var(--xrD));color:#fff;border-radius:20px;padding:22px 26px;display:flex;flex-wrap:wrap;gap:14px 28px;align-items:center;justify-content:space-between;margin:24px 0;position:relative;overflow:hidden}
.xbox::after{content:"❄";position:absolute;right:18px;top:-22px;font-size:110px;opacity:.12}
.xbox h3{margin:0 0 4px;color:#fff}.xbox p{margin:0;color:#FBD9DF}
.xbox .big{font:800 46px/1 "Bricolage Grotesque",system-ui;color:var(--xgold)}.xbox .big small{display:block;font:600 14px Figtree,system-ui;color:#FBD9DF}
</style>`;
const PROMO_BAR = `<div class="xbar">🎄 <b>Promo Navidad:</b> 20% off durante 6 meses en todos los planes · Suscribite hasta el 31 de diciembre<a href="#planes">Ver planes →</a></div><div class="xsnow" aria-hidden="true"></div>`;
const PROMO_BOX = `<div class="xbox"><div><h3>🎄 Promo Navidad en todos los planes</h3><p>Suscribite hasta el 31 de diciembre y pagás 20% menos los primeros 6 meses, mensual o anual. Después, precio normal. No se combina con el precio fundador.</p></div><div class="big">−20%<small>x 6 meses</small></div></div>`;
const PROMO_FAQ = `<details open><summary>¿Cómo funciona la promo de Navidad?</summary><p>Si te suscribís hasta el 31 de diciembre, pagás 20% menos durante los primeros 6 meses en cualquier plan. En el plan mensual, las primeras 6 cuotas salen con descuento y desde la 7ª pagás el precio normal, sin que tengas que hacer nada. En el anual, el primer pago sale 10% menos (equivale a 20% off en 6 de los 12 meses) y la renovación es a precio normal. No se combina con el precio fundador.</p></details>`;
const PROMO_JS = `<script>
(function(){
 var OFF=0.2, MESES=6;
 var ars=function(n){return '$'+Math.round(n).toLocaleString('es-AR')};
 var anual=function(){var b=document.querySelector('[data-bill="a"]');return b&&b.getAttribute('aria-pressed')==='true'};
 function pintar(){
  var a=anual();
  document.querySelectorAll('.plan').forEach(function(p){
   var b=p.querySelector('[data-m]'); if(!b) return; var v=+b.dataset.m;
   if(!p.querySelector('.xoff')){var t=document.createElement('span');t.className='xoff';t.textContent='🎁 −20% x 6 meses';var o=document.createElement('div');o.className='xold';var pr=b.closest('.price');pr.parentNode.insertBefore(t,pr);pr.parentNode.insertBefore(o,pr)}
   var base=a?v*10/12:v, promo=base*(1-OFF);
   p.querySelector('.xold').textContent=ars(base)+'/mes';
   b.textContent=ars(promo);
   var sub=p.querySelector('[data-sub]');
   if(sub) sub.textContent=a
    ? 'Primer año: '+ars(v*10*(1-OFF*MESES/12))+' en un pago (después '+ars(v*10)+'/año). Carga inicial incluida.'
    : 'Primeros '+MESES+' meses: '+ars(promo)+'/mes, después '+ars(v)+'/mes. Hoy pagás '+ars(promo+90000)+' con carga inicial.';
   p.querySelectorAll('[data-wa]').forEach(function(w){ if(w.href.indexOf('Navidad')<0) w.href=w.href.replace(/(\\?text=)(.*)$/,function(_,q,t){return q+encodeURIComponent(decodeURIComponent(t)+' (promo Navidad: 20% off por 6 meses)')}) });
  });
 }
 function precioDialogo(){
  var el=document.getElementById('sus-precio'), pl=document.getElementById('sus-plan'); if(!el||!pl) return;
  if(/fundador/i.test(pl.textContent)) return;
  var m=el.textContent.match(/[\\d.]+/); if(!m) return; var n=+m[0].replace(/\\./g,'');
  el.innerHTML=/año/.test(el.textContent)
   ? ars(n*(1-OFF*MESES/12))+'/año <small style="display:block;font-weight:500">Navidad: −10% el primer año (antes '+ars(n)+')</small>'
   : ars(n*(1-OFF))+'/mes <small style="display:block;font-weight:500">Navidad: primeros 6 meses, después '+ars(n)+'/mes</small>';
 }
 function nieve(){
  var s=document.querySelector('.xsnow'); if(!s||matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for(var i=0;i<36;i++){var f=document.createElement('i'),z=3+Math.random()*6;
   f.style.cssText='left:'+(Math.random()*100)+'%;width:'+z+'px;height:'+z+'px;opacity:'+(.4+Math.random()*.5)+';animation-duration:'+(8+Math.random()*10)+'s;animation-delay:'+(-Math.random()*18)+'s;--dx:'+((Math.random()*80-40)|0)+'px';s.appendChild(f)}
 }
 document.addEventListener('DOMContentLoaded',function(){
  pintar(); nieve();
  document.querySelectorAll('[data-bill]').forEach(function(b){b.addEventListener('click',pintar)});
  document.querySelectorAll('[data-plan]').forEach(function(b){b.addEventListener('click',precioDialogo)});
 });
})();
</script>`;
