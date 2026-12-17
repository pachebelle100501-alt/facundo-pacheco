async function latinoMarket(symbol,market) {
  if (!/^[A-Z0-9]{1,20}USDT$/.test(symbol) || !['SPOT','USDT-FUTURES'].includes(market))
    throw Error('Par o mercado inválido.');
  async function get(path,extra={}) {
    const query=new URLSearchParams({symbol,category:market,...extra});
    const r=await fetch('https://api.bitget.com/api/v3/market/'+path+'?'+query,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10500)});
    if(!r.ok) throw Error('No se pudo consultar Bitget.');
    const result=await r.json();
    if(result.code!=='00000'||!Array.isArray(result.data)||!result.data.length) throw Error('Par sin datos en Bitget.');
    return result.data;
  }
  const candles=interval=>get('candles',{interval,limit:'500'});
  const spot=market==='SPOT';
  const [info,major,minor]=await Promise.all([get('instruments'),candles(spot?'1D':'4H'),candles(spot?'4H':'1H')]);
  const product=info.find(x=>x.symbol===symbol&&x.category===market&&x.status==='online'&&x.instrumentType==='crypto');
  if(!product) throw Error('Par no disponible.');
  const tick=spot?Number('1e-'+product.pricePrecision):Number(product.priceMultiplier);
  if(!Number.isFinite(tick)||tick<=0) throw Error('Sin precisión de precio.');
  return {major,minor,tick};
}
if(typeof module!=='undefined') module.exports=latinoMarket;
