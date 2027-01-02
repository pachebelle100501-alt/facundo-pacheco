// Se agrega al final de api/saltos-historial.js (no entra otra función en el plan de Vercel). Solo lee precios públicos.
// ?lista=diarias: Ruptura de 20 días y Retroceso a la EMA 50, con el mismo ajuste de la pestaña Estrategias y de los avisos.
// ?lista=spot: compras a largo plazo buscando x10 (spot-regla.js).
;(()=>{
  const original=module.exports,BN='https://data-api.binance.vision/api/v3/',D=864e5,CESTA=['BTC','ETH','SOL','XRP','BNB','DOGE','ADA','LINK'],VALE=D/2,COMISION=.12;
  const trae=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(r.status);return r.json()};
  const cerrar={Stop:'stop',Objetivo:'tp','Cierre por tiempo':'cierre'};
  const res=o=>(o.exit/o.entry-1)*100*o.d-COMISION,enR=o=>res(o)/(Math.abs(o.entry-o.stop)/o.entry*100);
  const cuenta=L=>{const r=L.map(enR);return {n:r.length,bien:r.filter(x=>x>0).length,r:+r.reduce((a,b)=>a+b,0).toFixed(2)}};
  /** t: lo que devuelve Estrategias.tune. Cada operación sale una sola vez, con su estado más nuevo. */
  function armar(t,ids,now){
    const M=new Map(),resumen={};
    for(const id of ids){
      const x=t[id],una=(o,est)=>({s:o.sym,es:id,d:o.d,t:o.at,ent:o.entry,stop:o.stop,tp:[o.target],tps:est==='tp'?1:0,est,max:o.max,vence:o.at+VALE,
        ...(est==='espera'?{}:{te:o.at,entro:o.at}),...(o.status?{tf:Math.min(o.end,now),sal:o.exit,res:res(o)}:{})});
      for(const o of x.trades.filter(o=>o.at>=x.cut))M.set(id+o.sym+o.at,una(o,cerrar[o.status]));
      // Una señal nueva en una moneda que ya tiene operación abierta con la misma estrategia no se suma.
      for(const o of x.open)M.set(id+o.sym+o.at,una(o,now<o.at+VALE?'espera':'abierta'));
      resumen[id]={desde:x.cut,prueba:cuenta(x.val),todo:cuenta(x.trades)};
    }
    return {L:[...M.values()].sort((a,b)=>b.t-a.t),resumen};
  }
  async function diarias(now){
    const E=require('../estrategias.js'),data={};
    await Promise.all(CESTA.map(async s=>{data[s]=await trae(`${BN}klines?symbol=${s}USDT&interval=1d&limit=1000`)}));
    return {at:now,...armar(E.tune(data),['ruptura','ema50'],now)};
  }
  async function spot(now){
    const R=require('../spot-regla.js'),[info,bg,btc]=await Promise.all([trae(BN+'exchangeInfo?permissions=SPOT'),trae('https://api.bitget.com/api/v2/spot/public/symbols'),trae(BN+'klines?symbol=BTCUSDT&interval=1w&limit=1000')]);
    const hay=new Set(bg.data.filter(x=>x.status==='online').map(x=>x.symbol)),B=R.preparar(btc),debajo=R.btcDebajo(B),L=[];
    const Q=info.symbols.filter(s=>s.quoteAsset==='USDT'&&s.status==='TRADING'&&s.baseAsset!=='BTC'&&R.sirve(s.baseAsset)&&hay.has(s.symbol)),total=Q.length;let leidas=0;
    await Promise.all(Array.from({length:16},async()=>{while(Q.length){const {symbol,baseAsset:s}=Q.shift();try{
      const c=R.preparar(await trae(`${BN}klines?symbol=${symbol}&interval=1w&limit=1000`));leidas++;const i=R.senales(c,debajo).at(-1),u=c.at(-1);
      // Si ya volvió a caer debajo de su promedio, la compra dejó de estar vigente.
      if(i>=c.length-5&&u.c>u.m20)L.push({s,t:c[i].at+7*D,ent:c[i].c,precio:u.c,max:c[i].max,cae:c[i].dd});
    }catch(e){}}}));
    if(leidas<total*.9)throw Error('faltan monedas');
    return {at:now,total,leidas,btcDebajo:debajo(B.at(-2).at),L:L.sort((a,b)=>b.t-a.t||b.cae-a.cae)};
  }
  const HACE={diarias:[diarias,'public, s-maxage=300, stale-while-revalidate=60'],spot:[spot,'public, s-maxage=21600, stale-while-revalidate=86400']};
  module.exports=async function(request,response){
    const k=new URL(request.url,'http://x').searchParams.get('lista');
    if(!k||request.method!=='GET')return original(request,response);
    const h=Object.hasOwn(HACE,k)?HACE[k]:null,manda=(c,j,cache)=>{response.statusCode=c;response.setHeader('Cache-Control',cache||'no-store');response.setHeader('Content-Type','application/json; charset=utf-8');response.end(JSON.stringify(j))};
    if(!h)return manda(400,{error:'Lista desconocida'});
    try{manda(200,await h[0](Date.now()),h[1])}catch(e){manda(502,{error:'No pude leer los precios ahora'})}
  };
  Object.assign(module.exports,original,{armar});
})();
