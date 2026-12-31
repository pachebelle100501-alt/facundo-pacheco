// Se agrega al final de api/seguir.js. Buzón para enlazar la terminal con la app: la terminal deja sus posiciones y la app las lee.
// Llega y sale cifrado con una llave que solo tienen esos dos lugares: acá no se puede leer qué hay. Sin claves de Bitget, tamaños ni plata.
;(()=>{
  const original=module.exports,DIAS=30,TOPE=12000;
  let memoria=null;const cerca=new Map();try{memoria=require('@vercel/functions').getCache()}catch(e){}
  const conTope=p=>Promise.race([p,new Promise((l,f)=>setTimeout(f,3000,Error('tarda')))]);
  const bien=x=>x&&typeof x==='object'&&/^[0-9a-f]{64}$/.test(x.id)&&(x.datos===undefined||(typeof x.datos==='string'&&x.datos.length<=TOPE&&/^[A-Za-z0-9_.-]+$/.test(x.datos)));
  module.exports=async function(req,res){
    let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch(e){b=null}}
    if(req.method!=='POST'||!b?.enlace)return original(req,res);
    res.setHeader('Cache-Control','no-store');const e=b.enlace;if(!bien(e))return res.status(400).json({error:'Pedido inválido'});
    const k='alertas-cripto:enlace:'+e.id;
    try{
      if(e.datos){if(memoria)await conTope(memoria.set(k,e.datos,{ttl:DIAS*86400}));else cerca.set(k,e.datos);return res.status(200).json({ok:true})}
      return res.status(200).json({datos:(memoria?await conTope(memoria.get(k)):cerca.get(k))||null});
    }catch(x){return res.status(503).json({error:'sin memoria'})}
  };
  Object.assign(module.exports,original);
})();
