const {analyzeOpportunityCandles} = require('../opportunity-indicators.js');

module.exports = async function (request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({error: 'Método inválido'});
  }
  const symbol = request.query.symbol;
  if (typeof symbol !== 'string' || !/^[A-Z0-9]{1,20}USDT$/.test(symbol)) {
    return response.status(400).json({error: 'Par inválido'});
  }
  try {
    const url = new URL('https://api.bitget.com/api/v3/market/candles');
    url.search = new URLSearchParams({category:'USDT-FUTURES',symbol,interval:'4H',limit:'120'}).toString();
    const result = await fetch(url, {redirect:'manual',signal:AbortSignal.timeout(10000)});
    if (!result.ok) return response.status(502).json({error:'Bitget no disponible'});
    const data = await result.json();
    if (data.code !== '00000' || !Array.isArray(data.data)) {
      return response.status(502).json({error:'Velas no disponibles'});
    }
    return response.status(200).json({...data, analysis:{
      long:analyzeOpportunityCandles(data.data,'long'),
      short:analyzeOpportunityCandles(data.data,'short')
    }});
  } catch {
    return response.status(503).json({error:'Bitget no disponible'});
  }
};
