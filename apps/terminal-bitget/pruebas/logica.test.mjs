// node --test pruebas/logica.test.mjs (Node 22 o más). No usa la red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const modulo = (archivo, cambiar = (t) => t) => import(`data:text/javascript,${encodeURIComponent(cambiar(readFileSync(new URL(`../${archivo === 'riesgo.js' ? '' : '../grafico-comun/'}publico/${archivo}`, import.meta.url), 'utf8')))}`);
const R = await modulo('riesgo.js');
const F = await modulo('ficha.js');
const H = await modulo('historia.js', (t) => t.replace("import { historial } from './mercado.js';", 'const historial = (...a) => globalThis.historial(...a);'));
const { partes, leerRss } = createRequire(import.meta.url)('../api/moneda.js');
const DIA = 864e5;

test('MMR: mantenimiento sobre margen efectivo', () => {
  assert.equal(R.leerRiesgo({ mmr: '25', imr: '50', effEquity: '100' }).mmr, 25);
  assert.equal(R.leerRiesgo({ mmr: '0', effEquity: '0' }).mmr, 0);
  assert.equal(R.leerRiesgo({ mmr: '5', effEquity: '0' }).mmr, Infinity);
});
test('MMR: si falta el dato no muestra 0', () => {
  for (const a of [{}, { mmr: '', effEquity: '100' }, { mmr: '5' }, null]) assert.equal(R.leerRiesgo(a).mmr, null);
});
test('MMR con una orden nueva y niveles', () => {
  const r = R.leerRiesgo({ mmr: '10', effEquity: '100' });
  assert.equal(Math.round(R.mmrCon(r, 1000, [{ maxTierValue: '5000', mmr: '0.004' }], { takerFeeRate: '0.0006' }) * 100) / 100, 14.6);
  assert.equal(R.nivelDe(29).clase, 'sube');
  assert.match(R.nivelDe(80).texto, /PELIGRO/);
  assert.match(R.nivelDe(Infinity).texto, /PELIGRO/);
});
test('liquidación más cercana', () => {
  const x = R.masCerca([{ symbol: 'A', liquidationPrice: '50', markPrice: '100' }, { symbol: 'B', liquidationPrice: '110', markPrice: '100' }, { symbol: 'C', liquidationPrice: '', markPrice: '1' }]);
  assert.equal(x.symbol, 'B');
});
for (const [nombre, corrimiento] of [['0 UTC', 0], ['16 UTC', -8 * 36e5]]) {
  test(`semanas de lunes a domingo, día a las ${nombre}`, () => {
    const lunes = Date.UTC(2026, 11, 7) + corrimiento;
    const L = H.semanas(Array.from({ length: 9 }, (_, i) => ({ timestamp: lunes + i * DIA, open: i, high: i + 2, low: i - 1, close: i + 1, volume: 1 })));
    assert.deepEqual(L, [{ timestamp: lunes, open: 0, high: 8, low: -1, close: 7, volume: 7 }, { timestamp: lunes + 7 * DIA, open: 7, high: 10, low: 6, close: 9, volume: 2 }]);
  });
  test(`semanal por tramos: sin huecos, repetidas ni semanas cortadas, día a las ${nombre}`, async () => {
    const hoy = Date.UTC(2026, 11, 29) + corrimiento;
    const alta = hoy - 2400 * DIA;
    const cruda = (t) => [String(t), '1', '2', '0.5', '1', '1'];
    const entre = (a, b) => { const r = []; for (let t = Math.max(a, alta); t <= b; t += DIA) r.push(cruda(t)); return r; };
    globalThis.historial = async (_s, i, paso, n, _sigue, antes) => { assert.equal(i, '1D'); return entre(antes - n * paso, antes); };
    const f = H.crearFuente({ symbol: 'X', marco: '1W', paso: 7 * DIA, mercado: async (_r, { limit }) => entre(hoy - (limit - 1) * DIA, hoy), sigue: () => true });
    let L = await f.abrir();
    let hay = true;
    let vueltas = 0;
    while (hay) { const t = await f.anteriores(); L = [...t.velas, ...L]; hay = t.hay; assert.ok(++vueltas < 10); }
    assert.equal(L[0].timestamp, H.lunesDe(alta));
    for (let i = 1; i < L.length; i++) assert.equal(L[i].timestamp - L[i - 1].timestamp, 7 * DIA);
    for (const v of L.slice(1, -1)) assert.equal(v.volume, 7);
    assert.deepEqual((await f.ultimas()).map((v) => v.timestamp), L.slice(-2).map((v) => v.timestamp));
  });
}
test('ticker con multiplicador y control de precio', () => {
  assert.deepEqual(partes('1000PEPEUSDT'), { ticker: 'PEPE', factor: 1000 });
  assert.deepEqual(partes('1INCHUSDT'), { ticker: '1INCH', factor: 1 });
  assert.deepEqual(partes('BTCUSDT'), { ticker: 'BTC', factor: 1 });
  assert.ok(F.coincide({ precio: 0.00001, factor: 1000 }, 0.0101));
  assert.ok(!F.coincide({ precio: 5, factor: 1 }, 1));
});
test('noticias: solo https, sin la fuente repetida y con entidades', () => {
  const xml = '<rss><item><title>A &amp; B - Diario</title><link>https://a.b/1</link><pubDate>Mon, 28 Dec 2026 10:00:00 GMT</pubDate><source url="https://a.b">Diario</source></item><item><title>x</title><link>javascript:alert(1)</link></item></rss>';
  assert.deepEqual(leerRss(xml, 5), [{ titulo: 'A & B', url: 'https://a.b/1', fuente: 'Diario', fecha: Date.UTC(2026, 11, 28, 10) }]);
});
