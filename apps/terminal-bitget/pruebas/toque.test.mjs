// Un solo toque desde alertas: la firma que hace la app de alertas es la que acepta la terminal, y los límites valen para los dos lados.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHmac, createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aca = (n) => fileURLToPath(new URL(n, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'toque-'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
copyFileSync(process.env.PUBLICO ? join(process.env.PUBLICO, 'logica.js') : aca('./doble-logica.mjs'), join(dir, 'logica.js'));
for (const n of ['toque', 'verde-regla', 'gestion-regla']) copyFileSync(aca(`../publico/${n}.js`), join(dir, `${n}.js`));
writeFileSync(join(dir, 'parciales.js'), 'export const repartir = () => [];');
writeFileSync(join(dir, 'permiso.js'), 'export const leerEnlace = async () => globalThis.enlace; export const tomarToque = async (n) => !globalThis.usados.has(n) && Boolean(globalThis.usados.add(n));');
const T = await import(pathToFileURL(join(dir, 'toque.js')));

const w = { TextEncoder, URL, crypto, document: { addEventListener() {} }, setTimeout, TerminalReal: { boton: () => '<a target="_blank" data-real style="x">Operar en Bitget (plata real)</a>' } };
w.window = w;
vm.runInNewContext(readFileSync(aca('../../alertas-cripto/terminal/toque.js'), 'utf8'), w);
const LLAVE = 'aB3-_'.repeat(8) + 'xyz';
const URL_BASE = 'https://terminal-bitget.vercel.app/#senal=latino&s=BTCUSDT&d=long&e=60000&st=58000&tp=62000%2C64000&v=99';
const AHORA = 1767300000000;
const firmada = (...x) => new URL(w.Toque.firmar(URL_BASE, LLAVE, AHORA, ...x)).hash;
const limpio = () => { globalThis.enlace = { llave: LLAVE }; globalThis.usados = new Set(); };

test('la firma es HMAC-SHA256, con cualquier largo', () => {
  const k = createHash('sha256').update(`toque:${LLAVE}`).digest();
  for (let i = 0; i < 140; i++) {
    const h = w.Toque.firmar(`x#${'ñ'.repeat(i % 7)}${'a'.repeat(i)}`, LLAVE, AHORA, 'ab').split('#')[1];
    const [t, f] = h.split('&f=');
    assert.equal(f, createHmac('sha256', k).update(t).digest('hex'), `largo ${i}`);
  }
});
test('la terminal la acepta una vez, por un minuto', async () => {
  limpio();
  const h = firmada();
  assert.deepEqual(await T.revisar(h, AHORA + 59000), { vale: true });
  assert.match((await T.revisar(h, AHORA + 59000)).motivo, /ya se usó/);
  assert.match((await T.revisar(firmada(), AHORA + 61000)).motivo, /un minuto/);
  assert.match((await T.revisar(firmada(), AHORA - 6000)).motivo, /un minuto/);
});
test('cambiada, con otra llave, cortada o sin firma: no sale sola', async () => {
  limpio();
  const h = firmada();
  assert.match((await T.revisar(h.replace('60000', '60001'), AHORA)).motivo, /mismo enlace/);
  assert.match((await T.revisar(h.slice(0, -1), AHORA)).motivo, /incompleto/);
  assert.equal(await T.revisar(new URL(URL_BASE).hash, AHORA), null);
  globalThis.enlace = { llave: 'otra' };
  assert.match((await T.revisar(h, AHORA)).motivo, /mismo enlace/);
  globalThis.enlace = undefined;
  assert.match((await T.revisar(h, AHORA)).motivo, /no está enlazada/);
  assert.equal(globalThis.usados.size, 0);
});
test('límites, en long y en short', () => {
  const caso = (x = {}) => T.frenar({
    senal: { symbol: 'BTCUSDT', posSide: 'short', stop: 105, objetivos: [95, 90], vence: 10, ...x.senal },
    cuenta: { patrimonio: 1000, posiciones: [], ordenes: [], estrategias: [], riesgo: { mmr: 20 }, ...x.cuenta },
    precioActual: 99, resumen: { perdida: 10, liquidacion: 120, ...x.resumen }, ahora: 5, ...x.otro });
  assert.equal(caso(), 1);
  assert.equal(caso({ senal: { vence: null } }), 1);
  assert.equal(caso({ resumen: { liquidacion: null } }), 1);
  const largo = { posSide: 'long', stop: 95, objetivos: [105] };
  assert.equal(caso({ senal: largo, resumen: { liquidacion: 80 } }), 1);
  assert.throws(() => caso({ senal: largo, resumen: { liquidacion: 96 } }), /antes del stop/);
  assert.throws(() => caso({ resumen: { liquidacion: 104 } }), /antes del stop/);
  assert.throws(() => caso({ otro: { precioActual: 95 } }), /TP1/);
  assert.throws(() => caso({ otro: { precioActual: 105 } }), /pasó el stop/);
  assert.throws(() => caso({ otro: { ahora: 10 } }), /venció/);
  assert.throws(() => caso({ otro: { esMinimo: true } }), /mínimo/);
  assert.throws(() => caso({ cuenta: { riesgo: { mmr: 20.1 } } }), /MMR/);
  assert.throws(() => caso({ cuenta: { riesgo: { mmr: null } } }), /MMR/);
  assert.throws(() => caso({ cuenta: { ordenes: [{ symbol: 'BTCUSDT' }] } }), /orden esperando/);
  assert.throws(() => caso({ resumen: { perdida: 201 } }), /stops juntos/);
});
