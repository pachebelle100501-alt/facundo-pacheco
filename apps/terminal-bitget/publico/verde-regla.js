// Apertura automática de las compras en semáforo verde. Reglas que eligió Facundo (30/12/2026):
// 1 % de la cuenta por operación si salta el stop, el apalancamiento máximo que permita el activo, siempre cruzado y sin tope de cantidad.
// No abre si el MMR está arriba de 20 % ni si las pérdidas de todos los stops juntos, con la nueva, pasan 20 % de la cuenta. Sin red ni pantalla.
import { esperando, stopsDe } from './gestion-regla.js';
import * as L from './logica.js';
import * as P from './parciales.js';

export const REGLAS = { riesgo: 1, mmr: 20, juntos: 20 };
export const ID_AVISO = 'auto:verde';
const num = (v) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 });

/** Lo que se le pide al servidor de avisos: que mande las compras en verde nuevas desde que se prendió. */
export const pedido = (desde) => ({ id: ID_AVISO, s: 'VERDE', src: 'salto', t: desde, seg: desde });

/** La señal que trae el aviso, o null si no sirve. Solo long, con stop y con vencimiento. El identificador sale de la señal, así no se repite. */
export function leerAviso(url) {
  const hash = String(url || '').split('#')[1] || '';
  const q = new URLSearchParams(hash);
  let s;
  try { s = L.leerSenal(`#${hash}`); } catch { return null; }
  const t = Number(q.get('t'));
  if (!s || q.get('senal') !== 'verde' || s.posSide !== 'long' || !s.vence || !s.objetivos.length || !(Number.isInteger(t) && t > 0)) return null;
  return { ...s, t, clientOid: `tv-${t.toString(36)}-${s.symbol.slice(0, -4).slice(0, 14)}` };
}

/** Lo que se perdería, en USDT, si saltan todos los stops: lo abierto y lo que espera. Se cuenta desde la entrada. */
export function perdidaJunta({ posiciones, estrategias, ordenes }) {
  const perder = (posSide, entrada, stop, qty) => Math.max(0, (entrada - stop) * L.lados[posSide].signo * Number(qty));
  const sinStop = (symbol) => { throw new Error(`${symbol} no tiene stop, así que no puedo sumar cuánto arriesgás en total`); };
  const abiertas = posiciones.map((x) => {
    const stops = stopsDe(x, estrategias).map((e) => Number(e.stopLoss)).filter((v) => v > 0);
    return stops.length ? Math.max(...stops.map((v) => perder(x.posSide, Number(x.avgPrice), v, x.total))) : sinStop(x.symbol);
  });
  const enEspera = esperando(ordenes).map(({ o, posSide, ent }) => (Number(o.stopLoss) > 0 ? perder(posSide, ent, Number(o.stopLoss), o.qty) : sinStop(o.symbol)));
  return [...abiertas, ...enEspera].reduce((a, b) => a + b, 0);
}

/** Lo que frena una apertura sin confirmación. Devuelve con qué sumar la pérdida de la nueva a la de todos los stops, en % de la cuenta. */
export function frenos({ senal, cuenta, riesgo, precioActual, ahora }) {
  const { patrimonio } = cuenta;
  if (senal.vence && senal.vence <= ahora) throw new Error('la señal ya venció');
  if (!(patrimonio > 0)) throw new Error('no pude leer tu saldo');
  if (!Number.isFinite(riesgo?.mmr ?? NaN)) throw new Error('no pude leer el MMR de tu cuenta');
  if (riesgo.mmr > REGLAS.mmr) throw new Error(`tu MMR está en ${num(riesgo.mmr)} %, arriba de ${REGLAS.mmr} %`);
  if (cuenta.posiciones.some((x) => x.symbol === senal.symbol)) throw new Error('ya tenés una posición en esa moneda');
  if (cuenta.ordenes.some((o) => o.symbol === senal.symbol)) throw new Error('ya tenés una orden esperando en esa moneda');
  if (senal.objetivos.length && (precioActual - senal.objetivos[0]) * L.lados[senal.posSide].signo >= 0) throw new Error('el precio ya pasó el TP1');
  return (perdida) => {
    const juntos = ((perdidaJunta(cuenta) + perdida) / patrimonio) * 100;
    if (juntos > REGLAS.juntos) throw new Error(`con esta, todos tus stops juntos sumarían ${num(juntos)} % de la cuenta, arriba de ${REGLAS.juntos} %`);
    return juntos;
  };
}

/** Arma la orden o explica con un error por qué no se abre. */
export function decidir({ senal, cuenta, riesgo, contrato, tramos, precioActual, ahora }) {
  const { patrimonio, holdMode } = cuenta;
  if (!contrato) throw new Error('Bitget no tiene ese contrato');
  const sumar = frenos({ senal, cuenta, riesgo, precioActual, ahora });

  const maximo = Math.floor(L.apalancamientoMaximo(contrato));
  const tamano = L.tamanoPorRiesgo({ contrato, entrada: senal.entrada, stop: senal.stop, patrimonio, riesgo: REGLAS.riesgo, apalancamiento: maximo });
  if (tamano.esMinimo) throw new Error(`el mínimo de Bitget arriesga más del ${REGLAS.riesgo} % de tu cuenta`);
  const nominal = tamano.usdt;
  const tramo = tramos.find((t) => nominal <= Number(t.maxTierValue));
  const armada = L.armarApertura({ contrato, precioActual, posSide: senal.posSide, tipo: 'limit', precio: senal.entrada, stop: senal.stop, objetivos: senal.objetivos,
    repartir: P.repartir, tramos, patrimonio, usdt: nominal, apalancamiento: Math.min(maximo, Math.floor(Number(tramo?.leverage)) || 1), holdMode, clientOid: senal.clientOid });

  return { ...armada, juntos: sumar(armada.resumen.perdida) };
}

/** Une los TP que puso la terminal cerrada con los que lleva la app. Devuelve qué guardar en cada lado; null borra. */
export function unirPlanes(cerrada, enApp) {
  return cerrada.map((p) => {
    const mio = enApp.find((q) => q.clientOid === p.clientOid);
    if (p.fin || (p.pasado && !mio)) return { id: p.clientOid, app: null, cerrada: null };
    const puestos = [...new Set([...p.puestos, ...(mio?.puestos || [])])];
    const fallas = (x) => Object.fromEntries(Object.entries(x).filter(([i]) => !puestos.includes(Number(i)))); // si uno de los dos lo puso, no falló
    const { pasado, ...limpio } = p;
    const base = mio || limpio;
    return { id: p.clientOid, app: { ...base, puestos, fallas: fallas(base.fallas) }, cerrada: { ...p, puestos, fallas: fallas(p.fallas), pasado: true } };
  });
}
