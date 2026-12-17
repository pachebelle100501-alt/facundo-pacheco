const latinoMarket=require('../latino-market.js');
module.exports=async function(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET') return res.status(405).json({error:'Solo lectura.'});
  const {symbol,market}=req.query;
  if(typeof symbol!=='string'||!/^[A-Z0-9]{1,20}USDT$/.test(symbol)||!['SPOT','USDT-FUTURES'].includes(market))
    return res.status(400).json({error:'Par o mercado inválido.'});
  try {
    return res.status(200).json(await latinoMarket(symbol,market));
  } catch {
    return res.status(502).json({error:'No hay datos para ese par en Bitget.'});
  }
};
