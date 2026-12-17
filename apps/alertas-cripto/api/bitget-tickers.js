module.exports = async function (request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({error: 'Método inválido'});
  }
  try {
    const result = await fetch('https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES', {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000)
    });
    if (!result.ok) return response.status(502).json({error: 'Bitget no disponible'});
    const data = await result.json();
    if (data.code !== '00000' || !Array.isArray(data.data)) {
      return response.status(502).json({error: 'Datos de Bitget no disponibles'});
    }
    return response.status(200).json(data);
  } catch {
    return response.status(503).json({error: 'Bitget no disponible'});
  }
};
