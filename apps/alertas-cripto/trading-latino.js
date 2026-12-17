// Modelo experimental. No usa credenciales ni envía órdenes.
const TradingLatino = (() => {
  const H = 3600000;
  const periods = {SPOT:['1D','4H'], 'USDT-FUTURES':['4H','1H']};
  const duration = {'1D':24*H,'4H':4*H,'1H':H};

  function series(rows, interval, now) {
    const step = duration[interval];
    if (!Array.isArray(rows) || !step || !Number.isFinite(now)) throw Error('Datos inválidos.');
    const candles = rows.map(row => {
      if (!Array.isArray(row) || row.length<6 || row.slice(0,6).some(v=>v==null || String(v).trim()==='')) throw Error('Faltan datos de mercado.');
      const [at,o,h,l,c,v] = row.slice(0,6).map(Number);
      if (![at,o,h,l,c,v].every(Number.isFinite) || at<=0 || l<=0 || v<0 || h<Math.max(c,o) || l>Math.min(c,o))
        throw Error('Vela inválida.');
      return {at,o,h,l,c,v,end:at+step};
    }).filter(x=>x.at<=now).sort((a,b)=>a.at-b.at);
    const open = candles.at(-1)?.end>now ? candles.pop() : null;
    if (candles.length<61 || now-candles.at(-1).end>=step || candles.at(-1).v===0 ||
        candles.some((x,i)=>i && x.at!==candles[i-1].end) || (open && open.at!==candles.at(-1).end))
      throw Error('Historial insuficiente, discontinuo o atrasado.');
    let tr=0, plus=0, minus=0, adx=0;
    candles.forEach((x,i)=>{
      const p=candles[i-1];
      for (const n of [10,55]) {
        const key='ema'+n;
        x[key]=i ? p[key]+2*(x.c-p[key])/(n+1) : x.c;
      }
      if (p) {
        const up=x.h-p.h, down=p.l-x.l, k=i<=14?1:13/14;
        tr=tr*k+Math.max(x.h,p.c)-Math.min(x.l,p.c);
        plus=plus*k+(up>down && up>0?up:0);
        minus=minus*k+(down>up && down>0?down:0);
        if(i>=14) {
          const dx=tr && plus+minus ? 100*Math.abs(plus-minus)/(plus+minus) : 0;
          adx=i<=27 ? adx+dx/14 : (13*adx+dx)/14;
          if(i>=27) x.adx=adx;
        }
      }
      if(i>=19) {
        const w=candles.slice(i-19,i+1);
        const mid=(Math.max(...w.map(t=>t.h))+Math.min(...w.map(t=>t.l)))/2;
        x.diff=x.c-(mid+w.reduce((s,t)=>s+t.c,0)/20)/2;
        // Extremo de la recta de mínimos cuadrados de 20 puntos.
        if(i>=38) x.mom=w.reduce((s,t,j)=>s+t.diff*(1/20+(j-9.5)*9.5/665),0);
        if(i>=39) x.bias=Math.sign(x.mom-p.mom);
      }
    });
    return {candles,open};
  }

  function poc(candles) {
    const w=candles.slice(-60), low=Math.min(...w.map(x=>x.l));
    const width=(Math.max(...w.map(x=>x.h))-low)/24;
    if(!width) return low;
    const bins=Array(24).fill(0);
    for(const x of w) {
      if(x.h===x.l) {bins[Math.min(23,Math.floor((x.l-low)/width))]+=x.v; continue;}
      for(let j=0;j<24;j++) {
        const left=low+j*width;
        bins[j]+=x.v*Math.max(0,Math.min(x.h,left+width)-Math.max(x.l,left))/(x.h-x.l);
      }
    }
    return low+(bins.indexOf(Math.max(...bins))+.5)*width;
  }

  function force(x,p,d) {
    return d*x.mom<0 ? x.adx<p.adx : x.adx>p.adx && d*(x.c-p.c)>0;
  }
  function plan(major,minor,market,tick) {
    const a=major.at(-1), b=minor.at(-1), d=a.bias;
    const round=v=>Number((Math.round(v/tick)*tick).toPrecision(14));
    const point=round(poc(major));
    const result={at:b.end,d,point,price:b.c};
    const wait=reason=>({...result,reason});
    if(!d || d!==b.bias) return wait('Los dos marcos todavía no coinciden en dirección.');
    if(market==='SPOT' && d<0) return wait('Impulso bajista. En spot solo se simulan compras.');
    if(!force(a,major.at(-2),d) || !force(b,minor.at(-2),d)) return wait('La pendiente del ADX no confirma el movimiento en ambos marcos.');
    const entry=round(b.ema10);
    if((b.c-entry)*d<0) return wait('Falta un cierre del lado favorable de la EMA 10.');
    const last=minor.slice(-6);
    const stop=round(d>0 ? Math.min(...last.map(x=>x.l)) : Math.max(...last.map(x=>x.h)));
    const risk=(entry-stop)*d;
    const target=[point,round(a.ema55)].filter(t=>(t-entry)*d>0).sort((x,y)=>d*(x-y))[0];
    if(!target || (target-b.c)*d<=0) return wait('Sin objetivo por delante. Evitar una entrada tardía.');
    if(risk<=0 || Math.abs(b.c-entry)>risk || (target-entry)*d<risk)
      return wait('La entrada está lejos o el recorrido no compensa la distancia al stop.');
    return {...result,entry,target,stop,expires:b.end+(b.end-b.at),source:target===point?'volumen estimado':'EMA 55'};
  }

  function update(order,x) {
    const {d,entry,stop,target}=order;
    const hit=p=>d>0?x.l<=p:x.h>=p;
    const reached=d>0?x.h>=target:x.l<=target;
    const done=(status,exit)=>({...order,status,exit,end:x.end});
    if(!order.filled) {
      if((x.o-stop)*d<=0 || (x.o-target)*d>=0) return done('Apertura fuera de rango');
      if(!hit(entry)) return done('Venció sin entrada');
      if(reached && (x.o-entry)*d>0) return done('Secuencia incierta');
      order={...order,filled:x.end,status:'En seguimiento'};
    }
    if(hit(stop) && reached) return done('Secuencia incierta');
    if(hit(stop)) return done('Salida por stop',(x.o-stop)*d<0?x.o:stop);
    if(reached) return done('Salida por objetivo',target);
    if(x.bias===-d && (x.c-x.ema10)*d<0) return done('Salida por giro',x.c);
    return order;
  }

  function analyze(data,market,now=Date.now()) {
    if(!Object.hasOwn(periods,market) || !Number.isFinite(data.tick) || data.tick<=0) throw Error('Mercado o precisión inválidos.');
    const [big,small]=periods[market];
    const {candles:A}=series(data.major,big,now);
    const {candles:B,open}=series(data.minor,small,now);
    const history=[];
    let active=null;
    // Evaluación cronológica, sin usar el cierre futuro del marco superior.
    for(let i=60;i<B.length;i++) {
      const x=B[i];
      if(active) {
        active=update(active,x);
        if(active.end){history.unshift(active);active=null;}
      }
      if(active || i===B.length-1) continue;
      const prior=A.filter(y=>y.end<=x.end);
      if(prior.length<61) continue;
      const p=plan(prior,B.slice(0,i+1),market,data.tick);
      if(p.entry) active=p;
    }
    let current=active||plan(A,B,market,data.tick);
    if(open && current.entry) {
      const {d,entry,target,stop}=current;
      if((d>0?open.l<=stop||open.h>=target:open.h>=stop||open.l<=target))
        current={...current,status:'Nivel de salida tocado · esperar cierre',blocked:true};
      else if(!active && (d>0?open.l<=entry:open.h>=entry))
        current={...current,status:'Entrada ya tocada · esperar cierre',blocked:true};
    }
    if(!open && !active && current.entry) current={...current,status:'Falta verificar la vela en curso',blocked:true};
    return {current,history,frames:[A,B].map((w,i)=>({...w.at(-1),interval:periods[market][i],prevADX:w.at(-2).adx})),next:B.at(-1).end+duration[small]};
  }
  return {analyze,periods,plan,series,update};
})();
if(typeof module!=='undefined') module.exports=TradingLatino;
