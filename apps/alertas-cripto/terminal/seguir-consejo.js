// Qué conviene hacer con una operación abierta que se sigue: mantener, pasar el stop a la entrada o mirar la salida por giro.
// Lo usa api/seguir.js, así sale igual en la app y en el aviso con la app cerrada. No cambia el plan ni lo da por cerrado.
// Trading Latino no pasa por los giros de acá: su regla ya cierra la operación con el giro.
const SeguirConsejo=(()=>{
  const H=36e5,PAUSA=6*H,num=v=>Number(v).toLocaleString('es-AR',{maximumSignificantDigits:6});
  const hora=t=>new Date(t).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'2-digit',minute:'2-digit',hour12:false});
  const pc=v=>(v>0?'+':'')+Number(v).toFixed(1).replace('.',',')+' %';
  // Las de la terminal real tienen sus propios avisos.
  const propias=op=>String(op.id).startsWith('term:');
  // L: velas de 1 h ya cerradas, [{t:cierre, giro, p, ema}]. Un aviso cuando empieza el giro (como mucho uno cada 6 h) y otro cuando
  // se deshace: dos cierres seguidos sin giro.
  function giros(L,desde,hasta){
    const ev=[];let ult=0,abierto=false,limpias=0;
    L.forEach((x,i)=>{
      if(x.giro){limpias=0;if(i&&!L[i-1].giro&&!abierto&&x.t>desde&&x.t<=hasta&&x.t-ult>=PAUSA){ev.push({k:'giro',...x});ult=x.t;abierto=true}}
      else if(abierto&&++limpias===2&&x.t<=hasta){ev.push({k:'firme',...x});abierto=false}
    });
    return ev;
  }
  // Primera vez que va a favor lo mismo que arriesga. Si antes tocó un objetivo, ese aviso ya habla del stop.
  function unoAUno(op,r,velas,hasta){
    const riesgo=Math.abs(r.en-op.stop),x=r.en+riesgo*op.d,tope=r.ev.find(e=>/^(tp|corre|objetivo)/.test(e.k))?.t??Infinity;
    const v=velas.find(v=>v[0]>r.te&&(op.d>0?v[2]>=x:v[3]<=x));
    return v&&v[0]<tope&&v[0]<=hasta&&!(op.be&&op.be<=v[0])?{t:v[0],p:x}:null;
  }
  function mirar(op,r,velas,L,now=Date.now()){
    if(propias(op)||r.en==null)return {avisos:[],consejo:null};
    const lado=op.mk==='SPOT'?'compra':op.d>0?'long':'short',hasta=r.fin?r.tf:now,url=op.src==='tl'?`./?par=${op.s}USDT&mercado=${op.mk}#trading-latino`:'./#radar';
    const va=p=>(p/r.en-1)*100*op.d,M=(k,t,title,body)=>({k:k+t,t,title:`${op.s}: ${title}`,body,url,coin:op.s,priority:true});
    const uno=unoAUno(op,r,velas,hasta),G=giros(L||[],r.te,hasta),cobro=r.ev.find(e=>/^(tp|corre)/.test(e.k));
    // El stop ya está en la entrada: porque lo dijo o porque el plan lo pasa solo al cobrar un objetivo.
    const cuidada=t=>(op.be&&op.be<=t)||(cobro&&!op.fijo&&cobro.t<=t);
    const avisos=G.map(g=>g.k==='firme'
      ?M('firme',g.t,'podés mantener',`El giro en contra se deshizo: dos velas de 1 h seguidas cerraron sin señal de salida. Vas ${pc(va(g.p))}. Mantené tu ${lado} con el stop ${cuidada(g.t)?'en tu entrada':'en '+num(op.stop)}.`)
      :M('giro',g.t,'señal de salida por giro',`El impulso de 1 h se dio vuelta contra tu ${lado} y la vela de las ${hora(g.t)} cerró ${op.d>0?'debajo':'arriba'} de la EMA 10. Vas ${pc(va(g.p))}. `+(va(g.p)>0
        ?cuidada(g.t)?'Podés cerrar y asegurar lo ganado, o mantener: tu stop ya está en la entrada.':`Podés cerrar, o pasar el stop a tu entrada, ${num(r.en)}, y dejarla correr.`
        :`Podés cerrar ahora, o mantener y respetar el stop, ${num(op.stop)}.`)));
    // Clave fija: suena una sola vez por operación.
    if(uno)avisos.push({...M('be',uno.t,'buen momento para break even',`Llegó a ${num(uno.p)}: vas a favor lo mismo que arriesgabas. Podés pasar el stop a tu entrada, ${num(r.en)}, y mantener. Si volviera, saldrías casi sin perder. Cuando lo hagas, marcalo en la app.`),k:'be'});
    avisos.sort((a,b)=>a.t-b.t);
    if(r.fin)return {avisos,consejo:null};
    const u=L?.at(-1),bien=r.p!=null&&va(r.p)>0,ya=cuidada(now);let consejo;
    if(u?.giro)consejo={c:'salir',txt:`Giro en contra en 1 h. ${!bien?`Cerrá, o respetá el stop, ${num(op.stop)}`:ya?'Cerrá, o mantené: tu stop ya está en la entrada':'Cerrá, o pasá el stop a tu entrada'}.`};
    else if((uno||cobro)&&!ya&&bien)consejo={c:'be',txt:`Mantené y pasá el stop a tu entrada, ${num(r.en)}.`};
    else consejo={c:'mantener',txt:`Mantené${ya?', con el stop en tu entrada':''}.${op.src==='tl'||u?' No hay giro en contra.':''}`};
    return {avisos,consejo};
  }
  return {mirar,giros};
})();
if(typeof module!=='undefined')module.exports=SeguirConsejo;
