// Los gráficos que acompañan al principal cuando se miran varios a la vez (hasta 4 en total).
// Muestran velas, medias, tus dibujos y tus líneas. Se dibuja, se edita y se opera solo en el principal.
/* global Grafico */

import { crearFuente, hayHueco } from './historia.js';
import { boton, h, p, precio as formato } from './ui.js';

export const MAXIMO = 4;
export const SIN_PANEL = ['EMA10', 'EMA200', 'BOLL']; // indicadores que van sobre las velas y no achican el gráfico
const REFRESCO_MS = 5000;
const DE_ENTRADA = ['4H', '1D', '15m'];

const ANGOSTO = 260;
/** En un gráfico angosto los valores de las medias tapan las velas: se sacan. */
export function leyenda(grafico, ancho) { grafico.chart.setStyles({ indicator: { tooltip: { showRule: ancho && ancho < ANGOSTO ? 'none' : 'always' } } }); }

/** Qué muestra cada uno: { s, m }. s null: la misma moneda que el principal. Lo que no se entiende vuelve a lo de siempre. */
export function leerMinis(guardado, marcos) {
  return DE_ENTRADA.map((m, i) => {
    const x = Array.isArray(guardado) ? guardado[i] : null;
    return { s: /^[A-Z0-9]{1,26}USDT$/.test(x?.s || '') ? x.s : null, m: marcos.includes(x?.m) ? x.m : m };
  });
}
export const leerCuantos = (n) => (Number.isInteger(n) && n >= 1 && n <= MAXIMO ? n : 1);

/** Pasa el acompañante i al lugar del principal, y el principal al suyo. */
export function intercambiar(minis, i, principal) {
  const { s, m } = minis[i];
  return { principal: { s: s || principal.s, m }, minis: minis.map((x, j) => (j === i ? { s: s && s !== principal.s ? principal.s : null, m: principal.m } : x)) };
}

/**
 * dibujos(symbol) y lineas(symbol): lo que hay que pintar. indicadores(): los elegidos en el principal.
 * alContrato(): se tocó la moneda. alMarco(m): se eligió otro tiempo. alSubir(): pasarlo al principal.
 */
export function crearMini({ mercado, marcos, dibujos, lineas, indicadores, alContrato, alMarco, alSubir }) {
  let vista = null; // { symbol, marco, grafico, ultima }
  let turno = 0;
  let reloj = null;
  let aLaVista = true;
  let relojFalla = null;
  const contrato = boton('', alContrato, 'contrato-actual');
  const tiempo = h('select', { ariaLabel: 'Tiempo de cada vela' }, ...marcos.map(([value, t]) => h('option', { value }, t)));
  tiempo.addEventListener('change', (e) => { e.stopPropagation(); alMarco(tiempo.value); });
  const valor = h('b', { className: 'precio' });
  const subir = boton('Al principal', alSubir);
  subir.title = 'Lo cambia por el gráfico principal, para dibujar u operar';
  const lienzo = h('div', { className: 'lienzo' });
  const estado = p('', 'suave estado');
  estado.setAttribute('role', 'status');
  const caja = h('div', { className: 'celda mini' }, h('div', { className: 'cabeza' }, contrato, tiempo, valor, subir), lienzo, estado);
  new IntersectionObserver((q) => { aLaVista = q.at(-1).isIntersecting; }).observe(caja);
  new ResizeObserver(() => { if (vista) leyenda(vista.grafico, lienzo.clientWidth); }).observe(lienzo);

  function pintar() {
    if (!vista) return;
    valor.textContent = formato(vista.ultima.close);
    // Sin id: acá las líneas se miran, no se deslizan.
    vista.grafico.fijas(lineas(vista.symbol).map(({ v, n, c }) => ({ v, c, n: `${n} ${formato(v)}` })));
  }
  function pausar() { turno++; clearTimeout(relojFalla); clearInterval(reloj); reloj = null; }
  function quitar() { pausar(); vista?.grafico.quitar(); vista = null; lienzo.replaceChildren(); }

  async function ver(symbol, marco, vuelta = 0) {
    contrato.textContent = `${symbol.replace(/USDT$/, '')} ▾`;
    tiempo.value = marco;
    if (reloj && vista?.symbol === symbol && vista.marco === marco) return pintar();
    quitar();
    const mio = turno;
    valor.textContent = '';
    estado.textContent = 'Leyendo…';
    const paso = Grafico.PASO[marco];
    const fuente = crearFuente({ symbol, marco, paso, mercado, sigue: () => mio === turno });
    try {
      const [[c], datos] = await Promise.all([mercado('instruments', { symbol }), fuente.abrir()]);
      if (mio !== turno) return undefined;
      if (!c || !datos.length) throw new Error('sin datos');
      const grafico = Grafico.montar(lienzo, { num: formato, dibujos: () => dibujos(symbol), alElegir() {}, alCambiar() {}, alSoltarLinea: null });
      vista = { symbol, marco, grafico, ultima: datos.at(-1) };
      const alPedir = async () => {
        try { return await fuente.anteriores(); } catch { await new Promise((listo) => setTimeout(listo, 2000)); return { velas: [], hay: true }; }
      };
      grafico.datos(datos, { paso, pasoP: Number(c.priceMultiplier), decP: (String(c.priceMultiplier).split('.')[1] || '').length, alPedir });
      grafico.indicadores(indicadores());
      leyenda(grafico, lienzo.clientWidth);
      estado.textContent = '';
      pintar();
    } catch {
      if (mio !== turno) return undefined;
      estado.replaceChildren(`No pude leer ${symbol}. `, boton('Reintentar', () => ver(symbol, marco)));
      relojFalla = setTimeout(() => { if (mio === turno) ver(symbol, marco, vuelta + 1); }, Math.min(4000 * 2 ** vuelta, 30000));
      return undefined;
    }
    reloj = setInterval(async () => {
      if (document.hidden || !aLaVista) return;
      try {
        const nuevas = await fuente.ultimas();
        if (mio !== turno) return;
        if (hayHueco(vista.ultima, nuevas)) { quitar(); ver(symbol, marco); return; }
        nuevas.forEach((x) => vista.grafico.ultima(x));
        vista = { ...vista, ultima: nuevas.at(-1) };
        valor.classList.remove('viejo');
        pintar();
      } catch { if (mio === turno) valor.classList.add('viejo'); }
    }, REFRESCO_MS);
    return undefined;
  }
  return { caja, ver, pausar, quitar, pintar, indicadores: () => vista?.grafico.indicadores(indicadores()) };
}
