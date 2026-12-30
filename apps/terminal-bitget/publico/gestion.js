// Manejo de las operaciones: cerrar todo o una parte, cambiar los TP y el stop, break even después del TP1,
// seguimiento de lo abierto y lo que espera, baja de entradas vencidas y salida por giro.
import * as A from './avisos-tp.js';
import * as G from './gestion-regla.js';
import * as L from './logica.js';
import { borrarPermiso, cambiarModos, guardarEntradas, guardarPermiso, guardarRegistro, leerEntradas, leerRegistro } from './permiso.js';

const AUTO = { be: 'terminal.be.auto', baja: 'terminal.baja.auto' }; // lo que puede hacer sola con la app cerrada
const ORDEN = '/api/v3/trade/place-order';
const CANCELAR = '/api/v3/trade/cancel-order';
const PARTES = [['100', 'Todo'], ['75', '75 %'], ['50', '50 %'], ['25', '25 %']];
const REINTENTO_MS = 60 * 1000;

export function crearGestion({ ui, estado, pedir, mandarOrden, refrescar, contratoDe, planesDe, guardarPlan, verCuenta, verBloqueada, mostrar }) {
  const { h, p, linea, boton, campo, opciones, signo, conSigno, num, precio, avisar, preguntar, conBoton, fecha } = ui;
  let registro = {};
  let conAvisos = false;
  let pendiente = null; // { que, symbol } del aviso que se tocó
  let entradas = []; // las que mandó la terminal con vencimiento
  const intentado = {}; // para no repetir el automático en cada lectura
  const auto = (modo = 'be') => localStorage.getItem(AUTO[modo]) === '1';
  const real = () => (estado().sesion?.demo ? p('Cuenta demo: no es plata real.', 'suave') : p('CUENTA REAL.', 'alerta'));
  const titulo = (x) => `${x.symbol} ${x.posSide}`;
  const planDe = (x) => planesDe(estado().sesion).find((q) => q.symbol === x.symbol && q.posSide === x.posSide);
  const actual = (x) => estado().cuenta?.posiciones.find((y) => G.claveDe(y) === G.claveDe(x));

  /** Vuelve a leer la cuenta de verdad: si ya había una lectura en curso, espera y pide otra. */
  async function releer() {
    const desde = Date.now();
    while (estado().leyendo) await new Promise((listo) => setTimeout(listo, 150));
    await refrescar();
    if (!(estado().cuenta?.hora >= desde)) throw new Error('No pude leer tu cuenta. Probá de nuevo');
  }

  /** Manda los cambios de a uno. Con un rechazo corta ahí; con una duda no repite. */
  async function ejecutar(cambios) {
    let dudas = 0;
    for (const [n, c] of cambios.entries()) {
      if (c.plan) { guardarPlan(c.plan.clientOid, c.plan); continue; }
      const r = await pedir('POST', c.camino, c.datos);
      if (r.tipo === 'rechazo') {
        await releer().catch(() => {}); // lo que importa es el motivo del rechazo
        throw new Error(`${n ? 'Una parte quedó hecha, pero esto no' : 'No se hizo'}${c.texto ? ` (${c.texto})` : ''}: ${r.mensaje}`);
      }
      if (r.tipo === 'duda') dudas++;
    }
    await releer();
    return dudas;
  }

  async function cerrar(x0) {
    const { total, markPrice, unrealisedPnl } = x0;
    const v = await preguntar(`Cerrar ${titulo(x0)}`, [real(), opciones('parte', 'Cuánto cerrar', PARTES),
      linea('Tamaño actual', `${total} (${num(total * markPrice)} USDT)`),
      linea('Resultado si cerrás todo (aprox.)', `${conSigno(unrealisedPnl)} USDT`, signo(Number(unrealisedPnl))),
      p('Sale a precio de mercado. Si cerrás una parte, el stop y los TP siguen puestos para el resto.', 'suave')], 'Cerrar a mercado');
    if (!v) return;
    await releer();
    const x = actual(x0);
    if (!x) throw new Error('Esa operación ya está cerrada');
    const { holdMode } = estado().cuenta;
    const id = L.nuevoClientOid();
    await mandarOrden(ORDEN, v.parte === '100' ? L.armarCierre(x, holdMode, id) : G.armarCierreParcial(x, Number(v.parte), await contratoDe(x.symbol), holdMode, id));
    await releer();
  }

  async function editar(x0) {
    const contrato = await contratoDe(x0.symbol);
    await releer();
    let valores = {};
    let error = '';
    for (;;) {
      const x = actual(x0);
      if (!x) throw new Error('Esa operación ya está cerrada');
      const { estrategias, holdMode } = estado().cuenta;
      const plan = planDe(x);
      const valor = (k, v) => valores[k] ?? String(v ?? '');
      const puestos = G.tpsDe(x, estrategias);
      const stop = G.stopsDe(x, estrategias)[0];
      const precioCampo = (texto, name, v) => campo(texto, { name, inputMode: 'decimal', value: valor(name, v) });
      const escrito = await preguntar(`TP y stop de ${titulo(x)}`, [
        error && p(error, 'alerta'),
        linea('Entrada / ahora', `${precio(x.avgPrice)} / ${precio(x.markPrice)}`),
        ...puestos.map((t, i) => precioCampo(`TP${i + 1}, cierra ${t.qty || 'todo'}`, `tp:${t.id}`, t.e.takeProfit)),
        ...G.pendientesDe(plan).map((t) => precioCampo(`TP${t.i + 1}, todavía sin poner`, `pl:${t.i}`, t.precio)),
        precioCampo('Stop', 'stop', stop?.stopLoss),
        h('div', { className: 'dos' }, precioCampo('TP nuevo (opcional)', 'nuevo', ''), precioCampo('Cierra (% de la posición)', 'parte', '50')),
        p('Para sacar un TP, dejalo vacío.', 'suave')], 'Revisar cambios');
      if (!escrito) return;
      valores = escrito;
      let cambios;
      try { cambios = G.armarCambios({ x, estrategias, plan, valores, contrato, holdMode, nuevoId: L.nuevoClientOid }); error = ''; } catch (e) { error = e.message; continue; }
      if (!cambios.length) { avisar('No cambiaste nada'); return; }
      if (!await preguntar('¿Hacer estos cambios?', [real(), ...cambios.map((c) => p(c.texto))], 'Sí, cambiar')) continue;
      const dudas = await ejecutar(cambios);
      avisar(dudas ? 'Sin respuesta clara de Bitget: revisá los TP y el stop antes de repetir' : 'Cambios hechos');
      return;
    }
  }

  // ---------- TP y stop en el gráfico ----------

  /** Líneas de una posición para el gráfico. Las que tienen id se pueden deslizar. */
  function lineasDe(x) {
    const { estrategias } = estado().cuenta;
    const linea = (id, v, n, c) => ({ id: `${G.claveDe(x)}|${id}`, v: Number(v), n, c, ent: Number(x.avgPrice) });
    return [...G.tpsDe(x, estrategias).map((t, i) => linea(`tp:${t.id}`, t.precio, `TP${i + 1}`, '#4fd18b')),
      ...G.pendientesDe(planDe(x)).map((t) => linea(`pl:${t.i}`, t.precio, `TP${t.i + 1} sin poner`, '#4fd18b')),
      ...G.stopsDe(x, estrategias).slice(0, 1).map((e) => linea('stop', e.stopLoss, 'Stop', '#ff7b7b'))];
  }
  /** Se soltó una línea: muestra el cambio y recién lo manda si se confirma. */
  async function mover(l, valor) {
    try {
      const [symbol, posSide, id] = l.id.split('|');
      const contrato = await contratoDe(symbol);
      await releer();
      const x = actual({ symbol, posSide });
      if (!x) throw new Error('Esa operación ya está cerrada');
      const { estrategias, holdMode } = estado().cuenta;
      const tp = G.tpsDe(x, estrategias).find((t) => `tp:${t.id}` === id);
      if (id.startsWith('tp:') && !tp) throw new Error('Ese TP ya no está en Bitget');
      const cambios = G.armarCambios({ x, estrategias, plan: planDe(x), contrato, holdMode, nuevoId: L.nuevoClientOid,
        valores: { stop: String(G.stopsDe(x, estrategias)[0]?.stopLoss ?? ''), [id]: valor } });
      if (!cambios.length) return;
      if (!await preguntar(`¿Mover en ${titulo(x)}?`, [real(), ...cambios.map((c) => p(c.texto)), tp && linea('Cierra', tp.qty || 'todo lo que quede'), linea('Precio ahora', precio(x.markPrice))], 'Sí, mover')) return;
      avisar(await ejecutar(cambios) ? 'Sin respuesta clara de Bitget: revisá los TP y el stop antes de repetir' : 'Cambio hecho');
    } catch (error) { avisar(error.message); }
  }

  // ---------- Entradas que esperan ----------

  /** Antes de mandar una orden límite, para saber después cuál es y cuándo vence. */
  async function anotarEntrada(e) {
    entradas = [...entradas, { ...e, vence: e.vence || null, creada: Date.now() }];
    await guardarEntradas(entradas).catch(() => avisar('Este navegador no guarda datos: si se cierra la terminal, la baja automática se pierde'));
  }
  async function olvidarEntrada(clientOid) {
    entradas = entradas.filter((e) => e.clientOid !== clientOid);
    await guardarEntradas(entradas).catch(() => {});
  }
  const venceDe = (o) => entradas.find((e) => e.clientOid === o.clientOid)?.vence;
  async function darDeBaja({ e, orden }) {
    const nombre = `${e.symbol} ${e.posSide}`;
    const r = await pedir('POST', CANCELAR, { category: L.CATEGORIA, orderId: orden.orderId });
    await releer();
    const { ordenes, posiciones } = estado().cuenta;
    if (ordenes.some((o) => o.orderId === orden.orderId)) throw new Error(r.mensaje || 'Bitget todavía la muestra');
    entradas = entradas.map((x) => (x.clientOid === e.clientOid ? { ...x, baja: true } : x));
    await guardarEntradas(entradas).catch(() => {});
    const entro = posiciones.some((x) => G.claveDe(x) === G.claveDe(e));
    avisar(entro ? `Venció la entrada de ${nombre}. Hay una posición abierta: revisala` : `Venció la entrada de ${nombre} y la di de baja`);
  }

  // ---------- Break even ----------

  async function moverBe(x0) {
    const contrato = await contratoDe(x0.symbol);
    await releer();
    const x = actual(x0);
    if (!x) throw new Error('Esa operación ya está cerrada');
    const { estrategias, holdMode } = estado().cuenta;
    const dudas = await ejecutar(G.armarBe({ x, estrategias, contrato, holdMode, nuevoId: L.nuevoClientOid }));
    const y = actual(x);
    const bien = y && G.protegida(y, estado().cuenta.estrategias);
    avisar(bien ? `Stop de ${x.symbol} en tu entrada, ${precio(G.precioBe(x, contrato))}` : dudas ? 'Sin respuesta clara de Bitget: revisá el stop' : 'Bitget aceptó el cambio, pero todavía no lo muestra. Revisá el stop');
  }
  async function preguntarBe(x) {
    const tocado = registro[G.claveDe(x)]?.estado === 'tocado';
    if (await preguntar(`Stop de ${titulo(x)} a break even`, [real(),
      tocado ? p('Se ejecutó el TP1.', 'sube') : registro[G.claveDe(x)]?.estado === 'esperando' && p('Bitget todavía no muestra el TP1 ejecutado.', 'alerta'),
      linea('Stop nuevo (tu entrada)', precio(x.avgPrice)), linea('Precio ahora', precio(x.markPrice)),
      p('Si el precio vuelve a tu entrada, se cierra lo que quede casi sin ganar ni perder. No cubre comisiones ni funding.', 'suave')], 'Pasar a break even')) await moverBe(x);
  }

  /** El aviso de salida por giro: qué hacer con la operación. No hace nada hasta que se elige. */
  async function preguntarGiro(x) {
    const { estrategias } = estado().cuenta;
    const gana = (Number(x.markPrice) - Number(x.avgPrice)) * L.lados[x.posSide].signo > 0;
    const be = gana && !G.protegida(x, estrategias);
    const v = await preguntar(`Salida por giro en ${titulo(x)}`, [real(), linea('Entrada / ahora', `${precio(x.avgPrice)} / ${precio(x.markPrice)}`),
      linea('Resultado (aprox.)', `${conSigno(x.unrealisedPnl)} USDT`, signo(Number(x.unrealisedPnl))),
      !gana && p('El precio está del lado de la pérdida: ahí no se puede poner el stop en tu entrada.', 'suave'),
      opciones('giro', 'Qué querés hacer', [be && ['be', 'Stop a break even'], ['editar', 'Mover TP o stop'], ['cerrar', 'Cerrar']].filter(Boolean))], 'Seguir');
    if (v) await { be: moverBe, editar, cerrar }[v.giro](x);
  }

  /** Después de cada lectura de la cuenta, antes de mostrarla. */
  async function alLeer() {
    const { sesion, cuenta } = estado();
    try {
      registro = G.avanzarBe(await leerRegistro(), { ...cuenta, planes: planesDe(sesion), ahora: Date.now() });
      await guardarRegistro(registro);
      entradas = G.limpiarEntradas(await leerEntradas(), cuenta.ordenes, Date.now());
      await guardarEntradas(entradas);
      conAvisos = await A.activos();
      if (conAvisos) A.sincronizar({ seguir: [...G.paraAvisos(registro, cuenta), ...G.entradasParaAvisos(entradas, cuenta.ordenes, planesDe(sesion))].slice(0, 12), monedas: G.monedasDe(cuenta) }).catch(() => {}); // se reintenta en la próxima lectura
    } catch { /* sin memoria en el navegador no hay break even, pero la cuenta se ve igual */ }
  }
  /** Con la cuenta ya en pantalla: lo que pidió el aviso y el modo automático. */
  function despues() {
    const { cuenta, sesion } = estado();
    pintar();
    const vencida = G.vencidas(entradas, cuenta.ordenes, { demo: sesion.demo, ahora: Date.now() }).find(({ e }) => !(Date.now() - intentado[e.clientOid] < REINTENTO_MS));
    if (vencida) {
      intentado[vencida.e.clientOid] = Date.now();
      setTimeout(() => darDeBaja(vencida).catch((e) => avisar(`Venció la entrada de ${vencida.e.symbol} y no pude darla de baja: ${e.message}`)));
    }
    if (document.querySelector('#dialogo').open) return;
    if (pendiente) {
      const { que, symbol } = pendiente;
      pendiente = null;
      const mias = cuenta.posiciones.filter((x) => x.symbol === symbol);
      if (que === 'vence' || que === 'entro') return; // alcanza con ver la cuenta
      if (que === 'giro') {
        if (mias.length) setTimeout(() => preguntarGiro(mias[0]).catch((e) => avisar(e.message)));
        else avisar(G.esperando(cuenta.ordenes).some(({ o }) => o.symbol === symbol) ? `La entrada de ${symbol} todavía espera. Si no la querés, cancelala acá` : `La operación de ${symbol} ya está cerrada`);
        return;
      }
      const x = mias.find((y) => registro[G.claveDe(y)]?.estado === 'tocado') || mias.find((y) => !G.protegida(y, cuenta.estrategias));
      if (x && !G.protegida(x, cuenta.estrategias)) setTimeout(() => preguntarBe(x).catch((e) => avisar(e.message)));
      else avisar(mias.length ? `El stop de ${symbol} ya está en break even` : `La operación de ${symbol} ya está cerrada`);
      return;
    }
    if (!auto()) return;
    const x = cuenta.posiciones.find((y) => registro[G.claveDe(y)]?.estado === 'tocado' && !(Date.now() - intentado[G.claveDe(y)] < REINTENTO_MS));
    if (!x) return;
    intentado[G.claveDe(x)] = Date.now();
    setTimeout(() => moverBe(x).catch((e) => avisar(`No pude pasar ${x.symbol} a break even: ${e.message}`)));
  }

  // ---------- Pantalla ----------

  const accion = (texto, x, tarea, clase = 'chico') => boton(texto, (e) => conBoton(e.currentTarget, () => tarea(x)), clase);
  const botones = (x) => [accion('Cerrar', x, cerrar), accion('TP y stop', x, editar),
    registro[G.claveDe(x)]?.estado !== 'tocado' && Number(x.unrealisedPnl) > 0 && !G.protegida(x, estado().cuenta.estrategias) && accion('Break even', x, preguntarBe)];
  const tocado = (x) => registro[G.claveDe(x)]?.estado === 'tocado' && h('div', { className: 'recuadro' }, h('strong', {}, 'Se ejecutó el TP1'),
    p(`Podés pasar el stop a tu entrada, ${precio(x.avgPrice)}.`), accion('Pasar stop a break even', x, moverBe, 'principal'));

  /** La operación de la moneda que se está mirando, debajo del gráfico. */
  function pintar() {
    const caja = document.querySelector('#mi-posicion');
    if (!caja) return;
    const symbol = document.querySelector('#v-operar [name=symbol]')?.value;
    const { cuenta } = estado();
    caja.replaceChildren(...(cuenta?.posiciones || []).filter((x) => x.symbol === symbol).map((x) => h('div', { className: 'fila' },
      h('div', { className: 'linea' }, h('strong', {}, `Tu ${x.posSide} abierto`), h('strong', { className: signo(Number(x.unrealisedPnl)) }, `${conSigno(x.unrealisedPnl)} USDT`)),
      ...G.tpsDe(x, cuenta.estrategias).map((t, i) => linea(`TP${i + 1}, cierra ${t.qty || 'todo'}`, precio(t.precio))),
      ...[G.stopsDe(x, cuenta.estrategias)[0]].map((e) => linea('Stop', e ? precio(e.stopLoss) : 'Sin stop', e ? '' : 'alerta')),
      tocado(x), h('div', { className: 'botones' }, ...botones(x).filter(Boolean)))));
  }

  /** Prende o apaga lo que la terminal puede hacer cerrada. Sin nada prendido, el permiso se borra del celular. */
  async function apagarAuto(...cuales) {
    for (const m of cuales.length ? cuales : Object.keys(AUTO)) localStorage.removeItem(AUTO[m]);
    await (auto('be') || auto('baja') ? cambiarModos({ be: auto('be'), baja: auto('baja') }) : borrarPermiso());
  }
  const EXPLICA = {
    be: ['Break even automático', 'Cuando se ejecute el TP1, el stop pasa solo a tu entrada, aunque la terminal esté cerrada o bloqueada.'],
    baja: ['Baja automática', 'Cuando venza una entrada que mandaste desde una señal, se cancela sola aunque la terminal esté cerrada o bloqueada.'],
  };
  async function prenderAuto(modo) {
    const si = await preguntar(EXPLICA[modo][0], [p(EXPLICA[modo][1]),
      p('Para eso este celular guarda un permiso para firmar en Bitget sin pedir la huella. Tu clave no sale del celular ni va a otro servidor, y no tiene permiso de retiro.'),
      p('Mientras esté prendido, alguien con tu celular desbloqueado podría aprovechar ese permiso. Apagalo cuando no lo uses.', 'alerta'),
      p('Se revisa cada 2 minutos, más o menos. Necesita internet y que el ahorro de batería no frene el navegador. Si no puede, te avisa para hacerlo a mano.', 'suave')], 'Prender automático');
    if (!si) return;
    await guardarPermiso(estado().sesion, { be: auto('be'), baja: auto('baja'), [modo]: true });
    localStorage.setItem(AUTO[modo], '1');
    avisar('Automático prendido');
  }
  function elegirAuto(modo, texto, aMano, sola) {
    const caja = opciones(`modo-${modo}`, texto, [['mano', aMano], ['auto', sola]]);
    for (const i of caja.querySelectorAll('input')) i.checked = (i.value === 'auto') === auto(modo);
    caja.addEventListener('change', async (e) => {
      try { await (e.target.value === 'auto' ? prenderAuto(modo) : apagarAuto(modo)); } catch (error) { avisar(error.message); }
      verCuenta();
    });
    return caja;
  }
  function panel() {
    const { cuenta } = estado();
    const cambiar = (tarea) => (e) => conBoton(e.currentTarget, async () => { try { await tarea(); } finally { conAvisos = await A.activos(); verCuenta(); } });
    const seguidas = [...(cuenta?.posiciones || []).map((x) => linea(titulo(x), 'abierta')),
      ...G.esperando(cuenta?.ordenes || []).map(({ o, posSide }) => linea(`${o.symbol} ${posSide}`, venceDe(o) ? `espera hasta ${fecha(venceDe(o))}` : 'espera, sin vencimiento'))];
    const partes = [h('h2', {}, 'En seguimiento'), ...(seguidas.length ? seguidas : [p('Cuando abras una operación o dejes una entrada esperando, aparece acá sola.', 'suave')])];
    if (!conAvisos) return [...partes, p('Con los avisos activados te llega al celular si se ejecuta el TP1, si el precio llega a tu entrada, si la entrada vence y si hay salida por giro.', 'suave'), boton('Activar avisos', cambiar(A.activar))];
    return [...partes, p('Avisos activados: TP1, llegada a la entrada, entrada vencida y salida por giro.', 'suave'),
      elegirAuto('be', 'Stop a break even cuando toca el TP1', 'Lo confirmo yo', 'Automático'),
      elegirAuto('baja', 'Dar de baja la entrada vencida', 'Con la terminal abierta', 'También cerrada'),
      boton('Apagar avisos', cambiar(async () => { await apagarAuto(); await A.apagar(); }), 'chico')];
  }
  /** Lo que se ve con la terminal bloqueada. */
  const PIDE = { be: (s) => `pasar el stop de ${s} a break even`, giro: (s) => `decidir qué hacer con ${s}: hay salida por giro`, vence: (s) => `dar de baja la entrada vencida de ${s}`, entro: (s) => `ver si entró tu orden de ${s}` };
  const enBloqueada = () => [
    pendiente && p(`Desbloqueá para ${PIDE[pendiente.que](pendiente.symbol)}.`, 'alerta'),
    (auto('be') || auto('baja')) && h('div', { className: 'recuadro' }, h('strong', {}, 'Automático prendido'),
      p(`${[auto('be') && 'Break even', auto('baja') && 'Baja de entradas vencidas'].filter(Boolean).join(' y ')}. Sigue activo con la terminal bloqueada.`),
      boton('Apagar', (e) => conBoton(e.currentTarget, async () => { await apagarAuto(); verBloqueada(); }), 'chico'))].filter(Boolean);

  function tomarAviso() {
    const [, que, symbol] = /^#(be|giro|vence|entro)=([A-Z0-9]{2,30})$/.exec(location.hash) || [];
    if (!symbol) return;
    history.replaceState(null, '', location.pathname);
    pendiente = { que, symbol };
    mostrar('cuenta');
  }
  return { alLeer, despues, botones, tocado, panel, enBloqueada, pintar, tomarAviso, lineasDe, mover, anotarEntrada, olvidarEntrada,
    lineasEspera: (symbol) => G.esperando(estado().cuenta?.ordenes || []).filter(({ o }) => o.symbol === symbol).map(({ posSide, ent }) => ({ v: ent, n: `Tu entrada ${posSide}, espera`, c: '#ffd479' })),
    vence: (o) => { const v = venceDe(o); return v && linea('Vence', `${fecha(v)}, se da de baja sola`); },
    textoVence: (v) => ` Si no entró antes del ${fecha(v)}, la terminal la da de baja${auto('baja') ? '' : ' (tiene que estar abierta y desbloqueada; para que lo haga cerrada, activalo en Cuenta)'}.`,
    /** Al borrar la clave: no queda ningún permiso ni aviso en el celular. */
    olvidar: async () => { registro = {}; await apagarAuto(); await guardarRegistro({}); entradas = []; await guardarEntradas([]); await A.apagar(); } };
}
