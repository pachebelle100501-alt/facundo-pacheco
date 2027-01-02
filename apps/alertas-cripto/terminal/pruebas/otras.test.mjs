// node --test pruebas/otras.test.mjs. No usa la red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, copyFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aca = (n) => fileURLToPath(new URL(n, import.meta.url)), D = 864e5, W = 7 * D;
const dir = mkdtempSync(join(tmpdir(), 'otras-')); mkdirSync(join(dir, 'api'));
writeFileSync(join(dir, 'api/h.js'), `module.exports=async(q,r)=>r.end('original');\n${readFileSync(aca('../estrategias-api.js'), 'utf8')}`);
copyFileSync(aca('../../estrategias.js'), join(dir, 'estrategias.js')); copyFileSync(aca('../spot-regla.js'), join(dir, 'spot-regla.js'));
const require = createRequire(join(dir, 'x.js')), api = require('./api/h.js'), R = require('./spot-regla.js');
const llamar = async (url) => { const r = { h: {}, setHeader(k, v) { this.h[k] = v; }, end(c) { this.cuerpo = c; } }; await api({ url, method: 'GET' }, r); return r; };
const op = (x) => ({ sym: 'BTC', strategy: 'ruptura', d: 1, at: 100 * D, entry: 100, stop: 95, target: 115, max: 40, rr: 3, ...x });

test('sin ?lista responde la función de siempre', async () => { assert.equal((await llamar('/api/saltos-historial?parte=1')).cuerpo, 'original'); assert.equal((await llamar('/x?lista=otra')).statusCode, 400); });
test('una señal sale una vez, con su estado, y el resultado va sin la comisión', () => {
  const cerrada = op({ at: 90 * D, end: 95 * D, exit: 115, status: 'Objetivo' }), vieja = op({ at: 10 * D, end: 12 * D, exit: 95, status: 'Stop' }), hoy = op();
  const t = { ruptura: { cut: 50 * D, trades: [vieja, cerrada], today: [hoy], open: [hoy], val: [cerrada] } };
  const a = api.armar(t, ['ruptura'], 100 * D + 36e5), b = api.armar(t, ['ruptura'], 100 * D + 13 * 36e5);
  assert.deepEqual(a.L.map((x) => x.est), ['espera', 'tp']); assert.deepEqual(b.L.map((x) => x.est), ['abierta', 'tp']);
  assert.ok(Math.abs(a.L[1].res - 14.88) < 1e-9); assert.equal(a.L[1].tps, 1); assert.deepEqual(a.resumen.ruptura.prueba, { n: 1, bien: 1, r: 2.98 });
});
const fila = (i, c, q = 5e6) => [i * W, c, c, c, c, 0, 0, q];
test('spot: compra en el cruce después de caer 80 %, solo con bitcoin barato y una vez por año', () => {
  const F = Array.from({ length: 90 }, (_, i) => fila(i, i < 5 ? 100 : i < 70 ? 10 : i === 72 ? 9 : 12)), c = R.preparar(F);
  assert.deepEqual(R.senales(c, () => true), [70]); assert.deepEqual(R.senales(c, () => false), []); assert.deepEqual(R.senales(c, () => null), []);
  assert.deepEqual(R.senales(R.preparar(F.map((x) => [...x.slice(0, 7), 1e6])), () => true), []);
});
test('spot: la semana abierta no cuenta y las estables quedan afuera', () => {
  const c = R.preparar(Array.from({ length: 71 }, (_, i) => fila(i, i < 5 ? 100 : i < 70 ? 10 : 12)));
  assert.deepEqual(R.senales(c, () => true), []); assert.equal(R.sirve('USDC'), false); assert.equal(R.sirve('JUP'), true); assert.equal(R.sirve('BTCUP'), false);
});
