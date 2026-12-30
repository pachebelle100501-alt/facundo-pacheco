// node pruebas/objetivos.publicacion.mjs, parado en la app ya parchada. Corre al publicar: si falla, no se publica.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const R = createRequire(join(process.cwd(), 'x.js'))('./saltos-regla.js');
const cerca = (a, b) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v / b[i] - 1) < 1e-6), `${a} no es ${b}`);

/** Precio quieto en 100, salto de volumen en la vela 700, vuelve a la entrada y después sube a `techo`. */
function serie(techo, minimo) {
  const d = { t0: 0, n: 1000, o: [], h: [], l: [], c: [], q: [] };
  const vela = (o, h, l, c, q = 1000) => { d.o.push(o); d.h.push(h); d.l.push(l); d.c.push(c); d.q.push(q); };
  for (let i = 0; i < d.n; i++) {
    if (i === 300) vela(100, 100.1, minimo, 100);
    else if (i < 700) vela(100, 100.1, 99.9, 100);
    else if (i === 700) vela(100, 104.5, 100, 104, 200000);
    else if (i < 710) vela(104, 104.2, 101.5, 103);
    else vela(103, i === 720 ? techo : 104, 102, 103);
  }
  return d;
}
const nivelesDe = (p) => { const r = p.ent - p.stop; return [p.ent + 1.75 * r, p.ent + 5 * r, p.ent * 2]; };

// Compra en rojo y amarillo: siempre tres, en 1,75 y 5 veces el riesgo y +100 %.
const [a] = R.planes(serie(400, 99.9)); cerca(a.tp, nivelesDe(a)); assert.equal(a.est, 'tp3'); assert.equal(a.tps, 3); assert.ok(a.stop < a.ent);
const [b] = R.planes(serie(a.ent + 2 * (a.ent - a.stop), 99.9)); assert.equal(b.tps, 1); assert.equal(b.est, 'entrada'); // después del TP1 el stop pasa a la entrada
// Compra en verde, con el stop cerca y con el stop lejos (ahí el 5 a 1 queda último).
const [c] = R.verdes(serie(400, 99.9), () => 2); cerca(c.tp, nivelesDe(c)); assert.equal(c.est, 'tp3');
const [e] = R.verdes(serie(400, 75), () => 2); const [x1, x5, doble] = nivelesDe(e); assert.ok(x5 > doble); cerca(e.tp, [x1, doble, x5]); assert.equal(e.est, 'tp3');
// El short en contra queda igual: un objetivo, 24 % abajo.
const [s] = R.contra(serie(104, 99.9), () => 30); assert.equal(s.tp.length, 1); assert.ok(Math.abs(s.tp[0] / s.ent - 0.76) < 1e-9);
console.log('objetivos: bien', a.tp, c.tp, e.tp);
