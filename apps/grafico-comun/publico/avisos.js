// Alertas de precio puestas en el gráfico. Se guardan como un dibujo más de cada moneda: { id, tipo: 'alerta', p: [{ t, v }], dir, f }.
// dir: desde dónde tiene que llegar el precio ('sube' o 'baja'). f: hora en que sonó.

const CADA_MS = 15 * 1000;

/** Revisa las alertas de una moneda con su precio actual. Devuelve la lista nueva (o la misma) y las que sonaron. */
export function revisar(lista, precio, ahora = Date.now()) {
  const sonaron = [];
  let cambio = false;
  if (!(precio > 0)) return { lista, sonaron };
  const nueva = lista.map((d) => {
    if (d.tipo !== 'alerta' || d.f) return d;
    const v = d.p[0].v;
    if (!d.dir) { cambio = true; return { ...d, dir: v >= precio ? 'sube' : 'baja' }; }
    if (d.dir === 'sube' ? precio < v : precio > v) return d;
    cambio = true;
    sonaron.push({ ...d, f: ahora });
    return sonaron.at(-1);
  });
  return { lista: cambio ? nueva : lista, sonaron };
}

let audio = null;
/** Los navegadores solo dejan sonar si antes hubo un toque: se llama al poner la alerta. */
export function prepararSonido() {
  try { audio ??= new AudioContext(); audio.resume(); } catch { /* sin sonido */ }
}
export function sonar() {
  navigator.vibrate?.([400, 150, 400]);
  if (audio?.state !== 'running') return;
  for (const [i, tono] of [880, 1175, 880, 1175].entries()) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime + i * 0.22;
    o.frequency.value = tono;
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.21);
  }
}

/** Mira las alertas de todas las monedas mientras la app está abierta, aunque no sea la que se está viendo. */
export function vigilar({ mercado, pendientes, alPrecio }) {
  setInterval(async () => {
    const S = pendientes();
    if (!S.length) return;
    try {
      const T = await mercado('tickers', S.length === 1 ? { symbol: S[0] } : {});
      for (const t of T) if (S.includes(t.symbol)) alPrecio(t.symbol, Number(t.lastPrice));
    } catch { /* se reintenta en la próxima vuelta */ }
  }, CADA_MS);
}
