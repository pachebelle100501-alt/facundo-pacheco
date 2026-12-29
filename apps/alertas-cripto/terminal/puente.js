// Une el gráfico compartido con la app de alertas: usa los dibujos ya guardados y pasa las alertas del gráfico
// a la lista de la app, que es la que avisa por notificación con todo cerrado.

import { partes } from './sectores.js';
import { h, p } from './ui.js';
import { crearGrafico } from './vista-grafico.js';

const APP = 'alertasCripto.v1';
const SERVIDOR = 'https://alertas-cripto.pachebelle100501.workers.dev/';
const DEL_GRAFICO = 'g-';
const NOTA = 'gráfico';

/** El servidor de avisos mira precios spot: sirve para criptos con el mismo precio que su contrato, no para acciones ni contratos por mil. */
export const avisaCerrada = (symbol, symbolType) => (!symbolType || symbolType === 'crypto') && partes(symbol.slice(0, -4)).factor === 1;

/** Pone en los datos de la app las alertas de un contrato. Devuelve los datos nuevos, sin tocar los que no son del gráfico. */
export function fusionar(S, symbol, alertas) {
  const c = symbol.slice(0, -4);
  const prefijo = `${DEL_GRAFICO}${symbol}-`;
  const viejas = new Map(S.al.map((a) => [a.id, a]));
  const mias = alertas.map((d) => {
    const v = d.p[0].v;
    const a = viejas.get(prefijo + d.id);
    const misma = a && a.p === v;
    // Con otro precio, o reactivada, es otra versión (v): así el servidor vuelve a mirarla desde cero.
    if (misma && !(a.f && !d.f)) return { ...a, f: !!d.f };
    return { id: prefijo + d.id, c, p: v, n: a?.n || NOTA, dir: '', on: a?.on ?? true, f: !!d.f, v: a ? (a.v || 0) + 1 : 0 };
  });
  const coins = S.coins.some((x) => x.t === c) || !mias.length ? S.coins : [...S.coins, { t: c, g: '', b: `${c}USDT`, z: '' }];
  return { ...S, coins, al: [...S.al.filter((a) => !a.id.startsWith(prefijo)), ...mias] };
}

const leerApp = () => { try { const S = JSON.parse(localStorage.getItem(APP)); return S?.coins && S?.al ? S : null; } catch { return null; } };
const guardarApp = (S) => { try { localStorage.setItem(APP, JSON.stringify(S)); return true; } catch { return false; } };

async function suscripcion() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return null;
  return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) || null;
}

/** Igual que la app: manda la lista entera y recibe cuáles ya sonaron. */
async function sincronizar() {
  const S = leerApp();
  const s = S && await suscripcion();
  if (!s) return null;
  const r = await fetch(SERVIDOR, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ action: 'sync', sub: s.toJSON(), coins: S.coins, alerts: S.al, rsi: !!S.rsi, channels: S.ch || null }) });
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).fired || {};
}

export function crear(opciones) {
  const { dibujos } = opciones;
  const tipos = {}; // symbolType de cada contrato visto
  let estado = '';
  let reloj;
  const cartel = p('', 'suave');
  const decir = (texto) => { estado = texto; cartel.replaceChildren(texto, texto.includes('activá') ? h('a', { href: './' }, ' Ir a Alertas') : ''); };

  async function mandar() {
    try {
      const sonaron = await sincronizar();
      if (!sonaron) return decir('Suena con esta pantalla abierta. Para que avise con todo cerrado, activá los avisos.');
      decir('Avisa también con la app cerrada.');
      const S = leerApp();
      let cambio = false;
      const todos = { ...dibujos.leer() };
      for (const a of S.al) {
        if (!a.id.startsWith(DEL_GRAFICO) || a.f || sonaron[a.id] !== (a.v || 0)) continue;
        a.f = true;
        cambio = true;
        const [, symbol, id] = /^g-([A-Z0-9]+USDT)-(.+)$/.exec(a.id) || [];
        if (todos[symbol]) todos[symbol] = todos[symbol].map((d) => (d.id === id ? { ...d, f: Date.now() } : d));
      }
      if (cambio) { guardarApp(S); dibujos.guardar(todos); }
    } catch { decir('No pude conectar con el servidor de avisos: por ahora suena solo con esta pantalla abierta.'); }
    return undefined;
  }
  function alAlertas(symbol, lista) {
    if (!avisaCerrada(symbol, tipos[symbol])) return;
    const S = leerApp();
    if (!S || !guardarApp(fusionar(S, symbol, lista))) return decir('Suena con esta pantalla abierta. Para que avise con todo cerrado, activá los avisos.');
    clearTimeout(reloj);
    reloj = setTimeout(mandar, 800);
    return undefined;
  }
  const masDeAlerta = (symbol) => {
    if (!avisaCerrada(symbol, tipos[symbol])) decir('En este contrato suena solo con esta pantalla abierta.');
    else if (!estado || estado.startsWith('En este')) decir('Conectando con el servidor de avisos…');
    return cartel;
  };

  const aviso = h('div', { className: 'aviso-grafico', hidden: true });
  aviso.setAttribute('role', 'status');
  document.body.append(aviso);
  let relojAviso;
  const avisar = (texto) => { aviso.textContent = texto; aviso.hidden = false; clearTimeout(relojAviso); relojAviso = setTimeout(() => { aviso.hidden = true; }, 8000); };

  const grafico = crearGrafico({ ...opciones, avisar, alAlertas, masDeAlerta, alContrato: (c, precio) => { tipos[c.symbol] = c.symbolType; opciones.alContrato(c, precio); } });
  mandar();
  return grafico;
}
