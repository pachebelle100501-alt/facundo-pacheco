// Los niveles compartidos por varias columnas generan un solo aviso.
function nivelesXXI(tabla) {
  const niveles = new Map();
  for (const {mon, datos} of tabla.filas) {
    datos.forEach((celda, k) => {
      if (!celda) return;
      const [texto, video, , precios] = celda;
      for (const p of precios) {
        const key = mon + '-' + p;
        const fecha = tabla.videos[video][0];
        let tipo = tabla.columnas[k];
        if (mon === 'THETA' && k === 2) tipo = p === 1.3 ? 'Salida spot' : 'Salida en futuros';
        if (texto.includes('–') && k === 1) tipo += ' ' + texto;
        const previo = niveles.get(key);
        const nota = previo ? previo.n.split(' (vivo')[0] + ' y ' + tipo : tipo;
        niveles.set(key, {id:'z3-'+key, c:mon, p, n:nota+' (vivo '+fecha+')', dir:'', on:true, f:false});
      }
    });
  }
  return niveles;
}

function actualizarXXI(estado, anteriores, tabla, nuevo) {
  if (estado.v >= 3) return;
  const pendientes = nivelesXXI(tabla);
  const presentes = new Set(estado.coins.map(c => c.t));
  const conocidos = new Set(estado.seen || []);
  const sol = estado.coins.find(c => c.t === 'SOL');
  if (sol && sol.z === anteriores.coins.find(c => c.t === 'SOL').z) sol.z = '';
  for (const [t, g] of Object.entries(tabla.monedas)) {
    if (presentes.has(t) || !tabla.filas.some(r => r.mon === t && r.datos.some(d => d?.[3].length))) continue;
    estado.coins.push({t,g,b:t === 'HYPE' ? '' : t+'USDT',z:''});
    presentes.add(t);
  }
  for (const original of anteriores.al) {
    const actual = estado.al.find(a => a.id === original.id);
    const key = original.c + '-' + (original.c === 'XLM' ? 0.0947 : original.p);
    const reemplazo = pendientes.get(key);
    pendientes.delete(key);
    // Una ausencia o una edición en el dispositivo prevalece sobre la precarga.
    if (!actual || actual.v || actual.c !== original.c || actual.p !== original.p ||
        actual.n !== original.n || !actual.on || actual.f) continue;
    if (!reemplazo) {
      if (nuevo) estado.al = estado.al.filter(a => a !== actual);
      else {
        actual.on = false;
        actual.n += ' · revisar transcripción';
      }
    } else if (actual.p !== reemplazo.p) {
      if (estado.al.some(a => a.c === reemplazo.c && a.p === reemplazo.p)) {
        estado.al = estado.al.filter(a => a !== actual);
      } else Object.assign(actual, reemplazo);
      conocidos.add(reemplazo.id);
    } else actual.n = reemplazo.n;
  }
  for (const alerta of pendientes.values()) {
    if (conocidos.has(alerta.id) || !presentes.has(alerta.c)) continue;
    conocidos.add(alerta.id);
    if (!estado.al.some(a => a.c === alerta.c && a.p === alerta.p)) estado.al.push(alerta);
  }
  estado.seen = [...conocidos];
  estado.v = 3;
}

function montarXXI(tabla, estado, esc) {
  const el = id => document.getElementById(id);
  const buscar = el('xxiBuscar'), filtro = el('xxiFiltro'), cuerpo = el('xxiFilas');
  const enlace = (n, t, texto = '') => {
    const [fecha, id] = tabla.videos[n];
    const segundos = t.split(':').reduce((total, valor) => total*60 + Number(valor), 0);
    const href = 'https://www.youtube.com/watch?v='+id+'&t='+Math.max(0,segundos-4)+'s';
    return '<a target="_blank" rel="noopener noreferrer" href="'+href+'">'+
      (texto ? texto+' · ' : '')+fecha+' · '+esc(t)+'</a>';
  };
  const conFuentes = texto => esc(texto).replace(/\[([^\]|]+)\|(\d+)\|([\d:]+)\]/g,
    (_, etiqueta, n, t) => enlace(n,t,etiqueta));
  const tipos = {cambio:'Cambio', duda:'Revisar', hist:'Histórico'};
  el('xxiCabecera').innerHTML = ['Moneda', ...tabla.columnas, 'Cambios y contexto']
    .map(t => '<th scope="col">'+esc(t)+'</th>').join('');
  el('xxiHistoria').innerHTML = tabla.historial.map(([mon, precios, detalle]) =>
    '<p><b>'+esc(mon)+'</b> · '+conFuentes(precios)+' '+esc(detalle)+'</p>').join('');
  function mostrar(reiniciar = true) {
    const q = buscar.value.trim().toUpperCase(), tipo = filtro.value;
    const filas = tabla.filas.filter(r => {
      const precios = r.datos.filter(Boolean).map(c => c[0]);
      return (!tipo || tipo === r.estado || tipo === (precios.length ? 'con':'sin')) &&
        (r.mon.includes(q) || precios.some(p => p.toUpperCase().includes(q)));
    });
    el('xxiTotal').textContent = filas.length+' de '+tabla.filas.length;
    cuerpo.innerHTML = filas.map(({mon, ref, datos, estado:marca, cambio}) => {
      const cantidad = estado.al.filter(a => a.c === mon).length;
      const ver = cantidad ? '<button data-ver="'+esc(mon)+'">Ver alertas ('+cantidad+')</button>' : '';
      const info = marca ? '<small>'+tipos[marca]+'</small>' : '';
      const celdas = datos.map((d,k) => '<td data-nombre="'+esc(tabla.columnas[k])+'">'+
        (d ? '<b>'+esc(d[0])+'</b>'+enlace(d[1],d[2]) : '<span class="sin">sin precio</span>')+'</td>').join('');
      return '<tr><th scope="row">'+ver+'<div>'+esc(mon)+'</div>'+enlace(...ref.split(' '))+info+
        '</th>'+celdas+'<td>'+conFuentes(cambio)+'</td></tr>';
    }).join('') || '<tr><td colspan="7">No hay coincidencias.</td></tr>';
    if (reiniciar) cuerpo.closest('.tabla').scrollTop = 0;
  }
  buscar.oninput = filtro.onchange = mostrar;
  el('xxi').querySelector('details').ontoggle = mostrar;
  cuerpo.onclick = e => {
    const mon = e.target.closest('button')?.dataset.ver;
    if (!mon) return;
    const panel = [...el('coins').children].find(c => c.dataset.coin === mon);
    if (!panel) return mostrar();
    el('precios').open = panel.open = true;
    panel.scrollIntoView({block:'start'});
  };
  return () => { if (el('xxi').querySelector('details').open) mostrar(false); };
}

// Zonas de vigilancia sugeridas por Claude el 16/12. Se suman una sola vez,
// sin tocar las alertas existentes; si borrás una, no vuelve a aparecer.
(function sumarZonasClaude() {
  const KEY = 'alertasCripto.v1';
  const monedas = [['AAVE','aave'],['ALGO','algorand'],['XMR','monero'],['TRX','tron'],['NEAR','near']];
  const zonas = [
    ['BTC', 41000, 'Entrada 38.000–41.000'], ['BTC', 35000, 'Invalidación: cierre semanal bajo 35.000'],
    ['HYPE', 58, 'Entrada 56–58'], ['HYPE', 52, 'Invalidación: cierre semanal bajo 52'],
    ['AAVE', 77, 'Entrada 72–77'], ['AAVE', 60, 'Invalidación: bajo 60'],
    ['ALGO', 0.088, 'Entrada 0,085–0,088'], ['ALGO', 0.077, 'Invalidación: bajo 0,077'],
    ['LTC', 38, 'Entrada 36–38'], ['LTC', 32, 'Invalidación: bajo 32'],
    ['XMR', 330, 'Entrada 310–330'], ['XMR', 280, 'Invalidación: bajo 280'],
    ['TRX', 0.27, 'Entrada 0,255–0,27'], ['TRX', 0.25, 'Invalidación: bajo 0,25'],
    ['ETH', 1250, 'Entrada 1.170–1.250'], ['ETH', 1100, 'Invalidación: cierre semanal bajo 1.100'],
    ['NEAR', 2, 'Entrada 1,90–2,00'], ['NEAR', 1.59, 'Invalidación: bajo 1,59'],
    ['BNB', 430, 'Entrada 410–430'], ['BNB', 390, 'Invalidación: cierre semanal bajo 390']
  ];
  let estado;
  try { estado = JSON.parse(localStorage.getItem(KEY)); } catch (e) { return; }
  if (!estado || !Array.isArray(estado.coins) || !Array.isArray(estado.al)) return;
  const vistos = new Set(estado.seen || []);
  let cambio = false;
  for (const [t, g] of monedas) {
    if (estado.coins.some(c => c.t === t)) continue;
    estado.coins.push({t, g, b: t + 'USDT', z: ''});
    cambio = true;
  }
  for (const [c, p, n] of zonas) {
    const id = 'c1-' + c + '-' + p;
    if (vistos.has(id)) continue;
    vistos.add(id);
    cambio = true;
    if (!estado.al.some(a => a.c === c && a.p === p)) {
      estado.al.push({id, c, p, n: n + ' (Claude 16/12)', dir: '', on: true, f: false});
    }
  }
  if (!cambio) return;
  estado.seen = [...vistos];
  try { localStorage.setItem(KEY, JSON.stringify(estado)); } catch (e) {}
})();
