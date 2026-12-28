import test from 'node:test';
import assert from 'node:assert/strict';
import { enviarInfo, activo } from '../src/whatsapp.js';

const armado = respuesta => {
  const guardado = [], pedidos = [];
  globalThis.fetch = async (url, o) => { pedidos.push({ url, cuerpo: JSON.parse(o.body) }); return respuesta; };
  const env = { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '99', WHATSAPP_API: 'v24.0', WHATSAPP_PLANTILLA: 'info_plan', DB: { prepare: () => ({ bind: (...v) => ({ run: async () => { guardado.push(v); } }) }) } };
  return { env, guardado, pedidos };
};
const c = { id: 7, token: 'abc', nombre: 'Ana', whatsapp: '5493511234567', tipo: 'Retiro', aporte: 50000, anios: 30, tasa: 2 };

test('manda la plantilla con el plan y anota el envío', async () => {
  const { env, guardado, pedidos } = armado(new Response('{}'));
  await enviarInfo(env, c);
  assert.equal(pedidos[0].cuerpo.to, c.whatsapp);
  assert.match(pedidos[0].cuerpo.template.components[0].parameters[1].text, /\$24\.563\.174/);
  assert.deepEqual(guardado, [['enviado', 7]]);
});
test('si WhatsApp rechaza el envío, queda como error', async () => {
  const { env, guardado } = armado(new Response('no', { status: 400 }));
  console.error = () => {};
  await enviarInfo(env, c);
  assert.deepEqual(guardado, [['error', 7]]);
  assert.equal(activo({}), false);
});
