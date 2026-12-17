// Lectura de la próxima hora en 5 niveles combinando 1 h, 4 h, diario y semanal.
// Solo velas cerradas. Educativo: no envía órdenes.
const Monedas=(()=>{
  const TF=[{k:'1h',bg:'1H',bn:'1h',w:0.4,name:'1 h'},{k:'4h',bg:'4H',bn:'4h',w:0.3,name:'4 h'},{k:'1d',bg:'1D',bn:'1d',w:0.2,name:'Diario'},{k:'1w',bg:'1W',bn:'1w',w:0.1,name:'Semanal'}];
  const LEVELS=[
    {id:-2,name:'Fuerte baja',color:'var(--dn)'},{id:-1,name:'Baja',color:'#ff9b9b'},{id:0,name:'Rango',color:'var(--hot)'},
    {id:1,name:'Subida',color:'#9be8bd'},{id:2,name:'Fuerte subida',color:'var(--up)'}];
  const level=s=>s<=-1?-2:s<=-0.35?-1:s<0.35?0:s<1?1:2;
  const clip=(v,a=1)=>Math.max(-a,Math.min(a,v));

  // rows: [abre, apertura, máximo, mínimo, cierre, ...]; dur: duración de la vela en ms.
  function indicators(rows,dur){
    const c=rows.map(r=>({at:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4]})).filter(x=>x.c>0).sort((a,b)=>a.at-b.at);
    const k=n=>2/(n+1);let g=0,l=0,atr=0,pdm=0,mdm=0,adx=0,e12,e26,sig;
    c.forEach((x,i)=>{
      x.end=x.at+dur;const p=c[i-1];
      x.e9=p?p.e9+k(9)*(x.c-p.e9):x.c;x.e21=p?p.e21+k(21)*(x.c-p.e21):x.c;
      e12=p?e12+k(12)*(x.c-e12):x.c;e26=p?e26+k(26)*(x.c-e26):x.c;const m=e12-e26;sig=p?sig+k(9)*(m-sig):m;x.hist=m-sig;
      if(!p)return;
      const ch=x.c-p.c,tr=Math.max(x.h,p.c)-Math.min(x.l,p.c),up=x.h-p.h,dn=p.l-x.l,pd=up>dn&&up>0?up:0,md=dn>up&&dn>0?dn:0;
      const n=Math.min(i,14);
      g=(g*(n-1)+Math.max(ch,0))/n;l=(l*(n-1)+Math.max(-ch,0))/n;atr=(atr*(n-1)+tr)/n;pdm=(pdm*(n-1)+pd)/n;mdm=(mdm*(n-1)+md)/n;
      const dx=pdm+mdm?100*Math.abs(pdm-mdm)/(pdm+mdm):0;adx=(adx*(n-1)+dx)/n;
      x.rsi=l===0?100:100-100/(1+g/l);x.atr=atr;x.adx=adx;
    });
    return c;
  }
  // Puntaje de una vela cerrada: tendencia (precio y EMA 9 contra EMA 21) e impulso (RSI y MACD). Rango -2 a 2.
  function score(c,i){
    const x=c[i],p=c[i-1];
    if(!x||!p||x.rsi==null||i<10)return null;
    const trend=(Math.sign(x.c-x.e21)+Math.sign(x.e9-x.e21))/2;
    const mom=clip((x.rsi-50)/25)*0.6+Math.sign(x.hist-p.hist)*0.4;
    let s=trend*1.2+mom*0.8;
    if(x.adx<18)s*=0.6; // sin fuerza de tendencia: se acerca a rango
    return {s,trend,rsi:x.rsi,adx:x.adx};
  }
  // Ubica la última vela cerrada de cada marco al momento t.
  const lastClosed=(c,t)=>{let lo=0,hi=c.length-1,r=-1;while(lo<=hi){const m=(lo+hi)>>1;if(c[m].end<=t){r=m;lo=m+1}else hi=m-1}return r};
  function combine(frames,t){
    let s=0,w=0;const parts={};
    for(const f of TF){const c=frames[f.k];if(!c)continue;const r=score(c,lastClosed(c,t));if(!r)continue;parts[f.k]=r;s+=r.s*f.w;w+=f.w}
    return w?{s:s/w,parts}:null;
  }
  // Prueba sobre las últimas horas: qué pasó en la hora siguiente a cada lectura.
  function backtest(frames){
    const h=frames['1h'];if(!h)return null;
    const byLevel={};for(const L of LEVELS)byLevel[L.id]={n:0,ok:0};
    for(let i=60;i<h.length-1;i++){
      const r=combine(frames,h[i].end);if(!r)continue;
      const lv=level(r.s),mv=(h[i+1].c-h[i].c)/(h[i].atr||1),b=byLevel[lv];
      b.n++;
      if(lv===0?Math.abs(mv)<0.5:lv>0?mv>0:mv<0)b.ok++;
    }
    return byLevel;
  }
  function read(frames){
    const h=frames['1h'];if(!h?.length)return null;
    const x=h.at(-1),r=combine(frames,x.end);if(!r)return null;
    const lv=level(r.s);
    const day=h.slice(-24);
    return {level:lv,score:r.s,parts:r.parts,price:x.c,until:x.end+3600000,atr:x.atr,
      hi24:Math.max(...day.map(y=>y.h)),lo24:Math.min(...day.map(y=>y.l)),e21_4h:frames['4h']?.at(-1)?.e21};
  }
  const DUR={'1h':3600000,'4h':4*3600000,'1d':86400000,'1w':7*86400000};
  return {TF,LEVELS,DUR,level,indicators,score,combine,backtest,read};
})();
if(typeof module!=='undefined')module.exports=Monedas;
