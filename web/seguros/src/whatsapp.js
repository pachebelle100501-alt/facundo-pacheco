// Envío por la API oficial de WhatsApp (Meta). Sin credenciales no envía nada.
import { capital, pesos } from './datos.js';

export const activo = env => Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID);

export const resumen = c => c.aporte
  ? `${pesos(c.aporte)} por mes durante ${c.anios} años: ${pesos(capital(c.aporte, c.anios, c.tasa))} estimados, en pesos de hoy y sin garantía de rendimiento`
  : `seguro: ${c.tipo.toLowerCase()}`;

async function plantilla(env, para, nombre, parametros, boton) {
  const componentes = [{ type: 'body', parameters: parametros.map(text => ({ type: 'text', text })) }];
  if (boton) componentes.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: boton }] });
  const r = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API}/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to: para, type: 'template', template: { name: nombre, language: { code: 'es_AR' }, components: componentes } })
  });
  if (!r.ok) throw new Error(`WhatsApp ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

// Le manda la información al interesado y anota si salió.
export async function enviarInfo(env, c) {
  let envio = 'enviado';
  try { await plantilla(env, c.whatsapp, env.WHATSAPP_PLANTILLA, [c.nombre, resumen(c)], c.token); }
  catch (e) { envio = 'error'; console.error(JSON.stringify({ evento: 'envio_info', consulta: c.id, error: e.message })); }
  await env.DB.prepare('UPDATE consultas SET envio = ? WHERE id = ?').bind(envio, c.id).run();
}

export async function avisar(env, c, que) {
  if (!env.AVISO_A) return;
  try { await plantilla(env, env.AVISO_A, env.WHATSAPP_PLANTILLA_AVISO, [que, c.nombre, resumen(c)]); }
  catch (e) { console.error(JSON.stringify({ evento: 'aviso', consulta: c.id, error: e.message })); }
}
