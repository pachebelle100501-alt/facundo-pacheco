'use strict';

// Ficha de una moneda para la terminal. Solo datos públicos: no recibe ni usa la clave de Bitget.
// Datos: CoinGecko y, si no responde, CoinPaprika. Noticias: Google Noticias (RSS). Los destinos son fijos.
// COINGECKO_DEMO_KEY (opcional, gratis) da más pedidos por minuto.

const ESPERA_MS = 6000;
const NOTICIAS = 6;
const LIBERACIONES = 3;

async function traer(url, headers = {}) {
  const r = await fetch(url, { headers: { Accept: 'application/json, application/rss+xml, */*', 'User-Agent': 'terminal/1.0', ...headers }, signal: AbortSignal.timeout(ESPERA_MS) });
  if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
  return r;
}

/** 1000PEPEUSDT → { ticker: 'PEPE', factor: 1000 }. */
function partes(symbol) {
  const base = symbol.replace(/USDT$/, '');
  const [, prefijo, resto] = /^(1000000|100000|10000|1000|1M)(?=[A-Z])(.+)$/.exec(base) || [];
  return resto ? { ticker: resto, factor: prefijo === '1M' ? 1e6 : Number(prefijo) } : { ticker: base, factor: 1 };
}

async function deCoinGecko(ticker) {
  const clave = process.env.COINGECKO_DEMO_KEY;
  const lista = await (await traer(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&symbols=${encodeURIComponent(ticker.toLowerCase())}&price_change_percentage=24h,7d,30d,1y`,
    clave ? { 'x-cg-demo-api-key': clave } : {})).json();
  const x = lista.sort((a, b) => (a.market_cap_rank || Infinity) - (b.market_cap_rank || Infinity))[0];
  return x ? {
    nombre: x.name, puesto: x.market_cap_rank, precio: x.current_price, capitalizacion: x.market_cap, diluida: x.fully_diluted_valuation, volumen: x.total_volume,
    circulante: x.circulating_supply, totalTokens: x.total_supply, maximoTokens: x.max_supply,
    maximo: x.ath, maximoFecha: x.ath_date, minimo: x.atl, minimoFecha: x.atl_date,
    cambio24h: x.price_change_percentage_24h_in_currency, cambio7d: x.price_change_percentage_7d_in_currency,
    cambio30d: x.price_change_percentage_30d_in_currency, cambio1a: x.price_change_percentage_1y_in_currency,
    fuente: 'CoinGecko', enlace: `https://www.coingecko.com/es/monedas/${encodeURIComponent(x.id)}`,
  } : null;
}

async function deCoinPaprika(ticker) {
  const { currencies = [] } = await (await traer(`https://api.coinpaprika.com/v1/search?q=${encodeURIComponent(ticker)}&c=currencies&modifier=symbol_search&limit=10`)).json();
  const c = currencies.filter((y) => y.symbol === ticker && y.rank > 0).sort((a, b) => a.rank - b.rank)[0];
  if (!c) return null;
  const x = await (await traer(`https://api.coinpaprika.com/v1/tickers/${encodeURIComponent(c.id)}`)).json();
  const q = x.quotes.USD;
  return {
    nombre: x.name, puesto: x.rank, precio: q.price, capitalizacion: q.market_cap, volumen: q.volume_24h,
    circulante: x.circulating_supply, totalTokens: x.total_supply, maximoTokens: x.max_supply || null,
    maximo: q.ath_price, maximoFecha: q.ath_date,
    cambio24h: q.percent_change_24h, cambio7d: q.percent_change_7d, cambio30d: q.percent_change_30d, cambio1a: q.percent_change_1y,
    fuente: 'CoinPaprika', enlace: `https://coinpaprika.com/coin/${encodeURIComponent(c.id)}/`,
  };
}

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const texto = (s = '') => s.replace(/^<!\[CDATA\[|\]\]>$/g, '')
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (todo, d, x, n) => { const c = d ? Number(d) : x ? parseInt(x, 16) : null; return c === null ? ENTIDADES[n] ?? todo : c <= 0x10ffff ? String.fromCodePoint(c) : ''; }).trim();

function leerRss(xml, maximo) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const de = (e) => texto((new RegExp(`<${e}(?:\\s[^>]*)?>([\\s\\S]*?)</${e}>`).exec(item) || [])[1]);
    const fuente = de('source');
    const titulo = de('title');
    const fecha = Date.parse(de('pubDate'));
    return { titulo: fuente && titulo.endsWith(` - ${fuente}`) ? titulo.slice(0, -fuente.length - 3) : titulo, url: de('link'), fuente, fecha: Number.isFinite(fecha) ? fecha : null };
  }).filter((x) => x.titulo && x.url.startsWith('https://')).sort((a, b) => (b.fecha || 0) - (a.fecha || 0)).slice(0, maximo);
}

async function noticias(consulta, maximo) {
  const q = new URLSearchParams({ q: consulta, hl: 'es-419', gl: 'AR', ceid: 'AR:es-419' });
  return leerRss(await (await traer(`https://news.google.com/rss/search?${q}`)).text(), maximo);
}

module.exports = async (req, res) => {
  const symbol = new URL(req.url, 'http://x').searchParams.get('symbol') || '';
  if (req.method !== 'GET' || !/^[A-Z0-9]{1,26}USDT$/.test(symbol)) {
    res.statusCode = 400;
    return res.end();
  }
  const { ticker, factor } = partes(symbol);
  let moneda = null;
  let error = null;
  for (const leer of [deCoinGecko, deCoinPaprika]) {
    try { moneda = await leer(ticker); error = null; break; } catch (e) { error = e.message; console.warn('moneda', ticker, e.message); }
  }
  const nombre = (moneda?.nombre || ticker).replace(/["\\]/g, '');
  const [ultimas, liberaciones] = await Promise.allSettled([
    noticias(`"${nombre}" (cripto OR criptomoneda OR token) when:14d`, NOTICIAS),
    noticias(`"${nombre}" ("token unlock" OR "desbloqueo de tokens" OR "liberación de tokens") when:60d`, LIBERACIONES),
  ]);
  for (const x of [ultimas, liberaciones]) if (x.reason) console.warn('noticias', ticker, x.reason.message);
  const entero = !error && ultimas.value;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', entero ? 'public, max-age=0, s-maxage=600, stale-while-revalidate=86400' : 'public, max-age=0, s-maxage=20');
  res.end(JSON.stringify({ moneda: moneda && { ...moneda, factor }, error, noticias: ultimas.value || null, liberaciones: liberaciones.value || [] }));
};
module.exports.partes = partes;
module.exports.leerRss = leerRss;
