// Fuerza de una señal de Trading Latino de 4 h/1 h: qué tan seguido llegó al objetivo antes que al stop una señal parecida.
// Puntos y cortes de medicion/medir-latino.mjs: armados con las 553 operaciones más viejas de 90 días y comprobados con las 369 siguientes.
const FuerzaLatino=(()=>{
  const PUNTOS={ladoventa:.51,ladocompra:-.12,'fuenteEMA 55':-.09,'fuentevolumen estimado':.2,ratiolargo:-.48,ratiocorto:.59,ratiomedio:.5,riesgomedio:.06,riesgochico:-.21,riesgogrande:.27,
    adxalto:-.26,adxmedio:.36,adxbajo:-.06,ema55false:-.09,ema55true:.64,btcTfalse:-.08,btcTtrue:.29,btcBtrue:-.12,btcBfalse:.28,hora0:.09,hora1:.19,hora2:-.03,hora3:-.36};
  const CORTES=[-.937,.095];
  // De 922 operaciones en 90 días. r: resultado promedio por operación, en veces lo arriesgado, aguantando hasta el objetivo o el stop.
  const NIVEL={fuerte:{n:'Señal fuerte',c:'up',de100:37,r:'quedaron cerca de cero'},media:{n:'Señal media',c:'hot',de100:19,r:'perdieron en promedio'},debil:{n:'Señal débil',c:'dn',de100:13,r:'fueron las que más perdieron'}};
  /** c: el plan de TradingLatino.analyze. A y B: velas de 4 h de la moneda y de BTC (TradingLatino.series). null si falta algún dato. */
  function medir(c,A,B){
    const a=A?.filter(y=>y.end<=c.at).at(-1),b=B?.filter(y=>y.end<=c.at).at(-1);
    if(!a||!b||![a.adx,a.ema55,b.ema55].every(Number.isFinite))return null;
    const ri=Math.abs(c.entry-c.stop),T=(c.target-c.entry)*c.d/ri,p=ri/c.entry;if(!(ri>0&&T>0))return null;
    const f={lado:c.d>0?'compra':'venta',fuente:c.source,ratio:T<1.7?'corto':T<3?'medio':'largo',riesgo:p<.012?'chico':p<.023?'medio':'grande',adx:a.adx<17?'bajo':a.adx<28?'medio':'alto',
      ema55:(a.c-a.ema55)*c.d>0,btcT:(b.c-b.ema55)*c.d>0,btcB:b.bias===c.d,hora:Math.floor(new Date(c.at).getUTCHours()/6)};
    const s=Object.entries(f).reduce((s,[k,v])=>s+PUNTOS[k+v],0);
    return Number.isFinite(s)?s<CORTES[0]?'debil':s<CORTES[1]?'media':'fuerte':null;
  }
  return {medir,NIVEL};
})();
if(typeof module!=='undefined')module.exports=FuerzaLatino;
