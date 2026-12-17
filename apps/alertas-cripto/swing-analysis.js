function analyzeSwingHistory(rows, now=Date.now()) {
  const day=86_400_000, today=Math.floor(now/day)*day;
  const candles=rows.map(r=>({at:Number(r[0]),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])}))
    .filter(c=>c.at<today&&c.at>=today-730*day).sort((a,b)=>a.at-b.at);
  if(candles.length<366) return {error:'Se requiere más de un año de velas diarias de este contrato.'};
  if(candles.some((c,i)=>![c.at,c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)||
    c.low<=0||c.high<c.low||c.open<c.low||c.open>c.high||c.close<c.low||c.close>c.high||c.volume<0||
    c.at%day!==0||(i>0&&c.at-candles[i-1].at!==day)) || candles.at(-1).at!==today-day) {
    return {error:'El historial tiene datos faltantes o desactualizados.'};
  }
  const weekly=[];
  const groups=new Map();
  for(const c of candles){
    const date=new Date(c.at), offset=(date.getUTCDay()+6)%7, monday=c.at-offset*day;
    if(!groups.has(monday))groups.set(monday,[]);
    groups.get(monday).push(c);
  }
  for(const [at,week] of groups){
    if(week.length===7&&at+7*day<=today)weekly.push({at,open:week[0].open,
      high:Math.max(...week.map(c=>c.high)),low:Math.min(...week.map(c=>c.low)),
      close:week.at(-1).close,volume:week.reduce((sum,c)=>sum+c.volume,0)});
  }
  const previousYear=new Date(today).getUTCFullYear()-1;
  const yearStart=Date.UTC(previousYear,0,1), yearEnd=Date.UTC(previousYear+1,0,1);
  const annualCandles=candles.filter(c=>c.at>=yearStart&&c.at<yearEnd);
  function levels(series, allowSameDay=false){
    let low=series[0],high=series[0];
    for(const c of series){if(c.low<low.low)low=c;if(c.high>high.high)high=c;}
    if(low.at===high.at&&!allowSameDay)return null;
    const up=low.at<high.at, start=up?low.low:high.high, end=up?high.high:low.low;
    const ratios=[0.382,0.5,0.618,0.786,0.886];
    const span=high.high-low.low;
    return {low:low.low,lowAt:low.at,high:high.high,highAt:high.at,direction:low.at===high.at?'ambigua':up?'subida':'bajada',
      levels:ratios.map(ratio=>({ratio,price:end-(end-start)*ratio})),
      accumulation:ratios.map(ratio=>({ratio,price:high.high-span*ratio})),
      sale:ratios.map(ratio=>({ratio,price:low.low+span*ratio}))};
  }
  const low=Math.min(...candles.map(c=>c.low)), high=Math.max(...candles.map(c=>c.high));
  if(high===low)return {error:'El historial no tiene rango suficiente.'};
  const bins=Array.from({length:20},(_,i)=>({from:low+(high-low)*i/20,to:low+(high-low)*(i+1)/20,volume:0}));
  for(const c of candles){
    const typical=(c.high+c.low+c.close)/3;
    const index=Math.min(19,Math.max(0,Math.floor((typical-low)/(high-low)*20)));
    bins[index].volume+=c.volume;
  }
  const concentration=bins.filter(b=>b.volume>0).sort((a,b)=>b.volume-a.volume).slice(0,3);
  const events=[];
  for(let i=Math.max(20,candles.length-30);i<candles.length;i++){
    const c=candles[i], average=candles.slice(i-20,i).reduce((sum,x)=>sum+x.volume,0)/20;
    const change=(c.close/c.open-1)*100;
    if(change<=-10&&average>0&&c.volume>=average*2)events.push({at:c.at,change,volumeMultiple:c.volume/average});
  }
  return {days:candles.length,from:candles[0].at,to:candles.at(-1).at,
    daily:levels(candles),weekly:weekly.length>=52?levels(weekly):null,
    annual:annualCandles.length===(yearEnd-yearStart)/day?levels(annualCandles,true):null,
    annualYear:previousYear,
    concentration,capitulation:events};
}
if(typeof module!=='undefined')module.exports={analyzeSwingHistory};
