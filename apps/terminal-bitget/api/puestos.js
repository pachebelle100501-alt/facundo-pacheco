'use strict';

// Puesto por capitalización de las 250 criptos más grandes, para el buscador de contratos: { puestos: { BTC: [1, 87000] } }.
// CoinGecko y, si no responde, CoinPaprika. Solo datos públicos. COINGECKO_DEMO_KEY es opcional.

const ESPERA_MS = 8000;
const CUANTOS = 250;

async function traer(url, headers = {}) {
  const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'terminal/1.0', ...headers }, signal: AbortSignal.timeout(ESPERA_MS) });
  if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
  return r.json();
}
const clave = process.env.COINGECKO_DEMO_KEY;
const FUENTES = [
  async () => (await traer(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${CUANTOS}&page=1`, clave ? { 'x-cg-demo-api-key': clave } : {}))
    .map((x) => [x.symbol, x.market_cap_rank, x.current_price]),
  async () => (await traer('https://api.coinpaprika.com/v1/tickers')).map((x) => [x.symbol, x.rank, x.quotes.USD.price]),
];

/** Con un ticker repetido queda el más grande. */
function armar(filas) {
  const puestos = {};
  for (const [ticker, puesto, precio] of filas.filter(([t, n, v]) => t && n > 0 && n <= CUANTOS && v > 0).sort((a, b) => a[1] - b[1])) puestos[String(ticker).toUpperCase()] ??= [puesto, precio];
  return puestos;
}

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.statusCode = 405; return res.end(); }
  for (const leer of FUENTES) {
    try {
      const puestos = armar(await leer());
      if (Object.keys(puestos).length < 50) throw new Error('lista incompleta');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=1800, stale-while-revalidate=86400');
      return res.end(JSON.stringify({ puestos }));
    } catch (e) { console.warn('puestos', e.message); }
  }
  res.statusCode = 503;
  res.setHeader('Cache-Control', 'no-store');
  return res.end();
};
module.exports.armar = armar;
