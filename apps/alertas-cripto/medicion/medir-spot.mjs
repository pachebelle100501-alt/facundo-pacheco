// Compras en spot a largo plazo: cuántas llegaron a x10 con distintas reglas de entrada y de venta.
// Velas semanales públicas de Binance, con las monedas que ya sacaron de la lista (si no, el pasado parece mejor de lo que fue).
// También deja la línea de base en R de las estrategias diarias (estrategias.js).
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), E = req('../estrategias.js'), S = req('../terminal/spot-regla.js');
const API = 'https://data-api.binance.vision/api/v3/', W = 7 * 864e5, COSTO = .998;
const j = async (u) => { for (let k = 0; k < 4; k++) { try { const r = await fetch(API + u, { signal: AbortSignal.timeout(20000) }); if (r.ok) return r.json(); } catch {} await new Promise((l) => setTimeout(l, 800 * (k + 1))); } return null; };
const info = await j('exchangeInfo?permissions=SPOT'), todos = info.symbols.filter((s) => s.quoteAsset === 'USDT');
const bases = todos.filter((s) => S.sirve(s.baseAsset));
const V = {}; let fallas = 0; const Q = [...bases];
await Promise.all(Array.from({ length: 8 }, async () => { while (Q.length) { const s = Q.shift(), r = await j(`klines?symbol=${s.symbol}&interval=1w&limit=1000`); if (!r) { fallas++; continue; } V[s.baseAsset] = { viva: s.status === 'TRADING', c: S.preparar(r) }; } }));
let raras = 0;
for (const s in V) { const c = V[s].c; if (c.some((x, i) => i && (x.c / c[i - 1].c > 15 || x.c / c[i - 1].c < 1 / 50 || x.at - c[i - 1].at > 3 * W))) { raras++; V[s].rara = 1; } c.forEach((x, i) => { x.h52 = i < 52 ? null : Math.max(...c.slice(i - 52, i).map((y) => y.h)); }); }
const btc = new Map(V.BTC.c.map((x) => [x.at, x])), up = (x) => { const b = btc.get(x.at); return b?.m50 ? b.c > b.m50 : null; };
const cruza = (c, i, m) => c[i][m] && c[i - 1][m] && c[i].c > c[i][m] && c[i - 1].c <= c[i - 1][m];
const REG = {
  cualquiera: () => true,
  'cae80': (c, i) => c[i].dd >= .8, 'cae90': (c, i) => c[i].dd >= .9,
  'cae80+cruza20': (c, i) => c[i].dd >= .8 && cruza(c, i, 'm20'), 'cae90+cruza20': (c, i) => c[i].dd >= .9 && cruza(c, i, 'm20'),
  'cae80+cruza50': (c, i) => c[i].dd >= .8 && cruza(c, i, 'm50'),
  'cae80+cruza20+btcSube': (c, i) => c[i].dd >= .8 && cruza(c, i, 'm20') && up(c[i]) === true,
  'cae80+cruza20+btcBaja': (c, i) => c[i].dd >= .8 && cruza(c, i, 'm20') && up(c[i]) === false,
  'cae80+cruza50+btcSube': (c, i) => c[i].dd >= .8 && cruza(c, i, 'm50') && up(c[i]) === true,
  'cae80+btcBaja': (c, i) => c[i].dd >= .8 && up(c[i]) === false,
  'maximo52': (c, i) => c[i].h52 && c[i].c > c[i].h52, 'maximo52+btcSube': (c, i) => c[i].h52 && c[i].c > c[i].h52 && up(c[i]) === true,
};
// Solo compras con los 2 años completos: si no, de los últimos meses quedarían únicamente las monedas que ya sacaron.
const LIMITE = Date.now() - 105 * W, N = 104, PISO = 2e6;
/** Múltiplo final con cada forma de vender. En la misma semana manda la baja. */
function vende(c, i) {
  const e = c[i].c, f = Math.min(c.length - 1, i + N); let pk = 1;
  const S = { x10: null, escalera: 0, sigue: null, x10stop50: null }, E3 = [3, 5, 10]; let k = 0;
  for (let n = i + 1; n <= f; n++) {
    const a = c[n].h / e, b = c[n].l / e;
    if (S.x10stop50 == null && b <= .5) S.x10stop50 = .5;
    if (S.sigue == null && pk >= 3 && b <= pk / 2) S.sigue = pk / 2;
    pk = Math.max(pk, a);
    if (a >= 10) { S.x10 ??= 10; S.x10stop50 ??= 10; }
    while (k < 3 && a >= E3[k]) S.escalera += E3[k++] / 3;
  }
  const z = c[f].c / e; S.x10 ??= z; S.sigue ??= z; S.x10stop50 ??= z; S.escalera += z * (3 - k) / 3;
  return { pk, z, ...S };
}
const med = (a) => { a = [...a].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; }, pr = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, r2 = (v) => v == null ? null : +v.toFixed(2), pc = (a, f) => a.length ? +(a.filter(f).length / a.length * 100).toFixed(1) : null;
const res = (L) => ({ n: L.length, x10: pc(L, (x) => x.pk >= 10), x5: pc(L, (x) => x.pk >= 5), x3: pc(L, (x) => x.pk >= 3), pierdeMitad: pc(L, (x) => x.z <= .5), fin: { prom: r2(pr(L.map((x) => x.z))), med: r2(med(L.map((x) => x.z))) },
  ...Object.fromEntries(['x10', 'escalera', 'sigue', 'x10stop50'].map((k) => ['v_' + k, { prom: r2(COSTO * pr(L.map((x) => x[k]))), med: r2(COSTO * med(L.map((x) => x[k]))) }])), btc: { prom: r2(pr(L.map((x) => x.btc).filter((x) => x != null))), med: r2(med(L.map((x) => x.btc).filter((x) => x != null))) } });
const out = {}, hoy = {};
for (const [n, f] of Object.entries(REG)) {
  const L = [];
  for (const s in V) { if (s === 'BTC' || V[s].rara) continue; const c = V[s].c; let sig = 52;
    for (let i = 52; i < c.length - 1; i++) { if (i < sig || c[i].q4 < PISO || !f(c, i)) continue; if (c[i].at > LIMITE) { if (i >= c.length - 5) (hoy[n] ??= []).push(s); continue; }
      const b0 = btc.get(c[i].at), b1 = btc.get(c[Math.min(c.length - 1, i + N)].at); L.push({ s, t: c[i].at, ...vende(c, i), btc: b0 && b1 ? b1.c / b0.c : null }); sig = i + 52; } }
  const A = {}; for (const x of L) (A[new Date(x.t).getUTCFullYear()] ??= []).push(x);
  out[n] = { total: res(L), ...Object.fromEntries(Object.entries(A).map(([k, l]) => [k, res(l)])), top: [...L].sort((a, b) => b.pk - a.pk).slice(0, 6).map((x) => `${x.s} ${new Date(x.t).toISOString().slice(0, 7)} x${x.pk.toFixed(0)}`) };
}
{ const debajo = S.btcDebajo(V.BTC.c), L = [], Z = []; for (const s in V) { if (s === 'BTC' || V[s].rara) continue; const c = V[s].c; for (const i of S.senales(c, debajo)) if (c[i].at > LIMITE) Z.push([s, new Date(c[i].at).toISOString().slice(0, 10), c[i].c, c.at(-1).c]); else { const b = btc.get(c[Math.min(c.length - 1, i + N)].at); L.push({ s, t: c[i].at, ...vende(c, i), btc: b ? b.c / btc.get(c[i].at).c : null }); } }
  const A = {}; for (const x of L) (A[new Date(x.t).getUTCFullYear()] ??= []).push(x);
  out.FINAL = { total: res(L), ...Object.fromEntries(Object.entries(A).map(([k, l]) => [k, res(l)])), top: [...L].sort((a, b) => b.pk - a.pk).slice(0, 15).map((x) => `${x.s} ${new Date(x.t).toISOString().slice(0, 7)} x${x.pk.toFixed(0)}`) }; hoy.FINAL = Z.filter((x) => x[1] > new Date(Date.now() - 200 * 864e5).toISOString()); }
// Estrategias diarias: resultado en R, neto de 0,12 %.
const d = {}; for (const s of ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LINK']) { const r = await j(`klines?symbol=${s}USDT&interval=1d&limit=1000`); if (r) d[s] = r; }
const t = E.tune(d), base = {}, R = (L) => { const x = L.map((o) => { const ri = Math.abs(o.entry - o.stop) / o.entry; return ((o.exit / o.entry - 1) * o.d - .0012) / ri; }); return { n: x.length, gana: pc(x, (v) => v > 0), R: r2(x.reduce((a, b) => a + b, 0)), prom: r2(pr(x)) }; };
for (const k in t) base[k] = { params: t[k].params, todo: R(t[k].trades), fuera: R(t[k].val), desde: new Date(t[k].cut).toISOString().slice(0, 10), hoy: t[k].today.map((x) => x.sym), abiertas: t[k].open };
const dir = process.env.SALIDA || 'dist'; mkdirSync(dir, { recursive: true });
writeFileSync(dir + '/r.json', JSON.stringify({ monedas: Object.keys(V).length, sacadas: Object.values(V).filter((x) => !x.viva).length, raras, fallas, out, hoy, base }));
console.log('listo', Object.keys(V).length, fallas);
