// Apertura automática de compras en verde con la app cerrada, de punta a punta contra un Bitget simulado.
// Usa los archivos reales de la terminal, así que solo corre al publicar (PUBLICO=carpeta).
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REAL = process.env.PUBLICO;
const skip = !REAL;
const M = {};
const H = 36e5;
const bit = {};
const avisos = [];
const oyentes = {};
const guardado = {};
const estado = (extra = {}) => Object.assign(bit, { precio: 99, equity: 1000, mmr: 10, posiciones: [], ordenes: [], estrategias: [], pedidos: [], sync: [], llena: false, ve: true, falla: null, corte: 0, maxLeverage: '50', tramos: [{ maxTierValue: '50000', leverage: '50', mmr: '0.01' }], ...extra });

if (REAL) {
  const dir = mkdtempSync(join(tmpdir(), 'verde-'));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  for (const n of ['logica.js', 'parciales.js']) copyFileSync(join(REAL, n), join(dir, n));
  for (const n of ['gestion-regla.js', 'enlace.js', 'permiso.js', 'riesgo.js', 'sw.js', 'verde-regla.js', 'latino-regla.js']) copyFileSync(fileURLToPath(new URL(`../publico/${n}`, import.meta.url)), join(dir, n));
  writeFileSync(join(dir, 'firma.js'), 'export const crearFirmante = () => async () => "firma";');
  writeFileSync(join(dir, 'mercado.js'), 'export const horaBitget = () => 1; export const mercado = (que, x) => globalThis.mercadoFalso(que, x);');
  globalThis.mercadoFalso = async (que, { symbol }) => {
    if (bit.corte-- > 0) throw new Error('sin internet');
    return { tickers: [{ lastPrice: String(bit.precio) }], 'position-tier': bit.tramos,
      instruments: [{ symbol, status: 'online', priceMultiplier: '0.01', quantityMultiplier: '0.01', minOrderQty: '0.01', minOrderAmount: '5', maxOrderQty: '100000', maxMarketOrderQty: '100000', maxLeverage: bit.maxLeverage, takerFeeRate: '0.0006' }] }[que];
  };
  globalThis.indexedDB = { open() {
    const a = { result: { close() {}, createObjectStore() {}, transaction() {
      const paso = {};
      const tabla = { get(k) { const g = { result: guardado[k] }; queueMicrotask(() => { g.onsuccess?.(); setImmediate(() => paso.oncomplete()); }); return g; },
        put(v, k) { guardado[k] = v; const g = { result: k }; setImmediate(() => paso.oncomplete()); return g; }, delete(k) { delete guardado[k]; setImmediate(() => paso.oncomplete()); return {}; } };
      return Object.assign(paso, { objectStore: () => tabla });
    } } };
    queueMicrotask(() => a.onsuccess());
    return a;
  } };
  const responder = (code, data, msg = '') => ({ ok: true, json: async () => ({ code, msg, data }) });
  globalThis.fetch = async (url, { body }) => {
    if (String(url).includes('workers.dev')) { bit.sync.push(JSON.parse(body)); return { ok: true }; }
    const { metodo, ruta, cuerpo } = JSON.parse(body);
    if (metodo === 'GET') {
      if (ruta.includes('account/assets')) return responder('00000', { usdtEquity: String(bit.equity), effEquity: String(bit.equity), ...(bit.mmr === null ? {} : { mmr: String((bit.equity * bit.mmr) / 100), imr: '1' }) });
      if (ruta.includes('account/settings')) return responder('00000', { holdMode: 'hedge_mode' });
      if (ruta.includes('current-position')) return responder('00000', { list: bit.posiciones });
      if (ruta.includes('unfilled-strategy')) return responder('00000', { list: bit.estrategias });
      if (ruta.includes('unfilled-orders')) return responder('00000', { list: bit.ordenes });
      const id = decodeURIComponent(ruta.split('clientOid=')[1]);
      const o = bit.ve && bit.pedidos.find(([r, d]) => r.endsWith('place-order') && d.clientOid === id)?.[1];
      return o ? responder('00000', { ...o, orderId: '123456789012345', orderStatus: bit.llena ? 'filled' : 'live', cumExecQty: bit.llena ? o.qty : '0', avgPrice: o.price }) : responder('25204', null, 'Order does not exist');
    }
    const d = JSON.parse(cuerpo);
    bit.pedidos.push([ruta, d]);
    if (bit.falla && ruta.endsWith(bit.falla)) return responder('40762', null, 'The order size is greater than the max open size');
    if (ruta.endsWith('place-order')) {
      if (bit.llena) bit.posiciones.push({ symbol: d.symbol, posSide: 'long', total: d.qty, avgPrice: d.price, markPrice: String(bit.precio), marginMode: 'crossed' });
      else bit.ordenes.push({ ...d, orderId: '123456789012345' });
    }
    if (ruta.endsWith('place-strategy-order')) bit.estrategias.push(d);
    return responder('00000', {});
  };
  globalThis.self = { addEventListener: (n, f) => { oyentes[n] = f; }, location: { origin: 'https://x' }, registration: { showNotification: async (t, { body, data }) => { avisos.push([t, body, data?.url]); },
    pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'e' }) }) } } };
  const pausa = globalThis.setTimeout;
  globalThis.setTimeout = (f, ms, ...x) => pausa(f, ms >= 1000 ? 0 : ms, ...x);
  Object.assign(M, { permiso: await import(pathToFileURL(join(dir, 'permiso.js'))), V: await import(pathToFileURL(join(dir, 'verde-regla.js'))) });
  await import(pathToFileURL(join(dir, 'sw.js')));
}
let n = 0;
async function push(datos) { let fin; oyentes.push({ data: { json: () => datos }, waitUntil: (x) => { fin = x; } }); await fin; }
async function llega({ verde = true, s = 'SOL', t = Date.now() - 6e5 - 1000 * n++, vence = t + 12 * H, ...extra } = {}) {
  estado(extra);
  avisos.length = 0;
  await M.permiso.guardarPermiso({ clave: 'c', frase: 'f', llave: 'l', demo: false }, { be: false, baja: false, verde });
  const datos = { title: `${s}: compra en verde`, url: `/#senal=verde&s=${s}USDT&d=long&e=100&st=90&tp=120,150,200&v=${vence}&t=${t}` };
  await push(datos);
  return datos;
}
const abiertas = () => bit.pedidos.filter(([r]) => r.endsWith('place-order')).map(([, d]) => d);
const noAbre = (motivo) => { assert.equal(bit.pedidos.length, 0); assert.match(avisos.at(-1)[1], motivo); };

test('abre con 1 % de pérdida, apalancamiento máximo, cruzado, stop y vencimiento, y la suma al seguimiento', { skip }, async () => {
  const datos = await llega();
  assert.deepEqual(bit.pedidos.map(([r]) => r.split('/').at(-1)), ['set-leverage', 'place-order']);
  assert.deepEqual([bit.pedidos[0][1].leverage, bit.pedidos[0][1].marginMode], ['50', 'crossed']);
  const [o] = abiertas();
  assert.deepEqual([o.symbol, o.side, o.posSide, o.orderType, o.price, o.stopLoss, o.takeProfit, o.marginMode], ['SOLUSDT', 'buy', 'long', 'limit', '100.00', '90.00', '200.00', 'crossed']);
  const pierde = Number(o.qty) * 10 + Number(o.qty) * 100 * 0.0012;
  assert.ok(pierde <= 10 && pierde > 9.8, `pierde ${pierde}`);
  assert.ok(o.clientOid.length <= 32);
  assert.match(avisos.at(-1)[0], /SOL: orden automática puesta/);
  assert.match(avisos.at(-1)[1], /50x cruzado/);
  const [e] = (await M.permiso.leerEntradas()).filter((x) => x.clientOid === o.clientOid);
  assert.ok(e.auto && e.vence > Date.now());
  const [op] = bit.sync.at(-1).channels.seguir;
  assert.deepEqual([op.id, op.ent, op.stop, op.tp, op.exp], ['term:SOL:long:o456789012345', 100, 90, [120, 150, 200], e.vence]);
  // El mismo aviso otra vez no manda nada.
  bit.ordenes = []; await push(datos); assert.equal(abiertas().length, 1);
  // Al llegar a la entrada pone los dos TP que faltan.
  bit.llena = true; bit.posiciones = [{ symbol: 'SOLUSDT', posSide: 'long', total: o.qty, avgPrice: '100', markPrice: '101', marginMode: 'crossed' }];
  await push({ title: 'SOL: llegó a la entrada' });
  assert.deepEqual(bit.estrategias.map((x) => Number(x.takeProfit)), [120, 150]);
  assert.match(avisos.at(-1)[1], /TP están puestos/);
  await push({ title: 'SOL: llegó a la entrada' }); assert.equal(bit.estrategias.length, 2);
});
test('si entra en el acto pone los TP enseguida', { skip }, async () => {
  await llega({ s: 'ADA', llena: true });
  assert.equal(bit.estrategias.length, 2); assert.match(avisos.at(-1)[0], /compra automática abierta/);
});
test('apagado: solo avisa', { skip }, async () => { await llega({ verde: false }); noAbre(/Tocá para verla/); });
test('MMR arriba de 20 % o desconocido: no abre', { skip }, async () => {
  await llega({ mmr: 20.5 }); noAbre(/MMR está en 20,5 %/);
  await llega({ mmr: null }); noAbre(/no pude leer el MMR/);
  await llega({ mmr: 20 }); assert.equal(abiertas().length, 1);
});
test('todos los stops juntos: hasta 20 % de la cuenta', { skip }, async () => {
  const otra = (stop) => ({ posiciones: [{ symbol: 'XRPUSDT', posSide: 'long', total: '10', avgPrice: '100', markPrice: '100' }], estrategias: [{ symbol: 'XRPUSDT', posSide: 'long', type: 'tpsl', side: 'sell', stopLoss: stop }] });
  await llega(otra('80.5')); noAbre(/sumarían 20,\d+ % de la cuenta, arriba de 20 %/); // 19,5 % + 1 %
  await llega(otra('81.5')); assert.equal(abiertas().length, 1); // 18,5 % + 1 %
  await llega({ ordenes: [{ symbol: 'XRPUSDT', posSide: 'long', side: 'buy', price: '100', qty: '10', stopLoss: '80.5', orderId: '1' }] }); noAbre(/sumarían/);
  await llega({ ...otra('80'), estrategias: [] }); noAbre(/XRPUSDT no tiene stop/);
});
test('no abre: ya hay algo en la moneda, vencida, pasó el TP1, pasó el stop, mínimo arriba de 1 %', { skip }, async () => {
  await llega({ ordenes: [{ symbol: 'SOLUSDT', posSide: 'long', side: 'buy', price: '100', qty: '1', stopLoss: '90', orderId: '1' }] }); noAbre(/ya tenés una orden/);
  await llega({ vence: Date.now() - 1 }); noAbre(/venció/);
  await llega({ precio: 121 }); noAbre(/pasó el TP1/);
  await llega({ precio: 89 }); noAbre(/pasó el stop/);
  await llega({ equity: 30 }); noAbre(/mínimo de Bitget arriesga más/);
});
test('usa el apalancamiento que Bitget permite para ese tamaño', { skip }, async () => {
  await llega({ tramos: [{ maxTierValue: '50', leverage: '50', mmr: '0.01' }, { maxTierValue: '50000', leverage: '20', mmr: '0.02' }] });
  assert.equal(bit.pedidos[0][1].leverage, '20');
});
test('sin apalancamiento fijado no manda; un rechazo no deja rastro; una duda no se repite', { skip }, async () => {
  await llega({ falla: 'set-leverage' }); assert.equal(abiertas().length, 0); assert.match(avisos.at(-1)[1], /apalancamiento/);
  await llega({ s: 'DOT', falla: 'place-order' }); assert.equal(abiertas().length, 1); assert.match(avisos.at(-1)[0], /no la abrí/);
  assert.ok(!(await M.permiso.leerEntradas()).some((e) => e.symbol === 'DOTUSDT')); assert.ok(!(await M.permiso.leerPlanes()).some((e) => e.symbol === 'DOTUSDT'));
  await llega({ s: 'UNI', ve: false }); assert.equal(abiertas().length, 1); assert.match(avisos.at(-1)[1], /No la repito/);
});
test('recién despierto sin internet: reintenta leer', { skip }, async () => { await llega({ corte: 2 }); assert.equal(abiertas().length, 1); });
test('dos señales juntas van de a una', { skip }, async () => {
  await llega({ posiciones: [{ symbol: 'XRPUSDT', posSide: 'long', total: '10', avgPrice: '100', markPrice: '100' }], estrategias: [{ symbol: 'XRPUSDT', posSide: 'long', type: 'tpsl', side: 'sell', stopLoss: '99' }] });
  bit.estrategias[0].stopLoss = '82.5'; bit.ordenes = []; bit.pedidos.length = 0; avisos.length = 0;
  const url = (s, t) => `/#senal=verde&s=${s}USDT&d=long&e=100&st=90&tp=120,150,200&v=${Date.now() + H}&t=${t}`;
  await Promise.all(['LTC', 'BCH', 'ETC'].map((s, i) => push({ title: `${s}: compra en verde`, url: url(s, Date.now() - i) })));
  assert.equal(abiertas().length, 2); // 17,5 % + 1 % + 1 %; la tercera pasaría de 20 %
});
test('los TP que puso cerrada pasan a la app sin duplicarse', { skip }, () => {
  const p = { clientOid: 'a', puestos: [0], fallas: { 1: 'x' } };
  const [u] = M.V.unirPlanes([p], []);
  assert.deepEqual([u.app, u.cerrada.pasado], [p, true]);
  assert.deepEqual(M.V.unirPlanes([u.cerrada], [{ clientOid: 'a', puestos: [0, 1], fallas: {} }])[0].cerrada.fallas, {});
  assert.deepEqual(M.V.unirPlanes([u.cerrada], [])[0], { id: 'a', app: null, cerrada: null });
  assert.equal(M.V.unirPlanes([{ ...p, fin: true }], [p])[0].app, null);
});
