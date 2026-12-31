// Velas de una moneda por tramos: primero lo reciente y, al deslizar, lo anterior.
// Bitget no da velas semanales en esta API: se arman juntando las diarias, de lunes a domingo.

import { historial } from './mercado.js';

const DIA_MS = 864e5;
const AL_ABRIR = { '1m': '1000', '3m': '1000', '5m': '1000', '1D': '1000', '1W': '1000' }; // en velas del intervalo que se pide; 1W pide diarias
const AL_ABRIR_COMUN = '300';
const POR_TRAMO = { '1m': 900, '3m': 900, '5m': 900, '1W': 720 }; // en 1W son días
const POR_TRAMO_COMUN = 360;
const MARGEN = 10;

export const aVela = ([t, o, h, l, c, v]) => ({ timestamp: Number(t), open: +o, high: +h, low: +l, close: +c, volume: +v });

/** Apertura de la semana (lunes) de una vela diaria. Sirve si Bitget abre el día a las 0 UTC o a las 0 de Hong Kong (16 UTC del día anterior). */
export function lunesDe(t) {
  const dia = Math.ceil(t / DIA_MS); // el 1/1/1970 fue jueves
  return t - ((dia + 3) % 7) * DIA_MS;
}

/** Junta velas diarias en orden y devuelve semanales. */
export function semanas(dias) {
  const L = [];
  for (const d of dias) {
    const timestamp = lunesDe(d.timestamp);
    const s = L.at(-1);
    if (s?.timestamp !== timestamp) L.push({ ...d, timestamp });
    else L[L.length - 1] = { ...s, high: Math.max(s.high, d.high), low: Math.min(s.low, d.low), close: d.close, volume: s.volume + d.volume };
  }
  return L;
}

/** Con el celular dormido pasaron velas que no se leyeron: hay que volver a pedir el tramo entero. */
export const hayHueco = (ultima, nuevas) => nuevas.length > 0 && nuevas[0].timestamp > ultima.timestamp;

const desdeElLunes = (dias) => { const i = dias.findIndex((d) => lunesDe(d.timestamp) === d.timestamp); return i > 0 ? dias.slice(i) : dias; };

/** Fuente de velas de un gráfico: abrir(), anteriores() y ultimas(). paso: milisegundos de cada vela que se pide a Bitget. */
export function crearFuente({ symbol, marco, paso, mercado, sigue }) {
  const semanal = marco === '1W';
  const interval = semanal ? '1D' : marco;
  const pasoMs = semanal ? DIA_MS : paso;
  const armar = (L) => (semanal ? semanas(L) : L);
  let primera = null;
  let dias = []; // últimas diarias, para rearmar la semana en curso

  const pedir = async (limit) => (await mercado('candles', { symbol, interval, limit })).map(aVela).sort((a, b) => a.timestamp - b.timestamp);

  return {
    async abrir() {
      const limite = AL_ABRIR[marco] || AL_ABRIR_COMUN;
      let L = await pedir(limite).catch((error) => { if (limite === AL_ABRIR_COMUN) throw error; return pedir(AL_ABRIR_COMUN); });
      if (semanal) { L = desdeElLunes(L); dias = L.slice(-14); }
      primera = L[0]?.timestamp ?? null;
      return armar(L);
    },
    /** El tramo anterior. hay: si puede quedar más historia. */
    async anteriores() {
      const cantidad = POR_TRAMO[marco] || POR_TRAMO_COMUN;
      let L = (await historial(symbol, interval, pasoMs, cantidad, sigue, primera)).map(aVela).filter((v) => v.timestamp < primera);
      if (!L.length) return { velas: [], hay: false };
      const hay = L[0].timestamp <= primera - (cantidad - MARGEN) * pasoMs;
      if (semanal && hay) L = desdeElLunes(L); // la semana cortada viene entera en el próximo tramo
      primera = L[0].timestamp;
      return { velas: armar(L), hay };
    },
    async ultimas() {
      const nuevas = await pedir('2');
      if (!semanal) return nuevas;
      for (const x of nuevas) {
        if (x.timestamp === dias.at(-1)?.timestamp) dias[dias.length - 1] = x;
        else if (!dias.length || x.timestamp > dias.at(-1).timestamp) dias.push(x);
        else if (x.timestamp === dias.at(-2)?.timestamp) dias[dias.length - 2] = x;
      }
      dias = dias.slice(-14);
      return semanas(dias).slice(-2);
    },
  };
}
