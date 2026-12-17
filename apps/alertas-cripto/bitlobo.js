// Versión 0.1. Ejemplo educativo, sin conexión a cuentas de trading.
const BitLobo=(()=>{
  const tl=typeof module!=='undefined'?require('./trading-latino.js'):TradingLatino;
  const H=3600000;
  function pattern(a,b,d,tick) {
    const body=Math.abs(b.c-b.o), range=b.h-b.l;
    const wick=x=>d===1?Math.min(x.o,x.c)-x.l:x.h-Math.max(x.o,x.c);
    const edge=x=>d===1?x.l:x.h;
    if(range<=0||body<tick*.5||d*(b.c-b.o)<=0)return null;
    if(wick(b)>=2*body&&wick(b)>=range*.55)return d===1?'Martillo':'Estrella fugaz';
    if(d*(a.c-a.o)>=0)return null;
    if(Math.max(b.o,b.c)<=Math.max(a.o,a.c)&&Math.min(b.o,b.c)>=Math.min(a.o,a.c)&&body<Math.abs(a.c-a.o)*.7)return 'Harami';
    if(wick(a)>=(a.h-a.l)*.2&&wick(b)>=range*.2&&Math.abs(edge(a)-edge(b))<=Math.max(tick,range*.12))return 'Pinzas';
    return null;
  }
  function plan(w,market,tick) {
    const b=w.at(-1),a=w.at(-2),prior=w.slice(-32,-2);
    const hi=prior.reduce((m,x)=>x.h>=m.h?x:m);
    const lo=prior.reduce((m,x)=>x.l<=m.l?x:m);
    const round=x=>Number((Math.round(x/tick)*tick).toPrecision(14));
    const d=Math.sign(hi.at-lo.at),top=d>0?hi.h:lo.l,span=hi.h-lo.l;
    const wait=reason=>({...base,reason});
    const level=r=>round(top-d*span*r);
    const base={at:b.end,d,near:level(.618),far:level(.786)};
    if(!d||span<=0)return wait('No hay un impulso definido en las 30 velas anteriores.');
    if(d<0&&market==='SPOT')return wait('La zona es bajista. En spot no se abren cortos.');
    const stop=level(.88),end=Math.max(hi.at,lo.at);
    const after=w.filter(t=>t.at>end);
    if(after.some(t=>d>0?t.h>top||t.l<=stop:t.l<top||t.h>=stop))
      return wait('El precio superó un extremo o invalidó la zona.');
    const low=Math.min(base.near,base.far),high=Math.max(base.near,base.far);
    if(![a,b].some(t=>t.l<=high&&t.h>=low))return wait('El precio aún no confirmó una reacción en la zona.');
    const name=pattern(a,b,d,tick);
    if(!name)return wait('Falta un patrón de reversión al cierre de 4 h.');
    const extreme=d>0?Math.min(...after.map(t=>t.l)):Math.max(...after.map(t=>t.h));
    const entry=round((b.h+b.l)/2),protect=round(extreme+(top-extreme)*.382),target=round(extreme+(top-extreme)*.618);
    if((entry-stop)*d<=0||(protect-entry)*d<=0||(target-protect)*d<=0||(protect-b.c)*d<=0)
      return wait('La entrada quedó fuera del recorrido disponible.');
    return {...base,entry,stop,protect,target,name,expires:b.end+4*H};
  }
  function advance(p,x) {
    const {entry,d,target,protect}=p;
    const stop=p.safe?entry:p.stop;
    const reaches=t=>d>0?x.h>=t:x.l<=t;
    const falls=t=>d>0?x.l<=t:x.h>=t;
    const done=(status,exit)=>({...p,end:x.end,status,exit});
    if(!p.filled){
      if((x.o-stop)*d<=0||(x.o-protect)*d>=0)return done('Apertura fuera de rango');
      if(!falls(entry))return done('Venció sin entrada');
      if(reaches(protect)&&(x.o-entry)*d>0)return done('Secuencia incierta');
      p={...p,filled:x.end};
    }
    if((x.o-stop)*d<=0)return done('Salida por stop',x.o);
    if((x.o-target)*d>=0)return done('Salida por objetivo',target);
    if(falls(stop)&&reaches(p.safe?target:protect))return done('Secuencia incierta');
    if(falls(stop))return done(p.safe?'Equilibrio':'Salida por stop',stop);
    if(reaches(target))return done('Salida por objetivo',target);
    // El cambio del stop se aplica desde la siguiente vela cerrada.
    return {...p,safe:p.safe||reaches(protect)};
  }
  function analyze(data,market,now=Date.now()){
    const {tick}=data;
    if(!Object.hasOwn(tl.periods,market)||!Number.isFinite(tick)||tick<=0)throw Error('Mercado inválido');
    const {candles,open}=tl.series(market==='SPOT'?data.minor:data.major,'4H',now);
    let current=null;
    const history=[];
    for(let i=31;i<candles.length;i++){
      if(current?.entry){
        current=advance(current,candles[i]);
        if(!current.end)continue;
        history.unshift(current);
      }
      current=plan(candles.slice(i-31,i+1),market,tick);
    }
    const p=current;
    if(p.entry){
      const stop=p.safe?p.entry:p.stop;
      const touched=!open||(p.d===1?open.l<=(p.filled?stop:p.entry)||open.h>=(p.safe?p.target:p.protect):open.h>=(p.filled?stop:p.entry)||open.l<=(p.safe?p.target:p.protect));
      if(touched)current={...p,blocked:true};
    }
    return {current,history,closed:candles.at(-1).end,price:candles.at(-1).c};
  }
  function score(view,from,to){
    const rows=view.history.filter(x=>x.at>=from&&x.end<=to);
    const trades=rows.filter(x=>x.filled&&Number.isFinite(x.exit));
    const result=trades.map(x=>x.d*(x.exit-x.entry));
    const wins=result.filter(n=>n>0).length;
    const uncertain=rows.filter(x=>x.status==='Secuencia incierta').length;
    const live=view.current;
    return {wins,total:trades.length,losses:result.filter(n=>n<0).length,flat:result.filter(n=>!n).length,
      uncertain,unfilled:rows.length-trades.length-uncertain,open:live?.entry&&live.at>=from&&live.at<=to?1:0,
      rate:trades.length?100*wins/trades.length:null};
  }
  function compare(data,market,now=Date.now()){
    const lobo=analyze(data,market,now);
    const to=lobo.closed;
    const merino=tl.analyze(data,market,to);
    const ms=market==='SPOT'?4*H:H;
    const first=rows=>Math.min(...rows.map(r=>Number(r[0])));
    const from=Math.max(to-14*24*H,first(data.minor)+61*ms,first(data.major)+61*(market==='SPOT'?24*H:4*H));
    if(from>=to)throw Error('Sin período común');
    return {merino,lobo,from,to,scores:[score(merino,from,to),score(lobo,from,to)]};
  }
  return {pattern,plan,advance,analyze,compare,score};
})();
if(typeof module!=='undefined')module.exports=BitLobo;
