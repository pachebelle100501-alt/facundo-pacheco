import { createRemoteJWKSet, jwtVerify } from 'jose';
import { consulta, solicitud, capital, DatoInvalido, ESTADOS, CONSENTIMIENTO } from './datos.js';
import { activo, avisar, enviarInfo } from './whatsapp.js';

const llavesGoogle = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const json = (datos, status = 200, extra = {}) => Response.json(datos, { status, headers: { 'cache-control': 'no-store', ...extra } });
const codifica = new TextEncoder();
const HORAS_PANEL = 12;

async function cuerpo(req) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new DatoInvalido('', 'Formato no válido.');
  const crudo = await req.arrayBuffer();
  if (crudo.byteLength > 16384) throw new DatoInvalido('', 'El envío es demasiado grande.');
  let d;
  try { d = JSON.parse(new TextDecoder().decode(crudo)); } catch { /* se informa abajo */ }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new DatoInvalido('', 'Formato no válido.');
  return d;
}

async function cuentaGoogle(env, credencial) {
  if (!credencial || !env.GOOGLE_CLIENT_ID) return null;
  try {
    const { payload } = await jwtVerify(credencial, llavesGoogle, { issuer: ['https://accounts.google.com', 'accounts.google.com'], audience: env.GOOGLE_CLIENT_ID });
    return payload.email_verified ? payload.email : null;
  } catch {
    throw new DatoInvalido('google', 'El ingreso con Google venció. Volvé a ingresar.');
  }
}

// Panel: la cookie lleva el vencimiento firmado con la clave.
const llave = clave => crypto.subtle.importKey('raw', codifica.encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const aHex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const deHex = h => new Uint8Array((h.match(/../g) ?? []).map(x => parseInt(x, 16)));

async function claveCorrecta(env, clave) {
  const h = await Promise.all([env.PANEL_CLAVE, String(clave ?? '')].map(t => crypto.subtle.digest('SHA-256', codifica.encode(t))));
  return crypto.subtle.timingSafeEqual(h[0], h[1]);
}
async function autorizado(req, env) {
  const m = /(?:^|;\s*)panel=(\d+)\.([0-9a-f]{64})/.exec(req.headers.get('cookie') ?? '');
  if (!m || !env.PANEL_CLAVE || +m[1] < Date.now()) return false;
  return crypto.subtle.verify('HMAC', await llave(env.PANEL_CLAVE), deHex(m[2]), codifica.encode(m[1]));
}

const rutas = {
  'GET /api/config': async (req, env) => json({ google: env.GOOGLE_CLIENT_ID, envioAutomatico: activo(env) }),

  'POST /api/consulta': async (req, env, ctx, ip) => {
    if (!(await env.LIMITE_CONSULTAS.limit({ key: ip })).success) return json({ error: 'Hiciste varias consultas seguidas. Probá de nuevo en un minuto.' }, 429);
    const d = await cuerpo(req);
    if (d.web) return json({ token: crypto.randomUUID() }); // campo trampa: solo lo completan los bots
    const google = await cuentaGoogle(env, d.google), c = consulta(d, google), token = crypto.randomUUID(), auto = activo(env) && Boolean(c.whatsapp);
    const { id } = await env.DB.prepare(`INSERT INTO consultas (token, tipo, nombre, whatsapp, email, con_google, detalle, aporte, anios, tasa, consentimiento, envio)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
      .bind(token, c.tipo, c.nombre, c.whatsapp, c.email, google ? 1 : 0, c.detalle, c.aporte, c.anios, c.tasa, CONSENTIMIENTO, auto ? 'pendiente' : 'manual').first();
    if (auto) ctx.waitUntil(Promise.all([enviarInfo(env, { ...c, id, token }), avisar(env, { ...c, id }, 'Nueva consulta')]));
    return json({ token, envioAutomatico: auto }, 201);
  },

  // Lo que ve la persona al abrir el link que recibió. No devuelve datos de contacto.
  'GET /api/plan': async (req, env) => {
    const c = await env.DB.prepare('SELECT tipo, nombre, aporte, anios, tasa, solicitud IS NOT NULL AS solicitada FROM consultas WHERE token = ?').bind(new URL(req.url).searchParams.get('t') ?? '').first();
    return c ? json({ ...c, nombre: c.nombre.split(/\s+/)[0] }) : json({ error: 'No encontramos ese plan.' }, 404);
  },

  'POST /api/solicitud': async (req, env, ctx, ip) => {
    if (!(await env.LIMITE_CONSULTAS.limit({ key: ip })).success) return json({ error: 'Probá de nuevo en un minuto.' }, 429);
    const d = await cuerpo(req);
    const c = await env.DB.prepare('SELECT * FROM consultas WHERE token = ?').bind(String(d.token ?? '')).first();
    if (!c) return json({ error: 'No encontramos tu consulta. Empezá de nuevo.' }, 404);
    const s = solicitud(d, c.tipo);
    const r = await env.DB.prepare(`UPDATE consultas SET solicitud = ?, solicitada = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), estado = 'nueva' WHERE id = ? AND solicitud IS NULL`).bind(JSON.stringify(s), c.id).run();
    if (!r.meta.changes) return json({ error: 'Ya recibimos tu solicitud.' }, 409);
    if (activo(env)) ctx.waitUntil(avisar(env, c, 'Solicitud de contratación'));
    return json({ ok: true }, 201);
  },

  'POST /api/panel/entrar': async (req, env, ctx, ip) => {
    if (!env.PANEL_CLAVE) return json({ error: 'Falta configurar la clave del panel.' }, 503);
    if (!(await env.LIMITE_PANEL.limit({ key: ip })).success) return json({ error: 'Demasiados intentos. Esperá un minuto.' }, 429);
    if (!await claveCorrecta(env, (await cuerpo(req)).clave)) return json({ error: 'La clave no es correcta.' }, 401);
    const vence = String(Date.now() + HORAS_PANEL * 36e5), firma = aHex(await crypto.subtle.sign('HMAC', await llave(env.PANEL_CLAVE), codifica.encode(vence)));
    return json({ ok: true }, 200, { 'set-cookie': `panel=${vence}.${firma}; Path=/api/panel; HttpOnly; Secure; SameSite=Strict; Max-Age=${HORAS_PANEL * 3600}` });
  },
  'POST /api/panel/salir': async () => json({ ok: true }, 200, { 'set-cookie': 'panel=; Path=/api/panel; HttpOnly; Secure; SameSite=Strict; Max-Age=0' }),

  'GET /api/panel/consultas': async (req, env) => {
    const { results } = await env.DB.prepare('SELECT * FROM consultas ORDER BY COALESCE(solicitada, creada) DESC LIMIT 500').all();
    return json(results.map(c => ({ ...c, solicitud: c.solicitud && JSON.parse(c.solicitud), capital: c.aporte && capital(c.aporte, c.anios, c.tasa) })));
  },
  'POST /api/panel/estado': async (req, env) => {
    const d = await cuerpo(req);
    if (!ESTADOS.includes(d.estado) || !Number.isInteger(d.id)) throw new DatoInvalido('estado', 'Estado no válido.');
    await env.DB.prepare('UPDATE consultas SET estado = ? WHERE id = ?').bind(d.estado, d.id).run();
    return json({ ok: true });
  },
  'POST /api/panel/borrar': async (req, env) => {
    const d = await cuerpo(req);
    if (!Number.isInteger(d.id)) throw new DatoInvalido('id', 'Consulta no válida.');
    await env.DB.prepare('DELETE FROM consultas WHERE id = ?').bind(d.id).run();
    return json({ ok: true });
  }
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), ruta = rutas[`${req.method} ${url.pathname}`];
    if (!ruta) return json({ error: 'No existe.' }, 404);
    if (req.method === 'POST' && req.headers.get('origin') !== url.origin) return json({ error: 'Origen no permitido.' }, 403);
    try {
      if (url.pathname.startsWith('/api/panel/') && !/\/(entrar|salir)$/.test(url.pathname) && !await autorizado(req, env)) return json({ error: 'Ingresá con la clave.' }, 401);
      return await ruta(req, env, ctx, req.headers.get('cf-connecting-ip') ?? 'local');
    } catch (e) {
      if (e instanceof DatoInvalido) return json({ error: e.message, campo: e.campo }, 400);
      console.error(JSON.stringify({ evento: 'error', ruta: url.pathname, error: e.message }));
      return json({ error: 'Algo falló de nuestro lado. Probá de nuevo en un momento.' }, 500);
    }
  }
};
