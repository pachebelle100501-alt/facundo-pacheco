// Estrategias propias (velas diarias, solo long). Educativo: no envía órdenes.
const Estrategias=(()=>{
  const D=86400000;
  const LIST=[
    {id:'rsi',name:'Rebote de RSI',rule:'El RSI 14 diario estuvo bajo 30 y el día siguiente cierra por encima del máximo anterior. Stop: mínimo de los últimos 5 días. Objetivo: 2 veces el riesgo. Cierre forzado a los 20 días.'},
    {id:'ruptura',name:'Ruptura de 20 días',rule:'Cierre por encima del máximo de los 20 días anteriores, con el precio sobre la EMA 200. Stop: 2 ATR debajo de la entrada. Objetivo: 3 veces el riesgo. Cierre forzado a los 30 días.'},
    {id:'ema50',name:'Retroceso a la EMA 50',rule:'Tendencia alcista (EMA 50 sobre EMA 200). La vela toca la EMA 50 y cierra verde por encima. Stop: mínimo de los últimos 3 días. Objetivo: 2 veces el riesgo. Cierre forzado a los 20 días.'}
  ];
  function prep(rows){
    const c=rows.map(r=>({at:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4]})).filter(x=>x.c>0).sort((a,b)=>a.at-b.at);
    let g=0,l=0,atr=0;
    c.forEach((x,i)=>{
      const p=c[i-1];
      for(const n of [50,200])x['e'+n]=p?p['e'+n]+2*(x.c-p['e'+n])/(n+1):x.c;
      if(!p)return;
      const ch=x.c-p.c,tr=Math.max(x.h,p.c)-Math.min(x.l,p.c);
      if(i<=14){g+=Math.max(ch,0)/14;l+=Math.max(-ch,0)/14;atr+=tr/14}
      else{g=(g*13+Math.max(ch,0))/14;l=(l*13+Math.max(-ch,0))/14;atr=(atr*13+tr)/14}
      if(i>=14){x.rsi=l===0?100:100-100/(1+g/l);x.atr=atr}
    });
    return c;
  }
  function signal(id,c,i){
    const x=c[i],p=c[i-1];
    if(i<200||!p||x.rsi==null)return null;
    const low=n=>Math.min(...c.slice(i-n+1,i+1).map(y=>y.l));
    if(id==='rsi'&&p.rsi<30&&x.c>p.h)return {stop:low(5)*0.997,rr:2,max:20};
    if(id==='ruptura'&&x.c>Math.max(...c.slice(i-20,i).map(y=>y.h))&&x.c>x.e200)return {stop:x.c-2*x.atr,rr:3,max:30};
    if(id==='ema50'&&x.e50>x.e200&&x.l<=x.e50&&x.c>x.e50&&x.c>x.o)return {stop:low(3)*0.997,rr:2,max:20};
    return null;
  }
  function backtest(id,rows,sym){
    const c=prep(rows),out=[];let cur=null;
    for(let i=0;i<c.length;i++){
      const x=c[i];
      if(cur){
        const age=Math.round((x.at-cur.at)/D);
        if(x.l<=cur.stop){out.push({...cur,end:x.at+D,exit:Math.min(cur.stop,x.o),status:'Stop'});cur=null}
        else if(x.h>=cur.target){out.push({...cur,end:x.at+D,exit:Math.max(cur.target,x.o),status:'Objetivo'});cur=null}
        else if(age>=cur.max){out.push({...cur,end:x.at+D,exit:x.c,status:'Cierre por tiempo'});cur=null}
        continue;
      }
      if(i===c.length-1)break; // la última vela puede no estar cerrada
      const s=signal(id,c,i);
      if(!s||s.stop>=x.c)continue;
      const entry=x.c;
      cur={sym,strategy:id,d:1,at:x.at+D,entry,stop:s.stop,target:entry+s.rr*(entry-s.stop),max:s.max};
    }
    // Señal del último día cerrado (para avisos y para la pantalla).
    const last=c.length-2,s=last>0?signal(id,c,last):null;
    const today=s&&s.stop<c[last].c?{sym,strategy:id,at:c[last].at+D,entry:c[last].c,stop:s.stop,target:c[last].c+s.rr*(c[last].c-s.stop)}:null;
    return {trades:out,open:cur,today};
  }
  return {LIST,prep,signal,backtest};
})();
if(typeof module!=='undefined')module.exports=Estrategias;
