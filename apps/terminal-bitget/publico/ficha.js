// Ficha de la moneda del gráfico: máximos y mínimos históricos, puesto, suministro, futuros, liberaciones y noticias.
// Se lee recién cuando se abre. Los datos de afuera llegan por /api/moneda; acá solo se muestran como texto.

const VALE_MS = 5 * 60 * 1000;
const DIFERENCIA_MAXIMA = 0.15; // si el precio no coincide, es otra moneda con el mismo ticker

export function grande(n) {
  const [divisor, nombre] = n >= 1e12 ? [1e12, ' billones'] : n >= 1e9 ? [1e9, ' mil millones'] : n >= 1e6 ? [1e6, ' millones'] : [1, ''];
  return `${(n / divisor).toLocaleString('es-AR', { maximumFractionDigits: 2 })}${nombre}`;
}

/** true si la ficha y el contrato son de la misma moneda, según el precio. */
export const coincide = (moneda, precio) => moneda.precio > 0 && precio > 0 && Math.abs((moneda.precio * moneda.factor) / precio - 1) <= DIFERENCIA_MAXIMA;

export function crearFicha({ mercado, ui: { h, p, linea, boton, signo, num, conSigno, precio } }) {
  const titulo = h('summary', {}, 'Información de la moneda');
  const cuerpo = h('div', {});
  const caja = h('details', { className: 'ficha' }, titulo, cuerpo);
  let symbol = null;
  let leida = 0;
  let turno = 0;

  const dia = (t) => new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const usd = (n) => `US$ ${grande(n)}`;
  const enlace = (texto, url) => (/^https:\/\//.test(url) ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, texto) : h('span', {}, texto));
  const titular = (x) => h('div', { className: 'fila' }, enlace(x.titulo, x.url), p([x.fuente, x.fecha && dia(x.fecha)].filter(Boolean).join(', '), 'suave'));
  const extremo = (nombre, x, cuando, m, actual) => {
    if (!(x > 0)) return null;
    const veces = actual / (x * m.factor);
    return [linea(nombre, `${precio(x * m.factor)}${cuando ? ` (${dia(cuando)})` : ''}`),
      linea('Ahora está', veces > 10 ? `${num(veces, 0)} veces arriba` : `${num(Math.abs(veces - 1) * 100, 1)}% ${veces < 1 ? 'abajo' : 'arriba'}`)];
  };

  function deMoneda(m, actual) {
    const cambios = [['24 h', m.cambio24h], ['7 días', m.cambio7d], ['30 días', m.cambio30d], ['1 año', m.cambio1a]].filter(([, v]) => Number.isFinite(v));
    return [
      h('h2', {}, `${m.nombre}${m.puesto ? `, puesto ${m.puesto} por capitalización` : ''}`),
      extremo('Máximo histórico', m.maximo, m.maximoFecha, m, actual),
      extremo('Mínimo histórico', m.minimo, m.minimoFecha, m, actual),
      cambios.map(([n, v]) => linea(`Cambio en ${n}`, `${conSigno(v, 1)}%`, signo(v))),
      h('h2', {}, 'Tamaño'),
      m.capitalizacion > 0 && linea('Capitalización', usd(m.capitalizacion)),
      m.diluida > 0 && linea('Si estuvieran todos los tokens', usd(m.diluida)),
      m.volumen > 0 && linea('Volumen en 24 h', usd(m.volumen)),
      m.capitalizacion > 0 && m.capitalizacion < 5e7 && p('Capitalización chica: se mueve fuerte con poca plata.', 'alerta'),
    ];
  }

  function deFuturos(t) {
    const funding = Number(t.fundingRate) * 100;
    const abierto = Number(t.openInterest) * Number(t.lastPrice);
    return [h('h2', {}, 'Futuros en Bitget'),
      Number(t.highPrice24h) > 0 && linea('Rango de 24 h', `${precio(t.lowPrice24h)} a ${precio(t.highPrice24h)}`),
      t.fundingRate !== undefined && Number.isFinite(funding) && linea('Funding', `${conSigno(funding, 4)}% (${funding > 0 ? 'pagan los long' : funding < 0 ? 'pagan los short' : 'neutro'})`, Math.abs(funding) >= 0.05 ? 'alerta' : ''),
      abierto > 0 && linea('Interés abierto', `${grande(abierto)} USDT`)];
  }

  function deLiberaciones(m, titulares) {
    const tope = m && (m.maximoTokens || m.totalTokens);
    const falta = tope > 0 && m.circulante > 0 ? Math.max(0, 1 - m.circulante / tope) * 100 : null;
    return [h('h2', {}, 'Liberación de tokens'),
      m?.circulante > 0 && linea('En circulación', `${grande(m.circulante)}${falta === null ? '' : ` (${num(100 - falta, 1)}%)`}`),
      tope > 0 && linea(m.maximoTokens ? 'Máximo posible' : 'Creados hasta hoy', grande(tope)),
      m && !m.maximoTokens && p('No tiene un máximo fijo: se pueden crear más.', 'suave'),
      falta !== null && p(falta < 1 ? 'Ya está casi todo en circulación.' : `Falta liberar ${num(falta, 1)}%.${falta > 40 ? ' Es mucho: cada liberación puede bajar el precio.' : ''}`, falta > 40 ? 'alerta' : 'suave'),
      ...(titulares || []).map(titular),
      p(['Las fechas exactas se ven en ', enlace('Tokenomist', 'https://tokenomist.ai/'), ' o ', enlace('DefiLlama', 'https://defillama.com/unlocks'), '. No hay una fuente gratis para traerlas acá.'], 'suave')];
  }

  async function cargar() {
    if (!symbol || Date.now() - leida < VALE_MS) return;
    const mio = ++turno;
    cuerpo.replaceChildren(p('Buscando datos y noticias…', 'suave'));
    const [info, cotizacion] = await Promise.allSettled([
      fetch(`/api/moneda?symbol=${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(20000) }).then((r) => { if (!r.ok) throw new Error(`Error ${r.status}`); return r.json(); }),
      mercado('tickers', { symbol }),
    ]);
    if (mio !== turno) return;
    const d = info.value || {};
    const t = cotizacion.value?.[0];
    const actual = Number(t?.lastPrice);
    const m = d.moneda && t && coincide(d.moneda, actual) ? d.moneda : null;
    const falla = !d.moneda && (info.reason || d.error);
    leida = falla || !t || !d.noticias ? 0 : Date.now();
    cuerpo.replaceChildren(...[
      m ? deMoneda(m, actual) : p(falla ? 'No pude leer los datos históricos de la moneda ahora.' : !t ? 'No pude leer el precio de Bitget para comparar.' : 'No encontré esta moneda con un precio que coincida, así que no muestro datos que podrían ser de otra.', 'alerta'),
      t && deFuturos(t),
      deLiberaciones(m, m || !d.moneda ? d.liberaciones : []),
      h('h2', {}, 'Noticias'),
      !d.noticias ? p('No pude traer las noticias ahora.', 'alerta') : d.noticias.length && (m || !d.moneda) ? d.noticias.map(titular) : p('No encontré noticias recientes.', 'suave'),
      !leida && boton('Reintentar', cargar, 'chico'),
      m && p(['Datos de ', enlace(m.fuente, m.enlace), '. Son informativos: no son un consejo de inversión.'], 'suave'),
    ].flat(3).filter(Boolean));
  }

  caja.addEventListener('toggle', () => { if (caja.open) cargar(); });
  return {
    caja,
    elegir(nuevo) {
      if (nuevo === symbol) return;
      symbol = nuevo;
      leida = 0;
      turno++;
      titulo.textContent = `Información de ${nuevo.replace(/USDT$/, '')}`;
      cuerpo.replaceChildren();
      if (caja.open) cargar();
    },
  };
}
