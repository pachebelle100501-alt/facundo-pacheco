import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const [cmd,folder,arg,extra,limitArg] = process.argv.slice(2);
const fail = msg => { throw new Error(msg) };
if (!folder) fail('Uso: node corpus.mjs importar|estado|siguientes|leer|buscar|registrar|resumen PROYECTO ...');
const file = name => path.join(folder,name);
const read = name => fs.readFileSync(name,'utf8').replace(/^\uFEFF/,'');
const json = name => JSON.parse(read(name));
const write = (f,data) => {
  const tmp=f+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  fs.renameSync(tmp,f);
};
const hash = value => createHash('sha256').update(value).digest('hex');
const norm = s => s.normalize('NFKC').replace(/\s+/g,' ').trim();
const index = file('indice.json');
const rows = fs.existsSync(index) ? json(index) : [];
const get = id => rows.find(r=>r.id===id) || fail('ID desconocido: '+id);
const source = r => file('textos/'+r.hash+'.json');
const report = r => file('fichas/'+r.id+'-'+r.hash+'.json');
const status = r => !r.hash?'sin texto':r.duplicado?'duplicado':fs.existsSync(report(r))?'revisado':'pendiente';
function parse(raw){
  const lines = raw.replace(/\r/g,'').split('\n');
  const subtitles=lines.some(l=>/^\d+:\d+(?::\d+)?[.,]\d+\s+-->/.test(l));
  let time=null, skip=false;
  const parts=[];
  for (const [index,value] of lines.entries()) {
    let line=value.trim();
    if (!line) {skip=false;continue}
    if (subtitles && /^(NOTE|STYLE|REGION)\b/.test(line)) skip=true;
    if (skip || /^(WEBVTT|YouTube transcript|Video ID:|Language:|Captions:|Kind:)/i.test(line)) continue;
    const arrow=line.match(/^((?:\d+:)?\d+:\d+)[.,]\d+\s+-->/);
    if (arrow) {time=arrow[1];continue}
    if (subtitles && /^\d+$/.test(line) && lines[index+1]?.includes('-->')) continue;
    if (!subtitles) time=null;
    const tag=line.match(/^\[((?:\d+:)?\d+:\d+)(?:[.,]\d+)?\]\s*/);
    if (tag) {time=tag[1];line=line.slice(tag[0].length)}
    const text=norm(line.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&gt;/g,'>').replace(/&lt;/g,'<'));
    if (!text || (parts.at(-1)?.text===text && time!==null && parts.at(-1)?.time===time)) continue;
    for(let i=0;i<text.length;i+=1500) parts.push({time,text:text.slice(i,i+1500)});
  }
  return parts;
}
const print = x => console.log(JSON.stringify(x));
const positive = (v,def) => v===undefined?def:Number.isSafeInteger(+v)&&+v>0?+v:fail('Se necesita un entero positivo');
if (cmd==='importar'){
  const list=json(arg), seen=new Set();
  if (!Array.isArray(list)) fail('Se esperaba una lista JSON');
  for (const d of ['textos','fichas']) fs.mkdirSync(file(d),{recursive:true});
  for (const {id,fecha,url,titulo,archivo,origen} of list) {
    if (typeof id!=='string'||!/^[A-Za-z0-9_-]{1,90}$/.test(id)||seen.has(id.toLowerCase())) fail('ID inválido o repetido: '+id);
    seen.add(id.toLowerCase());
    if (fecha && (!/^\d{4}-\d\d-\d\d$/.test(fecha)||new Date(fecha).toISOString().slice(0,10)!==fecha)) fail('Fecha inválida: '+id);
    if(url&&!/^https?:\/\/\S+$/.test(url)) fail('URL inválida: '+id);
    const old=rows.find(r=>r.id.toLowerCase()===id.toLowerCase());
    if(old && old.id!==id) fail('Colisión de ID: '+id);
    let parts=[],error='';
    if (archivo) {
      try {
        const raw=read(path.resolve(path.dirname(arg),archivo));
        parts=parse(raw);
        if (!parts.length) error='texto vacío';
      } catch(e){error=e.code||e.message}
    } else error='falta transcripción';
    if(error&&old?.hash){console.error(id+': '+error+', se conserva la versión anterior');continue}
    const r={id,fecha:fecha||null,titulo,url,origen,lineas:parts.length,error};
    if(parts.length){
      r.hash=hash(JSON.stringify(parts));
      r.contenido=hash(norm(parts.map(p=>p.text).join(' ')).toLowerCase());
      if (!fs.existsSync(source(r))) write(source(r),parts);
    }
    if(old)rows.splice(rows.indexOf(old),1,r);else rows.push(r);
  }
  rows.sort((a,b)=>(a.fecha||'9999').localeCompare(b.fecha||'9999')||a.id.localeCompare(b.id));
  const known=new Map();
  for(const r of rows){
    delete r.duplicado;
    if(!r.hash)continue;
    if(known.has(r.contenido))r.duplicado=known.get(r.contenido);
    else known.set(r.contenido,r.id);
  }
  write(index,rows);
} else if (!fs.existsSync(index)) fail('Importá las fuentes primero');
const usable=rows.filter(r=>r.hash&&!r.duplicado);
if (cmd==='importar'||cmd==='estado'){
  const counts={};
  for(const r of rows){const s=status(r);counts[s]=(counts[s]||0)+1}
  print({total:rows.length,...counts});
  if(cmd==='estado')for(const r of rows)print({id:r.id,fecha:r.fecha,estado:status(r),duplicado:r.duplicado,error:r.error||undefined});
} else if(cmd==='siguientes'){
  for(const r of usable.filter(r=>status(r)==='pendiente'&&(!extra||r.fecha&&r.fecha<=extra)).slice(0,positive(arg,5)))print(r);
} else if(cmd==='leer'){
  const r=get(arg);
  if(!r.hash)fail(r.error);
  const start=positive(extra,1), size=positive(limitArg,120);
  print({id:r.id,fecha:r.fecha,url:r.url,total:r.lineas,hash:r.hash});
  json(source(r)).slice(start-1,start-1+size).forEach((p,i)=>console.log((start+i)+' ['+(p.time||'sin tiempo')+'] '+p.text));
} else if(cmd==='buscar'){
  if(!arg)fail('Indicá una frase');
  for(const r of extra?[get(extra)]:usable){
    if(!r.hash)continue;
    const p=json(source(r));
    p.forEach(({time,text},i)=>{
      if(text.toLowerCase().includes(arg.toLowerCase()))print({id:r.id,fecha:r.fecha,linea:i+1,time,contexto:p.slice(Math.max(0,i-2),i+3).map(x=>x.text).join(' ')});
    });
  }
} else if(cmd==='registrar'){
  const f=json(arg), r=get(f.id);
  if(status(r)!=='pendiente'||f.hash!==r.hash) fail('Ya revisado, duplicado, ausente o versión incorrecta');
  const p=json(source(r));
  if(f.hasta!==p.length||!Array.isArray(f.hallazgos)||!f.resumen?.trim())fail('Falta cierre, resumen o hallazgos');
  for(const h of f.hallazgos){
    if(!Number.isInteger(h.de)||!Number.isInteger(h.a)||h.de<1||h.a<h.de||h.a>p.length) fail('Rango inválido');
    if(!['declarado','observado','inferido','dudoso'].includes(h.tipo)||!h.dato?.trim())fail('Falta tipo o dato');
    const ref=p.slice(h.de-1,h.a).map(x=>x.text).join(' ');
    if(!h.ancla?.trim()||!norm(ref).includes(norm(h.ancla)))fail('El ancla no figura en el tramo indicado');
    h.tiempo=p[h.de-1].time;
  }
  write(report(r),f);
  print({id:r.id,registrado:f.hallazgos.length});
} else if(cmd==='resumen'){
  for(const r of usable)if(status(r)==='revisado'&&(!arg||r.fecha&&r.fecha<=arg))print({...json(report(r)),fecha:r.fecha,url:r.url});
} else fail('Comando desconocido');
