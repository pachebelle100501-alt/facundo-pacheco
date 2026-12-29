// Buscador de contratos: todos los futuros USDT de Bitget, con filtros por tipo y sector, y ordenados.

import { ACCIONES, COMMODITIES, CRIPTO, ETF, partes } from './sectores.js';
import { apretar, boton, conSigno, h, num, p, precio, signo } from './ui.js';

const VALE_MS = 60 * 1000;
const POR_TANDA = 60;
const DIFERENCIA_MAXIMA = 0.15; // si el precio no coincide, es otra moneda con el mismo ticker
const TOP = 'Top 100';
export const TIPOS = [['todos', 'Todos'], ['cripto', 'Cripto'], ['accion', 'Acciones'], ['etf', 'ETF'], ['commodity', 'Commodities']];
const NOMBRE = { cripto: 'Cripto', accion: 'Acción', etf: 'ETF', commodity: 'Commodity' };
const LISTAS = { cripto: CRIPTO, accion: ACCIONES, commodity: COMMODITIES };
export const ORDENES = [['volumen', 'Más operados en 24 h'], ['capitalizacion', 'Mayor capitalización'], ['suben', 'Los que más suben'], ['bajan', 'Los que más bajan'], ['nombre', 'A a Z']];

const tipoDe = (symbolType, base) => (symbolType === 'metal' || symbolType === 'commodity' ? 'commodity' : symbolType === 'stock' ? (ETF.has(base) ? 'etf' : 'accion') : 'cripto');

/** Junta contratos, precios y puestos. puestos: { BTC: [puesto, precio] }. */
export function armarLista(instrumentos, tickers, puestos = {}) {
  const T = new Map(tickers.map((t) => [t.symbol, t]));
  return instrumentos.filter((c) => c.status === 'online' && (!c.type || c.type === 'perpetual') && c.symbol.endsWith('USDT') && T.has(c.symbol)).map((c) => {
    const base = c.symbol.slice(0, -4);
    const { ticker, factor } = partes(base);
    const tipo = tipoDe(c.symbolType, base);
    const t = T.get(c.symbol);
    const actual = Number(t.lastPrice);
    const [puesto, suPrecio] = (tipo === 'cripto' && Object.hasOwn(puestos, ticker) && puestos[ticker]) || [];
    return {
      symbol: c.symbol, base, tipo, precio: actual, cambio: Number(t.price24hPcnt) * 100 || 0, volumen: Number(t.turnover24h) || 0,
      puesto: puesto && Math.abs((suPrecio * factor) / actual - 1) <= DIFERENCIA_MAXIMA ? puesto : null,
      sectores: (LISTAS[tipo] || []).filter(([, L]) => L.includes(ticker)).map(([n]) => n),
    };
  });
}

const enTipo = (lista, tipo) => (tipo === 'todos' ? lista : lista.filter((x) => x.tipo === tipo));
const enSector = (x, sector) => !sector || (sector === TOP ? x.puesto && x.puesto <= 100 : x.sectores.includes(sector));

/** Sectores con al menos un contrato en ese tipo: [nombre, cantidad]. */
export function sectoresDe(lista, tipo) {
  const L = enTipo(lista, tipo);
  const nombres = [TOP, ...new Set(Object.values(LISTAS).flat().map(([n]) => n))];
  return nombres.map((n) => [n, L.filter((x) => enSector(x, n)).length]).filter(([, c]) => c);
}

const ORDENAR = {
  volumen: (a, b) => b.volumen - a.volumen,
  capitalizacion: (a, b) => (a.puesto ?? Infinity) - (b.puesto ?? Infinity) || b.volumen - a.volumen,
  suben: (a, b) => b.cambio - a.cambio,
  bajan: (a, b) => a.cambio - b.cambio,
  nombre: (a, b) => a.base.localeCompare(b.base),
};
export function filtrar(lista, { texto = '', tipo = 'todos', sector = null, orden = 'volumen' }) {
  const t = texto.trim().toUpperCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/USDT$/, '');
  const L = enTipo(lista, tipo).filter((x) => enSector(x, sector) && x.base.toUpperCase().includes(t)).sort((a, b) => ORDENAR[orden](a, b) || 0);
  if (!t) return L;
  const cerca = (x) => (x.base === t || partes(x.base).ticker === t ? 0 : x.base.startsWith(t) ? 1 : 2);
  return L.map((x, i) => [cerca(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , x]) => x);
}

const corto = (n) => (n >= 1e9 ? `${num(n / 1e9, 1)} mil M` : n >= 1e6 ? `${num(n / 1e6, 1)} M` : `${num(n / 1e3, 0)} mil`);

export function crearBuscador({ mercado, alElegir }) {
  const f = { texto: '', tipo: 'todos', sector: null, orden: 'volumen' };
  let lista = null;
  let leida = 0;
  let sinPuestos = false;
  let mostrar = POR_TANDA;
  let actual = '';

  const buscar = h('input', { type: 'search', placeholder: 'Buscar: BTC, NVDA, oro…', autocomplete: 'off', spellcheck: false, ariaLabel: 'Buscar contrato' });
  const orden = h('select', { ariaLabel: 'Ordenar por' }, ...ORDENES.map(([value, t]) => h('option', { value }, t)));
  const tipos = h('div', { className: 'desl', role: 'group', ariaLabel: 'Tipo de contrato' });
  const sectores = h('div', { className: 'desl', role: 'group', ariaLabel: 'Sector' });
  const cuenta = p('', 'suave');
  cuenta.setAttribute('role', 'status');
  const filas = h('div', { className: 'contratos' });
  const d = h('dialog', { className: 'buscador', ariaLabel: 'Elegir contrato' },
    h('div', { className: 'arriba' }, h('div', { className: 'cab' }, buscar, boton('Cerrar', () => d.close())), tipos, sectores, orden), cuenta, filas);
  document.body.append(d);

  const chip = (texto, si, tocar) => apretar(boton(texto, tocar), si);
  const cambiar = (x) => { Object.assign(f, x); mostrar = POR_TANDA; pintar(); d.scrollTop = 0; };
  const fila = (x) => h('button', { type: 'button', className: 'contrato', onclick: () => { d.close(); alElegir(x.symbol); } },
    h('b', {}, x.base), h('span', {}, precio(x.precio)),
    h('small', { className: 'suave' }, [x.puesto && `#${x.puesto}`, x.sectores[0] || NOMBRE[x.tipo], `vol. ${corto(x.volumen)}`].filter(Boolean).join(' · ')),
    h('small', { className: signo(x.cambio) }, `${conSigno(x.cambio)} %`));

  function pintar() {
    if (!lista) return;
    tipos.replaceChildren(...TIPOS.map(([k, n]) => [k, n, enTipo(lista, k).length]).filter(([, , c]) => c).map(([k, n, c]) => chip(`${n} ${c}`, f.tipo === k, () => cambiar({ tipo: k, sector: null }))));
    const S = sectoresDe(lista, f.tipo);
    sectores.hidden = !S.length;
    sectores.replaceChildren(...S.map(([n, c]) => chip(`${n} ${c}`, f.sector === n, () => cambiar({ sector: f.sector === n ? null : n }))));
    const L = filtrar(lista, f);
    const falta = sinPuestos && f.tipo !== 'accion' && f.tipo !== 'etf' && f.tipo !== 'commodity' ? ' No pude leer el ranking por capitalización ahora.' : '';
    cuenta.textContent = `${L.length === 1 ? '1 contrato' : `${L.length} contratos`}.${f.sector === TOP ? ' De las 100 criptos más grandes, las que tienen futuros en Bitget.' : ''}${falta}`;
    filas.replaceChildren(...L.slice(0, mostrar).map((x) => { const b = fila(x); if (x.symbol === actual) b.setAttribute('aria-current', 'true'); return b; }));
    if (L.length > mostrar) filas.append(boton(`Ver ${Math.min(POR_TANDA, L.length - mostrar)} más`, () => { mostrar += POR_TANDA; pintar(); }, 'mas'));
  }

  async function cargar() {
    if (lista && Date.now() - leida < VALE_MS) return;
    if (!lista) cuenta.textContent = 'Leyendo los contratos de Bitget…';
    try {
      const puestos = fetch('/api/puestos', { signal: AbortSignal.timeout(12000) }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => j.puestos);
      puestos.catch(() => {});
      const [I, T] = await Promise.all([mercado('instruments'), mercado('tickers')]);
      if (!lista) { lista = armarLista(I, T); pintar(); } // se ve ya, sin esperar el ranking
      const P = await puestos.catch(() => null);
      sinPuestos = !P;
      lista = armarLista(I, T, P || {});
      leida = Date.now();
      pintar();
    } catch {
      if (!lista) cuenta.replaceChildren('No pude leer los contratos de Bitget. ', boton('Reintentar', cargar));
    }
  }

  buscar.addEventListener('input', () => cambiar({ texto: buscar.value }));
  buscar.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); filas.querySelector('.contrato')?.click(); } });
  orden.addEventListener('change', () => cambiar({ orden: orden.value }));
  return {
    abrir(symbol) {
      actual = symbol;
      buscar.value = '';
      f.texto = '';
      mostrar = POR_TANDA;
      pintar();
      d.showModal();
      cargar();
    },
  };
}
