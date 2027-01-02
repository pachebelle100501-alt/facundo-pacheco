// Sección Historial de la terminal: todas las señales que hubo y cómo terminaron, para mirarlas o volver a analizarlas.
const Historial=(()=>{
  const LOG='https://alertas-cripto.pachebelle100501.workers.dev/latino/log';
  const FIN={vencida:['No llegó a la entrada','mut'],anulada:['Sin efecto','mut'],stop:['Tocó el stop','dn'],entrada:['TP1 y salida en la entrada','up'],tp:['Llegó al objetivo','up'],tp3:['Todos los objetivos','up'],cierre:['Cerrada por tiempo','mut']};
  const VIDA={verde:7.5*864e5,salto:16*36e5,short:25*36e5,latino:30*864e5,ruptura:45*864e5,ema50:45*864e5};
  /** Orden del servidor de avisos con la forma de la terminal. Las «posibles entradas» no se cuentan: valen solo las confirmadas. */
  function deLatino(x){
    const s=String(x.symbol||'').replace(/USDT$/,''),t=+x.at||+x.sent_at;
    if(x.kind!=='entrada'||!/^[A-Z0-9]{1,20}$/.test(s)||!(t>0)||!(+x.entry>0))return null;
    const est=x.status==='cerrada'?({bien:'tp',mal:'stop','sin entrada':'vencida'})[x.outcome]||'cierre':x.status==='en curso'?'abierta':'espera';
    return {s,tl:1,marco:'4 h/1 h',d:+x.side>0?1:-1,t,ent:+x.entry,stop:+x.stop,tp:[+x.target],tps:0,est,detalle:x.detail,
      te:+x.filled_at||0,tf:+x.closed_at||0,sal:+x.exit||0,
      res:x.exit!=null&&x.r!=null?(+x.exit/+x.entry-1)*100*(+x.side>0?1:-1):null};
  }
  function estado(p,tipo,now){
    if(FIN[p.est])return p.tl&&p.detalle&&p.est!=='vencida'?[p.detalle,FIN[p.est][1]]:FIN[p.est];
    if(now-p.t>VIDA[tipo])return ['Sin dato del final','mut'];
    return p.est==='abierta'?[p.tps?`En curso, tocó ${p.tps} TP`:'En curso','hot']:['Esperando la entrada','hot'];
  }
  /** Solo las que entraron y terminaron. */
  function cuenta(L){const f=L.filter(p=>FIN[p.est]&&p.res!=null&&!['vencida','anulada'].includes(p.est));return {n:f.length,bien:f.filter(p=>p.res>0).length,prom:f.length?f.reduce((a,p)=>a+p.res,0)/f.length:0}}
  const COMISION=.12; // % de ida y vuelta: Trading Latino se guarda sin descontarla
  /** Señal cerrada con la forma del registro del gráfico (registro.js). null si no entró o no terminó. */
  function operacion(p){
    if(!FIN[p.est]||p.res==null||['vencida','anulada'].includes(p.est)||!(p.tf>0))return null;
    const d=p.d===-1?-1:1,ent=+p.en||+p.ent,riesgo=Math.abs(ent-p.stop)/ent*100,pct=p.res-(p.tl?COMISION:0);
    return {t:+p.te||p.t,f:+p.tf,d,ent,sal:p.sal||ent*(1+d*p.res/100),pct,r:riesgo>0?pct/riesgo:null,tp:p.tl?p.est==='tp':p.tps>0};
  }
  /** Las cerradas de una moneda. Una compra en verde que también salió como señal de volumen cuenta una vez. */
  function deMoneda(L,s){
    const mias=L.filter(p=>p.s===s),verdes=new Set(mias.filter(p=>p.g).map(p=>p.t));
    return mias.filter(p=>p.g||p.tl||p.d===-1||!verdes.has(p.t)).map(operacion).filter(Boolean);
  }
  async function traerLatino(){const r=await fetch(LOG);if(!r.ok)throw Error(r.status);return (await r.json()).list.map(deLatino).filter(Boolean)}
  return {deLatino,estado,cuenta,operacion,deMoneda,traerLatino};
})();
if(typeof module!=='undefined')module.exports=Historial;
