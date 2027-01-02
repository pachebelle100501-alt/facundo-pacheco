// Trading Latino: qué salida rinde más y si se puede separar señales débiles, medias y fuertes.
// Solo velas públicas de Bitget. La fuerza se arma con el 60 % más viejo y se comprueba con el 40 % más nuevo.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const TL = createRequire(import.meta.url)('../trading-latino.js');
const API = 'https://api.bitget.com/api/v2/mix/market/', H = 3600e3, D = 24 * H, FEE = .12, N = +process.env.MED_N || 90, DIAS = +process.env.MED_DIAS || 90;
const sleep = (t) => new Promise((l) => setTimeout(l, t));
let turno = Date.now(), pedidos = 0, fallas = 0;
async function get(p, q) {
  for (let k = 0; k < 4; k++) {
    const t = Math.max(turno, Date.now()); turno = t + 65; await sleep(t - Date.now()); pedidos++;
    try { const r = await fetch(API + p + '?' + new URLSearchParams(q), { signal: AbortSignal.timeout(15000) }); const j = await r.json(); if (j.code === '00000') return j.data; } catch {}
    await sleep(600 * (k + 1));
  }
  fallas++; return [];
}
async function velas(symbol, g, desde, hasta) {
  const m = new Map();
  for (let fin = hasta; fin > desde;) {
    const nuevo = hasta === fin;
    const d = await get(nuevo ? 'candles' : 'history-candles', { symbol, productType: 'USDT-FUTURES', granularity: g, limit: nuevo ? 1000 : 200, endTime: fin });
    if (!d.length) break;
    for (const x of d) m.set(+x[0], x);
    const min = Math.min(...d.map((x) => +x[0])); if (min >= fin) break; fin = min;
  }
  return [...m.values()].filter((x) => +x[0] >= desde).sort((a, b) => a[0] - b[0]);
}
const num = (w) => w.map((x) => ({ at: +x[0], h: +x[2], l: +x[3], c: +x[4] }));
/** Resultado en R con objetivo fijo, sin salir por giro. be: a 1 R el stop pasa a la entrada; mitad: además cobra la mitad ahí. En la misma vela manda el stop. */
function seguir(w, i, o, T, { be, mitad } = {}) {
  const ri = Math.abs(o.en - o.stop), fin = w[i].at + 72 * H; let stop = -1, cobrado = 0, resto = 1, c = 0;
  for (let j = i; j < w.length && w[j].at < fin; j++) {
    const a = ((o.d > 0 ? w[j].h : w[j].l) - o.en) * o.d / ri, b = ((o.d > 0 ? w[j].l : w[j].h) - o.en) * o.d / ri;
    if (b <= stop) return cobrado + resto * stop;
    if (j > i) { // en la vela de la entrada no se sabe qué pasó antes
      if (a >= T) return cobrado + resto * T;
      if ((be || mitad) && stop < 0 && a >= 1) { stop = 0; if (mitad) { cobrado = .5; resto = .5; } }
    }
    c = (w[j].c - o.en) * o.d / ri;
  }
  return w.at(-1).at + 6 * H < fin ? null : cobrado + resto * c;
}
const ahora = Date.now(), out = { at: ahora };
const tick = (await get('tickers', { productType: 'USDT-FUTURES' })).sort((a, b) => b.usdtVolume - a.usdtVolume);
const con = new Map((await get('contracts', { productType: 'USDT-FUTURES' })).map((c) => [c.symbol, c]));
const lista = tick.filter((t) => con.get(t.symbol) && con.get(t.symbol).isRwa !== 'YES').slice(0, N).map((t) => t.symbol);
const btc = TL.series(await velas('BTCUSDT', '4H', ahora - (DIAS + 60) * D, ahora), '4H', ahora).candles;
const L = [], q = lista.map((s, puesto) => ({ s, puesto }));
await Promise.all(Array.from({ length: 10 }, async () => {
  while (q.length) {
    const { s, puesto } = q.shift();
    try {
      const c = con.get(s), paso = +c.priceEndStep * 10 ** -c.pricePlace;
      const [A, B, w0] = await Promise.all([velas(s, '4H', ahora - (DIAS + 60) * D, ahora), velas(s, '1H', ahora - (DIAS + 4) * D, ahora), velas(s, '15m', ahora - DIAS * D, ahora)]);
      const w = num(w0), SA = TL.series(A, '4H', ahora).candles;
      for (const x of TL.analyze({ major: A, minor: B, tick: paso }, 'USDT-FUTURES', ahora).history) {
        if (!x.filled || x.exit == null) continue;
        const i = w.findIndex((y) => y.at >= x.filled - H && (x.d > 0 ? y.l <= x.entry : y.h >= x.entry)); if (i < 0 || w[i].at > x.filled || w[i].at + 72 * H > ahora) continue; // solo las que tuvieron sus 72 h: si no, quedan los stops y faltan las ganadoras
        const o = { s, t: w[i].at, d: x.d, en: x.entry, stop: x.stop }, ri = Math.abs(x.entry - x.stop), T = (x.target - x.entry) * x.d / ri, fee = FEE / (ri / x.entry * 100);
        const r = { modelo: (x.exit - x.entry) * x.d / ri, objetivo: seguir(w, i, o, T), tp1: seguir(w, i, o, 1), tp15: seguir(w, i, o, 1.5), tp2: seguir(w, i, o, 2), tp3: seguir(w, i, o, 3), beObjetivo: seguir(w, i, o, T, { be: 1 }), mitadObjetivo: seguir(w, i, o, T, { mitad: 1 }), mitad3: seguir(w, i, o, 3, { mitad: 1 }) };
        if (Object.values(r).some((v) => v === null)) continue;
        const giro = x.status === 'Salida por giro';
        r.giroSiPierde = giro && r.modelo < 0 ? r.modelo : r.objetivo; r.giroSiGana = giro && r.modelo >= 0 ? r.modelo : r.objetivo;
        for (const k in r) r[k] -= fee;
        const a = SA.filter((y) => y.end <= x.at).at(-1), b = btc.filter((y) => y.end <= x.at).at(-1), h = new Date(x.at).getUTCHours();
        L.push({ s, t: o.t, r, giro, T, f: { lado: x.d > 0 ? 'compra' : 'venta', fuente: x.source, ratio: T < 1.7 ? 'corto' : T < 3 ? 'medio' : 'largo', riesgo: ri / x.entry < .012 ? 'chico' : ri / x.entry < .023 ? 'medio' : 'grande',
          adx: a.adx < 17 ? 'bajo' : a.adx < 28 ? 'medio' : 'alto', ema55: String((a.c - a.ema55) * x.d > 0), btcT: String((b.c - b.ema55) * x.d > 0), btcB: String(b.bias === x.d), hora: String(Math.floor(h / 6)), puesto: puesto < 30 ? 'top30' : 'resto' } });
      }
    } catch (e) { (out.errores ||= {})[e.message] = (out.errores?.[e.message] || 0) + 1; }
  }
}));
L.sort((a, b) => a.t - b.t);
const wil = (g, n) => { if (!n) return '0-0'; const z = 1.96, p = g / n, k = 1 + z * z / n, a = (p + z * z / 2 / n) / k, b = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / k; return `${Math.round((a - b) * 100)}-${Math.round((a + b) * 100)}`; };
const res = (G, k) => { const v = G.map((x) => x.r[k]), n = v.length, m = v.reduce((a, b) => a + b, 0) / (n || 1), sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (n || 1)), g = v.filter((x) => x > 0).length; return [n, Math.round(g / (n || 1) * 100), wil(g, n), +(m * n).toFixed(1), +m.toFixed(3), +(1.96 * sd / Math.sqrt(n || 1)).toFixed(3)]; };
const c = Math.floor(L.length * .6), V = L.slice(0, c), Nu = L.slice(c), salidas = Object.keys(L[0]?.r || {});
out.n = L.length; out.desde = L[0]?.t; out.corte = Nu[0]?.t; out.giros = L.filter((x) => x.giro).length;
out.sinMejores = Object.fromEntries(salidas.map((k) => [k, [1, 3, 10].map((n) => +L.map((x) => x.r[k]).sort((a, b) => b - a).slice(n).reduce((a, b) => a + b, 0).toFixed(1))]));
const desdeVivo = Date.UTC(2026, 11, 17); out.enVivo = Object.fromEntries(salidas.map((k) => [k, res(L.filter((x) => x.t >= desdeVivo), k)]));
out.mejores = [...L].sort((a, b) => b.r.modelo - a.r.modelo).slice(0, 5).map((x) => [x.s, new Date(x.t).toISOString().slice(0, 13), +x.r.modelo.toFixed(1), +x.r.tp3.toFixed(1), x.giro]);
out.meses = Object.fromEntries(['modelo', 'objetivo', 'tp2', 'tp3', 'mitad3'].map((k) => [k, [0, 1, 2].map((i) => res(L.filter((x) => Math.min(2, Math.floor((x.t - L[0].t) / (30 * D))) === i), k))]));
out.columnas = '[casos, % que gana, margen, R total, R por operación, ± R]';
out.salidas = Object.fromEntries(salidas.map((k) => [k, { todo: res(L, k), viejo: res(V, k), nuevo: res(Nu, k) }]));
// Fuerza: suma de ventajas de cada dato, medidas solo en lo viejo y achicadas cuando hay pocos casos.
out.fuerza = {};
for (const k of ['tp1', 'tp2', 'objetivo', 'modelo']) {
  const gana = (x) => x.r[k] > 0, lo = (p) => Math.log(p / (1 - p)), base = V.filter(gana).length / V.length, P = {};
  for (const f of Object.keys(L[0].f)) for (const v of new Set(L.map((x) => x.f[f]))) { const G = V.filter((x) => x.f[f] === v), w = G.filter(gana).length; P[f + v] = lo((w + 30 * base) / (G.length + 30)) - lo(base); }
  const pts = (x) => Object.entries(x.f).reduce((s, [f, v]) => s + P[f + v], 0), o = V.map(pts).sort((a, b) => a - b), [u1, u2] = [o[Math.floor(o.length / 3)], o[Math.floor(o.length * 2 / 3)]];
  const nivel = (x) => { const p = pts(x); return p < u1 ? 'debil' : p < u2 ? 'media' : 'fuerte'; };
  out.fuerza[k] = { base: +(base * 100).toFixed(0), umbrales: [u1, u2].map((x) => +x.toFixed(3)), puntos: Object.fromEntries(Object.entries(P).map(([a, b]) => [a, +b.toFixed(2)])),
    ...Object.fromEntries(['debil', 'media', 'fuerte'].map((n) => [n, { viejo: res(V.filter((x) => nivel(x) === n), k), nuevo: res(Nu.filter((x) => nivel(x) === n), k), nuevoModelo: res(Nu.filter((x) => nivel(x) === n), 'modelo') }])) };
}
out.porDato = Object.fromEntries(Object.keys(L[0].f).map((f) => [f, Object.fromEntries([...new Set(L.map((x) => x.f[f]))].map((v) => [v, ['tp1', 'tp2', 'modelo'].map((k) => [res(V.filter((x) => x.f[f] === v), k).slice(0, 2).concat(res(V.filter((x) => x.f[f] === v), k)[4]), res(Nu.filter((x) => x.f[f] === v), k).slice(0, 2).concat(res(Nu.filter((x) => x.f[f] === v), k)[4])])]))]));
out.pedidos = pedidos; out.fallas = fallas; out.seg = Math.round((Date.now() - ahora) / 1000);
mkdirSync('out', { recursive: true }); writeFileSync('out/r.json', JSON.stringify(out)); writeFileSync('out/index.html', 'ok'); console.log(JSON.stringify(out).length, out.n, out.seg, pedidos, fallas);
