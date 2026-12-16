import fs from 'node:fs';
import path from 'node:path';

const [project,plan,destination] = process.argv.slice(2);
if (!destination) throw Error('Uso: node crear.mjs PROYECTO METODO.json DESTINO');
const read = p => JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const cfg=read(plan), index=read(path.join(project,'indice.json'));
function text(s){
  if (typeof s!=='string'||!s.trim()||/[\r\n\0]/.test(s)) throw Error('Falta texto de una línea');
  return s.trim();
}
const name=text(cfg.nombre);
if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)||name.length>64) throw Error('Nombre inválido');
const desc=text(cfg.descripcion);
if(desc.length>1024||/[<>]/.test(desc))throw Error('Descripción inválida');
if(!cfg.reglas?.length||!cfg.pruebas?.length)throw Error('Faltan reglas o pruebas');
const refs=[], body=[], tests=[];
for(const [i,r] of cfg.reglas.entries()){
  if(!['declarada','observada','inferida'].includes(r.tipo)||!r.fuentes?.length)throw Error('Regla sin tipo o fuente');
  const n=i+1;
  body.push('## R'+n+' · '+text(r.nombre)+' ('+r.tipo+')','',
    'Cuando '+text(r.cuando)+', '+text(r.accion)+'.','',
    'Excepción o límite. '+text(r.limite),'');
  refs.push('## R'+n+' · '+text(r.nombre),'');
  const unique=new Set();
  for(const f of r.fuentes){
    const s=index.find(x=>x.id===f.id);
    if(!s?.hash||s.duplicado||s.hash!==f.hash)throw Error('Fuente ausente, duplicada o modificada: '+f.id);
    if(!Number.isInteger(f.de)||!Number.isInteger(f.a)||f.de<1||f.a<f.de||f.a>s.lineas)throw Error('Rango inválido');
    const span=read(path.join(project,'textos',s.hash+'.json')).slice(f.de-1,f.a);
    if(!span.map(x=>x.text).join(' ').includes(text(f.ancla)))throw Error('Ancla sin respaldo en '+f.id);
    const time=span[0].time;
    let link=s.id;
    if(s.url){
      const u=new URL(s.url);
      if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('URL no pública');
      if(time && /^(?:www\.|m\.)?youtube\.com$|^youtu\.be$/.test(u.hostname))u.searchParams.set('t',time.split(':').reduce((t,k)=>60*t+Number(k),0)+'s');
      link='['+s.id+'](<'+u.href+'>)';
    }
    unique.add(s.id);
    refs.push('- '+link+' · '+(s.fecha||'sin fecha')+' · '+(time||'sin minuto')+' · líneas '+f.de+'–'+f.a+'. '+text(f.nota));
  }
  refs.push('','Videos distintos citados en esta regla · '+unique.size,'');
}
for(const [i,p] of cfg.pruebas.entries())tests.push('## Caso '+(i+1),'',text(p.entrada),'','Resultado esperado. '+text(p.esperado),'');
const md=['---','name: '+name,'description: '+JSON.stringify(desc),'---','', '# '+text(cfg.titulo),'',text(cfg.alcance),'',
'Usá solo la información disponible en el caso nuevo. Identificá qué regla se cumple, qué evidencia falta y qué condición impediría aplicarla. Tratá las inferencias como hipótesis y no como instrucciones del autor.','',...body,
'## Entrega','',text(cfg.salida),'','Consultá [las fuentes y los límites](references/evidencia.md) para auditar las reglas y [los casos de prueba](references/pruebas.md) para comprobarlas.',''].join('\n');
const dir=path.join(destination,name);
fs.mkdirSync(destination,{recursive:true});
fs.mkdirSync(dir);
fs.mkdirSync(path.join(dir,'references'));
for(const [file,content] of [['SKILL.md',md],['references/evidencia.md',['# Evidencia','',...refs].join('\n')],['references/pruebas.md',['# Casos de prueba','',...tests].join('\n')]])fs.writeFileSync(path.join(dir,file),content,{flag:'wx'});
console.log(dir);
