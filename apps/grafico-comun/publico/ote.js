// Zonas OTE (entre 61,8 % y 78,6 % de retroceso de un tramo alcista). Es la misma cuenta que usa «Mis monedas» en la app de alertas:
// si se cambia una hay que cambiar la otra. Solo cuentas: sin red ni pantalla.

const K = 4; // un giro cuenta si se movió 4 veces el rango normal de una vela
const ULTIMOS = 4; // tramos hacia atrás que se miran
/** Velas de cada tiempo. Con otra cantidad cambia el rango normal y las zonas no coinciden con las de «Mis monedas». */
export const TIEMPOS_OTE = [['4H', '4 h', 300], ['1D', '1 día', 90]];
export const ESTADOS = {
  esperando: 'Esperando retroceso', cerca: 'Acercándose: pasó el 50 % del tramo', enote: 'El precio está dentro de la zona',
  profunda: 'Debajo de la zona, todavía sobre la invalidación', activa: 'Rebotó desde la zona', parcial1: 'Tocó el primer parcial',
  encurso: 'Tramo todavía subiendo: la zona se corre si hace otro máximo',
};
const CERRADOS = ['cancelada', 'vencida', 'invalidada', 'completa'];

const mediana = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Giros alternados de piso (s -1) y techo (s 1). c: vela que confirmó el giro. */
function giros(L, umbral) {
  const G = [];
  let lado = 0;
  let alto = { i: 0, v: L[0].high };
  let bajo = { i: 0, v: L[0].low };
  for (let i = 1; i < L.length; i++) {
    const { high, low } = L[i];
    if (lado >= 0 && high > alto.v) alto = { i, v: high };
    if (lado <= 0 && low < bajo.v) bajo = { i, v: low };
    if (lado <= 0 && (lado || bajo.i < i) && high >= bajo.v * (1 + umbral)) {
      G.push({ ...bajo, s: -1, c: i });
      lado = 1;
      alto = { i, v: high };
    } else if (lado >= 0 && (lado || alto.i < i) && low <= alto.v * (1 - umbral)) {
      G.push({ ...alto, s: 1, c: i });
      lado = -1;
      bajo = { i, v: low };
    }
  }
  return { G, lado, alto };
}

const medidas = (a, b) => { const r = b - a; return { a, b, mitad: b - 0.5 * r, alto: b - 0.618 * r, bajo: b - 0.786 * r, invalida: a, p1: a + 1.272 * r, p2: a + 1.618 * r }; };

/** Qué pasó con el tramo desde que se confirmó su techo. */
function estado(L, x, a, b) {
  const espera = Math.min(10 * Math.max(1, b.i - a.i), 150);
  let cerca = false;
  let toco = -1;
  let parcial = false;
  for (let i = b.c; i < L.length; i++) {
    const { high, low } = L[i];
    if (toco < 0) {
      if (i > b.c && high > x.b) return 'cancelada';
      if (i - b.c > espera) return 'vencida';
      if (low <= x.mitad) cerca = true;
      if (low <= x.alto) toco = i;
    }
    if (toco >= 0) {
      if (low < x.a) return 'invalidada';
      if (high >= x.p1) parcial = true;
      if (high >= x.p2) return 'completa';
      if (i - toco > 200) return 'vencida';
    }
  }
  if (parcial) return 'parcial1';
  const px = L.at(-1).close;
  if (toco >= 0) return px > x.alto ? 'activa' : px >= x.bajo ? 'enote' : 'profunda';
  return cerca ? 'cerca' : 'esperando';
}

/** La zona vigente: { bajo, alto, invalida, p1, p2, estado, desde } o null. desde: hora del techo del tramo. */
export function zonaOte(L) {
  if (!(L?.length >= 30)) return null;
  const umbral = K * mediana(L.map((v) => v.high / v.low - 1));
  const { G, lado, alto } = giros(L, umbral);
  const grande = (a, b) => 0.618 * (b - a) >= umbral * b;
  for (let j = G.length - 1, n = 0; j > 0 && n < ULTIMOS; j--) {
    const [a, b] = [G[j - 1], G[j]];
    if (b.s < 0 || !grande(a.v, b.v)) continue;
    n++;
    const x = medidas(a.v, b.v);
    const e = estado(L, x, a, b);
    if (!CERRADOS.includes(e)) return { ...x, estado: e, desde: L[b.i].timestamp };
  }
  const u = G.at(-1);
  if (lado === 1 && alto.i > u.i && grande(u.v, alto.v)) return { ...medidas(u.v, alto.v), estado: 'encurso', desde: L[alto.i].timestamp };
  return null;
}
