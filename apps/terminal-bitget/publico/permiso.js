// Lo que queda guardado en este celular para el break even y las entradas con vencimiento, aparte de la sesión (que se borra a la hora sin uso):
// el seguimiento de las posiciones y, solo si se prende el modo automático, un permiso para firmar con la app cerrada.
// La llave no se puede leer ni sacar del navegador; la clave y la frase de la API van cifradas con otra llave igual.
const BASE = 'terminal-be';
const TABLA = 'datos';

function pedir(modo, accion) {
  return new Promise((listo, falla) => {
    const abrir = indexedDB.open(BASE, 1);
    abrir.onupgradeneeded = () => abrir.result.createObjectStore(TABLA);
    abrir.onerror = () => falla(abrir.error);
    abrir.onsuccess = () => {
      const base = abrir.result;
      const paso = base.transaction(TABLA, modo);
      const pedido = accion(paso.objectStore(TABLA));
      paso.oncomplete = () => { base.close(); listo(pedido.result); };
      paso.onabort = () => { base.close(); falla(paso.error); };
    };
  });
}
/** Lee, cambia y guarda en un solo paso, para que la terminal abierta y la cerrada no se pisen. */
const cambiar = (clave, f) => pedir('readwrite', (t) => {
  const g = t.get(clave);
  g.onsuccess = () => t.put(f(g.result || []), clave);
  return g;
});
export const leerRegistro = async () => (await pedir('readonly', (t) => t.get('registro'))) || {};
export const guardarRegistro = (registro) => pedir('readwrite', (t) => t.put(registro, 'registro'));

// Entradas con vencimiento que mandó la terminal: [{ clientOid, symbol, posSide, vence, demo, creada, baja }].
export const leerEntradas = async () => (await pedir('readonly', (t) => t.get('entradas'))) || [];
export const guardarEntradas = (lista) => pedir('readwrite', (t) => t.put(lista, 'entradas'));

export const cambiarEntradas = (f) => cambiar('entradas', f);

// TP parciales de las órdenes que abrió sola la terminal, y lo último que se le pidió al servidor de avisos.
export const leerPlanes = async () => (await pedir('readonly', (t) => t.get('planes'))) || [];
export const cambiarPlanes = (f) => cambiar('planes', f);
export const leerAvisado = () => pedir('readonly', (t) => t.get('avisado'));
export const guardarAvisado = (v) => pedir('readwrite', (t) => t.put(v, 'avisado'));
// Lo que abrió desde una señal de Trading Latino (ver latino-regla.js).
export const leerLatinas = async () => (await pedir('readonly', (t) => t.get('latinas'))) || [];
export const cambiarLatinas = (f) => cambiar('latinas', f);
// Llave y último envío del enlace con la app de alertas.
export const leerEnlace = () => pedir('readonly', (t) => t.get('enlace'));
export const guardarEnlace = (v) => pedir('readwrite', (t) => t.put(v, 'enlace'));
/** true la primera vez que se pide esa señal; después, siempre false. */
export async function tomarVerde(id) {
  const antes = await cambiar('verdes', (lista) => [...lista.filter((x) => x !== id), id].slice(-200));
  return !(antes || []).includes(id);
}

// modos: para qué se puede usar con la app cerrada. be: stop a break even. baja: cancelar entradas vencidas. verde: abrir las compras en semáforo verde.
// latino: cerrar lo que se abrió desde Trading Latino cuando el modelo sale.
export async function guardarPermiso({ clave, frase, llave, demo }, modos) {
  const cifra = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cifra, new TextEncoder().encode(JSON.stringify({ clave, frase, demo })));
  await pedir('readwrite', (t) => t.put({ llave, cifra, iv, datos, modos }, 'permiso'));
}
export async function leerPermiso() {
  const g = await pedir('readonly', (t) => t.get('permiso'));
  if (!g) return null;
  return { ...JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: g.iv }, g.cifra, g.datos))), llave: g.llave, modos: g.modos || { be: true } };
}
export async function cambiarModos(modos) {
  const g = await pedir('readonly', (t) => t.get('permiso'));
  if (g) await pedir('readwrite', (t) => t.put({ ...g, modos }, 'permiso'));
}
export const borrarPermiso = () => pedir('readwrite', (t) => t.delete('permiso'));
