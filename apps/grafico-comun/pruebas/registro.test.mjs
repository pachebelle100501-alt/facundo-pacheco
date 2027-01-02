import test from 'node:test';
import assert from 'node:assert/strict';
import { crearCapaRegistro, resumir, textos } from '../publico/registro.js';

const op = (pct, r = pct / 2, tp = pct > 0) => ({ t: 1000, f: 3000, d: 1, ent: 100, sal: 100 + pct, pct, r, tp });
test('cuenta ganadas, R y TP1', () => {
  const x = resumir([op(4), op(-2), op(2)]);
  assert.deepEqual([x.n, x.ganan, x.acierto, x.r, x.tp.si, x.pocas], [3, 2, 67, 2, 2, true]);
  assert.equal(resumir([]), null);
});
test('si a una le falta el stop, el total va en porcentaje', () => {
  const [uno] = textos([op(4), op(-2, null)], { deQuien: 'Tus operaciones', moneda: 'SOL' });
  assert.equal(uno, 'Tus operaciones en SOL: 1 de 2 ganaron. +2 % sumando todas, sin apalancamiento.');
});
test('con pocas no muestra porcentaje de acierto; con 10 sí', () => {
  assert.doesNotMatch(textos([op(1)], { deQuien: 'Señales', moneda: 'SOL' })[0], /\(/);
  assert.match(textos(Array(10).fill(op(1)), { deQuien: 'Señales', moneda: 'SOL' })[0], /\(100 %\)/);
  assert.match(textos([], { deQuien: 'Señales', moneda: 'SOL' })[0], /todavía no hay/);
});
test('dibuja solo lo que entra en las velas cargadas', () => {
  const L = [0, 1000, 2000, 3000].map((timestamp) => ({ timestamp }));
  const pinta = (lista) => { const o = []; return [crearCapaRegistro(lista)({ L, X: (t) => t / 10, Y: (v) => v, w: 400, h: 400, op: o }), o]; };
  const [g, o] = pinta([{ ...op(4), t: 1500 }]);
  assert.match(g, /x1="100" y1="100" x2="300" y2="104"/);
  assert.equal(o[0].t, '+2 R');
  assert.equal(pinta([{ ...op(4), t: -9000, f: -5000 }])[0], '');
});
