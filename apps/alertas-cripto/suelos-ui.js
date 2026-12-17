// Pestaña Suelos: ranking semanal de altcoins cerca del suelo con precio en vivo de Binance.
// El ranking lo genera cada domingo automatizaciones/suelo-altcoins/actualizar.py y se lee del repo público.
(async()=>{
  const URL_DATOS='https://raw.githubusercontent.com/pachebelle100501-alt/facundo-pacheco/claude/beautiful-wozniak-gpmvda/apps/alertas-cripto/suelos-data.json';
  const $=id=>document.getElementById(id);
  const box=$('slList'),status=$('slStatus');
  if(!box)return;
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
