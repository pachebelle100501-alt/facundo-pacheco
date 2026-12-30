// Lo que queda guardado en este celular para el break even, aparte de la sesión (que se borra a la hora sin uso):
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
export const leerRegistro = async () => (await pedir('readonly', (t) => t.get('registro'))) || {};
export const guardarRegistro = (registro) => pedir('readwrite', (t) => t.put(registro, 'registro'));

export async function guardarPermiso({ clave, frase, llave, demo }) {
  const cifra = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const datos = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cifra, new TextEncoder().encode(JSON.stringify({ clave, frase, demo })));
  await pedir('readwrite', (t) => t.put({ llave, cifra, iv, datos }, 'permiso'));
}
export async function leerPermiso() {
  const g = await pedir('readonly', (t) => t.get('permiso'));
  if (!g) return null;
  return { ...JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: g.iv }, g.cifra, g.datos))), llave: g.llave };
}
export const borrarPermiso = () => pedir('readwrite', (t) => t.delete('permiso'));
