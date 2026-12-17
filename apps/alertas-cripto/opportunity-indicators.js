function analyzeOpportunityCandles(rows, side, now = Date.now()) {
  const interval = 4 * 60 * 60 * 1000;
  const candles = rows.map(row => ({
    at:Number(row[0]), high:Number(row[2]), low:Number(row[3]),
    close:Number(row[4]), volume:Number(row[5])
  })).filter(c => Number.isFinite(c.at) && c.at+interval<=now)
    .sort((a,b)=>a.at-b.at);
  if (candles.length < 65 || now-(candles.at(-1).at+interval)>interval*2 ||
      candles.some((c,i)=>!Number.isFinite(c.close)||!Number.isFinite(c.high)||!Number.isFinite(c.low)||
        !Number.isFinite(c.volume)||c.close<=0||c.low<=0||c.high<c.low||c.volume<0||
        (i>0 && c.at-candles[i-1].at!==interval))) return null;

  const closes=candles.map(c=>c.close);
  const rsi=Array(closes.length).fill(null);
  let gain=0,loss=0;
  for(let i=1;i<=14;i++){
    const change=closes[i]-closes[i-1];
    gain+=Math.max(change,0);loss+=Math.max(-change,0);
  }
  gain/=14;loss/=14;
  const value=()=>loss===0?(gain===0?50:100):100-100/(1+gain/loss);
  rsi[14]=value();
  for(let i=15;i<closes.length;i++){
    const change=closes[i]-closes[i-1];
    gain=(gain*13+Math.max(change,0))/14;
    loss=(loss*13+Math.max(-change,0))/14;
    rsi[i]=value();
  }
  const ema=(values,period)=>{
    const alpha=2/(period+1);
    const result=[values[0]];
    for(let i=1;i<values.length;i++) result.push(values[i]*alpha+result[i-1]*(1-alpha));
    return result;
  };
  const fast=ema(closes,12),slow=ema(closes,26);
  const macd=fast.map((v,i)=>v-slow[i]);
  const signal=ema(macd,9);
  const histogram=macd.map((v,i)=>v-signal[i]);
  const trend=ema(closes,20);
  const last=candles.length-1;
  const bullish=side==='long';
  const field=bullish?'low':'high';
  const pivots=[];
  for(let i=16;i<last-1;i++){
    const v=candles[i][field];
    const neighbors=[candles[i-2][field],candles[i-1][field],candles[i+1][field],candles[i+2][field]];
    if(neighbors.every(x=>bullish?v<x:v>x)) pivots.push(i);
  }
  const second=pivots.at(-1);
  const first=pivots.at(-2);
  const divergence=first!==undefined && second-first>=5 && second-first<=35 && last-second<=8 &&
    (bullish
      ? candles[second].low<candles[first].low && rsi[second]>rsi[first]
      : candles[second].high>candles[first].high && rsi[second]<rsi[first]);
  const momentum=bullish?histogram[last]>histogram[last-1]:histogram[last]<histogram[last-1];
  const trendConfirmed=bullish?closes[last]>trend[last]:closes[last]<trend[last];
  const averageVolume=candles.slice(last-20,last).reduce((sum,c)=>sum+c.volume,0)/20;
  const volumeConfirmed=averageVolume>0 && candles[last].volume>=averageVolume;
  return {divergence,momentum,trendConfirmed,volumeConfirmed,
    high:!!divergence&&momentum&&trendConfirmed&&volumeConfirmed,
    rsi:rsi[last],closedAt:candles[last].at+interval};
}
if (typeof module !== 'undefined') module.exports = {analyzeOpportunityCandles};
