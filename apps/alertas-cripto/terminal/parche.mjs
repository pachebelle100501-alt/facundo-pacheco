// Pone en la app de alertas el mismo gráfico que usa la terminal. Corre al publicar, antes de build.mjs, sobre los archivos ya publicados.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { aplicarComun, cambiar, ESTILO } from '../../grafico-comun/parche-comun.mjs';

aplicarComun('.');
copyFileSync(new URL('./puente.js', import.meta.url), 'puente.js');

/** Cambia un tramo entero, desde un texto hasta antes de otro. Los dos tienen que aparecer una sola vez. */
function tramo(archivo, desde, hasta, nuevo) {
  const texto = readFileSync(archivo, 'utf8');
  const [a, b] = [desde, hasta].map((t) => { if (texto.split(t).length !== 2) throw new Error(`${archivo}: no encontré una sola vez: ${t.slice(0, 60)}`); return texto.indexOf(t); });
  if (b <= a) throw new Error(`${archivo}: tramo al revés: ${desde.slice(0, 60)}`);
  writeFileSync(archivo, texto.slice(0, a) + nuevo + texto.slice(b));
}

tramo('terminal.js', '  // ---- Gráfico para operar por cuenta propia', '  // Datos de la operación dibujada.', `  // ---- Gráfico para operar por cuenta propia: el mismo módulo que usa la terminal real (vista-grafico.js)
  let comun=null,gr=null,vista={};
  const par=()=>cfg.get().par||'BTCUSDT',marco=()=>cfg.get().tf||'1H';
  const lista=()=>dibs.get()[par()]||[],ponLista=L=>dibs.set({...dibs.get(),[par()]:L}),posicion=()=>lista().find(d=>d.tipo==='pos');
  const sinPos=L=>L.filter(d=>d.tipo!=='pos'),ponPos=d=>{ponLista([...sinPos(lista()),...(d?[d]:[])]);panel()};
  // La operación vive en la misma lista que los dibujos; el gráfico compartido la recibe aparte.
  const abrirComun=()=>comun??=import('./puente.js').then(m=>m.crear({mercado:vista.mercado,
    dibujos:{leer:()=>Object.fromEntries(Object.entries(dibs.get()).map(([k,L])=>[k,sinPos(L)])),guardar:T=>{const v=dibs.get();dibs.set({...v,...Object.fromEntries(Object.entries(T).map(([k,L])=>[k,[...L,...(v[k]||[]).filter(d=>d.tipo==='pos')]]))})}},
    ajustes:{leer:()=>{const c=cfg.get(),o={};if(c.tf)o.marco=c.tf;if(c.ind)o.ind=c.ind;if(c.niveles)o.niveles=c.niveles;o.iman=!!c.iman;return o},guardar:({marco:tf,...x})=>cfg.set({...cfg.get(),...x,...(tf&&{tf})})},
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
      const c=V.querySelector('#cg');if(!c)return;gr=g;c.replaceWith(g.caja);vista.f=null;await g.ver(par())}
    catch(e){const c=V.querySelector('#cg');if(c)c.innerHTML='<p class="av">No pude abrir el gráfico. Volvé a entrar en un minuto.</p>'}
  }
`);
cambiar('terminal.js', [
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
  ['<li><b>Dibujos:</b> quedan guardados por moneda en este celular.</li></ul>', `<li><b>Editar:</b> tocá un dibujo y abajo cambiás precios, color y, en Fibonacci, los niveles (por ejemplo 0,88).</li>
<li><b>Alerta:</b> arrastrá el punto amarillo hasta el precio. Suena una vez.</li>
<li><b>Dibujos:</b> quedan guardados por moneda en este celular.</li></ul>`],
]);
