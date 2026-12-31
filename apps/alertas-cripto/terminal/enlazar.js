// Una sola lista: lo que está abierto en Bitget, según la última lectura de la terminal, es lo que se sigue acá. Sin repetidas.
// La terminal deja la lectura cifrada en /api/seguir; la llave llega una vez en #enlace=… y queda en este celular.
window.Enlazar=(()=>{
  const LS='alertasCripto.enlace.v1',FUT='USDT-FUTURES',DIA=864e5,CASI=.002,TERMINARON=['stop','vuelta','objetivo','cierre','giro','limite','corrio','plazo'];
  const cerca=(a,b)=>Math.abs(a/b-1)<=CASI,iguales=(A,B)=>A.length===B.length&&A.every((x,i)=>cerca(x,B[i])),bien=v=>Number.isFinite(v)&&v>0;
  const leer=()=>{try{return JSON.parse(localStorage.getItem(LS))||null}catch(e){return null}},poner=x=>{try{localStorage.setItem(LS,JSON.stringify(x))}catch(e){}};
  const niveles=(d,en,stop,tps)=>{
    const tp=tps.filter(v=>bien(v)&&(v-en)*d>0).slice(0,3),gana=stop>0&&(stop-en)*d>=-en*1e-4;
    return {tp,gana,stop};
  };
  // La operación como la entiende /api/seguir. Sin stop o sin TP van números que no se alcanzan, marcados para no mostrarlos.
  const plan=(d,en,n)=>({ent:en,en,stop:n.stop>0&&!n.gana?n.stop:en*(1-d*.5),ss:!(n.stop>0),tp:n.tp.length?n.tp:[d>0?en*10:en/10],stp:!n.tp.length});
  function una(o,[s,d,en,stop,tps],at,avisos){
    const n=niveles(d,en,stop,tps),nuevo=plan(d,en,n);
    const sinMover=o&&(o.bit?cerca(o.en,en):cerca(o.ent,en)||cerca(o.r?.en??o.ent,en));
    // El stop ya en la entrada o más allá no es un plan nuevo: se guarda el original y dónde está ahora.
    const mismoStop=o&&(n.gana?!o.ss:o.ss===nuevo.ss&&(nuevo.ss||cerca(o.stop,nuevo.stop))||(!o.bit&&!nuevo.ss&&cerca(o.stop,nuevo.stop)));
    const hechos=o?.r?.tps||0,quedan=o?.tp?.slice(-n.tp.length||99);
    const mismoTp=o&&(n.tp.length?iguales(o.tp,n.tp)||(hechos>=o.tp.length-n.tp.length&&iguales(quedan,n.tp)):!!o.stp);
    const termino=o&&TERMINARON.includes(o.r?.est)&&at>(o.r.tf||0)+12e4,viejo=at-(o?.te||o?.r?.te||at)>29*DIA;
    const sigue=o&&sinMover&&mismoStop&&mismoTp&&!termino&&!viejo&&(o.bit||o.r?.te||o.te);
    const id=o&&(o.bit||/^(verde|short):/.test(o.id))?o.id:`mia:${s}:${at}`,te=sigue?(o.te??o.r.te):at;
    const x={id,s,src:'salto',mk:FUT,d,...(sigue?{ent:o.ent,en,stop:o.stop,ss:!!o.ss,tp:o.tp,stp:!!o.stp}:nuevo),t:te,te,seg:o?.seg??at,exp:null,real:true,bit:true,bt:avisos,
      be:n.gana?(sigue&&o.be)||at:null,sb:n.gana&&(n.stop-en)*d>en*.001?n.stop:null};
    // Lo ya avisado no se repite aunque cambien los niveles; el resultado anterior solo vale si sigue el mismo plan.
    if(o?.vistos)x.vistos=sigue?o.vistos:o.vistos.filter(k=>!/^(stop|vuelta|objetivo|tp|cierre)/.test(k));
    if(sigue&&o.r)x.r=o.r;return x;
  }
  /** ops: lo guardado acá. L: {at, avisos, ops:[[moneda, lado, entrada, stop, [tp]]]}. Devuelve la lista nueva, con lo abierto primero. */
  function unir(ops,L){
    const mismas=(o,s,d)=>!o.fin&&o.s===s&&o.d===d&&o.mk!=='SPOT',van=[],usadas=new Set();
    for(const p of L.ops){
      const [s,d]=p,L2=ops.filter(o=>mismas(o,s,d)),o=L2.find(o=>o.bit)||L2.find(o=>/^(verde|short):/.test(o.id))||L2[0];
      L2.forEach(x=>usadas.add(x));van.push(una(o,p,L.at,!!L.avisos));
    }
    // Estaba abierta en Bitget y ya no: pasa sola a Terminadas.
    const resto=ops.filter(o=>!usadas.has(o)).map(o=>!o.fin&&(o.bit||(o.real&&o.id.startsWith('mia:')))?{...o,fin:'cerrada',listo:true,r:{...o.r,tf:L.at}}:o);
    return [...van,...resto];
  }
  const valida=x=>!!x&&bien(x.at)&&x.at<Date.now()+6e5&&Array.isArray(x.ops)&&x.ops.every(p=>Array.isArray(p)&&/^[A-Z0-9]{1,20}$/.test(p[0])&&(p[1]===1||p[1]===-1)&&bien(p[2])&&Number.isFinite(p[3])&&Array.isArray(p[4]));
  const huella=s=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)),bytes=t=>Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  async function pedir(llave){
    const id=[...new Uint8Array(await huella('id:'+llave))].map(x=>x.toString(16).padStart(2,'0')).join('');
    const r=await fetch('/api/seguir',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enlace:{id}}),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error(r.status);
    const {datos}=await r.json();if(!datos)return null;
    const [iv,c]=datos.split('.').map(bytes),k=await crypto.subtle.importKey('raw',await huella('llave:'+llave),'AES-GCM',false,['decrypt']);
    const x=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},k,c)));return valida(x)?x:null;
  }
  let ocupado=false;
  async function traer(){
    const e=leer();if(!e?.llave||ocupado)return null;ocupado=true;
    try{
      const x=await pedir(e.llave);if(!x||x.at<=(e.at||0))return x;
      const antes=SeguirSolo.lista(),ops=unir(antes,x);poner({...e,at:x.at});
      if(JSON.stringify(ops)!==JSON.stringify(antes))await SeguirSolo.guardar(ops);else window.Seguimiento?.releer?.();
      return x;
    }catch(err){return null}finally{ocupado=false}
  }
  async function recibir(pegado){
    const m=/#enlace=([A-Za-z0-9_-]{43})$/.exec(pegado??location.hash);if(!m){if(pegado)SeguirSolo.decir('Ese no es el enlace. Copialo desde Cuenta, en la terminal.');return}if(!pegado)history.replaceState(null,'','#radar');
    const e=leer();if(e?.llave&&e.llave!==m[1]&&!confirm('Esta app ya está enlazada con otra terminal. ¿La cambio por la que acabás de abrir?'))return;
    if(e?.llave!==m[1])poner({llave:m[1],at:0});
    const x=await traer();SeguirSolo.decir(x?`Enlazada con Bitget. ${x.ops.length===1?'Hay 1 operación abierta':`Hay ${x.ops.length} operaciones abiertas`} y se siguen solas.`:'Enlazada. Cuando la terminal lea tu cuenta, tus operaciones aparecen acá solas.');
  }
  function estado(now=Date.now()){
    const e=leer();if(!e?.llave)return 'Sin enlazar con Bitget. En la terminal, abrí Cuenta y tocá «Enlazar con la app de alertas».';
    if(!e.at)return 'Enlazada con Bitget. Falta la primera lectura: abrí la terminal y desbloqueala.';
    const m=Math.max(0,Math.round((now-e.at)/6e4)),t=m<1?'recién':m<60?`hace ${m} min`:m<2880?`hace ${Math.floor(m/60)} h`:`hace ${Math.floor(m/1440)} días`;
    return `Enlazada con Bitget, leída ${t}.${m>=60?' Si abriste o cerraste algo después, abrí la terminal para actualizarla.':''}`;
  }
  const iniciar=()=>{recibir().then(traer);addEventListener('hashchange',()=>recibir());document.addEventListener('click',e=>{if(e.target.closest?.('[data-enlazar]')){const t=prompt('Pegá acá el enlace que copiaste en la terminal, en Cuenta:');if(t)recibir(t.trim())}});setInterval(()=>{if(!document.hidden)traer()},6e4);document.addEventListener('visibilitychange',()=>{if(!document.hidden)traer()})};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',iniciar);else iniciar();
  return {unir,estado,traer,enlazada:()=>!!leer()?.llave};
})();
