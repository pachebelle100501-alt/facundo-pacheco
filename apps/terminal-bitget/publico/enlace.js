// Enlace con la app de alertas: le deja las posiciones abiertas para que las siga sola, sin repetirlas.
// Va cifrado con una llave que se crea acá y pasa a la app en el enlace, después del #. Lleva moneda, lado, entrada, stop y TP; nunca tamaños, plata ni claves.
import { guardarEnlace, leerEnlace } from './permiso.js';

const CADA_MS = 10 * 60 * 1000;
const texto = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const huella = (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));

export async function cifrar(llave, datos) {
  const id = [...new Uint8Array(await huella(`id:${llave}`))].map((x) => x.toString(16).padStart(2, '0')).join('');
  const cifra = await crypto.subtle.importKey('raw', await huella(`llave:${llave}`), 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { id, datos: `${texto(iv)}.${texto(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cifra, new TextEncoder().encode(JSON.stringify(datos))))}` };
}
/** La dirección que enlaza la app de alertas de este celular. Crea la llave la primera vez. */
export async function direccion() {
  let e = await leerEnlace();
  if (!e) await guardarEnlace(e = { llave: texto(crypto.getRandomValues(new Uint8Array(32))) });
  return `https://alertas-cripto.vercel.app/#enlace=${e.llave}`;
}
/** Deja la lectura si cambió algo o si pasaron 10 minutos. hora: cuándo se leyó la cuenta. */
export async function publicar(ops, { hora, avisos }) {
  const e = await leerEnlace();
  if (!e) return null;
  const firma = JSON.stringify([ops, avisos]);
  if (e.firma === firma && hora - e.hora < CADA_MS) return e.hora;
  const r = await fetch('/api/enlace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ enlace: await cifrar(e.llave, { at: hora, avisos, ops }) }) });
  if (!r.ok) throw new Error('La app de alertas no respondió');
  await guardarEnlace({ ...e, firma, hora });
  return hora;
}
