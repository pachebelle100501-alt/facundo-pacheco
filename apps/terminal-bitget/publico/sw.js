// Avisos de la terminal con la app cerrada: TP1, llegada a la entrada, entrada vencida y salida por giro.
// Antes de tocar algo se comprueba en Bitget, y solo se toca lo que tenga prendido el automático.
import { crearFirmante } from './firma.js';
import * as G from './gestion-regla.js';
import * as L from './logica.js';
import { horaBitget, mercado } from './mercado.js';
import { guardarEntradas, guardarRegistro, leerEntradas, leerPermiso, leerRegistro } from './permiso.js';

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
  const con = await permisoPara('baja');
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
    await guardarEntradas(todas.map((e) => (mias.includes(e) ? { ...e, baja: true } : e)));
    const abierta = (await lista(con, '/api/v3/position/current-position')).some((x) => Number(x.total) > 0 && mias.some((e) => G.claveDe(e) === G.claveDe(x)));
    if (abierta) return decir(`${nombre}: la entrada venció`, 'No queda ninguna orden esperando, pero hay una posición abierta. Revisala.');
    return decir(`${nombre}: entrada vencida`, quedan.length ? 'No entró a tiempo y la di de baja.' : 'Ya no estaba esperando en Bitget.');
  } catch (error) { return aMano(`No pude darla de baja sola: ${error.message}. `); }
}

/** Salida por giro. Si la entrada nunca llegó a abrirse y ya se dio de baja, no molesta. */
async function alGirar(symbol, d) {
  const [registro, entradas] = await Promise.all([leerRegistro().catch(() => ({})), leerEntradas().catch(() => [])]);
  const mias = entradas.filter((e) => e.symbol === symbol);
  const abierta = Object.keys(registro).some((k) => k.startsWith(`${symbol}|`));
  if (!abierta && mias.length && mias.every((e) => e.baja)) return callado(d);
  return mostrar(symbol, d.title, `${d.body || ''} Tocá para mover el stop a break even, cerrar o cambiar los TP.`.trim(), { tag: `giro-${symbol}`, data: { url: `/#giro=${symbol}` } });
}
const callado = (d) => self.registration.showNotification(d.title || 'Terminal', { body: d.body || '', tag: 'otros', silent: true, data: { url: '/' } });

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* aviso vacío */ }
  const [, moneda, resto = ''] = /^([A-Z0-9]{1,20}): (.*)$/.exec(d.title || '') || [];
  if (moneda && /^objetivo 1\b/.test(resto)) return e.waitUntil(alTocar(`${moneda}USDT`));
  if (moneda && resto === 'la entrada venció') return e.waitUntil(alVencer(`${moneda}USDT`));
  if (moneda && resto === 'llegó a la entrada') {
    return e.waitUntil(mostrar(`${moneda}USDT`, d.title, 'Abrí la terminal para confirmar que entró y poner los TP que falten.', { tag: `entrada-${moneda}`, data: { url: `/#entro=${moneda}USDT` } }));
  }
  const [, girada] = /^Trading Latino · (?:salida por giro|señal (?:long|short)) en ([A-Z0-9]{1,20})$/.exec(d.title || '') || [];
  if (girada) return e.waitUntil(alGirar(`${girada}USDT`, d));
  // Lo demás es de la app de alertas, que ya avisa por su cuenta: acá va callado y uno pisa al otro.
  return e.waitUntil(callado(d));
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
