// La salida automática de Trading Latino con la app cerrada, contra un Bitget simulado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as T from '../publico/latino-regla.js';

const aca = (n) => fileURLToPath(new URL(n, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'latino-'));
const poner = (n, texto) => writeFileSync(join(dir, n), texto);
poner('package.json', '{"type":"module"}');
if (process.env.PUBLICO) for (const n of ['logica.js', 'parciales.js']) copyFileSync(join(process.env.PUBLICO, n), join(dir, n));
else {
  poner('logica.js', `${readFileSync(aca('./doble-logica.mjs'), 'utf8')}
export const ruta = (c, d) => c + '?' + new URLSearchParams(d); export const nuevoClientOid = () => 'id'; export const leerLista = (d) => d.list;
export const interpretar = (j) => (j.code === '00000' ? { tipo: 'ok', datos: j.data } : { tipo: 'rechazo', mensaje: 'Bitget: ' + j.msg });`);
  poner('parciales.js', '');
}
for (const n of ['gestion-regla.js', 'enlace.js', 'riesgo.js', 'verde-regla.js', 'latino-regla.js', 'sw.js']) copyFileSync(aca(`../publico/${n}`), join(dir, n));
poner('firma.js', 'export const crearFirmante = () => async () => "firma";');
poner('mercado.js', 'export const horaBitget = () => 1; export const mercado = async () => [{}];');
poner('permiso.js', `const m = globalThis.memoria; const nada = async () => [];
export const leerRegistro = async () => ({ 'SOLUSDT|long': {} }); export const guardarRegistro = nada; export const leerEntradas = nada; export const leerEnlace = async () => null; export const guardarEnlace = nada;
export const leerPermiso = async () => (m.modos ? { clave: 'c', frase: 'f', llave: 1, demo: false, modos: m.modos } : null);
export const leerLatinas = async () => m.latinas; export const cambiarLatinas = async (f) => { m.latinas = f(m.latinas); };
export const cambiarEntradas = nada, cambiarPlanes = nada, guardarAvisado = nada, leerAvisado = nada, leerPlanes = nada, tomarVerde = nada;`);

const b = {};
globalThis.memoria = {};
globalThis.setTimeout = ((f) => (queueMicrotask(f), 0)); // sin esperas
AbortSignal.timeout = () => undefined;
globalThis.fetch = async (_, { body }) => {
  const { metodo, ruta, cuerpo } = JSON.parse(body);
  const dar = (data, code = '00000', msg = '') => ({ json: async () => ({ code, msg, data }) });
  if (metodo === 'POST') {
    b.pedidos.push([ruta, JSON.parse(cuerpo)]);
    if (b.falla === 'rechazo') return dar(null, '40762', 'no');
    if (b.falla !== 'sigue') b.posiciones = b.posiciones.filter((x) => x.symbol !== 'SOLUSDT');
    if (b.falla === 'corte') throw new Error('sin red');
    return dar({});
  }
  if (ruta.includes('current-position')) return dar({ list: b.posiciones });
  if (ruta.includes('strategy-orders')) return dar({ list: [] });
  if (ruta.includes('order-info')) return dar({ clientOid: 'a', orderStatus: 'filled', cumExecQty: '10', avgPrice: '100' });
  return dar({ holdMode: 'one_way_mode' });
};
const oyentes = {}, avisos = [];
globalThis.self = { addEventListener: (n, f) => { oyentes[n] = f; }, registration: { showNotification: async (titulo, { body, data, silent }) => { avisos.push([titulo, body, data.url, silent]); } }, location: { origin: 'https://x' } };
await import(pathToFileURL(join(dir, 'sw.js')));

const SOL = { symbol: 'SOLUSDT', posSide: 'long', total: '10', avgPrice: '100', markPrice: '103', unrealisedPnl: '30', marginMode: 'crossed' };
async function girar({ x = SOL, modos = { latino: true }, latinas = [{ clientOid: 'a', symbol: 'SOLUSDT', posSide: 'long', demo: false, creada: 1 }], falla, lado = 'long', titulo = 'Trading Latino · salida por giro en SOL' } = {}) {
  Object.assign(memoria, { modos, latinas });
  Object.assign(b, { pedidos: [], falla, posiciones: [x, { ...SOL, symbol: 'ETHUSDT' }].filter(Boolean) });
  avisos.length = 0;
  let fin;
  oyentes.push({ data: { json: () => ({ title: titulo, body: `Tu ${lado} en SOL: el impulso de 1 h giró` }) }, waitUntil: (p) => { fin = p; } });
  await fin;
  return avisos.at(-1);
}
const nada = (a, patron) => { assert.equal(b.pedidos.length, 0); assert.match(a.join(' '), patron); };

test('cierra a mercado, entera y solo esa, y lo avisa', async () => {
  const a = await girar();
  assert.equal(b.pedidos.length, 1);
  const [ruta, d] = b.pedidos[0];
  assert.equal(ruta, '/api/v3/trade/place-order');
  assert.deepEqual([d.symbol, d.side, d.qty, d.orderType, d.reduceOnly], ['SOLUSDT', 'sell', '10', 'market', 'yes']);
  assert.match(a[0], /SOL: cerrada/);
  assert.equal(memoria.latinas.length, 0);
});
test('después de un TP parcial cierra lo que queda', async () => { await girar({ x: { ...SOL, total: '4' } }); assert.equal(b.pedidos[0][1].qty, '4'); });
test('apagado, o abierta por tu cuenta: solo avisa', async () => { nada(await girar({ modos: { be: true } }), /Tocá para mover/); nada(await girar({ modos: null }), /Tocá para mover/); nada(await girar({ latinas: [] }), /Tocá para mover/); });
test('el lado o la cuenta no coinciden: no la toca', async () => {
  nada(await girar({ lado: 'short' }), /Tocá para mover/);
  nada(await girar({ latinas: [{ clientOid: 'a', symbol: 'SOLUSDT', posSide: 'long', demo: true, creada: 1 }] }), /Tocá para mover/);
});
test('le sumaste a mano: no la toca y dice por qué', async () => { nada(await girar({ x: { ...SOL, total: '20', avgPrice: '101' } }), /cerrala vos.*no coincide/); });
test('una señal contraria no es la salida del modelo', async () => { nada(await girar({ titulo: 'Trading Latino · señal short en SOL' }), /Tocá para mover/); });
test('ya estaba cerrada: no manda nada', async () => { nada(await girar({ x: null }), /true$/); });
test('rechazo: avisa y la sigue teniendo en la lista', async () => { const a = await girar({ falla: 'rechazo' }); assert.match(a[0], /cerrala vos/); assert.equal(b.pedidos.length, 1); assert.equal(memoria.latinas.length, 1); });
test('sin respuesta pero cerrada: lo comprueba y no repite', async () => { const a = await girar({ falla: 'corte' }); assert.match(a[0], /cerrada/); assert.equal(b.pedidos.length, 1); });
test('aceptada pero sigue abierta: no da por hecho', async () => { const a = await girar({ falla: 'sigue' }); assert.match(a[1], /todavía la muestra abierta/); assert.equal(b.pedidos.length, 1); });
test('limpiar: olvida la cerrada y deja la abierta, la que espera y la recién mandada', () => {
  const e = (clientOid, symbol, creada = 0) => ({ clientOid, symbol, posSide: 'long', demo: false, creada });
  const l = [e('a', 'SOLUSDT'), e('b', 'XUSDT'), e('c', 'YUSDT'), e('d', 'ZUSDT', 9e5), { ...e('f', 'WUSDT'), demo: true }];
  assert.deepEqual(T.limpiar(l, { posiciones: [SOL], ordenes: [{ clientOid: 'b' }], demo: false }, 1e6).map((x) => x.clientOid), ['a', 'b', 'd', 'f']);
});
