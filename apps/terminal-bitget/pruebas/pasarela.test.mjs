// Prueba la revisión de órdenes de la pasarela ya parchada. Solo corre en el build, donde está el archivo real.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const archivo = `${process.env.PUBLICO || '/no'}/../api/_pasarela.js`;
test('la pasarela deja cerrar y sigue exigiendo stop al abrir', { skip: !existsSync(archivo) }, () => {
  const texto = readFileSync(archivo, 'utf8');
  const tramo = texto.slice(texto.indexOf('function abre('), texto.indexOf('function revisarApalancamiento('));
  const { revisarOrden, revisarEstrategia, revisarEdicion } = new Function('exigir', `${tramo}; return { revisarOrden, revisarEstrategia, revisarEdicion };`)((ok, m) => { if (!ok) throw new Error(m); });
  for (const f of [revisarOrden, revisarEstrategia]) {
    for (const x of [{ side: 'sell', posSide: 'long' }, { side: 'buy', posSide: 'short' }, { side: 'sell', reduceOnly: 'yes' }, { side: 'buy', reduceOnly: 'yes' }]) f(x);
    for (const x of [{ side: 'buy', posSide: 'long' }, { side: 'sell', posSide: 'short' }, { side: 'buy' }, { side: 'sell' }, { side: 'buy', posSide: 'long', reduceOnly: 'yes' }, { side: 'sell', posSide: 'long', reduceOnly: 'no' }]) assert.throws(() => f(x), /stopLoss/);
  }
  revisarOrden({ side: 'buy', posSide: 'long', stopLoss: '1', clientOid: 'a' });
  revisarEdicion({ orderId: '1', price: '2', qty: '1', stopLoss: '1' });
  assert.throws(() => revisarEdicion({ orderId: '1', stopLoss: '1' }), /precio/);
  assert.throws(() => revisarEdicion({ orderId: '1', price: '2', qty: '1' }), /stopLoss/);
  assert.match(texto, /'POST \/api\/v3\/trade\/modify-order', \{ categoria: true, revisar: revisarEdicion \}/);
});
