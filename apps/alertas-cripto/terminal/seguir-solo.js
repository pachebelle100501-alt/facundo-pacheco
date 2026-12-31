
// Al tocar «Operar en Bitget» la operación queda sola en seguimiento. Va acá porque este archivo está en las dos páginas de la app.
window.SeguirSolo=(()=>{
  const OPS='alertasCripto.seguir.v1',APP='alertasCripto.v1',SERVIDOR='https://alertas-cripto.pachebelle100501.workers.dev/',MAX=12,FUT='USDT-FUTURES';
  const lee=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}},corto=s=>String(s).replace(/USDT$/,''),bien=v=>Number.isFinite(v)&&v>0;
  // Lo que se sigue, con los mismos ids que el botón «Seguir». «mia»: la armaste vos o vino de Bitget; se sigue 30 días.
  function operacion(p,now=Date.now()){
    const s=corto(p.s),d=p.d>0?1:-1,t=bien(+p.t)?+p.t:now,radar=['verde','salto','short'].includes(p.origen),tl=p.origen==='latino',mk=tl&&p.mk==='SPOT'?'SPOT':FUT,tp=p.tp.map(Number).filter(v=>bien(v)&&(v-p.ent)*d>0).slice(0,tl?1:3);
    if(!/^[A-Z0-9]{1,20}$/.test(s)||!bien(+p.ent)||!bien(+p.stop)||(p.ent-p.stop)*d<=0||!tp.length)return null;
    const id=radar?`${p.origen}:${s}:${t}`:tl?`tl:${s}:${mk==='SPOT'?'s':'f'}:${d}:${t}`:`mia:${s}:${t}`;
    return {id,s,src:tl?'tl':'salto',mk,d,ent:+p.ent,stop:+p.stop,tp,seg:now,t:now,...(p.abierta?{en:+p.ent,te:now,real:true}:bien(+p.vence)?{exp:+p.vence}:{})};
  }
  function decir(texto,id){
    document.getElementById('sgSolo')?.remove();const e=document.createElement('div');e.id='sgSolo';e.setAttribute('role','status');
    e.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:60;max-width:560px;margin:auto;padding:12px 14px;border-radius:10px;background:#10231a;color:#eef3ef;border:1px solid #4fd18b;display:flex;gap:12px;align-items:center;font-size:15px;line-height:1.35';
    const p=document.createElement('span');p.style.flex='1';p.textContent=texto;e.append(p);
    if(id){const b=document.createElement('button');b.type='button';b.textContent='No seguir';b.style.cssText='flex:none;min-height:44px;padding:0 12px;border-radius:8px;border:1px solid #4fd18b;background:transparent;color:#eef3ef';b.onclick=()=>{quitar(id);e.remove()};e.append(b)}
    document.body.append(e);setTimeout(()=>e.remove(),15000);
  }
  const base=o=>({id:o.id,s:o.s,src:o.src,mk:o.mk,d:o.d,ent:o.ent,stop:o.stop,tp:o.tp,t:o.t,exp:o.exp||null,en:o.en??null,te:o.te??null,seg:o.seg,be:o.be||null});
  // En la terminal de la app no corre seguimiento.js: se guarda acá y se manda al servidor de avisos como lo hace la app.
  async function mandar(ops){
    const S=lee(APP);if(!S?.coins||!S?.al)return false;S.ch={...(S.ch||{}),seguir:ops.filter(o=>!o.fin).map(base)};try{localStorage.setItem(APP,JSON.stringify(S))}catch(e){return false}
    if(!('serviceWorker' in navigator)||!('PushManager' in window)||Notification.permission!=='granted')return false;
    const s=await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();if(!s)return false;
    const r=await fetch(SERVIDOR,{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'sync',sub:s.toJSON(),coins:S.coins,alerts:S.al,rsi:!!S.rsi,channels:S.ch})});return r.ok;
  }
  function guardar(ops){localStorage.setItem(OPS,JSON.stringify({ops}));window.Seguimiento?.releer?.();return mandar(ops).catch(()=>false)}
  const lista=()=>{const x=lee(OPS);return Array.isArray(x?.ops)?x.ops:[]};
  const quitar=id=>guardar(lista().filter(o=>o.id!==id));
  // Suma varias juntas y guarda una vez. Las que vienen de Bitget reemplazan a la misma moneda y lado, con tu entrada real.
  function sumar(nuevas){
    let ops=lista(),sumadas=[],ya=0,llena=0;
    for(const o of nuevas){
      if(o.real)ops=ops.filter(x=>x.fin||x.s!==o.s||x.d!==o.d);else if(ops.some(x=>x.id===o.id&&!x.fin&&x.ent===o.ent&&x.stop===o.stop&&String(x.tp)===String(o.tp))){ya++;continue}
      if(ops.filter(x=>!x.fin&&x.id!==o.id).length>=MAX){llena++;continue}
      ops=[o,...ops.filter(x=>x.id!==o.id)];sumadas.push(o)}
    return {sumadas,ya,llena,mandado:sumadas.length?guardar(ops):Promise.resolve(true)};
  }
  async function tomar(p){
    const o=operacion(p);if(!o)return decir('No pude pasarla a seguimiento: faltan la entrada, el stop o un objetivo.');
    const r=sumar([o]);if(r.ya)return decir(`${o.s} ya está en seguimiento.`);if(r.llena)return decir(`Ya seguís ${MAX} operaciones. Dejá de seguir alguna para sumar ${o.s}.`);
    decir(`${o.s} quedó en seguimiento.`,o.id);
    if(!await r.mandado)decir(`${o.s} quedó en seguimiento, pero para avisarte con la app cerrada tenés que activar los avisos en Alertas.`,o.id);
  }
  // Las que ya están abiertas en Bitget llegan en un enlace que arma la terminal: #seguir=BTC,long,entrada,stop,tp/tp;…
  function deEnlace(h,now=Date.now()){
    const m=/^#seguir=([A-Za-z0-9.,;/%-]{1,3000})$/.exec(h);if(!m)return null;
    return decodeURIComponent(m[1]).split(';').slice(0,MAX).map(x=>{const [s,l,e,st,tp='']=x.split(',');return operacion({origen:'mia',s,d:l==='long'?1:-1,t:now,ent:+e,stop:+st,tp:tp.split('/').map(Number),abierta:true},now)}).filter(Boolean);
  }
  async function recibir(){
    const L=deEnlace(location.hash);if(!L)return;history.replaceState(null,'','#radar');
    const r=sumar(L);decir(r.sumadas.length?`Quedaron en seguimiento: ${r.sumadas.map(o=>o.s).join(', ')}.${r.llena?` ${r.llena} no entraron: el máximo es ${MAX}.`:''}`:'No había operaciones para pasar.');
    if(!await r.mandado)decir('Quedaron en seguimiento, pero para avisarte con la app cerrada tenés que activar los avisos en Alertas.');
  }
  document.addEventListener('click',e=>{const a=e.target.closest?.('a[data-real][data-seguir]');if(!a)return;try{tomar(JSON.parse(a.dataset.seguir))}catch(x){decir('No pude pasarla a seguimiento.')}},true);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',recibir);else recibir();addEventListener('hashchange',recibir);
  return {operacion,sumar,deEnlace,tomar};
})();
