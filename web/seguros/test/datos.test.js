import test from 'node:test';
import assert from 'node:assert/strict';
import { celular, capital, consulta, solicitud, pesos } from '../src/datos.js';

test('normaliza celulares argentinos', () => {
  for (const n of ['351 123 4567', '0351 15 123-4567', '+54 9 351 123 4567', '+54 351 1234567', '5493511234567', '351151234567']) assert.equal(celular(n), '5493511234567', n);
  assert.equal(celular('011 15 2345-6789'), '5491123456789');
  assert.equal(celular('03543 15 456789'), '5493543456789');
  for (const n of ['', '1234567', '351 123 45678', 'abc']) assert.throws(() => celular(n), { campo: 'whatsapp' }, n);
});
test('el capital coincide con el simulador', () => {
  assert.equal(pesos(capital(50000, 30, 2)), '$24.563.174');
  assert.equal(capital(50000, 30, 0), 18000000);
});
test('la consulta exige permiso y una simulación válida', () => {
  const base = { tipo: 'Retiro', nombre: 'Ana', whatsapp: '3511234567', acepta: true, sim: { aporte: 50000, anios: 30, tasa: 2 } };
  assert.equal(consulta(base).aporte, 50000);
  assert.equal(consulta({ ...base, tipo: 'Vida' }).aporte, null);
  assert.throws(() => consulta({ ...base, acepta: false }), { campo: 'acepta' });
  assert.throws(() => consulta({ ...base, sim: { aporte: 1, anios: 30, tasa: 2 } }), { campo: 'sim' });
});
test('la solicitud valida edad, DNI y vehículo', () => {
  const hoy = new Date('2026-12-28T12:00:00Z'), base = { dni: '30.123.456', nacimiento: '1990-05-10', email: 'a@b.com', domicilio: 'Colón 100', declara: true };
  assert.equal(solicitud(base, 'Retiro', hoy).dni, '30123456');
  assert.throws(() => solicitud({ ...base, nacimiento: '2010-01-01' }, 'Retiro', hoy), { campo: 'nacimiento' });
  assert.throws(() => solicitud({ ...base, nacimiento: '1990-02-31' }, 'Retiro', hoy), { campo: 'nacimiento' });
  assert.throws(() => solicitud(base, 'Auto o moto', hoy), { campo: 'bien' });
});
test('alcanza con WhatsApp o correo', () => {
  const base = { tipo: 'Vida', nombre: 'Ana', acepta: true };
  assert.equal(consulta({ ...base, email: 'a@b.com' }).whatsapp, '');
  assert.equal(consulta(base, 'g@b.com').email, 'g@b.com');
  assert.throws(() => consulta(base), { campo: 'whatsapp' });
  assert.throws(() => consulta({ ...base, email: 'mal' }), { campo: 'email' });
});
