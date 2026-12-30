// Doble de publico/logica.js, solo con lo que usa gestion-regla.js. Al publicar, las pruebas corren con el archivo real (PUBLICO=carpeta).
export const CATEGORIA = 'USDT-FUTURES';
export const lados = { long: { signo: 1, abrir: 'buy', cerrar: 'sell' }, short: { signo: -1, abrir: 'sell', cerrar: 'buy' } };
export const leerNumero = (v, nombre) => { const n = Number(String(v).trim().replace(',', '.')); if (!(n > 0)) throw new Error(`${nombre}: escribí un número`); return n; };
export const aMultiplo = (v, m) => (Math.floor(v / Number(m) + 1e-6) * Number(m)).toFixed((String(m).split('.')[1] || '').length);
export const conModo = (posSide, holdMode) => (holdMode === 'hedge_mode' ? { posSide } : {});
export const paraCerrar = (posSide, holdMode) => (holdMode === 'hedge_mode' ? { posSide } : { reduceOnly: 'yes' });
export const armarCierre = (x, holdMode, clientOid) => ({ category: CATEGORIA, symbol: x.symbol, side: lados[x.posSide].cerrar, qty: String(x.total), orderType: 'market', ...paraCerrar(x.posSide, holdMode), clientOid });
export function armarStop(x, contrato, stop, holdMode, clientOid) {
  if ((Number(x.markPrice) - stop) * lados[x.posSide].signo <= 0) throw new Error('Stop: del lado equivocado');
  return { category: CATEGORIA, symbol: x.symbol, type: 'tpsl', side: lados[x.posSide].cerrar, ...paraCerrar(x.posSide, holdMode), stopLoss: aMultiplo(stop, contrato.priceMultiplier), clientOid };
}
