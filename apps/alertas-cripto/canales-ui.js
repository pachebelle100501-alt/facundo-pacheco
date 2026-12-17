// Pestañas Canales y Estrategias: avisos por canal, % de acierto y cuenta simulada de 100 USDT.
(()=>{
  const BASKET=['BTC','ETH','SOL','XRP','BNB','DOGE','ADA','LINK'];
  const H=3600000,D=24*H,KEY='alertasCripto.stats.v2',TTL=6*H;
  const app=()=>window.alertasApp;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('es-AR',{maximumSignificantDigits:6});
  const day=t=>new Date(t).toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'2-digit'});
  const getJ=async u=>{const r=await fetch(u,{cache:'no-store'});if(!r.ok)throw Error(u+' '+r.status);return r.json()};
  const klines=(s,i,extra='')=>getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=${i}${extra}`);

  // Preferencias: Trading Latino y XXI quedan como estaban (activos); el resto arranca apagado.
  function prefs(){
    const S=app().S;
    S.ch=Object.assign({latino:true,bitlobo:false,xxi:true,estrategias:false,custom:[],paused:{}},S.ch||{});
    // Pedido del usuario (17/12/26): BitLobo y EmprendedoresXXI activos. Se aplica una sola vez.
    if(!S.ch.m1){S.ch.m1=1;S.ch.bitlobo=true;S.ch.xxi=true;delete S.ch.paused['z3-'];setGroup('z3-',true);app().save()}
    if(!S.ch.m2){S.ch.m2=1;S.ch.estrategias=true;app().save()}
    return S.ch;
  }
  // Prende o apaga un grupo de alertas de precio sin perder las que el usuario había pausado a mano.
  function setGroup(prefix,on){
    const {S}=app(),ch=prefs(),list=S.al.filter(a=>a.id.startsWith(prefix));
    if(!on){ch.paused[prefix]=list.filter(a=>a.on).map(a=>a.id);list.forEach(a=>a.on=false)}
    else{const keep=ch.paused[prefix];list.forEach(a=>{if(!keep||keep.includes(a.id))a.on=true});delete ch.paused[prefix]}
  }

  // ---------- Resultados ----------
  const pack=(trades,from)=>{
    const sim=Sim100.run(trades),r=Sim100.rate(trades);
    return {wins:r.wins,total:r.total,rate:r.rate,final:sim.final,pnl:sim.pnlPct,dd:sim.maxDD,taken:sim.trades,from};
  };
  async function bitget(){
    const tl=[],bl=[];let fT=Infinity,fB=Infinity;
    await Promise.all(BASKET.map(async s=>{
      try{
        const d=await getJ(`/api/latino?symbol=${s}USDT&market=USDT-FUTURES`);
        const t=TradingLatino.analyze(d,'USDT-FUTURES').history,b=BitLobo.analyze(d,'USDT-FUTURES').history;
        const ok=x=>x.filled&&Number.isFinite(x.exit);
        tl.push(...t.filter(ok).map(x=>({...x,sym:s,at:x.filled||x.at})));
        bl.push(...b.filter(ok).map(x=>({...x,sym:s,at:x.filled||x.at})));
        fT=Math.min(fT,...t.map(x=>x.at));fB=Math.min(fB,...b.map(x=>x.at));
      }catch(e){}
    }));
    return {latino:pack(tl,fT),bitlobo:pack(bl,fB)};
  }
  // XXI: zona de compra tocada después del vivo. Stop -5 %, objetivo +10 %, máximo 60 días.
  async function xxi(){
    const z=typeof zonasXXI!=='undefined'?zonasXXI:null;if(!z)return null;
    const year=new Date().getFullYear();
    const when=v=>{const [d,m]=z.videos[v][0].split('/').map(Number);let t=Date.UTC(year,m-1,d);if(t>Date.now())t=Date.UTC(year-1,m-1,d);return t};
    const zones=[];
    for(const f of z.filas)[0,1,3].forEach(j=>{const c=f.datos[j];if(c&&z.videos[c[1]])for(const p of c[3]||[])zones.push({sym:f.mon,p,t:when(c[1])})});
    const syms=[...new Set(zones.map(x=>x.sym))],data={};
    await Promise.all(syms.map(async s=>{try{data[s]=await klines(s,'1d','&limit=200')}catch(e){}}));
    const trades=[];let pend=0;
    for(const x of zones){
      const c=(data[x.sym]||[]).map(r=>({at:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4]})).filter(k=>k.at>x.t);
      const i=c.findIndex(k=>k.l<=x.p);
      if(i<0){if(data[x.sym])pend++;continue}
      const entry=Math.min(x.p,c[i].o),stop=entry*.95,target=entry*1.1;let out=null;
      for(let k=i;k<c.length&&!out;k++){
        const r=c[k],cerrada=k<c.length-1;
        if(r.l<=stop)out={exit:Math.min(stop,k===i?stop:r.o),end:r.at+D};
        else if(k>i&&r.h>=target)out={exit:Math.max(target,r.o),end:r.at+D};
        else if(cerrada&&(r.at-c[i].at)/D>=60)out={exit:r.c,end:r.at+D};
      }
      if(out)trades.push({sym:x.sym,d:1,at:c[i].at,entry,stop,...out});else pend++;
    }
    const from=Math.min(...zones.map(x=>x.t));
    return {...pack(trades,from),pend,zones:zones.length};
  }
  // Estrategias propias con ajuste automático por tipo de mercado (ver estrategias.js).
  async function estrategias(){
    const data={},out={};
    await Promise.all(BASKET.map(async s=>{try{data[s]=await klines(s,'1d','&limit=1000')}catch(e){}}));
    const t=Estrategias.tune(data);if(!t)return null;
    for(const st of Estrategias.LIST){
      const x=t[st.id],from=Math.min(...x.trades.map(y=>y.at));
      const reg={};for(const r of [1,-1])reg[r]=Sim100.rate(x.trades.filter(y=>y.regime===r));
      out[st.id]={...pack(x.trades,from),val:pack(x.val,x.cut),params:x.params,reg,today:x.today,open:x.open};
    }
    return out;
  }
  // Señales cargadas a mano: se evalúan con velas de 1 h desde la fecha de la señal.
  async function evalSignal(g){
    const rows=await klines(g.sym,'1h',`&startTime=${g.at}&limit=1000`);
    let filled=null;
    for(const r of rows){
      const k={at:+r[0],o:+r[1],h:+r[2],l:+r[3]};
      if(!filled){if(k.l<=g.entry&&k.h>=g.entry)filled=k.at;else continue}
      const hitStop=g.d>0?k.l<=g.stop:k.h>=g.stop,hitT=g.d>0?k.h>=g.target:k.l<=g.target;
      if(hitStop)return {status:'Stop',filled,exit:g.stop,end:k.at+H};
      if(hitT)return {status:'Objetivo',filled,exit:g.target,end:k.at+H};
    }
    return {status:filled?'Abierta':'Sin entrada',filled};
  }
  async function custom(){
    const res={};
    for(const c of prefs().custom){
      const ev=await Promise.all(c.signals.map(async g=>{try{return {...g,...await evalSignal(g)}}catch(e){return {...g,status:'Sin datos'}}}));
      const t=ev.filter(x=>Number.isFinite(x.exit)).map(x=>({...x,at:x.filled}));
      res[c.id]={...pack(t,Math.min(...c.signals.map(x=>x.at))),ev};
    }
    return res;
  }

  let stats=null,busy=null;
  try{stats=JSON.parse(localStorage.getItem(KEY))}catch(e){}
  async function load(force){
    if(busy)return busy;
    if(!force&&stats&&Date.now()-stats.at<TTL){paint();return}
    busy=(async()=>{
      $('chStatus').textContent=$('esStatus').textContent='Calculando con datos de Bitget y Binance…';
      const [b,x,e,c]=await Promise.allSettled([bitget(),xxi(),estrategias(),custom()]);
      const v=r=>r.status==='fulfilled'?r.value:null;
      stats={at:Date.now(),...(v(b)||{}),xxi:v(x),est:v(e),custom:v(c)||{}};
      try{localStorage.setItem(KEY,JSON.stringify(stats))}catch(e){}
      paint();
    })().finally(()=>busy=null);
    return busy;
  }

  // ---------- Pantalla ----------
  const metrics=r=>!r?'<p class="note">Sin datos todavía.</p>':`<div class="cs-m">
    <div><span>Acierto</span><b>${r.rate==null?'—':r.rate.toFixed(0)+' %'}</b><small>${r.wins}/${r.total} cerradas</small></div>
    <div><span>Cuenta de 100 USDT</span><b class="${r.final>=100?'u':'d'}">${r.final.toFixed(2)}</b><small>${r.pnl>=0?'+':''}${r.pnl.toFixed(1)} %</small></div>
    <div><span>Peor caída</span><b>${r.dd.toFixed(1)} %</b><small>desde ${Number.isFinite(r.from)?day(r.from):'—'}</small></div></div>`;
  const sw=(key,on,label='Avisos')=>`<label class="cs-sw"><input type="checkbox" data-ch="${esc(key)}" ${on?'checked':''}> ${label}</label>`;
  function card(key,title,sub,r,how,extra=''){
    return `<article class="panel cs-card"><div class="cs-h"><div><h2>${title}</h2><p class="note">${sub}</p></div>${sw(key,key.startsWith('c:')?prefs().custom.find(c=>'c:'+c.id===key)?.on:prefs()[key])}</div>${metrics(r)}<p class="note">${how}</p>${extra}</article>`;
  }
  function paint(){
    if(!app())return;
    const ch=prefs(),s=stats||{};
    const when=s.at?'Actualizado '+new Date(s.at).toLocaleString('es-AR',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'';
    const cust=ch.custom.map(c=>{
      const r=s.custom?.[c.id];
      const rows=(r?.ev||c.signals).map(g=>`<li><span>${esc(g.sym)} ${g.d>0?'long':'short'} · entrada ${num(g.entry)} · stop ${num(g.stop)} · objetivo ${num(g.target)} · ${day(g.at)}${g.status?' · <b>'+esc(g.status)+'</b>':''}</span><button data-dsig="${esc(c.id)}:${esc(g.id)}">Borrar</button></li>`).join('')||'<li><span>Sin señales cargadas.</span></li>';
      return card('c:'+c.id,esc(c.name),c.ig?`<a href="https://www.instagram.com/${encodeURIComponent(c.ig)}/" target="_blank" rel="noopener">@${esc(c.ig)}</a> · cargado por vos`:'Cargado por vos',r,
        'Cada señal crea alertas de entrada, stop y objetivo. Se evalúa con velas de 1 h de Binance desde la fecha que pusiste.',
        `<ul class="al">${rows}</ul><details><summary>Agregar señal</summary><form class="cs-f" data-sig="${esc(c.id)}">
          <label>Par<input name="sym" required placeholder="BTC" autocapitalize="characters"></label>
          <label>Dirección<select name="d"><option value="1">Long</option><option value="-1">Short</option></select></label>
          <label>Entrada<input name="entry" type="number" step="any" min="0" required></label>
          <label>Stop<input name="stop" type="number" step="any" min="0" required></label>
          <label>Objetivo<input name="target" type="number" step="any" min="0" required></label>
          <label>Fecha y hora<input name="at" type="datetime-local" required></label>
          <button class="pri">Guardar señal</button></form></details>
          <button class="cs-del" data-dch="${esc(c.id)}">Quitar canal</button>`);
    }).join('');
    $('chList').innerHTML=
      card('latino','Trading Latino','Jaime Merino · futuros 4 h y 1 h',s.latino,'Señales de esta app sobre 8 pares (BTC, ETH, SOL, XRP, BNB, DOGE, ADA, LINK). Con avisos activos te llega cada entrada nueva.')+
      card('bitlobo','BitLobo','Fibonacci en 4 h',s.bitlobo,'Mismos 8 pares y mismas velas. Con avisos activos te llega cada señal nueva de 4 h.')+
      card('xxi','EmprendedoresXXI','Zonas de los vivos · alertas de precio',s.xxi,'Cuenta como entrada cada zona de compra (futuros, acumulación o impacto) tocada después del vivo. Stop −5 %, objetivo +10 %, máximo 60 días.'+(s.xxi?` ${s.xxi.pend} de ${s.xxi.zones} zonas siguen sin tocarse o abiertas.`:''))+
      cust;
    $('chStatus').textContent=when;
    const est=s.est||{};
    const side=d=>d>0?'Long':'Short';
    const regLine=(r,k)=>{const p=r.params?.[k],q=r.reg?.[k],name=k>0?'Mercado alcista':'Mercado bajista';
      if(!p)return '';
      if(!p.on)return `<li><span><b>${name}</b>: apagada. En el ajuste ${p.train==null?'no hubo operaciones suficientes':'la cuenta terminaba en '+p.train.toFixed(1)+' USDT'}.</span></li>`;
      return `<li><span><b>${name}</b> (${k>0?'long':'short'}): objetivo ${String(p.rr).replace('.',',')} veces el riesgo · máximo ${p.max} días${p.adx?' · solo con ADX mayor a 20':''} · acierto ${q?.rate==null?'—':q.rate.toFixed(0)+' %'} (${q?.wins||0}/${q?.total||0})</span></li>`};
    $('estrategias').querySelector(':scope>p.note').textContent='Velas diarias de Binance en BTC, ETH, SOL, XRP, BNB, DOGE, ADA y LINK. Long en mercado alcista (precio y EMA 50 sobre la EMA 200), short en bajista (al revés); en lateral no opera. Si el stop y el objetivo caen el mismo día se cuenta el stop. Misma cuenta simulada de 100 USDT. No envía órdenes.';
    $('esList').innerHTML=`<div class="cs-h panel cs-card"><div><h2>Avisos de mis estrategias</h2><p class="note">Te aviso cuando aparece una señal nueva al cierre diario. Se ajustan solas: para cada tipo de mercado pruebo 18 combinaciones de objetivo, plazo y filtro ADX con el 70 % más viejo del historial, elijo la mejor y apago la que pierde. El 30 % más nuevo queda como prueba que no se usó para elegir.</p></div>${sw('estrategias',ch.estrategias)}</div>`+
      Estrategias.LIST.map(st=>{const r=est[st.id];
        const hoy=r?.today?.length?r.today.map(t=>`<li><span><b>${side(t.d)} ${esc(t.sym)}</b> · entrada ${num(t.entry)} · stop ${num(t.stop)} · objetivo ${num(t.target)}</span></li>`).join(''):'<li><span>Sin señal en el último cierre.</span></li>';
        const ab=r?.open?.length?'<p class="note">Abiertas: '+r.open.map(t=>side(t.d)+' '+esc(t.sym)+' desde '+num(t.entry)).join(' · ')+'</p>':'';
        const v=r?.val,oos=v?`<p class="note"><b>Prueba fuera de muestra</b> desde ${day(v.from)}: acierto ${v.rate==null?'—':v.rate.toFixed(0)+' %'} (${v.wins}/${v.total}) · 100 USDT → <b style="color:var(--${v.final>=100?'up':'dn'})">${v.final.toFixed(2)}</b></p>`:'';
        return `<article class="panel cs-card"><h2>${esc(st.name)}</h2>${st.from?`<p class="note">Basada en las reglas de ${esc(st.from)}</p>`:''}${metrics(r)}${oos}<ul class="al">${r?regLine(r,1)+regLine(r,-1):''}</ul><p class="note">${esc(st.rule)}</p><h3>Señales de hoy</h3><ul class="al">${hoy}</ul>${ab}</article>`}).join('');
    $('esStatus').textContent=when;
  }

  function toggle(key,on){
    const {S,save}=app(),ch=prefs();
    if(key==='xxi')setGroup('z3-',on);
    if(key.startsWith('c:')){const c=ch.custom.find(x=>'c:'+x.id===key);if(c){c.on=on;setGroup('ch:'+c.id+':',on)}}
    else ch[key]=on;
    save();app().render();
  }
  function addSignal(cid,f){
    const {S,save}=app(),c=prefs().custom.find(x=>x.id===cid);if(!c)return;
    const t=f.sym.value.trim().toUpperCase().replace(/USDT$|[\s/\-]/g,'');
    const g={id:Date.now().toString(36),sym:t,d:+f.d.value,entry:+f.entry.value,stop:+f.stop.value,target:+f.target.value,at:new Date(f.at.value).getTime()};
    if(!/^[A-Z0-9]{1,15}$/.test(t)||!(g.entry>0&&g.stop>0&&g.target>0)||!Number.isFinite(g.at))return alert('Revisá los datos de la señal.');
    if(g.d*(g.target-g.entry)<=0||g.d*(g.entry-g.stop)<=0)return alert('Para un long el stop va abajo y el objetivo arriba de la entrada (al revés en short).');
    c.signals.push(g);
    if(!S.coins.some(x=>x.t===t))S.coins.push({t,g:'',b:t+'USDT',z:''});
    for(const [k,p,n] of [['e',g.entry,'entrada'],['s',g.stop,'stop'],['t',g.target,'objetivo']])
      S.al.push({id:`ch:${c.id}:${g.id}:${k}`,c:t,p,n:`${c.name} · ${n} ${g.d>0?'long':'short'}`,dir:'',on:c.on,f:false});
    save();app().render();load(true);
  }

  function mount(){
    if(!app()){setTimeout(mount,50);return}
    prefs();
    document.addEventListener('change',e=>{const k=e.target.dataset?.ch;if(k)toggle(k,e.target.checked)});
    document.addEventListener('submit',e=>{const id=e.target.dataset?.sig;if(id){e.preventDefault();addSignal(id,e.target.elements)}});
    document.addEventListener('click',e=>{
      const {S,save}=app(),ch=prefs(),b=e.target.closest('button');if(!b)return;
      if(b.dataset.dsig){const [cid,sid]=b.dataset.dsig.split(':');const c=ch.custom.find(x=>x.id===cid);if(!c)return;
        c.signals=c.signals.filter(g=>g.id!==sid);S.al=S.al.filter(a=>!a.id.startsWith(`ch:${cid}:${sid}:`));save();app().render();load(true)}
      if(b.dataset.dch&&confirm('¿Quitar el canal y sus alertas?')){const cid=b.dataset.dch;
        ch.custom=ch.custom.filter(x=>x.id!==cid);S.al=S.al.filter(a=>!a.id.startsWith(`ch:${cid}:`));save();app().render();paint()}
    });
    $('chAdd').addEventListener('submit',e=>{
      e.preventDefault();const f=e.target.elements,name=f.name.value.trim();if(!name)return;
      prefs().custom.push({id:Date.now().toString(36),name:name.slice(0,40),ig:f.ig.value.trim().replace(/^@/,'').slice(0,30),on:true,signals:[]});
      app().save();e.target.reset();paint();
    });
    $('chRefresh').onclick=$('esRefresh').onclick=()=>load(true);
    const show=()=>{if(!$('canales').hidden||!$('estrategias').hidden)load(false)};
    document.addEventListener('alertas-tab',show);
    paint();show();
  }
  mount();
  // El importador de tarjetas de Bitget va dentro del panel del Guardián.
  document.addEventListener('DOMContentLoaded',()=>{
    const g=document.getElementById('guardian'),box=g?.lastElementChild,inside=g?.querySelector('.inside');
    if(box&&inside&&box.tagName==='DIV'&&box.querySelector('input[type=file]')){box.style.marginTop='12px';inside.append(box)}
  });
})();
