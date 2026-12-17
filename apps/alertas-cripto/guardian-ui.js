/* El script principal comparte la URL del Worker y la suscripción push. */
function mountGuardian(apiUrl, pushSub) {
  'use strict';
  const pane = document.createElement('section');
  pane.id = 'guardian';
  pane.className = 'band';
  pane.innerHTML = `
    <details class="panel"><summary>Ángel de la guarda · Mis operaciones</summary><div class="inside">
    <p>Revisá tus posiciones y los riesgos que detecta el Guardián.</p>
    <label>Clave privada del Guardián <input data-g="key" type="password" autocomplete="off"></label>
    <button type="button" data-g="read">Cargar operaciones</button>
    <button type="button" data-g="forget">Quitar acceso de este dispositivo</button>
    <details><summary>Activar desde el celular</summary>
      <label>Código temporal <input data-g="pair-code" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
      <button type="button" data-g="pair">Activar Guardián</button>
      <p data-g="pair-status" role="status"></p>
    </details>
    <details class="panel"><summary>Importar desde Bitget</summary><div class="inside">
      <p>Usá una clave nueva de solo lectura de futuros. Primero cargá tus operaciones del Guardián.</p>
      <label>Clave API de Bitget <input data-g="bitget-key" type="password" autocomplete="off"></label>
      <label>Clave secreta de Bitget <input data-g="bitget-secret" type="password" autocomplete="off"></label>
      <label>Contraseña de la API (passphrase) <input data-g="bitget-pass" type="password" autocomplete="off"></label>
      <button type="button" data-g="bitget-import">Consultar posiciones</button>
      <p data-g="bitget-status" role="status" aria-live="polite"></p>
      <p>La consulta carga posiciones en el borrador para que las revises y guardes. Para actualizarlas, volvé a consultar. La API puede no incluir todos los stops parciales.</p>
    </div></details>
    <p>Una línea por operación. Separá los campos con punto y coma:
    <code>par; lado; entrada; tamaño; stop; liquidación; mov%; interés abierto%</code>.
    Dejá vacíos los datos opcionales. Para solo vigilar un par, poné <code>WATCH</code> como lado.</p>
    <label>Operaciones y pares a vigilar
      <textarea data-g="rows" rows="4" spellcheck="false" style="box-sizing:border-box;width:100%;max-width:100%"
      placeholder="BTCUSDT; LONG; 65000; 0,01; 64000; 60000; 1,5; 4"></textarea>
    </label>
    <button type="button" data-g="review">Revisar</button>
    <button type="button" data-g="save" disabled>Guardar y activar avisos</button>
    <p data-g="preview" style="white-space:pre-wrap"></p><p data-g="status" role="status"></p>
    <div data-g="advice" aria-live="polite"></div>
    <small>Umbrales de prueba por defecto: movimiento 1,5% e interés abierto 4% en ~5 min.
    Si cerraste la posición o cambia la liquidación, actualizala acá. El aviso no reemplaza el stop del exchange.</small></div></details>`;
  const sibling = Array.from(document.querySelectorAll('h2')).find(x=>x.textContent.trim()==='Nueva alerta');
  const group = sibling?.closest('section') ?? sibling?.parentElement;
  if (group && group !== document.body) group.before(pane);
  else document.body.append(pane);
  const at = name=>pane.querySelector('[data-g='+name+']');
  const status = msg=>{at('status').textContent=msg;at('bitget-status').textContent=msg;};
  let configRev=null, rev=null, previous=[], prepared=null;
  const compose = p=>[p.symbol,p.side.toUpperCase(),p.entry,p.size,p.stop,p.liquidation,p.move,p.oi].join('; ');
  const number = s=>{
    if (!s) return null;
    if (!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s)) throw Error('Usá números sin separador de miles.');
    const n=Number(s.replace(',','.'));
    if (!(n>0 && Number.isFinite(n))) throw Error('Usá números mayores a cero.');
    return n;
  };
  const fmt = n=>n.toLocaleString('es-AR',{maximumSignificantDigits:8});
  async function call(method,data) {
    const key=at('key').value.trim();
    if (key.length<32) throw Error('Ingresá tu clave del Guardián.');
    const options={method,cache:'no-store',headers:{Authorization:'Bearer '+key}};
    if (data) {options.body=JSON.stringify(data);options.headers['Content-Type']='application/json';}
    const r=await fetch(new URL('/guardian',apiUrl),options);
    const body=await r.json();
    if (!r.ok) throw Error(body.error||'No se pudo conectar con el Guardián.');
    return body;
  }
  const refresh = (data) => {
    pane.dataset.guardianLoaded = 'true';
    rev=data.rev; configRev=data.configRev; previous=data.positions;
    at('rows').value=previous.map(compose).join('\n');
    const lines=previous.map(p=>{
      const s=data.seen?.[p.symbol];
      return s && Date.now()-s.at<180_000
        ? p.symbol+': marca '+fmt(s.mark)+' USDT'
        : p.symbol+': sin datos recientes de Bitget';
    });
    status(lines.join(' · ') || 'No hay operaciones guardadas.');
    const advice=at('advice');
    advice.replaceChildren();
    for (const p of previous) {
      const box=document.createElement('div');
      box.className='guardian-advice';
      const title=document.createElement('strong');
      title.textContent=p.symbol+' · '+p.side.toUpperCase();
      box.append(title);
      const tips=[];
      const quote=data.seen?.[p.symbol];
      if (!quote || Date.now()-quote.at>=180_000 || quote.at>Date.now()+60_000) {
        tips.push('Sin precio de marca reciente. Actualizá y verificá los niveles en Bitget.');
      } else if (p.side!=='watch') {
        const direction=p.side==='long'?1:-1;
        for (const [level,name] of [[p.liquidation,'liquidación'],[p.stop,'stop']]) {
          if (level===null) continue;
          const distance=direction*(quote.mark-level)/quote.mark*100;
          if (distance<=0) {
            tips.push('El precio de marca alcanzó el nivel de '+name+' cargado. Revisá de inmediato el estado de la posición y las órdenes en Bitget.');
          } else if (distance <= (name==='liquidación'?2:0.5)) {
            tips.push('El precio de marca está a '+fmt(distance)+'% del '+name+' cargado. Revisá ahora la posición y tu plan de salida en Bitget.');
          } else {
            tips.push('Distancia al '+name+' cargado: '+fmt(distance)+'% del precio de marca.');
          }
        }
      }
      if (p.side!=='watch' && p.stop===null) tips.push('No cargaste un stop. Revisá tu plan de salida y los niveles en Bitget.');
      if (p.side!=='watch' && p.liquidation===null) tips.push('Falta el precio estimado de liquidación. Consultalo en Bitget y actualizá la ficha.');
      if (p.side==='watch') tips.push('Par en vigilancia. Cargá una posición si querés revisar sus niveles.');
      tips.push('La posición es manual. Confirmá que siga abierta y que sus niveles estén actualizados.');
      for (const tip of tips) {
        const line=document.createElement('p');
        line.textContent=tip;
        box.append(line);
      }
      advice.append(box);
    }
    at('save').disabled=true;
    prepared=null;
  };
  const on = (name,fn)=>at(name).addEventListener('click',async()=>{
    at(name).disabled=true;
    try {await fn();} catch(e){
      const message=e.message||'No se pudo completar.';
      status(message);
      if (name==='pair') at('pair-status').textContent=message;
    }
    finally {if (name!=='save' || prepared) at(name).disabled=false;}
  });
  at('rows').addEventListener('input',()=>{prepared=null;at('save').disabled=true;at('preview').textContent='';});
  const storageKey='alertasCripto.guardianAccess';
  function rememberAccess() {
    try {
      localStorage.setItem(storageKey,at('key').value.trim());
      return true;
    } catch { return false; }
  }
  on('read',async()=>{
    refresh(await call('GET'));
    if (!rememberAccess()) status('Operaciones cargadas. El navegador no permitió recordar el acceso.');
  });
  on('forget',async()=>{
    try { localStorage.removeItem(storageKey); } catch {}
    at('key').value='';
    at('rows').value='';
    at('advice').replaceChildren();
    pane.dataset.guardianLoaded='false';
    previous=[];prepared=null;configRev=null;rev=null;
    at('save').disabled=true;
    status('Acceso quitado de este dispositivo.');
  });
  on('pair',async()=>{
    const code=at('pair-code').value.trim().toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(code)) throw Error('Revisá el código temporal.');
    const response=await fetch(new URL('/guardian/pair',apiUrl),{
      method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})
    });
    const data=await response.json();
    if (!response.ok) throw Error(data.error||'No se pudo activar el Guardián.');
    at('key').value=data.token;
    at('pair-code').value='';
    const remembered=rememberAccess();
    refresh(await call('GET'));
    at('pair-status').textContent=remembered
      ? 'Guardián activado en este dispositivo.'
      : 'Guardián activado. El navegador no permitió recordar el acceso.';
  });
  on('bitget-import',async()=>{
    if (configRev===null) throw Error('Primero ingresá la clave del Guardián y tocá Cargar operaciones.');
    if (at('rows').value.trim()) throw Error('El borrador contiene operaciones. Revisalo antes de importar para evitar duplicados o reemplazos.');
    const key=at('key').value.trim();
    const credentials={apiKey:at('bitget-key').value.trim(),secret:at('bitget-secret').value.trim(),passphrase:at('bitget-pass').value};
    if (!credentials.apiKey || !credentials.secret || !credentials.passphrase) throw Error('Completá los tres datos de Bitget.');
    try {
      const response=await fetch(new URL('/guardian/bitget',apiUrl),{
        method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(credentials)
      });
      const data=await response.json();
      if (!response.ok) throw Error(data.error||'No se pudo consultar Bitget.');
      if (!data.positions.length) {status('Bitget no devolvió posiciones abiertas de futuros USDT.');return;}
      at('rows').value=data.positions.map(p=>[p.symbol,p.side.toUpperCase(),p.entry,p.size,p.stop??'',p.liquidation??''].join('; ')).join('\n');
      at('rows').dispatchEvent(new Event('input',{bubbles:true}));
      status('Posiciones cargadas en el borrador. Verificá los niveles, tocá Revisar y luego Guardar.');
    } finally {
      at('bitget-key').value='';at('bitget-secret').value='';at('bitget-pass').value='';
    }
  });
  on('review',async()=>{
    if (configRev===null) throw Error('Primero cargá tus operaciones.');
    const raw=at('rows').value.split('\n').map(x=>x.trim()).filter(Boolean);
    if (raw.length>12) throw Error('Máximo 12 líneas.');
    const used=new Set();
    prepared=raw.map((line,i)=>{
      const v=line.split(';').map(x=>x.trim());
      if (v.length>8) throw Error('Demasiados datos en la línea '+(i+1)+'.');
      const [sym,side,entry,size,stop,liquidation,move,oi]=v;
      const p={symbol:sym.toUpperCase().replace(/\s*\/\s*|\s*-\s*/g,''),side:(side||'').toLowerCase(),
        entry:number(entry),size:number(size),stop:number(stop),liquidation:number(liquidation),move:number(move)??1.5,oi:number(oi)??4};
      if (!/^[A-Z0-9]{1,20}USDT$/.test(p.symbol) || !['long','short','watch'].includes(p.side) ||
          (p.side==='watch' ? [p.entry,p.size,p.stop,p.liquidation].some(x=>x!==null) : p.entry===null) ||
          p.move>50 || p.oi>100 ||
          (p.liquidation!==null && (p.side==='long'?p.liquidation>=p.entry:p.liquidation<=p.entry))) throw Error('Revisá par, lado y niveles en la línea '+(i+1)+'.');
      const old=previous.find(x=>!used.has(x.id)&&compose(x)===compose(p));
      if(old) used.add(old.id);
      return {id:old?.id??crypto.randomUUID(),...p};
    });
    at('preview').textContent=prepared.length?prepared.map(compose).join('\n'):'Vas a dejar de vigilar todos los pares.';
    at('save').disabled=false;
  });
  on('save',async()=>{
    if (!prepared) return;
    if (!('Notification' in window)) throw Error('Este navegador no admite avisos.');
    if (Notification.permission==='default') await Notification.requestPermission();
    const sub=await pushSub(true);
    if(!sub) throw Error('Permití las notificaciones de la app antes de guardar.');
    refresh(await call('POST',{positions:prepared,rev,configRev,sub:sub.toJSON()}));
    at('preview').textContent='';
    status('Guardado. Cargá de nuevo para ver la última lectura del monitor.');
  });
  try {
    const stored=localStorage.getItem(storageKey);
    if (stored) {
      at('key').value=stored;
      call('GET').then(refresh).catch(()=>status('No se pudieron cargar las operaciones. Tocá Cargar operaciones para reintentar.'));
    }
  } catch {}
}
