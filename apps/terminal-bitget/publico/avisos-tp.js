// Avisos de la terminal en este celular. Usa el mismo servidor de avisos que la app de alertas, con una suscripción aparte.
// Le manda solo moneda, lado, entrada, stop, TP y vencimiento. Nunca tamaños, plata ni claves.
import { guardarAvisado, leerAvisado } from './permiso.js';

const SERVIDOR = 'https://alertas-cripto.pachebelle100501.workers.dev/';
const ENVIADO = 'terminal.avisos';
const CADA_MS = 12 * 3600 * 1000;

const mandar = async (datos) => {
  const r = await fetch(SERVIDOR, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('El servidor de avisos no respondió');
  return r.json();
};
const puede = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const suscripcion = async () => (puede() && Notification.permission === 'granted' ? (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) || null : null);
const llave = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));

export const activos = async () => Boolean(await suscripcion().catch(() => null));

export async function activar() {
  if (!puede()) throw new Error('Este navegador no permite avisos. En iPhone, primero agregá la terminal a la pantalla de inicio');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Los avisos quedaron bloqueados. Permitilos en los ajustes del navegador para este sitio');
  await navigator.serviceWorker.register('/sw.js', { type: 'module', updateViaCache: 'none' });
  const registro = await navigator.serviceWorker.ready;
  const { key } = await mandar({ action: 'vapid' });
  const s = await registro.pushManager.getSubscription() || await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave(key) });
  localStorage.removeItem(ENVIADO);
  return s;
}
export async function apagar() {
  const s = await suscripcion();
  localStorage.removeItem(ENVIADO);
  if (!s) return;
  await mandar({ action: 'unsub', endpoint: s.endpoint }).catch(() => {});
  await s.unsubscribe();
}

/** Manda lo que hay que mirar, solo si cambió. seguir: precios de cada operación. monedas: las que avisan salida por giro. */
export async function sincronizar({ seguir, monedas }) {
  const firma = JSON.stringify([seguir, monedas]);
  let antes = {};
  try { antes = JSON.parse(localStorage.getItem(ENVIADO)) || {}; } catch { /* dañado: se manda de nuevo */ }
  // La terminal cerrada pudo haber cambiado la lista al abrir una compra en verde.
  const avisado = await leerAvisado().catch(() => null);
  const sigueIgual = !avisado || JSON.stringify([avisado.seguir, avisado.monedas]) === firma;
  if (antes.firma === firma && sigueIgual && Date.now() - antes.hora < CADA_MS) return;
  const s = await suscripcion();
  if (!s) return;
  await mandar({ action: 'sync', sub: s.toJSON(), coins: [], alerts: [], rsi: false, channels: { saltos: false, tlSalida: true, fibo: false, seguir, monedas } });
  localStorage.setItem(ENVIADO, JSON.stringify({ firma, hora: Date.now() }));
  await guardarAvisado({ seguir, monedas }).catch(() => {}); // la terminal cerrada suma acá lo que abre sola
}
