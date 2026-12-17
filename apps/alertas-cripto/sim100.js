// Simulación de cuenta: 100 USDT, 2 % de riesgo por operación, apalancamiento total máximo 10x, comisión 0,06 % por lado.
// Cada operación: {sym, d (1 long / -1 short), at (entrada), end (salida), entry, stop, exit}.
const Sim100=(()=>{
  const DEF={capital:100,risk:0.02,maxLev:10,fee:0.0006};
  function run(trades,opt={}){
    const o={...DEF,...opt};
    const list=trades.filter(t=>Number.isFinite(t.exit)&&Number.isFinite(t.stop)&&t.entry>0&&Math.abs(t.entry-t.stop)>0)
      .sort((a,b)=>a.at-b.at||a.end-b.end);
    let eq=o.capital,peak=eq,dd=0,wins=0,taken=0,skipped=0;
    const open=[],curve=[{at:list[0]?.at??Date.now(),eq}],done=[];
    const close=until=>{
      open.sort((a,b)=>a.end-b.end);
      while(open.length&&open[0].end<=until){
        const p=open.shift();eq+=p.pnl;peak=Math.max(peak,eq);dd=Math.max(dd,peak?1-eq/peak:0);
        if(p.pnl>0)wins++;curve.push({at:p.end,eq});done.push(p);
      }
    };
    for(const t of list){
      close(t.at);
      if(eq<=1){skipped++;continue}
      const dist=Math.abs(t.entry-t.stop)/t.entry;
      const used=open.reduce((s,p)=>s+p.notional,0);
      const notional=Math.min(eq*o.risk/dist,eq*o.maxLev-used);
      if(notional<=eq*0.05){skipped++;continue}
      const move=t.d*(t.exit-t.entry)/t.entry;
      const pnl=notional*move-notional*o.fee*2;
      open.push({...t,notional,pnl});taken++;
    }
    close(Infinity);
    return {start:o.capital,final:eq,pnlPct:100*(eq/o.capital-1),maxDD:100*dd,trades:taken,skipped,wins,
      rate:taken?100*wins/taken:null,curve,done};
  }
  // Acierto sin simular cuenta: cierres a favor sobre cierres totales.
  function rate(trades){
    const c=trades.filter(t=>Number.isFinite(t.exit));
    const w=c.filter(t=>t.d*(t.exit-t.entry)>0).length;
    return {wins:w,total:c.length,rate:c.length?100*w/c.length:null};
  }
  return {run,rate,DEF};
})();
if(typeof module!=='undefined')module.exports=Sim100;
