// Pestaña Resumen: resumen diario (cierre 21 hs de Argentina) y semanal del mercado.
// Los datos los genera automatizaciones/suelo-altcoins/resumen.py desde tareas programadas y se leen del repo público.
(async()=>{
  const BASE='https://raw.githubusercontent.com/pachebelle100501-alt/facundo-pacheco/claude/beautiful-wozniak-gpmvda/apps/alertas-cripto/';
  const sec=document.getElementById('resumen');
  if(!sec)return;
  const css=document.createElement('style');
  css.textContent=`#rsModo{display:flex;gap:6px;margin:12px 0}
#rsModo button[aria-pressed=true]{border-color:var(--up);color:var(--up)}
#resumen .rs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:10px 0}
#resumen .rs-card{border:1px solid var(--line);border-radius:12px;padding:12px 14px}
#resumen .rs-card h3{margin:0 0 6px;font-size:15px}
#resumen .rs-big{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}
#resumen .rs-card ul{margin:0;padding-left:18px}
#resumen .rs-card li{margin:3px 0}
#resumen small{color:var(--mut)}
#resumen .up{color:var(--up)}#resumen .dn{color:var(--dn)}
#resumen .rs-nota{border-left:3px solid var(--up);padding:8px 12px;margin:10px 0}
`;
  document.head.append(css);
  sec.innerHTML=`    <h2 style="margin:0">Resumen del mercado</h2>
    <div id="rsModo" role="group" aria-label="Período"><button type="button" data-m="diario" aria-pressed="true">Diario</button><button type="button" data-m="semanal" aria-pressed="false">Semanal</button></div>
    <p class="note" id="rsStatus" role="status">Cargando…</p>
    <div id="rsBody"></div>
    <p class="note">Diario: se actualiza después del cierre de las 21 hs (Argentina). Semanal: los domingos, con el ranking de Suelos. Datos de Binance spot; el top 80 es el del ranking de Suelos. No es una recomendación de inversión.</p>
`;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>Number.isFinite(v)?v.toLocaleString('es-AR',{maximumSignificantDigits:6}):'—';
  const pct=(v,d=1)=>Number.isFinite(v)?`<span class="${v>=0?'up':'dn'}">${v>0?'+':''}${(v*100).toLocaleString('es-AR',{maximumFractionDigits:d})} %</span>`:'—';
  const fecha=s=>s?s.split('-').reverse().join('/'):'—';
  const TEND={alcista:'<span class="up">alcista</span>',bajista:'<span class="dn">bajista</span>',neutral:'neutral'};
  const cache={};
  let modo='diario';
  async function cargar(m){
    if(cache[m])return cache[m];
    const r=await fetch(BASE+`resumen-${m}.json`,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error(r.status);
    return cache[m]=await r.json();
  }
  const moneda=(n,x,sem)=>`<div class="rs-card"><h3>${n}</h3><div class="rs-big">${num(x.precio)} ${pct(x.var)}</div>
    <small>${sem?'Semana':'Día'}: máx ${num(x.alto)} · mín ${num(x.bajo)}</small><br>
    <small>Tendencia ${TEND[x.sesgo]||esc(x.sesgo)} · RSI${sem?' semanal':''} ${num(x.rsi)}</small><br>
    <small>Mínimo de 12 meses ${num(x.min365)}</small></div>`;
  const lista=(t,a,f)=>`<div class="rs-card"><h3>${t}</h3>${a.length?`<ul>${a.map(f).join('')}</ul>`:'<small>Ninguna.</small>'}</div>`;
  async function mostrar(){
    const status=$('rsStatus'),body=$('rsBody');
    let D;
    try{D=await cargar(modo)}catch(e){status.textContent='No se pudo cargar el resumen. Probá de nuevo en unos minutos.';body.innerHTML='';return}
    const sem=D.tipo==='semanal',am=D.amplitud||{};
    status.textContent=`${sem?'Semana al cierre del':'Cierre del'} ${fecha(D.fecha)} (21 hs). Ranking de Suelos del ${fecha(D.ranking_actualizado)}.`;
    body.innerHTML=(D.nota?`<p class="rs-nota">${esc(D.nota)}</p>`:'')+
      `<div class="rs-grid">${moneda('BTC',D.btc,sem)}${moneda('ETH',D.eth,sem)}
      <div class="rs-card"><h3>Top 80 altcoins</h3><div class="rs-big">${am.suben} ↑ · ${am.bajan} ↓</div><small>Mediana ${sem?'semanal':'del día'}: ${pct(am.mediana)}</small></div></div>`+
      `<div class="rs-card"><h3>Qué se espera ${sem?'la semana que viene':'mañana'}</h3><ul>${(D.espera||[]).map(p=>`<li>${esc(p)}</li>`).join('')}</ul></div>`+
      `<div class="rs-grid">${lista('Más subieron',D.suben||[],x=>`<li>${esc(x.m)} ${pct(x.var)}</li>`)}${lista('Más bajaron',D.bajan||[],x=>`<li>${esc(x.m)} ${pct(x.var)}</li>`)}</div>`+
      `<div class="rs-grid">${lista('Top 50: perdieron su mínimo',D.suelos?.perdieron||[],x=>`<li>#${x.puesto} ${esc(x.m)} ${pct(x.dist)} <small>(mín ${num(x.min)})</small></li>`)}
      ${lista('Top 50: a menos de 5 % del mínimo',D.suelos?.cerca||[],x=>`<li>#${x.puesto} ${esc(x.m)} ${x.dist?'+'+(x.dist*100).toLocaleString('es-AR',{maximumFractionDigits:1})+' %':'en su mínimo'}</li>`)}</div>`+
      (D.ranking?`<div class="rs-card"><h3>Cambios en el top 50 de Suelos</h3><small>Entraron: ${esc(D.ranking.entraron.join(', ')||'ninguna')}<br>Salieron: ${esc(D.ranking.salieron.join(', ')||'ninguna')}</small></div>`:'');
  }
  $('rsModo').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||b.dataset.m===modo)return;
    modo=b.dataset.m;
    for(const x of $('rsModo').children)x.setAttribute('aria-pressed',String(x===b));
    mostrar();
  });
  mostrar();
})();
