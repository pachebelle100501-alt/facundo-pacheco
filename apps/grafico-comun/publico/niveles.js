// Smart Money (BOS, CHoCH, Fair Value Gap) y niveles donde el precio puede frenar o acelerar. Solo cuentas: sin red ni pantalla.
// Las velas son { timestamp, open, high, low, close, volume }, en orden, y la última todavía se está formando.

const HORA_MS = 36e5;
export const OPCIONES = {
  smc: [['BOS', 'BOS'], ['CHOCH', 'CHoCH'], ['FVG', 'Fair Value Gap']],
  niv: [['ZONA', 'Zonas de rebote'], ['HORA', 'Máx. y mín. 1 h'], ['DIA', 'Máx. y mín. de ayer'], ['SEM', 'Semana pasada'], ['POC', 'Más volumen (POC)'], ['LIQ', 'Liquidaciones (est.)']],
};
/** Prendidas la primera vez: pocas, para que se vean las velas. */
export const DE_ENTRADA = ['BOS', 'CHOCH', 'FVG', 'ZONA', 'HORA'];

const rango = (L, i) => (i ? Math.max(L[i].high, L[i - 1].close) - Math.min(L[i].low, L[i - 1].close) : L[i].high - L[i].low);
/** Recorrido normal de una vela: promedio de las últimas n. */
export function atr(L, n = 14) {
  const desde = Math.max(0, L.length - n);
  let s = 0;
  for (let i = desde; i < L.length; i++) s += rango(L, i);
  return s / Math.max(1, L.length - desde);
}
/** Un giro: la vela más alta (s 1) o más baja (s -1) entre las n de cada lado. */
function esGiro(L, i, n, s) {
  const v = (k) => (s > 0 ? L[k].high : -L[k].low);
  for (let k = 1; k <= n; k++) if (!(v(i) > v(i - k)) || !(v(i) >= v(i + k))) return false;
  return true;
}

/**
 * Rupturas de estructura, contadas con el cierre: una mecha sola no rompe nada.
 * BOS: rompe a favor de la tendencia. CHoCH: rompe en contra, primer aviso de cambio. a: vela del giro. b: vela que lo rompió.
 */
export function estructura(L, n = 5) {
  const out = [];
  const giro = { 1: null, '-1': null };
  let tendencia = 0;
  for (let i = 2 * n; i < L.length - 1; i++) {
    for (const s of [1, -1]) {
      const c = i - n; // recién acá el giro está confirmado
      if (esGiro(L, c, n, s)) giro[s] = { a: c, v: s > 0 ? L[c].high : L[c].low };
      const g = giro[s];
      if (!g || (L[i].close - g.v) * s <= 0) continue;
      out.push({ s, a: g.a, b: i, v: g.v, tipo: tendencia === -s ? 'CHOCH' : 'BOS' });
      tendencia = s;
      giro[s] = null;
    }
  }
  return out;
}

/** Fair Value Gaps sin llenar: { s, bajo, alto, i }. Se achican a medida que el precio entra y desaparecen al llenarse. Los muy chicos no cuentan. */
export function brechas(L, minimo = 0.25) {
  let abiertas = [];
  let medio = 0;
  for (let i = 0; i < L.length; i++) {
    const v = L[i];
    medio = i ? medio + (rango(L, i) - medio) / Math.min(i + 1, 14) : rango(L, i);
    if (abiertas.length) {
      abiertas = abiertas.flatMap((b) => {
        if (b.s > 0 ? v.low >= b.alto : v.high <= b.bajo) return [b];
        const x = b.s > 0 ? { ...b, alto: v.low } : { ...b, bajo: v.high };
        return x.alto > x.bajo ? [x] : [];
      });
    }
    if (i < 2 || i === L.length - 1) continue; // la vela en curso todavía puede cerrar el hueco
    const p = L[i - 2];
    if (v.low - p.high > medio * minimo) abiertas.push({ s: 1, bajo: p.high, alto: v.low, i: i - 1 });
    else if (p.low - v.high > medio * minimo) abiertas.push({ s: -1, bajo: v.high, alto: p.low, i: i - 1 });
  }
  return abiertas;
}
/** Las n más cercanas de cada lado del precio. */
export function brechasCerca(B, precio, n = 2) {
  const lejos = (b) => Math.max(0, b.bajo - precio, precio - b.alto);
  const lado = (f) => B.filter(f).sort((a, b) => lejos(a) - lejos(b)).slice(0, n);
  return [...lado((b) => (b.alto + b.bajo) / 2 >= precio), ...lado((b) => (b.alto + b.bajo) / 2 < precio)];
}

/** Precios donde ya giró dos veces o más: { v, toques }. Pesan más los toques y lo reciente. */
export function zonas(L, porLado = 2, n = 3) {
  const giros = [];
  for (let i = n; i < L.length - 1 - n; i++) for (const s of [1, -1]) if (esGiro(L, i, n, s)) giros.push({ v: s > 0 ? L[i].high : L[i].low, w: 0.5 + (0.5 * i) / L.length });
  giros.sort((a, b) => a.v - b.v);
  const ancho = atr(L, 50) * 0.6;
  const armadas = [];
  // Ventana que junta más peso, después la siguiente sin repetir giros.
  let quedan = giros;
  while (quedan.length > 1 && armadas.length < 30) {
    let mejor = null;
    for (let i = 0, j = 0, w = 0; j < quedan.length; j++) {
      w += quedan[j].w;
      while (quedan[j].v - quedan[i].v > ancho) w -= quedan[i++].w;
      if (j > i && (!mejor || w > mejor.w + 1e-9)) mejor = { i, j, w };
    }
    if (!mejor) break;
    const g = quedan.slice(mejor.i, mejor.j + 1);
    armadas.push({ v: g.reduce((a, x) => a + x.v * x.w, 0) / mejor.w, toques: g.length, w: mejor.w });
    quedan = [...quedan.slice(0, mejor.i), ...quedan.slice(mejor.j + 1)];
  }
  const px = L.at(-1).close;
  const cerca = atr(L, 50) * 12;
  const elegir = (s) => armadas.filter((z) => (z.v - px) * s > 0 && Math.abs(z.v - px) <= cerca).sort((a, b) => b.w - a.w).slice(0, porLado);
  return [...elegir(1), ...elegir(-1)].map(({ v, toques }) => ({ v, toques }));
}

/** Precio con más volumen de las últimas 60 velas. La misma cuenta que usa el radar Trading Latino de la app de alertas. */
export function poc(L) {
  const w = L.slice(0, -1).slice(-60);
  if (w.length < 20) return null;
  const bajo = Math.min(...w.map((x) => x.low));
  const paso = (Math.max(...w.map((x) => x.high)) - bajo) / 24;
  if (!(paso > 0)) return null;
  const pisos = Array(24).fill(0);
  for (const x of w) {
    if (x.high === x.low) { pisos[Math.min(23, Math.floor((x.low - bajo) / paso))] += x.volume; continue; }
    for (let j = 0; j < 24; j++) pisos[j] += (x.volume * Math.max(0, Math.min(x.high, bajo + (j + 1) * paso) - Math.max(x.low, bajo + j * paso))) / (x.high - x.low);
  }
  const mayor = Math.max(...pisos);
  return mayor > 0 ? bajo + (pisos.indexOf(mayor) + 0.5) * paso : null;
}

const APALANCADOS = [[10, 0.2], [25, 0.3], [50, 0.3], [100, 0.2]]; // reparto supuesto: ningún exchange lo publica
const MMR = 0.004;
/**
 * Dónde se juntarían más liquidaciones: { arriba, abajo } o null. Es una estimación: ningún exchange publica los precios reales.
 * Cada suba del interés abierto son posiciones nuevas, del lado para el que fue la vela. Se calcula dónde se liquidarían y se borran las que el precio ya tocó.
 * L: velas de 1 h. interes: [{ timestamp: fin del período, openInterest }].
 */
export function liquidaciones(L, interes) {
  const oi = new Map(interes.map((x) => [Math.round(Number(x.timestamp) / HORA_MS) * HORA_MS, Number(x.openInterest)]));
  const vivas = [];
  let usadas = 0;
  L.forEach((v, i) => {
    for (let k = vivas.length - 1; k >= 0; k--) if (vivas[k].s > 0 ? v.low <= vivas[k].v : v.high >= vivas[k].v) vivas.splice(k, 1);
    const sube = oi.get(v.timestamp + HORA_MS) - oi.get(v.timestamp);
    if (!Number.isFinite(sube) || i === L.length - 1) return;
    usadas++;
    if (sube <= 0 || v.close === v.open) return;
    const s = v.close > v.open ? 1 : -1;
    const ent = (v.open + v.high + v.low + v.close) / 4;
    for (const [x, w] of APALANCADOS) vivas.push({ s, v: ent * (1 - s * (1 / x - MMR)), w: sube * w });
  });
  if (usadas < 24) return null;
  const px = L.at(-1).close;
  const ancho = Math.max(atr(L, 50) * 0.5, px * 1e-4);
  const mayor = (s) => {
    const pisos = new Map();
    for (const x of vivas) {
      if (x.s !== s || (px - x.v) * s <= 0 || Math.abs(x.v / px - 1) > 0.12) continue;
      const k = Math.floor(x.v / ancho);
      const y = pisos.get(k) || { w: 0, m: 0 };
      pisos.set(k, { w: y.w + x.w, m: y.m + x.w * x.v });
    }
    const y = [...pisos.values()].sort((a, b) => b.w - a.w)[0];
    return y ? y.m / y.w : null;
  };
  return { arriba: mayor(-1), abajo: mayor(1) };
}

/** Velas que hacen falta para lo que está prendido, según el tiempo que se mira. */
export const MARCO_ZONA = { '1m': '1H', '3m': '1H', '5m': '1H', '15m': '1H', '1H': '4H', '4H': '1D', '1D': '1D', '1W': '1D' };
export function queLeer(on, marco) {
  const x = new Set();
  if (on.includes('ZONA')) x.add(MARCO_ZONA[marco]);
  if (on.includes('HORA') || on.includes('LIQ')) x.add('1H');
  if (on.includes('DIA') || on.includes('SEM')) x.add('1D');
  if (on.includes('POC')) x.add('4H');
  return [...x];
}

/** Junta los niveles prendidos: [{ v, nombres }]. Los que caen casi en el mismo precio van en una sola línea. velas: { '1H': [...] }. semanas: arma semanales con diarias. */
export function armarNiveles({ on, marco, velas, interes, semanas }) {
  const N = [];
  const poner = (v, nombre) => { if (v > 0) N.push({ v, nombre }); };
  const extremos = (L, de) => { const x = L?.at(-2); if (x) { poner(x.high, `Máx. ${de}`); poner(x.low, `Mín. ${de}`); } };
  if (on.includes('HORA') && !['1D', '1W'].includes(marco)) extremos(velas['1H'], '1 h'); // en velas de un día quedan pegados al precio
  if (on.includes('DIA')) extremos(velas['1D'], 'ayer');
  if (on.includes('SEM') && velas['1D']) extremos(semanas(velas['1D']), 'semana');
  if (on.includes('POC') && velas['4H']) poner(poc(velas['4H']), 'POC');
  const deZona = velas[MARCO_ZONA[marco]];
  if (on.includes('ZONA') && deZona?.length > 20) for (const z of zonas(deZona)) poner(z.v, `Rebote ×${z.toques}`);
  if (on.includes('LIQ') && interes && velas['1H']) {
    const q = liquidaciones(velas['1H'], interes);
    if (q) { poner(q.arriba, 'Liq. shorts ≈'); poner(q.abajo, 'Liq. longs ≈'); }
  }
  const alguna = Object.values(velas).find((L) => L?.length);
  if (!alguna) return [];
  const cerca = Math.max(alguna.at(-1).close * 0.0012, velas['1H'] ? atr(velas['1H']) * 0.2 : 0);
  const juntos = [];
  for (const x of N.sort((a, b) => a.v - b.v)) {
    const u = juntos.at(-1);
    if (u && x.v - u.desde <= cerca) { u.nombres.push(x.nombre); u.suma += x.v; u.v = u.suma / u.nombres.length; }
    else juntos.push({ desde: x.v, suma: x.v, v: x.v, nombres: [x.nombre] });
  }
  // Los tres más cercanos de cada lado: más líneas tapan las velas.
  const px = alguna.at(-1).close;
  const abajo = juntos.filter((x) => x.v < px).slice(-3);
  const arriba = juntos.filter((x) => x.v >= px).slice(0, 3);
  return [...abajo, ...arriba].map(({ v, nombres }) => ({ v, nombres }));
}

/** Los dos niveles más cercanos de cada lado, para contar qué sigue si el primero se rompe. */
export function porLado(niveles, precio) {
  const arriba = niveles.filter((x) => x.v > precio).sort((a, b) => a.v - b.v).slice(0, 2);
  const abajo = niveles.filter((x) => x.v < precio).sort((a, b) => b.v - a.v).slice(0, 2);
  return { arriba, abajo };
}

const VERDE = '#4fd18b';
const ROJO = '#ff7b7b';
const CELESTE = '#8fc3ff';
const VIOLETA = '#d58bff';
const RUPTURAS = 4; // las últimas a la vista
/** Dibuja todo debajo de las velas propias del usuario. Devuelve la función que llama grafico.js en cada cuadro. */
export function crearCapa({ on, niveles, formato }) {
  let clave = '';
  let E = [];
  let B = [];
  return ({ L, X, Y, w, h, r, rot }) => {
    const u = L.at(-1);
    const nueva = `${L.length}:${L[0].timestamp}:${u.timestamp}:${u.high}:${u.low}`;
    if (nueva !== clave) { clave = nueva; E = estructura(L).filter((e) => on.includes(e.tipo)); B = on.includes('FVG') ? brechas(L) : []; }
    const adentro = (y) => y > 4 && y < h - 4;
    let g = '';
    for (const b of brechasCerca(B, u.close)) {
      const [y1, y2, x] = [Y(b.alto), Y(b.bajo), Math.max(0, X(L[b.i].timestamp))];
      if (y2 < 0 || y1 > h || x >= w) continue;
      const c = b.s > 0 ? VERDE : ROJO;
      g += `<rect data-n="FVG" x="${x}" y="${y1}" width="${w - x}" height="${Math.max(2, y2 - y1)}" fill="${c}" fill-opacity=".13"/>`;
      if (y2 - y1 > 12 && adentro((y1 + y2) / 2)) g += `<text x="${x + 4}" y="${(y1 + y2) / 2 + 4}" fill="${c}" font-size="10">FVG</text>`;
    }
    for (const e of E.filter((x) => x.b >= r.from && x.a <= r.to).slice(-RUPTURAS)) {
      const [y, a, b] = [Y(e.v), X(L[e.a].timestamp), X(L[e.b].timestamp)];
      if (!adentro(y)) continue;
      const c = e.s > 0 ? VERDE : ROJO;
      g += `<line data-n="${e.tipo}" x1="${a}" y1="${y}" x2="${b}" y2="${y}" stroke="${c}" stroke-width="1.2"${e.tipo === 'BOS' ? ' stroke-dasharray="3 3"' : ''}/>`
        + `<text x="${Math.max(16, (a + b) / 2)}" y="${y + (e.s > 0 ? -4 : 12)}" fill="${c}" font-size="10" text-anchor="middle">${e.tipo === 'BOS' ? 'BOS' : 'CHoCH'}</text>`;
    }
    for (const n of niveles()) {
      const y = Y(n.v);
      if (!adentro(y)) continue;
      const c = n.nombres.every((x) => x.startsWith('Liq')) ? VIOLETA : CELESTE;
      g += `<line data-n="nivel" x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="${c}" stroke-width="1" stroke-opacity=".7" stroke-dasharray="1 4"/>`;
      rot.push({ y, x: w - 8, n: `${n.nombres.slice(0, 2).join(' + ')}${n.nombres.length > 2 ? ' +' : ''} ${formato(n.v)}`, c, m: 'text-anchor="end" font-size="11"' });
    }
    return g;
  };
}
