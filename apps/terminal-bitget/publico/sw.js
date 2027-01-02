// Avisos de la terminal con la app cerrada: TP1, llegada a la entrada, entrada vencida, salida por giro y compras en semáforo verde.
// Antes de tocar algo se comprueba en Bitget, y solo se toca lo que tenga prendido el automático.
import { publicar } from './enlace.js';
import { crearFirmante } from './firma.js';
import * as G from './gestion-regla.js';
import * as T from './latino-regla.js';
import * as L from './logica.js';
import { horaBitget, mercado } from './mercado.js';
import * as P from './parciales.js';
import { cambiarEntradas, cambiarLatinas, cambiarPlanes, guardarAvisado, guardarRegistro, leerAvisado, leerEntradas, leerLatinas, leerPermiso, leerPlanes, leerRegistro, tomarVerde } from './permiso.js';
import { leerRiesgo } from './riesgo.js';
import * as V from './verde-regla.js';

const SERVIDOR = 'https://alertas-cripto.pachebelle100501.workers.dev/';

const INTENTOS = 5;
const PAUSA_MS = 5000;
const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));
const precio = (n) => Number(n).toLocaleString('es-AR', { maximumSignificantDigits: 7 });

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const mostrar = (symbol, title, body, extra = {}) => self.registration.showNotification(title, {
  body, tag: `be-${symbol}`, renotify: true, requireInteraction: true, vibrate: [400, 150, 400, 150, 400], data: { url: `/#be=${symbol}` }, ...extra });

async function pedir(con, metodo, camino, datos = {}) {
  const ruta = metodo === 'GET' ? L.ruta(camino, datos) : camino;
  const cuerpo = metodo === 'GET' ? '' : JSON.stringify(datos);
  const ts = String(horaBitget());
  const firma = await con.firmar({ ts, metodo, ruta, cuerpo });
  try {
    const r = await fetch('/api/bitget', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ metodo, ruta, cuerpo, ts, clave: con.clave, firma, frase: con.frase, demo: con.demo }) });
    return L.interpretar(await r.json());
  } catch { return { tipo: 'duda' }; }
}
async function lista(con, camino) {
  const r = await pedir(con, 'GET', camino, { category: L.CATEGORIA });
  if (r.tipo !== 'ok') throw new Error(r.mensaje || 'Bitget no respondió');
  return L.leerLista(r.datos);
}
/** El permiso para firmar, si está prendido para ese modo. null: se hace a mano. */
async function permisoPara(modo) {
  const con = await leerPermiso().catch(() => null);
  return con?.modos[modo] ? { ...con, firmar: crearFirmante(con.llave) } : null;
}
async function leerCuenta(con) {
  const [posiciones, estrategias] = await Promise.all([lista(con, '/api/v3/position/current-position'), lista(con, '/api/v3/trade/unfilled-strategy-orders')]);
  return { posiciones: posiciones.filter((x) => Number(x.total) > 0), estrategias };
}

async function alTocar(symbol) {
  const nombre = symbol.slice(0, -4);
  const aMano = (motivo) => mostrar(symbol, `${nombre} tocó el TP1`, `${motivo ? `${motivo} ` : ''}Tocá para pasar el stop a break even.`);
  const con = await permisoPara('be');
  if (!con) return aMano('');
  await mostrar(symbol, `${nombre} tocó el TP1`, 'Pasando el stop a tu entrada…', { renotify: false });
  try {
    await mercado('tickers', { symbol }); // ajusta el reloj antes de firmar
    let tocadas = [];
    for (let i = 0; i < INTENTOS && !tocadas.length; i++) {
      if (i) await esperar(PAUSA_MS);
      const cuenta = await leerCuenta(con);
      const mias = cuenta.posiciones.filter((x) => x.symbol === symbol);
      if (!mias.length) return mostrar(symbol, `${nombre}: la operación ya está cerrada`, 'No hay ningún stop para mover.');
      const registro = G.avanzarBe(await leerRegistro(), { ...cuenta, ahora: Date.now() });
      const estados = mias.map((x) => registro[G.claveDe(x)].estado);
      if (estados.includes('hecho') && !estados.includes('tocado')) return mostrar(symbol, `${nombre}: el stop ya está en break even`, 'No hace falta hacer nada.');
      tocadas = mias.filter((x) => registro[G.claveDe(x)].estado === 'tocado').map((x) => ({ x, ...cuenta }));
      if (tocadas.length) await guardarRegistro(registro);
    }
    if (!tocadas.length) return aMano('El precio llegó, pero Bitget todavía no muestra el TP1 ejecutado, así que no moví nada.');
    const ajustes = await pedir(con, 'GET', '/api/v3/account/settings');
    if (ajustes.tipo !== 'ok') throw new Error('no pude leer tu cuenta');
    const [contrato] = await mercado('instruments', { symbol });
    for (const { x, estrategias } of tocadas) {
      for (const { camino, datos } of G.armarBe({ x, estrategias, contrato, holdMode: ajustes.datos.holdMode, nuevoId: L.nuevoClientOid })) {
        const r = await pedir(con, 'POST', camino, datos);
        if (r.tipo === 'rechazo') throw new Error(r.mensaje);
      }
    }
    // Se da por hecho recién cuando Bitget lo muestra.
    for (let i = 0; i < 3; i++) {
      const cuenta = await leerCuenta(con);
      const quedan = tocadas.filter(({ x }) => cuenta.posiciones.some((y) => G.claveDe(y) === G.claveDe(x) && !G.protegida(y, cuenta.estrategias)));
      if (!quedan.length) return mostrar(symbol, `${nombre}: stop en break even`, `Tocó el TP1 y el stop pasó a tu entrada, ${precio(G.precioBe(tocadas[0].x, contrato))}.`);
      await esperar(2000);
    }
    return aMano('Mandé el cambio, pero Bitget no lo muestra. Revisalo.');
  } catch (error) { return aMano(`No pude mover el stop solo: ${error.message}.`); }
}

/** Venció una entrada. Con el automático prendido la cancela y comprueba que ya no esté; si no, pide hacerlo a mano. */
async function alVencer(symbol) {
  const nombre = symbol.slice(0, -4);
  const decir = (title, body) => mostrar(symbol, title, body, { tag: `vence-${symbol}`, data: { url: `/#vence=${symbol}` } });
  const aMano = (motivo = '') => decir(`${nombre}: la entrada venció`, `${motivo}Tocá y desbloqueá la terminal para darla de baja.`);
  const todas = await leerEntradas().catch(() => []);
  const mias = todas.filter((e) => e.symbol === symbol && e.vence && e.vence <= Date.now() + 60000);
  if (mias.length && mias.every((e) => e.baja)) return decir(`${nombre}: la entrada venció`, 'Ya está dada de baja.');
  // Lo que abrió sola también lo da de baja sola.
  const con = await permisoPara('baja') || (mias.length && mias.every((e) => e.auto) && await permisoPara('verde')) || (mias.length && mias.every((e) => e.latino) && await permisoPara('latino'));
  if (!con || !mias.length) return aMano();
  try {
    await mercado('tickers', { symbol }); // ajusta el reloj antes de firmar
    const buscar = async () => G.vencidas(mias, await lista(con, '/api/v3/trade/unfilled-orders'), { demo: con.demo, ahora: Infinity });
    let motivo = '';
    const quedan = await buscar();
    for (const { orden } of quedan) {
      const r = await pedir(con, 'POST', '/api/v3/trade/cancel-order', { category: L.CATEGORIA, orderId: orden.orderId });
      if (r.tipo === 'rechazo') motivo = `${r.mensaje}. `;
    }
    for (let i = 0; quedan.length && (await buscar()).length; i++) {
      if (i === 2) return aMano(`No pude darla de baja sola. ${motivo}`);
      await esperar(2000);
    }
    await cambiarEntradas((lista) => lista.map((e) => (mias.some((m) => m.clientOid === e.clientOid) ? { ...e, baja: true } : e)));
    const abierta = (await lista(con, '/api/v3/position/current-position')).some((x) => Number(x.total) > 0 && mias.some((e) => G.claveDe(e) === G.claveDe(x)));
    if (abierta) return decir(`${nombre}: la entrada venció`, 'No queda ninguna orden esperando, pero hay una posición abierta. Revisala.');
    return decir(`${nombre}: entrada vencida`, quedan.length ? 'No entró a tiempo y la di de baja.' : 'Ya no estaba esperando en Bitget.');
  } catch (error) { return aMano(`No pude darla de baja sola: ${error.message}. `); }
}

/** Pone los TP parciales de lo que abrió sola. Devuelve lo que falta: null si no queda nada por hacer. */
async function ponerTp(con, symbol, vueltas) {
  let mal = null;
  for (let i = 0; i < vueltas; i++) {
    if (i) await esperar(PAUSA_MS);
    const mios = (await leerPlanes()).filter((q) => q.symbol === symbol && !q.fin && Boolean(q.demo) === Boolean(con.demo));
    if (!mios.length) return mal;
    const ajustes = await pedir(con, 'GET', '/api/v3/account/settings');
    if (ajustes.tipo !== 'ok') continue;
    for (const guardado of mios) {
      const cambiarlo = (f) => cambiarPlanes((lista) => lista.map((q) => (q.clientOid === guardado.clientOid ? f(q) : q)));
      const r = await pedir(con, 'GET', '/api/v3/trade/order-info', { clientOid: guardado.clientOid });
      if (r.tipo === 'duda') continue;
      const { plan, poner } = P.avanzar(guardado, { ...await leerCuenta(con), holdMode: ajustes.datos.holdMode, orden: r.tipo === 'ok' ? r.datos : null, ahora: Date.now() });
      if (!plan) { await cambiarlo((q) => ({ ...q, fin: true })); continue; }
      let nuevo = plan;
      for (const { i: n, orden } of poner) {
        const x = await pedir(con, 'POST', '/api/v3/trade/place-strategy-order', orden);
        if (x.tipo === 'ok') nuevo = P.conPuesto(nuevo, n);
        if (x.tipo === 'rechazo') {
          // Con la app abierta pudo haberlo puesto ella un instante antes.
          const esta = (await leerCuenta(con)).estrategias.some((e) => e.clientOid === orden.clientOid);
          nuevo = esta ? P.conPuesto(nuevo, n) : P.conFalla(nuevo, n, x.mensaje);
        }
      }
      mal = Object.values(nuevo.fallas)[0] || null;
      await cambiarlo((q) => ({ ...nuevo, ...(q.pasado ? { pasado: true } : {}) }));
      // Con los TP a la vista queda anotado cuál es el TP1, para el break even.
      if (poner.length) await guardarRegistro(G.avanzarBe(await leerRegistro(), { ...await leerCuenta(con), planes: [nuevo], ahora: Date.now() }));
      if (mal) return mal;
    }
  }
  return (await leerPlanes()).some((q) => q.symbol === symbol && !q.fin) ? 'todavía no veo la orden completa' : null;
}

/** Suma la orden nueva a lo que mira el servidor de avisos: llegada a la entrada, TP1, vencimiento y giro. Sin tamaño ni plata. */
async function seguir(senal, orden, creada) {
  const [sub, antes] = await Promise.all([self.registration.pushManager.getSubscription(), leerAvisado()]);
  if (!sub) return;
  const s = senal.symbol.slice(0, -4);
  const op = { id: `term:${s}:long:o${String(orden.orderId).slice(-12)}`, s, src: 'salto', mk: 'USDT-FUTURES', d: 1, ent: senal.entrada, stop: senal.stop, tp: senal.objetivos.slice(0, 3), t: creada, seg: creada, exp: senal.vence };
  const lista = antes?.seguir || [];
  const pide = lista.filter((x) => x.id === V.ID_AVISO);
  const nuevo = { seguir: [...pide, op, ...lista.filter((x) => x.id !== V.ID_AVISO && x.id !== op.id)].slice(0, 12), monedas: [...(antes?.monedas || []).filter((x) => x.sym !== s), { sym: s, pos: 1 }] };
  const r = await fetch(SERVIDOR, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ action: 'sync', sub: sub.toJSON(), coins: [], alerts: [], rsi: false, channels: { saltos: false, tlSalida: true, fibo: false, ...nuevo } }) });
  if (!r.ok) throw new Error('El servidor de avisos no respondió');
  await guardarAvisado(nuevo);
}

let turno = Promise.resolve(); // de a una: la segunda tiene que ver la primera en la cuenta
/** Compra en semáforo verde. Con el automático prendido abre la orden con las reglas de verde-regla.js; si algo no cierra, no abre y dice por qué. */
async function alVerde(d) {
  const senal = V.leerAviso(d.url);
  if (!senal) return callado(d);
  const { symbol } = senal;
  const nombre = symbol.slice(0, -4);
  const decir = (title, body, extra) => mostrar(symbol, title, body, { tag: `verde-${senal.clientOid}`, data: { url: `/#${d.url.split('#')[1]}` }, ...extra });
  const enCuenta = { data: { url: `/#entro=${symbol}` } };
  const con = await permisoPara('verde');
  if (!con) return decir(`${nombre}: compra en verde`, `Entrada ${precio(senal.entrada)}, stop ${precio(senal.stop)}. Tocá para verla.`);
  if (!await tomarVerde(senal.clientOid)) return decir(`${nombre}: compra en verde`, 'Esta señal ya la procesé.', { ...enCuenta, silent: true, vibrate: undefined, renotify: false });
  let mandada = false;
  try {
    const leer = async () => {
      const [t] = await mercado('tickers', { symbol }); // también ajusta el reloj antes de firmar
      const [contrato] = await mercado('instruments', { symbol });
      const tramos = await mercado('position-tier', { symbol });
      const [activos, ajustes, abierto, ordenes] = await Promise.all([pedir(con, 'GET', '/api/v3/account/assets'), pedir(con, 'GET', '/api/v3/account/settings'), leerCuenta(con), lista(con, '/api/v3/trade/unfilled-orders')]);
      if (activos.tipo !== 'ok' || ajustes.tipo !== 'ok') throw new Error('no pude leer tu cuenta');
      return { t, contrato, tramos, activos, ajustes, abierto, ordenes };
    };
    // Recién despierto, el celular puede tardar en tener internet. Leer se puede repetir; mandar, no.
    const { t, contrato, tramos, activos, ajustes, abierto, ordenes } = await leer().catch(() => esperar(PAUSA_MS).then(leer)).catch(() => esperar(PAUSA_MS * 2).then(leer));
    const cuenta = { ...abierto, ordenes, holdMode: ajustes.datos.holdMode, patrimonio: Number(activos.datos.usdtEquity || activos.datos.accountEquity) };
    const { orden, partes, apalancar, resumen, juntos } = V.decidir({ senal, cuenta, riesgo: leerRiesgo(activos.datos), contrato, tramos, precioActual: Number(t?.lastPrice), ahora: Date.now() });

    const a = await pedir(con, 'POST', '/api/v3/account/set-leverage', apalancar);
    if (a.tipo !== 'ok') throw new Error(`no pude fijar el apalancamiento. ${a.mensaje || 'Sin respuesta clara'}`);
    const creada = Date.now();
    const plan = P.crearPlan({ orden, partes, posSide: senal.posSide, contrato, demo: con.demo, ahora: Date.now() });
    // Se anota antes de mandarla: si el celular corta en el medio, la terminal igual sabe qué es y cuándo vence.
    await cambiarEntradas((l) => [...l, { clientOid: orden.clientOid, symbol, posSide: senal.posSide, vence: senal.vence, demo: con.demo, creada, auto: true }]);
    if (plan) await cambiarPlanes((l) => [...l, plan]);
    mandada = true;
    const r = await pedir(con, 'POST', '/api/v3/trade/place-order', orden);
    if (r.tipo === 'rechazo') {
      await cambiarEntradas((l) => l.filter((e) => e.clientOid !== orden.clientOid));
      await cambiarPlanes((l) => l.filter((q) => q.clientOid !== orden.clientOid));
      mandada = false;
      throw new Error(r.mensaje);
    }
    // Se da por hecha recién cuando Bitget la muestra. Nunca se manda dos veces.
    let vista = null;
    for (let i = 0; i < 4 && !vista; i++) {
      if (i) await esperar(2000);
      const o = await pedir(con, 'GET', '/api/v3/trade/order-info', { clientOid: orden.clientOid });
      if (o.tipo === 'ok') vista = o.datos;
    }
    if (!vista) return decir(`${nombre}: revisá la orden automática`, 'La mandé, pero Bitget no la muestra. No la repito: miralo en la terminal.', enCuenta);
    const sinAviso = await seguir(senal, vista, creada).then(() => '', () => ' No pude activar sus avisos: abrí la terminal un momento.');
    const entro = vista.orderStatus === 'filled';
    const falta = entro ? await ponerTp(con, symbol, 3) : null;
    return decir(`${nombre}: ${entro ? 'compra automática abierta' : 'orden automática puesta'}`,
      `Entrada ${precio(resumen.entrada)}, stop ${precio(orden.stopLoss)}, ${apalancar.leverage}x cruzado. Si salta el stop perdés ${precio(resumen.perdida)} USDT; todos tus stops juntos, ${Math.round(juntos * 10) / 10} %.${falta ? ` Faltan TP: ${falta}.` : ''}${sinAviso}`.replace(/(\d)\.(\d %)/, '$1,$2'), enCuenta);
  } catch (error) {
    if (mandada) return decir(`${nombre}: revisá la orden automática`, `Se cortó después de mandarla (${error.message}). No la repito: miralo en la terminal.`, enCuenta);
    return decir(`${nombre}: compra en verde, no la abrí`, `Motivo: ${error.message}. Tocá para verla.`);
  }
}

/** Llegó a la entrada. Si la abrió sola, le pone los TP que faltan. */
async function alEntrar(symbol, titulo) {
  const decir = (title, body) => mostrar(symbol, title, body, { tag: `entrada-${symbol.slice(0, -4)}`, data: { url: `/#entro=${symbol}` } });
  const propia = (await leerEntradas().catch(() => [])).some((x) => x.symbol === symbol && x.auto && !x.baja);
  const con = propia && await permisoPara('verde');
  if (!con) return decir(titulo, 'Abrí la terminal para confirmar que entró y poner los TP que falten.');
  try {
    await mercado('tickers', { symbol });
    const falta = await ponerTp(con, symbol, 6);
    return decir(titulo, falta ? `Faltan TP: ${falta}. Abrí la terminal para ponerlos.` : 'La compra automática entró y los TP están puestos.');
  } catch (error) { return decir(titulo, `No pude poner los TP: ${error.message}. Abrí la terminal.`); }
}

/** El modelo de Trading Latino salió: cierra a mercado la operación abierta desde esa señal. null si no le toca a ella. */
async function cerrarLatina(d) {
  const giro = T.leerGiro(d);
  const con = giro && await permisoPara('latino');
  if (!con) return null;
  const mias = T.latinasDe(await leerLatinas(), { ...giro, demo: con.demo });
  if (!mias.length) return null;
  const { symbol, posSide } = giro;
  const nombre = symbol.slice(0, -4);
  const decir = (title, body, que = 'entro') => mostrar(symbol, title, body, { tag: `giro-${symbol}`, data: { url: `/#${que}=${symbol}` } });
  const aMano = (motivo) => decir(`${nombre}: Trading Latino salió, cerrala vos`, `${motivo} Tocá para decidir.`, 'giro');
  const buscar = async () => (await leerCuenta(con)).posiciones.find((x) => x.symbol === symbol && x.posSide === posSide);
  const reintentar = (f) => f().catch(() => esperar(PAUSA_MS).then(f)).catch(() => esperar(PAUSA_MS * 2).then(f)); // solo para leer
  let mandada = false;
  try {
    const x = await reintentar(async () => { await mercado('tickers', { symbol }); return buscar(); }); // también ajusta el reloj antes de firmar
    if (!x) return callado(d); // todavía no entró, o ya cerró por el stop o el TP
    let orden = null;
    for (const e of mias) {
      const r = await pedir(con, 'GET', '/api/v3/trade/order-info', { clientOid: e.clientOid });
      if (r.tipo === 'ok' && T.esDeLaOrden(x, r.datos)) orden = r.datos;
    }
    if (!orden) return aMano(`Tu ${posSide} no coincide con la orden de la señal (la cambiaste o le sumaste a mano), así que no la toqué.`);
    const ajustes = await pedir(con, 'GET', '/api/v3/account/settings');
    if (ajustes.tipo !== 'ok') throw new Error('no pude leer tu cuenta');
    mandada = true;
    const r = await pedir(con, 'POST', '/api/v3/trade/place-order', L.armarCierre(x, ajustes.datos.holdMode, L.nuevoClientOid()));
    // Lo que vale es lo que muestra Bitget: con la terminal abierta pudo haberse cerrado un instante antes.
    for (let i = 0; i < 4; i++) {
      if (i) await esperar(2000);
      if (!await buscar()) {
        await cambiarLatinas((l) => l.filter((e) => !mias.some((m) => m.clientOid === e.clientOid)));
        const pnl = Number(x.unrealisedPnl);
        return decir(`${nombre}: cerrada, Trading Latino salió`, `Cerré tu ${posSide} a mercado cerca de ${precio(x.markPrice)}.${Number.isFinite(pnl) ? ` Resultado aproximado: ${pnl > 0 ? '+' : ''}${pnl.toLocaleString('es-AR', { maximumFractionDigits: 2 })} USDT, sin comisiones.` : ''}`);
      }
      if (r.tipo === 'rechazo') return aMano(`No pude cerrarla sola: ${r.mensaje}.`);
    }
    return aMano('Mandé el cierre, pero Bitget todavía la muestra abierta. Revisala antes de repetir.');
  } catch (error) { return aMano(mandada ? `Mandé el cierre y se cortó (${error.message}). Revisala antes de repetir.` : `No pude cerrarla sola: ${error.message}.`); }
}

/** Salida por giro. Si la entrada nunca llegó a abrirse y ya se dio de baja, no molesta. */
async function alGirar(symbol, d) {
  const hecho = await cerrarLatina(d).catch(() => null);
  if (hecho !== null) return hecho;
  const [registro, entradas] = await Promise.all([leerRegistro().catch(() => ({})), leerEntradas().catch(() => [])]);
  const mias = entradas.filter((e) => e.symbol === symbol);
  const abierta = Object.keys(registro).some((k) => k.startsWith(`${symbol}|`));
  if (!abierta && mias.length && mias.every((e) => e.baja)) return callado(d);
  return mostrar(symbol, d.title, `${d.body || ''} Tocá para mover el stop a break even, cerrar o cambiar los TP.`.trim(), { tag: `giro-${symbol}`, data: { url: `/#giro=${symbol}` } });
}
const callado = (d) => self.registration.showNotification(d.title || 'Terminal', { body: d.body || '', tag: 'otros', silent: true, data: { url: '/' } });

/** Después de cada aviso, si hay permiso para leer la cuenta, le deja a la app de alertas cómo quedaron las posiciones. */
async function enlazar() {
  const con = await leerPermiso();
  if (!con || con.demo) return;
  await mercado('tickers', { symbol: 'BTCUSDT' }); // ajusta el reloj antes de firmar
  const hora = Date.now();
  const cuenta = await leerCuenta({ ...con, firmar: crearFirmante(con.llave) });
  await publicar(G.paraEnlace(cuenta, await leerPlanes()), { hora, avisos: true });
}
self.addEventListener('push', (e) => {
  const esperarA = (tarea) => e.waitUntil(tarea.finally(() => enlazar().catch(() => {})));
  let d = {};
  try { d = e.data.json(); } catch { /* aviso vacío */ }
  const [, moneda, resto = ''] = /^([A-Z0-9]{1,20}): (.*)$/.exec(d.title || '') || [];
  if (moneda && /^objetivo 1\b/.test(resto)) return esperarA(alTocar(`${moneda}USDT`));
  if (moneda && resto === 'la entrada venció') return esperarA(alVencer(`${moneda}USDT`));
  if (moneda && resto === 'llegó a la entrada') {
    return esperarA(alEntrar(`${moneda}USDT`, d.title));
  }
  if (moneda && resto === 'compra en verde') {
    turno = turno.then(() => alVerde(d)).catch(() => {});
    return esperarA(turno);
  }
  const [, girada] = /^Trading Latino · (?:salida por giro|señal (?:long|short)) en ([A-Z0-9]{1,20})$/.exec(d.title || '') || [];
  if (girada) return esperarA(alGirar(`${girada}USDT`, d));
  // Lo demás es de la app de alertas, que ya avisa por su cuenta: acá va callado y uno pisa al otro.
  return esperarA(callado(d));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (ventanas) => {
    const v = ventanas[0];
    if (v) { try { const n = await v.navigate(url); if (n) return n.focus(); } catch { /* se abre otra */ } }
    return self.clients.openWindow(url);
  }));
});
