// Análisis mensual: las estrategias diarias con los parámetros congelados el 2/1/2027, contra sus versiones en prueba.
// «usadas»: las 8 monedas de siempre. «otras»: 22 monedas que nunca se usaron para elegir parámetros. «nuevo»: solo lo abierto desde la fecha de largada.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), E = req('../estrategias.js');
const LARGADA = Date.parse('2027-01-02'), COSTO = .12;
const USADAS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK'];
const OTRAS = ['LTC', 'BCH', 'DOT', 'AVAX', 'UNI', 'ATOM', 'NEAR', 'FIL', 'ETC', 'XLM', 'TRX', 'AAVE', 'HBAR', 'ICP', 'ALGO', 'VET', 'SAND', 'INJ', 'CRV', 'GALA', 'AXS', 'CHZ'];
// on: esa dirección está prendida. Las versiones nuevas se agregan acá con su fecha; las viejas no se tocan.
const V = {
  ruptura: { id: 'ruptura', desde: '2027-01-02', P: { 1: { rr: 3, max: 40, adx: false, on: true }, '-1': { rr: 3, max: 40, adx: true, on: true } } },
  'ruptura, sin tope de días': { id: 'ruptura', desde: '2027-01-02', P: { 1: { rr: 3, max: 400, adx: false, on: true }, '-1': { rr: 3, max: 400, adx: true, on: true } } },
  'ruptura, con ADX en las dos': { id: 'ruptura', desde: '2027-01-02', P: { 1: { rr: 3, max: 40, adx: true, on: true }, '-1': { rr: 3, max: 40, adx: true, on: true } } },
  ema50: { id: 'ema50', desde: '2027-01-02', P: { 1: { rr: 1.5, max: 10, adx: true, on: true }, '-1': { rr: 3, max: 20, adx: true, on: true } } },
  'ema50, objetivo 3 en las dos': { id: 'ema50', desde: '2027-01-02', P: { 1: { rr: 3, max: 20, adx: true, on: true }, '-1': { rr: 3, max: 20, adx: true, on: true } } },
  'ema50, solo short': { id: 'ema50', desde: '2027-01-02', P: { '-1': { rr: 3, max: 20, adx: true, on: true } } },
};
const datos = {}, faltan = [];
await Promise.all([...USADAS, ...OTRAS].map(async (s) => { try { const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=1d&limit=1000`, { signal: AbortSignal.timeout(20000) }); datos[s] = E.prep(await r.json()); } catch { faltan.push(s); } }));
const r = (o) => ((o.exit / o.entry - 1) * 100 * o.d - COSTO) / (Math.abs(o.entry - o.stop) / o.entry * 100);
function cuenta(L) {
  const x = [...L].sort((a, b) => a.end - b.end).map(r); let s = 0, pico = 0, caida = 0;
  for (const v of x) { s += v; pico = Math.max(pico, s); caida = Math.max(caida, pico - s); }
  return { n: x.length, gana: x.length ? Math.round(x.filter((v) => v > 0).length / x.length * 100) : null, R: +s.toFixed(1), prom: x.length ? +(s / x.length).toFixed(2) : null, sinMejor: +(s - Math.max(0, ...x)).toFixed(1), caida: +caida.toFixed(1) };
}
const sale = {};
for (const [n, v] of Object.entries(V)) {
  const T = (M) => M.filter((s) => datos[s]).flatMap((s) => E.backtest(v.id, datos[s], s, v.P).trades), u = T(USADAS), o = T(OTRAS), t = [...u, ...o], lado = (d) => cuenta(o.filter((x) => x.d === d));
  sale[n] = { usadas: cuenta(u), otras: cuenta(o), otrasLong: lado(1), otrasShort: lado(-1), ultimoAnio: cuenta(t.filter((x) => x.at > Date.now() - 365 * 864e5)), nuevo: cuenta(t.filter((x) => x.at >= Math.max(LARGADA, Date.parse(v.desde)))), porMes: {} };
  for (const x of t.filter((x) => x.end >= LARGADA)) (sale[n].porMes[new Date(x.end).toISOString().slice(0, 7)] ??= []).push(+r(x).toFixed(2));
}
const dir = process.env.SALIDA || 'public'; mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/mensual.json', JSON.stringify({ at: new Date().toISOString(), faltan, sale })); console.log('mensual', Object.keys(datos).length, faltan);
