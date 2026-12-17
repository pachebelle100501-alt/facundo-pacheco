// Pestaña Mis monedas: lectura de la próxima hora en 5 niveles para las monedas que operás.
(()=>{
  const KEY='alertasCripto.monedas.v1',TTL=5*60000;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num=v=>v==null||!Number.isFinite(v)?'—':v.toLocaleString('es-AR',{maximumSignificantDigits:6});
  const hhmm=t=>new Date(t).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'});
  const getJ=async u=>{const r=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(r.status);return r.json()};
  let S;try{S=JSON.parse(localStorage.getItem(KEY))}catch(e){}
  if(!S||!Array.isArray(S.list))S={list:[]};
  // La lista y las posiciones van al servidor (con los canales) para que avise aunque la app esté cerrada.
  const toServer=()=>{const a=window.alertasApp;if(!a)return;a.S.ch=a.S.ch||{};const m=S.list.map(({sym,pos})=>({sym,pos:pos||0}));
    if(JSON.stringify(a.S.ch.monedas)!==JSON.stringify(m)){a.S.ch.monedas=m;a.save()}};
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){};toServer()};
  const cache={},busy={};

  // 1 h y 4 h de futuros de Bitget (lo que operás); diario y semanal de Binance por tener más historia.
  async function rowsFor(sym,t){
    const bg=async()=>{const d=await getJ(`https://api.bitget.com/api/v3/market/candles?category=USDT-FUTURES&symbol=${sym}USDT&interval=${t.bg}&limit=1000`);if(d.code!=='00000'||!d.data?.length)throw Error('bitget');return d.data};
    const bn=async()=>{const d=await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}USDT&interval=${t.bn}&limit=1000`);if(!Array.isArray(d)||!d.length)throw Error('binance');return d};
    const order=t.k==='1h'||t.k==='4h'?[bg,bn]:[bn,bg];
    try{return await order[0]()}catch(e){return order[1]()}
  }
  async function load(sym,force){
    const c=cache[sym];
    if(!force&&c&&Date.now()-c.at<TTL&&c.hour===Math.floor(Date.now()/3600000))return c;
    if(busy[sym])return busy[sym];
    busy[sym]=(async()=>{
      const frames={},now=Date.now();
      await Promise.all(Monedas.TF.map(async t=>{try{frames[t.k]=Monedas.indicators(await rowsFor(sym,t),Monedas.DUR[t.k]).filter(x=>x.end<=now)}catch(e){}}));
      if(!frames['1h']?.length)throw Error('Sin velas para '+sym+'USDT en Bitget ni en Binance.');
      const r={at:now,hour:Math.floor(now/3600000),read:Monedas.read(frames),test:Monedas.backtest(frames)};
      cache[sym]=r;return r;
    })().finally(()=>delete busy[sym]);
    return busy[sym];
  }

  function notifyChange(item,r){
    const L=Monedas.LEVELS.find(x=>x.id===r.level),against=item.pos&&r.level*item.pos<0;
    const key=r.until+':'+r.level;
    if((Math.abs(r.level)===2||against)&&item.last!==key){
      item.last=key;save();
      // Con avisos del servidor activos, avisa el servidor; si no, avisa la app abierta.
      const pushOn=navigator.serviceWorker?.getRegistration().then(g=>g?.pushManager?.getSubscription()).catch(()=>null);
      Promise.resolve(pushOn).then(sub=>{if(sub||typeof Notification==='undefined'||Notification.permission!=='granted')return;
        const body=`${L.name} para la hora hasta las ${hhmm(r.until)}. Precio ${num(r.price)}.${against?' Va en contra de tu '+(item.pos>0?'long':'short')+'.':''}`;
        navigator.serviceWorker?.getRegistration().then(g=>g?g.showNotification(item.sym+' · '+L.name,{body,icon:'icon-192.png',tag:'mon-'+item.sym}):new Notification(item.sym+' · '+L.name,{body})).catch(()=>{});
      });
    }
  }

  function card(item,st){
    const head=`<div class="cs-h"><div><h2>${esc(item.sym)}</h2><p class="note">Futuros USDT${st?.read?' · '+num(st.read.price)+' USDT':''}</p></div>
      <div class="mn-ctl"><select data-mpos="${esc(item.sym)}" aria-label="Tu posición en ${esc(item.sym)}"><option value="0"${!item.pos?' selected':''}>Sin posición</option><option value="1"${item.pos>0?' selected':''}>Estoy en long</option><option value="-1"${item.pos<0?' selected':''}>Estoy en short</option></select>
      <button data-mdel="${esc(item.sym)}">Quitar</button></div></div>`;
    if(!st)return `<article class="panel cs-card">${head}<p class="note">${item.err?esc(item.err):'Calculando…'}</p></article>`;
    const r=st.read,L=Monedas.LEVELS.find(x=>x.id===r.level),against=item.pos&&r.level*item.pos<0;
    const bar=Monedas.LEVELS.map(x=>`<span class="mn-step${x.id===r.level?' on':''}" style="${x.id===r.level?'background:'+x.color+';color:#0f1714':''}">${x.name}</span>`).join('');
    const tf=Monedas.TF.map(t=>{const p=r.parts[t.k];if(!p)return `<li><span><b>${t.name}</b>: sin datos</span></li>`;
      const dir=p.s>=0.35?'▲ alcista':p.s<=-0.35?'▼ bajista':'◆ neutro';
      return `<li><span><b>${t.name}</b>: ${dir} · RSI ${p.rsi.toFixed(0)} · ADX ${p.adx.toFixed(0)}${p.adx<18?' (sin fuerza)':''}</span></li>`}).join('');
    const h1=r.parts['1h'],ext=h1&&(h1.rsi<25?'El RSI de 1 h está muy bajo: suele haber rebotes cortos aunque la tendencia siga bajista.':h1.rsi>75?'El RSI de 1 h está muy alto: suele haber retrocesos cortos aunque la tendencia siga alcista.':'');
    const t=st.test?.[r.level],acc=t?.n?`${Math.round(100*t.ok/t.n)} % (${t.ok} de ${t.n} horas)`:'sin casos';
    const accAll=Monedas.LEVELS.map(x=>{const v=st.test?.[x.id];return v?.n?`${x.name} ${Math.round(100*v.ok/v.n)} %`:null}).filter(Boolean).join(' · ');
    return `<article class="panel cs-card"${against?' style="border-color:var(--dn);box-shadow:0 0 0 2px var(--dn)"':''}>${head}
      <p class="mn-big" style="color:${L.color}">${L.name}</p>
      <p class="note">Próxima hora, hasta las ${hhmm(r.until)} (Argentina). Puntaje ${r.score.toFixed(2).replace('.',',')} de −2 a 2.</p>
      <div class="mn-bar">${bar}</div>
      ${against?`<p class="mn-warn">Va en contra de tu ${item.pos>0?'long':'short'}. Revisá tu stop.</p>`:''}
      <ul class="al">${tf}</ul>
      <div class="cs-m"><div><span>Rango probable de la hora</span><b>${num(r.price-r.atr)} – ${num(r.price+r.atr)}</b></div>
      <div><span>Últimas 24 h</span><b>${num(r.lo24)} – ${num(r.hi24)}</b></div>
      <div><span>EMA 21 de 4 h</span><b>${num(r.e21_4h)}</b></div></div>
      ${ext?`<p class="note">${ext}</p>`:''}
      <p class="note">Cuando esta moneda marcó «${L.name}», la hora siguiente fue en ese sentido el ${acc}. Todas: ${accAll}. Medido en las últimas ~40 días de velas de 1 h.</p>
    </article>`;
  }
  function paint(){
    $('mnList').innerHTML=S.list.length?S.list.map(it=>card(it,cache[it.sym])).join(''):'<p class="note">Agregá una moneda que estés operando, por ejemplo SOL.</p>';
  }
  async function refresh(force){
    if($('monedas').hidden&&!S.list.some(it=>it.pos))return; // en segundo plano solo se siguen las que tienen posición
    $('mnStatus').textContent='Actualizando…';
    await Promise.all(S.list.map(async it=>{
      try{const st=await load(it.sym,force);it.err='';if(st.read)notifyChange(it,st.read)}catch(e){it.err=e.message||'No se pudo leer.'}
    }));
    $('mnStatus').textContent='Actualizado '+hhmm(Date.now());
    paint();
  }
  function mount(){
    if(!$('monedas'))return;
    $('mnAdd').addEventListener('submit',e=>{
      e.preventDefault();const f=e.target.elements;
      const sym=f.sym.value.trim().toUpperCase().replace(/[\s/\-]/g,'').replace(/USDT$/,'');
      if(!/^[A-Z0-9]{1,15}$/.test(sym)){$('mnStatus').textContent='Escribí una moneda, por ejemplo SOL.';return}
      if(!S.list.some(x=>x.sym===sym))S.list.push({sym,pos:+f.pos.value||0});
      save();e.target.reset();paint();refresh(true);
    });
    $('mnList').addEventListener('change',e=>{const s=e.target.dataset.mpos;if(!s)return;const it=S.list.find(x=>x.sym===s);if(it){it.pos=+e.target.value;it.last='';save();paint()}});
    $('mnList').addEventListener('click',e=>{const s=e.target.closest('button')?.dataset.mdel;if(!s)return;S.list=S.list.filter(x=>x.sym!==s);save();paint()});
    $('mnRefresh').onclick=()=>refresh(true);
    const fl=$('mnFlujo'),a=window.alertasApp;
    if(fl&&a){fl.checked=a.S.ch?.flujo!==false;fl.onchange=()=>{a.S.ch=a.S.ch||{};a.S.ch.flujo=fl.checked;a.save()}}
    toServer();
    document.addEventListener('alertas-tab',()=>{if(!$('monedas').hidden)refresh(false)});
    setInterval(()=>refresh(false),60000);
    paint();refresh(false);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
