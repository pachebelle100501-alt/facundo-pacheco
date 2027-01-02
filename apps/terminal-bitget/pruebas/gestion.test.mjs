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
test('después del TP1 ningún cambio pide más que lo que queda (Bitget 25157)', () => {
  for (const x of [{ ...largo, total: '0.2' }, { ...corto, total: '0.2' }]) {
    const d = x.posSide === 'long' ? 1 : -1;
    const puestas = [E('S', { posSide: x.posSide, qty: '0.3', stopLoss: String(60000 - d * 2000), takeProfit: String(60000 + d * 6000) }), E('B', { posSide: x.posSide, qty: '0.1', takeProfit: String(60000 + d * 4000) })];
    const be = G.armarBe({ x, estrategias: puestas, contrato, holdMode: 'hedge_mode', nuevoId });
    assert.equal(be.length, 1);
    assert.equal(be[0].datos.orderId, 'S'); assert.equal(be[0].datos.qty, '0.2'); assert.equal(Number(be[0].datos.takeProfit), 60000 + d * 6000);
    const editar = G.armarCambios({ x, estrategias: puestas, plan: null, contrato, holdMode: 'hedge_mode', nuevoId, valores: { stop: String(60000 - d * 1000), 'tp:B': String(60000 + d * 4500), 'tp:S': String(60000 + d * 7000) } });
    assert.deepEqual(editar.map((c) => [c.datos.orderId, c.datos.qty]).sort(), [['B', '0.1'], ['S', '0.2']]);
  }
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

test('cuánto se gana con cada TP y cuánto se pierde con el stop', () => {
  const x = { ...largo, avgPrice: '60000' };
  const en = (id, v, mas = {}) => G.resultadoEn({ x, estrategias: base, plan: null, ...mas }, id, v);
  const cerca = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} no es ${b}`);
  cerca(en('tp:A', 62000).usdt, 200);
  cerca(en('tp:S', 66000).usdt, 600); // cierra lo que dejan los otros dos
  cerca(en('tp:S', 63000).usdt, 600); // antes que el TP2: se lleva 0,2
  cerca(en('stop', 58000).usdt, -600);
  cerca(en('stop', 60500).usdt, 150); // stop en ganancia
  assert.equal(en('tp:no', 1), null);
  const s = { ...x, posSide: 'short' };
  const deS = base.map((e) => ({ ...e, posSide: 'short', ...(e.takeProfit && { takeProfit: String(120000 - e.takeProfit) }), ...(e.stopLoss && { stopLoss: '62000' }) }));
  cerca(G.resultadoEn({ x: s, estrategias: deS, plan: null }, 'tp:A', 58000).usdt, 200);
  cerca(G.resultadoEn({ x: s, estrategias: deS, plan: null }, 'stop', 62000).usdt, -600);
  // Dos TP sin poner: tercios, y avisa que es aproximado.
  const plan = { objetivos: [62000, 64000, 66000], puestos: [], fallas: {} };
  const solo = { estrategias: [base[0]], plan };
  cerca(en('pl:0', 62000, solo).usdt, 200);
  cerca(en('tp:S', 66000, solo).usdt, 600);
  assert.ok(en('pl:0', 62000, solo).aprox && en('tp:S', 66000, solo).aprox && !en('stop', 58000, solo).aprox);
});

test('cómo queda la operación después de los cambios', () => {
  const x = { ...largo, avgPrice: '60000' };
  const ver = (valores) => G.comoQueda({ x, estrategias: base, plan: null, cambios: cambios(valores) });
  const uno = ver({ 'tp:A': '63000', stop: '59000' });
  assert.deepEqual(uno.tps.map((t) => [t.nombre, t.id, Math.round(t.usdt)]), [['TP1', 'tp:A', 300], ['TP2', 'tp:B', 400], ['TP3', 'tp:S', 600]]);
  assert.equal(Math.round(uno.todos.usdt), 1300);
  assert.equal(Math.round(uno.stop.usdt), -300);
  assert.equal(Math.round(ver({ 'tp:A': '' }).todos.usdt), 400 + 1200);
  assert.equal(Math.round(ver({ nuevo: '61500', parte: '10' }).todos.usdt), 45 + 200 + 400 + 420);
});

test('lo que está en juego: stop, todos los TP y ratio', () => {
  const x = { ...largo, avgPrice: '60000' };
  const ver = (estrategias, plan = null) => G.cuentasDe({ x, estrategias, plan });
  const c = ver(base);
  assert.deepEqual([c.stop.usdt, c.todos.usdt, c.cuantos, c.ratio, c.cierran].map((v) => +v.toFixed(6)), [-600, 1200, 3, 2, 1]);
  assert.equal(ver([base[1]]).ratio, null); // sin stop
  assert.equal(ver([E('S', { stopLoss: '58000' })]).todos, null);
  assert.equal(ver([E('S', { stopLoss: '60000' }), base[1]]).ratio, null); // en break even no hay riesgo
  assert.ok(Math.abs(ver([E('S', { stopLoss: '58000' }), base[1]]).cierran - 1 / 3) < 1e-6);
  const o = { symbol: 'BTCUSDT', side: 'sell', posSide: 'short', price: '100', qty: '3', stopLoss: '110', takeProfit: '70' };
  const [e] = G.esperando([o]);
  assert.equal(G.cuentasDeOrden(e, null).ratio, 3);
  const q = G.cuentasDeOrden(e, { objetivos: ['90', '80', '70'] });
  assert.deepEqual([q.stop.usdt, q.todos.usdt, q.ratio, q.todos.aprox], [-30, 60, 2, true]);
});
test('ratio antes de abrir, solo con precios bien puestos', () => {
  const r = (posSide, stop, objetivos, ent = 100) => G.ratioDePlan({ posSide, stop, objetivos }, ent);
  assert.equal(r('long', 90, [110, 130]), 2);
  assert.equal(r('short', 110, [80]), 2);
  for (const mal of [r('long', 110, [120]), r('long', 90, [95]), r('long', 90, []), r('long', null, [120]), r('long', 90, [120], null)]) assert.equal(mal, null);
});

test('posiciones de mayor a menor por tamaño, PNL o ROI, y filtradas', () => {
  const P = (symbol, total, avgPrice, markPrice, leverage, unrealisedPnl) => ({ symbol, total, avgPrice, markPrice, leverage, unrealisedPnl });
  const lista = [P('A', '1', '100', '110', '2', '10'), P('B', '10', '100', '99', '5', '-10'), P('C', '2', '50', '52', '20', '4'), P('D', '1', '1', '1', '', '0')];
  const ver = (x) => G.ordenarPosiciones(lista, x).map((y) => y.symbol).join('');
  assert.equal(ver({ por: 'tam' }), 'BACD');
  assert.equal(ver({ por: 'pnl' }), 'ACDB');
  assert.equal(ver({ por: 'roi' }), 'CABD'); // sin apalancamiento va al final
  assert.equal(ver({ por: 'pnl', ver: 'gana' }), 'AC');
  assert.equal(ver({ ver: 'pierde' }), 'B');
  assert.equal(ver({ por: 'otra' }), 'BACD');
  assert.equal(G.roiDe(lista[0]), 20);
});

test('editar una orden que espera: solo lo que cambia, siempre con el stop', () => {
  const o = { orderId: '7', symbol: 'BTCUSDT', side: 'buy', posSide: 'long', price: '60000', qty: '0.3', stopLoss: '58000', takeProfit: '66000', clientOid: 'c' };
  const plan = { clientOid: 'c', objetivos: [62000, 64000, 66000] };
  const armar = (orden, tps, mas = {}) => G.armarEdicion({ o, plan, objetivos: tps, ...mas, apertura: { orden: { price: '60000.0', qty: '0.300', stopLoss: '58000.0', takeProfit: '66000.0', ...orden }, partes: tps.map((precio) => ({ precio })) } });
  assert.deepEqual(armar({}, plan.objetivos), { textos: [], datos: null, objetivos: plan.objetivos });
  assert.deepEqual(armar({ price: '59000.0' }, plan.objetivos).datos, { category: 'USDT-FUTURES', symbol: 'BTCUSDT', orderId: '7', price: '59000.0', qty: '0.300', stopLoss: '58000.0', slOrderType: 'market' });
  const uno = armar({}, [62500, 64000, 66000]);
  assert.equal(uno.datos, null); // el TP1 espera en el celular
  assert.equal(uno.textos.length, 1);
  assert.equal(armar({ takeProfit: '67000.0' }, [62000, 64000, 67000]).datos.takeProfit, '67000.0');
  assert.match(armar({}, [66000]).textos.join(), /Quedan 1 TP/);
  assert.throws(() => armar({ takeProfit: null }, []), /no sacar/);
  assert.throws(() => armar({}, plan.objetivos, { o: { ...o, cumExecQty: '0.3' } }), /Ya entraron/);
  assert.throws(() => G.armarEdicion({ o, plan, objetivos: [1, 2], apertura: { orden: {}, partes: [{ precio: 1 }] } }), /entran 1 TP/);
  assert.ok(G.yaCambio({ ...o, price: '59000' }, { price: '59000.0', stopLoss: '58000.0' }) && !G.yaCambio(o, { price: '59000.0' }));
});

test('editar con las cuentas reales de una orden nueva', { skip: !process.env.PUBLICO }, async () => {
  const L = await import(pathToFileURL(join(dir, 'logica.js')));
  copyFileSync(join(process.env.PUBLICO, 'parciales.js'), join(dir, 'parciales.js'));
  const { repartir, crearPlan } = await import(pathToFileURL(join(dir, 'parciales.js')));
  const c = { ...contrato, symbol: 'BTCUSDT', status: 'online', maxLeverage: '100', takerFeeRate: '0.0006', maxOrderQty: '100' };
  const o = { orderId: '7', symbol: 'BTCUSDT', side: 'buy', posSide: 'long', price: '60000', qty: '0.3', stopLoss: '58000', takeProfit: '66000', clientOid: 'c' };
  const abrir = (precio, cantidad, objetivos, stop = 58000) => L.armarApertura({ contrato: c, precioActual: 61000, posSide: 'long', tipo: 'limit', precio, stop, objetivos, repartir, tramos: [{ maxTierValue: '1000000', leverage: '100', mmr: '0.004' }],
    patrimonio: 10000, usdt: cantidad * precio, apalancamiento: 1, holdMode: 'hedge_mode', clientOid: 'x' });
  const tps = [62000, 64000, 66000];
  // La cantidad no se pierde al pasar por USDT.
  for (const [v, q] of [[60000, 0.3], [59123.4, 0.287], [57999.9, 0.001], [33333.3, 0.777]]) assert.equal(Number(abrir(v, q, [], v * 0.97).orden.qty), q);
  const plan = crearPlan({ orden: o, partes: abrir(60000, 0.3, tps).partes, posSide: 'long', contrato: c, demo: true, ahora: 1 });
  assert.equal(G.armarEdicion({ o, plan, objetivos: tps, apertura: abrir(60000, 0.3, tps) }).textos.length, 0);
  assert.deepEqual(G.armarEdicion({ o, plan, objetivos: tps, apertura: abrir(59500, 0.2, tps) }).textos, ['Entrada: de 60.000 a 59.500', 'Cantidad: de 0,3 a 0,2']);
  assert.throws(() => abrir(57000, 0.3, tps), /stop/);
});

test('posiciones para la app de alertas: todas, solo precios, con lo que falta en cero', () => {
  const van = G.paraEnlace({ posiciones: [largo, { ...corto, symbol: 'SOLUSDT' }], estrategias: base });
  assert.deepEqual(van[0], ['BTC', 1, 60000.04, 58000, [62000, 64000, 66000]]);
  assert.deepEqual([van[1][0], van[1][1], van[1][3], van[1][4]], ['SOL', -1, 0, []]);
});
