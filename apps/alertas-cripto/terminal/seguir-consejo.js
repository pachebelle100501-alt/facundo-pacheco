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
  // Precios donde ya se dio vuelta: máximos y mínimos de 4 h más altos o más bajos que los 3 de cada lado, juntos si están a menos de
  // media vela normal. Cuentan desde 2 toques. No está medido cuántas veces frena: es una referencia, no una señal.
  function zonas(V,p,d){
    if(!V||V.length<30||!(p>0))return null;
    const u=V.slice(-60),medio=u.reduce((a,v)=>a+v[2]-v[3],0)/u.length/2,P=[],G=[];
    for(let i=3;i<V.length-3;i++){const o=[-3,-2,-1,1,2,3];
      if(o.every(k=>k<0?V[i][2]>V[i+k][2]:V[i][2]>=V[i+k][2]))P.push(V[i][2]);if(o.every(k=>k<0?V[i][3]<V[i+k][3]:V[i][3]<=V[i+k][3]))P.push(V[i][3])}
    for(const x of P.sort((a,b)=>a-b)){const g=G.at(-1);if(g&&x-g[0]<=medio)g.push(x);else G.push([x])}
    const Z=G.filter(g=>g.length>1).map(g=>({lo:g[0],hi:g.at(-1),p:(g[0]+g.at(-1))/2,n:g.length})),arriba=Z.find(z=>z.hi>=p&&z.p>p)||null,abajo=Z.filter(z=>z.lo<=p&&z.p<=p).at(-1)||null;
    return {favor:d>0?arriba:abajo,contra:d>0?abajo:arriba};
  }
  const deZona=z=>z.lo===z.hi?num(z.p):`${num(z.lo)} a ${num(z.hi)}`;
  // Para lo que está abierto en Bitget: sin lo que ya avisa la terminal, y sin pedir que cierre a mano lo que cierra su orden.
  function limpiar(op,A){
    if(!op.bit)return A;
    return A.filter(a=>a.k!=='entrada'&&!(op.bt&&(/^(tp1$|giro)/.test(a.k)||(a.k==='objetivo'&&op.tp.length===1)))&&!(op.ss&&a.k==='stop')&&!(op.stp&&/^(tp|objetivo)/.test(a.k))).map(a=>{
      if(a.k==='sigue'&&(op.ss||op.stp))return {...a,body:a.body.replace(/(Podés mantenerte): falta .*?\.(?= )/,'$1.')};
      const orden=/^(stop|vuelta|objetivo)$/.test(a.k);
      return {...a,title:orden?`${op.s}: ${a.k==='objetivo'?'llegó al último objetivo':a.k==='vuelta'?'volvió a tu entrada':'tocó el stop'}`:a.title.replace(/, cerrá (la mitad|un tercio)$/,''),body:orden?a.body.replace(/Cerrá tu (long|short) en Bitget\./,'Tu orden en Bitget la cierra: fijate que haya salido.'):a.body};
    });
  }
  // V: velas de 4 h cerradas, para las zonas.
  function mirar(op,r,velas,L,now=Date.now(),V=null){
    if(propias(op)||r.en==null)return {avisos:[],consejo:null,zonas:null};
    const lado=op.mk==='SPOT'?'compra':op.d>0?'long':'short',hasta=r.fin?r.tf:now,url=op.src==='tl'?`./?par=${op.s}USDT&mercado=${op.mk}#trading-latino`:'./#radar';
    const va=p=>(p/r.en-1)*100*op.d,M=(k,t,title,body)=>({k:k+t,t,title:`${op.s}: ${title}`,body,url,coin:op.s,priority:true});
    const uno=op.ss?null:unoAUno(op,r,velas,hasta),G=giros(L||[],r.te,hasta),cobro=r.ev.find(e=>/^(tp|corre)/.test(e.k));
    // El stop ya está en la entrada: porque lo dijo o porque el plan lo pasa solo al cobrar un objetivo.
    const cuidada=t=>(op.be&&op.be<=t)||(cobro&&!op.fijo&&cobro.t<=t);
    const elStop=op.ss?'Esa operación no tiene stop: ponele uno.':`respetá el stop, ${num(op.stop)}`,Z=r.fin?null:zonas(V,r.p,op.d);
    const avisos=G.map(g=>g.k==='firme'
      ?M('firme',g.t,'podés mantener',`El giro en contra se deshizo: dos velas de 1 h seguidas cerraron sin señal de salida. Vas ${pc(va(g.p))}. Mantené tu ${lado} con el stop ${cuidada(g.t)?'en tu entrada':op.ss?'puesto: ahora no tiene':'en '+num(op.stop)}.`)
      :M('giro',g.t,'señal de salida por giro',`El impulso de 1 h se dio vuelta contra tu ${lado} y la vela de las ${hora(g.t)} cerró ${op.d>0?'debajo':'arriba'} de la EMA 10. Vas ${pc(va(g.p))}. `+(va(g.p)>0
        ?cuidada(g.t)?'Podés cerrar una parte, 25 o 50 %, o todo. Si mantenés, tu stop ya está en la entrada.':`Podés cerrar una parte, 25 o 50 %, y pasar el stop a tu entrada, ${num(r.en)}.`
        :op.ss?`Podés cerrar ahora. ${elStop}`:`Podés cerrar ahora, o mantener y respetar el stop, ${num(op.stop)}.`)));
    // Clave fija: suena una sola vez por operación.
    if(uno)avisos.push({...M('be',uno.t,'buen momento para break even',`Llegó a ${num(uno.p)}: vas a favor lo mismo que arriesgabas. Podés pasar el stop a tu entrada, ${num(r.en)}, y mantener. Si volviera, saldrías casi sin perder. Cuando lo hagas, marcalo en la app.`),k:'be'});
    // Se viene en contra: recorrió la mitad del camino al stop (o 3 %, si no tiene). Una vez por operación.
    const medio=r.en-(op.ss?r.en*.03:Math.abs(r.en-op.stop)/2)*op.d,cruza=(v,x,lado)=>(lado>0?v[2]>=x:v[3]<=x),libre=!op.be&&!cobro;
    const mal=libre&&velas.find(v=>v[0]>r.te&&v[0]<=hasta&&cruza(v,medio,-op.d)),salio=r.ev.find(e=>e.k==='stop');
    if(mal&&!(salio&&salio.t<=mal[0]))avisos.push({...M('contra',mal[0],'va en contra',`Llegó a ${num(medio)} (${op.ss?'3 % en contra':'la mitad del camino a tu stop'}). ${Z?.contra?`Donde ${op.d>0?'podría rebotar':'podría girar a tu favor'}: ${deZona(Z.contra)}, ${Z.contra.n} toques en 4 h. `:''}${op.ss?elStop:`Tu stop está en ${num(op.stop)}: no lo alejes.`}`),k:'contra'});
    // Cierre parcial: llegó con ganancia a una zona donde el precio ya frenó. Como mucho un aviso por día.
    const riesgo=Math.abs(r.en-op.stop),vale=Math.max(op.ss||riesgo>r.en*.3?r.en*.03:riesgo,r.en*.01),z=Z?.favor,borde=z&&(op.d>0?z.lo:z.hi),conviene=z&&(borde-r.en)*op.d>=vale;
    const llego=conviene&&velas.find(v=>v[0]>r.te&&v[0]<=hasta&&now-v[0]<36e5&&cruza(v,borde,op.d));
    const enZona=conviene&&r.p!=null&&(r.p-borde)*op.d>=0;
    if(llego)avisos.push({...M('parcial',llego[0],'buen lugar para cerrar una parte',`Llegó a ${num(borde)}, una zona donde ya frenó ${z.n} veces en 4 h (${deZona(z)}). Podés cerrar 25 o 50 %${cuidada(llego[0])?' y dejar correr el resto.':` y pasar el stop a tu entrada, ${num(r.en)}.`}`),k:'parcial'+Math.floor(llego[0]/864e5)});
    avisos.sort((a,b)=>a.t-b.t);
    if(r.fin)return {avisos,consejo:null,zonas:null};
    const u=L?.at(-1),bien=r.p!=null&&va(r.p)>0,ya=cuidada(now);let consejo;
    if(u?.giro)consejo={c:'salir',txt:`Giro en contra en 1 h. ${!bien?(op.ss?`Podés cerrar. ${elStop.replace(/\.$/,'')}`:`Cerrá, o ${elStop}`):ya?'Cerrá una parte o todo; tu stop ya está en la entrada':'Cerrá una parte y pasá el stop a tu entrada'}.`};
    else if(enZona)consejo={c:'parcial',txt:`Está en una zona donde ya frenó: podés cerrar 25 o 50 %${ya?'':' y pasar el stop a tu entrada'}.`};
    else if((uno||cobro)&&!ya&&bien)consejo={c:'be',txt:`Mantené y pasá el stop a tu entrada, ${num(r.en)}.`};
    else if(!op.be&&!cobro&&r.p!=null&&(r.p-medio)*op.d<=0)consejo={c:'contra',txt:`Va en contra. ${op.ss?elStop:`Respetá el stop, ${num(op.stop)}, y no lo alejes.`}`};
    else if(op.ss)consejo={c:'contra',txt:'Mantené, pero ponele un stop: ahora no tiene.'};
    else consejo={c:'mantener',txt:`Mantené${ya?', con el stop en tu entrada':''}.${op.src==='tl'||u?' No hay giro en contra.':''}`};
    return {avisos,consejo,zonas:Z};
  }
  return {mirar,giros,zonas,limpiar};
})();
if(typeof module!=='undefined')module.exports=SeguirConsejo;
