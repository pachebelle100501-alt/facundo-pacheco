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
const { leerNivel, nivelesPropios } = await traer('vista-grafico.js');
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
test('Fibonacci: el 0,88 se suma a los niveles guardados de antes, una sola vez', () => {
  assert.deepEqual(nivelesPropios({ niveles: [0, 0.5, 1] }), [0, 0.5, 0.88, 1]);
  assert.deepEqual(nivelesPropios({ niveles: [0, 0.88] }), [0, 0.88]);
  assert.deepEqual(nivelesPropios({ niveles: [0, 0.5, 1], con88: true }), [0, 0.5, 1]);
});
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

// ---------- niveles.js
const N = await traer('niveles.js');
const V = (o, h, l, c, i = 0, volume = 1) => ({ timestamp: i * 36e5, open: o, high: h, low: l, close: c, volume });
const camino = (P) => P.map((c, i) => { const o = P[i - 1] ?? c; return V(o, Math.max(o, c) + 0.1, Math.min(o, c) - 0.1, c, i); });
const tramo = (...p) => p.slice(1).flatMap((b, i) => Array.from({ length: 10 }, (_, k) => p[i] + ((b - p[i]) * (k + 1)) / 10));

test('estructura: BOS a favor, CHoCH al darse vuelta', () => {
  const L = camino([100, ...tramo(100, 110, 104, 116, 108, 98, 103, 90, 90)]);
  const E = N.estructura(L);
  assert.deepEqual(E.map((e) => [e.tipo, e.s]), [['BOS', 1], ['CHOCH', -1], ['BOS', -1]]);
  assert.ok(E.every((e) => (L[e.b].close - e.v) * e.s > 0 && e.b - e.a >= 5));
});
test('estructura: una mecha no rompe y no mira el futuro', () => {
  const L = camino([100, ...tramo(100, 110, 104, 109, 105, 105)]);
  L[28] = { ...L[28], high: 200 };
  assert.equal(N.estructura(L).filter((e) => e.s > 0).length, 0);
  const M = camino([100, ...tramo(100, 110, 104, 116, 108, 98, 103, 90, 90)]);
  const todo = N.estructura(M);
  for (let k = 20; k < M.length; k++) assert.deepEqual(N.estructura(M.slice(0, k)), todo.filter((e) => e.b < k - 1));
});
test('Fair Value Gap: aparece, se achica y se llena', () => {
  const base = [V(10, 11, 9, 10), V(10, 11, 9, 10, 1), V(10, 15, 10, 15, 2), V(15, 16, 13, 15, 3)];
  const fin = V(15, 16, 14, 15, 9);
  assert.deepEqual(N.brechas([...base, fin]), [{ s: 1, bajo: 11, alto: 13, i: 2 }]);
  assert.equal(N.brechas([...base, V(15, 15, 12, 14, 4), fin])[0].alto, 12);
  assert.equal(N.brechas([...base, V(15, 15, 10.5, 14, 4), fin]).length, 0);
  assert.equal(N.brechas(base).length, 0); // la vela en curso todavía no lo confirma
});
test('zonas: donde giró varias veces, de los dos lados', () => {
  const L = camino([100, ...tramo(100, 110, 100, 110, 100, 110, 100, 105)]);
  const z = N.zonas(L);
  assert.deepEqual(z.map((x) => [Math.round(x.v), x.toques]), [[110, 3], [100, 3]]);
});
test('POC: donde hubo más volumen', () => {
  const L = Array.from({ length: 60 }, (_, i) => V(100 + (i % 10), 101 + (i % 10), 100 + (i % 10), 101 + (i % 10), i, i % 10 === 4 ? 50 : 1));
  assert.ok(Math.abs(N.poc([...L, L[0]]) - 104.5) < 0.6);
  assert.equal(N.poc(L.slice(0, 5)), null);
});
test('liquidaciones: longs abajo, shorts arriba, y se borran al tocarse', () => {
  const L = Array.from({ length: 40 }, (_, i) => V(1000, 1001, 999, i % 2 ? 1000.5 : 999.5, i));
  const interes = L.map((v, i) => ({ timestamp: String(v.timestamp + 36e5), openInterest: String(100 + i) }));
  const q = N.liquidaciones(L, interes);
  assert.ok(q.abajo < 1000 && q.arriba > 1000);
  L[39] = V(1000, 1001, 850, 1000, 39);
  assert.equal(N.liquidaciones(L, interes).abajo, null);
  assert.equal(N.liquidaciones(L, []), null);
});
test('niveles: junta los que coinciden y dice qué sigue', () => {
  const H = Array.from({ length: 30 }, (_, i) => V(100, 100.5, 99.5, 100, i));
  const D = [V(100, 100.52, 90, 100), V(100, 101, 99, 100, 24)];
  const n = N.armarNiveles({ on: ['HORA', 'DIA'], marco: '1H', velas: { '1H': H, '1D': D }, interes: null, semanas: (x) => x });
  assert.deepEqual(n.map((x) => x.nombres), [['Mín. ayer'], ['Mín. 1 h'], ['Máx. 1 h', 'Máx. ayer']]);
  assert.deepEqual(N.porLado(n, 100).abajo.map((x) => x.v), [99.5, 90]);
  assert.deepEqual(N.armarNiveles({ on: [], marco: '1H', velas: {}, interes: null, semanas: (x) => x }), []);
  assert.deepEqual(N.queLeer(['LIQ', 'HORA', 'ZONA'], '1H'), ['4H', '1H']);
  assert.deepEqual(N.queLeer(['BOS'], '1H'), []);
});

const { zonaOte } = await traer('ote.js');
// Baja, sube de 100 a 200 y retrocede hasta donde diga cada caso.
const retroceso = (hasta) => {
  const P = [...Array.from({ length: 20 }, (_, i) => 119 - i), ...Array.from({ length: 50 }, (_, i) => 102 + 2 * i)];
  for (let p = 197; p > hasta; p -= 3) P.push(p);
  P.push(hasta);
  return P.map((p, i) => V(p, p * 1.005, p * 0.995, p, i));
};
test('OTE: marca la zona entre 61,8 y 78,6 % y dice en qué está', () => {
  const x = zonaOte(retroceso(130));
  assert.equal(x.estado, 'enote');
  assert.ok(Math.abs(x.alto - (x.b - 0.618 * (x.b - x.a))) < 1e-9 && Math.abs(x.bajo - (x.b - 0.786 * (x.b - x.a))) < 1e-9);
  assert.equal(x.invalida, x.a);
  assert.equal(zonaOte(retroceso(170)).estado, 'esperando');
  assert.equal(zonaOte(retroceso(145)).estado, 'cerca');
  assert.equal(zonaOte(retroceso(110)).estado, 'profunda');
  assert.equal(zonaOte(retroceso(199)).estado, 'encurso');
  assert.equal(zonaOte(retroceso(90)), null); // perdió el inicio del tramo
  assert.equal(zonaOte(retroceso(130).slice(0, 20)), null);
});
test('OTE: viene prendida aunque ya hubiera elegido otros niveles, y se puede apagar', () => {
  assert.ok(N.conOte(['BOS']).includes('OTE'));
  const no = N.alternar(['BOS'], 'OTE');
  assert.ok(!N.conOte(no).includes('OTE') && no.includes('BOS'));
  assert.ok(N.alternar(no, 'OTE').includes('OTE'));
  assert.ok(!N.conOte(N.alternar(no, 'FVG')).includes('OTE'));
  assert.deepEqual(N.queLeer(['OTE'], '15m').sort(), ['1D', '4H']);
});
test('rótulos: POC y liquidaciones llevan su precio, el resto comparte uno sin precio', () => {
  const L = Array.from({ length: 30 }, (_, i) => V(100, 100.5, 99.5, 100, i));
  const op = [];
  const capa = N.crearCapa({ on: ['POC'], niveles: () => [{ v: 101, nombres: ['POC'] }, { v: 101.5, nombres: ['Liq. shorts ≈'] }, { v: 90, nombres: ['Mín. ayer'] }, { v: 90.5, nombres: ['Mín. semana'] }], formato: (v) => `$${v}`, otes: () => [{ alto: 97, bajo: 95, desde: L[5].timestamp, estado: 'esperando', nombre: '4 h' }, { alto: 97.1, bajo: 95, desde: L[5].timestamp, estado: 'esperando', nombre: '1 día' }] });
  capa({ L, X: () => 10, Y: (v) => (120 - v) * 10, w: 300, h: 400, r: { from: 0, to: 30 }, op, margen: 6 });
  assert.deepEqual(op.map((o) => o.t), ['OTE 4 h y 1 día', 'Liq. shorts ≈ $101.5', 'POC $101', 'Mín. semana + Mín. ayer']);
});

test('varios gráficos: lo guardado se valida y pasar uno al principal los intercambia', async () => {
  const { intercambiar, leerCuantos, leerMinis } = await traer('mosaico.js');
  const marcos = ['15m', '1H', '4H', '1D'];
  assert.deepEqual(leerMinis(undefined, marcos), [{ s: null, m: '4H' }, { s: null, m: '1D' }, { s: null, m: '15m' }]);
  assert.deepEqual(leerMinis([{ s: '<b>', m: '9H' }, { s: 'ETHUSDT', m: '1H' }], marcos), [{ s: null, m: '4H' }, { s: 'ETHUSDT', m: '1H' }, { s: null, m: '15m' }]);
  assert.deepEqual([undefined, 0, 5, 2.5, '3', 4].map(leerCuantos), [1, 1, 1, 1, 1, 4]);
  const otra = intercambiar([{ s: 'ETHUSDT', m: '1D' }], 0, { s: 'BTCUSDT', m: '1H' });
  assert.deepEqual(otra, { principal: { s: 'ETHUSDT', m: '1D' }, minis: [{ s: 'BTCUSDT', m: '1H' }] });
  const misma = intercambiar([{ s: null, m: '1D' }], 0, { s: 'BTCUSDT', m: '1H' });
  assert.deepEqual(misma, { principal: { s: 'BTCUSDT', m: '1D' }, minis: [{ s: null, m: '1H' }] });
});
test('hueco de velas después de tener el celular dormido', async () => {
  const { hayHueco } = await traer('historia.js');
  const v = (t) => ({ timestamp: t });
  assert.equal(hayHueco(v(10), [v(10), v(20)]), false);
  assert.equal(hayHueco(v(10), [v(20), v(30)]), true);
  assert.equal(hayHueco(v(10), []), false);
});
