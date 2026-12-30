// Validación y cálculos. Sin dependencias, para poder probarlos sueltos.
export const TIPOS = ['Retiro', 'Auto o moto', 'Vida', 'Hogar o comercio', 'Otro'];
export const ESTADOS = ['nueva', 'contactada', 'contratada', 'descartada'];
export const CONSENTIMIENTO = '2026-12-30';

export class DatoInvalido extends Error {
  constructor(campo, mensaje) { super(mensaje); this.campo = campo; }
}

const texto = (valor, campo, max, falta) => {
  const limpio = typeof valor === 'string' ? valor.trim() : '';
  if (!limpio && falta) throw new DatoInvalido(campo, falta);
  if (limpio.length > max) throw new DatoInvalido(campo, `Usá hasta ${max} caracteres.`);
  return limpio;
};

// Acepta 0351 15 123-4567, +54 9 351..., 3511234567 y devuelve 5493511234567.
export function celular(valor) {
  let n = String(valor ?? '').replace(/\D/g, '').replace(/^00/, '');
  if (n.length > 10) n = n.replace(/^54/, '');
  if (n.length > 10) n = n.replace(/^9/, '');
  n = n.replace(/^0/, '');
  if (n.length === 12) {
    const corte = n.startsWith('11') ? 2 : n.slice(3, 5) === '15' ? 3 : 4;
    if (n.slice(corte, corte + 2) === '15') n = n.slice(0, corte) + n.slice(corte + 2);
  }
  if (!/^[1-8]\d{9}$/.test(n)) throw new DatoInvalido('whatsapp', 'Escribí el número con característica, por ejemplo 351 123 4567.');
  return '549' + n;
}

export function capital(aporte, anios, tasa) {
  const i = Math.pow(1 + tasa / 100, 1 / 12) - 1, meses = anios * 12;
  return Math.round(i ? aporte * (Math.pow(1 + i, meses) - 1) / i : aporte * meses);
}

export const pesos = n => '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '.');

const esMail = m => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m);

function simulacion(s) {
  if (s == null) return { aporte: null, anios: null, tasa: null };
  const { aporte, anios, tasa } = s;
  if (!Number.isInteger(aporte) || aporte < 50000 || aporte > 1000000 || !Number.isInteger(anios) || anios < 5 || anios > 40 || ![0, 2, 3].includes(tasa))
    throw new DatoInvalido('sim', 'La simulación no es válida.');
  return { aporte, anios, tasa };
}

export function consulta(d, google = null) {
  if (!TIPOS.includes(d.tipo)) throw new DatoInvalido('tipo', 'Elegí un tipo de seguro.');
  const nombre = texto(d.nombre, 'nombre', 80, 'Escribí tu nombre.');
  const whatsapp = texto(d.whatsapp, 'whatsapp', 40) ? celular(d.whatsapp) : '';
  const email = google || texto(d.email, 'email', 120);
  if (email && !esMail(email)) throw new DatoInvalido('email', 'Revisá el mail.');
  if (!whatsapp && !email) throw new DatoInvalido('whatsapp', 'Dejanos tu WhatsApp o tu correo.');
  if (d.acepta !== true) throw new DatoInvalido('acepta', 'Necesitamos tu permiso para contactarte.');
  return {
    tipo: d.tipo, nombre, whatsapp, email: email || null,
    detalle: texto(d.detalle, 'detalle', 1000),
    ...simulacion(d.tipo === 'Retiro' ? d.sim : null)
  };
}

export function solicitud(d, tipo, hoy = new Date()) {
  const dni = String(d.dni ?? '').replace(/\D/g, '');
  if (!/^\d{7,8}$/.test(dni)) throw new DatoInvalido('dni', 'Revisá el DNI: son 7 u 8 números.');
  const nacimiento = String(d.nacimiento ?? ''), f = new Date(nacimiento + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento) || isNaN(f) || f.toISOString().slice(0, 10) !== nacimiento) throw new DatoInvalido('nacimiento', 'Revisá la fecha de nacimiento.');
  const mayoria = new Date(Date.UTC(f.getUTCFullYear() + 18, f.getUTCMonth(), f.getUTCDate()));
  if (mayoria > hoy || f.getUTCFullYear() < 1920) throw new DatoInvalido('nacimiento', 'Tenés que ser mayor de 18 años.');
  const email = texto(d.email, 'email', 120, 'Escribí tu mail: ahí llega la póliza.');
  if (!esMail(email)) throw new DatoInvalido('email', 'Revisá el mail.');
  if (d.declara !== true) throw new DatoInvalido('declara', 'Marcá la casilla para enviar la solicitud.');
  return {
    dni, nacimiento, email,
    domicilio: texto(d.domicilio, 'domicilio', 160, 'Escribí tu domicilio.'),
    bien: texto(d.bien, 'bien', 300, tipo === 'Auto o moto' ? 'Escribí los datos del vehículo.' : ''),
    pago: ['Débito en cuenta', 'Tarjeta', 'A definir'].includes(d.pago) ? d.pago : 'A definir'
  };
}
