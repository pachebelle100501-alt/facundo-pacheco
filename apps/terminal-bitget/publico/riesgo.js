// MMR de la cuenta: margen de mantenimiento ÷ margen efectivo. Es la cuenta que usa Bitget para liquidar en margen cruzado.
// Umbrales de Bitget: avisa cerca de 80%, desde 100% reduce o liquida posiciones.
// https://www.bitget.com/support/articles/12560603895771

const LIMITE = 100;
const NIVELES = [
  { hasta: 30, clase: 'sube', texto: 'Holgado' },
  { hasta: 60, clase: 'alerta', texto: 'Con cuidado: no conviene sumar tamaño' },
  { hasta: 80, clase: 'baja', texto: 'Riesgo alto: bajá tamaño o sumá margen' },
  { hasta: Infinity, clase: 'baja', texto: 'PELIGRO DE LIQUIDACIÓN: reducí ya' },
];
export const nivelDe = (mmr) => NIVELES.find((n) => mmr < n.hasta) || NIVELES.at(-1);

const numero = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Lee el riesgo de /account/assets. mmr: null si Bitget no mandó los datos (nunca se muestra 0 por las dudas). */
export function leerRiesgo(activos) {
  const mantenimiento = numero(activos?.mmr);
  const inicial = numero(activos?.imr);
  const efectivo = numero(activos?.effEquity);
  const parte = (m) => (m === null || efectivo === null ? null : m <= 0 ? 0 : efectivo <= 0 ? Infinity : (m / efectivo) * 100);
  return { mantenimiento, efectivo, mmr: parte(mantenimiento), imr: parte(inicial) };
}

/** MMR aproximado si además entra una posición de ese valor. null si no se puede calcular. */
export function mmrCon(riesgo, nominal, tramos, contrato) {
  const tramo = tramos.find((t) => nominal <= Number(t.maxTierValue));
  if (!riesgo || riesgo.mmr === null || !(riesgo.efectivo > 0) || !tramo) return null;
  return ((riesgo.mantenimiento + nominal * (Number(tramo.mmr) + Number(contrato.takerFeeRate))) / riesgo.efectivo) * 100;
}

/** Cuánto le falta al precio, en %, para liquidar la posición más comprometida. */
export function masCerca(posiciones) {
  return posiciones.map((x) => ({ symbol: x.symbol, posSide: x.posSide, falta: Math.abs(Number(x.liquidationPrice) / Number(x.markPrice) - 1) * 100, hay: Number(x.liquidationPrice) > 0 && Number(x.markPrice) > 0 }))
    .filter((x) => x.hay).sort((a, b) => a.falta - b.falta)[0] || null;
}

const enTexto = (v, num) => (Number.isFinite(v) ? `${num(v, v < 10 ? 2 : 1)}%` : 'más de 100%');

export function verRiesgo({ riesgo, posiciones }, { h, p, linea, num }) {
  if (!riesgo || riesgo.mmr === null) return h('div', { className: 'mmr' }, h('strong', {}, 'MMR de la cuenta'), p('Bitget no mandó el dato. Miralo en la app de Bitget antes de operar.', 'alerta'));
  const n = nivelDe(riesgo.mmr);
  const barra = h('div', { className: `barra ${n.clase}` }, h('span', {}));
  barra.firstChild.style.width = `${Math.min(LIMITE, riesgo.mmr)}%`;
  const cerca = masCerca(posiciones);
  const aire = riesgo.efectivo - riesgo.mantenimiento;
  return h('div', { className: 'mmr' },
    h('div', { className: 'linea' }, h('strong', {}, 'MMR de la cuenta'), h('strong', { className: `valor ${n.clase}` }, enTexto(riesgo.mmr, num))),
    barra,
    p(posiciones.length || riesgo.mmr > 0 ? n.texto : 'Sin posiciones: no hay riesgo de liquidación.', n.clase),
    riesgo.mmr > 0 && linea('Aguanta perder (aprox.)', `${num(Math.max(0, aire))} USD más`),
    riesgo.imr > 0 && linea('Margen inicial usado (IMR)', enTexto(riesgo.imr, num), riesgo.imr >= LIMITE ? 'baja' : ''),
    cerca && linea('Más cerca de liquidar', `${cerca.symbol} ${cerca.posSide}, a ${num(cerca.falta, 1)}%`, cerca.falta < 5 ? 'baja' : cerca.falta < 15 ? 'alerta' : ''),
    p('En 100% Bitget empieza a cerrar posiciones. Cuanto más bajo, mejor. No cuenta posiciones aisladas.', 'suave'));
}

/** Renglón para la confirmación de una orden. */
export function lineaMmr(riesgo, nominal, tramos, contrato, { linea, num }) {
  const despues = mmrCon(riesgo, nominal, tramos, contrato);
  if (despues === null) return linea('MMR de la cuenta', 'No lo pude calcular', 'alerta');
  return linea('MMR de la cuenta (ahora → con esta orden)', `${enTexto(riesgo.mmr, num)} → ${enTexto(despues, num)}`, nivelDe(despues).clase);
}
