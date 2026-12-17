// Estrategias propias (velas diarias, long en mercado alcista y short en bajista). Educativo: no envía órdenes.
// Ajuste automático: para cada estrategia y cada tipo de mercado prueba objetivos y plazos con el 70 % más viejo
// del historial, se queda con lo mejor y lo apaga si perdía. El 30 % más nuevo queda como prueba fuera de muestra.
const Estrategias=(()=>{
  const D=86400000;
  const Sim=typeof Sim100!=='undefined'?Sim100:require('./sim100.js');
  const LIST=[
    {id:'latino',name:'Impulso Latino',from:'Trading Latino',rule:'EMA 10 sobre EMA 55 (debajo en bajista), ADX mayor a 20 y subiendo, y la vela vuelve a la EMA 10 y cierra a favor. Stop: extremo de 6 velas.'},
    {id:'lobo',name:'Fibonacci Lobo',from:'BitLobo',rule:'Impulso de al menos 8 % en las \u00faltimas 30 velas y retroceso a la zona 61,8\u201378,6 % con vela de confirmaci\u00f3n a favor. Stop: 88 % del impulso.'},
    {id:'ruptura',name:'Ruptura de 20 d\u00edas',rule:'Cierre por encima del m\u00e1ximo de 20 d\u00edas (debajo del m\u00ednimo en bajista). Stop: 2 ATR.'},
    {id:'ema50',name:'Retroceso a la EMA 50',rule:'La vela toca la EMA 50 y cierra a favor de la tendencia. Stop: extremo de 3 velas.'},
    {id:'rsi',name:'Rebote de RSI',rule:'Retroceso con RSI 14 bajo 40 y cierre sobre el m\u00e1ximo anterior (sobre 60 y cierre bajo el m\u00ednimo en bajista). Stop: extremo de 5 velas.'}
  ];
  // adx: filtro de fuerza de tendencia de Trading Latino (ADX > 20) como opción del ajuste.
  const GRID=[];for(const rr of [1.5,2,3])for(const max of [10,20,40])for(const adx of [false,true])GRID.push({rr,max,adx});

  function prep(rows){
    const c=rows.map(r=>({at:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4]})).filter(x=>x.c>0).sort((a,b)=>a.at-b.at);
    let g=0,l=0,atr=0,pdm=0,mdm=0,adx=0;
    c.forEach((x,i)=>{
      const p=c[i-1];
      for(const n of [10,50,55,200])x['e'+n]=p?p['e'+n]+2*(x.c-p['e'+n])/(n+1):x.c;
      if(!p)return;
      const ch=x.c-p.c,tr=Math.max(x.h,p.c)-Math.min(x.l,p.c);
      const up=x.h-p.h,dn=p.l-x.l,pd=up>dn&&up>0?up:0,md=dn>up&&dn>0?dn:0;
      if(i<=14){g+=Math.max(ch,0)/14;l+=Math.max(-ch,0)/14;atr+=tr/14;pdm+=pd/14;mdm+=md/14}
      else{g=(g*13+Math.max(ch,0))/14;l=(l*13+Math.max(-ch,0))/14;atr=(atr*13+tr)/14;pdm=(pdm*13+pd)/14;mdm=(mdm*13+md)/14}
      if(i>=14){
        x.rsi=l===0?100:100-100/(1+g/l);x.atr=atr;
        const dx=pdm+mdm?100*Math.abs(pdm-mdm)/(pdm+mdm):0;
        adx=i===14?dx:(adx*13+dx)/14;if(i>=28)x.adx=adx;
      }
    });
    return c;
  }
  // 1 alcista, -1 bajista, 0 lateral.
  const regime=x=>x.c>x.e200&&x.e50>x.e200?1:x.c<x.e200&&x.e50<x.e200?-1:0;

  function signal(id,c,i,d){
    const x=c[i],p=c[i-1];
    if(i<200||!p||x.rsi==null)return null;
    const low=n=>Math.min(...c.slice(i-n+1,i+1).map(y=>y.l)),high=n=>Math.max(...c.slice(i-n+1,i+1).map(y=>y.h));
    const ext=n=>d>0?low(n)*0.997:high(n)*1.003;
    let stop=null;
    if(id==='rsi'&&(d>0?p.rsi<40&&x.c>p.h:p.rsi>60&&x.c<p.l))stop=ext(5);
    else if(id==='ruptura'&&(d>0?x.c>Math.max(...c.slice(i-20,i).map(y=>y.h)):x.c<Math.min(...c.slice(i-20,i).map(y=>y.l))))stop=x.c-d*2*x.atr;
    else if(id==='ema50'&&(d>0?x.l<=x.e50&&x.c>x.e50&&x.c>x.o:x.h>=x.e50&&x.c<x.e50&&x.c<x.o))stop=ext(3);
    else if(id==='latino'&&x.adx>20&&p.adx!=null&&x.adx>p.adx&&(d>0?x.e10>x.e55&&x.l<=x.e10&&x.c>x.e10:x.e10<x.e55&&x.h>=x.e10&&x.c<x.e10))stop=ext(6);
    else if(id==='lobo'){
      const sl=c.slice(i-30,i);let hi=-Infinity,lo=Infinity,hiI=0,loI=0;
      sl.forEach((y,k)=>{if(y.h>hi){hi=y.h;hiI=k}if(y.l<lo){lo=y.l;loI=k}});
      const r=hi-lo;
      if(r/lo>=0.08){
        if(d>0&&loI<hiI&&hiI<sl.length-1&&x.l<=hi-0.618*r&&x.l>hi-0.88*r&&x.c>x.o&&x.c>hi-0.786*r)stop=hi-0.88*r;
        if(d<0&&hiI<loI&&loI<sl.length-1&&x.h>=lo+0.618*r&&x.h<lo+0.88*r&&x.c<x.o&&x.c<lo+0.786*r)stop=lo+0.88*r;
      }
    }
    return stop!=null&&d*(x.c-stop)>0?{stop}:null;
  }
  // P: {'1':{rr,max,on},'-1':{rr,max,on}}: par\u00e1metros por tipo de mercado.
  function backtest(id,c,sym,P){
    const out=[];let cur=null;
    const open=(x,s,r,p)=>({sym,strategy:id,d:r,regime:r,at:x.at+D,entry:x.c,stop:s.stop,target:x.c+r*p.rr*Math.abs(x.c-s.stop),max:p.max,rr:p.rr});
    const strong=(x,p)=>!p.adx||x.adx>20;
    for(let i=0;i<c.length;i++){
      const x=c[i];
      if(cur){
        const age=Math.round((x.at-cur.at)/D),d=cur.d;
        if(d>0?x.l<=cur.stop:x.h>=cur.stop){out.push({...cur,end:x.at+D,exit:d>0?Math.min(cur.stop,x.o):Math.max(cur.stop,x.o),status:'Stop'});cur=null}
        else if(d>0?x.h>=cur.target:x.l<=cur.target){out.push({...cur,end:x.at+D,exit:d>0?Math.max(cur.target,x.o):Math.min(cur.target,x.o),status:'Objetivo'});cur=null}
        else if(age>=cur.max){out.push({...cur,end:x.at+D,exit:x.c,status:'Cierre por tiempo'});cur=null}
        continue;
      }
      if(i===c.length-1)break; // la \u00faltima vela puede no estar cerrada
      const r=regime(x),p=P[r];
      if(!r||!p?.on)continue;
      const s=signal(id,c,i,r);
      if(s&&strong(x,p))cur=open(x,s,r,p);
    }
    const last=c.length-2,x=c[last],r=x?regime(x):0,p=P[r];
    const s=r&&p?.on&&strong(x,p)?signal(id,c,last,r):null;
    return {trades:out,open:cur,today:s?open(x,s,r,p):null};
  }
  // Ajuste autom\u00e1tico. data: {SYM: velas diarias de Binance}.
  function tune(data){
    const cs={};for(const s in data)cs[s]=prep(data[s]);
    const syms=Object.keys(cs).filter(s=>cs[s].length>260);
    if(!syms.length)return null;
    const from=Math.min(...syms.map(s=>cs[s][200].at)),to=Math.max(...syms.map(s=>cs[s].at(-1).at));
    const cut=from+0.7*(to-from);
    const run=(id,P)=>{const r={trades:[],today:[],open:[]};for(const s of syms){const b=backtest(id,cs[s],s,P);r.trades.push(...b.trades);if(b.today)r.today.push(b.today);if(b.open)r.open.push(b.open)}return r};
    const res={};
    for(const st of LIST){
      const P={};
      for(const r of [1,-1]){
        let best=null;
        for(const g of GRID){
          const t=run(st.id,{[r]:{...g,on:true}}).trades.filter(x=>x.at<cut);
          if(t.length<6)continue;
          const f=Sim.run(t).final;
          if(!best||f>best.f)best={...g,f,n:t.length};
        }
        P[r]=best?{rr:best.rr,max:best.max,adx:best.adx,on:best.f>100,train:best.f,n:best.n}:{rr:2,max:20,adx:false,on:false,train:null,n:0};
      }
      const all=run(st.id,P);
      res[st.id]={params:P,cut,...all,val:all.trades.filter(x=>x.at>=cut)};
    }
    return res;
  }
  return {LIST,prep,regime,signal,backtest,tune};
})();
if(typeof module!=='undefined')module.exports=Estrategias;
