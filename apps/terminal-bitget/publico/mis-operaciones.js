// Las operaciones cerradas de la cuenta con la forma del registro del gráfico (registro.js). Sin red ni pantalla.
// Bitget no dice qué stop tenía cada operación cerrada: se anota el primero que se ve con la operación abierta.
const MAXIMO = 300;
const igual = (a, b) => Math.abs(a / b - 1) < 0.0005;

/** Suma los stops de lo abierto. Devuelve la misma lista si no hay nada nuevo. Mover el stop después no cambia lo arriesgado al entrar. */
export function anotarStops(stops = [], { posiciones, estrategias }, t) {
  const nuevos = posiciones.flatMap((x) => {
    const en = Number(x.avgPrice);
    const signo = x.posSide === 'long' ? 1 : -1;
    const stop = estrategias.filter((e) => e.symbol === x.symbol && (!e.posSide || e.posSide === x.posSide)).map((e) => Number(e.stopLoss)).find((v) => v > 0 && (en - v) * signo > 0);
    if (!stop || stops.some((s) => s.s === x.symbol && s.l === x.posSide && igual(s.en, en))) return [];
    return [{ s: x.symbol, l: x.posSide, en, stop, t }];
  });
  return nuevos.length ? [...stops, ...nuevos].slice(-MAXIMO) : stops;
}
export function deMoneda({ operaciones = [] } = {}, stops = [], symbol) {
  return operaciones.filter((o) => o.symbol === symbol && o.entrada > 0 && o.qty > 0).map((o) => {
    const s = stops.findLast((x) => x.s === symbol && x.l === o.lado && igual(x.en, o.entrada) && x.t >= o.abierta - 60000 && x.t <= o.cerrada);
    return { t: o.abierta, f: o.cerrada, d: o.lado === 'short' ? -1 : 1, ent: o.entrada, sal: o.salida, pct: (o.neto / (o.qty * o.entrada)) * 100,
      r: s ? o.neto / (Math.abs(o.entrada - s.stop) * o.qty) : null, tp: null };
  });
}
