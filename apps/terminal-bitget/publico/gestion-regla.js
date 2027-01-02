// Cambios sobre una operación abierta: TP, stop, cierre por partes y break even. Sin red ni pantalla, para poder probarlo todo.
// Lo usan la pantalla (gestion.js) y el aviso con la app cerrada (sw.js).
import { aMultiplo, armarCierre, armarStop, CATEGORIA, lados, leerNumero, paraCerrar } from './logica.js';

const MODIFICAR = '/api/v3/trade/modify-strategy-order';
const PONER = '/api/v3/trade/place-strategy-order';
const QUITAR = '/api/v3/trade/cancel-strategy-order';
const igual = (a, b) => Math.abs(Number(a) / Number(b) - 1) < 1e-6;
export const claveDe = (x) => `${x.symbol}|${x.posSide}`;
const deLaPosicion = (x, estrategias) => estrategias.filter((e) => e.symbol === x.symbol && (!e.posSide || !lados[e.posSide] || e.posSide === x.posSide) && (!e.type || e.type === 'tpsl'));

/** Los TP puestos en Bitget, del más cercano al más lejano. qty null: cierra todo lo que quede. */
export function tpsDe(x, estrategias) {
  return deLaPosicion(x, estrategias).filter((e) => Number(e.takeProfit) > 0)
    .map((e) => ({ id: e.orderId, precio: Number(e.takeProfit), qty: Number(e.qty) > 0 && Number(e.qty) < Number(x.total) ? String(e.qty) : null, e }))
    .sort((a, b) => (a.precio - b.precio) * lados[x.posSide].signo);
}
export const stopsDe = (x, estrategias) => deLaPosicion(x, estrategias).filter((e) => Number(e.stopLoss) > 0);

/** TP de un plan que todavía no están en Bitget: [{i, precio, falla}]. El último viaja con la orden, no va acá. */
export const pendientesDe = (plan) => (plan ? plan.objetivos.slice(0, -1).flatMap((precio, i) => (plan.puestos.includes(i) ? [] : [{ i, precio: Number(precio), falla: plan.fallas[i] }])) : []);

/** Lo que se manda para cambiar un TP o un stop. Lleva siempre los dos precios, para no perder el que no cambia. */
export function cuerpoModificar(x, e, { takeProfit, stopLoss }) {
  // Al ejecutarse un TP la posición se achica, pero el stop conserva la cantidad original. Si se manda esa, Bitget rechaza el cambio (25157).
  const entra = Number(e.qty) > 0 && Number(e.qty) <= Number(x.total);
  const nuevo = { orderId: e.orderId, qty: String(entra ? e.qty : x.total) };
  for (const [lado, precio, corto, cambio] of [['takeProfit', e.takeProfit, 'tp', takeProfit], ['stopLoss', e.stopLoss, 'sl', stopLoss]]) {
    if (!cambio && !(Number(precio) > 0)) continue;
    nuevo[lado] = String(cambio || precio);
    const limite = !cambio && e[`${corto}OrderType`] === 'limit' && Number(e[`${corto}LimitPrice`]) > 0;
    nuevo[`${corto}OrderType`] = limite ? 'limit' : 'market';
    if (limite) nuevo[`${corto}LimitPrice`] = String(e[`${corto}LimitPrice`]);
    if (/^(market|mark)$/.test(e[`${corto}TriggerBy`])) nuevo[`${corto}TriggerBy`] = e[`${corto}TriggerBy`];
  }
  return nuevo;
}

const enPalabras = (n) => Number(n).toLocaleString('es-AR', { maximumSignificantDigits: 7 });

/**
 * Compara lo escrito con lo que hay y devuelve los pedidos, en orden: [{texto, camino, datos}] o {texto, plan} si el TP espera en el celular.
 * valores: 'tp:<orderId>', 'pl:<i>', 'stop', 'nuevo' y 'parte' (% de la posición).
 */
export function armarCambios({ x, estrategias, plan, valores, contrato, holdMode, nuevoId }) {
  const { signo, cerrar } = lados[x.posSide];
  const marca = Number(x.markPrice);
  const alPrecio = (escrito, nombre) => {
    const v = aMultiplo(leerNumero(escrito, nombre), contrato.priceMultiplier);
    if ((Number(v) - marca) * signo <= 0) throw new Error(`${nombre}: tiene que quedar ${signo > 0 ? 'arriba' : 'abajo'} del precio actual (${enPalabras(marca)})`);
    return v;
  };
  const cambios = [];
  const modificar = new Map(); // orderId → { e, takeProfit, stopLoss, textos }
  const anotar = (e, cual, precio, texto) => { const m = modificar.get(e.orderId) || { e, textos: [] }; m[cual] = precio; m.textos.push(texto); modificar.set(e.orderId, m); };

  const stops = stopsDe(x, estrategias);
  const actual = stops.find((e) => !(Number(e.qty) > 0 && Number(e.qty) < Number(x.total))) || stops[0];
  const escrito = String(valores.stop ?? '').trim();
  if (!escrito && actual) throw new Error('El stop no puede quedar vacío: te dejaría sin protección');
  if (escrito && !(actual && Number(escrito.replace(',', '.')) === Number(actual.stopLoss))) {
    const orden = armarStop(x, contrato, leerNumero(escrito, 'Stop'), holdMode, nuevoId());
    if (actual) anotar(actual, 'stopLoss', orden.stopLoss, `Stop: de ${enPalabras(actual.stopLoss)} a ${enPalabras(orden.stopLoss)}`);
    else cambios.push({ texto: `Stop nuevo en ${enPalabras(orden.stopLoss)}`, camino: PONER, datos: orden });
  }

  const quitar = [];
  tpsDe(x, estrategias).forEach((t, n) => {
    const v = String(valores[`tp:${t.id}`] ?? t.precio).trim();
    const nombre = `TP${n + 1}`;
    if (!v) {
      if (Number(t.e.stopLoss) > 0) throw new Error(`${nombre} va junto con el stop: lo podés mover, pero no sacar`);
      quitar.push({ texto: `Sacar ${nombre} (${enPalabras(t.precio)})`, camino: QUITAR, datos: { orderId: t.id } });
    } else if (Number(v.replace(',', '.')) !== t.precio) {
      const nuevo = alPrecio(v, nombre);
      anotar(t.e, 'takeProfit', nuevo, `${nombre}: de ${enPalabras(t.precio)} a ${enPalabras(nuevo)}`);
    }
  });
  for (const m of modificar.values()) cambios.push({ texto: m.textos.join('. '), camino: MODIFICAR, datos: cuerpoModificar(x, m.e, m) });
  cambios.push(...quitar);

  const espera = pendientesDe(plan).filter((t) => String(valores[`pl:${t.i}`] ?? t.precio).trim() !== String(t.precio));
  if (espera.length) {
    const objetivos = [...plan.objetivos];
    for (const t of espera) objetivos[t.i] = Number(alPrecio(valores[`pl:${t.i}`], `TP${t.i + 1}`));
    if (objetivos.some((o, i) => i && (o - objetivos[i - 1]) * signo <= 0)) throw new Error('Los TP van del más cercano al más lejano');
    cambios.push({ texto: espera.map((t) => `TP${t.i + 1} (todavía sin poner): de ${enPalabras(t.precio)} a ${enPalabras(objetivos[t.i])}`).join('. '), plan: { ...plan, objetivos } });
  }

  if (String(valores.nuevo ?? '').trim()) {
    const takeProfit = alPrecio(valores.nuevo, 'TP nuevo');
    const { qty, todo } = parteDe(x, leerNumero(valores.parte, 'Qué parte cierra'), contrato);
    if (qty * Math.min(Number(takeProfit), marca) < Number(contrato.minOrderAmount || 0)) throw new Error(`TP nuevo: esa parte no llega al mínimo de Bitget (${enPalabras(contrato.minOrderAmount)} USDT)`);
    cambios.push({ texto: `TP nuevo en ${enPalabras(takeProfit)}: cierra ${todo ? 'todo' : qty}`, camino: PONER, datos: {
      category: CATEGORIA, symbol: x.symbol, type: 'tpsl', tpslMode: 'partial', side: cerrar, ...paraCerrar(x.posSide, holdMode),
      qty, marginMode: x.marginMode || 'crossed', takeProfit, tpOrderType: 'market', clientOid: nuevoId() } });
  }
  return cambios;
}

// ---------- Cuánto se gana o se pierde ----------

const enPlata = (x, precio, qty) => (Number(precio) - Number(x.avgPrice)) * lados[x.posSide].signo * qty;
/** Cuánto cierra cada TP que falta poner. Son partes iguales de lo que no tiene TP propio: es aproximado hasta que se pongan. */
function pendienteCadaUno(x, estrategias, plan) {
  const libre = Number(x.total) - tpsDe(x, estrategias).reduce((a, t) => a + Number(t.qty || 0), 0);
  return Math.max(0, libre) / (pendientesDe(plan).length + 1);
}
/** Resultado de una línea ('tp:<orderId>', 'pl:<i>' o 'stop') si se ejecuta en ese precio: { qty, usdt, aprox }. Sin comisiones. */
export function resultadoEn({ x, estrategias, plan }, id, precio) {
  const { signo } = lados[x.posSide];
  const total = Number(x.total);
  if (id === 'stop') return { qty: total, usdt: enPlata(x, precio, total), aprox: false };
  const cada = pendienteCadaUno(x, estrategias, plan);
  if (id.startsWith('pl:')) return { qty: cada, usdt: enPlata(x, precio, cada), aprox: true };
  const puestos = tpsDe(x, estrategias);
  const este = puestos.find((t) => `tp:${t.id}` === id);
  if (!este) return null;
  // El que cierra todo se queda con lo que no cerraron antes los más cercanos.
  const antes = (v) => (precio - v) * signo > 0;
  const espera = este.qty ? [] : pendientesDe(plan).filter((t) => antes(t.precio));
  const qty = este.qty ? Number(este.qty) : Math.max(0, total - espera.length * cada
    - puestos.filter((t) => t !== este && t.qty && antes(t.precio)).reduce((a, t) => a + Number(t.qty), 0));
  return { qty, usdt: enPlata(x, precio, qty), aprox: espera.length > 0 };
}
/** Cómo quedan los TP y el stop después de esos cambios: { tps: [{ id, nombre, precio, qty, usdt, aprox }], todos, stop }. */
export function comoQueda({ x, estrategias, plan, cambios }) {
  let lista = estrategias;
  let despues = plan;
  cambios.forEach(({ camino, datos, plan: nuevo }, i) => {
    if (nuevo) despues = nuevo;
    else if (camino === MODIFICAR) lista = lista.map((e) => (e.orderId === datos.orderId ? { ...e, ...datos } : e));
    else if (camino === QUITAR) lista = lista.filter((e) => e.orderId !== datos.orderId);
    else if (camino === PONER) lista = [...lista, { ...datos, posSide: x.posSide, orderId: `nuevo${i}` }];
  });
  const caso = { x, estrategias: lista, plan: despues };
  const tps = [...tpsDe(x, lista).map((t) => [`tp:${t.id}`, t.precio]), ...pendientesDe(despues).map((t) => [`pl:${t.i}`, t.precio])]
    .sort((a, b) => (a[1] - b[1]) * lados[x.posSide].signo)
    .map(([id, precio], i) => ({ id, nombre: `TP${i + 1}`, precio, ...resultadoEn(caso, id, precio) }));
  const stop = stopsDe(x, lista)[0];
  return { tps, todos: { usdt: tps.reduce((a, t) => a + t.usdt, 0), aprox: tps.some((t) => t.aprox) },
    stop: stop ? { precio: Number(stop.stopLoss), ...resultadoEn(caso, 'stop', Number(stop.stopLoss)) } : null };
}

/** Cuántas veces lo que se arriesga se puede ganar. null si falta un lado o no hay nada en riesgo. */
export const ratio = (gana, pierde) => (gana > 0 && pierde > 0 ? gana / pierde : null);
/** El mismo ratio solo con precios, para antes de abrir: los TP cierran partes iguales. null si algún precio está del lado equivocado. */
export function ratioDePlan({ posSide, stop, objetivos }, entrada) {
  const { signo } = lados[posSide];
  if (!(entrada > 0 && stop > 0) || !objetivos.length || objetivos.some((o) => (o - entrada) * signo <= 0)) return null;
  return ratio(objetivos.reduce((a, o) => a + (o - entrada) * signo, 0) / objetivos.length, (entrada - stop) * signo);
}
/** Una operación abierta: qué pasa si salta el stop y si se cumplen todos los TP. cierran: la parte que se llevan los TP, de 0 a 1. */
export function cuentasDe(caso) {
  const { tps, todos, stop } = comoQueda({ ...caso, cambios: [] });
  return { stop, todos: tps.length ? todos : null, cuantos: tps.length, cierran: Math.min(1, tps.reduce((a, t) => a + t.qty, 0) / Number(caso.x.total)),
    ratio: stop && tps.length ? ratio(todos.usdt, -stop.usdt) : null };
}
/** Lo mismo para una orden que todavía espera. */
export function cuentasDeOrden({ o, posSide, ent }, plan) {
  const objetivos = objetivosDe(o, plan);
  const en = (v) => (v - ent) * lados[posSide].signo * Number(o.qty);
  const stop = Number(o.stopLoss) > 0 ? { usdt: en(Number(o.stopLoss)), aprox: false } : null;
  const todos = objetivos.length ? { usdt: objetivos.reduce((a, v) => a + en(v), 0) / objetivos.length, aprox: objetivos.length > 1 } : null;
  return { stop, todos, cuantos: objetivos.length, cierran: 1, ratio: stop && todos ? ratio(todos.usdt, -stop.usdt) : null };
}

/** Cantidad para un % de la posición, redondeada hacia abajo como exige el contrato. */
export function parteDe(x, porcentaje, contrato) {
  if (!(porcentaje > 0 && porcentaje <= 100)) throw new Error('La parte va de 1 a 100 %');
  if (porcentaje === 100) return { qty: String(x.total), todo: true };
  const qty = aMultiplo((Number(x.total) * porcentaje) / 100, contrato.quantityMultiplier);
  if (!(Number(qty) > 0) || Number(qty) < Number(contrato.minOrderQty || 0)) throw new Error(`El ${enPalabras(porcentaje)} % no llega al mínimo de Bitget en ${x.symbol} (${contrato.minOrderQty}). Elegí una parte más grande`);
  return { qty, todo: false };
}
export const armarCierreParcial = (x, porcentaje, contrato, holdMode, id) => ({ ...armarCierre(x, holdMode, id), qty: parteDe(x, porcentaje, contrato).qty });

// ---------- Break even ----------

/** La entrada, redondeada a favor: el stop nunca queda del lado de la pérdida. */
export function precioBe(x, contrato) {
  const paso = Number(contrato.priceMultiplier);
  const n = Number(x.avgPrice) / paso;
  const pasos = x.posSide === 'long' ? Math.ceil(n - 1e-6) : Math.floor(n + 1e-6);
  return (pasos * paso).toFixed((String(contrato.priceMultiplier).split('.')[1] || '').length);
}

/** true si todo stop de la posición ya está en la entrada o mejor. */
export function protegida(x, estrategias) {
  const { signo } = lados[x.posSide];
  const stops = stopsDe(x, estrategias);
  return stops.length > 0 && stops.every((e) => (Number(e.stopLoss) / Number(x.avgPrice) - 1) * signo > -1e-4);
}

/** Pedidos para llevar el stop a la entrada. Cambia el que hay; no lo saca nunca. */
export function armarBe({ x, estrategias, contrato, holdMode, nuevoId }) {
  const { signo } = lados[x.posSide];
  const precio = precioBe(x, contrato);
  if ((Number(x.markPrice) - Number(precio)) * signo <= 0) throw new Error('El precio ya volvió a tu entrada: un stop ahí cerraría ya mismo');
  const stops = stopsDe(x, estrategias);
  if (!stops.length) return [{ camino: PONER, datos: armarStop(x, contrato, Number(precio), holdMode, nuevoId()) }];
  return stops.filter((e) => (Number(e.stopLoss) - Number(precio)) * signo < 0).map((e) => ({ camino: MODIFICAR, datos: cuerpoModificar(x, e, { stopLoss: precio }) }));
}

/**
 * Sigue cada posición para saber cuándo se ejecutó el TP1: ya no está en Bitget y la posición quedó más chica.
 * Si el TP1 cambió pero el tamaño es el mismo, fue una edición y se empieza de nuevo.
 * registro: { 'BTCUSDT|long': { avg, total, tp1, tp2, desde, estado } }, estado: 'uno' (sin parciales), 'esperando', 'tocado' o 'hecho'.
 */
export function avanzarBe(registro, { posiciones, estrategias, planes = [], ahora }) {
  const nuevo = {};
  for (const x of posiciones) {
    const k = claveDe(x);
    const ant = registro[k];
    const total = Number(x.total);
    const plan = planes.find((q) => q.symbol === x.symbol && q.posSide === x.posSide);
    const puestos = tpsDe(x, estrategias);
    const niveles = [...puestos.map((t) => t.precio), ...pendientesDe(plan).filter((t) => !t.falla).map((t) => t.precio)].sort((a, b) => (a - b) * lados[x.posSide].signo);
    const hayParciales = niveles.length > 1 || (puestos.length === 1 && puestos[0].qty !== null);
    const desdeCero = () => ({ avg: x.avgPrice, total, tp1: hayParciales ? niveles[0] : null, tp2: niveles[1] ?? null, desde: ahora, estado: hayParciales ? 'esperando' : 'uno' });
    if (!ant || !igual(ant.avg, x.avgPrice) || total > ant.total * (1 + 1e-9)) nuevo[k] = desdeCero();
    else if (ant.estado === 'tocado' || ant.estado === 'hecho') nuevo[k] = { ...ant, total, estado: ant.estado === 'hecho' || protegida(x, estrategias) ? 'hecho' : 'tocado' };
    else if (ant.estado === 'esperando' && !niveles.some((v) => igual(v, ant.tp1)) && total < ant.total * (1 - 1e-9)) nuevo[k] = { ...ant, total, estado: protegida(x, estrategias) ? 'hecho' : 'tocado', tocado: ahora };
    else if (ant.estado === 'esperando' && niveles.length && igual(niveles[0], ant.tp1)) nuevo[k] = { ...ant, total, tp2: niveles[1] ?? null };
    else nuevo[k] = desdeCero();
  }
  return nuevo;
}

/** Lo que mira el servidor de avisos: solo la moneda, la entrada, el stop y los TP. Sin tamaño, sin plata y sin claves. */
export function paraAvisos(registro, { posiciones, estrategias }) {
  return posiciones.flatMap((x) => {
    const r = registro[claveDe(x)];
    if (r?.estado !== 'esperando' || !x.symbol.endsWith('USDT')) return [];
    const { signo } = lados[x.posSide];
    const en = Number(x.avgPrice);
    const stop = Number(stopsDe(x, estrategias)[0]?.stopLoss) || en * (1 - signo * 0.5);
    if ((en - stop) * signo <= 0 || (r.tp1 - en) * signo <= 0) return [];
    const lejos = signo > 0 ? r.tp1 * 10 : r.tp1 / 10;
    return [{ id: `term:${x.symbol.slice(0, -4)}:${x.posSide}:${r.desde.toString(36)}`, s: x.symbol.slice(0, -4), src: 'salto', mk: 'USDT-FUTURES', d: signo,
      ent: en, stop, tp: [r.tp1, r.tp2 && (r.tp2 - r.tp1) * signo > 0 ? r.tp2 : lejos], t: r.desde, exp: r.desde + 30 * 864e5, en, te: r.desde, seg: r.desde }];
  }).slice(0, 12);
}

/** Las posiciones abiertas para la app de alertas: [moneda, lado, entrada, stop, [TP]]. Van todas; sin stop va 0. Cuenta también los TP que esperan en el celular. */
export function paraEnlace({ posiciones, estrategias }, planes = []) {
  return posiciones.filter((x) => /^[A-Z0-9]{1,20}USDT$/.test(x.symbol)).map((x) => {
    const { signo } = lados[x.posSide];
    const plan = planes.find((q) => q.symbol === x.symbol && q.posSide === x.posSide && !q.fin);
    const tps = [...tpsDe(x, estrategias), ...pendientesDe(plan)].map((t) => Number(t.precio)).filter((v) => v > 0).sort((p, q) => (p - q) * signo);
    return [x.symbol.slice(0, -4), signo, Number(x.avgPrice), Number(stopsDe(x, estrategias)[0]?.stopLoss) || 0, [...new Set(tps)].slice(0, 3)];
  });
}

// ---------- Orden de las posiciones ----------

/** Resultado sobre el margen puesto, en %. null si Bitget no dice el apalancamiento. */
export function roiDe(x) {
  const margen = (Number(x.total) * Number(x.avgPrice)) / Number(x.leverage);
  return margen > 0 && Number.isFinite(margen) ? (Number(x.unrealisedPnl) / margen) * 100 : null;
}
const MEDIDAS = { tam: (x) => Number(x.total) * Number(x.markPrice), pnl: (x) => Number(x.unrealisedPnl), roi: (x) => roiDe(x) ?? -Infinity };
/** De mayor a menor. por: 'tam', 'pnl' o 'roi'. ver: 'todas', 'gana' o 'pierde'. */
export function ordenarPosiciones(posiciones, { por = 'tam', ver = 'todas' } = {}) {
  const medida = MEDIDAS[por] || MEDIDAS.tam;
  const pasa = { gana: (x) => Number(x.unrealisedPnl) > 0, pierde: (x) => Number(x.unrealisedPnl) < 0 }[ver] || (() => true);
  return posiciones.filter(pasa).map((x) => [medida(x) || 0, x]).sort((a, b) => (a[0] === b[0] ? 0 : b[0] - a[0])).map(([, x]) => x);
}

// ---------- Entradas que esperan ----------

const DIA = 864e5;
/** Órdenes que abren y todavía esperan su precio: [{ o, posSide, ent }]. Las que cierran o reducen no cuentan. */
export const esperando = (ordenes) => ordenes.flatMap((o) => {
  const posSide = lados[o.posSide] ? o.posSide : o.side === 'buy' ? 'long' : 'short';
  if (String(o.reduceOnly).toLowerCase() === 'yes' || o.side !== lados[posSide].abrir || !(Number(o.price) > 0)) return [];
  return [{ o, posSide, ent: Number(o.price) }];
});
/** Las que mandó la terminal con vencimiento, siguen en Bitget y ya vencieron. */
export const vencidas = (entradas, ordenes, { demo, ahora }) => entradas.filter((e) => e.vence && e.vence <= ahora && Boolean(e.demo) === Boolean(demo))
  .flatMap((e) => ordenes.filter((o) => o.clientOid === e.clientOid && o.symbol === e.symbol).map((orden) => ({ e, orden })));
/** Olvida las que ya no están en Bitget, un día después de vencer. */
export const limpiarEntradas = (entradas, ordenes, ahora) => entradas.filter((e) => ordenes.some((o) => o.clientOid === e.clientOid) || ahora - Math.max(e.creada, e.vence || 0) < DIA);

/** Lo mismo que paraAvisos, para las entradas que esperan: avisa si el precio llega o si vence. */
export function entradasParaAvisos(entradas, ordenes, planes = []) {
  return esperando(ordenes).flatMap(({ o, posSide, ent }) => {
    const guardada = entradas.find((e) => e.clientOid === o.clientOid);
    const t = guardada?.creada || Number(o.createdTime);
    if (!(t > 0) || !/^[A-Z0-9]{1,20}USDT$/.test(o.symbol)) return [];
    const { signo } = lados[posSide];
    const stop = (ent - Number(o.stopLoss)) * signo > 0 && Number(o.stopLoss) > 0 ? Number(o.stopLoss) : ent * (1 - signo * 0.5);
    const plan = planes.find((q) => q.clientOid === o.clientOid);
    const tp = (plan ? plan.objetivos.map(Number) : [Number(o.takeProfit)]).filter((v) => v > 0 && (v - ent) * signo > 0).slice(0, 3);
    const s = o.symbol.slice(0, -4);
    return [{ id: `term:${s}:${posSide}:o${String(o.orderId).slice(-12)}`, s, src: 'salto', mk: 'USDT-FUTURES', d: signo, ent, stop,
      tp: tp.length ? tp : [signo > 0 ? ent * 10 : ent / 10], t, seg: t, ...(guardada?.vence ? { exp: guardada.vence } : {}) }];
  });
}
/** Monedas que avisan salida por giro: las abiertas y las que esperan entrar. Solo moneda y lado. */
export function monedasDe({ posiciones, ordenes }) {
  const todas = [...posiciones, ...esperando(ordenes).map(({ o, posSide }) => ({ symbol: o.symbol, posSide }))].filter((x) => /^[A-Z0-9]{1,20}USDT$/.test(x.symbol));
  return [...new Map(todas.map((x) => [claveDe(x), { sym: x.symbol.slice(0, -4), pos: lados[x.posSide].signo }])).values()];
}

/** Los TP de una orden que espera, del más cercano al más lejano: los del plan, o el que lleva la orden. */
export const objetivosDe = (o, plan) => (plan ? plan.objetivos.map(Number) : Number(o.takeProfit) > 0 ? [Number(o.takeProfit)] : []);

/**
 * Cambios sobre una orden que espera. apertura: lo que da armarApertura con los valores nuevos, que ya revisa todo como si fuera una orden nueva.
 * Devuelve { textos, datos, objetivos }. datos: null si en Bitget no cambia nada (solo cambian TP que esperan en el celular).
 * Precio, cantidad y stop viajan siempre: Bitget pide alguno de los dos primeros y la pasarela no deja modificar una orden sin stop.
 */
export function armarEdicion({ o, plan, objetivos, apertura }) {
  const { orden, partes } = apertura;
  if (partes.length < objetivos.length) throw new Error(`Con esa cantidad entran ${partes.length} TP, no ${objetivos.length}. Subí la cantidad o dejá alguno vacío`);
  if (Number(orden.qty) <= Number(o.cumExecQty || 0)) throw new Error(`Ya entraron ${o.cumExecQty}: la cantidad tiene que ser mayor`);
  if (Number(o.takeProfit) > 0 && !orden.takeProfit) throw new Error('El último TP va con la orden: lo podés mover, pero no sacar');
  const datos = { category: CATEGORIA, symbol: o.symbol, orderId: o.orderId, price: orden.price, qty: orden.qty, stopLoss: orden.stopLoss, slOrderType: 'market' };
  const textos = [];
  const cambio = (nombre, antes, ahora) => {
    if (Number(antes) === Number(ahora)) return false;
    textos.push(Number(antes) > 0 ? `${nombre}: de ${enPalabras(antes)} a ${enPalabras(ahora)}` : `${nombre}: ${enPalabras(ahora)}`);
    return true;
  };
  let enBitget = [['Entrada', o.price, orden.price], ['Cantidad', o.qty, orden.qty], ['Stop', o.stopLoss, orden.stopLoss]].map((x) => cambio(...x)).some(Boolean);
  if (orden.takeProfit && Number(orden.takeProfit) !== Number(o.takeProfit)) { Object.assign(datos, { takeProfit: orden.takeProfit, tpOrderType: 'market' }); enBitget = true; }
  const antes = objetivosDe(o, plan);
  const nuevos = partes.map((x) => x.precio);
  nuevos.forEach((v, i) => cambio(`TP${i + 1}`, antes[i], v));
  if (nuevos.length < antes.length) textos.push(`Quedan ${nuevos.length} TP en vez de ${antes.length}`);
  return { textos, datos: enBitget ? datos : null, objetivos: nuevos };
}
/** true si Bitget ya muestra la orden con esos valores. */
export const yaCambio = (o, datos) => ['price', 'qty', 'stopLoss', 'takeProfit'].every((k) => !datos[k] || Number(o[k]) === Number(datos[k]));
