// Se agrega al final de api/seguir.js. Contesta la operación especial «auto:verde» de la terminal y deja las demás como estaban.
;(()=>{
  const original=module.exports,V=require('../verde-auto.js');
  module.exports=async function(req,res){
    let b=req.body;if(typeof b==='string'){try{b=JSON.parse(b)}catch(e){b=null}}
    const ops=Array.isArray(b?.ops)?b.ops:[],x=ops.find(V.pide);
    if(req.method!=='POST'||!x)return original(req,res);
    const resto=ops.filter(o=>!V.pide(o)),r=V.responder(x,Date.now());
    if(!resto.length){res.setHeader('Cache-Control','no-store');return res.status(200).json({ops:[await r]})}
    let codigo=200,cuerpo;
    const copia={setHeader:(...a)=>{res.setHeader(...a)},status(c){codigo=c;return this},json(j){cuerpo=j;return this},end(){return this}};
    await original(Object.create(req,{body:{value:{...b,ops:resto}}}),copia);
    if(Array.isArray(cuerpo?.ops))cuerpo={...cuerpo,ops:[await r,...cuerpo.ops]};
    return res.status(codigo).json(cuerpo??{error:'sin respuesta'});
  };
  Object.assign(module.exports,original);
})();
