// Piezas chicas de pantalla que comparten los módulos del gráfico.
// Arman elementos con texto, nunca con HTML: nada que venga de afuera se puede ejecutar.

export function h(etiqueta, props, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  e.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
export const p = (texto, className = '') => h('p', { className }, texto);
export const linea = (a, b, clase = '') => h('div', { className: 'linea' }, h('span', { className: 'suave' }, a), h('span', { className: clase }, b));
export const boton = (texto, onclick, className = '') => h('button', { type: 'button', onclick, className }, texto);
export const signo = (n) => (n > 0 ? 'sube' : n < 0 ? 'baja' : '');
export const num = (n, d = 2) => Number(n).toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const conSigno = (n, d = 2) => `${n > 0 ? '+' : ''}${num(n, d)}`;
export const precio = (n) => Number(n).toLocaleString('es-AR', { maximumSignificantDigits: 7 });
export const apretar = (b, si) => { b.setAttribute('aria-pressed', String(!!si)); return b; };

/** Número escrito a mano: acepta 0.88, 0,88 y 1.234,5. null si no se entiende. */
export function leerNumero(texto) {
  let t = String(texto).trim().replace(/[$%\s]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return t && Number.isFinite(n) ? n : null;
}

/** Un dato guardado en este celular. Si no se puede guardar, sigue en memoria. */
export function enCelular(clave, porDefecto) {
  let memoria = porDefecto;
  return {
    leer() { try { return JSON.parse(localStorage.getItem(clave)) ?? memoria; } catch { return memoria; } },
    guardar(valor) { memoria = valor; try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin lugar */ } },
  };
}
