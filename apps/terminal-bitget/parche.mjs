// Aplica los cambios sobre los archivos publicados antes. Corre al publicar (vercel.json).
// Cada texto tiene que aparecer una sola vez: si algo no coincide, la publicación se corta y queda la versión anterior.
import { readFileSync, writeFileSync } from 'node:fs';

const CAMBIOS = {
  'publico/mercado.js': [
    ['cantidad, sigue = () => true) {\n  const fin = Math.floor(horaBitget() / pasoMs)', 'cantidad, sigue = () => true, antesDe = null) {\n  const fin = Math.floor((antesDe ?? horaBitget()) / pasoMs)'],
  ],
  'publico/grafico.js': [
    ["'1D':864e5}", "'1D':864e5,'1W':6048e5}"],
    ['return divs.map(({s,a,b})=>lin', 'const r=ch.getVisibleRange();return divs.filter(({a,b})=>b>=r.from&&a<=r.to).map(({s,a,b})=>lin'],
    ['datos(v,{paso,pasoP,decP}){', `datos(v,{paso,pasoP,decP,alPedir}){
        // KLineChart pide más cuando se llega al borde izquierdo ('forward'). Hacia la derecha no hay nada que traer.
        ch.setLoadDataCallback(async({type,callback})=>{const t=type==='forward'&&alPedir?await alPedir():{velas:[],hay:false};if(!vivo)return;callback(t.velas,t.hay);L=ch.getDataList();ult=''});
        `],
  ],
  'publico/vista-grafico.js': [
    ["import { historial } from './mercado.js';", "import { historial } from './mercado.js';\nimport { aVela, crearFuente, semanas } from './historia.js';"],
    ["['1D', '1 día']]", "['1D', '1 día'], ['1W', '1 sem']]"],
    ["'1D': 1500 }", "'1D': 1500, '1W': 400 }"],
    ['const aVela = ([t, o, h, l, c, v]) => ({ timestamp: Number(t), open: +o, high: +h, low: +l, close: +c, volume: +v });\n', "const VELAS_SEMANAL = '700'; // días\n"],
    ['caja.append(fila, lienzo, ayuda, acierto);', "const tramo = Object.assign(document.createElement('p'), { className: 'suave' });\n  tramo.setAttribute('role', 'status');\n  caja.append(fila, lienzo, tramo, ayuda, acierto);"],
    ['  const velas = async (symbol, limit, interval = marco) => (await mercado(\'candles\', { symbol, interval, limit })).map(aVela).sort((a, b) => a.timestamp - b.timestamp);\n',
      `  const velas = async (symbol, limit, interval) => (interval === '1W' ? semanas(await velas(symbol, VELAS_SEMANAL, '1D'))
    : (await mercado('candles', { symbol, interval, limit })).map(aVela).sort((a, b) => a.timestamp - b.timestamp));
`],
    ['divergencias en los cuatro tiempos', 'divergencias en todos los tiempos'],
    ['const L = (await historial(symbol, interval, Grafico.PASO[interval], VELAS_ACIERTO[interval], () => mio === turno)).map(aVela); // eslint-disable-line no-undef',
      `const pedido = interval === '1W' ? '1D' : interval; // las semanales se arman con diarias
        const crudas = (await historial(symbol, pedido, Grafico.PASO[pedido], VELAS_ACIERTO[interval] * (interval === '1W' ? 7 : 1), () => mio === turno)).map(aVela); // eslint-disable-line no-undef
        const L = interval === '1W' ? semanas(crudas) : crudas;`],
    ['    const [G, [contrato], datos] = await Promise.all([cargarBiblioteca(), mercado(\'instruments\', { symbol }), velas(symbol, VELAS)]);',
      `    tramo.textContent = '';
    const biblio = cargarBiblioteca();
    const elegido = marco;
    const fuente = crearFuente({ symbol, marco: elegido, paso: (await biblio).PASO[elegido], mercado, sigue: () => mio === turno });
    if (mio !== turno) return;
    const [G, [contrato], datos] = await Promise.all([biblio, mercado('instruments', { symbol }), fuente.abrir()]);`],
    ['    grafico.datos(datos, { paso: G.PASO[marco], pasoP: paso, decP });',
      `    let desde = datos[0].timestamp;
    const contar = (texto) => { tramo.textContent = \`\${texto} \${new Date(desde + 432e5).toLocaleDateString('es-AR')}.\`; };
    const alPedir = async () => {
      tramo.textContent = 'Trayendo velas más viejas…';
      try {
        const t = await fuente.anteriores();
        if (t.velas.length) desde = t.velas[0].timestamp;
        if (mio === turno) contar(t.hay ? 'Deslizá para ver más atrás. Cargado desde el' : 'Historial completo desde el');
        return t;
      } catch {
        if (mio === turno) tramo.textContent = 'No pude traer velas más viejas. Deslizá de nuevo para reintentar.';
        await new Promise((listo) => setTimeout(listo, 2000)); // para no insistir en cada movimiento del dedo
        return { velas: [], hay: true };
      }
    };
    contar('Deslizá para ver más atrás. Cargado desde el');
    grafico.datos(datos, { paso: G.PASO[marco], pasoP: paso, decP, alPedir });`],
    ["const nuevas = await velas(symbol, '2');", 'const nuevas = await fuente.ultimas();'],
  ],
  'publico/app.js': [
    ["import * as P from './parciales.js';", "import * as P from './parciales.js';\nimport * as R from './riesgo.js';\nimport { crearFicha } from './ficha.js';"],
    ['      patrimonio: Number(activos.usdtEquity', '      riesgo: R.leerRiesgo(activos), patrimonio: Number(activos.usdtEquity'],
    ["    h('h2', {}, 'Posiciones'),", "    R.verRiesgo(cuenta, { h, p, linea, num }),\n    h('h2', {}, 'Posiciones'),"],
    ['    elPrecio, caja,\n', '    elPrecio, caja, ficha.caja,\n'],
    ["  const caja = h('div', { className: 'grafico' });", "  const caja = h('div', { className: 'grafico' });\n  const ficha = crearFicha({ mercado, ui: { h, p, linea, boton, signo, num, conSigno, precio } });"],
    ['  const ver = () => grafico.ver(simbolo(f));', '  const ver = () => { ficha.elegir(simbolo(f)); return grafico.ver(simbolo(f)); };'],
    ["    partes.length < objetivos.length && avisoTp(", "    R.lineaMmr(cuenta.riesgo, resumen.nominal, tramos, contrato, { linea, num }),\n    partes.length < objetivos.length && avisoTp("],
  ],
  'publico/estilos.css': [
    ['repeat(4, 1fr); gap: 6px; padding: 8px 16px; }', 'repeat(5, 1fr); gap: 4px; padding: 8px 12px; }'],
    ['min-height: 16px; font-size: 12px; }', 'min-height: 16px; font-size: 11px; }'],
    ['.lienzo text { paint-order: stroke; stroke: var(--fondo); stroke-width: 3px; }\n', `.lienzo text { paint-order: stroke; stroke: var(--fondo); stroke-width: 3px; }
.mmr { margin: 16px 0; padding: 12px 14px; border: 1px solid var(--borde); border-radius: 8px; background: var(--panel); }
.mmr .valor { font-size: 24px; line-height: 1.1; }
.barra { height: 10px; margin: 10px 0; border-radius: 5px; background: var(--fondo); overflow: hidden; }
.barra span { display: block; height: 100%; min-width: 2px; background: currentColor; }
.ficha { margin: 0 -16px; border-bottom: 1px solid var(--borde); }
.ficha summary { min-height: 52px; padding: 14px 16px; font-weight: 600; cursor: pointer; }
.ficha > div { padding: 0 16px 16px; }
.ficha > div:empty { display: none; }
.ficha h2:first-child { margin-top: 4px; }
.ficha a { color: var(--texto); text-underline-offset: 3px; overflow-wrap: anywhere; }
`],
  ],
};

for (const [archivo, cambios] of Object.entries(CAMBIOS)) {
  let texto = readFileSync(archivo, 'utf8');
  for (const [antes, despues] of cambios) {
    const partes = texto.split(antes);
    if (partes.length !== 2) throw new Error(`${archivo}: esperaba una vez y encontré ${partes.length - 1}: ${antes.slice(0, 60)}`);
    texto = partes.join(despues);
  }
  writeFileSync(archivo, texto);
  console.log(`${archivo}: ${cambios.length} cambios`);
}
