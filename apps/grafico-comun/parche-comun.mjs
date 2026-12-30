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
  ]);
  cambiar(`${carpeta}/grafico.js`, [
    ["{'15m':9e5,'1H':36e5,'4H':144e5,'1D':864e5}", "{'1m':6e4,'3m':18e4,'5m':3e5,'15m':9e5,'1H':36e5,'4H':144e5,'1D':864e5,'1W':6048e5}"],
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
  // Capa de niveles y Smart Money (niveles.js), detrás de los dibujos.
  cambiar(`${carpeta}/grafico.js`, [
    ['let h=marcas()+', "let h=(capa?capa({L,X,Y,w:b.width,h:b.height,r:ch.getVisibleRange(),rot}):'')+marcas()+"],
    ['elegir:id=>{sel=id},', 'capa:f=>{capa=f},elegir:id=>{sel=id},'],
  ]);
  const mios = new URL('./publico/', import.meta.url);
  for (const archivo of readdirSync(mios)) if (archivo.endsWith('.js')) copyFileSync(new URL(archivo, mios), `${carpeta}/${archivo}`);
}
export const ESTILO = readFileSync(new URL('./publico/comun.css', import.meta.url), 'utf8');
