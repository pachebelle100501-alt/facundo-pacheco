// Porcentaje ganado: cuánto creció la cuenta por las operaciones cerradas. Sin red ni pantalla.
// Cada lectura de la cuenta deja una foto del capital en este celular. Lo anterior a la primera foto se estima.

const CADA_MS = 4 * 3600 * 1000;
const MAXIMO = 3000;

/** Capital sin lo que está en juego: lo abierto recién cuenta cuando se cierra. */
export function capitalDe({ patrimonio, posiciones }) {
  const capital = Number(patrimonio) - posiciones.reduce((s, x) => s + (Number(x.unrealisedPnl) || 0), 0);
  return Number.isFinite(capital) && capital > 0 ? capital : null;
}

/** Suma una foto cada 4 horas. Devuelve la misma lista si no hace falta. */
export function anotar(fotos = [], capital, t) {
  if (!capital || (fotos.length && t - fotos.at(-1).t < CADA_MS)) return fotos;
  return [...fotos, { t, c: Number(capital.toFixed(2)) }].slice(-MAXIMO);
}

/** Capital justo antes de cerrar en t, desde la foto anterior más cercana o, si no hay, hacia atrás desde la primera. */
function capitalEn(fotos, operaciones, t) {
  const antes = fotos.findLast((f) => f.t < t);
  const foto = antes || fotos[0];
  const entre = (a, b) => operaciones.filter((o) => o.cerrada > a && o.cerrada < b).reduce((s, o) => s + o.neto, 0);
  if (antes) return { capital: foto.c + entre(foto.t, t), estimado: false };
  // Hacia atrás se descuenta también la que cierra en t.
  const despues = operaciones.filter((o) => o.cerrada >= t && o.cerrada <= foto.t).reduce((s, o) => s + o.neto, 0);
  return { capital: foto.c - despues, estimado: true };
}

/** Porcentaje de lo cerrado desde «desde» hasta «hasta» (sin incluirlo). null si no se puede saber. */
export function porcentaje(fotos, operaciones, desde, hasta = Infinity) {
  if (!fotos?.length) return null;
  const lista = operaciones.filter((o) => o.cerrada >= desde && o.cerrada < hasta);
  let factor = 1;
  let estimado = false;
  for (const o of lista) {
    const x = capitalEn(fotos, operaciones, o.cerrada);
    if (!(x.capital > 0)) return null;
    // Las que cierran en el mismo instante comparten el capital de partida.
    const juntas = lista.filter((y) => y.cerrada === o.cerrada);
    if (juntas[0] !== o) continue;
    factor *= Math.max(0, 1 + juntas.reduce((s, y) => s + y.neto, 0) / x.capital);
    estimado ||= x.estimado;
  }
  return { valor: (factor - 1) * 100, estimado };
}
