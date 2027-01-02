// Medición de señales con velas públicas de Bitget. No usa claves ni toca la cuenta.
import { writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const TL = createRequire(import.meta.url)('../trading-latino.js');
const API = 'https://api.bitget.com/api/v2/mix/market/', H = 3600e3, FEE = .12, N = +process.env.MED_N || 150;
const MS = { '5m': 3e5, '15m': 9e5, '1H': H, '4H': 4 * H };
const sleep = (t) => new Promise((l) => setTimeout(l, t));
let turno = Date.now(), pedidos = 0, fallas = 0;
async function get(p, q) {
  for (let k = 0; k < 4; k++) {
    const t = Math.max(turno, Date.now()); turno = t + 75; await sleep(t - Date.now());
    pedidos++;
    try { const r = await fetch(API + p + '?' + new URLSearchParams(q), { signal: AbortSignal.timeout(15000) }); const j = await r.json(); if (j.code === '00000') return j.data; } catch {}
    await sleep(600 * (k + 1));
  }
  fallas++; return [];
}
async function velas(symbol, g, desde, hasta) {
  const m = new Map();
  for (let fin = hasta; fin > desde;) {
    const d = await get('candles', { symbol, productType: 'USDT-FUTURES', granularity: g, limit: 1000, endTime: fin });
    if (!d.length) break;
    for (const x of d) m.set(+x[0], x);
    const min = Math.min(...d.map((x) => +x[0])); if (min >= fin) break; fin = min;
  }
  return [...m.values()].filter((x) => +x[0] >= desde).sort((a, b) => a[0] - b[0]);
}
const num = (w) => w.map((x) => ({ at: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] }));
// Recorre velas desde t: hasta dónde llega a favor antes del stop. En la misma vela manda el stop.
function recorrer(w, t, d, en, stop, horas) {
  const ri = Math.abs(en - stop); let mfe = 0, mae = 0, i = w.findIndex((x) => x.at >= t), fin = t + horas * H, c = en;
  if (i < 0) return null;
  for (; i < w.length && w[i].at < fin; i++) {
    const x = w[i];
    if (d > 0 ? x.l <= stop : x.h >= stop) return { mfe, mae: 1, stop: x.at, i, r: -1 };
    mfe = Math.max(mfe, ((d > 0 ? x.h : x.l) - en) * d / ri); mae = Math.max(mae, -((d > 0 ? x.l : x.h) - en) * d / ri); c = x.c;
  }
  // Abierta: cuenta solo en los objetivos que ya tocó. Descartarla entera sacaba ganadoras recientes y dejaba los stops.
  return { mfe, mae, stop: 0, r: (c - en) * d / ri, ab: w.at(-1).at + 6 * H < fin };
}
// Segunda entrada: después del stop, primera vela que cierra otra vez del lado bueno del stop. Stop nuevo: el extremo de la barrida.
function segunda(w, o, k, horas, espera) {
  let ext = o.stop;
  for (let i = k.i; i < w.length && w[i].at < k.stop + espera * H; i++) {
    const x = w[i]; ext = o.d > 0 ? Math.min(ext, x.l) : Math.max(ext, x.h);
    if ((x.c - o.stop) * o.d > 0) {
      const stop = ext * (1 - o.d * .001), rp = Math.abs(x.c - stop) / x.c * 100; if (rp < .4) return null;
      const g = recorrer(w, x.at + 1, o.d, x.c, stop, horas); if (!g) return null;
      return { ...o, t: x.at, en: x.c, stop, rp, k: g, chica: Math.abs(x.c - stop) / Math.abs(o.en - o.stop) };
    }
  }
  return null;
}
const MUL = [.5, .75, 1, 1.5, 2, 3];
const wil = (g, n) => { if (!n) return [0, 0]; const z = 1.96, p = g / n, q = 1 + z * z / n, a = (p + z * z / 2 / n) / q, b = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / q; return [Math.round((a - b) * 100), Math.round((a + b) * 100)]; };
const lista_ = (L, m) => L.filter((x) => !x.k.ab || x.k.mfe >= m);
const res = (x, m) => (x.k.mfe >= m ? m : x.k.r) - FEE / x.rp;
function tabla(L) { return MUL.map((m) => { const T = L; L = lista_(T, m); const g = L.filter((x) => x.k.mfe >= m).length, f = [m, L.length, L.length ? Math.round(g / L.length * 100) : 0, wil(g, L.length).join('-'), +L.reduce((s, x) => s + res(x, m), 0).toFixed(1)]; L = T; return f; }); }
const fila = (L, m) => { L = lista_(L, m); const g = L.filter((x) => x.k.mfe >= m).length; return { n: L.length, ac: L.length ? +(g / L.length * 100).toFixed(0) : 0, mg: wil(g, L.length).join('-'), R: +L.reduce((s, x) => s + res(x, m), 0).toFixed(1) }; };
// Filtros: se eligen con el 70 % viejo y se comprueban con el 30 % nuevo.
function filtros(L, F, minimo) {
  L = [...L].sort((a, b) => a.t - b.t); const c = Math.floor(L.length * .7), A = L.slice(0, c), B = L.slice(c), P = [];
  for (const [k, f] of Object.entries(F)) {
    const v = A.map(f).filter((x) => x != null); if (!v.length) continue;
    if (typeof v[0] === 'boolean' || typeof v[0] === 'string') for (const u of new Set(v)) P.push([`${k}=${u}`, (x) => f(x) === u]);
    else { v.sort((a, b) => a - b); for (const q of [.25, .5, .75]) { const u = v[Math.floor(v.length * q)]; P.push([`${k}>=${+u.toPrecision(3)}`, (x) => f(x) != null && f(x) >= u]); P.push([`${k}<${+u.toPrecision(3)}`, (x) => f(x) != null && f(x) < u]); } }
  }
  const C = P.map((p) => [p]); for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (P[i][0].split(/[=<>]/)[0] !== P[j][0].split(/[=<>]/)[0]) C.push([P[i], P[j]]);
  const out = [];
  for (const m of MUL.filter((m) => m <= 2)) {
    const ok = C.map((g) => ({ g, a: fila(A.filter((x) => g.every((p) => p[1](x))), m) })).filter((x) => x.a.n >= minimo && x.a.ac >= 60 && x.a.R > 0).sort((x, y) => y.a.R / y.a.n - x.a.R / x.a.n);
    const top = ok.slice(0, 5).map((x) => ({ f: x.g.map((p) => p[0]).join(' y '), viejo: x.a, nuevo: fila(B.filter((y) => x.g.every((p) => p[1](y))), m) }));
    const todos = ok.map((x) => fila(B.filter((y) => x.g.every((p) => p[1](y))), m)).filter((x) => x.n >= 8);
    out.push({ tp: m, base: { viejo: fila(A, m), nuevo: fila(B, m) }, pasan: ok.length, seSostienen: todos.filter((x) => x.ac >= 60 && x.R > 0).length, comprobados: todos.length, top });
  }
  return out;
}
function monedas(L, m) {
  L = [...L].sort((a, b) => a.t - b.t); const t = L[Math.floor(L.length / 2)]?.t, M = {};
  for (const x of L) { const k = M[x.s] ||= { a: [], b: [] }; (x.t < t ? k.a : k.b).push(x); }
  const V = Object.values(M), b = V.filter((k) => k.a.length >= 4 && fila(k.a, m).ac >= 60), r = V.filter((k) => k.a.length >= 4 && fila(k.a, m).ac < 60);
  return { tp: m, monedas: V.length, casosPorMoneda: +(L.length / V.length).toFixed(1), buenasAntes: { monedas: b.length, despues: fila(b.flatMap((k) => k.b), m) }, restoAntes: { monedas: r.length, despues: fila(r.flatMap((k) => k.b), m) } };
}
const ahora = Date.now(), out = { at: ahora };
const tick = (await get('tickers', { productType: 'USDT-FUTURES' })).sort((a, b) => b.usdtVolume - a.usdtVolume);
const con = new Map((await get('contracts', { productType: 'USDT-FUTURES' })).map((c) => [c.symbol, c]));
const cripto = tick.filter((t) => con.get(t.symbol) && con.get(t.symbol).isRwa !== 'YES');
const lista = cripto.slice(0, N).map((t) => t.symbol);
const btc4 = TL.series(await velas('BTCUSDT', '4H', ahora - 160 * 24 * H, ahora), '4H', ahora).candles;
const btcEn = (t) => { let y = null; for (const x of btc4) { if (x.end > t) break; y = x; } return y; };
const enlotes = async (L, n, f) => { const q = [...L]; await Promise.all(Array.from({ length: n }, async () => { while (q.length) await f(q.shift()).catch((e) => { (out.errores ||= {})[e.message] = (out.errores?.[e.message] || 0) + 1; }); })); };

// 1. Trading Latino, misma regla de la app, unos 50 días.
const tl = [], tl2 = [], app = [];
await enlotes(lista, 8, async (s) => {
  const c = con.get(s), paso = +c.priceEndStep * 10 ** -c.pricePlace;
  const [A, B, w0] = await Promise.all([velas(s, '4H', ahora - 160 * 24 * H, ahora), velas(s, '1H', ahora - 54 * 24 * H, ahora), velas(s, '15m', ahora - 51 * 24 * H, ahora)]);
  const r = TL.analyze({ major: A, minor: B, tick: paso }, 'USDT-FUTURES', ahora), w = num(w0), SA = TL.series(A, '4H', ahora).candles;
  for (const x of r.history) {
    if (!x.filled) continue; const t0 = x.filled - H; if (t0 < w[0].at) continue;
    // La entrada es una orden límite: desde la vela de 15 min que la toca.
    const i = w.findIndex((y) => y.at >= t0 && (x.d > 0 ? y.l <= x.entry : y.h >= x.entry)); if (i < 0) continue;
    const k = recorrer(w, w[i].at + 1, x.d, x.entry, x.stop, 72); if (!k) continue;
    const ya = x.d > 0 ? w[i].l <= x.stop : w[i].h >= x.stop, a = SA.filter((y) => y.end <= x.at).at(-1), b = btcEn(x.at);
    const o = { s, t: w[i].at, d: x.d, en: x.entry, stop: x.stop, rp: Math.abs(x.entry - x.stop) / x.entry * 100, k: ya ? { mfe: 0, r: -1, mae: 1, stop: w[i].at, i } : k, fuente: x.source, ratio: (x.target - x.entry) * x.d / Math.abs(x.entry - x.stop),
      adx: a.adx, tend: (a.c - a.ema55) * x.d > 0, btcT: (b.c - b.ema55) * x.d > 0, btcB: b.bias === x.d, hora: new Date(x.at).getUTCHours(), puesto: lista.indexOf(s) };
    tl.push(o); if (x.exit) app.push({ r: (x.exit - x.entry) * x.d / Math.abs(x.entry - x.stop) - FEE / o.rp });
    if (o.k.stop) { const g = segunda(w, o, o.k, 72, 24); if (g) tl2.push(g); }
  }
});
const F = { lado: (x) => x.d > 0 ? 'compra' : 'venta', fuente: (x) => x.fuente, ratio: (x) => x.ratio, riesgo: (x) => x.rp, adx: (x) => x.adx, aFavorEma55: (x) => x.tend, btcTendencia: (x) => x.btcT, btcImpulso: (x) => x.btcB, hora: (x) => x.hora, puesto: (x) => x.puesto };
const dias = (L) => L.length ? +((Math.max(...L.map((x) => x.t)) - Math.min(...L.map((x) => x.t))) / 864e5).toFixed(0) : 0;
out.latino = { dias: dias(tl), salidaActual: { n: app.length, gan: Math.round(app.filter((x) => x.r > 0).length / app.length * 100), R: +app.reduce((s, x) => s + x.r, 0).toFixed(1) }, todas: tabla(tl), stops: tl.filter((x) => x.k.stop).length, segunda: tabla(tl2), segundaCompras: tabla(tl2.filter((x) => x.d > 0)), zona: +(tl2.reduce((s, x) => s + x.chica, 0) / tl2.length).toFixed(2), filtros: filtros(tl, F, 40), filtros2: filtros(tl2, { ...F, chica: (x) => x.chica }, 25), monedas: [monedas(tl, .5), monedas(tl, 1)] };

// 2. Volumen, verdes y en contra: las que ya calcula la app.
const J = []; for (const p of [1, 2, 3]) { try { J.push(await (await fetch('https://alertas-cripto.vercel.app/api/saltos-historial?parte=' + p, { signal: AbortSignal.timeout(90000) })).json()); } catch (e) { out['parte' + p] = e.message; } }
const S = { volumen: J.flatMap((j) => j.planes), verdes: J.flatMap((j) => j.verdes), contra: J.flatMap((j) => j.contra) };
const sem = new Map(J.flatMap((j) => j.semaforo).map((x) => [x.s + x.t, x])), cache = {};
for (const [k, L] of Object.entries(S)) {
  const a = [], b = [], hs = k === 'verdes' ? 168 : k === 'contra' ? 24 : 48;
  await enlotes(L.filter((x) => x.te && x.en), 8, async (x) => {
    const w = await (cache[x.s] ||= velas(x.s + 'USDT', '5m', ahora - 14 * 24 * H, ahora).then(num)), d = x.d || 1, g = recorrer(w, x.te, d, x.en, x.stop, hs); if (!g) return;
    const y = sem.get(x.s + x.t), q = btcEn(x.t), o = { app: k === 'volumen' ? 0 : x, s: x.s, t: x.t, d, en: x.en, stop: x.stop, rp: Math.abs(x.en - x.stop) / x.en * 100, k: g, x: x.x, v: x.v, ch: x.ch, prev: x.prev, n: y?.n, sub: y?.sub, cae: y?.cae, btcT: (q.c - q.ema55) * d > 0, btcB: q.bias === d };
    a.push(o); if (g.stop) { const z = segunda(w, o, g, hs, 24); if (z) b.push(z); }
  });
  const G = { x: (x) => x.x, vol: (x) => x.v, ch: (x) => x.ch, prev: (x) => x.prev, sub: (x) => x.sub, cae: (x) => x.cae, riesgo: (x) => x.rp, btcTendencia: (x) => x.btcT, btcImpulso: (x) => x.btcB };
  out[k] = { dias: dias(a), horas: hs, todas: tabla(a), stops: a.filter((x) => x.k.stop).length, segunda: tabla(b), ...(k === 'volumen' ? {} : { lista: a.map((x) => ({ s: x.s, t: new Date(x.t).toISOString().slice(0, 16), mfe: +x.k.mfe.toFixed(2), stop: !!x.k.stop, ab: !!x.k.ab, rp: +x.rp.toFixed(1), app: x.app })) }), ...(k === 'volumen' ? { filtros: filtros(a, G, 20), monedas: monedas(a, 1) } : {}) };
}
out.pedidos = pedidos; out.fallas = fallas; out.seg = Math.round((Date.now() - ahora) / 1000);
mkdirSync('out', { recursive: true }); writeFileSync('out/r.json', JSON.stringify(out)); writeFileSync('out/index.html', 'ok'); console.log(JSON.stringify(out).length, out.seg, pedidos, fallas);
