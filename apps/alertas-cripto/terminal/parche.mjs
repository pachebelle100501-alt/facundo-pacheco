// Pone en la app de alertas el mismo gráfico que usa la terminal. Corre al publicar, antes de build.mjs, sobre los archivos ya publicados.
import { appendFileSync, copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { aplicarComun, cambiar, ESTILO } from '../../grafico-comun/parche-comun.mjs';

aplicarComun('.');
const mio = (n) => new URL(`./${n}`, import.meta.url);
for (const n of ['puente.js', 'senales-ya.js', 'historial.js', 'fuerza-latino.js', 'otras-senales.js']) copyFileSync(mio(n), n);

/** Cambia un tramo entero, desde un texto hasta antes de otro. Los dos tienen que aparecer una sola vez. */
function tramo(archivo, desde, hasta, nuevo) {
  const texto = readFileSync(archivo, 'utf8');
  const [a, b] = [desde, hasta].map((t) => { if (texto.split(t).length !== 2) throw new Error(`${archivo}: no encontré una sola vez: ${t.slice(0, 60)}`); return texto.indexOf(t); });
  if (b <= a) throw new Error(`${archivo}: tramo al revés: ${desde.slice(0, 60)}`);
  writeFileSync(archivo, texto.slice(0, a) + nuevo + texto.slice(b));
}

tramo('terminal.js', '  // ---- Gráfico para operar por cuenta propia', '  // Datos de la operación dibujada.', `  // ---- Gráfico para operar por cuenta propia: el mismo módulo que usa la terminal real (vista-grafico.js)
  let comun=null,gr=null,vista={},senalesListas=false,llegaron=()=>{};
  // Las señales cerradas que se marcan en el gráfico: recién se muestran cuando llegan todas, para no dar una cuenta a medias.
  const traeCerradas=()=>Promise.all([SenalesYa.traerViejas(()=>{}),latinas2?0:Historial.traerLatino().then(L=>{latinas2=L}).catch(()=>{})]).finally(()=>{senalesListas=true;llegaron()});
  const par=()=>cfg.get().par||'BTCUSDT',marco=()=>cfg.get().tf||'1H';
  const lista=()=>dibs.get()[par()]||[],ponLista=L=>dibs.set({...dibs.get(),[par()]:L}),posicion=()=>lista().find(d=>d.tipo==='pos');
  const sinPos=L=>L.filter(d=>d.tipo!=='pos'),ponPos=d=>{ponLista([...sinPos(lista()),...(d?[d]:[])]);panel()};
  // La operación vive en la misma lista que los dibujos; el gráfico compartido la recibe aparte.
  const abrirComun=()=>comun??=import('./puente.js').then(m=>m.crear({mercado:vista.mercado,
    dibujos:{leer:()=>Object.fromEntries(Object.entries(dibs.get()).map(([k,L])=>[k,sinPos(L)])),guardar:T=>{const v=dibs.get();dibs.set({...v,...Object.fromEntries(Object.entries(T).map(([k,L])=>[k,[...L,...(v[k]||[]).filter(d=>d.tipo==='pos')]]))})}},
    ajustes:{leer:()=>{const c=cfg.get(),o={};if(c.tf)o.marco=c.tf;if(c.ind)o.ind=c.ind;if(c.niveles)o.niveles=c.niveles;if(c.con88)o.con88=true;if(c.cuantos)o.cuantos=c.cuantos;if(c.minis)o.minis=c.minis;if(c.niv)o.niv=c.niv;if(c.sinNiv)o.sinNiv=true;if(c.sinMarcas)o.sinMarcas=true;o.iman=!!c.iman;return o},guardar:({marco:tf,...x})=>cfg.set({...cfg.get(),...x,...(tf&&{tf})})},
    registro:{deQuien:'Señales',leer:s=>senalesListas?Historial.deMoneda([...SenalesYa.historial(),...(latinas2||[])],s.replace(/USDT$/,'')):null,alLlegar:f=>{llegaron=f}},
    plan:()=>{const d=posicion();return d?{posSide:d.s>0?'long':'short',entrada:d.ent,stop:d.stop,objetivos:d.tp,t1:d.t1,t2:d.t2}:null},
    lineas:s=>Object.values(ords.get()).filter(x=>x.o.sym===s&&['esperando','abierta','conTps','sinStop'].includes(x.est)).flatMap(x=>[{v:x.o.ent,c:'#eef3ef',n:'Orden de prueba'},{v:x.o.stop,c:'#ff7b7b',n:'Stop de la orden'},...x.o.tps.map(t=>({v:t.p,c:'#4fd18b',n:'TP'+t.n+' de la orden'}))]),
    alLado:x=>ponPos({id:'d'+Date.now().toString(36),tipo:'pos',s:x.posSide==='long'?1:-1,t:Date.now(),t1:x.t1,t2:x.t2,ent:+x.entrada,stop:+x.stop,tp:x.objetivos.map(Number)}),
    alArrastrar:x=>{cambiaPos(d=>({ent:x.entrada?+x.entrada:d.ent,stop:+x.stop,tp:x.objetivos.map(Number),t1:x.t1,t2:x.t2}));campos()},
    guardarPlan:()=>posicion()||null,ponerPlan:ponPos,
    alPrecio:v=>{if(vista.f){vista.f.precio=v;if(posicion()?.merc)rr()}},
    alContrato:(c,v)=>{vista.f={pasoP:+c.priceMultiplier,decP:(String(c.priceMultiplier).split('.')[1]||'').length,precio:v};panel()},
    alElegir:s=>{cfg.set({...cfg.get(),par:s});vista.f=null;const e=V.querySelector('#pp');if(e)e.innerHTML='';gr?.ver(s).catch(()=>{})}})).catch(e=>{comun=null;throw e});
  async function grafico(){
    V.innerHTML='<div id="cg"><p>Abriendo el gráfico…</p></div><div id="pp"></div>';
    try{vista.mercado??=(await import('./mercado.js')).mercado;const g=await abrirComun();
      const a=/^#alerta-([A-Z0-9]{1,26}USDT)-(\\d{1,12}(?:\\.\\d{1,12})?)$/.exec(vista.enlace||'');vista.enlace='';if(a&&+a[2]>0)g.agregarAlerta(a[1],+a[2]);
      const c=V.querySelector('#cg');if(!c)return;gr=g;c.replaceWith(g.caja);vista.f=null;traeCerradas().catch(()=>{});await g.ver(par())}
    catch(e){const c=V.querySelector('#cg');if(c)c.innerHTML='<p class="av">No pude abrir el gráfico. Volvé a entrar en un minuto.</p>'}
  }
`);
cambiar('terminal.js', [
  ["No pude abrir el gráfico. Volvé a entrar en un minuto.</p>'}", "No pude abrir el gráfico. Reintento solo en unos segundos.</p>';if(c)setTimeout(()=>{if(c.isConnected)grafico()},4000)}"],
  ["const e=V.querySelector('#pp');if(!e)return;const d=posicion();", "const e=V.querySelector('#pp');if(!e||!vista.f)return;const d=posicion();"],
  ["const e=V.querySelector('#rr'),d=posicion();if(!e||!d)return;", "const e=V.querySelector('#rr'),d=posicion();if(!e||!d||!vista.f)return;"],
  ['if(p.mio)return;\n    guardaPaso();ponLista(', 'if(p.mio)return;\n    ponLista('],
  ['if(gr){gr.quitar();gr=null}clearInterval(reloj);', 'if(gr){gr.pausar();gr=null}'],
  ["'mas-tp':()=>{guardaPaso();", "'mas-tp':()=>{"],
  ["'menos-tp':()=>{guardaPaso();", "'menos-tp':()=>{"],
  ["{const q=e.target.dataset.c;if(q){const v=lee(e.target.value);if(v>0){cambiaPos(d=>q.startsWith('tp')?{tp:d.tp.map((x,i)=>'tp'+i===q?v:x)}:{[q]:v});rr()}return}", "{const q=e.target.dataset.c;if(q){const v=lee(e.target.value);if(v>0){cambiaPos(d=>q.startsWith('tp')?{tp:d.tp.map((x,i)=>'tp'+i===q?v:x)}:{[q]:v});rr();gr?.refrescar()}return}"],
  // Una alerta que llega en un enlace desde la terminal real: se pone y se abre el gráfico en ese contrato.
  ["  document.head.append(Object.assign(document.createElement('script'),{src:'terminal-real.js'}));cargar();", `  {const a=/^#alerta-([A-Z0-9]{1,26}USDT)-/.exec(location.hash);if(a){vista.enlace=location.hash;cfg.set({...cfg.get(),par:a[1]});history.replaceState(null,'','#grafico')}}
  document.head.append(Object.assign(document.createElement('script'),{src:'terminal-real.js'}));cargar();`],
]);
tramo('terminal.js', "    tf:b=>{cfg.set({...cfg.get(),tf:b.dataset.t});pinta()},", "    'mas-tp':", '');
tramo('terminal.js', "  V.addEventListener('change',e=>{if(e.target.id==='par')", "  addEventListener('hashchange'", '');

// Misma distribución que la terminal: título chico arriba y secciones abajo.
cambiar('terminal.html', [
  ['content="width=device-width,initial-scale=1"', 'content="width=device-width,initial-scale=1,viewport-fit=cover"'],
  ['header{padding-top:16px}h1{font-size:28px;line-height:1.1;margin:0}', 'header{display:flex;justify-content:space-between;align-items:center;padding-block:4px;border-bottom:1px solid var(--line)}h1{font-size:18px;margin:0}main{padding-bottom:calc(80px + env(safe-area-inset-bottom))}'],
  ['nav{display:flex;gap:4px;margin-top:12px;border-bottom:1px solid var(--line)}', 'nav{position:fixed;inset:auto 0 0;z-index:4;display:grid;grid-template-columns:repeat(4,1fr);background:var(--card);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}'],
  ['nav a{flex:1;text-align:center;padding:12px 4px;color:var(--mut);text-decoration:none;font-weight:600;border-bottom:3px solid transparent}', 'nav a{text-align:center;padding:17px 2px;color:var(--mut);text-decoration:none;font-weight:600;font-size:13px;border-top:3px solid transparent}'],
  ['nav a[aria-current]{color:var(--up);border-color:var(--up)}', 'nav a[aria-current]{color:var(--up);border-color:var(--up)}[hidden]{display:none!important}'],
  ['footer{height:40px}\n', `footer{height:40px}
.aviso-grafico{position:fixed;left:16px;right:16px;bottom:calc(74px + env(safe-area-inset-bottom));z-index:10;max-width:608px;margin:0 auto;padding:12px 16px;border-radius:8px;background:var(--ink);color:var(--bg)}
${ESTILO}`],
  ['<li><b>Dibujos:</b> quedan guardados por moneda en este celular.</li></ul>', `<li><b>Editar:</b> tocá un dibujo y abajo cambiás precios, color y, en Fibonacci, los niveles, y das vuelta los puntos.</li>
<li><b>Alerta:</b> arrastrá el punto amarillo hasta el precio. Suena una vez.</li>
<li><b>Dibujos:</b> quedan guardados por moneda en este celular.</li></ul>`],
]);


// ---- Señales al instante, tiempo que queda e historial
if (process.env.SIN_API !== '1') {
  copyFileSync(mio('spot-regla.js'), 'spot-regla.js');
  appendFileSync('api/saltos-historial.js', `\n${readFileSync(mio('estrategias-api.js'), 'utf8')}`); // velas diarias y compras en spot
  appendFileSync('api/saltos.js', `\n${readFileSync(mio('saltos-memoria.js'), 'utf8')}`);
  // Operaciones de la terminal real (id «term:»): se siguen 30 días y el stop lo mueve la terminal, no esta regla.
  // «mia:» es lo mismo para una operación propia seguida en la app. op.be: desde cuándo el stop está en la entrada, si lo marcó.
  cambiar('seguir-regla.js', [
    ['    const dura=op.dura||DURA,{d,ent,tp}=op,', "    if(/^(term|mia):/.test(op.id))op={...op,fijo:true,dura:MAXIMO};\n    const dura=op.dura||DURA,{d,ent,tp}=op,"],
    ["      if(!recien&&pasado(o,st)){cerrar(corre?'corrio':hechos&&!op.fijo?'vuelta'", "      if(op.be&&t>=op.be){const q=op.sb||en;if((q-st)*d>0)st=q}\n      if(!recien&&pasado(o,st)){cerrar(corre?'corrio':st===en||hechos&&!op.fijo?'vuelta'"],
    ["if(toca(v,st)){cerrar(corre?'corrio':hechos&&!op.fijo?'vuelta'", "if(toca(v,st)){cerrar(corre?'corrio':st===en||hechos&&!op.fijo?'vuelta'"],
    ["vuelta:'volvió a tu entrada después del objetivo'", "vuelta:'volvió a tu entrada'"],
    ['vuelta:`Después de cobrar un objetivo volvió a tu entrada, ${num(e.p)}.`', "vuelta:`${r.hechos?'Después de cobrar un objetivo v':'V'}olvió a tu entrada, ${num(e.p)}.`"],
    ['${op.fijo?`El stop queda donde está, ${num(op.stop)}. `:', "${op.fijo?String(op.id).startsWith('term:')?`El stop queda donde está, ${num(op.stop)}. `:op.be?'':`Buen momento para pasar el stop a tu entrada, ${num(r.en)}, y asegurar lo ganado. ${op.id.startsWith('verde:')?`El plan que medí lo deja en ${num(op.stop)}. `:''}`:"],
  ]);
  copyFileSync(mio('seguir-consejo.js'), 'seguir-consejo.js');
  copyFileSync(mio('verde-auto.js'), 'verde-auto.js');
  cambiar('api/seguir.js', [
    ["const R=require('../seguir-regla.js'),", "const R=require('../seguir-regla.js'),C=require('../seguir-consejo.js'),"],
    ['seg:fin(x.seg)?x.seg:null,', 'seg:fin(x.seg)?x.seg:null,be:fin(x.be)?x.be:null,...(x.bit===true?{bit:true,bt:x.bt===true,ss:x.ss===true,stp:x.stp===true,sb:fin(x.sb)?x.sb:null}:{}),'],
    ['module.exports=async function(req,res){', `// Velas de 1 h ya cerradas, con o sin salida por giro, para aconsejar en las que no son de Trading Latino.
async function lecturas(op,now){
  const mk='USDT-FUTURES',it=TL.periods[mk][1],rows=await get(\`v3/market/candles?symbol=\${op.s}USDT&category=\${mk}&interval=\${it}&limit=500\`);if(!rows)return null;
  try{return TL.series(rows,it,now).candles.filter(x=>x.end>op.t-3*H&&x.end<=now).map(x=>({t:x.end,p:x.c,ema:x.ema10,giro:x.bias===-op.d&&(x.c-x.ema10)*op.d<0}))}catch(e){return null}}
// Velas de 4 h ya cerradas, para las zonas donde el precio frenó antes. Se guardan 15 minutos.
const zonasDe=new Map();
async function velas4h(op,now){
  const k=op.s,g=zonasDe.get(k);if(g&&now-g.at<9e5)return g.v;
  const rows=await get(\`v3/market/candles?symbol=\${op.s}USDT&category=USDT-FUTURES&interval=4H&limit=500\`);if(!Array.isArray(rows))return null;
  const v=rows.map(r=>r.slice(0,5).map(Number)).filter(r=>r.every(Number.isFinite)&&r[0]+4*H<=now).sort((a,b)=>a[0]-b[0]);if(zonasDe.size>200)zonasDe.clear();zonasDe.set(k,{at:now,v});return v}
module.exports=async function(req,res){`],
    ["const [v,g,n]=await Promise.all([", "const mira=op.src==='salto'&&!op.id.startsWith('term:'),[v,g,n,l,q]=await Promise.all(["],
    ["op.src==='salto'?normal(op):0]);", "op.src==='salto'?normal(op):0,mira?lecturas(op,now):null,mira&&op.mk!=='SPOT'?velas4h(op,now):null]);"],
    ['return {id,...r,sinGiro:g===null,avisos:r.ev.map(e=>R.mensaje(op,e,r))}}));', 'const {avisos,consejo,zonas}=C.mirar(op,r,v,l,now,q);\n    return {id,...r,sinGiro:g===null||(mira&&l===null),consejo,zonas,avisos:C.limpiar(op,[...r.ev.map(e=>R.mensaje(op,e,r)),...avisos])}}));'],
  ]);
  appendFileSync('api/seguir.js', `\n${readFileSync(mio('verde-auto-api.js'), 'utf8')}`); // compras en verde para la terminal
  // Lo que se toma con «Operar en Bitget» queda solo en seguimiento.
  const NOTA = 'Al tocarlo queda en seguimiento en la app: te aviso si hay giro de salida, si conviene mantener y cuándo pasar a break even.';
  cambiar('terminal-real.js', [
    ['target="_blank" rel="noopener" data-real style=', 'target="_blank" rel="noopener" data-real data-seguir="${JSON.stringify(p).replace(/&/g,\'&amp;\').replace(/"/g,\'&quot;\').replace(/</g,\'&lt;\')}" style='],
    ['Operar en Bitget (plata real)</a>`', `Operar en Bitget (plata real)</a><p style="margin:0 0 10px;font-size:14px">${NOTA}</p>\``],
  ]);
  appendFileSync('api/seguir.js', `\n${readFileSync(mio('enlace-api.js'), 'utf8')}`); // posiciones que deja la terminal
  for (const f of ['seguir-solo.js', 'enlazar.js', 'toque.js']) appendFileSync('terminal-real.js', readFileSync(mio(f), 'utf8'));
  cambiar('latino-ui.js', [['tp:[p.target],vence:p.expires}', 'tp:[p.target],vence:p.expires,t:p.at}']]);
  cambiar('seguimiento.js', [
    ['te:o.te??null,seg:o.seg});', 'te:o.te??null,seg:o.seg,be:o.be||null,...(o.bit?{bit:true,bt:!!o.bt,ss:!!o.ss,stp:!!o.stp,sb:o.sb||null}:{})});'],
    ["vuelta:['Salir: volvió a tu entrada después de un objetivo'", "vuelta:['Salir: volvió a tu entrada'"],
    ['sinGiro:!!r.sinGiro};', 'sinGiro:!!r.sinGiro,consejo:r.consejo||null,zonas:r.zonas||null};'],
    ['if(r.fin)o.fin=r.est}', 'if(r.fin&&!o.bit)o.fin=r.est}'], // lo abierto termina cuando Bitget lo muestra cerrado
    ["vencida:['La entrada venció", "cerrada:['Cerrada en Bitget','mut'],vencida:['La entrada venció"],
    ['if(activas().length>=MAX)', "if(o.mk!=='SPOT'&&ops.some(x=>x.bit&&!x.fin&&x.s===o.s&&x.d===o.d))return 'Ya la tenés abierta en Bitget y se sigue sola.';if(activas().filter(x=>!x.bit).length>=MAX)"],
    ["body:JSON.stringify({ops:A.map(S.base)}),signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(r.status);\n      const n=S.aplicar((await r.json()).ops);", "body:JSON.stringify({ops:lote.map(S.base)}),signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(r.status);n.push(...S.aplicar((await r.json()).ops))}\n      "],
    ["try{const r=await fetch('/api/seguir',", "try{const n=[];for(let i=0;i<A.length;i+=12){const lote=A.slice(i,i+12),r=await fetch('/api/seguir',"],
    ["quitar:id=>{ops=ops.filter(o=>o.id!==id);guardar()},", "quitar:id=>{ops=ops.filter(o=>o.id!==id);guardar()},proteger:(id,t)=>{const o=ops.find(x=>x.id===id);if(o&&!o.fin){o.be=t;guardar()}},"],
    ["o.src==='tl'?'Trading Latino':'Salto de volumen'}<br>", "o.bit?'Abierta en Bitget':(o.src==='tl'?'Trading Latino':o.id.startsWith('mia:')?'Tu operación':'Salto de volumen')+(window.Enlazar?.enlazada()&&!o.fin?', sin posición en Bitget':'')}<br>"],
    ["`Entrada <b>${num(o.ent)}</b>`} · Stop", "`Entrada <b>${num(o.ent)}</b>`}${!o.fin&&r.consejo?`<br><b data-consejo style=\"color:var(--${{salir:'hot',be:'hot',mantener:'up',parcial:'hot',contra:'dn'}[r.consejo.c]||'hot'})\">${esc(r.consejo.txt)}</b><br>`:' · '}${o.fin||!r.zonas?'':Zonas(r.zonas,o.d,num,dif)}Stop"],
    ['<b style="color:var(--dn)">${num(st)}</b>', '<b style="color:var(--dn)">${o.ss&&!o.be?\'sin poner\':num(st)}</b>'],
    [':` (${dif(st)})`}<br>', ":o.ss?'':` (${dif(st)})`}<br>"],
    ['${o.tp.map((v,i)=>', "${o.stp?'Sin TP puesto':o.tp.map((v,i)=>"],
    ["${r.hechos&&o.src==='salto'&&!o.fin&&!o.id.startsWith('verde:')?", "${o.be&&!o.fin&&est!=='corre'?(o.sb?` (${dif(st)})`:' (en tu entrada)'):r.hechos&&o.src==='salto'&&!o.fin&&!/^(verde|mia):/.test(o.id)?"],
    ["${en!=null?'Corregir entrada':'Ya entré'}</button>", "${en!=null?'Corregir entrada':'Ya entré'}</button>${r.consejo&&!o.be&&(!r.hechos||/^(verde|mia):/.test(o.id)||o.src==='tl')&&r.res>0?`<button type=\"button\" data-sg=\"be\" data-id=\"${id}\">Ya pasé el stop a mi entrada</button>`:''}"],
    ["if(a==='listo')S.listo(id);", "if(a==='listo')S.listo(id);if(a==='be'){S.proteger(id,Date.now());at=0;revisar()}"],
    [":`<button type=\"button\" data-sg=\"edit\"", ":o.bit?`<a href=\"https://terminal-bitget.vercel.app/#${{be:'be',salir:'giro',parcial:'giro',contra:'giro'}[r.consejo?.c]||'entro'}=${esc(o.s)}USDT\" target=\"_blank\" rel=\"noopener\">Manejarla en Bitget</a>`:`<button type=\"button\" data-sg=\"edit\""],
    ['  function pinta(fuerza){', `  // Dónde frenó antes: del lado de la ganancia puede cortarla; del lado de la pérdida puede hacer de piso.
  const rango=x=>num(x.lo)===num(x.hi)?num(x.lo):num(x.lo)+' a '+num(x.hi);
  const Zonas=(z,d,num,dif)=>[z.favor&&\`Puede frenarse en <b>\${rango(z.favor)}</b> (\${dif(z.favor.p)}, \${z.favor.n} toques)\`,z.contra&&\`\${d>0?'Puede rebotar':'Puede girar a tu favor'} en <b>\${rango(z.contra)}</b> (\${dif(z.contra.p)}, \${z.contra.n} toques)\`].filter(Boolean).map(x=>x+'<br>').join('');
  function pinta(fuerza){`],
    ["box.hidden=!L.length;marcas();if(!L.length||", "const vacio=!L.length&&!window.Enlazar;box.hidden=vacio;marcas();if(vacio||"],
    ["o.fin==='limite'?''", "o.fin==='limite'||o.fin==='cerrada'?''"],
    ["num=v=>v==null?'—'", "SALIO=['stop','vuelta','objetivo','cierre','giro','limite','corrio','plazo'],num=v=>v==null?'—'"],
    ["[txt,c]=S.ESTADO[est]||[est,'mut']", "[txt,c]=o.bit&&!o.fin&&SALIO.includes(est)?['Por el precio ya habría salido: abrí la terminal para confirmarlo','hot']:S.ESTADO[est]||[est,'mut']"],
    ['    const html=`<ul', '    const html=`${window.Enlazar?`<p class="note">${esc(Enlazar.estado(now))}</p>${Enlazar.enlazada()?\'\':\'<button type="button" data-enlazar>Pegar el enlace</button>\'}`:\'\'}<ul'],
    ['  window.Seguimiento=S;\n', `  // Lo que se guarda desde el botón de operar o desde la terminal de la app aparece acá sin recargar.
  S.releer=()=>{S.leer();if(!box)return;alServidor();pinta(true);at=0;revisar()};
  addEventListener('storage',e=>{if(e.key===S.LS)S.releer()});addEventListener('pageshow',e=>{if(e.persisted)S.releer()});
  window.Seguimiento=S;\n`],
    ['Te aviso cuándo salir y por qué.', 'Lo que tenés abierto en Bitget aparece acá solo y sale cuando se cierra. Te aviso si hay giro de salida, si va en contra, cuándo pasar el stop a tu entrada, cuándo cerrar una parte y cuándo salir. Las zonas de freno o rebote son precios donde ya se dio vuelta antes, en velas de 4 h: no aseguran nada.'],
  ]);
  // saltos.js se carga solo en la app: el módulo va adentro para no tocar index.html.
  cambiar('saltos.js', [
    ["try{const r=await fetch('./api/saltos');if(!r.ok)throw Error(r.status);const j=await r.json();if(!Array.isArray(j.saltos))throw Error('formato');data=j;err=false;avisar();avisarCorto()}catch(e){err=true}",
      'try{if(!await SenalesYa.pedir(j=>{data=j;err=false;avisar();avisarCorto();paint()}))throw 0;err=false}catch(e){err=true}'],
  ]);
  writeFileSync('saltos.js', `${readFileSync(mio('senales-ya.js'), 'utf8')}\n${readFileSync('saltos.js', 'utf8')}`);
  // El aviso de una señal abre esa señal, no el Radar entero.
  cambiar('sw.js', [["target=u.href}catch(x){}", `target=u.href;
  const s=/^(?:Salto de volumen en |Compra en verde: |Extra, short en )([A-Z0-9]{1,20})$/.exec(e.notification.title||'');if(s)target=new URL('./terminal.html#aviso-'+s[1],self.location).href}catch(x){}`]]);
}

tramo('terminal.js', '    // En la app: el gráfico abre ya, sin esperar al radar', '  // En la app: revisa las monedas de Mis monedas', `    // En la app: abre ya con lo último guardado y se actualiza solo cuando llega la lectura nueva.
    datos={verdes:[],contra:[],planes:[],at:0};vivo=true;buscando=true;pinta();latino();
    const h=()=>location.hash.slice(1),llega=()=>{if(!h()||h()==='senales')senales();else if(h()==='historial')historial();else if(/^aviso-/.test(h())||(/^(verde|salto|short)-/.test(h())&&(!act||clave(act)!==h())))pinta()};
    const bien=await SenalesYa.pedir(j=>{datos=j;leyendo=false;error='';llega()});
    buscando=leyendo=false;if(!bien)error=datos.at?'No pude actualizar ahora: esto es lo último que leí.':'No pude leer las señales de volumen. Volvé a abrir la terminal en un minuto.';llega();
  }
  // Con la terminal a la vista se vuelve a leer cada 2 minutos y al volver desde otra app.
  async function repasar(){if(M||document.hidden||buscando||Date.now()-repaso<6e4)return;repaso=Date.now();buscando=true;try{await SenalesYa.pedir(j=>{if(j.at<=datos.at)return;datos=j;error='';const h=location.hash.slice(1);if(!h||h==='senales')senales();else if(h==='historial')historial();else if(/^aviso-/.test(h))pinta()})}finally{buscando=false}}
`);
cambiar('terminal.js', [
  ["fichas={},error='',leyendo=true;", "fichas={},error='',leyendo=true,buscando=false,repaso=Date.now(),latinas2=null,viejas='';"],
  ['if(p)out.push(p)}}catch(e){}}}));', "if(p){out.push(p);latinas=[...out];const h=location.hash.slice(1);if(!h||h==='senales')senales();else if(h===clave(p)&&!act)ticket(h)}}}catch(e){}}}));"],
  ["if(!h||h==='senales')senales();else if(h.startsWith('latino-'))ticket(h);\n  }", `if(!h||h==='senales')senales();else if(h.startsWith('latino-')&&(!act||clave(act)!==h))ticket(h);
  }
  // Cuánto queda para entrar en una señal.
  const dura=ms=>{const m=Math.ceil(ms/6e4);return m>=1440?Math.floor(m/1440)+' d '+Math.floor(m%1440/60)+' h':m>=60?Math.floor(m/60)+' h '+m%60+' min':m+' min'};
  const queda=v=>v>ahora()?\`Te quedan \${dura(v-ahora())} para entrar\`:'Ya pasó el tiempo para entrar';
  const plazo=p=>{const v=Orden.vence(p);return v>0&&v<Infinity&&estado(p)[1]==='up'?\`<span class="queda" data-vence="\${v}">\${queda(v)}</span>\`:''};
  setInterval(()=>{for(const e of V.querySelectorAll('[data-vence]'))e.textContent=queda(+e.dataset.vence)},1e4);
  // Lo que abre el aviso del celular: la señal más nueva de esa moneda.
  function aviso(s){
    const L=todas().filter(p=>p.s===s&&!p.mio).sort((a,b)=>(estado(b)[1]==='up')-(estado(a)[1]==='up')||b.t-a.t),p=L.find(p=>estado(p)[1]==='up');
    if(p||(!buscando&&!leyendo&&L[0]&&viva(L[0])))return location.replace('#'+clave(p||L[0]));
    V.innerHTML=buscando||leyendo?\`<h2>\${esc(s)}</h2><p>Buscando la señal…</p>\`:\`<h2>\${esc(s)}</h2><p>Esa señal ya no está vigente. Mirala en el <a href="#historial">Historial</a> o abrí <a href="#senales">las de ahora</a>.</p>\`;
  }
  // Historial: lo guardado en este celular sale al toque; el servidor y Trading Latino se suman cuando llegan.
  function historial(){
    const f=cfg.get().filtro||'todas',L=[...SenalesYa.historial(),...(latinas2||[])].filter(p=>f==='todas'||(f==='latino')===!!p.tl).sort((a,b)=>b.t-a.t),k=Historial.cuenta(L),ver=L.slice(0,cfg.get().cuantas||40);
    const abiertos=[...V.querySelectorAll('.hist[open]')].map(x=>x.dataset.k),dia=t=>new Date(t).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
    V.innerHTML=\`<h2>Historial de señales</h2>\${chipsFiltro(f)}<p class="n">\${k.n?\`\${k.n} terminadas: \${k.bien} en ganancia, resultado promedio \${pc(k.prom)} sin apalancamiento.\`:''} \${viejas}</p>\`
      +(ver.map(p=>{const t=Orden.tipo(p),[n,c]=Historial.estado(p,t,ahora()),q=clave(p);return \`<details class="hist" data-k="\${esc(q)}"\${abiertos.includes(q)?' open':''}><summary><b>\${esc(p.s)}</b> <span class="\${c}">\${esc(n)}</span>\${p.res!=null?\` <span class="\${p.res>0?'up':'dn'}">\${pc(p.res)}</span>\`:''}<br><span class="n">\${esc(nombre(p))}, \${dia(p.t)}</span></summary>
        <p class="n">Entrada \${num(p.en??p.ent)} · Stop \${num(p.stop)} · \${p.tp.map((v,i)=>\`TP\${i+1} \${num(v)}\${p.tps>i?' ✓':''}\`).join(' · ')}</p><div class="bt"><button data-a="ver-hist" data-k="\${esc(q)}">Ver en el gráfico</button></div></details>\`}).join('')||'<p>Todavía no hay señales guardadas.</p>')
      +(L.length>ver.length?'<div class="bt" style="margin-top:12px"><button data-a="mas-hist">Ver más</button></div>':'');
  }
  let pedido=false;
  async function abreHistorial(){
    cfg.set({...cfg.get(),cuantas:40});historial();if(pedido||M)return;pedido=true;viejas='Sumando las de los últimos días…';historial();
    const sigue=()=>{if(location.hash==='#historial')historial()};
    const [a,b]=await Promise.all([SenalesYa.traerViejas(sigue),Historial.traerLatino().then(L=>{latinas2=L;sigue();return true}).catch(()=>false)]);
    pedido=a&&b;viejas=a&&b?'':\`No pude sumar \${!a&&!b?'las de otros días':a?'las de Trading Latino':'las de volumen de otros días'} ahora.\`;sigue();
  }`],
  ['  function senales(){\n', "  const chipsFiltro=f=>`<div class=\"chips\" role=\"group\" aria-label=\"Qué señales ver\">${[['todas','Todas'],['volumen','Volumen'],['latino','Trading Latino']].map(([k,n])=>`<button data-a=\"filtro\" data-f=\"${k}\" aria-pressed=\"${f===k}\">${n}</button>`).join('')}</div>`;\n  function senales(){\n"],
  ["sort((a,b)=>(estado(a)[1]==='mut')-(estado(b)[1]==='mut'));", "sort((a,b)=>(estado(a)[1]==='mut')-(estado(b)[1]==='mut')||b.t-a.t);"],
]);
cambiar('terminal.js', [
  ["leyendo?'Leyendo las señales de tu radar, puede tardar 30 segundos…':error||`Las de tu radar, leídas a las ${hora(datos.at)}.`", "leyendo?'Leyendo las señales de tu radar, la primera vez puede tardar 30 segundos…':error||`Las de tu radar, leídas a las ${hora(datos.at)}.${buscando?' Buscando nuevas…':''}`"],
  ['<span class="n">Entrada ${num(p.ent)}</span></button>', '<span class="n">Entrada ${num(p.ent)}</span>${plazo(p)}</button>'],
  ["if(!datos||(k.startsWith('latino-')?latinoLeido==null:leyendo&&!k.startsWith('propia-')))return", "if(!p&&(!datos||(k.startsWith('latino-')?latinoLeido==null:(leyendo||buscando)&&!k.startsWith('propia-'))))return"],
  ["if(!p)return V.innerHTML='<h2>Esa señal ya no está</h2><p>Volvé a <a href=\"#senales\">Señales</a> y elegí otra.</p>';", "if(!p)return V.innerHTML='<h2>Esa señal ya no está</h2><p>Volvé a <a href=\"#senales\">Señales</a> y elegí otra, o buscala en el <a href=\"#historial\">Historial</a>.</p>';"],
  ["V.innerHTML='<p>Leyendo las reglas de Bitget para esta moneda…</p>';", "V.innerHTML=`<h2>${esc(p.s)} · ${esc(nombre(p))}</h2>${plazo(p)}<p>Leyendo el precio en Bitget…</p>`;"],
  ["'Volver al gráfico':'Ver en el gráfico'}</a></p><div id=\"r1\">", "'Volver al gráfico':'Ver en el gráfico'}</a></p>${plazo(p)}<div id=\"r1\">"],
  ["if(h==='ordenes')ordenes();", "if(!/^(verde|salto|short|latino|propia)-/.test(h))act=null;if(/^aviso-[A-Z0-9]{1,20}$/.test(h))aviso(h.slice(6));else if(h==='historial')abreHistorial();else if(h==='ordenes')ordenes();"],
  ["['ordenes','como','grafico'].includes(h)", "['ordenes','como','grafico','historial'].includes(h)"],
  ["filtro:b=>{cfg.set({...cfg.get(),filtro:b.dataset.f});senales()},", `filtro:b=>{cfg.set({...cfg.get(),filtro:b.dataset.f});location.hash==='#historial'?historial():senales()},
    'mas-hist':()=>{cfg.set({...cfg.get(),cuantas:(cfg.get().cuantas||40)+40});historial()},
    'ver-hist':b=>{const p=[...SenalesYa.historial(),...(latinas2||[])].find(x=>clave(x)===b.dataset.k);if(p){alGrafico(p);location.hash='grafico'}},`],
  ["  addEventListener('hashchange',()=>{pinta();scrollTo(0,0)});", "  addEventListener('hashchange',()=>{pinta();scrollTo(0,0)});document.addEventListener('visibilitychange',repasar);setInterval(repasar,12e4);"],
]);
cambiar('terminal.html', [
  ['grid-template-columns:repeat(4,1fr);background:var(--card)', 'grid-template-columns:repeat(5,1fr);background:var(--card)'],
  ['<a href="#senales">Señales</a><a href="#grafico">', '<a href="#senales">Señales</a><a href="#historial">Historial</a><a href="#grafico">'],
  ['<script src="orden-regla.js"></script>', '<script src="orden-regla.js"></script>\n<script src="senales-ya.js"></script>\n<script src="historial.js"></script>\n<script src="fuerza-latino.js"></script>'],
  ['footer{height:40px}\n', 'footer{height:40px}\n.queda{color:var(--hot);font-weight:600;font-size:14px}.s .queda{grid-column:1/-1;text-align:left!important}\n'],
]);

// ---- Objetivos de las señales de volumen (pedido del 30/12/2026): 1,75 y 5 veces el riesgo, y +100 % del precio, siempre de menor a mayor.
// El short en contra no cambia. Los niveles viejos quedan solo para la variante a mercado («M»), que se usa para comparar.
if (process.env.SIN_API !== '1') {
  cambiar('saltos-regla.js', [
    ['  const DIA=288;\n', "  const DIA=288;\n  // Si el stop está a más de 20 %, 5 veces el riesgo pasa el +100 %: se ordenan y los tres valen igual.\n  const OBJ={r:[1.75,5],sube:2};\n  const objetivos=(ent,stop)=>{const R=Math.max(ent-stop,ent*.003);return [...OBJ.r.map(x=>ent+R*x),ent*OBJ.sube].sort((a,b)=>a-b)};\n"],
    ['Objetivos: el máximo, 127,2 % y 161,8 %, un tercio en cada uno.', 'Objetivos: los de OBJ, un tercio en cada uno.'],
    ['const PLAN={v:1,', 'const PLAN={v:4,'],
    ['ent:.382,sl:1.05,tp:[0,-.272,-.618],', 'ent:.382,sl:1.05,'],
    ["tp=(ent==='M'?[-.272,-.618,-1]:PLAN.tp).map(lev);", "tp=ent==='M'?[-.272,-.618,-1].map(lev):objetivos(lim,stop).map(rd);"],
    ['  // Objetivos: el máximo de la vela del salto, +30 % y +100 % de la entrada, en partes iguales y de menor a mayor.', '  // Objetivos: los de OBJ, en partes iguales y de menor a mayor.'],
    ['  // Medido en 1.528 operaciones de 2020 a 2026:', '  // Medido con los objetivos anteriores (máximo de la vela, +30 % y +100 %) en 1.528 operaciones de 2020 a 2026:'],
    ['const VERDE={v:3,ent:.382,min:576,sl:.998,tp:[1.3,2],', 'const VERDE={v:5,ent:.382,min:576,sl:.998,'],
    ['tp=[...(d.h[i]>ent*1.003?[d.h[i]]:[]),...VERDE.tp.map(f=>ent*f)].map(rd).sort((a,b)=>a-b);', 'tp=objetivos(ent,stop).map(rd);'],
    ['return {DIA,MIN_X,', 'return {OBJ,objetivos,DIA,MIN_X,'],
  ]);
  const OBJETIVOS = 'TP1 a 1,75 veces lo que arriesgás hasta el stop, TP2 a 5 veces y TP3 cuando la moneda sube 100 %. Un tercio en cada uno.';
  cambiar('saltos.js', [
    ['y objetivos en el máximo de la vela, 30 % y 100 %.', 'y objetivos en 1,75 y 5 veces el riesgo y en +100 %, de menor a mayor.'],
    ['el máximo de la vela del salto, 30 % y 100 % arriba de la entrada, un tercio en cada uno. Si el máximo ya quedó atrás, son dos mitades.', `${OBJETIVOS} Si el stop está a más de 20 %, el 5 a 1 queda arriba del +100 % y se cobra último.`],
    ['<p><b>Medido en futuros de Binance, 2020 a 2026:</b> 1.528 operaciones', '<p><b>Medido con los objetivos anteriores (máximo de la vela, 30 % y 100 %) en futuros de Binance, 2020 a 2026. Con los de ahora todavía no hay medición:</b> 1.528 operaciones'],
    ['TP1 en el máximo, TP2 en 127,2 % y TP3 en 161,8 %. Un tercio en cada uno.', OBJETIVOS],
    ['<p><b>Medido en 28 días (hasta el 26/12/2026):</b> 220', '<p><b>Medido con los objetivos anteriores (máximo, 127,2 % y 161,8 %) en 28 días, hasta el 26/12/2026. Con los de ahora todavía no hay medición:</b> 220'],
    ['4.860 operaciones con el mismo plan,', '4.860 operaciones con esos mismos objetivos anteriores,'],
  ]);
  cambiar('seguimiento.js', [['En 3 años medidos rindió igual', 'En 3 años medidos, con los objetivos anteriores, rindió igual']]);
}
cambiar('terminal.js', [['tp:p.tp,vence:Orden.vence(p)})', "tp:p.tp,vence:Orden.vence(p),t:p.t,...(p.tl&&{mk:p.marco==='1 día/4 h'?'SPOT':'USDT-FUTURES'})})"]]);
cambiar('terminal.js', [
  ['Este plan rindió poco cuando lo medí: +1,2 %', 'Con los objetivos de ahora no hay medición. Con los anteriores rindió poco: +1,2 %'],
  ['Este plan de compra perdió 0,5 % promedio por operación en 3 años de prueba.', 'Con los objetivos de ahora no hay medición. Con los anteriores perdió 0,5 % promedio por operación en 3 años de prueba.'],
]);

// ---- Fuera lo que quedó viejo: las órdenes simuladas (ahora se opera en Bitget) y el interruptor de un aviso que el servidor ya no manda.
cambiar('terminal.js', [
  ['// Pantalla de la terminal. Versión de prueba: todo lo que «se manda» va al Bitget de mentira, en memoria.', '// Señales, historial y gráfico. No manda órdenes: para operar abre la terminal de Bitget.'],
  [",ords=LS('terminal.prueba.ordenes',{}),falso=LS('terminal.prueba.bitget',{ord:{},est:[]});", ";try{localStorage.removeItem('terminal.prueba.ordenes');localStorage.removeItem('terminal.prueba.bitget')}catch(e){}"],
  ['  const bg=BitgetMentira.crear(falso.get(),falso.set),mesa=Orden.mesa({enviar:bg.enviar,leer:()=>ords.get(),guardar:ords.set});\n', ''],
  ["const ya=ords.get()[Orden.id(p,'e')],r1=", 'const r1='],
  ["return r2.innerHTML=cart+'<button class=\"p\" disabled>Revisar orden</button>'}", 'return r2.innerHTML=cart}'],
  ["      ${ya?'<p class=\"av\">Ya mandaste una orden con esta señal. Está en <a href=\"#ordenes\">Órdenes</a>.</p>':''}\n", ''],
  ["<button class=\"p\" data-a=\"revisar\" ${o.ok&&!ya?'':'disabled'}>Probar con la orden simulada</button>\n", '\n'],
  ["['ordenes','como','grafico','historial']", "['como','grafico','historial']"],
  ["else if(h==='ordenes')ordenes();", ''],
  ["armar:()=>{let d=posicion();const s=par().slice(0,-4);if(ords.get()[Orden.id({s,mio:1,t:d.t},'e')]){cambiaPos(()=>({t:Date.now()}));d=posicion()}\n", 'armar:()=>{const d=posicion(),s=par().slice(0,-4);\n'],
  ["const k=b.closest('article')?.dataset.k;await A[b.dataset.a](b,k);if(k||b.dataset.a==='borrar')ordenes()});", 'await A[b.dataset.a](b)});'],
]);
tramo('terminal.js', '  function dialogo(){', '  // ---- Gráfico para operar por cuenta propia', '');
tramo('terminal.js', '    lineas:s=>Object.values(ords.get())', '    alLado:x=>', '    lineas:()=>[],\n');
tramo('terminal.js', "    revisar:dialogo,'cerrar-d'", "  };\n  document.addEventListener('click',async e=>", '');
tramo('orden-regla.js', '  // Pedidos tal como los describe la documentación v3', '  return {LEV,TOPE,VALE,', '');
cambiar('orden-regla.js', [['margenPara,id,pedidos,mesa}', 'margenPara,id}']]);

cambiar('terminal.html', [
  ['<div class="top">Órdenes simuladas: no manda nada a Bitget ni toca tu plata</div>\n', ''],
  ['<h1>Terminal</h1>', '<h1>Gráficos y señales</h1>'],
  ['<a href="#ordenes">Órdenes</a>', ''],
  ['grid-template-columns:repeat(5,1fr)', 'grid-template-columns:repeat(4,1fr)'],
  ['<script src="bitget-mentira.js"></script>\n', ''],
  ['<h2>Así sería con plata real</h2>\n<p>Tocás el aviso, revisás la orden y la confirmás vos. La terminal nunca manda nada sola.</p>', '<h2>Cómo se usa</h2>\n<p>Acá ves las señales y el gráfico. Las órdenes se mandan desde la terminal de Bitget.</p>'],
]);
tramo('terminal.html', '<details open><summary>Pasos de una orden</summary>', '<details><summary>Operar por tu cuenta</summary>', `<details open><summary>De la señal a la orden</summary><ol>
<li>Tocá el aviso o la señal y mirá la entrada, el stop y los TP.</li>
<li>Tocá <b>Abrir ahora con plata real</b>: la orden sale en ese toque, arriesgando el 1 % de tu cuenta. Si la terminal está bloqueada, te pide la huella. Con <b>Revisarla antes</b> queda cargada y la confirmás ahí.</li>
<li>Para eso las dos apps tienen que estar enlazadas: se hace una sola vez, desde Cuenta en la terminal.</li>
<li>Los TP, el break even y el cierre se manejan en la terminal.</li></ol></details>
`);
tramo('terminal.html', '<details><summary>Si algo falla</summary>', '<p class="n">Datos de la documentación de Bitget', '');
cambiar('terminal.html', [['<p class="n">Datos de la documentación de Bitget y de pruebas sin clave, 28 de diciembre de 2026. Gráfico hecho', '<p class="n">Gráfico hecho']]);

if (process.env.SIN_API !== '1') {
  rmSync('bitget-mentira.js');
  cambiar('terminal-enlace.js', [['Terminal, con órdenes simuladas', 'Gráficos y señales'], ["textContent='Armar orden'", "textContent='Ver y operar'"]]);
  // El elemento queda escondido porque monedas-ui.js lo lee.
  tramo('index.html', '<label class="mn-sw"><input type="checkbox" id="mnFlujo"', '<p class="note">Lectura para la próxima hora en 5 niveles.', '<input type="checkbox" id="mnFlujo" hidden>\n      ');
  tramo('index.html', 'Con «Activar avisos» prendido, el servidor te avisa aunque la app esté cerrada: si la lectura es fuerte,', '<p class="note">Una hora es muy poco tiempo:', 'Con «Activar avisos» prendido, el servidor te avisa aunque la app esté cerrada si Trading Latino da la salida en la posición que marcaste y cuando el precio llega a las zonas de Fibonacci. Los saltos de volumen se avisan desde Radar.</p>\n      ');
}

// Fuerza de cada señal de Trading Latino (fuerza-latino.js).
cambiar('terminal.js', [
  ["const deLatino=(s,m,c)=>", "const deLatino=(s,m,c,fz)=>"],
  ["entro:c.filled||0,frena:!!c.blocked,p:c.price}", "entro:c.filled||0,frena:!!c.blocked,p:c.price,fz}"],
  ["const p=deLatino(s,m,TradingLatino.analyze(await r.json(),m).current);", "const j=await r.json(),c=TradingLatino.analyze(j,m).current,p=deLatino(s,m,c,m==='SPOT'||!c?.entry?null:FuerzaLatino.medir(c,TradingLatino.series(j.major,'4H',Date.now()).candles,await(btc??=velasBtc())));"],
  ["  async function latino(){\n", `  const velasBtc=()=>fetch('./api/latino?symbol=BTCUSDT&market=USDT-FUTURES').then(r=>r.ok?r.json():null).then(j=>j&&TradingLatino.series(j.major,'4H',Date.now()).candles).catch(()=>null);
  const fuerza=p=>{const x=p.tl&&FuerzaLatino.NIVEL[p.fz];return x?\`<span class="fz \${x.c}"><b>\${x.n}</b>: \${x.de100} de cada 100 llegaron al objetivo</span>\`:p.tl?\`<span class="n">Fuerza \${p.marco==='1 día/4 h'?'sin medir en 1 día/4 h':'sin datos ahora'}</span>\`:''};
  async function latino(){
    let btc=null;
`],
  ['<span class="n">Entrada ${num(p.ent)}</span>${plazo(p)}</button>', '<span class="n">Entrada ${num(p.ent)}</span>${fuerza(p)}${plazo(p)}</button>'],
  ['${plazo(p)}<div id="r1"></div>', '${p.tl?`<p class="fzt">${fuerza(p)}</p>`:""}${plazo(p)}<div id="r1"></div>'],
  ["${p.tl?' El modelo también sale si gira el impulso, y eso lo cerrás vos.':''}", "${p.tl?`${FuerzaLatino.NIVEL[p.fz]?` En los últimos 90 días, las de esta fuerza ${FuerzaLatino.NIVEL[p.fz].r}, contando comisiones.`:''} El modelo también sale si gira el impulso, y eso lo cerrás vos.`:''}"],
]);
cambiar('terminal.html', [['.up{color:var(--up)}', '.fz{display:block;grid-column:1/-1;font-size:15px}.fz b{font-size:inherit}.fzt{margin:8px 0}.up{color:var(--up)}']]);

// ---- Señales de velas diarias (Ruptura de 20 días y Retroceso a la EMA 50) y Spot x10, con filtro propio (otras-senales.js).
cambiar('orden-regla.js', [
  ["const tipo=p=>p.mio?", "const tipo=p=>p.es?p.es:p.mio?"],
  ["p.tl?p.vence:", "p.tl||p.es?p.vence:"],
  ["latino:'l',propia:'p'}", "latino:'l',propia:'p',ruptura:'r',ema50:'e'}"],
]);
{
  const t = readFileSync('terminal.js', 'utf8'), viejo = '/^(verde|salto|short|latino|propia)-/';
  if (t.split(viejo).length !== 3) throw new Error('terminal.js: cambiaron los tipos de señal');
  writeFileSync('terminal.js', t.replaceAll(viejo, '/^(verde|salto|short|latino|propia|ruptura|ema50)-/'));
}
tramo('terminal.js', '  const chipsFiltro=f=>', '  function senales(){', `  const chipsFiltro=(f,spot)=>\`<div class="chips" role="group" aria-label="Qué señales ver">\${[['todas','Todas'],['volumen','Volumen'],['latino','Trading Latino'],['diarias','Diarias'],...(spot?[['spot','Spot x10']]:[])].map(([k,n])=>\`<button data-a="filtro" data-f="\${k}" aria-pressed="\${f===k}">\${n}</button>\`).join('')}</div>\`;
  const pasa=(f,p)=>f==='todas'||f===(p.tl?'latino':p.es?'diarias':'volumen');
  let pidiendo=false;
  // Compras en spot: van aparte porque no tienen stop ni se operan desde la terminal de futuros.
  function spot(){
    V.innerHTML='<h2>Elegí una señal</h2>'+chipsFiltro('spot',1)+OtrasSenales.spot();
    if(!OtrasSenales.leidoSpot()&&!pidiendo&&!M){pidiendo=true;OtrasSenales.pedirSpot(()=>{pidiendo=false;const h=location.hash.slice(1);if((!h||h==='senales')&&cfg.get().filtro==='spot')V.innerHTML='<h2>Elegí una señal</h2>'+chipsFiltro('spot',1)+OtrasSenales.spot()})}
  }
  // Las de velas diarias cambian una vez por día, al cierre de las 21 h.
  let diariasAt=0;
  function diarias(){if(M||Date.now()-diariasAt<6e5)return;diariasAt=Date.now();return OtrasSenales.pedir(()=>{const h=location.hash.slice(1);if(!h||h==='senales')senales();else if(h==='historial')historial();else if(/^(ruptura|ema50)-/.test(h)&&(!act||clave(act)!==h))ticket(h)})}
`);
cambiar('terminal.js', [
  ["const f=cfg.get().filtro||'todas',L=[...SenalesYa.historial(),...(latinas2||[])].filter(p=>f==='todas'||(f==='latino')===!!p.tl)", "const g=cfg.get().filtro||'todas',f=g==='spot'?'todas':g,L=cerradas().filter(p=>pasa(f,p))"],
  ["const f=cfg.get().filtro||'todas',L=todas().filter(p=>viva(p)&&!p.mio&&(f==='todas'||(f==='latino')===!!p.tl))", "const f=cfg.get().filtro||'todas';if(f==='spot')return spot();const L=todas().filter(p=>viva(p)&&!p.mio&&pasa(f,p))"],
  [`<h2>Elegí una señal</h2><div class="chips" role="group" aria-label="Qué señales ver">\${[['todas','Todas'],['volumen','Volumen'],['latino','Trading Latino']].map(([k,n])=>\`<button data-a="filtro" data-f="\${k}" aria-pressed="\${f===k}">\${n}</button>\`).join('')}</div>`, '<h2>Elegí una señal</h2>${chipsFiltro(f,1)}'],
  ["...latinas,...Object.values(propias.get())]", "...latinas,...OtrasSenales.vigentes(),...Object.values(propias.get())],cerradas=()=>[...SenalesYa.historial(),...(latinas2||[]),...OtrasSenales.cerradas()]"],
  ["m<60?`hace ${m} min`:", "m>2880?`hace ${Math.floor(m/1440)} días`:m<60?`hace ${m} min`:"],
  ["propia:'Tu operación'};", "propia:'Tu operación',...OtrasSenales.NOMBRE};"],
  [":p.mio?`Tu ${p.d>0?'long':'short'}`:", ":p.es?`${TIPO[p.es]}, ${p.d>0?'long':'short'}`:p.mio?`Tu ${p.d>0?'long':'short'}`:"],
  ["(k.startsWith('latino-')?latinoLeido==null:", "(k.startsWith('latino-')?latinoLeido==null:/^(ruptura|ema50)-/.test(k)?!OtrasSenales.listo():"],
  ["Historial.deMoneda([...SenalesYa.historial(),...(latinas2||[])],", "Historial.deMoneda(cerradas(),"],
  ["Promise.all([SenalesYa.traerViejas(()=>{}),latinas2?0:", "Promise.all([SenalesYa.traerViejas(()=>{}),OtrasSenales.listo()?0:OtrasSenales.pedir(),latinas2?0:"],
  ["const p=[...SenalesYa.historial(),...(latinas2||[])].find(", "const p=cerradas().find("],
  ["buscando=true;pinta();latino();\n", "buscando=true;pinta();latino();diarias();\n"],
  ["if(M||document.hidden||buscando||", "if(!document.hidden)diarias();if(M||document.hidden||buscando||"],
  ["p.tl&&p.marco==='1 día/4 h'?'4H':", "p.es?'1D':p.tl&&p.marco==='1 día/4 h'?'4H':"],
  ["Es tu idea: no hay medición detrás.`}[", "Es tu idea: no hay medición detrás.`,...(p.es&&{[p.es]:OtrasSenales.nota(p.es)+` Si en ${p.max} días no tocó ni el stop ni el TP, la estrategia la cierra, y eso lo hacés vos.`})}["],
]);
cambiar('terminal.html', [
  ['<script src="fuerza-latino.js"></script>', '<script src="fuerza-latino.js"></script>\n<script src="otras-senales.js"></script>'],
  ['<details><summary>Trading Latino</summary>', `<details><summary>Diarias y Spot x10</summary><ul>
<li><b>Diarias:</b> Ruptura de 20 días y Retroceso a la EMA 50, en BTC, ETH, SOL, XRP, BNB, DOGE, ADA y LINK. Salen al cierre de las 21 h y la entrada vale 12 horas.</li>
<li><b>Historial:</b> las cerradas salen de una simulación con precios reales, no de operaciones tuyas.</li>
<li><b>Spot x10:</b> compras sin apalancamiento para guardar hasta 2 años. Se hacen en Bitget spot, no desde la terminal.</li></ul></details>
<details><summary>Trading Latino</summary>`],
  ['.fz{display:block;', '.sp{padding:12px 16px}.sp p{margin:0 0 4px}.sp a{display:inline-flex;align-items:center;min-height:44px}.fz{display:block;'],
]);
