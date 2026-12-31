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

function pagina({ permiso = 'granted', hash = '', mas = {}, antes } = {}) {
  const datos = new Map([['alertasCripto.v1', JSON.stringify({ coins: [], al: [], ch: { saltos: true } })]]);
  if (antes) datos.set('alertasCripto.seguir.v1', JSON.stringify({ ops: antes }));
  const pedidos = []; const oye = {}; const carteles = [];
  const nodo = () => ({ style: {}, setAttribute() {}, append() {}, remove() {}, set textContent(t) { carteles.push(t); } });
  const g = { localStorage: { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) }, location: { hash }, history: { replaceState() {} }, URLSearchParams, JSON, setTimeout() {}, addEventListener() {},
    document: { readyState: 'complete', addEventListener: (n, f) => { const a = oye[n]; oye[n] = (e) => { a?.(e); f(e); }; }, getElementById: () => null, createElement: nodo, body: nodo() }, PushManager: 1, Notification: { permission: permiso },
    navigator: { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ toJSON: () => ({ endpoint: 'x' }) }) } }) } }, fetch: async (u, o) => { pedidos.push(JSON.parse(o.body)); return { ok: true }; } };
  Object.assign(g, { crypto, TextEncoder, TextDecoder, atob, AbortSignal, setInterval() {}, confirm: () => true }, mas);
  g.window = g; vm.runInNewContext(['seguir-solo.js', 'enlazar.js'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')).join('\n'), g);
  const ops = () => JSON.parse(datos.get('alertasCripto.seguir.v1') || '{"ops":[]}').ops;
  return { g, pedidos, carteles, ops, tocar: (p) => oye.click({ target: { closest: (q) => q !== '[data-enlazar]' && ({ dataset: { seguir: JSON.stringify(p) } }) } }), pegar: () => oye.click({ target: { closest: (q) => q === '[data-enlazar]' && {} } }), listo: () => new Promise((f) => setTimeout(f, 20)) };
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

// ---- Una sola lista con lo abierto en Bitget
const J = (x) => JSON.parse(JSON.stringify(x));
const unir = (ops, L) => J(pagina().g.Enlazar.unir(J(ops), { avisos: true, ...L }));
const ya = Date.now(); const hace = ya - H;
const verde = { id: 'verde:SOL:5', s: 'SOL', src: 'salto', mk: 'USDT-FUTURES', d: 1, ent: 100, stop: 95, tp: [108, 125, 200], t: 5, seg: 5, r: { est: 'abierta', te: hace, tps: 0 } };
test('repetidas: queda una por moneda y lado, conserva la señal y va primero', () => {
  const otra = { ...verde, id: 'mia:ADA:1', s: 'ADA' };
  const x = unir([otra, { ...verde, id: 'mia:SOL:7', en: 100 }, verde, { ...verde, id: 'salto:SOL:8' }], { at: ya, ops: [['SOL', 1, 100.1, 95, [108, 125, 200]]] });
  assert.deepEqual(x.map((o) => o.id), ['verde:SOL:5', 'mia:ADA:1']);
  assert.deepEqual([x[0].bit, x[0].en, x[0].te, x[0].stop, x[0].exp, x[0].be], [true, 100.1, hace, 95, null, null]);
  assert.equal(x[1].fin, undefined);
  // La otra dirección no es la misma operación.
  assert.equal(unir([verde], { at: ya, ops: [['SOL', -1, 100, 105, [90]]] }).length, 2);
});
test('abierta a mano, sin stop ni TP: entra igual y queda marcada', () => {
  const [o] = unir([], { at: ya, ops: [['XRP', -1, 2, 0, []]] });
  assert.deepEqual([o.id, o.ss, o.stp, o.stop, o.tp[0], o.te, o.real], [`mia:XRP:${ya}`, true, true, 3, 0.2, ya, true]);
  const [p] = unir([o], { at: ya + 6e4, ops: [['XRP', -1, 2, 0, []]] }); assert.equal(p.te, ya); // no arranca de nuevo en cada lectura
  const [q] = unir([o], { at: ya + 6e4, ops: [['XRP', -1, 2, 2.2, [1.5]]] }); assert.deepEqual([q.te, q.ss, q.stop, q.tp[0], q.id], [ya + 6e4, false, 2.2, 1.5, o.id]);
});
test('stop en la entrada, objetivo cobrado, stop movido y cierre', () => {
  const [o] = unir([verde], { at: ya, ops: [['SOL', 1, 100, 95, [108, 125, 200]]] });
  const [be] = unir([o], { at: ya + 1, ops: [['SOL', 1, 100, 100, [108, 125, 200]]] }); assert.deepEqual([be.be, be.sb, be.stop, be.te], [ya + 1, null, 95, hace]);
  const [mas] = unir([be], { at: ya + 2, ops: [['SOL', 1, 100, 106, [108, 125, 200]]] }); assert.deepEqual([mas.be, mas.sb, mas.stop], [ya + 1, 106, 95]);
  const [cobro] = unir([{ ...o, r: { est: 'abierta', te: hace, tps: 1 } }], { at: ya + 3, ops: [['SOL', 1, 100, 100, [125, 200]]] }); assert.deepEqual([cobro.te, cobro.tp], [hace, [108, 125, 200]]);
  const [movio] = unir([{ ...o, vistos: ['be', 'tp1'] }], { at: ya + 4, ops: [['SOL', 1, 100, 97, [108, 125, 200]]] }); assert.deepEqual([movio.te, movio.stop, movio.vistos], [ya + 4, 97, ['be']]);
  const [fin] = unir([o], { at: ya + 5, ops: [] }); assert.deepEqual([fin.fin, fin.listo, fin.id], ['cerrada', true, 'verde:SOL:5']);
  // Cerrada y abierta de nuevo: es otra, y la vieja queda en Terminadas.
  const x = unir([fin], { at: ya + 6, ops: [['SOL', 1, 110, 100, [120]]] }); assert.equal(x.length, 2); assert.equal(x[0].en, 110); assert.notEqual(x[0].id, x[1].id);
  // La cuenta la dio por terminada, pero Bitget la muestra abierta: sigue.
  const [viva] = unir([{ ...o, r: { est: 'stop', tf: ya, te: hace } }], { at: ya + 3e5, ops: [['SOL', 1, 100, 95, [108, 125, 200]]] }); assert.deepEqual([viva.te, viva.r, viva.fin], [ya + 3e5, undefined, undefined]);
});
test('la terminal cifra, el servidor guarda sin poder leer y la app lo abre', async () => {
  const { mkdtempSync, writeFileSync, copyFileSync } = await import('node:fs'); const { join } = await import('node:path'); const { tmpdir } = await import('node:os'); const { pathToFileURL } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'enlace-')); writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  globalThis.guarda = null; writeFileSync(join(dir, 'permiso.js'), 'export const leerEnlace = async () => globalThis.guarda; export const guardarEnlace = async (x) => { globalThis.guarda = x; };');
  copyFileSync(new URL('../../../terminal-bitget/publico/enlace.js', import.meta.url), join(dir, 'enlace.js'));
  const E = await import(pathToFileURL(join(dir, 'enlace.js')));
  const m = { exports: async (q, r) => r.status(200).json({ ops: 'original' }) };
  vm.runInNewContext(readFileSync(new URL('../enlace-api.js', import.meta.url), 'utf8'), { module: m, require() { throw Error('no'); }, Map, Promise, setTimeout, Error, Object, JSON });
  const cuerpos = [];
  const buzon = async (u, o) => { cuerpos.push(o.body); let c = 200; let j; await m.exports({ method: 'POST', body: JSON.parse(o.body) }, { setHeader() {}, status(x) { c = x; return this; }, json(x) { j = x; } }); return { ok: c === 200, status: c, json: async () => j }; };
  globalThis.fetch = buzon;
  assert.equal(await E.publicar([], { hora: ya, avisos: true }), null); // sin enlazar no manda nada
  const url = await E.direccion(); assert.match(url, /#enlace=[A-Za-z0-9_-]{43}$/); assert.equal(await E.direccion(), url);
  await E.publicar([['SOL', 1, 100, 95, [108]]], { hora: ya, avisos: true });
  await E.publicar([['SOL', 1, 100, 95, [108]]], { hora: ya + 1000, avisos: true }); assert.equal(cuerpos.length, 1); // igual: no repite
  assert.ok(!/"SOL|\[108/.test(cuerpos[0])); assert.ok(!cuerpos[0].includes(url.slice(-43)));
  const x = pagina({ hash: new URL(url).hash, antes: [{ ...verde, id: 'mia:SOL:1' }, verde], mas: { fetch: buzon } });
  for (let i = 0; i < 40 && x.ops().length !== 1; i++) await new Promise((f) => setTimeout(f, 25));
  assert.deepEqual(x.ops().map((o) => [o.id, o.bit]), [['verde:SOL:5', true]]); assert.match(x.g.Enlazar.estado(), /leída recién/);
  const y = pagina({ mas: { fetch: buzon, prompt: () => ` ${url} ` } }); assert.equal(y.g.Enlazar.enlazada(), false);
  y.pegar(); for (let i = 0; i < 40 && !y.ops().length; i++) await new Promise((f) => setTimeout(f, 25)); assert.equal(y.ops()[0].s, 'SOL'); // pegado a mano
  x.tocar({ ...senal, t: 99 }); assert.equal(x.ops().length, 1); // ya está abierta: la señal no la repite
  assert.equal((await buzon('', { body: JSON.stringify({ enlace: { id: 'x' } }) })).status, 400);
  assert.equal((await (await buzon('', { body: '{"ops":[]}' })).json()).ops, 'original');
});

// ---- En contra, parcial y zonas
// Techo en 110 y piso en 97: el precio va y viene cinco veces.
const cuatro = Array.from({ length: 60 }, (_, i) => { const m = 103.5 + 6 * Math.sin((i / 12) * 2 * Math.PI); return [T - (61 - i) * 4 * H, m, m + 0.5, m - 0.5, m]; });
test('zonas: dónde ya se dio vuelta, arriba y abajo', () => {
  const z = C.zonas(cuatro, 102, 1); assert.ok(z.favor.lo > 109 && z.favor.hi <= 110, JSON.stringify(z)); assert.ok(z.contra.hi < 98); assert.ok(z.favor.n >= 4);
  assert.equal(C.zonas(cuatro, 102, -1).favor.hi, z.contra.hi); assert.equal(C.zonas(cuatro.slice(0, 5), 102, 1), null);
});
test('en contra: avisa una vez a mitad de camino del stop y dice dónde puede rebotar', () => {
  const x = C.mirar(op, r({ p: 97.4 }), [vela(1, 101, 98), vela(2, 99, 97.4), vela(3, 99, 97)], [], T + 4 * H, cuatro);
  assert.equal(claves(x), 'contra'); assert.equal(x.avisos[0].t, T + 2 * H); assert.match(x.avisos[0].body, /mitad del camino a tu stop.*rebotar.*no lo alejes/); assert.equal(x.consejo.c, 'contra');
  const sin = C.mirar({ ...op, stop: 50, ss: true }, r({ p: 96.5 }), [vela(1, 101, 96.5)], [], T + 4 * H, cuatro);
  assert.match(sin.avisos[0].body, /3 % en contra.*ponele uno/); assert.doesNotMatch(sin.avisos[0].body, /en 50/);
  assert.equal(claves(C.mirar({ ...op, be: T }, r({ p: 98 }), [vela(1, 101, 97)], [], T + 4 * H, cuatro)), '');
});
test('parcial: al llegar con ganancia a una zona donde ya frenó', () => {
  const ahora = T + 4 * H; const v = [[ahora - 6e5, 108, 110.2, 107, 109.6]];
  const x = C.mirar({ ...op, be: T }, r({ p: 108.9 }), v, [], ahora, cuatro);
  assert.equal(claves(x), 'parcial'); assert.match(x.avisos[0].body, /25 o 50 %/);
  assert.equal(claves(C.mirar({ ...op, stop: 85, be: T }, r({ p: 108.9 }), v, [], ahora, cuatro)), ''); // no llega a 1 vez el riesgo
});
test('avisos de lo abierto: no repite los de la terminal ni pide cerrar a mano', () => {
  const A = ['entrada', 'tp1', 'tp2', 'giro5', 'be', 'stop'].map((k) => ({ k, title: 'SOL: x', body: 'Llegó. Cerrá tu long en Bitget.' }));
  assert.equal(C.limpiar(op, A).length, 6);
  const x = C.limpiar({ ...op, bit: true, bt: true }, A); assert.deepEqual(x.map((a) => a.k), ['tp2', 'be', 'stop']); assert.match(x[2].body, /Tu orden en Bitget la cierra/);
  assert.deepEqual(C.limpiar({ ...op, bit: true, ss: true, stp: true }, A).map((a) => a.k), ['giro5', 'be']);
  assert.equal(C.limpiar({ ...op, bit: true, ss: true, stp: true }, [{ k: 'sigue', title: 'x', body: 'Vas +1,0 %. Podés mantenerte: falta TP1 1.000, stop 50. El volumen no asegura que siga subiendo.' }])[0].body, 'Vas +1,0 %. Podés mantenerte. El volumen no asegura que siga subiendo.');
});
