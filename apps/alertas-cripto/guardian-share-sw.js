/* Cargar desde sw.js con importScripts('./guardian-share-sw.js'). */
(() => {
  const NAME='guardian-pdf-inbox-v1';
  const here=self.location.origin;
  const dest=new URL('/#guardian',here);
  const go=kind=>Response.redirect(new URL('/?guardianShare='+kind+'#guardian',dest),303);
  self.addEventListener('fetch',ev=>{
    const u=new URL(ev.request.url);
    if(u.origin!==here || u.pathname!=='/guardian-share' || ev.request.method!=='POST' || ev.request.mode!=='navigate')return;
    ev.respondWith(receive(ev.request));
  });
  async function receive(req){
    try{
      if(!req.headers.get('content-type')?.startsWith('multipart/form-data'))return go('invalid');
      const len=Number(req.headers.get('content-length'));
      if(len>5_300_000)return go('invalid');
      const form=await req.formData();
      const file=form.get('asset') ?? form.get('pdf');
      if(!file || typeof file==='string'){
        // No seguir enlaces externos ni guardar su URL o tokens de referencia.
        return go(form.get('url') || form.get('text') || form.get('title')?'link':'invalid');
      }
      if(file.size<8 || file.size>5_242_880)return go('invalid');
      const b=new Uint8Array(await file.slice(0,8).arrayBuffer());
      const pdf=String.fromCharCode(...b.slice(0,5))==='%PDF-';
      const png=[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x);
      const jpg=b[0]===255 && b[1]===216 && b[2]===255;
      if(!pdf&&!png&&!jpg)return go('invalid');
      const mime=pdf?'application/pdf':png?'image/png':'image/jpeg';
      const cache=await caches.open(NAME);
      const prev=await cache.keys();
      await Promise.all(prev.map(k=>cache.delete(k)));
      await cache.put(new URL('/.guardian-import-pdf',here),new Response(file,{
        headers:{'Content-Type':mime,'X-Import-At':String(Date.now())}
      }));
      return go(pdf?'pdf':'image');
    }catch{return go('invalid');}
  }
})();
