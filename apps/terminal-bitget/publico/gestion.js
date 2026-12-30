// Manejo de las operaciones abiertas: cerrar todo o una parte, cambiar los TP y el stop, y break even después del TP1.
import * as A from './avisos-tp.js';
import * as G from './gestion-regla.js';
import * as L from './logica.js';
import { borrarPermiso, guardarPermiso, guardarRegistro, leerRegistro } from './permiso.js';

const AUTO = 'terminal.be.auto';
const ORDEN = '/api/v3/trade/place-order';
const PARTES = [['100', 'Todo'], ['75', '75 %'], ['50', '50 %'], ['25', '25 %']];
const REINTENTO_MS = 60 * 1000;

export function crearGestion({ ui, estado, pedir, mandarOrden, refrescar, contratoDe, planesDe, guardarPlan, verCuenta, verBloqueada, mostrar }) {
  const { h, p, linea, boton, campo, opciones, signo, conSigno, num, precio, avisar, preguntar, conBoton } = ui;
  let registro = {};
  let conAvisos = false;
  let pendiente = null; // moneda del aviso que se tocó
  const intentado = {}; // para no repetir el automático en cada lectura
  const auto = () => localStorage.getItem(AUTO) === '1';
  const real = () => (estado().sesion?.demo ? p('Cuenta demo: no es plata real.', 'suave') : p('CUENTA REAL.', 'alerta'));
  const titulo = (x) => `${x.symbol} ${x.posSide}`;
  const planDe = (x) => planesDe(estado().sesion).find((q) => q.symbol === x.symbol && q.posSide === x.posSide);
  const actual = (x) => estado().cuenta?.posiciones.find((y) => G.claveDe(y) === G.claveDe(x));

  /** Vuelve a leer la cuenta de verdad: si ya había una lectura en curso, espera y pide otra. */
  async function releer() {
    const desde = Date.now();
    while (estado().leyendo) await new Promise((listo) => setTimeout(listo, 150));
    await refrescar();
    if (!(estado().cuenta?.hora >= desde)) throw new Error('No pude leer tu cuenta. Probá de nuevo');
  }

  /** Manda los cambios de a uno. Con un rechazo corta ahí; con una duda no repite. */
  async function ejecutar(cambios) {
    let dudas = 0;
    for (const [n, c] of cambios.entries()) {
      if (c.plan) { guardarPlan(c.plan.clientOid, c.plan); continue; }
      const r = await pedir('POST', c.camino, c.datos);
      if (r.tipo === 'rechazo') {
        await releer().catch(() => {}); // lo que importa es el motivo del rechazo
        throw new Error(`${n ? 'Una parte quedó hecha, pero esto no' : 'No se hizo'}${c.texto ? ` (${c.texto})` : ''}: ${r.mensaje}`);
      }
      if (r.tipo === 'duda') dudas++;
    }
    await releer();
    return dudas;
  }

  async function cerrar(x0) {
    const { total, markPrice, unrealisedPnl } = x0;
    const v = await preguntar(`Cerrar ${titulo(x0)}`, [real(), opciones('parte', 'Cuánto cerrar', PARTES),
      linea('Tamaño actual', `${total} (${num(total * markPrice)} USDT)`),
      linea('Resultado si cerrás todo (aprox.)', `${conSigno(unrealisedPnl)} USDT`, signo(Number(unrealisedPnl))),
      p('Sale a precio de mercado. Si cerrás una parte, el stop y los TP siguen puestos para el resto.', 'suave')], 'Cerrar a mercado');
    if (!v) return;
    await releer();
    const x = actual(x0);
    if (!x) throw new Error('Esa operación ya está cerrada');
    const { holdMode } = estado().cuenta;
    const id = L.nuevoClientOid();
    await mandarOrden(ORDEN, v.parte === '100' ? L.armarCierre(x, holdMode, id) : G.armarCierreParcial(x, Number(v.parte), await contratoDe(x.symbol), holdMode, id));
    await releer();
  }

  async function editar(x0) {
    const contrato = await contratoDe(x0.symbol);
    await releer();
    let valores = {};
    let error = '';
    for (;;) {
      const x = actual(x0);
      if (!x) throw new Error('Esa operación ya está cerrada');
      const { estrategias, holdMode } = estado().cuenta;
      const plan = planDe(x);
      const valor = (k, v) => valores[k] ?? String(v ?? '');
      const puestos = G.tpsDe(x, estrategias);
      const stop = G.stopsDe(x, estrategias)[0];
      const precioCampo = (texto, name, v) => campo(texto, { name, inputMode: 'decimal', value: valor(name, v) });
      const escrito = await preguntar(`TP y stop de ${titulo(x)}`, [
        error && p(error, 'alerta'),
        linea('Entrada / ahora', `${precio(x.avgPrice)} / ${precio(x.markPrice)}`),
        ...puestos.map((t, i) => precioCampo(`TP${i + 1}, cierra ${t.qty || 'todo'}`, `tp:${t.id}`, t.e.takeProfit)),
        ...G.pendientesDe(plan).map((t) => precioCampo(`TP${t.i + 1}, todavía sin poner`, `pl:${t.i}`, t.precio)),
        precioCampo('Stop', 'stop', stop?.stopLoss),
        h('div', { className: 'dos' }, precioCampo('TP nuevo (opcional)', 'nuevo', ''), precioCampo('Cierra (% de la posición)', 'parte', '50')),
        p('Para sacar un TP, dejalo vacío.', 'suave')], 'Revisar cambios');
      if (!escrito) return;
      valores = escrito;
      let cambios;
      try { cambios = G.armarCambios({ x, estrategias, plan, valores, contrato, holdMode, nuevoId: L.nuevoClientOid }); error = ''; } catch (e) { error = e.message; continue; }
      if (!cambios.length) { avisar('No cambiaste nada'); return; }
      if (!await preguntar('¿Hacer estos cambios?', [real(), ...cambios.map((c) => p(c.texto))], 'Sí, cambiar')) continue;
      const dudas = await ejecutar(cambios);
      avisar(dudas ? 'Sin respuesta clara de Bitget: revisá los TP y el stop antes de repetir' : 'Cambios hechos');
      return;
    }
  }

  // ---------- Break even ----------

  async function moverBe(x0) {
    const contrato = await contratoDe(x0.symbol);
    await releer();
    const x = actual(x0);
    if (!x) throw new Error('Esa operación ya está cerrada');
    const { estrategias, holdMode } = estado().cuenta;
    const dudas = await ejecutar(G.armarBe({ x, estrategias, contrato, holdMode, nuevoId: L.nuevoClientOid }));
    const y = actual(x);
    const bien = y && G.protegida(y, estado().cuenta.estrategias);
    avisar(bien ? `Stop de ${x.symbol} en tu entrada, ${precio(G.precioBe(x, contrato))}` : dudas ? 'Sin respuesta clara de Bitget: revisá el stop' : 'Bitget aceptó el cambio, pero todavía no lo muestra. Revisá el stop');
  }
  async function preguntarBe(x) {
    const tocado = registro[G.claveDe(x)]?.estado === 'tocado';
    if (await preguntar(`Stop de ${titulo(x)} a break even`, [real(),
      tocado ? p('Se ejecutó el TP1.', 'sube') : registro[G.claveDe(x)]?.estado === 'esperando' && p('Bitget todavía no muestra el TP1 ejecutado.', 'alerta'),
      linea('Stop nuevo (tu entrada)', precio(x.avgPrice)), linea('Precio ahora', precio(x.markPrice)),
      p('Si el precio vuelve a tu entrada, se cierra lo que quede casi sin ganar ni perder. No cubre comisiones ni funding.', 'suave')], 'Pasar a break even')) await moverBe(x);
  }

  /** Después de cada lectura de la cuenta, antes de mostrarla. */
  async function alLeer() {
    const { sesion, cuenta } = estado();
    try {
      registro = G.avanzarBe(await leerRegistro(), { ...cuenta, planes: planesDe(sesion), ahora: Date.now() });
      await guardarRegistro(registro);
      conAvisos = await A.activos();
      if (conAvisos) A.sincronizar(G.paraAvisos(registro, cuenta)).catch(() => {}); // se reintenta en la próxima lectura
    } catch { /* sin memoria en el navegador no hay break even, pero la cuenta se ve igual */ }
  }
  /** Con la cuenta ya en pantalla: lo que pidió el aviso y el modo automático. */
  function despues() {
    const { cuenta } = estado();
    pintar();
    if (document.querySelector('#dialogo').open) return;
    if (pendiente) {
      const symbol = pendiente;
      pendiente = null;
      const mias = cuenta.posiciones.filter((x) => x.symbol === symbol);
      const x = mias.find((y) => registro[G.claveDe(y)]?.estado === 'tocado') || mias.find((y) => !G.protegida(y, cuenta.estrategias));
      if (x && !G.protegida(x, cuenta.estrategias)) setTimeout(() => preguntarBe(x).catch((e) => avisar(e.message)));
      else avisar(mias.length ? `El stop de ${symbol} ya está en break even` : `La operación de ${symbol} ya está cerrada`);
      return;
    }
    if (!auto()) return;
    const x = cuenta.posiciones.find((y) => registro[G.claveDe(y)]?.estado === 'tocado' && !(Date.now() - intentado[G.claveDe(y)] < REINTENTO_MS));
    if (!x) return;
    intentado[G.claveDe(x)] = Date.now();
    setTimeout(() => moverBe(x).catch((e) => avisar(`No pude pasar ${x.symbol} a break even: ${e.message}`)));
  }

  // ---------- Pantalla ----------

  const accion = (texto, x, tarea, clase = 'chico') => boton(texto, (e) => conBoton(e.currentTarget, () => tarea(x)), clase);
  const botones = (x) => [accion('Cerrar', x, cerrar), accion('TP y stop', x, editar),
    registro[G.claveDe(x)]?.estado !== 'tocado' && Number(x.unrealisedPnl) > 0 && !G.protegida(x, estado().cuenta.estrategias) && accion('Break even', x, preguntarBe)];
  const tocado = (x) => registro[G.claveDe(x)]?.estado === 'tocado' && h('div', { className: 'recuadro' }, h('strong', {}, 'Se ejecutó el TP1'),
    p(`Podés pasar el stop a tu entrada, ${precio(x.avgPrice)}.`), accion('Pasar stop a break even', x, moverBe, 'principal'));

  /** La operación de la moneda que se está mirando, debajo del gráfico. */
  function pintar() {
    const caja = document.querySelector('#mi-posicion');
    if (!caja) return;
    const symbol = document.querySelector('#v-operar [name=symbol]')?.value;
    const { cuenta } = estado();
    caja.replaceChildren(...(cuenta?.posiciones || []).filter((x) => x.symbol === symbol).map((x) => h('div', { className: 'fila' },
      h('div', { className: 'linea' }, h('strong', {}, `Tu ${x.posSide} abierto`), h('strong', { className: signo(Number(x.unrealisedPnl)) }, `${conSigno(x.unrealisedPnl)} USDT`)),
      ...G.tpsDe(x, cuenta.estrategias).map((t, i) => linea(`TP${i + 1}, cierra ${t.qty || 'todo'}`, precio(t.precio))),
      ...[G.stopsDe(x, cuenta.estrategias)[0]].map((e) => linea('Stop', e ? precio(e.stopLoss) : 'Sin stop', e ? '' : 'alerta')),
      tocado(x), h('div', { className: 'botones' }, ...botones(x).filter(Boolean)))));
  }

  async function apagarAuto() {
    localStorage.removeItem(AUTO);
    await borrarPermiso();
  }
  async function prenderAuto() {
    const si = await preguntar('Break even automático', [
      p('Cuando se ejecute el TP1, el stop pasa solo a tu entrada, aunque la terminal esté cerrada o bloqueada.'),
      p('Para eso este celular guarda un permiso para firmar en Bitget sin pedir la huella. Tu clave no sale del celular ni va a otro servidor, y no tiene permiso de retiro.'),
      p('Mientras esté prendido, alguien con tu celular desbloqueado podría aprovechar ese permiso. Apagalo cuando no lo uses.', 'alerta'),
      p('El precio se revisa cada 2 minutos, más o menos. Necesita internet y que el ahorro de batería no frene el navegador. Si no puede, te avisa para hacerlo a mano.', 'suave')], 'Prender automático');
    if (!si) return;
    await guardarPermiso(estado().sesion);
    localStorage.setItem(AUTO, '1');
    avisar('Automático prendido');
  }
  function panel() {
    const cambiar = (tarea) => (e) => conBoton(e.currentTarget, async () => { try { await tarea(); } finally { conAvisos = await A.activos(); verCuenta(); } });
    const partes = [h('h2', {}, 'Cuando se ejecuta el TP1')];
    if (!conAvisos) return [...partes, p('Te llega un aviso al celular para pasar el stop a break even. Sirve en operaciones con más de un TP.', 'suave'), boton('Activar avisos', cambiar(A.activar))];
    const modo = opciones('modoBe', 'Pasar el stop a break even', [['mano', 'Lo confirmo yo'], ['auto', 'Automático']]);
    for (const i of modo.querySelectorAll('input')) i.checked = (i.value === 'auto') === auto();
    modo.addEventListener('change', async (e) => {
      try { await (e.target.value === 'auto' ? prenderAuto() : apagarAuto()); } catch (error) { avisar(error.message); }
      verCuenta();
    });
    return [...partes, modo, p(auto() ? 'Se mueve solo, aunque la terminal esté cerrada, y te avisa cómo salió.' : 'Te llega el aviso y lo confirmás con un toque.', 'suave'),
      boton('Apagar avisos', cambiar(async () => { await apagarAuto(); await A.apagar(); }), 'chico')];
  }
  /** Lo que se ve con la terminal bloqueada. */
  const enBloqueada = () => [
    pendiente && p(`Desbloqueá para pasar el stop de ${pendiente} a break even.`, 'alerta'),
    auto() && h('div', { className: 'recuadro' }, h('strong', {}, 'Break even automático prendido'), p('Sigue activo con la terminal bloqueada.'),
      boton('Apagar', (e) => conBoton(e.currentTarget, async () => { await apagarAuto(); verBloqueada(); }), 'chico'))].filter(Boolean);

  function tomarAviso() {
    const [, symbol] = /^#be=([A-Z0-9]{2,30})$/.exec(location.hash) || [];
    if (!symbol) return;
    history.replaceState(null, '', location.pathname);
    pendiente = symbol;
    mostrar('cuenta');
  }
  return { alLeer, despues, botones, tocado, panel, enBloqueada, pintar, tomarAviso,
    /** Al borrar la clave: no queda ningún permiso ni aviso en el celular. */
    olvidar: async () => { registro = {}; await apagarAuto(); await guardarRegistro({}); await A.apagar(); } };
}
