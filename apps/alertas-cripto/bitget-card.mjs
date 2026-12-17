// Coordenadas relativas a la tarjeta cuadrada de Bitget compartida (885 × 885).
// No se procesan el alias, el PnL ni el QR. El recorte de entrada excluye Referencia.
export const cardRegions = {
  brand:[655,25,210,85],
  header:[113,170,460,145],
  entry:[35,517,260,105],
  labels:[35,515,515,50]
};
export function parseBitgetCard({brand,header,entry,labels}){
  if(!/\bbitget\b/i.test(brand) || !/\bperpetu(?:os|al|als)\b/i.test(header) ||
     /\b(?:cierre|salida|close price|exit price|cerrad[ao])\b/i.test(labels))return null;
  const par=[...new Set(header.match(/\b[A-Z0-9]{1,20}USDT\b/g)??[])];
  const lado=[...new Set((header.match(/\b(?:long|short)\b/gi)??[]).map(s=>s.toUpperCase()))];
  const leverage=header.match(/\b(\d{1,3})\s*[x×](?![A-Za-z0-9])/i)?.[1];
  const a=entry.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const match=a[0]?.match(/^(?:precio de entrada|entry price)\s*:?\s*(.*)$/i);
  const raw=match?.[1]||a[1];
  if(par.length!==1 || lado.length!==1 || !match || !/^\d+[.,]\d+$|^\d+$/.test(raw??'') ||
     /^[1-9]\d{0,2}[.,]\d{3}$/.test(raw))return null;
  const price=Number(raw.replace(',','.'));
  if(!(price>0 && Number.isFinite(price)))return null;
  return {symbol:par[0],side:lado[0],entry:price,leverage:leverage?Number(leverage):null,stop:null,liquidation:null};
}
function canvasOCR(image,region){
  const [x,y,w,h]=region.map(v=>Math.round(v*image.width/885));
  if(y+h>image.height || x+w>image.width)throw Error('Recorte fuera de la tarjeta.');
  const canvas=document.createElement('canvas');
  canvas.width=w*2;canvas.height=h*2;
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.fillStyle='#0a0a0a';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.filter='grayscale(1) invert(1)';
  ctx.drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height);
  return new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('No se pudo leer el recorte')),'image/png'));
}
let tesseractLoader;
function ocrLib(){
  if(!tesseractLoader)tesseractLoader=new Promise((ok,no)=>{
    const script=document.createElement('script');
    script.src=new URL('./vendor/ocr/tesseract.min.js',import.meta.url).href;
    script.onload=()=>globalThis.Tesseract?.createWorker?ok(globalThis.Tesseract):no(Error('Falta el lector de imágenes.'));
    script.onerror=()=>no(Error('Falta el lector de imágenes en esta instalación.'));
    document.head.append(script);
  }).catch(e=>{tesseractLoader=null;throw e;});
  return tesseractLoader;
}
export async function recognizeCard(file){
  const image=await createImageBitmap(file);
  let worker;
  try{
    const ratio=image.width/image.height;
    if(image.width<420 || image.width>2400 || image.height>2400 || ratio<0.94 || ratio>1.06)return null;
    const T=await ocrLib();
    const path=(suffix)=>new URL('./vendor/ocr/'+suffix,import.meta.url).href;
    worker=await T.createWorker('eng',1,{
      workerPath:path('worker.min.js'),corePath:path('core/'),langPath:path('lang/'),workerBlobURL:false
    });
    await worker.setParameters({tessedit_pageseg_mode:'6'});
    const data={};
    for(const [key,region] of Object.entries(cardRegions)){
      const blob=await canvasOCR(image,region);
      data[key]=(await worker.recognize(blob)).data.text;
    }
    return parseBitgetCard(data);
  }finally{image.close();if(worker)await worker.terminate();}
}
