// El break even automático con la app cerrada, de punta a punta contra un Bitget simulado que rechaza como el real (25157).
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aca = (n) => fileURLToPath(new URL(n, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'sw-'));
const poner = (n, texto) => writeFileSync(join(dir, n), texto);
poner('package.json', '{"type":"module"}');
if (process.env.PUBLICO) copyFileSync(join(process.env.PUBLICO, 'logica.js'), join(dir, 'logica.js'));
else poner('logica.js', `${readFileSync(aca('./doble-logica.mjs'), 'utf8')}
export const ruta = (c) => c; export const nuevoClientOid = () => 'id'; export const leerLista = (d) => d.list;
export const interpretar = (j) => (j.code === '00000' ? { tipo: 'ok', datos: j.data } : { tipo: 'rechazo', mensaje: 'Bitget: ' + j.msg + ' (' + j.code + ')' });`);
if (process.env.PUBLICO) copyFileSync(join(process.env.PUBLICO, 'parciales.js'), join(dir, 'parciales.js'));
else poner('parciales.js', '');
for (const n of ['gestion-regla.js', 'enlace.js', 'riesgo.js', 'verde-regla.js', 'latino-regla.js', 'sw.js']) copyFileSync(aca(`../publico/${n}`), join(dir, n));
poner('firma.js', 'export const crearFirmante = () => async () => "firma";');
poner('mercado.js', `export const horaBitget = () => 1; export const mercado = async () => [{ priceMultiplier: '0.000001', quantityMultiplier: '1', minOrderQty: '1', minOrderAmount: '5' }];`);
poner('permiso.js', `const m = globalThis.memoria; export const leerRegistro = async () => m.registro; export const guardarRegistro = async (r) => { m.registro = r; };
export const leerEntradas = async () => []; export const leerEnlace = async () => null; export const guardarEnlace = async () => {}; export const guardarEntradas = async () => {}; export const leerPermiso = async () => ({ clave: 'c', frase: 'f', llave: 'l', demo: false, modos: { be: m.automatico } });
export const [cambiarEntradas, cambiarPlanes, guardarAvisado, leerAvisado, leerPlanes, tomarVerde, cambiarLatinas, leerLatinas] = Array(8).fill(async () => []);`);

// La posición empezó en 31130 y el TP1 cerró la mitad. El stop conserva la cantidad del principio.
const x = { symbol: 'BLURUSDT', posSide: 'long', total: '15565', avgPrice: '0.002736', markPrice: '0.002811', marginMode: 'crossed' };
const bitget = { stop: null, pedidos: [] };
globalThis.memoria = { automatico: true, registro: {} };
globalThis.fetch = async (_, { body }) => {
  const { metodo, ruta, cuerpo } = JSON.parse(body);
  const responder = (code, data, msg = '') => ({ json: async () => ({ code, msg, data }) });
  if (metodo === 'POST') {
    const d = JSON.parse(cuerpo);
    bitget.pedidos.push([ruta, d]);
    if (Number(d.qty) > Number(x.total)) return responder('25157', null, 'The partial take-profit/stop-loss quantity cannot exceed the position quantity.');
    Object.assign(bitget.stop, d);
    return responder('00000', {});
  }
  if (ruta.includes('current-position')) return responder('00000', { list: [x] });
  if (ruta.includes('strategy-orders')) return responder('00000', { list: [{ ...bitget.stop }] });
  return responder('00000', { holdMode: 'hedge_mode' });
};
const oyentes = {};
const avisos = [];
globalThis.self = { addEventListener: (n, f) => { oyentes[n] = f; }, registration: { showNotification: async (titulo, { body }) => { avisos.push([titulo, body]); } }, location: { origin: 'https://x' } };
await import(pathToFileURL(join(dir, 'sw.js')));

async function tocarTp1(automatico) {
  Object.assign(memoria, { automatico, registro: { 'BLURUSDT|long': { avg: x.avgPrice, total: 31130, tp1: 0.0028, tp2: 0.0031, desde: 1, estado: 'esperando' } } });
  bitget.stop = { orderId: 'S', symbol: 'BLURUSDT', posSide: 'long', type: 'tpsl', qty: '31130', stopLoss: '0.0026', takeProfit: '0.0031' };
  bitget.pedidos.length = 0; avisos.length = 0;
  let fin;
  oyentes.push({ data: { json: () => ({ title: 'BLUR: objetivo 1' }) }, waitUntil: (p) => { fin = p; } });
  await fin;
}
test('automático: tras el TP1 pasa el stop a la entrada con la cantidad que queda y conserva el último TP', async () => {
  await tocarTp1(true);
  assert.equal(bitget.pedidos.length, 1);
  assert.equal(bitget.pedidos[0][1].qty, '15565');
  assert.deepEqual([Number(bitget.stop.stopLoss), Number(bitget.stop.takeProfit)], [0.002736, 0.0031]);
  assert.equal(avisos.at(-1)[0], 'BLUR: stop en break even');
});
test('a mano: avisa y no manda nada', async () => {
  await tocarTp1(false);
  assert.equal(bitget.pedidos.length, 0);
  assert.match(avisos.at(-1)[1], /Tocá para pasar el stop/);
});
