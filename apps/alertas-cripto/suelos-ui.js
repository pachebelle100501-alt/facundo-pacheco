// Pestaña Suelos: ranking semanal de altcoins cerca del suelo con precio en vivo de Binance.
// El ranking lo genera cada domingo automatizaciones/suelo-altcoins/actualizar.py y se lee del repo público.
// latino-ui.js agrega la pestaña y la sección vacía; acá se arma el contenido (así index.html no cambia).
(async()=>{
  const URL_DATOS='https://raw.githubusercontent.com/pachebelle100501-alt/facundo-pacheco/claude/beautiful-wozniak-gpmvda/apps/alertas-cripto/suelos-data.json';
  const $=id=>document.getElementById(id);
  const sec=$('suelos');
  if(!sec)return;
  const css=document.createElement('style');
  css.textContent=`#suelos .sl-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:12px 0}
#slFiltros{display:flex;flex-wrap:wrap;gap:6px}
#slFiltros button[aria-pressed=true]{border-color:var(--up);color:var(--up)}
#suelos .sl-busca{flex:1 1 160px}
#suelos .tabla{max-height:70vh;overflow:auto;border:1px solid var(--line);border-radius:12px;margin-bottom:10px}
#suelos table{border-spacing:0;font-size:14px;text-align:left;font-variant-numeric:tabular-nums;width:100%}
#suelos td,#suelos th{padding:10px 12px;white-space:nowrap;border-bottom:1px solid var(--line);vertical-align:top}
#suelos tbody th{position:sticky;left:0;background:#192a22;z-index:1}
#suelos thead th{position:sticky;top:0;background:#22392e;z-index:2}
#suelos thead th:first-child{left:0;z-index:3}
#suelos small{display:block;font-size:12px;color:var(--mut)}
#suelos .sl-rompio small{color:var(--dn)}
.sl-p.ok{color:var(--up)}.sl-p.min{color:var(--hot)}.sl-p.mid{color:var(--ink)}
`;
  document.head.append(css);
  sec.innerHTML=`    <h2 style="margin:0">Altcoins cerca del suelo</h2>
    <p class="note" id="slMercado"></p>
    <p class="note" id="slStatus" role="status"></p>
    <div class="sl-bar"><div id="slFiltros" role="group" aria-label="Filtrar ranking"><button type="button" data-f="50" aria-pressed="true">Top 50</button><button type="button" data-f="80" aria-pressed="false">51–80</button><button type="button" data-f="hecho" aria-pressed="false">Suelo hecho</button><button type="button" data-f="todas" aria-pressed="false">Todas</button></div>
      <label class="sl-busca">Buscar moneda<input id="slBusca" maxlength="20" placeholder="SOL" autocapitalize="characters" autocomplete="off"></label></div>
    <div class="tabla" id="slList"></div>
    <details class="panel"><summary>Cómo se calcula</summary><div class="inside">
      <p class="note"><b>Probabilidad</b>: chance de que la moneda ya haya hecho su suelo o esté a menos de 20 % de hacerlo, en los próximos 12 meses. Es decir, que no pierda su mínimo de 12 meses o que no caiga más de 20 % desde el precio del cierre semanal. Está calibrada con lo que pasó en los mercados bajistas de 2018 y 2022 (unas 9.000 situaciones de moneda y fecha).</p>
      <p class="note"><b>Suelo hecho</b>: rebotó 30 % o más desde un mínimo de hace más de 90 días. En 2022, ese mínimo se sostuvo un 63–68 % de las veces, aunque puede haber retrocesos fuertes en el camino. <b>En mínimos</b>: está a menos de 15 % de su mínimo de 12 meses. Lo más probable es que marque uno algo más bajo, pero entre un 33 y un 40 % no cayó más de 20 %. Más caída desde el ATH no dio más seguridad.</p>
      <p class="note">Se descuentan 5 puntos a las monedas con menos de 3 M USD de volumen diario y 10 a las de menos de 1 M, porque la base histórica no incluye las monedas deslistadas. El mercado manda: si BTC cierra una semana bajo su mínimo de 12 meses, todas las probabilidades bajan. Datos de Binance spot. No es una recomendación de inversión.</p>
    </div></details>
`;
  const box=$('slList'),status=$('slStatus');
  let D;
  try{const r=await fetch(URL_DATOS,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(r.status);D=await r.json()}
  catch(e){status.textContent='No se pudo cargar el ranking semanal. Probá de nuevo en unos minutos.';return}
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pct=v=>Number.isFinite(v)?(v>0?'+':'')+(v*100).toFixed(0)+' %':'—';
  const num=v=>Number.isFinite(v)?v.toLocaleString('es-AR',{maximumSignificantDigits:5}):'—';
  const fecha=s=>s?s.split('-').reverse().join('/'):'—';
  const CORTO={'Ya habria hecho suelo (reboto)':['Suelo hecho','ok'],'En minimos, caida >=90%':['En mínimos','min'],
    'En minimos, caida 85-90%':['En mínimos','min'],'En minimos, caida <85%':['En mínimos','min'],'Intermedio':['Intermedio','mid']};
  const filas=D.filas.map((f,i)=>{const r={};D.cols.forEach((c,j)=>r[c]=f[j]);r.puesto=i+1;return r});
  let vivo={},filtro='50',busca='',hora=0;

  const m=D.mercado;
  $('slMercado').innerHTML=`<b>BTC</b> ${num(m.btc)} USD · ${pct(m.caida)} desde el pico de ${num(m.pico)} (${fecha(m.fecha_pico)}), hace ${m.dias_pico} días. `+
    `Mínimo de 12 meses: <b>${num(m.min365)}</b> (${fecha(m.fecha_min)}). Ranking del ${fecha(D.actualizado)}; se actualiza cada semana.`;

  function render(){
    const q=busca.trim().toUpperCase();
    const lista=filas.filter(r=>q?r.moneda.includes(q):filtro==='50'?r.puesto<=50:filtro==='80'?r.puesto>50&&r.puesto<=80:filtro==='hecho'?CORTO[r.grupo][1]==='ok':true);
    const filasHtml=lista.map(r=>{
      const p=vivo[r.moneda],precio=p||r.precio,[g,cls]=CORTO[r.grupo];
      const rompio=precio<r.min365*0.999;
      return `<tr${rompio?' class="sl-rompio"':''}><th>${r.puesto}. ${esc(r.moneda)}</th>`+
        `<td><b class="sl-p ${cls}">${Math.round(r.prob*100)} %</b></td>`+
        `<td>${g}${rompio?'<small>Perdió su mínimo</small>':''}</td>`+
        `<td>${num(precio)}${p?'':'<small>semanal</small>'}</td>`+
        `<td>${pct(precio/r.ath-1)}</td>`+
        `<td>${pct(precio/r.min365-1)}<small>${fecha(r.fecha_min365)}</small></td>`+
        `<td>${r.volumen_30d_musd.toLocaleString('es-AR',{maximumFractionDigits:1})} M</td></tr>`}).join('');
    box.innerHTML=lista.length?`<table><thead><tr><th>Moneda</th><th>Prob.</th><th>Grupo</th><th>Precio</th><th>Desde ATH</th><th>Sobre mín. 12 m</th><th>Vol. diario</th></tr></thead><tbody>${filasHtml}</tbody></table>`:
      '<p class="note">No hay monedas con ese nombre en el ranking.</p>';
  }

  async function precios(){
    if($('suelos').hidden||Date.now()-hora<60000)return;
    hora=Date.now();status.textContent='Actualizando precios…';
    try{
      const r=await fetch('https://data-api.binance.vision/api/v3/ticker/price',{cache:'no-store',signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error(r.status);
      const d=await r.json(),nuevo={};
      for(const t of d)if(t.symbol.endsWith('USDT'))nuevo[t.symbol.slice(0,-4)]=+t.price;
      vivo=nuevo;
      const rotos=filas.filter(f=>f.puesto<=80&&vivo[f.moneda]&&vivo[f.moneda]<f.min365*0.999).length;
      const btc=vivo.BTC;
      status.textContent=`Precios en vivo de Binance (${new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})}).`+
        (btc&&btc<m.min365?` Atención: BTC (${num(btc)}) está bajo su mínimo de 12 meses, y eso baja todas las probabilidades.`:'')+
        (rotos?` ${rotos} del top 80 perdieron su mínimo.`:'');
    }catch(e){hora=0;status.textContent='No se pudieron traer los precios en vivo; se muestran los del último cierre semanal.'}
    render();
  }

  document.querySelectorAll('#slFiltros button').forEach(b=>b.addEventListener('click',()=>{
    filtro=b.dataset.f;busca='';$('slBusca').value='';
    document.querySelectorAll('#slFiltros button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));render();
  }));
  $('slBusca').addEventListener('input',e=>{busca=e.target.value;render()});
  document.addEventListener('alertas-tab',precios);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)precios()});
  render();precios();
})();
