// node --test pruebas/gestion.test.mjs. Con PUBLICO=/ruta/publico usa logica.js real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const aca = (n) => fileURLToPath(new URL(n, import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'gestion-'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
copyFileSync(process.env.PUBLICO ? join(process.env.PUBLICO, 'logica.js') : aca('./doble-logica.mjs'), join(dir, 'logica.js'));
copyFileSync(aca('../publico/gestion-regla.js'), join(dir, 'gestion-regla.js'));
const G = await import(pathToFileURL(join(dir, 'gestion-regla.js')));

const contrato = { priceMultiplier: '0.1', quantityMultiplier: '0.001', minOrderQty: '0.001', minOrderAmount: '5' };
const largo = { symbol: 'BTCUSDT', posSide: 'long', total: '0.3', avgPrice: '60000.04', markPrice: '61000', marginMode: 'crossed' };
const corto = { ...largo, posSide: 'short', markPrice: '59000' };
const E = (orderId, x) => ({ orderId, symbol: 'BTCUSDT', posSide: 'long', type: 'tpsl', ...x });
const base = [E('S', { stopLoss: '58000', takeProfit: '66000', slTriggerBy: 'mark' }), E('A', { takeProfit: '62000', qty: '0.1' }), E('B', { takeProfit: '64000', qty: '0.1' })];
let n = 0;
const nuevoId = () => `id${++n}`;
const cambios = (valores, mas = {}) => G.armarCambios({ x: largo, estrategias: base, plan: null, contrato, holdMode: 'hedge_mode', nuevoId, valores: { stop: '58000', ...valores }, ...mas });

test('ordena los TP y no confunde los del otro lado', () => {
  assert.deepEqual(G.tpsDe(largo, base).map((t) => [t.id, t.qty]), [['A', '0.1'], ['B', '0.1'], ['S', null]]);
  assert.equal(G.tpsDe(corto, base).length, 0);
});
test('sin cambios no manda nada', () => assert.deepEqual(cambios({}), []));
test('mover un TP conserva lo demás', () => {
  const [c, ...mas] = cambios({ 'tp:A': '62500,27' });
  assert.equal(mas.length, 0);
  assert.deepEqual(c.datos, { orderId: 'A', qty: '0.1', takeProfit: '62500.2', tpOrderType: 'market' });
});
test('stop y último TP en la misma orden: un solo pedido con los dos', () => {
  const c = cambios({ stop: '59000', 'tp:S': '67000' });
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].datos, { orderId: 'S', qty: '0.3', takeProfit: '67000.0', tpOrderType: 'market', stopLoss: '59000.0', slOrderType: 'market', slTriggerBy: 'mark' });
});
test('mover solo el stop no pierde el TP que va con él', () => assert.equal(cambios({ stop: '59000' })[0].datos.takeProfit, '66000'));
test('sacar un TP, menos el que va con el stop', () => {
  assert.deepEqual(cambios({ 'tp:A': '' })[0].datos, { orderId: 'A' });
  assert.throws(() => cambios({ 'tp:S': '' }), /junto con el stop/);
});
test('rechaza precios del lado equivocado y dejar sin stop', () => {
  assert.throws(() => cambios({ 'tp:A': '60500' }), /arriba/);
  assert.throws(() => cambios({ stop: '61500' }));
  assert.throws(() => cambios({ stop: '' }), /sin protección/);
});
test('TP nuevo por una parte', () => {
  const [c] = cambios({ nuevo: '63000', parte: '50' });
  assert.equal(c.datos.qty, '0.150'); assert.ok(!('reduceOnly' in c.datos)); assert.equal(c.datos.side, 'sell'); assert.equal(c.datos.posSide, 'long');
  assert.throws(() => cambios({ nuevo: '63000', parte: '101' }), /1 a 100/);
  assert.throws(() => cambios({ nuevo: '63000', parte: '0.2' }), /mínimo/);
});
test('cierre parcial redondea hacia abajo y es solo de reducción', () => {
  const o = G.armarCierreParcial({ ...largo, total: '0.005' }, 50, contrato, 'hedge_mode', 'z');
  assert.equal(Number(o.qty), 0.002); assert.equal(o.side, 'sell'); assert.equal(o.symbol, 'BTCUSDT');
  assert.throws(() => G.armarCierreParcial({ ...largo, total: '0.001' }, 25, contrato, 'hedge_mode', 'z'), /mínimo/);
});
test('break even: a favor, sin perder el TP y nunca hacia atrás', () => {
  assert.equal(G.precioBe(largo, contrato), '60000.1'); assert.equal(G.precioBe(corto, contrato), '60000.0');
  const [c] = G.armarBe({ x: largo, estrategias: base, contrato, holdMode: 'hedge_mode', nuevoId });
  assert.equal(c.datos.stopLoss, '60000.1'); assert.equal(c.datos.takeProfit, '66000');
  assert.deepEqual(G.armarBe({ x: largo, estrategias: [E('S', { stopLoss: '60500' })], contrato, holdMode: 'hedge_mode', nuevoId }), []);
  assert.equal(G.armarBe({ x: largo, estrategias: [], contrato, holdMode: 'hedge_mode', nuevoId })[0].datos.side, 'sell');
  assert.throws(() => G.armarBe({ x: { ...largo, markPrice: '59900' }, estrategias: base, contrato, holdMode: 'hedge_mode', nuevoId }), /volvió/);
});
test('todo lo que cierra lleva posSide o reduceOnly, nunca los dos (Bitget 25238)', () => {
  for (const x of [largo, corto]) for (const holdMode of ['hedge_mode', 'one_way_mode']) {
    const tp = x.posSide === 'long' ? '63000' : '57000';
    const stop = x.posSide === 'long' ? '58000' : '62000';
    const pedidos = [G.armarCierreParcial(x, 100, contrato, holdMode, 'z'), G.armarCierreParcial(x, 75, contrato, holdMode, 'z'),
      ...G.armarCambios({ x, estrategias: [], plan: null, contrato, holdMode, nuevoId, valores: { stop, nuevo: tp, parte: '50' } }).map((c) => c.datos),
      ...G.armarBe({ x, estrategias: [], contrato, holdMode, nuevoId }).map((c) => c.datos)];
    assert.equal(pedidos.length, 5);
    for (const d of pedidos) {
      assert.equal(d.side, x.posSide === 'long' ? 'sell' : 'buy');
      assert.equal(d.posSide, holdMode === 'hedge_mode' ? x.posSide : undefined);
      assert.equal(d.reduceOnly, holdMode === 'hedge_mode' ? undefined : 'yes');
    }
  }
});
const pasar = (r, x, estrategias, planes) => G.avanzarBe(r, { posiciones: x ? [x] : [], estrategias, planes, ahora: 1e12 });
const estado = (r) => r['BTCUSDT|long']?.estado;
test('detecta el TP1 ejecutado, no una edición', () => {
  const a = pasar({}, largo, base);
  assert.equal(estado(a), 'esperando');
  const sinA = base.filter((e) => e.orderId !== 'A');
  assert.equal(estado(pasar(a, largo, sinA)), 'esperando'); // lo sacó a mano: el tamaño es el mismo
  const b = pasar(a, { ...largo, total: '0.2' }, sinA);
  assert.equal(estado(b), 'tocado');
  assert.equal(estado(pasar(b, { ...largo, total: '0.2' }, sinA)), 'tocado');
  const enBe = sinA.map((e) => (e.orderId === 'S' ? { ...e, stopLoss: '60000.1' } : e));
  assert.equal(estado(pasar(b, { ...largo, total: '0.2' }, enBe)), 'hecho');
  assert.deepEqual(pasar(b, null, []), {});
});
test('cerrar una parte a mano no es TP1; sumar tamaño empieza de nuevo', () => {
  const a = pasar({}, largo, base);
  assert.equal(estado(pasar(a, { ...largo, total: '0.15' }, base)), 'esperando');
  assert.equal(pasar(a, { ...largo, total: '0.5' }, base)['BTCUSDT|long'].total, 0.5);
});
test('cuenta los TP del plan que todavía no se pusieron, y un solo TP no espera nada', () => {
  const plan = { symbol: 'BTCUSDT', posSide: 'long', objetivos: [62000, 66000], puestos: [], fallas: {} };
  assert.equal(pasar({}, largo, [base[0]], [plan])['BTCUSDT|long'].tp1, 62000);
  assert.equal(estado(pasar({}, largo, [base[0]])), 'uno');
  const c = G.armarCambios({ x: largo, estrategias: [base[0]], plan, contrato, holdMode: 'hedge_mode', nuevoId, valores: { stop: '58000', 'pl:0': '63000' } });
  assert.deepEqual(c[0].plan.objetivos, [63000, 66000]);
});
test('al servidor de avisos no va ni tamaño ni plata', () => {
  const datos = { posiciones: [largo], estrategias: base };
  const [o] = G.paraAvisos(pasar({}, largo, base), datos);
  assert.deepEqual(Object.keys(o).sort(), ['d', 'en', 'ent', 'exp', 'id', 'mk', 's', 'seg', 'src', 'stop', 't', 'te', 'tp']);
  assert.deepEqual(o.tp, [62000, 64000]); assert.equal(o.s, 'BTC'); assert.match(o.id, /^term:/);
});

// ---------- Entradas que esperan ----------
const O = (x) => ({ orderId: '123456789012345', clientOid: 'mia', symbol: 'BTCUSDT', side: 'buy', posSide: 'long', price: '60000', qty: '0.1', stopLoss: '58000', takeProfit: '66000', createdTime: '1000', ...x });
const guardada = { clientOid: 'mia', symbol: 'BTCUSDT', posSide: 'long', vence: 5000, demo: false, creada: 1000 };
test('solo cuentan como entrada las órdenes que abren', () => {
  assert.equal(G.esperando([O(), O({ side: 'sell' }), O({ side: 'sell', posSide: undefined, reduceOnly: 'yes' }), O({ price: '' })]).length, 1);
  assert.equal(G.esperando([O({ side: 'sell', posSide: undefined })])[0].posSide, 'short');
});
test('vencida: solo la propia, en la misma cuenta y pasada la hora', () => {
  const v = (e, o, ahora = 6000, demo = false) => G.vencidas([{ ...guardada, ...e }], [O(o)], { demo, ahora }).length;
  assert.equal(v(), 1);
  assert.equal(v({}, {}, 4999), 0);
  assert.equal(v({}, { clientOid: 'otra' }), 0);
  assert.equal(v({ vence: null }), 0);
  assert.equal(v({}, {}, 6000, true), 0);
});
test('se olvida un día después de vencer, nunca mientras espera', () => {
  assert.equal(G.limpiarEntradas([guardada], [O()], 1e12).length, 1);
  assert.equal(G.limpiarEntradas([guardada], [], 5000 + 864e5 - 1).length, 1);
  assert.equal(G.limpiarEntradas([guardada], [], 5000 + 864e5).length, 0);
});
test('aviso de la entrada: con su vencimiento y sin tamaños', () => {
  const [a] = G.entradasParaAvisos([guardada], [O()], [{ clientOid: 'mia', objetivos: [62000, 64000, 66000] }]);
  assert.deepEqual(a, { id: 'term:BTC:long:o456789012345', s: 'BTC', src: 'salto', mk: 'USDT-FUTURES', d: 1, ent: 60000, stop: 58000, tp: [62000, 64000, 66000], t: 1000, seg: 1000, exp: 5000 });
  assert.ok(!('exp' in G.entradasParaAvisos([], [O()])[0]));
});
test('monedas para el giro: abiertas y en espera, sin repetir', () => {
  assert.deepEqual(G.monedasDe({ posiciones: [largo], ordenes: [O(), O({ symbol: 'ETHUSDT', side: 'sell', posSide: 'short' })] }), [{ sym: 'BTC', pos: 1 }, { sym: 'ETH', pos: -1 }]);
});
