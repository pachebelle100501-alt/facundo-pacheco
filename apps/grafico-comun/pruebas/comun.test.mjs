// node --test grafico-comun/pruebas/comun.test.mjs (Node 22 o más). No usa la red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Los módulos corren copiados, con los archivos que no están en el repo reemplazados por vacíos.
const dir = mkdtempSync(join(tmpdir(), 'comun-'));
const de = (r) => fileURLToPath(new URL(r, import.meta.url));
cpSync(de('../publico'), dir, { recursive: true });
cpSync(de('../../alertas-cripto/terminal/puente.js'), join(dir, 'puente.js'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
writeFileSync(join(dir, 'mercado.js'), 'export const historial = 0;');
writeFileSync(join(dir, 'aciertos.js'), 'export const medir = 0;');
const traer = (f) => import(pathToFileURL(join(dir, f)));
const C = await traer('contratos.js');
const A = await traer('avisos.js');
const { leerNivel } = await traer('vista-grafico.js');
const { fusionar, avisaCerrada } = await traer('puente.js');
const { armar } = createRequire(import.meta.url)('../../terminal-bitget/api/puestos.js');

const I = [['BTCUSDT', 'crypto'], ['1000PEPEUSDT', 'crypto'], ['TAOUSDT', 'crypto'], ['CRWDUSDT', 'stock'], ['NVDAUSDT', 'stock'], ['SPYUSDT', 'stock'], ['XAUUSDT', 'metal'], ['CLUSDT', 'commodity']]
  .map(([symbol, symbolType]) => ({ symbol, symbolType, status: 'online', type: 'perpetual' }));
I.push({ symbol: 'VIEJAUSDT', symbolType: 'crypto', status: 'offline', type: 'perpetual' }, { symbol: 'BTCUSDT0327', symbolType: 'crypto', status: 'online', type: 'delivery' });
const T = I.map((c, i) => ({ symbol: c.symbol, lastPrice: c.symbol === '1000PEPEUSDT' ? '0.01' : '100', price24hPcnt: String((i - 3) / 100), turnover24h: String(1e6 * (i + 1)) }));
const lista = C.armarLista(I, T, { BTC: [1, 101], PEPE: [30, 0.00001], TAO: [120, 100], CRWD: [5, 100] });
const de1 = (x) => lista.find((y) => y.base === x);

test('buscador: tipos, puestos y sectores', () => {
  assert.deepEqual(lista.map((x) => x.tipo), ['cripto', 'cripto', 'cripto', 'accion', 'accion', 'etf', 'commodity', 'commodity']);
  assert.equal(de1('1000PEPE').puesto, 30);
  assert.equal(de1('CRWD').puesto, null); // una acción no toma el puesto de una cripto con el mismo ticker
  assert.equal(C.armarLista(I, T, { BTC: [1, 200] })[0].puesto, null); // otro precio, otra moneda
  assert.deepEqual(Object.fromEntries(C.sectoresDe(lista, 'accion')), { IA: 1, Ciberseguridad: 1, Chips: 1 });
  assert.equal(C.sectoresDe(lista, 'todos').find(([n]) => n === 'IA')[1], 2);
  assert.equal(C.sectoresDe(lista, 'todos')[0][1], 2); // top 100: BTC y PEPE
});
test('buscador: filtros y orden', () => {
  const b = (f) => C.filtrar(lista, f).map((x) => x.base);
  assert.equal(b({})[0], 'CL');
  assert.deepEqual(b({ sector: 'Top 100', orden: 'capitalizacion' }), ['BTC', '1000PEPE']);
  assert.deepEqual(b({ sector: 'Ciberseguridad' }), ['CRWD']);
  assert.equal(b({ orden: 'suben' })[0], 'CL');
  assert.equal(b({ orden: 'bajan' })[0], 'BTC');
  assert.deepEqual(b({ texto: 'pepe' }), ['1000PEPE']);
  assert.deepEqual(b({ texto: 'btcusdt' }), ['BTC']);
  assert.deepEqual(b({ texto: 'nvda', tipo: 'cripto' }), []);
});
test('puestos: gana el más grande', () => assert.deepEqual(armar([['ai', 200, 1], ['ai', 90, 2], ['x', null, 1], ['y', 999, 1]]), { AI: [90, 2] }));
test('nivel de Fibonacci a mano', () => {
  assert.deepEqual(['0.88', '0,88', '88%', '88', '1,618', '-0,27'].map(leerNivel), [0.88, 0.88, 0.88, 0.88, 1.618, -0.27]);
  assert.equal(leerNivel('hola'), null);
  assert.equal(leerNivel(''), null);
});
const alerta = (v, x) => ({ id: 'd1', tipo: 'alerta', p: [{ t: 1, v }], ...x });
test('alerta: suena una vez, al llegar', () => {
  let { lista: L, sonaron } = A.revisar([alerta(110)], 100);
  assert.equal(L[0].dir, 'sube');
  assert.equal(sonaron.length, 0);
  assert.equal(A.revisar(L, 109.9).lista, L);
  ({ lista: L, sonaron } = A.revisar(L, 110.5, 7));
  assert.equal(sonaron.length, 1);
  assert.equal(L[0].f, 7);
  assert.equal(A.revisar(L, 111).sonaron.length, 0);
  assert.equal(A.revisar(A.revisar([alerta(90)], 100).lista, 89).sonaron.length, 1);
  assert.equal(A.revisar([alerta(90, { dir: 'baja' })], NaN).sonaron.length, 0);
});
test('alertas del gráfico en la lista de la app', () => {
  const S = { coins: [{ t: 'BTC' }], al: [{ id: 'z2-BTC-1', c: 'BTC', p: 1 }], ch: { x: 1 } };
  let r = fusionar(S, 'SOLUSDT', [alerta(150)]);
  assert.deepEqual(r.coins[1], { t: 'SOL', g: '', b: 'SOLUSDT', z: '' });
  assert.deepEqual(r.al[1], { id: 'g-SOLUSDT-d1', c: 'SOL', p: 150, n: 'gráfico', dir: '', on: true, f: false, v: 0 });
  assert.deepEqual(r.ch, S.ch);
  r = fusionar(r, 'SOLUSDT', [alerta(160)]);
  assert.deepEqual([r.al.length, r.al[1].p, r.al[1].v], [2, 160, 1]);
  r = fusionar(r, 'SOLUSDT', [alerta(160, { f: 5 })]);
  assert.deepEqual([r.al[1].f, r.al[1].v], [true, 1]);
  r = fusionar(r, 'SOLUSDT', [alerta(160, { f: 0 })]); // reactivada
  assert.deepEqual([r.al[1].f, r.al[1].v], [false, 2]);
  assert.deepEqual(fusionar(r, 'SOLUSDT', []).al, S.al);
  assert.deepEqual([avisaCerrada('SOLUSDT', 'crypto'), avisaCerrada('1000PEPEUSDT', 'crypto'), avisaCerrada('NVDAUSDT', 'stock')], [true, false, false]);
});
