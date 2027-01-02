// node pruebas/seguir.publicacion.mjs, parado en la app ya parchada. Corre al publicar: si falla, no se publica. No usa la red.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';

const pide = createRequire(join(process.cwd(), 'x.js'));
const R = pide('./seguir-regla.js');
const api = pide('./api/seguir.js');
const MIN = 6e4; const H = 36e5; const ahora = Date.now();

// Regla: las propias duran 30 días y el stop en la entrada, si lo marcó, corta ahí.
const T = 1000 * H;
const v = (m, o, h, l, c) => [T + m * MIN, o, h, l, c, 1];
const mia = { id: 'mia:SOL:1', s: 'SOL', src: 'salto', mk: 'USDT-FUTURES', d: 1, ent: 100, stop: 95, tp: [108, 125], t: T };
const velas = [v(0, 100, 101, 99, 100), v(1, 100, 106, 100, 105), v(2, 105, 105, 99.5, 100), v(3, 100, 101, 94, 95)];
assert.equal(R.evaluar(mia, velas, [], T + 4 * MIN).est, 'stop');
const conBe = R.evaluar({ ...mia, be: T + 1.5 * MIN }, velas, [], T + 4 * MIN);
assert.equal(conBe.est, 'vuelta'); assert.match(R.mensaje(mia, conBe.ev.at(-1), conBe).body, /^Volvió a tu entrada/);
assert.equal(R.evaluar(mia, velas.slice(0, 2), [], T + 48 * H).est, 'abierta');
assert.equal(R.evaluar({ ...mia, id: 'salto:SOL:1' }, velas.slice(0, 2), [], T + 48 * H).est, 'cierre');
const cobro = R.evaluar({ ...mia, fijo: true }, [velas[0], v(1, 100, 109, 100, 108)], [], T + 2 * MIN);
assert.match(R.mensaje({ ...mia, fijo: true }, cobro.ev.at(-1), cobro).body, /pasar el stop a tu entrada, 100/);
const term = { ...mia, id: 'term:SOL:long:1', fijo: true };
assert.match(R.mensaje(term, cobro.ev.at(-1), cobro).body, /El stop queda donde está/);

// Servidor: sube 1 a 1 y después se da vuelta con fuerza en 1 h.
const hora0 = Math.floor(ahora / H) * H; const te = hora0 - 20 * H;
const precio = (t) => { const h = (t - te) / H; return h < 0 ? 100 + h * 0.05 : h < 6 ? 100 + h : 106 - (h - 6) * 0.7; };
globalThis.fetch = async (u) => {
  const q = new URL(u).searchParams; const g = q.get('granularity') || q.get('interval');
  const paso = /^15m/.test(g) ? 15 * MIN : /^1m/.test(g) ? MIN : H;
  const fin = Math.min(+(q.get('endTime') || ahora), ahora); const ini = +(q.get('startTime') || fin - 499 * paso);
  const L = []; for (let t = Math.ceil(ini / paso) * paso; t <= fin; t += paso) { const a = precio(t); const b = precio(t + paso); L.push([t, a, Math.max(a, b) + 0.05, Math.min(a, b) - 0.05, b, 100, 1e4].map(String)); }
  return { status: 200, json: async () => ({ code: '00000', data: u.includes('/v3/') ? L.reverse() : L }) };
};
const llamar = async (ops) => { let j; await api({ method: 'POST', body: { ops } }, { setHeader() {}, status() { return this; }, json(x) { j = x; } }); return j.ops; };
const base = { s: 'SOL', src: 'salto', mk: 'USDT-FUTURES', d: 1, ent: 100, stop: 95, tp: [120, 130, 200], t: te, seg: te, en: 100, te };
const [a, b, c] = await llamar([{ ...base, id: `verde:SOL:${te}` }, { ...base, id: 'term:SOL:long:1' }, { ...base, id: `mia:SOL:${te}`, be: hora0 - H }]);
const claves = (x) => x.avisos.map((y) => y.k.replace(/\d+$/, ''));
assert.equal(a.sinGiro, false); assert.ok(claves(a).includes('be'), claves(a).join()); assert.ok(claves(a).includes('giro'), claves(a).join()); assert.equal(a.consejo.c, 'salir');
assert.ok(!claves(b).some((k) => ['be', 'giro', 'firme'].includes(k))); assert.equal(b.consejo, null);
assert.equal(c.st, 100); assert.ok(!c.error);

// Lo abierto en Bitget: sin los avisos que ya da la terminal, con zonas de 4 h, y el buzón del enlace.
const [z, y0] = await llamar([{ ...base, id: 'mia:SOL:9', bit: true, bt: true, ss: false, stp: false }, { ...base, id: 'mia:SOL:8', stop: 50, ss: true, bit: true, tp: [1000], stp: true }]);
assert.ok(!claves(z).some((k) => ['entrada', 'giro'].includes(k)), claves(z).join()); assert.ok(claves(z).includes('be')); assert.ok('zonas' in z);
assert.ok(!claves(y0).includes('be'), claves(y0).join()); assert.match(y0.consejo.txt, /stop/); assert.doesNotMatch(JSON.stringify(y0.avisos) + y0.consejo.txt, /(stop|en),? 50\b/);
assert.equal(R.evaluar({ ...mia, be: T, sb: 103 }, velas, [], T + 4 * MIN).res > 0, true); // stop con ganancia
{ let c; let j; const res = { setHeader() {}, status(x) { c = x; return this; }, json(x) { j = x; } }; await api({ method: 'POST', body: { enlace: { id: 'zz' } } }, res); assert.equal(c, 400); assert.ok(j.error); }

// Compras en verde para la terminal: solo las nuevas y vivas, con el enlace entero, y sin molestar al resto de las operaciones.
const VA = pide('./verde-auto.js');
const verde = { s: 'PEPE', g: 1, t: ahora - 10 * MIN, ent: 0.00000123, stop: 0.0000011, tp: [0.0000014, 0.0000018, 0.00000246], tps: 0, est: 'abierta' };
const lectura = { at: ahora, verdes: [verde, { ...verde, s: 'VIEJA', t: ahora - 2 * H }, { ...verde, s: 'ANTES', t: ahora - 50 * MIN }, { ...verde, s: 'STOP', tf: ahora, est: 'stop' }, { ...verde, s: 'COBRO', tps: 1 }], planes: [{ ...verde, s: 'AMARILLA', g: 0 }] };
const pedida = { id: 'auto:verde', s: 'VERDE', src: 'salto', t: ahora - 40 * MIN, seg: ahora - 40 * MIN };
const { avisos: verdes } = await VA.responder(pedida, ahora, async () => lectura);
assert.deepEqual(verdes.map((y) => y.title), ['PEPE: compra en verde']);
assert.equal(verdes[0].url, `/#senal=verde&s=PEPEUSDT&d=long&e=0.00000123&st=0.0000011&tp=0.0000014,0.0000018,0.00000246&v=${verde.t + 5 * MIN + 12 * H}&t=${verde.t}`);
assert.ok((await VA.responder(pedida, ahora, async () => null)).error);
const conVerde = await llamar([pedida, { ...base, id: 'term:SOL:long:1' }]);
assert.deepEqual(conVerde.map((y) => y.id), ['auto:verde', 'term:SOL:long:1']); assert.equal(conVerde[1].est, b.est);
assert.deepEqual((await llamar([pedida])).map((y) => y.id), ['auto:verde']);

// Botón: el enlace a la terminal no cambia y lleva los datos para seguirla.
const w = {}; w.window = w; Object.assign(w, { URLSearchParams, document: { readyState: 'complete', addEventListener() {} }, location: { hash: '' }, addEventListener() {}, setInterval() {} });
vm.runInNewContext(readFileSync('terminal-real.js', 'utf8'), w);
const html = w.TerminalReal.boton({ origen: 'verde', s: 'SOLUSDT', d: 1, ent: 100, stop: 95, tp: [108], vence: 5, t: 7 });
const dato = /data-seguir="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"');
assert.equal(w.SeguirSolo.operacion(JSON.parse(dato)).id, 'verde:SOL:7'); assert.match(html, /#senal=verde&amp;s=SOLUSDT/);

// Lista de la app: dibuja el consejo y el botón del stop.
const guardado = { 'alertasCripto.seguir.v1': JSON.stringify({ ops: [{ ...base, id: 'mia:SOL:7', bit: true, bt: true }, { ...base, id: 'mia:ADA:7', s: 'ADA', stop: 50, ss: true, stp: true, bit: true, tp: [1000] }, { ...base, id: `verde:SOL:${te}` }] }) };
const partes = {}; let avisos = 0; const eventos = {};
const nodo = () => ({ dataset: {}, addEventListener() {}, insertAdjacentHTML() {}, querySelector: (s) => (partes[s] ??= {}), querySelectorAll: () => [], prepend() {}, setAttribute() {} });
const S = { ch: {} };
const p = { document: { readyState: 'complete', hidden: false, head: nodo(), createElement: nodo, getElementById: (i) => (i === 'radar' ? nodo() : null), querySelector: (s) => (s === '.app-tabs' ? nodo() : null), querySelectorAll: () => [], addEventListener: (n, f) => { eventos[n] = f; } },
  localStorage: { getItem: (k) => guardado[k] ?? null, setItem: (k, x) => { guardado[k] = x; } }, setInterval() {}, setTimeout() {}, MutationObserver: class { observe() {} }, addEventListener() {}, AbortSignal, notify: () => { avisos++; }, alertasApp: { S, save() {} },
  fetch: async (u, o) => ({ ok: true, json: async () => ({ ops: await llamar(JSON.parse(o.body).ops) }) }), toast() {}, console, Date, JSON };
p.Enlazar = { enlazada: () => true, estado: () => 'Enlazada con Bitget, leída recién.' }; p.window = p; vm.runInNewContext(readFileSync('seguimiento.js', 'utf8'), p);
const espera = async (f) => { for (let i = 0; i < 80 && !f(); i++) await new Promise((x) => setTimeout(x, 50)); assert.ok(f(), 'no llegó a dibujarse'); };
await espera(() => /data-consejo/.test(partes['[data-b]']?.innerHTML || ''));
assert.match(partes['[data-b]'].innerHTML, /Giro en contra en 1 h/);
console.log(partes['[data-b]'].innerHTML.replace(/\s+/g, ' '));
p.Seguimiento.proteger(`verde:SOL:${te}`, hora0 - H); p.Seguimiento.releer();
assert.equal(S.ch.seguir[2].be, hora0 - H); assert.equal(S.ch.seguir[1].ss, true);
for (const t of [/Abierta en Bitget/, /Enlazada con Bitget/, /sin posición en Bitget/, /sin poner/, /Sin TP puesto/, /Manejarla en Bitget/]) assert.match(partes['[data-b]'].innerHTML, t); assert.equal(typeof avisos, 'number');
console.log('seguimiento bien');
