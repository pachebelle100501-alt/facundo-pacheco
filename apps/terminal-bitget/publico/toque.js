// Abrir con plata real con un solo toque desde la app de alertas. El botón de alertas firma el enlace con la llave que comparten las dos apps:
// sirve una sola vez y por 1 minuto. Sin firma válida, la operación queda cargada para confirmarla acá, como siempre.
import { leerEnlace, tomarToque } from './permiso.js';
import { frenos, REGLAS } from './verde-regla.js';
import { lados } from './logica.js';

export const DURA_MS = 60 * 1000;
export const ESPERA_MS = 3 * 60 * 1000; // lo que aguanta mientras se desbloquea la terminal
const bytes = (s) => new TextEncoder().encode(s);

async function firmaValida(llave, texto, firma) {
  const k = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', bytes(`toque:${llave}`)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', k, Uint8Array.from(firma.match(/../g), (x) => parseInt(x, 16)), bytes(texto));
}

/** null: el enlace no pide un solo toque. Si no, { vale } o { motivo } de por qué hay que confirmarla acá. */
export async function revisar(hash, ahora = Date.now()) {
  const m = /^#(.+&at=(\d{13})&n=([0-9a-f]{32}))&f=([0-9a-f]{64})$/.exec(hash);
  if (!m) return /[&#]f=/.test(hash) ? { motivo: 'el enlace llegó incompleto' } : null;
  const e = await leerEnlace();
  if (!e?.llave) return { motivo: 'esta terminal no está enlazada con la app de alertas' };
  if (!await firmaValida(e.llave, m[1], m[4])) return { motivo: 'las dos apps no comparten el mismo enlace; volvé a enlazarlas desde Cuenta' };
  const edad = ahora - Number(m[2]);
  if (edad > DURA_MS || edad < -5000) return { motivo: 'pasó más de un minuto desde que la tocaste' };
  return await tomarToque(m[3]) ? { vale: true } : { motivo: 'ese toque ya se usó' };
}

/** Los mismos límites que la apertura automática, para los dos lados. Si algo no cierra, explica con un error por qué no se manda. */
export function frenar({ senal, cuenta, precioActual, resumen, esMinimo, ahora }) {
  const { signo } = lados[senal.posSide];
  if (esMinimo) throw new Error(`el mínimo de Bitget arriesga más del ${REGLAS.riesgo} % de tu cuenta`);
  if ((precioActual - senal.stop) * signo <= 0) throw new Error('el precio ya pasó el stop');
  if (resumen.liquidacion > 0 && (resumen.liquidacion - senal.stop) * signo >= 0) throw new Error('te liquidarían antes del stop');
  return frenos({ senal, cuenta, riesgo: cuenta.riesgo, precioActual, ahora })(resumen.perdida);
}
