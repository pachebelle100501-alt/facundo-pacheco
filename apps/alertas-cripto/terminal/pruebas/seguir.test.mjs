// node --test pruebas/seguir.test.mjs. No usa la red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const C = createRequire(import.meta.url)('../seguir-consejo.js');
const H = 36e5;
const T = 1000 * H;
const op = { id: 'salto:SOL:1', s: 'SOL', src: 'salto', mk: 'USDT-FUTURES', d: 1, ent: 100, stop: 95, tp: [108.75, 125, 200] };
const r = (mas = {}) => ({ en: 100, te: T, p: 102, fin: false, ev: [{ k: 'entrada', t: T }], ...mas });
const horas = (texto) => [...texto].map((c, i) => ({ t: T + (i - 1) * H, giro: c === 'x', p: 101, ema: 102 }));
const vela = (h, alto, bajo = 99) => [T + h * H, 100, alto, bajo, 100];
const claves = (x) => x.avisos.map((a) => a.k.replace(/\d+$/, '')).join();

test('giro: avisa cuando empieza, una vez, y cuando se deshace', () => {
  const x = C.mirar(op, r(), [], horas('..xx.x..'), T + 9 * H);
  assert.equal(claves(x), 'giro,firme');
  assert.equal(x.avisos[0].title, 'SOL: señal de salida por giro');
  assert.equal(x.avisos[1].title, 'SOL: podés mantener');
  assert.equal(x.consejo.c, 'mantener');
  assert.equal(C.mirar(op, r(), [], horas('...x'), T + 9 * H).consejo.c, 'salir');
  assert.equal(claves(C.mirar(op, r(), [], horas('xxxx'), T + 9 * H)), ''); // ya venía girado al entrar
});
test('break even: una vez, a 1 a 1, y deja de sugerirlo cuando se marca', () => {
  const v = [vela(1, 104), vela(2, 105.5), vela(3, 107)];
  const x = C.mirar(op, r({ p: 106 }), v, horas('...'), T + 4 * H);
  assert.equal(claves(x), 'be'); assert.equal(x.avisos[0].t, T + 2 * H); assert.equal(x.consejo.c, 'be');
  const y = C.mirar({ ...op, be: T + 3 * H }, r({ p: 106 }), v, horas('...'), T + 4 * H);
  assert.equal(y.avisos[0].k, 'be'); assert.match(y.consejo.txt, /stop en tu entrada/);
  assert.equal(claves(C.mirar(op, r({ ev: [{ k: 'tp1', t: T + H }] }), v, [], T + 4 * H)), ''); // ya cobró: el plan lo pasó
  const corto = C.mirar({ ...op, d: -1, stop: 105, tp: [90] }, r({ p: 94 }), [vela(1, 101, 94.9)], [], T + 4 * H);
  assert.equal(claves(corto), 'be');
});
test('nada para las de la terminal, las que esperan ni después de cerrar', () => {
  assert.equal(C.mirar({ ...op, id: 'term:SOL:long:1' }, r(), [vela(1, 120)], horas('..xx')).consejo, null);
  assert.equal(C.mirar(op, r({ en: null }), [vela(1, 120)], horas('..xx')).avisos.length, 0);
  const f = C.mirar(op, r({ fin: true, tf: T + 2 * H }), [vela(3, 120)], horas('.....x'), T + 9 * H);
  assert.equal(f.avisos.length, 0); assert.equal(f.consejo, null);
});

function pagina({ permiso = 'granted', hash = '' } = {}) {
  const datos = new Map([['alertasCripto.v1', JSON.stringify({ coins: [], al: [], ch: { saltos: true } })]]);
  const pedidos = []; const oye = {}; const carteles = [];
  const nodo = () => ({ style: {}, setAttribute() {}, append() {}, remove() {}, set textContent(t) { carteles.push(t); } });
  const g = { localStorage: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) }, location: { hash }, history: { replaceState() {} }, URLSearchParams, JSON, setTimeout() {}, addEventListener() {},
    document: { readyState: 'complete', addEventListener: (n, f) => { oye[n] = f; }, getElementById: () => null, createElement: nodo, body: nodo() }, PushManager: 1, Notification: { permission: permiso },
    navigator: { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'x' }) }) } }) } }, fetch: async (u, o) => { pedidos.push(JSON.parse(o.body)); return { ok: true }; } };
  g.window = g; vm.runInNewContext(readFileSync(new URL('../seguir-solo.js', import.meta.url), 'utf8'), g);
  const ops = () => JSON.parse(datos.get('alertasCripto.seguir.v1') || '{"ops":[]}').ops;
  return { g, pedidos, carteles, ops, tocar: (p) => oye.click({ target: { closest: () => ({ dataset: { seguir: JSON.stringify(p) } }) } }), listo: () => new Promise((f) => setTimeout(f, 20)) };
}
const senal = { origen: 'verde', s: 'SOLUSDT', d: 1, ent: 100, stop: 95, tp: [108, 125, 200], vence: Date.now() + H, t: 1234567 };

test('tocar «Operar en Bitget» la suma y la manda al servidor de avisos, sin repetir', async () => {
  const x = pagina(); x.tocar(senal); await x.listo();
  const [o] = x.ops(); assert.equal(o.id, 'verde:SOL:1234567'); assert.equal(o.exp, senal.vence); assert.equal(o.en, undefined);
  assert.equal(x.pedidos.length, 1); assert.equal(x.pedidos[0].channels.seguir[0].id, o.id); assert.equal(x.pedidos[0].channels.saltos, true);
  x.tocar(senal); await x.listo(); assert.equal(x.ops().length, 1); assert.match(x.carteles.at(-1), /ya está/);
  x.tocar({ ...senal, origen: 'latino', mk: 'SPOT', tp: [120] }); await x.listo(); assert.equal(x.ops()[0].id, 'tl:SOL:s:1:1234567');
  x.tocar({ ...senal, origen: 'propia', vence: null, stop: 90 }); await x.listo(); assert.equal(x.ops()[0].id, 'mia:SOL:1234567'); assert.equal(x.ops()[0].exp, undefined);
});
test('sin avisos activados queda guardada y lo dice', async () => {
  const x = pagina({ permiso: 'default' }); x.tocar(senal); await x.listo();
  assert.equal(x.ops().length, 1); assert.equal(x.pedidos.length, 0); assert.ok(x.carteles.some((t) => /activar los avisos/.test(t)));
});
test('las posiciones de la terminal entran con la entrada real y reemplazan a la señal', async () => {
  const x = pagina({ hash: '#seguir=SOL,long,101.5,95,108/125;PEPE,short,0.00001,0.000011,9e-7;MAL,long,1,2,3' }); await x.listo();
  assert.deepEqual(x.ops().map((o) => [o.s, o.d, o.en, o.tp.length]).sort(), [['PEPE', -1, 0.00001, 1], ['SOL', 1, 101.5, 2]]);
  const y = pagina(); y.tocar(senal); y.g.SeguirSolo.sumar(y.g.SeguirSolo.deEnlace('#seguir=SOL,long,101.5,95,108')); assert.equal(y.ops().length, 1); assert.equal(y.ops()[0].en, 101.5);
  assert.equal(pagina({ hash: '#radar' }).ops().length, 0);
});
