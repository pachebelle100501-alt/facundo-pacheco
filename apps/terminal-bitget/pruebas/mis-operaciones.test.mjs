import test from 'node:test';
import assert from 'node:assert/strict';
import { anotarStops, deMoneda } from '../publico/mis-operaciones.js';

const x = { symbol: 'SOLUSDT', posSide: 'long', avgPrice: '100' };
const e = (stopLoss) => ({ symbol: 'SOLUSDT', posSide: 'long', stopLoss });
test('anota el primer stop y no lo cambia si después se mueve', () => {
  const uno = anotarStops(undefined, { posiciones: [x], estrategias: [e('95')] }, 1000);
  assert.deepEqual(uno, [{ s: 'SOLUSDT', l: 'long', en: 100, stop: 95, t: 1000 }]);
  assert.equal(anotarStops(uno, { posiciones: [x], estrategias: [e('98')] }, 2000), uno);
});
test('un stop ya pasado a ganancia no sirve para medir lo arriesgado', () => {
  assert.deepEqual(anotarStops([], { posiciones: [x], estrategias: [e('101')] }, 1), []);
});
test('resultado en R con stop y en porcentaje sin él', () => {
  const datos = { operaciones: [
    { symbol: 'SOLUSDT', lado: 'long', neto: 20, entrada: 100, salida: 110.2, qty: 2, abierta: 0, cerrada: 5000 },
    { symbol: 'SOLUSDT', lado: 'short', neto: -4, entrada: 100, salida: 102, qty: 2, abierta: 0, cerrada: 5000 },
    { symbol: 'BTCUSDT', lado: 'long', neto: 1, entrada: 1, salida: 1, qty: 1, abierta: 0, cerrada: 1 }] };
  const [a, b, c] = deMoneda(datos, [{ s: 'SOLUSDT', l: 'long', en: 100, stop: 95, t: 1000 }], 'SOLUSDT');
  assert.deepEqual([a.pct, a.r, a.d, b.pct, b.r, b.d, c], [10, 2, 1, -2, null, -1, undefined]);
  assert.deepEqual(deMoneda(undefined, undefined, 'SOLUSDT'), []);
});
