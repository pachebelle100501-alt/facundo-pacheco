// Avisos de la terminal con la app cerrada. El servidor avisa que el precio llegó al TP1; acá se comprueba en Bitget que se haya
// ejecutado y, solo si está prendido el modo automático, se pasa el stop a la entrada.
import { crearFirmante } from './firma.js';
import * as G from './gestion-regla.js';
import * as L from './logica.js';
import { horaBitget, mercado } from './mercado.js';
import { guardarRegistro, leerPermiso, leerRegistro } from './permiso.js';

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
async function leerCuenta(con) {
  const category = L.CATEGORIA;
  const [posiciones, estrategias] = await Promise.all([['/api/v3/position/current-position'], ['/api/v3/trade/unfilled-strategy-orders']].map(async ([camino]) => {
    const r = await pedir(con, 'GET', camino, { category });
    if (r.tipo !== 'ok') throw new Error(r.mensaje || 'Bitget no respondió');
    return L.leerLista(r.datos);
  }));
  return { posiciones: posiciones.filter((x) => Number(x.total) > 0), estrategias };
}

async function alTocar(symbol) {
  const nombre = symbol.slice(0, -4);
  const aMano = (motivo) => mostrar(symbol, `${nombre} tocó el TP1`, `${motivo ? `${motivo} ` : ''}Tocá para pasar el stop a break even.`);
  let con = null;
  try { con = await leerPermiso(); } catch { /* sin permiso guardado: se confirma a mano */ }
  if (!con) return aMano('');
  await mostrar(symbol, `${nombre} tocó el TP1`, 'Pasando el stop a tu entrada…', { renotify: false });
  try {
    con.firmar = crearFirmante(con.llave);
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

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* aviso vacío */ }
  const [, moneda, resto = ''] = /^([A-Z0-9]{1,20}): (.*)$/.exec(d.title || '') || [];
  if (moneda && /^objetivo 1\b/.test(resto)) return e.waitUntil(alTocar(`${moneda}USDT`));
  // Lo demás es de la app de alertas, que ya avisa por su cuenta: acá va callado y uno pisa al otro.
  return e.waitUntil(self.registration.showNotification(d.title || 'Terminal', { body: d.body || '', tag: 'otros', silent: true, data: { url: '/' } }));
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
