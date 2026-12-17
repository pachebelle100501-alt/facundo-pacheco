(() => {
  const el=id=>document.getElementById('tl'+id);
  const panel=document.getElementById('latino'), form=el('Form'), result=el('Result'), status=el('Status');
  let seq=0, timer, dirty=false;
  const date=ms=>new Date(ms).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  const price=p=>p.toLocaleString('es-AR',{maximumSignificantDigits:14});
  const metric=(label,value,style='')=>'<div><span class="tl-small">'+label+'</span><b class="'+style+'">'+value+'</b></div>';
  const direction=d=>d>0?'Alcista':d<0?'Bajista':'Neutro';
  // Precio en vivo y lectura anticipada: la vela en curso evaluada como si cerrara ahora.
  function liveLine({price:now,pre,close},side) {
    let read;
    if(!pre) read='sin lectura anticipada';
    else if(pre.reason) read='Esperar';
    else if(pre.entry) read='Entrada límite · '+side(pre)+' · límite '+price(pre.entry)+' · stop '+price(pre.stop)+' · objetivo '+price(pre.target);
    else read=pre.status||'Esperar';
    const color=pre&&pre.entry&&!pre.reason?(pre.d>0?'tl-up':'tl-down'):'tl-wait';
    return '<div class="tl-metrics">'+metric('Precio ahora',price(now))+'</div>'+
      '<p class="tl-small">Si la vela cerrara ahora ('+date(close)+'): <b class="'+color+'">'+read+'</b>. Lectura provisoria: se confirma al cierre.</p>';
  }
  // Historial de avisos enviados al celular y su resultado (lo registra el servidor de alertas).
  const LOG='https://alertas-cripto.pachebelle100501.workers.dev/latino/log';
  const logBox=document.createElement('details');
  logBox.className='tl-extra';logBox.id='tlLog';logBox.open=true;
  result.after(logBox);
  let logAt=0;
  const esc=t=>String(t??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
  const sideName=d=>d>0?'Long':'Short';
  const rText=r=>r==null?'':(r>0?'+':'')+r.toLocaleString('es-AR',{maximumFractionDigits:2})+' R';
  function logResult(x) {
    if(x.kind==='pre') return x.status==='confirmada'?'<b class="tl-up">Se confirmó al cierre</b>':x.status==='no confirmada'?'<b class="tl-wait">No se confirmó</b>':'Esperando el cierre';
    if(x.status==='pendiente') return 'Esperando las próximas velas';
    if(x.status==='en curso') return '<b>En curso</b> · entrada '+date(x.filled_at);
    const color=x.outcome==='bien'?'tl-up':x.outcome==='mal'?'tl-down':'tl-wait';
    return '<b class="'+color+'">'+esc(x.outcome==='bien'?'Bien':x.outcome==='mal'?'Mal':x.outcome==='sin entrada'?'Sin entrada':'Dudosa')+'</b> · '+esc(x.detail)+(x.exit!=null?' en '+price(x.exit):'')+(x.r!=null?' · '+rText(x.r):'');
  }
  function renderLog(list) {
    let html='<summary>Historial de avisos ('+list.length+')</summary>';
    if(!list.length){logBox.innerHTML=html+'<p class="tl-small">Todavía no hay avisos registrados. Se guarda cada aviso que llega al celular, lo operes o no.</p>';return;}
    const entries=list.filter(x=>x.kind==='entrada');
    const decided=entries.filter(x=>x.outcome==='bien'||x.outcome==='mal').sort((a,b)=>b.closed_at-a.closed_at);
    const good=l=>l.filter(x=>x.outcome==='bien').length;
    const last=decided.slice(0,10), sumR=decided.reduce((t,x)=>t+(x.r||0),0);
    const pres=list.filter(x=>x.kind==='pre'&&x.status!=='pendiente'), conf=pres.filter(x=>x.status==='confirmada').length;
    const count=(k,v)=>entries.filter(x=>x[k]===v).length;
    html+='<div class="tl-metrics">'+
      metric('Últimos '+last.length+' cerrados',last.length?good(last)+' bien · '+(last.length-good(last))+' mal':'—')+
      metric('Acierto total',decided.length?Math.round(good(decided)*100/decided.length)+'% ('+good(decided)+' de '+decided.length+')':'—')+
      metric('Resultado total',decided.length?rText(Math.round(sumR*100)/100):'—',sumR>0?'tl-up':sumR<0?'tl-down':'')+
      metric('Pre-avisos confirmados',pres.length?conf+' de '+pres.length:'—')+'</div>';
    html+='<p class="tl-small">En curso: '+count('status','en curso')+' · Sin entrada (no tocó el límite): '+count('outcome','sin entrada')+' · Dudosas: '+count('outcome','dudosa')+
      '. R = cuántas veces se ganó o perdió la distancia al stop. Las que no tocaron el límite no cuentan para el acierto.</p>';
    for(const x of list.slice(0,40)) {
      html+='<div class="tl-item"><div class="tl-row"><strong>'+(x.kind==='pre'?'Posible entrada':'Entrada')+' · '+sideName(x.side)+' '+esc(x.symbol)+'</strong><span>'+date(x.sent_at)+'</span></div>'+
        'Límite '+price(x.entry)+' · Stop '+price(x.stop)+' · Objetivo '+price(x.target)+(x.ratio?' ('+x.ratio+' a 1)':'')+'<br>'+logResult(x)+'</div>';
    }
    logBox.innerHTML=html;
  }
  async function loadLog(force) {
    if(!force&&Date.now()-logAt<60000) return;
    logAt=Date.now();
    try {
      const r=await fetch(LOG,{cache:'no-store',signal:AbortSignal.timeout(10000)});
      if(!r.ok) throw Error();
      renderLog((await r.json()).list||[]);
    } catch {
      logAt=0;
      logBox.innerHTML='<summary>Historial de avisos</summary><p class="tl-small">No se pudo cargar el historial. Se vuelve a intentar en un momento.</p>';
    }
  }
  setInterval(()=>{if(!panel.hidden&&!document.hidden) loadLog();},120000);
  function render({current:p,frames,history,next},symbol,market,live) {
    const side=x=>market==='SPOT'?'Compra spot':x.d>0?'Long':'Short';
    const color=p.blocked||!p.entry?'tl-wait':p.d>0?'tl-up':'tl-down';
    const title=p.reason?'Esperar':p.status||'Entrada límite · '+side(p);
    const last=frames.at(-1);
    let html='<div class="tl-card"><div class="tl-row"><h2 class="'+color+'">'+title+'</h2><strong>'+symbol+' · '+(market==='SPOT'?'Spot':'Futuros')+'</strong></div>';
    html+='<div class="tl-small">Último cierre de '+last.interval+' · '+price(last.c)+' USDT · '+date(last.end)+' (Argentina)</div>';
    if(live) html+=liveLine(live,side);
    if(p.reason) html+='<p>'+p.reason+'</p>';
    else {
      const ratio=Math.abs((p.target-p.entry)/(p.entry-p.stop));
      html+='<div class="tl-metrics">'+metric(side(p)+' · límite',price(p.entry))+metric('Stop',price(p.stop),'tl-down')+metric('Objetivo',price(p.target),'tl-up')+metric('Beneficio / riesgo',ratio.toFixed(2)+' a 1')+'</div>';
      html+='<p class="tl-small">'+(p.filled?'Entrada simulada en la vela cerrada el '+date(p.filled):'Límite hasta el '+date(p.expires))+' · Objetivo por '+p.source+'. '+(p.d>0?'Venta de cierre':'Recompra de cierre')+' por objetivo, stop o giro.</p>';
    }
    html+='<div class="tl-metrics">'+frames.map(x=>metric('Impulso · '+x.interval,direction(x.bias),x.bias>0?'tl-up':x.bias<0?'tl-down':'')).join('')+metric('Volumen máximo estimado',price(p.point))+'</div>';
    html+='<div class="tl-small">Próximo cierre · '+date(next)+' (Argentina)</div></div>';
    html+='<details class="tl-extra" id="tlFrames"><summary>Indicadores al cierre</summary>';
    for(const x of frames) html+='<div class="tl-item"><strong>'+x.interval+' · '+date(x.end)+'</strong> · EMA 10 '+price(Number(x.ema10.toPrecision(7)))+' · EMA 55 '+price(Number(x.ema55.toPrecision(7)))+' · ADX '+x.prevADX.toFixed(2)+' → '+x.adx.toFixed(2)+' · Impulso '+price(Number(x.mom.toPrecision(5)))+'</div>';
    html+='</details><details class="tl-extra" id="tlHistory"><summary>Historial simulado ('+history.length+')</summary>';
    if(!history.length) html+='<p class="tl-small">Sin órdenes anteriores en la ventana disponible.</p>';
    for(const x of history) {
      html+='<div class="tl-item"><div class="tl-row"><strong>'+side(x)+' · '+date(x.at)+'</strong><strong>'+x.status+(x.exit?' · '+price(x.exit):'')+'</strong></div>'+
        'Límite '+price(x.entry)+' · Stop '+price(x.stop)+' · Objetivo '+price(x.target)+'<br>'+
        (x.filled?'Entrada simulada '+date(x.filled)+' · ':'')+'Fin '+date(x.end)+' (Argentina)</div>';
    }
    const opened=['Frames','History'].filter(k=>el(k)?.open);
    result.innerHTML=html+'</details>';
    opened.forEach(k=>el(k).open=true);
  }
  async function analyze() {
    clearTimeout(timer);
    const id=++seq;
    dirty=false;
    const raw=el('Symbol').value.trim().toUpperCase().replace(/[ /-]/g,'');
    const symbol=raw.endsWith('USDT')?raw:raw+'USDT';
    const market=el('Market').value;
    if(!/^[A-Z0-9]{1,20}USDT$/.test(symbol)||!Object.hasOwn(TradingLatino.periods,market)) {
      status.textContent='Ingresá un par USDT, por ejemplo BTC o ETHUSDT.';
      result.replaceChildren();
      return;
    }
    status.textContent='Consultando '+symbol+'…';
    try {
      let data;
      if(location.protocol==='file:') data=await latinoMarket(symbol,market);
      else {
        const response=await fetch('/api/latino?'+new URLSearchParams({symbol,market}),{cache:'no-store',signal:AbortSignal.timeout(15000)});
        if(!response.ok) throw Error();
        data=await response.json();
      }
      if(id!==seq) return;
      const view=TradingLatino.analyze(data,market);
      const row=data.minor.reduce((a,b)=>+b[0]>+a[0]?b:a);
      let pre=null;
      try{pre=TradingLatino.analyze(data,market,view.next).current;}catch{}
      render(view,symbol,market,{price:Number(row[4]),pre,close:view.next});
      status.textContent='Actualizado el '+date(Date.now())+' · Hora argentina';
      timer=setTimeout(refresh,Math.min(30000,view.next-Date.now()+1500));
    } catch {
      if(id!==seq) return;
      status.textContent='Sin señal. Revisá el par, la conexión o la disponibilidad de velas recientes en Bitget.';
      result.replaceChildren();
      timer=setTimeout(refresh,60000);
    }
  }
  function refresh(){
    clearTimeout(timer);
    if(panel.hidden||document.hidden){seq++;return;}
    loadLog();
    if(!dirty) analyze();
  }
  document.addEventListener('visibilitychange',refresh);
  form.addEventListener('input',()=>{
    seq++;dirty=true;clearTimeout(timer);result.replaceChildren();
    status.textContent='Presioná Analizar para consultar el par.';
  });
  form.addEventListener('submit',e=>{e.preventDefault();analyze();});
  // Pestañas Suelos y Resumen: se agregan acá para no tocar index.html; el contenido lo arman suelos-ui.js y resumen-ui.js.
  for(const [id,txt,tab,prev] of [['suelos','Suelos','tabSuelos','estrategias'],['resumen','Resumen','tabResumen','suelos']]){
    if(document.getElementById(tab))continue;
    const b=document.createElement('button');
    b.type='button';b.id=tab;b.textContent=txt;b.tabIndex=-1;
    b.setAttribute('role','tab');b.setAttribute('aria-controls',id);b.setAttribute('aria-selected','false');
    document.querySelector('.app-tabs').append(b);
    const s=document.createElement('section');
    s.className='band';s.id=id;s.hidden=true;
    s.setAttribute('role','tabpanel');s.setAttribute('aria-labelledby',tab);
    document.getElementById(prev).after(s);
    const js=document.createElement('script');js.src=`./${id}-ui.js`;document.body.append(js);
  }
  const tabs=Array.from(document.querySelectorAll('.app-tabs [role=tab]'));
  function selectTab() {
    const active=Math.max(0,['#alertas','#monedas','#trading-latino','#bitlobo','#canales','#estrategias','#suelos','#resumen'].indexOf(location.hash==='#latino'?'#trading-latino':location.hash));
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===active));
      tab.tabIndex=i===active?0:-1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden=i!==active;
    });
    if(!panel.hidden&&!dirty) result.replaceChildren();
    refresh();
    document.dispatchEvent(new Event('alertas-tab'));
  }
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>{
      if(tab.getAttribute('aria-selected')==='true') return;
      history.pushState(null,'',['#alertas','#monedas','#trading-latino','#bitlobo','#canales','#estrategias','#suelos','#resumen'][i]);
      selectTab();
    });
    tab.addEventListener('keydown',e=>{
      const n={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
      if(!Number.isInteger(n))return;
      e.preventDefault();
      tabs[n].focus();
      tabs[n].click();
    });
  });
  window.addEventListener('hashchange',selectTab);
  // Abierta desde un aviso: ?par=ADAUSDT&mercado=USDT-FUTURES#trading-latino analiza ese par.
  const query=new URLSearchParams(location.search), linked=query.get('par');
  if(linked&&/^[A-Z0-9]{1,20}USDT$/.test(linked)){
    el('Symbol').value=linked;
    if(Object.hasOwn(TradingLatino.periods,query.get('mercado'))) el('Market').value=query.get('mercado');
    history.replaceState(null,'',location.pathname+'#trading-latino');
  }
  selectTab();
})();
