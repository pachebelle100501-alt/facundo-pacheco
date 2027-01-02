// El gráfico completo, igual en la terminal y en la app de alertas: contrato, tiempos, dibujos, alertas, indicadores,
// historial por tramos y ficha de la moneda. Usa klinecharts.min.js y grafico.js, que se cargan recién cuando hacen falta.
/* global Grafico */

import { medir } from './aciertos.js';
import * as R from './registro.js';
import { prepararSonido, revisar, sonar, vigilar } from './avisos.js';
import { crearBuscador } from './contratos.js';
import { crearFicha } from './ficha.js';
import { aVela, crearFuente, semanas, hayHueco } from './historia.js';
import { historial } from './mercado.js';
import { crearMini, intercambiar, leerCuantos, leerMinis, leyenda, MAXIMO, SIN_PANEL } from './mosaico.js';
import * as N from './niveles.js';
import { ESTADOS, TIEMPOS_OTE, zonaOte } from './ote.js';
import * as ui from './ui.js';

const { apretar, boton, enCelular, h, leerNumero, p, precio: formato } = ui;

const MARCOS = [['1m', '1 min'], ['3m', '3 min'], ['5m', '5 min'], ['15m', '15 min'], ['1H', '1 h'], ['4H', '4 h'], ['1D', '1 día'], ['1W', '1 sem']];
const REFRESCO_MS = 5000;
const VELAS = '300';
const VELAS_SEMANAL = '700'; // días
const REFRESCO_DIVERGENCIAS_MS = 60000;
const VELAS_ACIERTO = { '1m': 5000, '3m': 5000, '5m': 5000, '15m': 5000, '1H': 5000, '4H': 3000, '1D': 1500, '1W': 400 };
const POCOS_CASOS = 20;
const VALE_ACIERTO_MS = 6 * 3600 * 1000;
const REFRESCO_NIVELES_MS = 60000;
const VALEN_VELAS_MS = 30000; // divergencias, niveles y OTE leen las mismas velas: se piden una vez
const ALTO_CON_PANELES = 380; // con menos alto, volumen y RSI no dejan lugar a las velas
const ANCHA = '(min-width: 1000px)'; // igual que en comun.css
const PASOS = 40; // para deshacer
const COLORES = [['#8fc3ff', 'Celeste'], ['#4fd18b', 'Verde'], ['#ff7b7b', 'Rojo'], ['#ffd479', 'Amarillo'], ['#d58bff', 'Violeta'], ['#eef3ef', 'Blanco']];
const PUNTOS = { horizontal: ['Precio'], alerta: ['Avisar en'], canal: ['Punto 1', 'Punto 2', 'Ancho'] };

const cargarScript = (src) => new Promise((listo, falla) => {
  const mal = () => { clearTimeout(tope); s.remove(); falla(new Error('No pude cargar el gráfico')); };
  const s = Object.assign(document.createElement('script'), { src, onload: () => { clearTimeout(tope); listo(); }, onerror: mal });
  const tope = setTimeout(mal, 20000);
  document.head.append(s);
});
let biblioteca = null;
function cargarBiblioteca() {
  biblioteca ??= (async () => {
    if (typeof klinecharts === 'undefined') await cargarScript('klinecharts.min.js');
    if (typeof Grafico === 'undefined') await cargarScript('grafico.js');
    return Grafico;
  })().catch((error) => { biblioteca = null; throw error; });
  return biblioteca;
}

const decimales = (paso) => (String(paso).split('.')[1] || '').length;

/** Nivel de Fibonacci escrito a mano: 0.88, 0,88 y 88 % son lo mismo. null si no sirve. */
export function leerNivel(texto) {
  const n = leerNumero(texto);
  if (n === null) return null;
  const r = String(texto).includes('%') || Math.abs(n) > 10 ? n / 100 : n;
  return Math.abs(r) <= 10 ? Number(r.toFixed(4)) : null;
}

/** Los niveles elegidos. El 0,88 llegó después: a los guardados de antes se les suma, y desde ahí se respeta si lo sacan. */
export const nivelesPropios = ({ niveles, con88 }) => (con88 || niveles.includes(0.88) ? niveles : [...niveles, 0.88].sort((a, b) => a - b));

/**
 * plan(): la operación en curso { posSide, entrada, stop, objetivos } o null.
 * alLado(d): se tocó Long o Short. alArrastrar(d): se movió la operación en el gráfico. Los dos reciben los precios como texto.
 * guardarPlan() y ponerPlan(foto): para deshacer y borrar; la foto es de quien usa el gráfico y null borra la operación.
 * lineas(symbol): [{ v, n, c }]. Con id se puede deslizar: al soltarla llama a alMoverLinea(linea, precio como texto). ent: contra qué mostrar el %. plata(v): cuánto se gana o se pierde ahí.
 * dibujos y ajustes: { leer, guardar }. alAlertas(symbol, lista): cambió alguna alerta. masDeAlerta(symbol, d): algo más para mostrar en su editor.
 * registro: { deQuien, leer(symbol), alLlegar(f) } con las operaciones cerradas de cada moneda (ver registro.js). alLlegar avisa cuando hay nuevas.
 */
export function crearGrafico({ mercado, plan, lineas, alLado, alArrastrar, guardarPlan, ponerPlan, alPrecio, alContrato, alElegir, avisar, alAlertas = () => {}, masDeAlerta = () => null, alMoverLinea = () => {}, registro = null,
  dibujos: almacen = enCelular('terminal.dibujos', {}), ajustes = enCelular('terminal.grafico', {}) }) {
  const cfg = () => ({ marco: '1H', ind: ['EMA10', 'VOL', 'RSI'], iman: false, niv: N.DE_ENTRADA, sinNiv: false, ...ajustes.leer() });
  const ajustar = (x) => ajustes.guardar({ ...ajustes.leer(), ...x });
  let marco = MARCOS.some(([k]) => k === cfg().marco) ? cfg().marco : '1H';
  let vista = null; // { symbol, grafico, ultima, paso, tick, decP }
  let lista = []; // dibujos de la moneda que se ve
  let elegido = null;
  let pasos = [];
  let foto = null; // cómo estaba todo antes de empezar a arrastrar
  let zona = null; // ancho de la operación, si se cambió a mano
  let reloj = null;
  let relojDivergencias = null;
  let turno = 0;
  let pedido = null; // la moneda que se quiere ver, aunque todavía no haya cargado
  let falla = null; // { symbol, vuelta } si el último intento no salió
  let relojFalla = null;
  let latido = null;
  let niveles = []; // [{ v, nombres }] de la moneda y el tiempo que se ven
  let otes = []; // zonas OTE de la moneda, de 4 h y de 1 día
  let relojNiveles = null;
  let lecturaNiveles = 0;

  // ---------- Pantalla
  const elContrato = boton('', () => { destino = alElegir; buscador.abrir(vista?.symbol); }, 'contrato-actual');
  const elPrecio = h('b', { className: 'precio' });
  let destino = alElegir; // para qué gráfico se está buscando
  const buscador = crearBuscador({ mercado, alElegir: (s) => destino(s) });
  const botones = MARCOS.map(([valor, texto]) => apretar(h('button', { type: 'button', onclick: () => elegirMarco(valor) }, texto, h('small', {})), valor === marco));
  const lienzo = h('div', { className: 'lienzo' });
  const rotulo = h('div', { className: 'cabeza' });
  const mosaico = h('div', { className: 'mosaico' }, h('div', { className: 'celda principal' }, rotulo, lienzo));
  const elegirCuantos = h('select', { ariaLabel: 'Cuántos gráficos ver a la vez' }, ...Array.from({ length: MAXIMO }, (_, i) => h('option', { value: i + 1 }, i ? `${i + 1} gráficos` : '1 gráfico')));
  elegirCuantos.addEventListener('change', (e) => { e.stopPropagation(); ajustar({ cuantos: Number(elegirCuantos.value) }); ponerMosaico(); });
  const herramientas = h('div', { className: 'desl', role: 'group', ariaLabel: 'Dibujos' });
  const iman = apretar(boton('Imán', () => { const v = !cfg().iman; ajustar({ iman: v }); vista?.grafico.iman(v); apretar(iman, v); }), cfg().iman);
  const verNiv = apretar(boton('Niveles', () => { ajustar({ sinNiv: !cfg().sinNiv }); apretar(verNiv, !cfg().sinNiv); ponerCapa(); leerNiveles(); }), !cfg().sinNiv);
  verNiv.title = 'Muestra u oculta todos los niveles';
  const agrandar = boton('Agrandar', () => { const v = caja.classList.toggle('lleno'); agrandar.textContent = v ? 'Achicar' : 'Agrandar'; document.documentElement.classList.toggle('sin-scroll', v); });
  const acciones = h('div', { className: 'desl', role: 'group', ariaLabel: 'Acciones' }, elegirCuantos, agrandar, boton('Deshacer', deshacer), boton('Borrar dibujo', borrarUno), iman, verNiv, boton('Borrar todo', borrarTodo));
  const editor = h('div', { className: 'editor', hidden: true });
  const tramo = p('', 'suave');
  tramo.setAttribute('role', 'status');
  const indicadores = h('div', { className: 'chips', role: 'group', ariaLabel: 'Indicadores' });
  const chipsNiv = (lista, nombre) => h('div', { className: 'chips', role: 'group', ariaLabel: nombre }, ...lista.map(([k, n]) => {
    const b = apretar(boton(n, () => {
      const L = N.alternar(cfg().niv, k);
      const si = L.includes(k);
      ajustar({ niv: L, ...(si && { sinNiv: false }) });
      apretar(b, si);
      apretar(verNiv, !cfg().sinNiv);
      ponerCapa();
      leerNiveles();
    }), N.conOte(cfg().niv).includes(k));
    return b;
  }));
  const cercaNiv = h('div', { className: 'cerca' });
  const textoOte = h('div', { className: 'cerca ote' });
  const avisoNiv = p('', 'suave');
  const ayuda = p('Debajo de cada tiempo: divergencia de RSI vigente y hace cuántas velas.', 'suave');
  const acierto = p('', 'acierto');
  const elRegistro = h('div', { className: 'registro', hidden: true });
  let cerradas = []; // operaciones cerradas de la moneda que se ve
  function leerRegistro() {
    if (!registro || !vista) return;
    try { cerradas = registro.leer(vista.symbol); } catch { cerradas = null; }
    if (!cerradas) { cerradas = []; elRegistro.hidden = true; ponerCapa(); return; } // todavía no se sabe, o la terminal está bloqueada
    const [uno, dos] = R.textos(cerradas, { deQuien: registro.deQuien, moneda: vista.symbol.replace(/USDT$/, '') });
    const marcas = cerradas.length > 0 && apretar(boton('Marcas', () => { ajustar({ sinMarcas: !cfg().sinMarcas }); leerRegistro(); }), !cfg().sinMarcas);
    if (marcas) marcas.title = 'Muestra u oculta las entradas y salidas en el gráfico';
    elRegistro.replaceChildren(...[h('div', {}, h('b', {}, uno), dos && p(dos, 'suave')), marcas].filter(Boolean));
    elRegistro.hidden = false;
    ponerCapa();
  }
  registro?.alLlegar?.(() => leerRegistro());
  const ficha = crearFicha({ mercado, ui });
  const caja = h('div', { className: 'gc' },
    h('div', { className: 'cab' }, elContrato, elPrecio),
    h('div', { className: 'marcos', role: 'group', ariaLabel: 'Tiempo de cada vela' }, ...botones),
    elRegistro, herramientas, mosaico, acciones, editor,
    h('div', { className: 'pie' }, tramo, h('h3', {}, 'Indicadores'), indicadores, ayuda, acierto,
      h('h3', {}, 'Smart Money'), chipsNiv(N.OPCIONES.smc, 'Smart Money'), h('h3', {}, 'Niveles importantes'), chipsNiv(N.OPCIONES.niv, 'Niveles importantes'), cercaNiv, textoOte, avisoNiv,
      p('Son zonas probables, no seguras. Las liquidaciones son una estimación con el interés abierto: Bitget no publica los precios reales. Las OTE son las de Mis monedas: solo tramos que suben, y en la prueba con historia no le ganaron al azar por sí solas.', 'suave')), ficha.caja);

  const aciertos = new Map(); // por moneda y tiempo: { hora, dato } mientras la app está abierta
  const anotar = (i, texto, clase = '') => Object.assign(botones[i].querySelector('small'), { textContent: texto, className: clase });
  const redondo = (v) => { const { tick, decP } = vista; return (Math.round(v / tick) * tick).toFixed(decP); };
  const enCampo = (v) => String(Number(Number(v).toFixed(vista.decP))).replace('.', ',');

  // ---------- Varios gráficos a la vez
  const MARCOS_K = MARCOS.map(([k]) => k);
  const cuantos = () => leerCuantos(cfg().cuantos);
  const quePintan = () => leerMinis(cfg().minis, MARCOS_K);
  const guardados = new Map(); // dibujos de las otras monedas, para no releerlos en cada cuadro
  const deMini = (symbol) => {
    if (symbol === vista?.symbol) return [...lista, ...dibujoPlan()];
    if (!guardados.has(symbol)) guardados.set(symbol, almacen.leer()[symbol] || []);
    return guardados.get(symbol);
  };
  const cambiarMini = (i, x) => { ajustar({ minis: quePintan().map((y, j) => (j === i ? { ...y, ...x } : y)) }); ponerMosaico(); };
  const minis = [];
  const crearUno = (i) => crearMini({ mercado, marcos: MARCOS, dibujos: deMini, lineas, indicadores: () => cfg().ind.filter((k) => SIN_PANEL.includes(k)),
    alContrato: () => { destino = (s) => cambiarMini(i, { s: s === vista?.symbol ? null : s }); buscador.abrir(quePintan()[i].s || vista?.symbol); },
    alMarco: (m) => cambiarMini(i, { m }),
    alSubir: () => {
      if (!vista) return;
      const antes = vista.symbol;
      const r = intercambiar(quePintan(), i, { s: antes, m: marco });
      ajustar({ minis: r.minis });
      ponerMarco(r.principal.m);
      if (r.principal.s === antes) ver(antes).catch(() => {});
      else alElegir(r.principal.s);
    } });
  /** Muestra los que se pidieron y apaga el resto. Se puede llamar siempre: el que ya está bien no se vuelve a leer. */
  function ponerMosaico() {
    const n = cuantos();
    elegirCuantos.value = n;
    mosaico.dataset.n = n;
    rotulo.textContent = vista ? `Principal: ${vista.symbol}, ${MARCOS.find(([k]) => k === marco)[1]}` : '';
    while (minis.length < n - 1) { minis.push(crearUno(minis.length)); mosaico.append(minis.at(-1).caja); }
    while (minis.length > n - 1) { const x = minis.pop(); x.quitar(); x.caja.remove(); }
    if (vista && reloj) quePintan().slice(0, n - 1).forEach(({ s, m }, i) => { minis[i].ver(s || vista.symbol, m); });
    ponerIndicadores();
  }
  let puestos = '';
  function ponerIndicadores() {
    if (!vista) return;
    const fijo = caja.classList.contains('lleno') || matchMedia(ANCHA).matches; // el alto lo pone la página, no los paneles
    const L = cuantos() > 1 && fijo && lienzo.clientHeight < ALTO_CON_PANELES ? cfg().ind.filter((k) => SIN_PANEL.includes(k)) : cfg().ind;
    if (puestos === L.join()) return;
    puestos = L.join();
    vista.grafico.indicadores(L);
  }
  new ResizeObserver(() => { if (vista) { ponerIndicadores(); leyenda(vista.grafico, lienzo.clientWidth); } }).observe(lienzo);

  function ponerMarco(valor) {
    marco = valor;
    ajustar({ marco });
    botones.forEach((x, i) => apretar(x, MARCOS[i][0] === valor));
  }
  function elegirMarco(valor) {
    ponerMarco(valor);
    if (pedido) ver(pedido).catch(() => {});
  }

  // ---------- Dibujos
  const alertasDe = (L) => L.filter((d) => d.tipo === 'alerta');
  function guardar(symbol, L) {
    const antes = almacen.leer()[symbol] || [];
    almacen.guardar({ ...almacen.leer(), [symbol]: L });
    if (symbol === vista?.symbol) lista = L;
    guardados.delete(symbol);
    if (JSON.stringify(alertasDe(antes)) !== JSON.stringify(alertasDe(L))) alAlertas(symbol, alertasDe(L));
  }
  const sacarFoto = () => ({ symbol: vista.symbol, lista, plan: guardarPlan() });
  const anotarPaso = (x = sacarFoto()) => { pasos = [...pasos, x].slice(-PASOS); };
  const marcar = (id) => { elegido = id; vista?.grafico.elegir(id); editar(); };

  function dibujar(tipo) {
    if (!vista) return;
    anotarPaso();
    const d = Grafico.nuevo(tipo, vista.grafico.visibles(), vista.ultima.close, vista.paso);
    if (d.tipo === 'pos') {
      zona = { t1: d.t1, t2: d.t2 };
      alLado({ posSide: d.s > 0 ? 'long' : 'short', entrada: redondo(d.ent), stop: redondo(d.stop), objetivos: d.tp.map(redondo), ...zona });
      return marcar('plan');
    }
    if (tipo === 'fibo' && cfg().niveles) d.n = nivelesPropios(cfg());
    if (tipo === 'alerta') prepararSonido();
    d.p = d.p.map((x) => ({ ...x, v: Number(redondo(x.v)) }));
    guardar(vista.symbol, [...lista, d]);
    marcar(d.id);
  }
  function deshacer() {
    const i = pasos.findLastIndex((x) => x.symbol === vista?.symbol);
    if (i < 0) return;
    const x = pasos[i];
    pasos = pasos.slice(0, i);
    guardar(x.symbol, x.lista);
    if (JSON.stringify(x.plan) !== JSON.stringify(guardarPlan())) ponerPlan(x.plan);
    marcar(null);
  }
  function borrarUno() {
    const d = lista.find((x) => x.id === elegido) || (elegido === 'plan' ? null : lista.at(-1));
    if (!vista || (!d && !dibujoPlan().length)) return;
    anotarPaso();
    if (d) guardar(vista.symbol, lista.filter((x) => x !== d));
    else ponerPlan(null);
    marcar(null);
  }
  function borrarTodo() {
    if (!vista || (!lista.length && !dibujoPlan().length)) return;
    anotarPaso();
    guardar(vista.symbol, []);
    ponerPlan(null);
    marcar(null);
  }
  const cambiar = (d, x) => { anotarPaso(); guardar(vista.symbol, lista.map((y) => (y.id === d.id ? { ...y, ...x } : y))); editar(); };

  // Editor del dibujo elegido: precios, color y, en Fibonacci, los niveles.
  function editar() {
    const d = lista.find((x) => x.id === elegido);
    editor.hidden = !d;
    if (!d) return editor.replaceChildren();
    const titulo = d.tipo === 'alerta' ? 'Alerta de precio' : `Editar: ${Grafico.HERR.find(([k]) => k === d.tipo)[1]}`;
    const campo = (i) => {
      const e = h('input', { inputMode: 'decimal', autocomplete: 'off', value: enCampo(d.p[i].v) });
      e.addEventListener('change', () => {
        const v = leerNumero(e.value);
        if (!(v > 0)) { e.value = enCampo(d.p[i].v); return; }
        cambiar(d, { p: d.p.map((x, j) => (j === i ? { ...x, v: Number(redondo(v)) } : x)), ...(d.tipo === 'alerta' && { dir: null, f: 0 }) });
      });
      return h('label', {}, PUNTOS[d.tipo]?.[i] || `Punto ${i + 1}`, e);
    };
    const niveles = d.n || (d.tipo === 'fibo' ? Grafico.FIB : []);
    const ponerNiveles = (n) => { ajustar({ niveles: n, con88: true }); cambiar(d, { n }); };
    const nuevoNivel = h('input', { inputMode: 'decimal', autocomplete: 'off', placeholder: 'Ej.: 0,705', ariaLabel: 'Nivel nuevo' });
    const agregar = () => {
      const r = leerNivel(nuevoNivel.value);
      if (r === null) { avisar('Escribí un nivel, por ejemplo 0,705'); return; }
      if (!niveles.includes(r)) ponerNiveles([...niveles, r].sort((a, b) => a - b));
    };
    nuevoNivel.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
    editor.replaceChildren(...[
      h('div', { className: 'cab' }, h('h3', {}, titulo), boton('Listo', () => marcar(null), 'chico')),
      d.tipo === 'fibo' && boton('⇅ Dar vuelta: punto 1 por punto 2', () => cambiar(d, { p: [...d.p].reverse() })),
      d.tipo === 'alerta' && p(d.f ? `Sonó el ${new Date(d.f).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}.` : 'Arrastrá el punto amarillo o escribí el precio. Suena una vez.', d.f ? 'alerta' : 'suave'),
      h('div', { className: 'campos' }, ...d.p.map((_, i) => campo(i))),
      d.tipo === 'fibo' && [
        h('div', { className: 'chips' }, ...niveles.map((r) => { const b = boton(`${String(r).replace('.', ',')} ✕`, () => { if (niveles.length > 1) ponerNiveles(niveles.filter((x) => x !== r)); }); b.ariaLabel = `Sacar ${r}`; return b; })),
        h('div', { className: 'campos' }, nuevoNivel, boton('Agregar nivel', agregar)),
        p(['Los próximos Fibonacci salen con estos niveles. ', boton('Volver a los de siempre', () => ponerNiveles(Grafico.FIB), 'enlace')], 'suave'),
      ],
      d.tipo !== 'alerta' && d.tipo !== 'medir' && h('div', { className: 'chips colores', role: 'group', ariaLabel: 'Color' }, ...COLORES.map(([c, n]) => {
        const b = apretar(boton('', () => cambiar(d, { c })), (d.c || COLORES[0][0]) === c);
        b.ariaLabel = n;
        b.style.setProperty('--c', c);
        return b;
      })),
      d.tipo === 'alerta' && d.f && boton('Volver a activar', () => { prepararSonido(); cambiar(d, { dir: null, f: 0 }); }),
      d.tipo === 'alerta' && masDeAlerta(vista.symbol, d),
    ].flat().filter(Boolean));
  }

  // La operación en curso, con la forma que dibuja grafico.js. Sin stop o sin objetivos no hay zona que dibujar.
  function dibujoPlan() {
    const x = plan();
    if (!x || !vista) return [];
    const ent = x.entrada ?? vista.ultima.close;
    const s = x.posSide === 'long' ? 1 : -1;
    if (!ent || !x.stop || !x.objetivos.length || (ent - x.stop) * s <= 0) return [];
    if (x.objetivos.some((o, i) => (o - (i ? x.objetivos[i - 1] : ent)) * s <= 0)) return [];
    const t = vista.ultima.timestamp;
    return [{ id: 'plan', tipo: 'pos', s, t, t1: x.t1 ?? zona?.t1 ?? t - vista.paso * 14, t2: x.t2 ?? zona?.t2 ?? t + vista.paso * 6, ent, stop: x.stop, tp: x.objetivos }];
  }
  function alMover(L, d, antes) {
    if (antes) { // se soltó
      if (!foto) return undefined; // fue un toque, no se movió nada
      anotarPaso(foto);
      foto = null;
      if (d && d.id !== 'plan') guardar(vista.symbol, lista);
      return editar();
    }
    foto ??= sacarFoto();
    if (d.id === 'plan') {
      const previo = dibujoPlan()[0];
      zona = { t1: d.t1, t2: d.t2 };
      alArrastrar({ entrada: previo && d.ent !== previo.ent ? redondo(d.ent) : null, stop: redondo(d.stop), objetivos: d.tp.map(redondo), ...zona });
    } else {
      const nuevo = d.tipo === 'alerta' ? { ...d, dir: null, f: 0 } : d;
      lista = lista.map((x) => (x.id === d.id ? nuevo : x)); // se guarda al soltar
    }
  }
  const porciento = (x) => `${x < 0 ? '−' : '+'}${Math.abs(x * 100).toLocaleString('es-AR', { maximumFractionDigits: 2 })} %`;
  function pintar() {
    elPrecio.textContent = formato(vista.ultima.close);
    alPrecio?.(vista.ultima.close);
    const x = plan();
    const sueltas = !x || dibujoPlan().length ? [] : [{ v: x.entrada, n: 'Entrada', c: '#eef3ef' }, { v: x.stop, n: 'Stop', c: '#ff7b7b' }].filter((l) => l.v);
    vista.grafico.fijas([...lineas(vista.symbol), ...sueltas].map((l) => ({ ...l, n: `${l.n} ${formato(l.v)}`,
      ...(l.id && { texto: (v) => `${l.n} ${formato(v)}${l.ent ? ` ${porciento(v / l.ent - 1)}` : ''}${l.plata ? ` · ${l.plata(v)}` : ''}` }) })));
  }

  // ---------- Smart Money y niveles
  const prendidos = () => (cfg().sinNiv ? [] : N.conOte(cfg().niv).filter((k) => k !== '-OTE'));
  function ponerCapa() {
    const on = prendidos();
    if (!on.includes('OTE') && otes.length) { otes = []; contarOtes(); }
    const capas = [cerradas.length && !cfg().sinMarcas && R.crearCapaRegistro(cerradas), on.length && N.crearCapa({ on, niveles: () => niveles, otes: () => otes, formato })].filter(Boolean);
    vista?.grafico.capa(capas.length ? (x) => capas.map((f) => f(x)).join('') : null);
  }
  /** Qué tiene cerca el precio y qué sigue si lo rompe. */
  function contarNiveles() {
    if (!vista || !niveles.length) { cercaNiv.replaceChildren(); return; }
    const ahora = vista.ultima.close;
    const decir = (x) => `${formato(x.v)} (${porciento(x.v / ahora - 1)})`;
    const { arriba, abajo } = N.porLado(niveles, ahora);
    cercaNiv.replaceChildren(...[['Arriba', arriba, 'por encima'], ['Abajo', abajo, 'por debajo']].filter(([, [x]]) => x)
      .map(([lado, [x, y], donde]) => p([h('b', {}, `${lado}: ${decir(x)}. `), `${x.nombres.join(' + ')}. `, y && `Si cierra ${donde}, el próximo es ${decir(y)}.`].filter(Boolean))));
  }
  function contarOtes(falta) {
    textoOte.replaceChildren(...otes.map((o) => p([h('b', {}, `OTE ${o.nombre}: ${formato(o.bajo)} a ${formato(o.alto)}. `),
      `${ESTADOS[o.estado]}. Se invalida debajo de ${formato(o.invalida)}. Parciales en ${formato(o.p1)} y ${formato(o.p2)}.`])));
    if (vista && prendidos().includes('OTE') && !otes.length && !falta) textoOte.append(p('Sin zona OTE vigente en 4 h ni en 1 día.', 'suave'));
  }
  async function leerNiveles() {
    clearTimeout(relojNiveles);
    const yo = ++lecturaNiveles;
    const mio = turno;
    const on = prendidos();
    const sigue = () => yo === lecturaNiveles && mio === turno;
    if (!vista) return;
    const { symbol } = vista;
    const datos = {};
    let interes = null;
    let falta = false;
    if (!document.hidden) {
      for (const m of N.queLeer(on, marco)) {
        try { datos[m] = await velas(symbol, VELAS, m); } catch { falta = true; }
        if (!sigue()) return;
      }
      if (on.includes('LIQ')) {
        try { const r = await mercado('open-interest-history', { symbol, period: '1h' }, { fondo: true }); interes = r?.list || r; } catch { falta = true; }
        if (!sigue()) return;
      }
      // Si algo no se pudo leer se muestra lo demás; lo viejo no queda dibujado como si fuera de ahora.
      try { niveles = N.armarNiveles({ on, marco, velas: datos, interes: Array.isArray(interes) ? interes : null, semanas }); } catch { niveles = []; falta = true; }
      otes = !on.includes('OTE') ? [] : TIEMPOS_OTE.flatMap(([m, nombre, n]) => { const z = zonaOte(datos[m]?.slice(-n)); return z ? [{ ...z, nombre }] : []; });
      contarNiveles();
      contarOtes(falta);
      ponerCapa(); // avisa al gráfico que hay algo nuevo para pintar
      avisoNiv.textContent = falta ? 'No pude leer algunos niveles. Reintento en un minuto.'
        : on.includes('LIQ') && !niveles.some((x) => x.nombres.some((n) => n.startsWith('Liq'))) ? `Sin datos suficientes para estimar liquidaciones de ${symbol}.` : '';
    }
    relojNiveles = setTimeout(leerNiveles, REFRESCO_NIVELES_MS);
  }

  // ---------- Alertas
  function probarAlertas(symbol, actual) {
    if (foto) return; // se está arrastrando
    const L = symbol === vista?.symbol ? lista : almacen.leer()[symbol] || [];
    const r = revisar(L, actual);
    if (r.lista === L) return;
    guardar(symbol, r.lista);
    if (!r.sonaron.length) return;
    sonar();
    avisar(`${symbol.replace(/USDT$/, '')} llegó a ${r.sonaron.map((d) => formato(d.p[0].v)).join(' y ')}. Ahora ${formato(actual)}.`);
    if (symbol === vista?.symbol) editar();
  }
  vigilar({ mercado, alPrecio: probarAlertas,
    pendientes: () => Object.entries(almacen.leer()).filter(([s, L]) => (s !== vista?.symbol || !reloj) && L.some((d) => d.tipo === 'alerta' && !d.f)).map(([s]) => s) });

  // ---------- Datos
  const leidas = new Map(); // { hora, velas: promesa }
  async function velas(symbol, limit, interval) {
    if (interval === '1W') return semanas(await velas(symbol, VELAS_SEMANAL, '1D'));
    const clave = `${symbol} ${interval} ${limit}`;
    const ahora = Date.now();
    for (const [k, x] of leidas) if (ahora - x.hora > VALEN_VELAS_MS) leidas.delete(k);
    if (!leidas.has(clave)) {
      const x = { hora: ahora, velas: mercado('candles', { symbol, interval, limit }, { fondo: true }).then((L) => L.map(aVela).sort((a, b) => a.timestamp - b.timestamp)) };
      leidas.set(clave, x);
      x.velas.catch(() => { if (leidas.get(clave) === x) leidas.delete(clave); });
    }
    return leidas.get(clave).velas;
  }

  /** Busca divergencias en todos los tiempos, no solo en el que se está mirando. */
  async function verDivergencias(symbol, mio) {
    for (const [i, [valor]] of document.hidden ? [] : MARCOS.entries()) {
      try {
        const d = Grafico.vigente(await velas(symbol, VELAS, valor));
        if (mio !== turno) return;
        anotar(i, d ? `${d.s > 0 ? 'Alcista' : 'Bajista'} · ${d.hace}` : 'Sin div.', d ? (d.s > 0 ? 'sube' : 'baja') : '');
      } catch { if (mio !== turno) return; anotar(i, 'No leída'); }
    }
    relojDivergencias = setTimeout(() => verDivergencias(symbol, mio), REFRESCO_DIVERGENCIAS_MS);
  }

  // El acierto pide miles de velas: recién cuando se baja hasta su texto.
  let aMedir = null;
  const mirarAcierto = new IntersectionObserver(([x]) => { if (x.isIntersecting && aMedir) { const f = aMedir; aMedir = null; f(); } }, { rootMargin: '80px' });
  function medirAlVer(symbol, mio) {
    aMedir = () => verAcierto(symbol, mio);
    mirarAcierto.disconnect();
    mirarAcierto.observe(acierto);
  }

  /** Porcentaje de acierto de las divergencias pasadas de esta moneda en el tiempo elegido. */
  async function verAcierto(symbol, mio) {
    const interval = marco;
    const clave = `${symbol} ${interval}`;
    const nombre = MARCOS.find(([valor]) => valor === interval)[1];
    try {
      if (!(Date.now() - aciertos.get(clave)?.hora < VALE_ACIERTO_MS)) {
        const pedido = interval === '1W' ? '1D' : interval; // las semanales se arman con diarias
        const crudas = (await historial(symbol, pedido, Grafico.PASO[pedido], VELAS_ACIERTO[interval] * (interval === '1W' ? 7 : 1), () => mio === turno)).map(aVela);
        const L = interval === '1W' ? semanas(crudas) : crudas;
        aciertos.set(clave, { hora: Date.now(), dato: { ...medir(L, Grafico.divergencias(L)), dias: Math.round((L.length * Grafico.PASO[interval]) / 864e5) } });
      }
      if (mio !== turno) return;
      const { alcista, bajista, dias } = aciertos.get(clave).dato;
      const total = alcista.total + bajista.total;
      const parte = (n, c) => `${n} ${c.total ? `${Math.round((c.bien / c.total) * 100)}% (${c.bien} de ${c.total})` : 'sin casos'}`;
      acierto.textContent = total
        ? `Acierto en ${symbol}, ${nombre}: ${Math.round(((alcista.bien + bajista.bien) / total) * 100)}%. ${parte('Alcistas', alcista)}, ${parte('bajistas', bajista)}, en ${dias} días.${total < POCOS_CASOS ? ' Son pocos casos: tomalo con pinzas.' : ''} Al azar daría cerca de 50%, y faltan las comisiones.`
        : `${symbol} no tuvo divergencias para medir en ${nombre}.`;
    } catch { if (mio === turno) acierto.textContent = 'No pude medir el acierto de las divergencias. Tocá el tiempo para reintentar.'; }
  }

  function pausar() { turno++; falla = null; latido = null; clearTimeout(relojFalla); minis.forEach((m) => m.pausar()); clearInterval(reloj); reloj = null; clearTimeout(relojDivergencias); clearTimeout(relojNiveles); if (caja.classList.contains('lleno')) agrandar.click(); }

  function ponerBotones(G) {
    if (herramientas.childElementCount) return;
    herramientas.append(...G.HERR.map(([k, n]) => boton(n, () => dibujar(k))));
    indicadores.append(...G.IND.map(([k, n]) => {
      const b = apretar(boton(n, () => {
        const L = cfg().ind;
        const si = !L.includes(k);
        ajustar({ ind: si ? [...L, k] : L.filter((x) => x !== k) });
        apretar(b, si);
        ponerIndicadores();
        minis.forEach((m) => m.indicadores());
      }), cfg().ind.includes(k));
      return b;
    }));
  }

  // Al volver a la app o recuperar internet: reintenta lo que falló o pone al día las velas.
  const despertar = () => {
    if (document.hidden) return;
    if (falla) ver(falla.symbol).catch(() => {});
    else latido?.();
  };
  document.addEventListener('visibilitychange', despertar);
  window.addEventListener('online', despertar);

  /** vuelta: cuántas veces ya se reintentó solo. */
  async function ver(symbol, vuelta = 0) {
    turno++;
    pedido = symbol;
    falla = null;
    latido = null;
    clearTimeout(relojFalla);
    clearInterval(reloj);
    reloj = null;
    clearTimeout(relojDivergencias);
    clearTimeout(relojNiveles);
    niveles = [];
    otes = [];
    cercaNiv.replaceChildren();
    textoOte.replaceChildren();
    avisoNiv.textContent = '';
    const mio = turno;
    const otra = vista?.symbol !== symbol;
    foto = null;
    acierto.textContent = 'Midiendo las divergencias pasadas…';
    elContrato.textContent = `${symbol} ▾`;
    tramo.textContent = otra ? `Leyendo ${symbol}…` : '';
    if (otra) { elPrecio.textContent = ''; zona = null; marcar(null); MARCOS.forEach((_, i) => anotar(i, '…')); vista?.grafico.quitar(); vista = null; cerradas = []; elRegistro.hidden = true; } // las velas de otra moneda no pueden quedar bajo este nombre
    ficha.elegir(symbol);
    const visto = marco;
    let G;
    let fuente;
    let contrato;
    let datos;
    try {
      G = await cargarBiblioteca();
      if (mio !== turno) return;
      ponerBotones(G);
      fuente = crearFuente({ symbol, marco: visto, paso: G.PASO[visto], mercado, sigue: () => mio === turno });
      [[contrato], datos] = await Promise.all([mercado('instruments', { symbol }), fuente.abrir()]);
      if (mio !== turno) return;
      if (!contrato || !datos.length) throw Object.assign(new Error(`Bitget no tiene futuros USDT de ${symbol}`), { definitivo: true });
    } catch (error) {
      if (mio !== turno) return;
      if (error.definitivo) { tramo.textContent = `${error.message}. Elegí otro contrato.`; throw error; }
      tramo.replaceChildren(`No pude leer ${symbol}. Reintento solo. `, boton('Reintentar ahora', () => ver(symbol).catch(() => {})));
      falla = { symbol };
      relojFalla = setTimeout(() => { if (mio === turno) ver(symbol, vuelta + 1).catch(() => {}); }, Math.min(3000 * 2 ** vuelta, 30000));
      throw error;
    }
    vista?.grafico.quitar();
    const tick = Number(contrato.priceMultiplier);
    const decP = decimales(contrato.priceMultiplier);
    lista = almacen.leer()[symbol] || [];
    const grafico = G.montar(lienzo, { num: formato, dibujos: () => [...lista, ...dibujoPlan()], alElegir: (d) => { if (d.id !== elegido) marcar(d.id); }, alCambiar: alMover,
      alSoltarLinea: async (l, v) => { await alMoverLinea(l, redondo(v)); if (vista?.grafico === grafico) pintar(); } });
    vista = { symbol, grafico, ultima: datos.at(-1), paso: G.PASO[visto], tick, decP };
    alContrato(contrato, vista.ultima.close);
    grafico.elegir(elegido);
    grafico.iman(cfg().iman);
    let desde = datos[0].timestamp;
    const contar = (texto) => { tramo.textContent = `${texto} ${visto === '1D' || visto === '1W' ? new Date(desde + 432e5).toLocaleDateString('es-AR') : new Date(desde).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}.`; };
    const alPedir = async () => {
      tramo.textContent = 'Trayendo velas más viejas…';
      try {
        const t = await fuente.anteriores();
        if (t.velas.length) desde = t.velas[0].timestamp;
        if (mio === turno) contar(t.hay ? 'Deslizá para ver más atrás. Cargado desde el' : 'Historial completo desde el');
        return t;
      } catch {
        if (mio === turno) tramo.textContent = 'No pude traer velas más viejas. Deslizá de nuevo para reintentar.';
        await new Promise((listo) => setTimeout(listo, 2000)); // para no insistir en cada movimiento del dedo
        return { velas: [], hay: true };
      }
    };
    contar('Deslizá para ver más atrás. Cargado desde el');
    grafico.datos(datos, { paso: vista.paso, pasoP: tick, decP, alPedir });
    puestos = '-';
    ponerIndicadores();
    leerRegistro();
    ponerCapa();
    leerNiveles();
    pintar();
    editar();
    probarAlertas(symbol, vista.ultima.close);
    verDivergencias(symbol, mio);
    medirAlVer(symbol, mio);
    let leyendo = false;
    latido = async () => {
      if (document.hidden || leyendo || mio !== turno) return;
      leyendo = true;
      try {
        const nuevas = await fuente.ultimas();
        if (mio !== turno) return;
        if (hayHueco(vista.ultima, nuevas)) { ver(symbol).catch(() => {}); return; }
        nuevas.forEach((x) => grafico.ultima(x));
        vista = { ...vista, ultima: nuevas.at(-1) };
        elPrecio.classList.remove('viejo');
        pintar();
        contarNiveles();
        probarAlertas(symbol, vista.ultima.close);
      } catch { if (mio === turno) elPrecio.classList.add('viejo'); } finally { leyendo = false; }
    };
    reloj = setInterval(latido, REFRESCO_MS);
    guardados.clear();
    ponerMosaico();
  }

  /** Pone una alerta desde afuera, por ejemplo la que llega en un enlace. */
  function agregarAlerta(symbol, v) {
    const L = almacen.leer()[symbol] || [];
    if (alertasDe(L).some((d) => d.p[0].v === v && !d.f)) return;
    guardar(symbol, [...L, { id: `d${Date.now().toString(36)}`, tipo: 'alerta', p: [{ t: Date.now(), v }] }]);
  }

  return { caja, ver, pausar, agregarAlerta, refrescar: () => { if (vista) { pintar(); minis.forEach((m) => m.pintar()); } } };
}
