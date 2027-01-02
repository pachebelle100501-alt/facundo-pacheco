// Señales de velas diarias (Ruptura de 20 días y Retroceso a la EMA 50) y compras en spot a largo plazo. Las calcula el servidor (estrategias-api.js).
const OtrasSenales=(()=>{
  const LS='alertasCripto.diarias.v1',NOMBRE={ruptura:'Ruptura de 20 días',ema50:'Retroceso a la EMA 50'};
  const MEDIDO='De 270 compras así desde 2019, 6 de cada 100 llegaron a x10, 34 a x3 y 26 terminaron perdiendo la mitad o más. Vendiendo en tercios, cada dólar terminó en 1,5; comprando bitcoin en las mismas fechas, en 3,7. Usá solo plata que puedas perder y repartila en varias monedas.';
  const num=v=>Number(v).toLocaleString('es-AR',{maximumSignificantDigits:4}),pct=v=>Math.round(v)+' %';
  const sirve=j=>!!j&&j.at>0&&Array.isArray(j.L)&&!!j.resumen;
  let d=null,listo=false,curso=null,sp=null,spError=false;
  try{const j=JSON.parse(localStorage.getItem(LS));if(sirve(j))d=j}catch(e){}
  const trae=async k=>{const r=await fetch('./api/saltos-historial?lista='+k);if(!r.ok)throw Error(r.status);return r.json()};
  const pedir=alLlegar=>curso??=trae('diarias').then(j=>{if(!sirve(j))throw Error();d=j;try{localStorage.setItem(LS,JSON.stringify(j))}catch(e){}return true}).catch(()=>false).then(b=>{listo=true;curso=null;alLlegar?.();return b});
  const viva=p=>p.est==='espera'||p.est==='abierta';
  /** Sin lectura nueva no se muestran como vigentes las de otro día. */
  const vigentes=()=>d&&Date.now()-d.at<864e5?d.L.filter(viva):[],cerradas=()=>d?d.L.filter(p=>!viva(p)):[];
  function nota(es){
    const x=d?.resumen?.[es]?.prueba;if(!x?.n)return 'Todavía no hay medición.';
    const f=new Date(d.resumen[es].desde).toLocaleDateString('es-AR',{day:'numeric',month:'numeric',year:'2-digit'}),r=x.r/x.n;
    return `En la prueba desde el ${f} ganó ${x.bien} de ${x.n} y ${r>.05?'sumó':r<-.05?'perdió':'quedó en cero:'} ${Math.abs(x.r).toLocaleString('es-AR',{maximumFractionDigits:1})} veces lo arriesgado, contando comisiones. Entra al precio del cierre diario: si el precio ya se fue, no la persigas.`;
  }
  const pedirSpot=alLlegar=>trae('spot').then(j=>{if(!Array.isArray(j.L))throw Error();sp=j;spError=false}).catch(()=>{spError=true}).then(alLlegar);
  function spot(){
    const cab='<h3>Compras en spot buscando x10</h3><p class="n">Monedas que cayeron 80 % o más y en las últimas cuatro semanas pasaron arriba de su promedio de 20 semanas y siguen ahí, con bitcoin todavía barato. Se vende un tercio en x3, otro en x5 y otro en x10. Lo que quede, a los 2 años.</p>'+`<p class="av">${MEDIDO}</p>`;
    if(!sp)return cab+(spError?'<p>No pude leer la lista ahora. Volvé a tocar Spot x10 en un minuto.</p>':'<p>Revisando unas 270 monedas, puede tardar 20 segundos…</p>');
    const L=sp.L.filter(x=>x.precio<=x.ent*1.3);
    return cab+(sp.btcDebajo===false?'<p class="av">Bitcoin ya está sobre su promedio de 50 semanas. En esa etapa comprar así dio peor, por eso no hay compras nuevas.</p>':'')
      +(L.map(x=>`<article class="sp"><p><b>${x.s}</b> <span class="n">a ${num(x.precio)}, cayó ${pct(x.cae*100)} desde su máximo</span></p><p class="n">La señal salió en ${num(x.ent)}. Vender en ${[3,5,10].map(m=>`<b>${num(x.ent*m)}</b> (x${m})`).join(', ')}.</p><a href="https://www.bitget.com/es/spot/${x.s}USDT" target="_blank" rel="noopener">Ver ${x.s} en Bitget spot</a></article>`).join('')||'<p>Ahora no hay ninguna que cumpla.</p>')
      +`<p class="n">Revisé ${sp.leidas} monedas que están en Bitget spot. Se actualiza cuando cierra la semana.</p>`;
  }
  return {NOMBRE,pedir,pedirSpot,vigentes,cerradas,nota,spot,listo:()=>listo,leidoSpot:()=>!!sp};
})();
if(typeof module!=='undefined')module.exports=OtrasSenales;
