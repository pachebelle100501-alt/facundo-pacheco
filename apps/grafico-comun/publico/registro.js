// Registro de operaciones cerradas: marcas de entrada y salida en el gráfico, y resumen de aciertos de la moneda.
// Cada operación: { t, f, d, ent, sal, pct, r, tp, tipo }. t y f: cuándo entró y salió. pct: resultado en %. r: resultado en veces lo arriesgado, o null. tp: llegó al TP1, o null si no se sabe.
const VERDE = '#4fd18b';
const ROJO = '#ff7b7b';
export const POCAS = 10; // con menos, el porcentaje no dice nada
const MARCAS = 30; // las últimas que se ven en pantalla
const num = (v, n = 1) => Math.abs(v).toLocaleString('es-AR', { maximumFractionDigits: n });
const conSigno = (v, n) => `${v < 0 ? '−' : '+'}${num(v, n)}`;
export const resultado = (o) => (o.r == null ? `${conSigno(o.pct, 2)} %` : `${conSigno(o.r)} R`);

/** null si no hay ninguna. */
export function resumir(lista) {
  const n = lista.length;
  if (!n) return null;
  const ganan = lista.filter((o) => o.pct > 0).length;
  const conR = lista.filter((o) => o.r != null);
  const conTp = lista.filter((o) => o.tp != null);
  return { n, ganan, acierto: Math.round((ganan / n) * 100), r: conR.length === n ? conR.reduce((s, o) => s + o.r, 0) : null, pct: lista.reduce((s, o) => s + o.pct, 0),
    tp: conTp.length ? { n: conTp.length, si: conTp.filter((o) => o.tp).length } : null, pocas: n < POCAS };
}
/** Los dos renglones del recuadro. */
export function textos(lista, { deQuien, moneda }) {
  const x = resumir(lista);
  if (!x) return [`${deQuien} en ${moneda}: todavía no hay operaciones cerradas.`, ''];
  const total = x.r == null ? `${conSigno(x.pct, 2)} % sumando todas, sin apalancamiento` : `${conSigno(x.r)} R en total`;
  return [`${deQuien} en ${moneda}: ${x.ganan} de ${x.n} ganaron${x.pocas ? '' : ` (${x.acierto} %)`}. ${total}.`,
    [x.tp && `Tocaron el TP1: ${x.tp.si} de ${x.tp.n}.`, x.pocas && 'Son pocas para saber si la moneda acierta más que otras.'].filter(Boolean).join(' ')];
}

/** Capa del gráfico: triángulo donde entró, punto donde salió y una línea entre los dos. */
export function crearCapaRegistro(lista) {
  return ({ L, X, Y, w, h, op }) => {
    const paso = L.length > 1 ? L[1].timestamp - L[0].timestamp : 0;
    const desde = L[0].timestamp;
    const hasta = L.at(-1).timestamp + paso;
    const enVela = (t) => desde + Math.floor((t - desde) / paso) * paso; // la vela que contiene esa hora
    let g = '';
    const ve = paso ? lista.filter((o) => o.f >= desde && o.t <= hasta).map((o) => ({ o, x1: X(enVela(o.t)), y1: Y(o.ent), x2: X(enVela(Math.min(o.f, hasta - 1))), y2: Y(o.sal) }))
      .filter((m) => m.x2 > -10 && m.x1 < w + 10) : [];
    for (const { o, x1, y1, x2, y2 } of ve.sort((a, b) => b.o.f - a.o.f).slice(0, MARCAS)) {
      const c = o.pct > 0 ? VERDE : ROJO;
      const s = o.d > 0 ? 1 : -1;
      g += `<g data-n="registro"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="1.6" stroke-dasharray="4 3"/>`
        + `<path d="M${x1} ${y1}l-6 ${10 * s}h12z" fill="${c}" stroke="#08110c"/><circle cx="${x2}" cy="${y2}" r="4.5" fill="#08110c" stroke="${c}" stroke-width="2"/></g>`;
      if (y2 > 4 && y2 < h - 4) op.push({ p: 1.5, t: resultado(o), c, z: 11, en: [[x2 + 8, y2 + 4], [x2 - 8, y2 + 4, 'end'], [x2, y2 - 9, 'middle'], [x2, y2 + 17, 'middle']] });
    }
    return g;
  };
}
