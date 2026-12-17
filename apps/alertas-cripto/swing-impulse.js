function calculateSwingImpulses(dailyRows, weeklyRows, now=Date.now()) {
  const day=86_400_000, week=7*day, today=Math.floor(now/day)*day;
  const monday=today-((new Date(today).getUTCDay()+6)%7)*day;
  function parse(rows,end,step) {
    if(!Array.isArray(rows))return null;
    const values=rows.map(r=>({at:Number(r[0]),high:Number(r[2]),low:Number(r[3])}))
      .filter(c=>c.at<end).sort((a,b)=>a.at-b.at);
    if(values.length<2 || values.at(-1).at!==end-step ||
       values.some((c,i)=>!Number.isFinite(c.at)||!Number.isFinite(c.high)||!Number.isFinite(c.low)||
         c.low<=0||c.high<c.low||(i>0&&c.at-values[i-1].at!==step)))return null;
    return values;
  }
  const daily=parse(dailyRows,today,day), weekly=parse(weeklyRows,monday,week);
  if(!daily||daily.length<366||!weekly||weekly.length<52) {
    return {error:'Se necesita más de un año de historial diario y semanal completo y actualizado.'};
  }
  function impulse(rows,kind) {
    const annual=kind==='annual';
    const slice=annual?rows:rows.slice(kind==='weekly'?-104:-180);
    const threshold=annual?0.50:kind==='weekly'?0.25:0.15;
    const pivot=i=>i>=2&&i<slice.length-2&&
      [slice[i-2],slice[i-1],slice[i+1],slice[i+2]].every(c=>slice[i].high>c.high);
    let highIndex=-1;
    if(annual){
      for(let i=0;i<slice.length;i++)if(highIndex<0||slice[i].high>slice[highIndex].high)highIndex=i;
    }else{
      const back=kind==='weekly'?26:60, minimum=kind==='weekly'?0.20:0.10;
      for(let i=slice.length-3;i>=2;i--){
        if(!pivot(i))continue;
        const preceding=slice.slice(Math.max(0,i-back),i);
        if(preceding.length&&slice[i].high/Math.min(...preceding.map(c=>c.low))-1>=minimum){highIndex=i;break}
      }
    }
    if(highIndex<3)return null;
    let boundary=0;
    for(let i=highIndex-2;i>=2;i--){
      if(!pivot(i))continue;
      if(annual && slice.slice(0,i).some(c=>c.high>=slice[i].high))continue;
      const following=slice.slice(i+1,highIndex);
      if(following.length && Math.min(...following.map(c=>c.low))<=slice[i].high*(1-threshold)){
        boundary=i+1;break;
      }
    }
    let lowIndex=boundary;
    for(let i=boundary+1;i<highIndex;i++)if(slice[i].low<slice[lowIndex].low)lowIndex=i;
    const low=slice[lowIndex],high=slice[highIndex];
    if(low.at>=high.at||high.high<=low.low)return null;
    const ratios=[0.382,0.5,0.618,0.786,0.886];
    return {
      low:low.low,lowAt:low.at,high:high.high,highAt:high.at,
      accumulation:ratios.map(ratio=>({ratio,price:high.high*Math.pow(low.low/high.high,ratio)})),
      sale:[...ratios,1,1.272,1.618].map(ratio=>({ratio,price:low.low*Math.pow(high.high/low.low,ratio)})),
      from:slice[0].at,to:slice.at(-1).at
    };
  }
  return {annual:impulse(weekly,'annual'),weekly:impulse(weekly,'weekly'),daily:impulse(daily,'daily')};
}
if(typeof module!=='undefined')module.exports={calculateSwingImpulses};
