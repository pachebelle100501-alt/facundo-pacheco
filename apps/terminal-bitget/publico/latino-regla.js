// Operaciones abiertas desde una señal de Trading Latino: cuáles son y cuándo se pueden cerrar solas. Sin red ni pantalla.
// Se guardan como [{ clientOid, symbol, posSide, demo, creada }].
const clave = (x) => `${x.symbol}|${x.posSide}`;

/** El aviso «salida por giro»: moneda y lado que tenía que cerrar. null si es otro aviso. */
export function leerGiro({ title, body } = {}) {
  const [, moneda] = /^Trading Latino · salida por giro en ([A-Z0-9]{1,20})$/.exec(title || '') || [];
  const [, posSide] = /^Tu (long|short) en /.exec(body || '') || [];
  return moneda && posSide ? { symbol: `${moneda}USDT`, posSide } : null;
}
export const latinasDe = (lista, { symbol, posSide, demo }) => lista.filter((e) => e.symbol === symbol && e.posSide === posSide && Boolean(e.demo) === Boolean(demo));
/** true si esa posición es solo lo que abrió esa orden: mismo precio promedio y no más cantidad. Si le sumaste algo a mano, no lo es. */
export function esDeLaOrden(x, orden) {
  const entro = Number(orden?.cumExecQty), medio = Number(orden?.avgPrice);
  return entro > 0 && medio > 0 && Number(x.total) <= entro * 1.000001 && Math.abs(Number(x.avgPrice) / medio - 1) < 0.0002;
}
/** Olvida las que ya no están abiertas ni esperando. Las recién mandadas tienen dos minutos para aparecer. */
export const limpiar = (lista, { posiciones, ordenes, demo }, ahora) => lista.filter((e) => Boolean(e.demo) !== Boolean(demo) || ahora - e.creada < 120000
  || ordenes.some((o) => o.clientOid === e.clientOid) || posiciones.some((x) => clave(x) === clave(e)));
