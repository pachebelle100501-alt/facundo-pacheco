import {parsePosition} from './parse-position.mjs';
import {recognizeCard} from './bitget-card.mjs';
const section=document.getElementById('guardian');
if(section){
  const box=document.createElement('div');
  box.innerHTML='<label>Importar tarjeta o PDF de Bitget <input type="file" accept="image/png,image/jpeg,application/pdf,.pdf"></label> <button type="button" disabled>Pasar al borrador</button><p role="status" style="white-space:pre-wrap"></p>';
  box.style.marginTop='12px';
  (section.querySelector('.inside')||section).append(box);
  const [picker,button,msg]=box.querySelectorAll('input,button,p');
  const rows=section.querySelector('textarea[data-g="rows"]');
  let candidate=null, busy=false;
  const show=text=>msg.textContent=text;
  function present(data){
    const {symbol,side,entry,stop,liquidation,leverage}=data;
    candidate=[symbol,side,entry,'',stop??'',liquidation??''].join('; ');
    show([symbol+' '+side+(leverage?' · '+leverage+'×':'')+' · Entrada '+entry+' USDT',
      'Stop: '+(stop??'no leído')+' · Liquidación: '+(liquidation??'no leída'),
      'Verificá que la posición siga abierta. No se activan alertas al importar.'].join('\n'));
    button.disabled=false;
  }
  async function load(file){
    candidate=null;
    button.disabled=true;
    if(!file || file.size<8 || file.size>5_242_880){show('Elegí una tarjeta o PDF de hasta 5 MB.');return;}
    const b=new Uint8Array(await file.slice(0,8).arrayBuffer());
    const pdf=String.fromCharCode(...b.slice(0,5))==='%PDF-';
    const png=[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x);
    const jpg=b[0]===255 && b[1]===216 && b[2]===255;
    if(png||jpg){
      show('Leyendo la tarjeta en tu dispositivo…');
      const data=await recognizeCard(file);
      if(data)present(data);
      else show('No pude confirmar par, lado y entrada. Usá la tarjeta cuadrada original o cargá la operación a mano.');
      return;
    }
    if(!pdf){show('Solo se aceptan tarjetas PNG/JPG y PDFs.');return;}
    const parser=await import('./vendor/pdf.mjs');
    parser.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.mjs',import.meta.url).href;
    const task=parser.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
      disableAutoFetch:true,disableStream:true,stopAtErrors:true, enableXfa:false});
    try{
      const doc=await task.promise;
      if(doc.numPages>5){show('Usá el PDF de una sola operación, de hasta 5 páginas.');return;}
      const chunks=[];
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i);
        const text=await page.getTextContent();
        chunks.push(text.items.map(x=>x.str?(x.str+(x.hasEOL?'\n':' ')):'').join(''));
        if(chunks.join('').length>60000){show('El documento es demasiado largo.');return;}
      }
      const data=parsePosition(chunks.join('\n'));
      if(data.closed){show('El PDF tiene datos de cierre. No lo importé como posición abierta.');return;}
      if(!data.ready){show('No pude confirmar par, lado y entrada. Revisá el archivo o cargá los datos a mano.');return;}
      present(data);
    }finally{await task.destroy();}
  }
  async function importFile(file){
    if(busy)return;
    busy=true;
    try{await load(file);}
    catch{show('No se pudo leer el archivo. Probá con la tarjeta original o un PDF con texto seleccionable.');}
    finally{busy=false;picker.value='';}
  }
  button.addEventListener('click',()=>{
    if(!candidate || !rows)return;
    if(section.dataset.guardianLoaded!=='true'){show('Primero ingresá tu clave y tocá Cargar operaciones. La tarjeta queda lista para pasarla al borrador.');return;}
    rows.value=[rows.value.trim(),candidate].filter(Boolean).join('\n');
    rows.dispatchEvent(new Event('input',{bubbles:true}));
    candidate=null;button.disabled=true;
    show('Agregada al borrador. Verificá los datos; después tocá Revisar y Guardar.');
  });
  picker.addEventListener('change',()=>importFile(picker.files?.[0]));
  const route=new URL(location.href), type=route.searchParams.get('guardianShare');
  if(type){
    route.searchParams.delete('guardianShare');
    history.replaceState(null,'',route);
  }
  if(type==='link')show('Bitget compartió un enlace. Elegí la tarjeta de imagen o el PDF, o cargá la operación a mano.');
  if(type==='invalid')show('No llegó una imagen o un PDF válido de hasta 5 MB.');
  if(type==='pdf'||type==='image'){
    const cache=await caches.open('guardian-pdf-inbox-v1'), key=new URL('/.guardian-import-pdf',location.origin);
    const res=await cache.match(key);
    await cache.delete(key);
    if(res && Date.now()-Number(res.headers.get('X-Import-At'))<120_000)await importFile(await res.blob());
    else show('El archivo compartido ya no está disponible. Volvé a compartirlo.');
  }
}
