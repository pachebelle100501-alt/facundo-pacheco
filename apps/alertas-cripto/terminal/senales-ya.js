// Última lectura del radar al instante. /api/saltos revisa todas las monedas y tarda unos 30 segundos;
// acá se muestra primero lo guardado en este celular, después lo último que leyó el servidor y al final la lectura nueva.
// También junta el historial de señales. Lo usan saltos.js (Radar) y terminal.js.
const SenalesYa=(()=>{
  const ULTIMA='alertasCripto.senales.v1',HIST='alertasCripto.historial.v1',DIAS=30*864e5,TOPE=500,FRESCA=12e4;
  const lee=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}},pone=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
  const sirve=j=>!!j&&j.at>0&&['saltos','planes','contra','verdes'].every(k=>Array.isArray(j[k]));
  const tipo=p=>p.d===-1?'short':p.g?'verde':'salto',clave=p=>`${tipo(p)}-${p.s}-${p.t}`;
  const corta=(p,u)=>({s:p.s,d:p.d,g:p.g,t:p.t,ent:p.ent,en:p.en,stop:p.stop,tp:p.tp,tps:p.tps||0,est:p.est,res:p.res,tf:p.tf,te:p.te,r:p.r,u});
  // Suma señales a una lista sin repetir. Vale la lectura más nueva; lo que ya salió de la ventana queda como estaba.
  function sumar(L,nuevas,now){
    const M=new Map(L.map(p=>[clave(p),p]));
    for(const p of nuevas)if(p&&p.s&&p.t>0&&p.ent>0&&Array.isArray(p.tp)&&!((M.get(clave(p))?.u||0)>p.u))M.set(clave(p),p);
    return [...M.values()].filter(p=>now-p.t<DIAS).sort((a,b)=>b.t-a.t).slice(0,TOPE);
  }
  const deLectura=(j,u=j.at)=>[...(j.verdes||[]),...(j.planes||[]),...(j.contra||[])].map(p=>corta(p,u));
  let ult=null,mirado=false,curso=null;
  function toma(j){
    if(!sirve(j))return false;
    const extra=Array.isArray(j.historial)?j.historial:[];
    pone(HIST,sumar(lee(HIST,[]),[...extra,...deLectura(j)],Date.now()));
    if(ult&&j.at<=ult.at)return false;
    const {historial,...sin}=j;ult=sin;pone(ULTIMA,ult);return true;
  }
  const trae=async url=>{const r=await fetch(url);if(!r.ok)throw Error(r.status);return r.json()};
  // Llama a alLlegar(lectura) cada vez que hay una más nueva. Termina en true si pudo leer del servidor.
  async function pedir(alLlegar){
    if(!mirado){mirado=true;const j=lee(ULTIMA,null);if(sirve(j)&&(!ult||j.at>ult.at))ult=j}
    if(ult)alLlegar(ult);
    const paso=async url=>{const j=await trae(url);if(!sirve(j))throw Error('formato');if(toma(j))alLlegar(ult);return true};
    let rapida=false;try{rapida=await paso('./api/saltos?ya=1')}catch(e){}
    if(rapida&&Date.now()-ult.at<FRESCA)return true;
    curso??=paso('./api/saltos').finally(()=>{curso=null});
    const antes=ult?.at;
    try{await curso;if(ult&&ult.at!==antes)alLlegar(ult);return true}catch(e){return rapida}
  }
  // Los 8 días que recalcula el servidor. Como mucho una vez por hora.
  async function traerViejas(alLlegar){
    if(Date.now()-lee(HIST+'.at',0)<36e5)return true;
    let bien=0;
    for(const n of [1,2,3])try{const j=await trae('./api/saltos-historial?parte='+n);pone(HIST,sumar(lee(HIST,[]),deLectura(j,j.at||Date.now()),Date.now()));bien++;alLlegar()}catch(e){}
    if(bien===3)pone(HIST+'.at',Date.now());return bien>0;
  }
  return {pedir,traerViejas,historial:()=>lee(HIST,[]),sumar,deLectura,clave,tipo,sirve};
})();
if(typeof module!=='undefined')module.exports=SenalesYa;
