// Aplica los cambios sobre los archivos publicados antes. Corre al publicar, desde la carpeta del proyecto en Vercel.
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { aplicarComun, cambiar, ESTILO } from '../grafico-comun/parche-comun.mjs';

aplicarComun('publico');
for (const n of ['riesgo', 'gestion', 'gestion-regla', 'avisos-tp', 'permiso', 'sw', 'verde-regla', 'enlace', 'capital', 'mis-operaciones', 'toque']) copyFileSync(new URL(`./publico/${n}.js`, import.meta.url), `publico/${n}.js`);

cambiar('publico/app.js', [
  // Al abrir con la sesión guardada no se saca a la persona de donde ya entró (cortaba la carga del gráfico).
  ["  mostrar(senal || volverAOperar ? 'operar' : 'cuenta');\n", "  const donde = document.querySelector('nav [aria-current]')?.dataset.vista;\n  mostrar(senal || volverAOperar ? 'operar' : !donde || donde === 'clave' ? 'cuenta' : donde);\n"],
  ["import * as P from './parciales.js';", "import * as P from './parciales.js';\nimport * as R from './riesgo.js';\nimport { crearGestion } from './gestion.js';"],
  ['      patrimonio: Number(activos.usdtEquity', '      riesgo: R.leerRiesgo(activos), patrimonio: Number(activos.usdtEquity'],
  ["    h('h2', {}, 'Posiciones'),", "    R.verRiesgo(cuenta, { h, p, linea, num }),\n    h('h2', {}, 'Posiciones'),"],
  ["    partes.length < objetivos.length && avisoTp(", "    R.lineaMmr(cuenta.riesgo, resumen.nominal, tramos, contrato, { linea, num }),\n    partes.length < objetivos.length && avisoTp("],
  // Pestaña Operar: el gráfico compartido trae el contrato, el precio y la ficha.
  ["  const elPrecio = p('', 'suave');\n", "  const elSymbol = h('input', { type: 'hidden', name: 'symbol', value: localStorage.getItem('terminal.contrato') || 'BTCUSDT' });\n"],
  ["  const caja = h('div', { className: 'grafico' });\n", ''],
  [`    h('div', { className: 'dos abajo' },
      campo('Contrato', { name: 'symbol', value: 'BTCUSDT', autocapitalize: 'characters', spellcheck: false }),
      boton('Ver gráfico', (e) => conBoton(e.currentTarget, ver))),
    elPrecio, caja,
`, "    elSymbol, h('div', { id: 'grafico' }), h('div', { id: 'mi-posicion' }),\n"],
  [`  const alArrastrar = ({ entrada, stop, objetivos }) => {`, `  const elegirContrato = (symbol) => { limpiarSenal(); poner('symbol', symbol); ver().catch((error) => avisar(error.message)); };
  // Lo que se puede deshacer: los campos de la operación y la señal de la que salió.
  const DE_LA_OPERACION = ['posSide', 'tipo', 'precio', 'stop', ...CAMPOS_TP];
  const guardarPlan = () => ({ senal, campos: DE_LA_OPERACION.map((n) => f.elements[n].value) });
  const ponerPlan = (foto) => {
    if (!foto) { limpiarSenal(); return; }
    senal = foto.senal;
    elSenal.hidden = !senal;
    DE_LA_OPERACION.forEach((n, i) => poner(n, foto.campos[i]));
    limite.hidden = f.elements.tipo.value !== 'limit';
  };
  // Long y Short en el gráfico solo completan los campos: nunca mandan nada.
  const alLado = ({ posSide, stop, objetivos }) => {
    limpiarSenal();
    poner('posSide', posSide); poner('tipo', 'market'); poner('stop', stop);
    ponerObjetivos(objetivos);
    limite.hidden = true;
  };
  const enlaceAlerta = (symbol, d) => h('p', { className: 'suave' }, 'Acá suena solo con la terminal abierta. ',
    h('a', { href: \`https://alertas-cripto.vercel.app/terminal.html#alerta-\${symbol}-\${d.p[0].v}\`, target: '_blank', rel: 'noopener noreferrer' }, 'Ponerla también en Alertas'), ', que avisa con todo cerrado.');
  const alArrastrar = ({ entrada, stop, objetivos }) => {`],
  ["  const grafico = crearGrafico({ caja, mercado, plan, lineas, alArrastrar, alPrecio: (t) => { elPrecio.textContent = t; }, formato: precio,\n",
    "  const grafico = crearGrafico({ mercado, plan, lineas, alLado, alArrastrar, guardarPlan, ponerPlan, alElegir: elegirContrato, avisar, masDeAlerta: enlaceAlerta,\n"],
  ['  const ver = () => grafico.ver(simbolo(f));', "  f.querySelector('#grafico').replaceWith(grafico.caja);\n  const ver = () => { localStorage.setItem('terminal.contrato', simbolo(f)); gestion.pintar(); return grafico.ver(simbolo(f)); };"],
  [`    if (e.target.name === 'symbol') {
      // Los precios de una moneda no sirven para otra.
      limpiarSenal();
      ver().catch((error) => avisar(error.message));
    }
`, ''],
  ["c: '#e9eef0'", "c: '#eef3ef'"], ["c: '#ef6f5e'", "c: '#ff7b7b'"], ["c: '#3cc48d'", "c: '#4fd18b'"], ["c: '#f0b849'", "c: '#ffd479'"],
]);

// Operaciones abiertas: cerrar por partes, cambiar TP y stop, y break even.
cambiar('publico/app.js', [
  ['    verCuenta();\n    await ponerParciales(con);', '    await gestion.alLeer();\n    if (con !== sesion) return;\n    verCuenta();\n    await ponerParciales(con);\n    if (con === sesion) gestion.despues();'],
  ["  $('v-cuenta').replaceChildren(hay ? formularioDesbloqueo()", "  $('v-cuenta').replaceChildren(...gestion.enBloqueada(), hay ? formularioDesbloqueo()"],
  ["    h('div', { className: 'botones' }, boton('Bloquear', () => bloquear())),", "    ...gestion.panel(),\n    h('div', { className: 'botones' }, boton('Bloquear', () => bloquear())),"],
  ["    !conStop && p('No veo un stop para esta posición.', 'alerta'),", "    !conStop && p('No veo un stop para esta posición.', 'alerta'),\n    gestion.tocado(x),"],
  ["      boton('Cerrar', (e) => conBoton(e.currentTarget, () => cerrar(x)), 'chico'),", '      gestion.botones(x),'],
  ["  if ($('dialogo').open) $('dialogo').close('');\n  verCuentaBloqueada();", "  if ($('dialogo').open) $('dialogo').close('');\n  gestion.pintar();\n  verCuentaBloqueada();"],
  ['        localStorage.removeItem(HUELLA);\n        bloquear();', "        localStorage.removeItem(HUELLA);\n        await gestion.olvidar().catch((error) => avisar(`No pude borrar todo: ${error.message}`));\n        bloquear();"],
  ["!$('v-cuenta').hidden || planesDe(sesion).length;", "!$('v-cuenta').hidden || planesDe(sesion).length || cuenta?.posiciones.length || cuenta?.ordenes.length;"],
  ['const operador = armarOperar();', `const gestion = crearGestion({ ui: { h, p, linea, boton, campo, opciones, signo, conSigno, num, precio, avisar, preguntar, conBoton, fecha }, estado: () => ({ sesion, cuenta, leyendo }),
  pedir, mandarOrden, refrescar, contratoDe, planesDe, guardarPlan, verCuenta, verBloqueada: verCuentaBloqueada, mostrar });
const operador = armarOperar();`],
  ["window.addEventListener('hashchange', tomarSenal);\ntomarSenal();", "window.addEventListener('hashchange', tomarSenal);\nwindow.addEventListener('hashchange', gestion.tomarAviso);\ntomarSenal();\ngestion.tomarAviso();"],
]);
// Gráfico: el TP y el stop de lo abierto se deslizan. Entradas con vencimiento: se anotan antes de mandarlas.
cambiar('publico/app.js', [
  [`    ...cuenta.estrategias.filter((e) => e.symbol === symbol).flatMap((e) => [
      { v: Number(e.stopLoss), n: 'Tu stop', c: '#ff7b7b' }, { v: Number(e.takeProfit), n: 'Tu objetivo', c: '#4fd18b' }]),
`, '    ...gestion.lineasDe(x),\n'],
  ["  ]).filter((l) => l.v > 0);", '  ]).concat(gestion.lineasEspera(symbol)).filter((l) => l.v > 0);'],
  ['mercado, plan, lineas, alLado,', 'mercado, plan, lineas, alMoverLinea: (l, v) => gestion.mover(l, v), alLado,'],
  ["${senal?.vence ? ` La señal vence el ${fecha(senal.vence)}.` : ''}", "${senal?.vence ? gestion.textoVence(senal.vence) : ''}"],
  ["  try { await mandarOrden('/api/v3/trade/place-order', orden); } catch (error) {", "  if (limite !== null) await gestion.anotarEntrada({ clientOid: orden.clientOid, symbol, posSide: v.posSide, vence: senal?.vence, demo: sesion.demo });\n  try { await mandarOrden('/api/v3/trade/place-order', orden); } catch (error) {"],
  ["    guardarPlan(orden.clientOid, null); // solo", "    await gestion.olvidarEntrada(orden.clientOid);\n    guardarPlan(orden.clientOid, null); // solo"],
  ["`${o.qty} a ${Number(o.price) ? precio(o.price) : 'mercado'}`),", "`${o.qty} a ${Number(o.price) ? precio(o.price) : 'mercado'}`),\n    gestion.vence(o),"],
]);
// Posiciones ordenadas, y órdenes que esperan con gráfico y edición.
cambiar('publico/app.js', [
  ["...(cuenta.posiciones.length ? cuenta.posiciones.map(filaPosicion)", "...gestion.verOrden(cuenta.posiciones),\n    ...(cuenta.posiciones.length ? gestion.ordenadas(cuenta.posiciones).map(filaPosicion)"],
  ["    linea('Entrada / ahora', `${precio(x.avgPrice)} / ${precio(x.markPrice)}`),\n    Number(x.liquidationPrice)", "    gestion.roi(x),\n    linea('Entrada / ahora', `${precio(x.avgPrice)} / ${precio(x.markPrice)}`),\n    Number(x.liquidationPrice)"],
  ["    h('div', { className: 'botones' }, boton('Cancelar', (e) => conBoton(e.currentTarget, () => cancelar('/api/v3/trade/cancel-order',", "    h('div', { className: 'botones' }, ...gestion.botonesOrden(o), boton('Ver gráfico', () => { operador.elegir(o.symbol); mostrar('operar'); }, 'chico'),\n      boton('Cancelar', (e) => conBoton(e.currentTarget, () => cancelar('/api/v3/trade/cancel-order',"],
]);
// Cuánto se pierde con el stop, cuánto se gana con todos los TP y el riesgo-beneficio: en cada operación, en cada orden y antes de abrir.
cambiar('publico/app.js', [
  ["    !conStop && p('No veo un stop", "    ...gestion.cuentas(x),\n    !conStop && p('No veo un stop"],
  ['    gestion.vence(o),\n', '    ...gestion.cuentasOrden(o),\n    gestion.vence(o),\n'],
  ["    partes.length > 1 && p(`El stop y el TP", "    gestion.lineaRatio(gestion.ratio(resumen.ganancia, resumen.perdida), ', con comisiones'),\n    partes.length > 1 && p(`El stop y el TP"],
  ["  const elSenal = h('div', { hidden: true });\n", "  const elSenal = h('div', { hidden: true });\n  const elRatio = h('div', { 'aria-live': 'off' });\n  let ultimo = null;\n"],
  ["    p('Con más de un TP, la posición se cierra en partes iguales.', 'suave'),\n", "    elRatio,\n    p('Con más de un TP, la posición se cierra en partes iguales.', 'suave'),\n"],
  ['  // Al arrastrar en el gráfico cambian los campos', `  /** Con cada precio nuevo y con cada campo que cambia. A mercado la entrada es el precio de ahora. */
  const verRatio = () => {
    const x = plan();
    const r = gestion.ratioDePlan(x, x.entrada ?? ultimo);
    elRatio.replaceChildren(...[gestion.lineaRatio(r)].filter(Boolean));
  };
  // Al arrastrar en el gráfico cambian los campos`],
  ['  const grafico = crearGrafico({ mercado,', '  const grafico = crearGrafico({ alPrecio: (v) => { ultimo = v; verRatio(); }, mercado,'],
  ['{ f.elements[nombre].value = valor; };', '{ f.elements[nombre].value = valor; verRatio(); };'],
  ["  f.addEventListener('change', (e) => {", "  f.addEventListener('input', verRatio);\n  f.addEventListener('change', (e) => {"],
]);
// El cierre de antes, que solo cerraba todo, queda reemplazado.
{
  const app = readFileSync('publico/app.js', 'utf8');
  const [a, b] = [app.indexOf('async function cerrar(x) {'), app.indexOf('async function contratoDe(symbol) {')];
  if (a < 0 || b < a) throw new Error('app.js: no encontré el cierre anterior');
  writeFileSync('publico/app.js', app.slice(0, a) + app.slice(b));
}

// Bitget no acepta posSide y reduceOnly juntos (error 25238): con cobertura va posSide y con una sola dirección va reduceOnly.
cambiar('publico/logica.js', [
  ["function cercaDe(", "/** Marca un pedido que cierra o reduce. */\nexport const paraCerrar = (posSide, holdMode) => ({ ...conModo(posSide, holdMode), ...(holdMode === 'one_way_mode' ? { reduceOnly: 'yes' } : {}) });\n\nfunction cercaDe("],
  ["side: lados[posicion.posSide].cerrar, ...conModo(posicion.posSide, holdMode),\n    orderType: 'market', qty: posicion.total, reduceOnly: 'yes', ", "side: lados[posicion.posSide].cerrar, ...paraCerrar(posicion.posSide, holdMode),\n    orderType: 'market', qty: posicion.total, "],
  ["    ...conModo(posicion.posSide, holdMode), reduceOnly: 'yes', marginMode", '    ...paraCerrar(posicion.posSide, holdMode), marginMode'],
]);
cambiar('publico/parciales.js', [
  ['aMultiplo, conModo, lados }', 'aMultiplo, lados, paraCerrar }'],
  ["side: lado.cerrar, ...conModo(plan.posSide, holdMode),\n      qty: x.qty, reduceOnly: 'yes', ", 'side: lado.cerrar, ...paraCerrar(plan.posSide, holdMode),\n      qty: x.qty, '],
]);
// Con cobertura, Bitget no acepta posSide y reduceOnly juntos: vender un long o comprar un short ya es cerrar.
cambiar('api/_pasarela.js', [
  ['// Cierra solo si dice reduceOnly yes y no se contradice: comprar long o vender short siempre abre.', '// Cierra si dice reduceOnly yes, o si vende un long o compra un short. Comprar long o vender short siempre abre.'],
  ["  return reduceOnly !== 'yes' || abrePorLado;", "  const cierraPorLado = reduceOnly === undefined && ((side === 'sell' && posSide === 'long') || (side === 'buy' && posSide === 'short'));\n  return abrePorLado || (reduceOnly !== 'yes' && !cierraPorLado);"],
  // Editar una orden que espera: siempre con stop, igual que al abrir.
  ["  ['POST /api/v3/trade/cancel-order', { categoria: true }],", "  ['POST /api/v3/trade/modify-order', { categoria: true, revisar: revisarEdicion }],\n  ['POST /api/v3/trade/cancel-order', { categoria: true }],"],
  ['function revisarOrden(datos) {', "function revisarEdicion(datos) {\n  exigir('orderId' in datos, 'Falta la orden');\n  exigir('price' in datos && 'qty' in datos, 'Faltan el precio y la cantidad');\n  exigir('stopLoss' in datos, 'Una orden que abre necesita stopLoss');\n}\n\nfunction revisarOrden(datos) {"],
]);

cambiar('publico/index.html', [['content="#11161a"', 'content="#0f1714"']]);
// Los mismos colores que la app de alertas.
cambiar('publico/estilos.css', [
  ['--fondo: #11161a; --panel: #1a2126; --borde: #2f3a41; --texto: #e9eef0; --suave: #a3b0b7;', '--fondo: #0f1714; --panel: #16211c; --borde: #2b3c33; --texto: #eef3ef; --suave: #a5b7ac;'],
  ['--sube: #3cc48d; --baja: #ef6f5e; --alerta: #f0b849;', '--sube: #4fd18b; --baja: #ff7b7b; --alerta: #ffd479;\n  --bg: var(--fondo); --card: var(--panel);'],
  ['main { max-width: 560px;', 'main { max-width: 640px;'],
  ['min-height: 48px; border-radius: 8px;', 'min-height: 48px; border-radius: 10px;'],
  ['margin-top: 20px; background: var(--texto); color: var(--fondo); border-color: var(--texto); }', 'margin-top: 20px; min-height: 56px; font-size: 18px; background: var(--sube); color: #062615; border-color: var(--sube); }'],
  ['fieldset input:checked + span { background: var(--texto); color: var(--fondo); }', 'fieldset input:checked + span { background: var(--sube); color: #062615; }'],
  ['nav button[aria-current] { color: var(--texto); box-shadow: inset 0 3px var(--texto); }', 'nav button[aria-current] { color: var(--sube); box-shadow: inset 0 3px var(--sube); }'],
  ['.pestanas [aria-pressed="true"] { background: var(--texto); color: var(--fondo); }', `.pestanas [aria-pressed="true"] { background: var(--sube); color: #062615; }
.mmr { margin: 16px 0; padding: 12px 14px; border: 1px solid var(--borde); border-radius: 10px; background: var(--panel); }
.mmr .valor { font-size: 24px; line-height: 1.1; }
.barra { height: 10px; margin: 10px 0; border-radius: 5px; background: var(--fondo); overflow: hidden; }
.barra span { display: block; height: 100%; min-width: 2px; background: currentColor; }
#aviso { z-index: 10; }
${ESTILO}`],
]);
// En computadora los datos de la orden van al costado del gráfico.
cambiar('publico/app.js', [
  ["h('div', { id: 'grafico' }), h('div', { id: 'mi-posicion' }),", "h('div', { id: 'grafico' }), h('div', { className: 'lado' }, h('div', { id: 'mi-posicion' }),"],
  ["p('El tamaño es el valor total de la posición, no el margen.', 'suave'), enviar);", "p('El tamaño es el valor total de la posición, no el margen.', 'suave'), enviar));"],
]);

// Resultados: además del PNL, cuánto creció la cuenta en cada período.
cambiar('publico/vista-resultados.js', [
  ["import * as H from './historial.js';\n", "import * as H from './historial.js';\nimport * as K from './capital.js';\n"],
  ["const DE_A = 50;\n", "const DE_A = 50;\nconst CAPITAL = 'terminal.capital';\n"],
  ["  async function actualizar() {\n", `  const leerCapital = () => JSON.parse(localStorage.getItem(CAPITAL) || '{}');
  /** Guarda en este celular una foto del capital, para sacar el porcentaje ganado. */
  function anotar(cuenta, con) {
    const todo = leerCapital();
    const fotos = todo[claveDe(con)];
    const nuevas = K.anotar(fotos, K.capitalDe(cuenta), ahora());
    if (nuevas === fotos || !nuevas.length) return;
    localStorage.setItem(CAPITAL, JSON.stringify({ ...todo, [claveDe(con)]: nuevas }));
    if (!fotos && !caja.hidden) ver();
  }

  async function actualizar() {
`],
  ["  function verPnl({ operaciones, desde }) {\n    const [actual, ...anteriores] = H.porPeriodo(operaciones, periodo, ahora());\n", `  function verPnl({ operaciones, desde }) {
    const fotos = leerCapital()[claveDe(sesion())];
    const periodos = H.porPeriodo(operaciones, periodo, ahora())
      .map((x, i, todos) => ({ ...x, pct: K.porcentaje(fotos, operaciones, x.inicio, todos[i - 1]?.inicio) }));
    const [actual, ...anteriores] = periodos;
    const enPct = ({ pct }) => \`\${conSigno(pct.valor)} %\${pct.estimado ? ' aprox.' : ''}\`;
`],
  ["      p(`${conSigno(actual.neto)} USDT`, `grande ${signo(actual.neto)}`),\n", "      p(`${conSigno(actual.neto)} USDT`, `grande ${signo(actual.neto)}`),\n      actual.pct && p(h('strong', {}, `${enPct(actual)} de la cuenta`), signo(actual.pct.valor)),\n"],
  ["h('strong', { className: signo(x.neto) }, `${conSigno(x.neto)} USDT`)),\n        p(detalle(x), 'suave'), aviso(x)", "h('strong', { className: signo(x.neto) }, `${conSigno(x.neto)} USDT`)),\n        x.pct && linea('Sobre la cuenta', enPct(x), signo(x.pct.valor)),\n        p(detalle(x), 'suave'), aviso(x)"],
  ["      p('Ya tiene descontadas las comisiones y el funding.', 'suave'),\n", `      p('Ya tiene descontadas las comisiones y el funding.', 'suave'),
      periodos.some((x) => x.pct?.estimado) && p('«Aprox.»: ese porcentaje supone que en ese tiempo no entró ni salió plata de la cuenta. Desde ahora la terminal anota tu capital en este celular y lo calcula mejor.', 'suave'),
      periodos.some((x) => !x.pct) && p('Donde falta el porcentaje, no hay datos para calcularlo.', 'suave'),
`],
  ["  return { ver, actualizar };", "  return { ver, actualizar, anotar };"],
]);
cambiar('publico/app.js', [
  ["    await gestion.alLeer();\n    if (con !== sesion) return;\n    verCuenta();\n", "    try { resultados.anotar(cuenta, con); } catch { /* sin lugar para guardar: la cuenta se muestra igual */ }\n    await gestion.alLeer();\n    if (con !== sesion) return;\n    verCuenta();\n"],
]);

// Registro: las operaciones cerradas de la cuenta, marcadas en el gráfico de cada moneda.
cambiar('publico/app.js', [
  ["import { crearResultados } from './vista-resultados.js';\n", `import { crearResultados } from './vista-resultados.js';
import * as M from './mis-operaciones.js';
let alCerradas = () => {}; // avisa al gráfico que hay operaciones cerradas nuevas
let abiertas = null;
const guardado = (n, con) => JSON.parse(localStorage.getItem(n) || '{}')[\`\${con.demo ? 'demo' : 'real'}-\${con.usuario}\`];
const leerCerradas = async () => { await resultados.actualizar(); alCerradas(); };
/** Con cada lectura de la cuenta: anota los stops nuevos y, si algo se cerró, trae el historial. */
function seguirRegistro(cuenta, con) {
  const clave = \`\${con.demo ? 'demo' : 'real'}-\${con.usuario}\`;
  const stops = guardado('terminal.stops', con);
  const nuevos = M.anotarStops(stops, cuenta, Date.now());
  if (nuevos !== stops && nuevos.length) localStorage.setItem('terminal.stops', JSON.stringify({ ...JSON.parse(localStorage.getItem('terminal.stops') || '{}'), [clave]: nuevos }));
  const ahora = { clave, ids: cuenta.posiciones.map((x) => \`\${x.symbol}-\${x.posSide}\`) };
  if (abiertas?.clave === clave && abiertas.ids.some((x) => !ahora.ids.includes(x))) setTimeout(() => leerCerradas().catch(() => {}), 3000); // Bitget tarda un poco en sumarla al historial
  abiertas = ahora;
}
`],
  ["    try { resultados.anotar(cuenta, con); } catch {", "    try { resultados.anotar(cuenta, con); seguirRegistro(cuenta, con); } catch {"],
  ["  resultados.actualizar(); // en cada desbloqueo", "  leerCerradas().catch(() => {}); // en cada desbloqueo"],
  ["  const grafico = crearGrafico({ alPrecio:", `  const registro = { deQuien: 'Tus operaciones', alLlegar: (f) => { alCerradas = f; },
    leer: (s) => { const datos = sesion && guardado('terminal.historial', sesion); return datos ? M.deMoneda(datos, guardado('terminal.stops', sesion), s) : null; } };
  const grafico = crearGrafico({ registro, alPrecio:`],
]);

// Un solo toque desde la app de alertas: con el enlace firmado, la orden sale sin volver a confirmar. El resto sigue quedando cargado para revisar.
cambiar('publico/app.js', [
  ["import * as R from './riesgo.js';\n", "import * as R from './riesgo.js';\nimport * as T from './toque.js';\n"],
  ["let senal = null; // operación que llegó desde la app de alertas\n", "let senal = null; // operación que llegó desde la app de alertas\nlet toque = null; // la que espera que se desbloquee la terminal para salir sola\n"],
  ["      elSenal.hidden = false;\n    },\n", "      elSenal.hidden = false;\n    },\n    form: f,\n    /** Qué pasa con la que se mandó con un toque, arriba de la operación cargada. */\n    decir(texto, clase) { elSenal.querySelector('[role=status]')?.remove(); const x = p(texto, clase); x.setAttribute('role', 'status'); elSenal.firstChild.after(x); },\n"],
  ["/** Carga la operación del enlace. Solo completa el formulario: nunca manda nada sin tu confirmación. */", "/** Carga la operación del enlace. Solo completa el formulario, salvo que llegue firmada por el botón de un solo toque de la app de alertas. */"],
  ["    const nueva = L.leerSenal(location.hash);\n", "    const { hash } = location;\n    const nueva = L.leerSenal(hash);\n"],
  ["    operador.cargar(nueva);\n    mostrar('operar');\n  } catch (error) { avisar(error.message); }\n}\n", `    operador.cargar(nueva);
    toque = null;
    mostrar('operar');
    T.revisar(hash).then((r) => (r?.vale ? conUnToque(nueva) : r && noSalio(nueva, r.motivo))).catch((error) => noSalio(nueva, error.message));
  } catch (error) { avisar(error.message); }
}

function noSalio(s, motivo) {
  if (senal !== s) return;
  operador.decir(\`No se mandó: \${motivo}. Quedó cargada acá: si igual la querés, revisala y confirmala.\`, 'alerta');
  avisar(\`No se mandó: \${motivo}\`);
}

/** Manda la orden que se tocó en la app de alertas. Si la terminal está bloqueada, espera a que se abra. */
async function conUnToque(s) {
  await recuperando;
  if (senal !== s) return; // se descartó o llegó otra
  if (!sesion) {
    toque = { s, hasta: Date.now() + T.ESPERA_MS };
    mostrar('cuenta');
    avisar('Desbloqueá la terminal y la orden sale sola');
    return;
  }
  operador.decir('Mandando la orden…', 'suave');
  // Una por vez, también entre pestañas: la segunda ya encuentra la orden de la primera y no la repite.
  await navigator.locks.request('terminal.toque', async () => {
    try {
      for (let i = 0; leyendo && i < 100; i++) await esperar(100);
      const maximo = Math.floor(L.apalancamientoMaximo(await contratoDe(s.symbol)));
      if (senal !== s || !sesion) return;
      operador.cargar(s);
      operador.decir('Mandando la orden…', 'suave');
      const { elements } = operador.form;
      elements.riesgo.value = '1';
      elements.apalancamiento.value = Math.min(Number(localStorage.getItem(APALANCAMIENTO) || 3), maximo);
      await operar(operador.form, s);
    } catch (error) { noSalio(s, error.message); }
  });
}
`],
  ["async function operar(f) {\n", "/** directo: la señal que llegó con un solo toque; no vuelve a preguntar, pero frena si algo no cierra. */\nasync function operar(f, directo = null) {\n"],
  ["  const si = await preguntar(`${v.posSide", "  if (directo) {\n    if (senal !== directo) return;\n    T.frenar({ senal: directo, cuenta, precioActual, resumen, esMinimo: calculado?.esMinimo, ahora: Date.now() });\n  }\n  const si = directo || await preguntar(`${v.posSide"],
  ["  volverAOperar = false;\n}\n", "  volverAOperar = false;\n  const t = toque;\n  toque = null;\n  if (t && senal === t.s) { if (Date.now() < t.hasta) conUnToque(t.s); else noSalio(t.s, 'tardaste en desbloquear la terminal'); }\n}\n"],
]);

// La biblioteca del gráfico sale de node_modules. Si falta, el gráfico queda vacío: por eso se corta la publicación.
if (!existsSync('publico/klinecharts.min.js')) copyFileSync('node_modules/klinecharts/dist/umd/klinecharts.min.js', 'publico/klinecharts.min.js');

// Todo archivo que la terminal pide tiene que estar.
for (const n of readdirSync('publico').filter((x) => /\.(js|html)$/.test(x) && x !== 'klinecharts.min.js')) {
  for (const [, pide] of readFileSync(`publico/${n}`, 'utf8').matchAll(/(?:from |import\(|import |cargarScript\(|register\(|src=|href=)['"](?:\.?\/)?([\w.-]+\.(?:m?js|css|svg|webmanifest))['"]/g)) {
    if (!existsSync(`publico/${pide}`)) throw new Error(`${n} pide ${pide} y no está`);
  }
}

// Señales de velas diarias de la app de alertas.
cambiar('publico/logica.js', [["propia: 'Tu dibujo' }", "propia: 'Tu dibujo', ruptura: 'Ruptura de 20 días', ema50: 'Retroceso a la EMA 50' }"]]);
