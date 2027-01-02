// node --test pruebas/senales.test.mjs. No usa la red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aca = (n) => fileURLToPath(new URL(n, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'senales-'));
mkdirSync(join(dir, 'api'));
cpSync(aca('../senales-ya.js'), join(dir, 'senales-ya.js')); cpSync(aca('../historial.js'), join(dir, 'historial.js'));
const t = Date.now() - 36e5;
const lectura = (at, est = 'espera') => ({ at, saltos: [], contra: [], verdes: [], planes: [{ s: 'SOL', d: 1, t, ent: 100, stop: 95, tp: [105, 110], tps: 0, est }] });
writeFileSync(join(dir, 'api/saltos.js'), `module.exports=async(q,r)=>{r.statusCode=globalThis.codigo||200;r.end(JSON.stringify(globalThis.lectura))};module.exports.otra=1;\n${readFileSync(aca('../saltos-memoria.js'), 'utf8')}`);
const require = createRequire(join(dir, 'x.js'));
const api = require('./api/saltos.js');
const H = require('./historial.js');
const llamar = async (url) => { const r = { statusCode: 200, h: {}, setHeader(k, v) { this.h[k] = v; }, end(c) { this.cuerpo = c; } }; await api({ url, method: 'GET' }, r); return r; };

test('?ya=1 devuelve al instante la última lectura, con historial', async () => {
  assert.equal((await llamar('/api/saltos?ya=1')).statusCode, 204);
  globalThis.lectura = lectura(1000); assert.equal(JSON.parse((await llamar('/api/saltos')).cuerpo).at, 1000);
  const r = await llamar('/api/saltos?ya=1'); const j = JSON.parse(r.cuerpo);
  assert.equal(j.at, 1000); assert.equal(j.historial.length, 1); assert.equal(r.h['Cache-Control'], 'no-store');
  assert.equal(api.otra, 1);
});
test('un error no pisa la lectura buena y el resultado nuevo actualiza la señal', async () => {
  globalThis.codigo = 502; globalThis.lectura = { error: 1 }; assert.equal((await llamar('/api/saltos')).statusCode, 502);
  globalThis.codigo = 200; globalThis.lectura = lectura(2000, 'tp'); await llamar('/api/saltos');
  globalThis.lectura = lectura(1500, 'espera'); await llamar('/api/saltos'); // llegó tarde
  const j = JSON.parse((await llamar('/api/saltos?ya=1')).cuerpo);
  assert.equal(j.at, 2000); assert.equal(j.historial.length, 1); assert.equal(j.historial[0].est, 'tp');
});
test('en el celular: primero lo rápido, después lo nuevo', async () => {
  const caja = {}; globalThis.localStorage = { getItem: (k) => caja[k] ?? null, setItem: (k, v) => { caja[k] = v; } };
  const vistas = [];
  globalThis.fetch = async (u) => ({ ok: true, status: 200, json: async () => lectura(u.includes('ya=1') ? 1000 : 3000) });
  const Y = require('./senales-ya.js');
  assert.equal(await Y.pedir((j) => vistas.push(j.at)), true); assert.equal(vistas[0], 1000); assert.equal(vistas.at(-1), 3000);
  globalThis.fetch = async () => { throw new Error('sin red'); };
  const otra = []; assert.equal(await Y.pedir((j) => otra.push(j.at)), false); assert.deepEqual(otra, [3000]);
  assert.equal(Y.historial().length, 1);
});
test('Trading Latino: solo entradas confirmadas y con su resultado', () => {
  const x = { kind: 'entrada', symbol: 'ETHUSDT', side: -1, at: t, entry: 100, stop: 110, target: 80, status: 'cerrada', outcome: 'bien', exit: 80, r: 2 };
  const p = H.deLatino(x); assert.equal(p.s, 'ETH'); assert.equal(p.est, 'tp'); assert.equal(Math.round(p.res), 20);
  assert.equal(H.deLatino({ ...x, kind: 'pre' }), null);
  assert.deepEqual(H.cuenta([{ ...p, res: 20 }, { est: 'stop', res: -10 }, { est: 'vencida', res: 0 }]), { n: 2, bien: 1, prom: 5 });
});

test('señales cerradas de una moneda, para el gráfico', () => {
  const b = { s: 'SOL', d: 1, t: 10, ent: 100, en: 100, stop: 95, tp: [105], tf: 99 };
  const L = [{ ...b, g: 1, tps: 1, est: 'tp3', res: 10 }, { ...b, tps: 1, est: 'tp3', res: 10 }, { ...b, t: 20, est: 'stop', tps: 0, res: -5.1 },
    { ...b, t: 30, est: 'espera', res: null }, { ...b, t: 40, est: 'vencida', res: null }, { ...b, s: 'BTC', est: 'stop', res: -5 }];
  const r = H.deMoneda(L, 'SOL');
  assert.equal(r.length, 2); // la verde repetida como volumen cuenta una vez
  assert.deepEqual([r[0].r, r[0].tp, r[1].tp, r[1].f], [2, true, false, 99]);
});
