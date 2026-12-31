import test from 'node:test';
import assert from 'node:assert/strict';
import { anotar, capitalDe, porcentaje } from '../publico/capital.js';

const H = 3600 * 1000;
const op = (cerrada, neto) => ({ cerrada, neto });
const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} y ${b}`);

test('el capital no incluye lo que está abierto', () => {
  assert.equal(capitalDe({ patrimonio: 1050, posiciones: [{ unrealisedPnl: '80' }, { unrealisedPnl: '-30' }] }), 1000);
  assert.equal(capitalDe({ patrimonio: NaN, posiciones: [] }), null);
  assert.equal(capitalDe({ patrimonio: 0, posiciones: [] }), null);
});

test('una foto cada 4 horas', () => {
  const una = anotar(undefined, 1000, 0);
  assert.deepEqual(una, [{ t: 0, c: 1000 }]);
  assert.equal(anotar(una, 1100, H), una);
  assert.equal(anotar(una, 1100, 4 * H).length, 2);
  assert.equal(anotar(una, null, 9 * H), una);
});

test('lo cerrado después de la foto es exacto y se encadena', () => {
  const r = porcentaje([{ t: 0, c: 1000 }], [op(2, 110), op(1, 100)], 0);
  assert.equal(r.estimado, false);
  cerca(r.valor, 21);
});

test('lo cerrado antes de la primera foto se estima hacia atrás', () => {
  const r = porcentaje([{ t: 10, c: 1210 }], [op(2, 110), op(1, 100)], 0);
  assert.equal(r.estimado, true);
  cerca(r.valor, 21);
});

test('depositar plata no cuenta como ganancia', () => {
  // 1000, gana 100, deposita 8900 y gana 100: 10 % y después 1 %.
  cerca(porcentaje([{ t: 0, c: 1000 }, { t: 5, c: 10000 }], [op(6, 100), op(1, 100)], 0).valor, 11.1);
});

test('las que cierran juntas comparten el capital, para los dos lados', () => {
  cerca(porcentaje([{ t: 0, c: 1000 }], [op(3, 50), op(3, 50)], 0).valor, 10);
  cerca(porcentaje([{ t: 9, c: 1100 }], [op(3, 50), op(3, 50)], 0).valor, 10);
});

test('período sin operaciones, recortado, sin fotos o con capital imposible', () => {
  const fotos = [{ t: 0, c: 1000 }];
  assert.equal(porcentaje(fotos, [op(1, 10)], 5).valor, 0);
  cerca(porcentaje(fotos, [op(6, 10), op(1, 100)], 0, 5).valor, 10);
  assert.equal(porcentaje([], [op(1, 10)], 0), null);
  assert.equal(porcentaje([{ t: 9, c: 50 }], [op(1, 100)], 0), null);
});
