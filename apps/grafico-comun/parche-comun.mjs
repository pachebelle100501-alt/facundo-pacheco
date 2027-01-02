// Lo que comparten los parches de la terminal y de la app de alertas. Corre al publicar, sobre los archivos ya publicados.
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

/** Cada texto tiene que aparecer una sola vez: si algo no coincide, la publicación se corta y queda la versión anterior. */
export function cambiar(archivo, cambios) {
  let texto = readFileSync(archivo, 'utf8');
  for (const [antes, despues] of cambios) {
    const partes = texto.split(antes);
    if (partes.length !== 2) throw new Error(`${archivo}: esperaba una vez y encontré ${partes.length - 1}: ${antes.slice(0, 60)}`);
    texto = partes.join(despues);
  }
  writeFileSync(archivo, texto);
  console.log(`${archivo}: ${cambios.length} cambios`);
}

export function aplicarComun(carpeta) {
  cambiar(`${carpeta}/mercado.js`, [
    ['cantidad, sigue = () => true) {\n  const fin = Math.floor(horaBitget() / pasoMs)', 'cantidad, sigue = () => true, antesDe = null) {\n  const fin = Math.floor((antesDe ?? horaBitget()) / pasoMs)'],
    ['const INTENTOS = 4;\n', 'const INTENTOS = 3;\nconst INTENTOS_FONDO = 2;\n'],
    ['// Van de a uno y con pausa: Bitget corta si llegan muchos pedidos juntos.', '// Van pocos a la vez y espaciados: Bitget corta si llegan muchos juntos. Lo de fondo espera a lo que se está mirando.'],
    ['let cola = Promise.resolve();\n', ''],
    // Un corte de red o una respuesta que tarda no puede dejar el gráfico vacío: se vuelve a pedir. Son solo lecturas.
    ['async function pedirAhora(recurso, parametros) {', 'async function pedirAhora(recurso, parametros, intentos = INTENTOS) {'],
    [`    const respuesta = await fetch(\`\${BASE}\${recurso}?\${new URLSearchParams({ category: 'USDT-FUTURES', ...parametros })}\`, { signal: AbortSignal.timeout(10000) });
    if (respuesta.status === 429 && intento < INTENTOS) {
      await esperar(1000 * intento);
      continue;
    }
    const json = await respuesta.json();
`, `    let json;
    try {
      const respuesta = await fetch(\`\${BASE}\${recurso}?\${new URLSearchParams({ category: 'USDT-FUTURES', ...parametros })}\`, { signal: AbortSignal.timeout(8000) });
      if (respuesta.status === 429 || respuesta.status >= 500) throw new Error(\`Bitget no respondió (\${respuesta.status})\`);
      json = await respuesta.json();
    } catch (error) {
      if (intento >= intentos) throw error;
      await esperar(700 * intento);
      continue;
    }
`],
    [`export function mercado(recurso, parametros = {}) {
  const turno = cola.then(() => pedirAhora(recurso, parametros));
  cola = turno.catch(() => {}).then(() => esperar(PAUSA_MS));
  return turno;
}
`, `const JUNTOS = 4;
const JUNTOS_FONDO = 2; // siempre queda lugar para lo que se está mirando
const ENTRE_INICIOS_MS = 80;
const esperan = [];
const esperanFondo = [];
let yendo = 0;
let ultimoInicio = 0;
let despertador = null;
function despachar() {
  if (despertador || yendo >= JUNTOS || !(esperan.length || (esperanFondo.length && yendo < JUNTOS_FONDO))) return;
  const falta = ultimoInicio + ENTRE_INICIOS_MS - Date.now();
  if (falta > 0 && falta <= ENTRE_INICIOS_MS) { despertador = setTimeout(() => { despertador = null; despachar(); }, falta); return; }
  const x = esperan.shift() || esperanFondo.shift();
  yendo++;
  ultimoInicio = Date.now();
  pedirAhora(x.recurso, x.parametros, x.fondo ? INTENTOS_FONDO : INTENTOS).then(x.listo, x.falla).finally(() => { yendo--; despachar(); });
  despachar();
}
/** fondo: lo que nadie está esperando en pantalla (divergencias, niveles, alertas de otras monedas). */
export function mercado(recurso, parametros = {}, { fondo = false } = {}) {
  return new Promise((listo, falla) => { (fondo ? esperanFondo : esperan).push({ recurso, parametros, fondo, listo, falla }); despachar(); });
}
`],
  ]);
  cambiar(`${carpeta}/grafico.js`, [
    ["{'15m':9e5,'1H':36e5,'4H':144e5,'1D':864e5}", "{'1m':6e4,'3m':18e4,'5m':3e5,'15m':9e5,'1H':36e5,'4H':144e5,'1D':864e5,'1W':6048e5}"],
    ['.618,.786,1,', '.618,.786,.88,1,'],
    ["['short','Short'],", "['short','Short'],['alerta','Alerta'],"],
    ['return divs.map(({s,a,b})=>lin', 'const r=ch.getVisibleRange();return divs.filter(({a,b})=>b>=r.from&&a<=r.to).map(({s,a,b})=>lin'],
    ['datos(v,{paso,pasoP,decP}){', `datos(v,{paso,pasoP,decP,alPedir}){
        // KLineChart pide más cuando se llega al borde izquierdo ('forward'). Hacia la derecha no hay nada que traer.
        ch.setLoadDataCallback(async({type,callback})=>{const t=type==='forward'&&alPedir?await alPedir():{velas:[],hay:false};if(!vivo)return;callback(t.velas,t.hay);L=ch.getDataList();ult=''});
        `],
    // Alerta: una línea horizontal que nace un poco arriba del precio, para que no suene al ponerla.
    ["if(tipo==='horizontal')return", "if(tipo==='alerta')return {...o,p:[{t:T(.5),v:px+r*.12}]};\n    if(tipo==='horizontal')return"],
    ["if(d.tipo==='horizontal'){g=", "if(d.tipo==='alerta'){const z=d.f?c('mut'):c('hot');g=lin(0,a[1],w,a[1],z,'stroke-dasharray=\"2 4\"')+tx(6,a[1]-6,(d.f?'Ya sonó ':'Alerta ')+num(d.p[0].v),z)}\n        else if(d.tipo==='horizontal'){g="],
    // Color propio. El elegido se nota en los puntos, así se ve el color mientras se cambia.
    ["k=on?'#ffd479':'#8fc3ff',H=[]", "k=d.tipo==='alerta'?c('hot'):d.c||'#8fc3ff',H=[]"],
    ['g=rec(...a,...b,\'#8fc3ff22\')', "g=rec(...a,...b,k+'22')"],
    ['fill="#8fc3ff1a"', 'fill="${k}1a"'],
    ['fill="#0f1714" stroke="${col}" stroke-width="2.4"/></g>`', 'fill="${on?\'#ffd479\':\'#0f1714\'}" stroke="${col}" stroke-width="2.4"/></g>`'],
    // Niveles de Fibonacci propios de cada dibujo.
    ['g=rec(xi,y(.618),w,y(.786),\'#ffd47922\')', "const N=d.n||FIB;g=(N.includes(.618)&&N.includes(.786)?rec(xi,y(.618),w,y(.786),'#ffd47922'):'')"],
    ['for(const r of FIB){const yy', 'for(const r of N){const yy'],
    ['String(+(r*100).toFixed(1))', 'String(+(r*100).toFixed(2))'],
    // Líneas de una operación abierta: las que traen id se agarran y se deslizan. Al soltar decide quien usa el gráfico.
    ['function montar(cont,{num,dibujos,alCambiar,alElegir}){', 'function montar(cont,{num,dibujos,alCambiar,alElegir,alSoltarLinea}){'],
    ["fijas=[],ult=''", "fijas=[],linea=null,capa=null,ult=''"],
    [`fijas.map(f=>{const y=Y(f.v);rot.push({y,x:b.width-8,n:f.n,c:f.c,m:'text-anchor="end"'});return lin(0,y,b.width,y,f.c,'stroke-dasharray="7 4"')}).join('')+dibujos().map(d=>forma(d,b.width,b.height)).join('');`,
     `fijas.map(f=>{const on=linea&&linea.id===f.id,v=on?linea.v:f.v,y=Y(v);rot.push({y,x:b.width-8,n:f.texto?f.texto(v):f.n,c:f.c,m:'text-anchor="end"',f:f.id});return lin(0,y,b.width,y,f.c,on?'':'stroke-dasharray="7 4"')}).join('')+dibujos().map(d=>forma(d,b.width,b.height)).join('')
        +fijas.map(f=>{if(!f.id)return '';const on=linea&&linea.id===f.id,y=Y(on?linea.v:f.v);return \`<g data-f="\${esc(f.id)}" class="as"><rect x="0" y="\${y-20}" width="52" height="40" fill="transparent"/><rect x="8" y="\${y-10}" width="30" height="20" rx="6" fill="\${on?f.c:c('bg')}" stroke="\${f.c}" stroke-width="2"/><path d="M17 \${y-3}h12M17 \${y+3}h12" stroke="\${on?c('bg'):f.c}" stroke-width="2"/></g>\`}).join('');`],
    [":t});\n      if(h===ult)return;", ":q.f?`<g data-f=\"${esc(q.f)}\" class=\"as\">${t}</g>`:t});\n      if(h===ult)return;"],
    ["svg.addEventListener('pointerdown',e=>{const g=e.target.closest('.as');if(!g||arr)return;e.preventDefault();",
     `// Entre dos líneas pegadas agarra la más cercana al dedo. Si la línea está fuera de la vista, salta al dedo.
    const agarrar=(e,g)=>{const y=pos(e).y,alto=ch.getSize('candle_pane','main').height;let f=fijas.find(x=>x.id===g.dataset.f);if(!f||linea)return;
      if(e.target.closest('rect'))for(const x of fijas)if(x.id&&Math.abs(Y(x.v)-y)<Math.abs(Y(f.v)-y))f=x;
      const l=Y(f.v);linea={id:f.id,f,v:f.v,y,dy:l<0||l>alto?0:l-y,dedo:e.pointerId,movio:false};svg.setPointerCapture(e.pointerId)};
    svg.addEventListener('pointermove',e=>{const a=linea;if(!a||a.dedo!==e.pointerId)return;const y=pos(e).y;if(!a.movio&&Math.abs(y-a.y)<5)return;
      a.movio=true;const v=Math.round(W(y+a.dy)/tick)*tick;if(v>0)a.v=+v.toFixed(dec)});
    const soltar=async(e,vale)=>{const a=linea;if(!a||a.dedo!==e.pointerId)return;a.dedo=null;
      try{if(vale&&a.movio&&a.v!==a.f.v)await alSoltarLinea?.(a.f,a.v)}finally{if(linea===a)linea=null}};
    svg.addEventListener('pointerup',e=>soltar(e,true));svg.addEventListener('pointercancel',e=>soltar(e,false));
    svg.addEventListener('pointerdown',e=>{const g=e.target.closest('.as');if(!g||arr)return;e.preventDefault();if(g.dataset.f)return agarrar(e,g);`],
  ]);
  // Long y short: el riesgo-beneficio va al lado de la entrada. Con varios TP, cada uno cierra una parte igual.
  cambiar(`${carpeta}/grafico.js`, [
    ["${id==='e'?'':' '+pc(v,d.ent)}", "${id==='e'?ratioDe(d):' '+pc(v,d.ent)}"],
    ['    function forma(d,w,h){', `    const ratioDe=d=>{const r=d.tp.reduce((a,v)=>a+Math.abs(v-d.ent),0)/d.tp.length/Math.abs(d.ent-d.stop);return Number.isFinite(r)?' · 1 a '+r.toLocaleString('es-AR',{maximumFractionDigits:2}):''};
    function forma(d,w,h){`],
  ]);
  // Capa de niveles y Smart Money (niveles.js), detrás de los dibujos.
  cambiar(`${carpeta}/grafico.js`, [
    ['let h=marcas()+', "let h=(capa?capa({L,X,Y,w:b.width,h:b.height,r:ch.getVisibleRange(),rot}):'')+marcas()+"],
    ['elegir:id=>{sel=id},', 'capa:f=>{capa=f},elegir:id=>{sel=id},'],
  ]);
  // Menos trabajo por cuadro: se pinta solo si cambió algo de lo que se ve, y las cuentas de pantalla se hacen una vez por cuadro.
  cambiar(`${carpeta}/grafico.js`, [
    ['const X=t=>x0()+(t-L[0].timestamp)/step*bs(),Y=v=>ch.convertToPixel({dataIndex:0,value:v},F).y;',
     'let M=null,firma="",aLaVista=true;const X=t=>M?M.x+(t-L[0].timestamp)/step*M.b:x0()+(t-L[0].timestamp)/step*bs(),Y=v=>M?Math.round((v-M.a)/M.k):ch.convertToPixel({dataIndex:0,value:v},F).y;'],
    // Quieto mira 8 veces por segundo; con el dedo encima o algo cambiando, en cada cuadro.
    ['requestAnimationFrame(pinta);if(!L.length)return;', 'if(performance.now()<activo)turnoP=requestAnimationFrame(pinta);else turnoP=setTimeout(pinta,120);if(!L.length)return;'],
    ["if(!b)return;\n      rot=[];let h=(capa?capa({L,X,Y,w:b.width,h:b.height,r:ch.getVisibleRange(),rot}):'')+",
     `if(!b||!aLaVista)return;
      const u=L.at(-1),D=dibujos(),a=W(0),k=(W(b.height)-a)/b.height,x=x0(),e=bs();
      const nueva=[x,e,a,k,b.width,b.height,L.length,L[0].timestamp,u.timestamp,u.high,u.low,u.close,sel,!!paneles.RSI,linea?linea.id+linea.v:'',JSON.stringify(D)].join();
      if(ult&&nueva===firma&&fijas===pintadas.fijas&&capa===pintadas.capa)return;
      firma=nueva;activo=performance.now()+600;pintadas={fijas,capa};M=k?{x,b:e,a,k}:null;try{trazar(b,D)}finally{M=null}
    }
    let pintadas={},op=[],puntos=[],activo=0,turnoP=0;
    const despertar=()=>{const dormia=performance.now()>=activo;activo=performance.now()+600;if(dormia&&vivo){clearTimeout(turnoP);cancelAnimationFrame(turnoP);turnoP=requestAnimationFrame(pinta)}};
    for(const t of ['pointerdown','pointermove','touchmove','wheel'])cont.addEventListener(t,despertar,{capture:true,passive:true});
    // Ancho de un texto, medido una sola vez.
    const regla=document.createElement('canvas').getContext('2d'),anchos=new Map();
    const ancho=(s,z)=>{const q=z+s;if(!anchos.has(q)){if(anchos.size>800)anchos.clear();regla.font='600 '+z+'px system-ui,sans-serif';anchos.set(q,regla.measureText(s).width)}return anchos.get(q)};
    const cajaDe=(x,y,s,z,m)=>{const l=ancho(s,z),i=m==='end'?x-l:m==='middle'?x-l/2:x;return [i-2,y-z,i+l+2,y+3]};
    // Textos que pueden faltar: por prioridad, cada uno en el primer lugar libre. Si no hay lugar queda la línea sola, salvo los que van siempre.
    function rotular(ocupado,w,h){
      return op.map((q,i)=>[q,i]).sort((a,b)=>a[0].p-b[0].p||a[1]-b[1]).map(([q])=>{
        const libre=([x,y,m])=>{const c=cajaDe(x,y,q.t,q.z,m);return c[0]>=0&&c[2]<=w&&c[1]>=30&&c[3]<=h&&!ocupado.some(o=>c[0]<o[2]&&c[2]>o[0]&&c[1]<o[3]&&c[3]>o[1])};
        const v=q.en.find(libre)||(q.siempre?q.en[0]:null);if(!v)return '';ocupado.push(cajaDe(v[0],v[1],q.t,q.z,v[2]));
        return tx(v[0],v[1],q.t,q.c,'data-r="'+q.p+'" font-size="'+q.z+'"'+(v[2]?' text-anchor="'+v[2]+'"':''))}).join('');
    }
    function trazar(b,D){
      rot=[];op=[];puntos=[];const margen=fijas.some(f=>f.id)?58:6;let h=(capa?capa({L,X,Y,w:b.width,h:b.height,r:ch.getVisibleRange(),op,margen}):'')+`],
    ["+dibujos().map(d=>forma(d,b.width,b.height)).join('')", "+D.map(d=>forma(d,b.width,b.height)).join('')"],
    ['const ys=acomodar(rot.map(q=>q.y),b.height);lugar={};', `const ys=acomodar(rot.map(q=>q.y),b.height);lugar={};
      h+=rotular([...puntos,...rot.map((q,i)=>cajaDe(q.x,ys[i],'↑ '+q.n,12,/end/.test(q.m)?'end':'')),...fijas.filter(f=>f.id).map(f=>{const y=Y(linea&&linea.id===f.id?linea.v:f.v);return [6,y-11,40,y+11]})],b.width,b.height);`],
    ['montar(cont,{num,', 'montar(cont,{num:darFormato,'],
    ['const K=klinecharts,', `const formatos=new Map(),num=v=>{if(!formatos.has(v)){if(formatos.size>500)formatos.clear();formatos.set(v,darFormato(v))}return formatos.get(v)};
    const K=klinecharts,`],
    // Los puntos para agarrar también ocupan lugar.
    ['const punto=(id,x,y,col)=>H.push([id,x,y,col]);', 'const punto=(id,x,y,col)=>{H.push([id,x,y,col]);puntos.push([x-9,y-9,x+9,y+9])};'],
    // Los textos de los dibujos pasan por el mismo reparto.
    ["+tx(6,a[1]-6,(d.f?'Ya sonó ':'Alerta ')+num(d.p[0].v),z)}", ";op.push({p:0,siempre:1,t:(d.f?'Ya sonó ':'Alerta ')+num(d.p[0].v),c:z,z:12,en:[[6,a[1]-6],[6,a[1]+15],[58,a[1]-6],[58,a[1]+15]]})}"],
    ["+tx(6,a[1]-6,num(d.p[0].v),k)}", ";op.push({p:0,siempre:1,t:num(d.p[0].v),c:k,z:12,en:[[6,a[1]-6],[6,a[1]+15],[58,a[1]-6],[58,a[1]+15]]})}"],
    ["const yy=y(r);if(nivel(A,B,r)<=0)continue;", "const yy=y(r);if(nivel(A,B,r)<=0||yy<0||yy>h)continue;"],
    ["+tx(w-6,yy-4,`${String(+(r*100).toFixed(2)).replace('.',',')} % · ${num(nivel(A,B,r))}`,r===.618||r===.786?c('hot'):c('mut'),'text-anchor=\"end\"')}}",
     ";op.push({p:1,t:`${String(+(r*100).toFixed(2)).replace('.',',')} % · ${num(nivel(A,B,r))}`,c:r===.618||r===.786?c('hot'):c('mut'),z:11,en:[[w-6,yy-4,'end'],[w-6,yy+12,'end'],[w-130,yy-4,'end'],[w-130,yy+12,'end']]})}}"],
    ['ro.observe(cont);requestAnimationFrame(pinta);', 'ro.observe(cont);const io=new IntersectionObserver(q=>{aLaVista=q.at(-1).isIntersecting});io.observe(cont);requestAnimationFrame(pinta);'],
    ['vivo=false;ro.disconnect();', 'vivo=false;ro.disconnect();io.disconnect();'],
    ["c=k=>css.getPropertyValue('--'+k).trim()", "tonos={},c=k=>tonos[k]??=css.getPropertyValue('--'+k).trim()"],
  ]);
  const mios = new URL('./publico/', import.meta.url);
  for (const archivo of readdirSync(mios)) if (archivo.endsWith('.js')) copyFileSync(new URL(archivo, mios), `${carpeta}/${archivo}`);
}
export const ESTILO = readFileSync(new URL('./publico/comun.css', import.meta.url), 'utf8');
