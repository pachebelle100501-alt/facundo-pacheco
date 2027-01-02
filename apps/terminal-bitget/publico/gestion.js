// Manejo de las operaciones: cerrar todo o una parte, cambiar los TP y el stop, break even después del TP1,
// seguimiento de lo abierto y lo que espera, baja de entradas vencidas y salida por giro.
import * as A from './avisos-tp.js';
import * as E from './enlace.js';
import * as G from './gestion-regla.js';
import * as T from './latino-regla.js';
import * as L from './logica.js';
import { mercado } from './mercado.js';
import * as P from './parciales.js';
import { borrarPermiso, cambiarEntradas, cambiarLatinas, cambiarModos, cambiarPlanes, guardarEnlace, guardarEntradas, guardarPermiso, guardarRegistro, leerEntradas, leerLatinas, leerPlanes, leerRegistro } from './permiso.js';
import { REGLAS, pedido, unirPlanes } from './verde-regla.js';

const AUTO = { be: 'terminal.be.auto', baja: 'terminal.baja.auto', verde: 'terminal.verde.auto', latino: 'terminal.latino.auto' }; // lo que puede hacer sola con la app cerrada
const VERDE_DESDE = 'terminal.verde.desde';
const ORDEN = '/api/v3/trade/place-order';
const CANCELAR = '/api/v3/trade/cancel-order';
const EDITAR = '/api/v3/trade/modify-order';
const ORDENAR = 'terminal.posiciones.orden';
const PARTES = [['100', 'Todo'], ['75', '75 %'], ['50', '50 %'], ['25', '25 %']];
const REINTENTO_MS = 60 * 1000;

export function crearGestion({ ui, estado, pedir, mandarOrden, refrescar, contratoDe, planesDe, guardarPlan, verCuenta, verBloqueada, mostrar }) {
  const { h, p, linea, boton, campo, opciones, signo, conSigno, num, precio, avisar, preguntar, conBoton, fecha } = ui;
  let registro = {};
  let conAvisos = false;
  let enlazada = null; // cuándo se le mandó la última lectura a la app de alertas
  let enlace = null;
  let pendiente = null; // { que, symbol } del aviso que se tocó
  let entradas = []; // las que mandó la terminal con vencimiento
  let latinas = []; // lo abierto desde una señal de Trading Latino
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
      if (!await preguntar('¿Hacer estos cambios?', [real(), ...cambios.map((c) => p(c.texto)), ...resultados({ x, estrategias, plan, cambios })], 'Sí, cambiar')) continue;
      const dudas = await ejecutar(cambios);
      avisar(dudas ? 'Sin respuesta clara de Bitget: revisá los TP y el stop antes de repetir' : 'Cambios hechos');
      return;
    }
  }

  // ---------- TP y stop en el gráfico ----------

  const plata = ({ usdt, aprox }) => `${aprox ? '≈ ' : ''}${conSigno(usdt).replace('-', '−')} USDT`;
  const lineaRatio = (r, nota = '') => r !== null && linea(`Riesgo-beneficio${nota}`, `1 a ${num(r)}`);
  /** Lo que está en juego en una operación o en una orden que espera: stop, todos los TP y ratio. */
  function enJuego({ stop, todos, cuantos, cierran, ratio }) {
    const { patrimonio } = estado().cuenta;
    const deLaCuenta = (v) => (patrimonio > 0 ? ` (${num((Math.abs(v) / patrimonio) * 100)}%)` : '');
    return [stop && linea('Si salta el stop', `${plata(stop)}${deLaCuenta(stop.usdt)}`, signo(stop.usdt)),
      todos ? linea(cuantos > 1 ? `Si toca los ${cuantos} TP` : 'Si toca el TP', `${plata(todos)}${deLaCuenta(todos.usdt)}`, signo(todos.usdt)) : linea('Si toca los TP', 'No tiene TP puestos'),
      lineaRatio(ratio, ', sin comisiones'),
      stop && stop.usdt >= 0 && p('El stop ya está en tu entrada o mejor: no queda pérdida en riesgo.', 'suave'),
      todos && cierran < 0.99 && p(`Los TP cierran el ${num(cierran * 100)}% de la posición; el resto queda abierto.`, 'suave')].filter(Boolean);
  }
  function cuentas(x) {
    const { estrategias, ordenes } = estado().cuenta;
    const plan = planDe(x);
    const espera = plan && ordenes.some((o) => o.clientOid === plan.clientOid && !(Number(o.cumExecQty) > 0)); // esos TP son de otra orden, que todavía no entró
    return enJuego(G.cuentasDe({ x, estrategias, plan: espera ? null : plan }));
  }
  const cuentasOrden = (o) => G.esperando([o]).flatMap((e) => enJuego(G.cuentasDeOrden(e, planDeOrden(o))));
  /** Lo que se gana o se pierde después de los cambios. Con id, solo esa línea y el total. */
  function resultados(datos, id) {
    const { tps, todos, stop } = G.comoQueda(datos);
    const { patrimonio } = estado().cuenta;
    const lineaStop = stop && linea(stop.usdt < 0 ? 'Si salta el stop, perdés' : 'Si salta el stop, ganás', `${plata(stop)}${patrimonio > 0 ? ` (${num((Math.abs(stop.usdt) / patrimonio) * 100)}% de la cuenta)` : ''}`, signo(stop.usdt));
    return [...(id === 'stop' ? [] : tps.filter((t) => !id || t.id === id).map((t) => linea(`Si toca ${id ? 'este TP' : `el ${t.nombre}`}`, plata(t), signo(t.usdt)))),
      id !== 'stop' && tps.length > 1 && linea('Si toca todos los TP', plata(todos), signo(todos.usdt)),
      (!id || id === 'stop') && lineaStop,
      stop && tps.length > 0 && lineaRatio(G.ratio(todos.usdt, -stop.usdt)),
      p('Contado desde tu entrada, sin comisiones.', 'suave')];
  }

  /** Líneas de una posición para el gráfico. Las que tienen id se pueden deslizar. */
  function lineasDe(x) {
    const { estrategias } = estado().cuenta;
    const caso = { x, estrategias, plan: planDe(x) };
    const linea = (id, v, n, c) => ({ id: `${G.claveDe(x)}|${id}`, v: Number(v), n, c, ent: Number(x.avgPrice), plata: (en) => plata(G.resultadoEn(caso, id, en)) });
    return [...G.tpsDe(x, estrategias).map((t, i) => linea(`tp:${t.id}`, t.precio, `TP${i + 1}`, '#4fd18b')),
      ...G.pendientesDe(planDe(x)).map((t) => linea(`pl:${t.i}`, t.precio, `TP${t.i + 1} sin poner`, '#4fd18b')),
      ...G.stopsDe(x, estrategias).slice(0, 1).map((e) => linea('stop', e.stopLoss, 'Stop', '#ff7b7b'))];
  }
  /** Se soltó una línea: muestra el cambio y recién lo manda si se confirma. */
  async function mover(l, valor) {
    try {
      const [symbol, posSide, id] = l.id.split('|');
      const [, orderId, cual] = /^orden:([^:]+):(\w+)$/.exec(id) || [];
      if (orderId) { await editarOrden({ symbol, orderId }, { [cual]: valor }); return; }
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
      if (!await preguntar(`¿Mover en ${titulo(x)}?`, [real(), ...cambios.map((c) => p(c.texto)), ...resultados({ x, estrategias, plan: planDe(x), cambios }, id), tp && linea('Cierra', tp.qty || 'todo lo que quede'), linea('Precio ahora', precio(x.markPrice))], 'Sí, mover')) return;
      avisar(await ejecutar(cambios) ? 'Sin respuesta clara de Bitget: revisá los TP y el stop antes de repetir' : 'Cambio hecho');
    } catch (error) { avisar(error.message); }
  }

  // ---------- Entradas que esperan ----------

  /** Antes de mandar una orden límite, para saber después cuál es y cuándo vence. */
  async function anotarEntrada(e) {
    const nueva = { ...e, vence: e.vence || null, creada: Date.now() };
    entradas = [...entradas, nueva];
    await cambiarEntradas((l) => [...l, nueva]).catch(() => avisar('Este navegador no guarda datos: si se cierra la terminal, la baja automática se pierde'));
  }
  async function olvidarEntrada(clientOid) {
    entradas = entradas.filter((e) => e.clientOid !== clientOid);
    await cambiarEntradas((l) => l.filter((e) => e.clientOid !== clientOid)).catch(() => {});
  }
  /** Lo que se abre desde Trading Latino, para cerrarlo cuando salga el modelo. */
  async function anotarLatina(e) {
    const nueva = { ...e, creada: Date.now() };
    latinas = [...latinas, nueva];
    await cambiarLatinas((l) => [...l, nueva]).catch(() => avisar('Este navegador no guarda datos: esta operación no se va a cerrar sola'));
  }
  async function olvidarLatinas(sirve) {
    latinas = latinas.filter((e) => !sirve(e));
    await cambiarLatinas((l) => l.filter((e) => !sirve(e))).catch(() => {});
  }
  const suyas = (x) => T.latinasDe(latinas, { ...x, demo: estado().sesion?.demo });
  const latina = (x) => auto('latino') && suyas(x).length > 0 && h('div', {}, p('Se cierra sola cuando Trading Latino sale.', 'suave'),
    boton('La cierro yo', (e) => conBoton(e.currentTarget, async () => { const ids = suyas(x).map((y) => y.clientOid); await olvidarLatinas((y) => ids.includes(y.clientOid)); verCuenta(); pintar(); }), 'chico'));
  const venceDe = (o) => entradas.find((e) => e.clientOid === o.clientOid)?.vence;
  async function darDeBaja({ e, orden }) {
    const nombre = `${e.symbol} ${e.posSide}`;
    const r = await pedir('POST', CANCELAR, { category: L.CATEGORIA, orderId: orden.orderId });
    await releer();
    const { ordenes, posiciones } = estado().cuenta;
    if (ordenes.some((o) => o.orderId === orden.orderId)) throw new Error(r.mensaje || 'Bitget todavía la muestra');
    entradas = entradas.map((x) => (x.clientOid === e.clientOid ? { ...x, baja: true } : x));
    await cambiarEntradas((l) => l.map((x) => (x.clientOid === e.clientOid ? { ...x, baja: true } : x))).catch(() => {});
    const entro = posiciones.some((x) => G.claveDe(x) === G.claveDe(e));
    avisar(entro ? `Venció la entrada de ${nombre}. Hay una posición abierta: revisala` : `Venció la entrada de ${nombre} y la di de baja`);
  }

  const planDeOrden = (o) => planesDe(estado().sesion).find((q) => q.clientOid === o.clientOid);
  /** Entrada, stop y TP de las órdenes que esperan, para el gráfico. También se deslizan. */
  function lineasEspera(symbol) {
    return G.esperando(estado().cuenta?.ordenes || []).filter(({ o }) => o.symbol === symbol).flatMap(({ o, posSide, ent }) => {
      const objetivos = G.objetivosDe(o, planDeOrden(o));
      const linea = (id, v, n, c, parte) => ({ id: `${symbol}|${posSide}|orden:${o.orderId}:${id}`, v: Number(v), n, c,
        ...(parte && { ent, plata: (en) => plata({ usdt: (en - ent) * L.lados[posSide].signo * Number(o.qty) * parte, aprox: id !== 'stop' && objetivos.length > 1 }) }) });
      return [linea('entrada', ent, `Entrada ${posSide}, espera`, '#ffd479'), Number(o.stopLoss) > 0 && linea('stop', o.stopLoss, 'Stop', '#ff7b7b', 1),
        ...objetivos.map((v, i) => linea(`tp${i}`, v, `TP${i + 1}`, '#4fd18b', 1 / objetivos.length))].filter(Boolean);
    });
  }
  /** Cambia una orden que espera. Con directo ({ campo: valor }, lo que se deslizó en el gráfico) va derecho a la confirmación. */
  async function editarOrden(o0, directo) {
    const { symbol, orderId } = o0;
    const [contrato, tramos] = await Promise.all([contratoDe(symbol), mercado('position-tier', { symbol })]);
    let valores = directo || {};
    let error = '';
    for (;;) {
      await releer();
      const { ordenes, patrimonio, holdMode } = estado().cuenta;
      const [espera] = G.esperando(ordenes.filter((y) => y.orderId === orderId));
      if (!espera) throw new Error('Esa orden ya no está esperando: entró o se canceló');
      const { o, posSide, ent } = espera;
      const plan = planDeOrden(o);
      const [t] = await mercado('tickers', { symbol });
      const ahora = Number(t?.lastPrice);
      const objetivos = G.objetivosDe(o, plan);
      const valor = (k, v) => valores[k] ?? String(v ?? '');
      const de = { entrada: valor('entrada', o.price), cantidad: valor('cantidad', o.qty), stop: valor('stop', Number(o.stopLoss) > 0 ? o.stopLoss : ''), ...Object.fromEntries([0, 1, 2].map((i) => [`tp${i}`, valor(`tp${i}`, objetivos[i])])) };
      if (!directo) {
        const campoDe = (texto, name) => campo(texto, { name, inputMode: 'decimal', value: de[name] });
        const escrito = await preguntar(`Editar ${symbol} ${posSide}`, [error && p(error, 'alerta'), linea('Precio ahora', precio(ahora)),
          campoDe('Precio de entrada', 'entrada'), campoDe(`Cantidad (${symbol.replace(/USDT$/, '')})`, 'cantidad'), campoDe('Stop', 'stop'),
          ...[0, 1, 2].map((i) => campoDe(`TP${i + 1} (opcional)`, `tp${i}`))], 'Revisar cambios');
        if (!escrito) return;
        valores = escrito;
        Object.assign(de, escrito);
      }
      let edicion, apertura;
      try {
        const entrada = L.leerNumero(de.entrada, 'Precio de entrada');
        const quiere = [0, 1, 2].flatMap((i) => (de[`tp${i}`].trim() ? [L.leerNumero(de[`tp${i}`], `TP${i + 1}`)] : []));
        const redondo = Number(L.aMultiplo(entrada, contrato.priceMultiplier));
        // Las mismas revisiones que una orden nueva: mínimos, lado de cada precio, tamaño y liquidación antes del stop. El apalancamiento no se toca.
        apertura = L.armarApertura({ contrato, precioActual: ahora, posSide, tipo: 'limit', precio: entrada, stop: L.leerNumero(de.stop, 'Stop'), objetivos: quiere, repartir: P.repartir,
          tramos, patrimonio, usdt: L.leerNumero(de.cantidad, 'Cantidad') * redondo, apalancamiento: 1, holdMode, clientOid: L.nuevoClientOid() });
        edicion = G.armarEdicion({ o, plan, objetivos: quiere, apertura });
        if (quiere.length > 1 && !o.clientOid) throw new Error('Esta orden acepta un solo TP');
        error = '';
      } catch (e) { if (directo) throw e; error = e.message; continue; }
      if (!edicion.textos.length) { avisar('No cambiaste nada'); return; }
      const { resumen, partes } = apertura;
      const entraYa = (ahora - resumen.entrada) * L.lados[posSide].signo <= 0;
      if (!await preguntar(`¿Cambiar la orden de ${symbol} ${posSide}?`, [real(), ...edicion.textos.map((x) => p(x)),
        linea('Tamaño', `${num(resumen.nominal)} USDT (${resumen.qty})`),
        linea('Si salta el stop, perdés', `−${num(resumen.perdida)} USDT (${num((resumen.perdida / patrimonio) * 100)}% de la cuenta)`, 'baja'),
        ...partes.map((x, i) => linea(`Si toca el TP${i + 1}`, `${conSigno(x.ganancia)} USDT`, signo(x.ganancia))),
        partes.length > 1 && linea('Si toca todos los TP', `${conSigno(resumen.ganancia)} USDT`, signo(resumen.ganancia)),
        lineaRatio(G.ratio(resumen.ganancia, resumen.perdida)),
        entraYa && p('El precio ya pasó esa entrada: la orden entra apenas la cambies.', 'alerta'),
        p('Con comisiones aproximadas.', 'suave')], 'Sí, cambiar')) { if (directo) return; continue; }
      const base = plan || P.crearPlan({ orden: { clientOid: o.clientOid, symbol }, partes, posSide, contrato, demo: estado().sesion.demo, ahora: Date.now() });
      const guardarTp = () => { if (base) guardarPlan(o.clientOid, edicion.objetivos.length > 1 ? { ...base, objetivos: edicion.objetivos } : null); };
      if (edicion.datos) {
        const r = await pedir('POST', EDITAR, edicion.datos);
        if (r.tipo === 'rechazo') throw new Error(`No se cambió. ${r.mensaje}`);
        if (r.tipo === 'ok') guardarTp(); // antes de volver a leer: si entró en el acto, los TP salen con los precios nuevos
        let visto = false;
        for (let i = 0; i < 3 && !visto; i++) {
          if (i) await new Promise((listo) => setTimeout(listo, 1000));
          await releer();
          const queda = estado().cuenta.ordenes.find((y) => y.orderId === orderId);
          visto = queda ? G.yaCambio(queda, edicion.datos) : r.tipo === 'ok'; // si ya no espera, es que entró
        }
        if (!visto) { avisar('Bitget todavía no muestra el cambio: revisá la orden antes de repetir'); return; }
      }
      guardarTp();
      await releer();
      avisar('Orden cambiada');
      return;
    }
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
      // Los TP de lo que abrió sola con la terminal cerrada pasan a esta lista.
      const suyos = (await leerPlanes()).filter((q) => Boolean(q.demo) === Boolean(sesion.demo));
      const unidos = unirPlanes(suyos, planesDe(sesion));
      for (const u of unidos) guardarPlan(u.id, u.app);
      if (unidos.length) await cambiarPlanes((l) => l.flatMap((q) => { const u = unidos.find((v) => v.id === q.clientOid); return u ? (u.cerrada ? [u.cerrada] : []) : [q]; }));
      registro = G.avanzarBe(await leerRegistro(), { ...cuenta, planes: planesDe(sesion), ahora: Date.now() });
      await guardarRegistro(registro);
      await cambiarEntradas((l) => G.limpiarEntradas(l, cuenta.ordenes, Date.now()));
      entradas = await leerEntradas();
      await cambiarLatinas((l) => T.limpiar(l, { ...cuenta, demo: sesion.demo }, Date.now()));
      latinas = await leerLatinas();
      conAvisos = await A.activos();
      if (conAvisos) A.sincronizar({ seguir: [...(auto('verde') ? [pedido(Number(localStorage.getItem(VERDE_DESDE)))] : []), ...G.paraAvisos(registro, cuenta), ...G.entradasParaAvisos(entradas, cuenta.ordenes, planesDe(sesion))].slice(0, 12), monedas: G.monedasDe(cuenta) }).catch(() => {}); // se reintenta en la próxima lectura
      if (!sesion.demo) {
        enlace = await E.direccion();
        E.publicar(G.paraEnlace(cuenta, planesDe(sesion)), { hora: cuenta.hora, avisos: conAvisos }).then((t) => { enlazada = t; }, () => {}); // se reintenta en la próxima lectura
      }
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
      ...cuentas(x), tocado(x), latina(x), h('div', { className: 'botones' }, ...botones(x).filter(Boolean)))),
    ...G.esperando(cuenta?.ordenes || []).filter(({ o }) => o.symbol === symbol).map(({ o, posSide, ent }) => h('div', { className: 'fila' },
      linea(`Tu entrada ${posSide}, espera`, `${o.qty} a ${precio(ent)}`), ...cuentasOrden(o), h('div', { className: 'botones' }, ...botonesOrden(o)))));
  }
  const botonesOrden = (o) => (G.esperando([o]).length ? [accion('Editar', o, (y) => editarOrden(y))] : []);

  // Con una sola posición no hay nada que ordenar.
  let filtro = 'todas';
  const orden = () => ({ por: localStorage.getItem(ORDENAR) || 'tam', ver: filtro });
  const ordenadas = (posiciones) => (posiciones.length > 1 ? G.ordenarPosiciones(posiciones, orden()) : posiciones);
  function verOrden(posiciones) {
    if (posiciones.length < 2) return [];
    const elegir = (nombre, texto, lista, actual, alElegir) => {
      const caja = opciones(nombre, texto, lista);
      for (const i of caja.querySelectorAll('input')) i.checked = i.value === actual;
      caja.addEventListener('change', (e) => { alElegir(e.target.value); verCuenta(); });
      return caja;
    };
    const { por, ver } = orden();
    return [elegir('pos-orden', 'De mayor a menor por', [['tam', 'Tamaño'], ['pnl', 'PNL'], ['roi', 'ROI']], por, (v) => localStorage.setItem(ORDENAR, v)),
      elegir('pos-ver', 'Mostrar', [['todas', 'Todas'], ['gana', 'Ganando'], ['pierde', 'Perdiendo']], ver, (v) => { filtro = v; }),
      !ordenadas(posiciones).length && p(`No hay posiciones ${ver === 'gana' ? 'ganando' : 'perdiendo'} ahora.`, 'suave')].filter(Boolean);
  }
  const roi = (x) => { const r = G.roiDe(x); return r === null ? null : linea('ROI', `${conSigno(r)}%`, signo(r)); };

  const losModos = () => Object.fromEntries(Object.keys(AUTO).map((m) => [m, auto(m)]));
  /** Prende o apaga lo que la terminal puede hacer cerrada. Sin nada prendido, el permiso se borra del celular. */
  async function apagarAuto(...cuales) {
    for (const m of cuales.length ? cuales : Object.keys(AUTO)) localStorage.removeItem(AUTO[m]);
    const modos = losModos();
    await (Object.values(modos).some(Boolean) ? cambiarModos(modos) : borrarPermiso());
  }
  const EXPLICA = {
    be: ['Break even automático', 'Cuando se ejecute el TP1, el stop pasa solo a tu entrada, aunque la terminal esté cerrada o bloqueada.'],
    baja: ['Baja automática', 'Cuando venza una entrada que mandaste desde una señal, se cancela sola aunque la terminal esté cerrada o bloqueada.'],
    verde: ['Abrir solas las compras en verde', 'Cuando salga una compra en semáforo verde nueva, la terminal manda la orden REAL a Bitget sin preguntarte, aunque esté cerrada o bloqueada. Las demás señales siguen a mano.'],
    latino: ['Salir solo con Trading Latino', 'Cuando el modelo de Trading Latino sale por giro, la terminal cierra a mercado la operación REAL que abriste desde esa señal, sin preguntarte, aunque esté cerrada o bloqueada.'],
  };
  const DETALLE = { verde: () => [
    linea('Si salta el stop, perdés', `${REGLAS.riesgo} % de la cuenta`), linea('Apalancamiento', 'El máximo del contrato'), linea('Margen', 'Cruzado'), linea('Cantidad de operaciones', 'Sin tope'),
    linea('No abre si el MMR pasa', `${REGLAS.mmr} %`), linea('No abre si todos los stops juntos pasan', `${REGLAS.juntos} % de la cuenta`),
    p('Va con stop y los 3 TP, y se da de baja si no entró en 12 horas. No abre si ya tenés algo en esa moneda, si alguna posición no tiene stop o si el mínimo de Bitget arriesga más de 1 %.', 'suave'),
    p('El stop sale a mercado: con un movimiento brusco podés perder más de 1 %. No la cierra por tiempo: el plan medido sale a los 7 días y eso queda a mano. Apagarlo no cierra ni cancela lo que ya abrió.', 'alerta')],
  latino: () => [p('Vale para lo que abras con una señal de Trading Latino desde esta terminal: en Cuenta, cada una dice «Se cierra sola». El stop y el objetivo ya quedan puestos en Bitget. También da de baja esas entradas si vencen sin entrar.', 'suave'),
    p('Medido en 90 días, salir con el modelo dio casi lo mismo que esperar al objetivo o al stop: las dos formas perdieron en promedio.', 'suave'),
    p('No toca lo que abriste por tu cuenta ni una operación a la que le sumaste a mano: ahí solo te avisa. En cada operación podés elegir «La cierro yo».', 'suave')] };
  async function prenderAuto(modo) {
    const si = await preguntar(EXPLICA[modo][0], [...(modo === 'verde' || modo === 'latino' ? [real()] : []), p(EXPLICA[modo][1]), ...(DETALLE[modo]?.() || []),
      p('Para eso este celular guarda un permiso para firmar en Bitget sin pedir la huella. Tu clave no sale del celular ni va a otro servidor, y no tiene permiso de retiro.'),
      p('Mientras esté prendido, alguien con tu celular desbloqueado podría aprovechar ese permiso. Apagalo cuando no lo uses.', 'alerta'),
      p('Se revisa cada 2 minutos, más o menos. Necesita internet y que el ahorro de batería no frene el navegador. Si no puede, te avisa para hacerlo a mano.', 'suave')], 'Prender automático');
    if (!si) return;
    await guardarPermiso(estado().sesion, { ...losModos(), [modo]: true });
    if (modo === 'verde') localStorage.setItem(VERDE_DESDE, String(Date.now())); // las señales de antes no se abren
    localStorage.setItem(AUTO[modo], '1');
    if (modo === 'verde') refrescar(); // le avisa al servidor de avisos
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
    if (enlace) {
      partes.push(p(`La app de alertas sigue esta misma lista${enlazada ? `. Última lectura enviada: ${fecha(enlazada)}` : ''}. Se actualiza cada vez que la terminal lee tu cuenta.`, 'suave'),
        h('p', {}, h('a', { href: enlace, target: '_blank', rel: 'noopener noreferrer' }, 'Enlazar con la app de alertas (una vez por aparato)')),
        boton('Copiar el enlace', () => navigator.clipboard.writeText(enlace).then(() => avisar('Copiado. En la app de alertas: Pegar el enlace'), () => avisar('No se pudo copiar: usá el enlace de arriba')), 'chico'),
        p('Si abrís la app de alertas desde su ícono y no quedó enlazada, copiá el enlace y pegalo ahí. No lo compartas: deja ver tus operaciones abiertas.', 'suave'));
    }
    if (!conAvisos) return [...partes, p('Con los avisos activados te llega al celular si se ejecuta el TP1, si el precio llega a tu entrada, si la entrada vence y si hay salida por giro.', 'suave'), boton('Activar avisos', cambiar(A.activar))];
    return [...partes, p('Avisos activados: TP1, llegada a la entrada, entrada vencida y salida por giro.', 'suave'),
      elegirAuto('be', 'Stop a break even cuando toca el TP1', 'Lo confirmo yo', 'Automático'),
      elegirAuto('baja', 'Dar de baja la entrada vencida', 'Con la terminal abierta', 'También cerrada'),
      elegirAuto('verde', 'Abrir las compras en semáforo verde', 'Las mando yo', 'Automático'),
      elegirAuto('latino', 'Salida de Trading Latino', 'La hago yo', 'Automática'),
      boton('Apagar avisos', cambiar(async () => { await apagarAuto(); await A.apagar(); }), 'chico')];
  }
  /** Lo que se ve con la terminal bloqueada. */
  const PIDE = { be: (s) => `pasar el stop de ${s} a break even`, giro: (s) => `decidir qué hacer con ${s}: hay salida por giro`, vence: (s) => `dar de baja la entrada vencida de ${s}`, entro: (s) => `ver si entró tu orden de ${s}` };
  const enBloqueada = () => [
    pendiente && p(`Desbloqueá para ${PIDE[pendiente.que](pendiente.symbol)}.`, 'alerta'),
    Object.keys(AUTO).some(auto) && h('div', { className: 'recuadro' }, h('strong', {}, 'Automático prendido'),
      p(`${[auto('verde') && 'Compras en verde', auto('latino') && 'Salida de Trading Latino', auto('be') && 'Break even', auto('baja') && 'Baja de entradas vencidas'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1')}. Sigue activo con la terminal bloqueada.`),
      boton('Apagar', (e) => conBoton(e.currentTarget, async () => { await apagarAuto(); verBloqueada(); }), 'chico'))].filter(Boolean);

  function tomarAviso() {
    const [, que, symbol] = /^#(be|giro|vence|entro)=([A-Z0-9]{2,30})$/.exec(location.hash) || [];
    if (!symbol) return;
    history.replaceState(null, '', location.pathname);
    pendiente = { que, symbol };
    mostrar('cuenta');
  }
  return { alLeer, despues, botones, tocado, panel, enBloqueada, pintar, tomarAviso, lineasDe, mover, anotarEntrada, olvidarEntrada, anotarLatina, olvidarLatina: (id) => olvidarLatinas((e) => e.clientOid === id), latina, lineasEspera, botonesOrden, ordenadas, verOrden, roi, cuentas, cuentasOrden, lineaRatio, ratio: G.ratio, ratioDePlan: G.ratioDePlan,
    vence: (o) => { const v = venceDe(o); return v && linea('Vence', `${fecha(v)}, se da de baja sola`); },
    textoVence: (v) => ` Si no entró antes del ${fecha(v)}, la terminal la da de baja${auto('baja') ? '' : ' (tiene que estar abierta y desbloqueada; para que lo haga cerrada, activalo en Cuenta)'}.`,
    /** Al borrar la clave: no queda ningún permiso ni aviso en el celular. */
    olvidar: async () => { registro = {}; await apagarAuto(); await guardarRegistro({}); entradas = []; await guardarEntradas([]); latinas = []; await cambiarLatinas(() => []); await guardarEnlace(undefined); enlace = null; enlazada = null; await A.apagar(); } };
}
