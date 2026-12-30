// Se agrega al final de api/saltos.js. Guarda cada lectura del radar y la devuelve al instante con ?ya=1.
// La memoria es la de Vercel (Runtime Cache). Si se borra, solo se pierde el atajo: la lectura normal sigue igual.
;(()=>{
  const original=module.exports,ULTIMA='alertas-cripto:saltos:ultima',HIST='alertas-cripto:saltos:historial',DIA=86400;
  const {sumar,deLectura,sirve}=require('../senales-ya.js');
  let memoria=null;const cerca={};
  try{memoria=require('@vercel/functions').getCache()}catch(e){}
  const conTope=(p,ms)=>Promise.race([p,new Promise(l=>setTimeout(l,ms,null))]);
  const lee=async k=>{try{return (memoria&&await conTope(memoria.get(k),1500))||cerca[k]||null}catch(e){return cerca[k]||null}};
  const pone=async(k,v,ttl)=>{cerca[k]=v;try{if(memoria)await conTope(memoria.set(k,v,{ttl}),1500)}catch(e){}};
  async function guardar(texto){
    const j=JSON.parse(texto);if(!sirve(j))return;
    const antes=await lee(ULTIMA);
    await Promise.all([!antes||j.at>=antes.at?pone(ULTIMA,j,DIA):null,lee(HIST).then(h=>pone(HIST,sumar(h||[],deLectura(j),Date.now()).slice(0,250),30*DIA))]);
  }
  module.exports=async function(request,response){
    const q=new URL(request.url,'http://x').searchParams;
    if(q.get('ya')==='1'&&request.method==='GET'){
      const [j,historial]=await Promise.all([lee(ULTIMA),lee(HIST)]);
      response.setHeader('Cache-Control','no-store');
      if(!j){response.statusCode=204;return response.end()}
      response.setHeader('Content-Type','application/json; charset=utf-8');
      return response.end(JSON.stringify({...j,historial:historial||[]}));
    }
    // Copia lo que responde la lectura normal justo antes de mandarlo.
    const fin=response.end.bind(response);let listo=null;
    response.end=(cuerpo,...resto)=>{
      if(response.statusCode!==200||!cuerpo||typeof cuerpo==='function')return fin(cuerpo,...resto);
      listo=guardar(String(cuerpo)).catch(()=>{}).then(()=>fin(cuerpo,...resto));return response;
    };
    await original(request,response);await listo;
  };
  Object.assign(module.exports,original);
})();
