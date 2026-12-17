(()=>{
  const el=id=>document.getElementById('bl'+id);
  const panel=document.getElementById('bitlobo'),form=el('Form'),output=el('Result'),status=el('Status');
  let seq=0,timer,dirty=false;
  const date=at=>new Date(at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  const num=x=>x.toLocaleString('es-AR',{maximumSignificantDigits:13});
  const metric=(name,v)=>'<div><div class="note">'+name+'</div><b>'+num(v)+'</b></div>';
  function card(name,s){
    return '<div class="bl-box"><div class="bl-line"><b>'+name+'</b><strong>'+(s.rate===null?'Sin cierres':num(Math.round(s.rate*10)/10)+' %')+'</strong></div>'+
      '<div class="bl-bar"><span style="width:'+(s.rate||0)+'%"></span></div>'+
      '<b>'+s.wins+' de '+s.total+' cierres a favor</b><div class="note">'+s.losses+' en contra · '+s.flat+' en equilibrio</div>'+
      '<div class="note">'+s.unfilled+' sin entrada · '+s.uncertain+' inciertas · '+s.open+' pendientes o abiertas</div></div>';
  }
  function render({merino,lobo,scores,from,to},symbol,market){
    const p=lobo.current,spot=market==='SPOT',side=x=>spot?'Compra spot':x.d>0?'Long':'Short';
    const title=p.reason?'Esperar':p.blocked?'Nivel tocado · esperar cierre':p.filled?'En seguimiento · '+side(p):'Entrada límite · '+side(p);
    const zone=p.d>0?'Zona alcista':'Zona bajista';
    let html='<div class="bl-box"><div class="bl-line"><h2>'+title+'</h2><strong>'+symbol+' · '+(spot?'Spot':'Futuros')+'</strong></div>'+
      '<div class="note">Cierre de 4 h · '+num(lobo.price)+' USDT · '+date(lobo.closed)+' (Argentina)</div>';
    if(p.reason)html+='<p>'+p.reason+'</p>';
    if(p.entry)html+='<div class="bl-levels">'+metric('Límite',p.entry)+metric('Stop actual',p.safe?p.entry:p.stop)+metric('Proteger desde',p.protect)+metric('Objetivo',p.target)+'</div><p class="note">'+p.name+' · '+(p.filled?'Entrada en la vela que cerró el '+date(p.filled):'Vence el '+date(p.expires))+'</p>';
    if(p.d&&p.near&&p.far)html+='<div class="note">'+zone+' de referencia · '+num(Math.min(p.near,p.far))+' a '+num(Math.max(p.near,p.far))+' USDT</div>';
    html+='</div><h3>Aciertos de las estrategias</h3><p class="note">Simulación histórica · '+date(from)+' al '+date(to)+' · Hora argentina · Antes de costos</p>'+
      '<div class="bl-grid">'+card('Merino',scores[0])+card('BitLobo',scores[1])+'</div>';
    if(scores.some(s=>s.total<20))html+='<p class="bl-tag">Muestra pequeña. Todavía no alcanza para elegir una estrategia por su porcentaje.</p>';
    html+='<details id="blHistory"><summary>Ver las operaciones comparadas</summary>';
    for(const [name,v] of [['Merino',merino],['BitLobo',lobo]]){
      const rows=v.history.filter(x=>x.at>=from&&x.end<=to);
      html+='<h4>'+name+'</h4>';
      if(!rows.length)html+='<p class="note">Sin órdenes finalizadas en este período.</p>';
      for(const r of rows){
        html+='<p><b>'+side(r)+' · '+date(r.at)+' · '+r.status+'</b><br>Límite '+num(r.entry)+' · Stop inicial '+num(r.stop)+' · Objetivo '+num(r.target)+
          (r.protect?' · Protección '+num(r.protect):'')+'<br><span class="note">'+(r.filled?'Entrada '+date(r.filled)+' · ':'')+'Fin '+date(r.end)+(r.exit?' · Salida '+num(r.exit):'')+'</span></p>';
      }
    }
    const open=el('History')?.open;
    output.innerHTML=html+'</details>';
    el('History').open=!!open;
  }
  async function run(){
    clearTimeout(timer);
    if(panel.hidden||document.hidden||dirty){seq++;return}
    const id=++seq;
    const raw=el('Symbol').value.trim().toUpperCase().replace(/[ /-]/g,'');
    const symbol=raw.endsWith('USDT')?raw:raw+'USDT',market=el('Market').value;
    if(!/^[A-Z0-9]{1,20}USDT$/.test(symbol)||!Object.hasOwn(TradingLatino.periods,market)){
      output.replaceChildren();status.textContent='Revisá la moneda y el mercado.';return;
    }
    status.textContent='Consultando '+symbol+'…';
    try{
      const r=await fetch('/api/latino?'+new URLSearchParams({symbol,market}),{cache:'no-store',signal:AbortSignal.timeout(16000)});
      if(!r.ok)throw Error();
      const data=await r.json();
      if(seq!==id)return;
      render(BitLobo.compare(data,market),symbol,market);
      status.textContent='Actualizado el '+date(Date.now())+' · Datos de Bitget';
    }catch{
      if(seq!==id)return;
      status.textContent='Sin comparación. Revisá el par y la disponibilidad de datos recientes en Bitget.';
      output.replaceChildren();
    }
    if(seq===id)timer=setTimeout(run,60000);
  }
  form.addEventListener('input',()=>{seq++;dirty=true;output.replaceChildren();status.textContent='Presioná Analizar y comparar.'});
  form.addEventListener('submit',e=>{e.preventDefault();dirty=false;run()});
  document.addEventListener('alertas-tab',run);
  document.addEventListener('visibilitychange',run);
})();
