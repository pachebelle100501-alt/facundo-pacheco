// Ofertón: sitio de promos con links de afiliado, en un Cloudflare Worker.
//
// Necesita, en la configuración del Worker:
//   KV namespace vinculado con el nombre: PROMOS
//   Secretos: ADMIN_PASSWORD, ML_CLIENT_ID, ML_CLIENT_SECRET
//   Cron trigger (opcional, recomendado): 0 */3 * * *
//
// Rutas:
//   /              sitio público
//   /admin         panel privado (pide ADMIN_PASSWORD)
//   /ml/callback   vuelta de la autorización de Mercado Libre
//   /m/...         videos que sube Facundo para Claude (ver web/oferton/MATERIAL.md)
//
// Opcional: bucket R2 vinculado como VIDEOS para guardar los videos (si no, usa el KV PROMOS).

const ML_API = 'https://api.mercadolibre.com';
const ML_AUTH = 'https://auth.mercadolibre.com.ar/authorization';
const STORE_KEYS = ['ml', 'amazon', 'ali', 'carrefour', 'dia', 'fravega', 'cetrogar', 'oncity', 'otra'];
const DEFAULT_SITE = {
  nombre: 'Ofertón',
  bajada: 'Las mejores promos de las tiendas online de Argentina, revisadas a mano todos los días.',
  mattWord: 'pafa5666331',
  mattTool: '83767139'
};
const BROWSER_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'accept': 'text/html,application/xhtml+xml',
  'accept-language': 'es-AR,es;q=0.9'
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (req.method === 'GET' && path === '/') return html(await publicPage(env, url), 200, { 'cache-control': 'public, max-age=60' });
      if (req.method === 'GET' && path === '/admin') return html(adminPage(), 200, { 'x-robots-tag': 'noindex' });
      if (req.method === 'GET' && path === '/ml/callback') return mlCallback(url, env);
      if (req.method === 'GET' && path === '/comparar') return await comparar(url, env, ctx);
      if (req.method === 'GET' && path === '/img') return await imgProxy(url);
      const cr = await clubRoute(req, url, env);
      if (cr) return cr;
      const sr = await seoRoute(req, url, env, ctx);
      if (sr) return sr;
      const pr = await pushRoute(req, url, env);
      if (pr) return pr;
      const mr = await materialRoute(req, url, env);
      if (mr) return mr;
      if (path.startsWith('/api/')) {
        if (!authOk(req, env)) return json({ error: 'Contraseña incorrecta' }, 401);
        return await api(req, url, env);
      }
      return new Response('No encontrado', { status: 404 });
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500);
    }
  },
  // Cada horario hace una parte del trabajo (en el plan gratis cada ejecución tiene su propio cupo de consultas):
  //   0 */3 * * *   difusión, avisos, historial
  //   10 */3 * * *  carga de productos nuevos (~100)
  //   20 */3 * * *  chequeo de precios y stock de Mercado Libre
  //   30 */3 * * *  chequeo de Frávega, Cetrogar y OnCity
  async scheduled(event, env, ctx) {
    const cron = String(event.cron || '');
    ctx.waitUntil((async () => {
      try {
        if (cron.startsWith('10 ')) { await autoLoad(env, AUTO_PAGINAS, true); return; }
        if (cron.startsWith('20 ')) { await checkML(env, 36, true); return; }
        if (cron.startsWith('30 ')) { await checkVtex(env, 30, true); return; }
      } catch (e) { console.log('auto', cron, e && e.message); return; }
      try { await difusionTick(env, event, false); } catch (e) { console.log('difusion', e && e.message); }
      try { await pushTick(env, event); } catch (e) { console.log('push', e && e.message); }
      try { await syncNextCampaign(env); } catch (e) { console.log('campañas', e && e.message); }
      // Si todavía no están los horarios extra, el horario principal hace una versión reducida.
      try {
        const a = await getAuto(env);
        if (!a.multiCron || Date.now() - a.multiCron > 4 * 3600e3) { await autoLoad(env, 1, false); await checkML(env, 10, false); await checkVtex(env, 5, false); }
      } catch (e) { console.log('auto reducido', e && e.message); }
      try { await snapshotPrices(env); } catch (e) { console.log('historial', e && e.message); }
    })());
  }
};

// ---------- utilidades ----------

function html(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...extra } });
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function safeJson(x) {
  return JSON.stringify(x).replace(/</g, '\\u003c');
}
function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function num(v) { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; }
function normText(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function parseMoney(v) {
  if (v == null) return 0;
  let t = String(v).replace(/[^\d.,]/g, '');
  if (!t) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Math.round(parseFloat(t));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function authOk(req, env) {
  const given = req.headers.get('x-admin-key') || '';
  const secret = env.ADMIN_PASSWORD || '';
  if (!secret || given.length !== secret.length) return false;
  let r = 0;
  for (let i = 0; i < secret.length; i++) r |= given.charCodeAt(i) ^ secret.charCodeAt(i);
  return r === 0;
}

async function getPromos(env) { return (await env.PROMOS.get('promos', 'json')) || []; }
async function setPromos(env, list) { await env.PROMOS.put('promos', JSON.stringify(list)); }
async function getSite(env) { return { ...DEFAULT_SITE, ...((await env.PROMOS.get('site', 'json')) || {}) }; }

// ---------- Material para Claude: videos crudos que sube Facundo ----------
// Se guardan en partes. Si el Worker tiene un bucket R2 vinculado como VIDEOS, van ahí;
// si no, al KV PROMOS (gratis: 1 GB en total y 25 MB por valor, por eso las partes son de 16 MB).
// Cada video tiene un token propio: /m/<id>/<token> lo descarga sin contraseña (para pasárselo a
// una herramienta de edición). /m/feed/<token> lista lo subido para que Claude lo revise.
const MAT_PART = 16 * 1024 * 1024;
const MAT_MAX_FILE = 500 * 1024 * 1024;
const MAT_MAX_KV = 600 * 1024 * 1024;
const MAT_MAX_R2 = 9 * 1024 * 1024 * 1024;
const MAT_ESTADOS = ['nuevo', 'en edición', 'listo', 'publicado'];

function matR2(env) { return !!(env.VIDEOS && typeof env.VIDEOS.put === 'function'); }
function matPartKey(id, n) { return 'mat:' + id + ':' + n; }
async function matPut(env, k, body) { return matR2(env) ? env.VIDEOS.put(k, body) : env.PROMOS.put(k, body); }
async function matGet(env, k) {
  if (matR2(env)) { const o = await env.VIDEOS.get(k); return o ? o.body : null; }
  return env.PROMOS.get(k, 'stream');
}
async function matDel(env, k) { return matR2(env) ? env.VIDEOS.delete(k) : env.PROMOS.delete(k); }
async function getMat(env) { return (await env.PROMOS.get('material', 'json')) || []; }
async function setMat(env, list) { await env.PROMOS.put('material', JSON.stringify(list)); }
function matToken() { const a = new Uint8Array(18); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
async function matFeedToken(env) {
  let t = await env.PROMOS.get('matfeed');
  if (!t) { t = matToken(); await env.PROMOS.put('matfeed', t); }
  return t;
}
function sameStr(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function matPublic(m, env) {
  return { id: m.id, nombre: m.nombre, tipo: m.tipo, size: m.size, fecha: m.fecha, nota: m.nota || '', estado: m.estado, resultado: m.resultado || '', listo: !!m.listo, link: siteUrl(env) + '/m/' + m.id + '/' + m.token };
}
async function matRemove(env, m) {
  for (let n = 0; n < (m.partes || 0); n++) await matDel(env, matPartKey(m.id, n));
}

// Rutas sin contraseña (protegidas por token).
async function materialRoute(req, url, env) {
  const p = url.pathname;
  if (!p.startsWith('/m/')) return null;
  const seg = p.split('/').filter(Boolean); // ['m', a, b, c?]
  const noindex = { 'x-robots-tag': 'noindex', 'cache-control': 'no-store' };
  if (seg[1] === 'feed') {
    if (!sameStr(seg[2], await env.PROMOS.get('matfeed'))) return json({ error: 'Link inválido' }, 404);
    const list = await getMat(env);
    if (req.method === 'GET' && seg.length === 3) {
      return json({ almacenamiento: matR2(env) ? 'r2' : 'kv', videos: list.filter(m => m.listo).map(m => matPublic(m, env)) });
    }
    // Claude puede actualizar el estado y dejar una nota con el resultado.
    if (req.method === 'POST' && seg.length === 4) {
      const m = list.find(x => x.id === seg[3]);
      if (!m) return json({ error: 'No existe' }, 404);
      const b = await req.json().catch(() => ({}));
      if (MAT_ESTADOS.includes(b.estado)) m.estado = b.estado;
      if (b.resultado != null) m.resultado = str(b.resultado, 600);
      await setMat(env, list);
      return json({ ok: true, video: matPublic(m, env) });
    }
    return json({ error: 'No encontrado' }, 404);
  }
  if (req.method !== 'GET' || seg.length !== 3) return new Response('No encontrado', { status: 404 });
  const m = (await getMat(env)).find(x => x.id === seg[1]);
  if (!m || !m.listo || !sameStr(seg[2], m.token)) return new Response('No encontrado', { status: 404, headers: noindex });
  const out = new FixedLengthStream(m.size);
  (async () => {
    try {
      for (let n = 0; n < m.partes; n++) {
        const s = await matGet(env, matPartKey(m.id, n));
        if (!s) throw new Error('falta la parte ' + n);
        await s.pipeTo(out.writable, { preventClose: true });
      }
      await out.writable.close();
    } catch (e) { try { await out.writable.abort(e); } catch (x) {} }
  })();
  const fname = String(m.nombre || 'video').replace(/[^\w.\- ]+/g, '_');
  return new Response(out.readable, {
    headers: { ...noindex, 'content-type': m.tipo || 'application/octet-stream', 'content-length': String(m.size), 'content-disposition': 'inline; filename="' + fname + '"' }
  });
}

// Rutas del panel (ya pasaron por authOk).
async function materialAdmin(req, url, env) {
  const p = url.pathname;
  if (!p.startsWith('/api/material')) return null;
  const seg = p.split('/').filter(Boolean); // ['api','material', id?, n|'fin'?]
  const method = req.method;
  const list = await getMat(env);
  const usado = list.reduce((s, m) => s + (m.size || 0), 0);
  const max = matR2(env) ? MAT_MAX_R2 : MAT_MAX_KV;
  if (seg.length === 2 && method === 'GET') {
    return json({ videos: list.map(m => matPublic(m, env)), usado, max, almacenamiento: matR2(env) ? 'r2' : 'kv', feed: siteUrl(env) + '/m/feed/' + await matFeedToken(env), parte: MAT_PART });
  }
  if (seg.length === 2 && method === 'POST') {
    const b = await req.json().catch(() => ({}));
    const size = num(b.size);
    const tipo = str(b.tipo, 80);
    if (!size) return json({ error: 'Archivo vacío' }, 400);
    if (!/^(video|image)\//.test(tipo)) return json({ error: 'Solo videos o fotos' }, 400);
    if (size > MAT_MAX_FILE) return json({ error: 'El archivo pasa los 500 MB. Recortalo o bajale la calidad.' }, 400);
    if (usado + size > max) return json({ error: 'No hay más espacio gratis. Borrá videos ya usados (' + Math.round(usado / 1048576) + ' MB de ' + Math.round(max / 1048576) + ' MB).' }, 400);
    const m = { id: newId(), token: matToken(), nombre: str(b.nombre, 120) || 'video', tipo, size, partes: Math.ceil(size / MAT_PART), fecha: Date.now(), nota: str(b.nota, 600), estado: 'nuevo', listo: false };
    list.unshift(m);
    await setMat(env, list);
    return json({ id: m.id, parte: MAT_PART, partes: m.partes });
  }
  const m = list.find(x => x.id === seg[2]);
  if (!m) return json({ error: 'No existe' }, 404);
  if (seg.length === 4 && method === 'PUT' && /^\d+$/.test(seg[3])) {
    const n = Number(seg[3]);
    if (m.listo || n >= m.partes) return json({ error: 'Parte inválida' }, 400);
    const len = Number(req.headers.get('content-length') || 0);
    const esperado = n === m.partes - 1 ? m.size - n * MAT_PART : MAT_PART;
    if (len !== esperado) return json({ error: 'Tamaño de parte incorrecto' }, 400);
    await matPut(env, matPartKey(m.id, n), req.body);
    return json({ ok: true });
  }
  if (seg.length === 4 && method === 'POST' && seg[3] === 'fin') {
    m.listo = true;
    await setMat(env, list);
    return json({ ok: true, video: matPublic(m, env) });
  }
  if (seg.length === 3 && method === 'POST') {
    const b = await req.json().catch(() => ({}));
    if (b.nota != null) m.nota = str(b.nota, 600);
    if (MAT_ESTADOS.includes(b.estado)) m.estado = b.estado;
    await setMat(env, list);
    return json({ ok: true });
  }
  if (seg.length === 3 && method === 'DELETE') {
    await matRemove(env, m);
    await setMat(env, list.filter(x => x.id !== m.id));
    return json({ ok: true });
  }
  return json({ error: 'No encontrado' }, 404);
}

// ---------- API privada ----------

async function api(req, url, env) {
  const path = url.pathname;
  const method = req.method;
  const pa = await pushAdmin(req, url, env);
  if (pa) return pa;
  const ca = await clubAdmin(req, url, env);
  if (ca) return ca;
  const ma = await materialAdmin(req, url, env);
  if (ma) return ma;
  const aa = await autoAdmin(req, url, env);
  if (aa) return aa;

  if (method === 'GET' && path === '/api/state') {
    const tokens = await env.PROMOS.get('ml_tokens', 'json');
    return json({
      site: await getSite(env),
      promos: await getPromos(env),
      campaigns: await getCampaigns(env),
      ml: {
        configured: Boolean(env.ML_CLIENT_ID && env.ML_CLIENT_SECRET),
        connected: Boolean(tokens && tokens.refresh_token),
        redirectUri: url.origin + '/ml/callback'
      }
    });
  }

  if (method === 'POST' && path === '/api/ml/connect') {
    if (!env.ML_CLIENT_ID) return json({ error: 'Falta el secreto ML_CLIENT_ID en Cloudflare.' }, 400);
    const state = crypto.randomUUID();
    await env.PROMOS.put('oauth_state:' + state, '1', { expirationTtl: 600 });
    const redirect = url.origin + '/ml/callback';
    return json({
      url: ML_AUTH + '?response_type=code&client_id=' + encodeURIComponent(env.ML_CLIENT_ID) +
        '&redirect_uri=' + encodeURIComponent(redirect) + '&state=' + state
    });
  }

  if (method === 'POST' && path === '/api/import') {
    const body = await req.json();
    const link = str(body.link, 600);
    const categoria = str(body.categoria, 40);
    if (!/^https?:\/\//i.test(link)) return json({ error: 'El link tiene que empezar con https://' }, 400);
    const promos = await getPromos(env);
    const yaEsta = promos.some(p => p.link === link);

    let data = {};
    let warning = null;
    let ids = {};
    try {
      const res = await resolveLink(link);
      const feat = parseFeatured(res.body);
      if (feat) {
        const all = await getPromos(env);
        const now = Date.now();
        let t = all.find(x => x.link === link) || all.find(x => x.campana && (!x.linkAfiliado || x.linkAuto) && feat.itemId && x.itemId === feat.itemId);
        const isNew = !t;
        if (!t) { t = { id: newId(), tienda: 'ml', categoria: '', nota: '', fecha: now }; all.push(t); }
        Object.assign(t, {
          link, linkAfiliado: true, linkAuto: false, titulo: feat.titulo.slice(0, 140), precio: feat.precio, precioAntes: feat.precioAntes,
          imagen: feat.imagen || t.imagen || '', itemId: feat.itemId, productId: feat.productId || null,
          urlProducto: affiliateLink(feat.url, {}), activo: true, publicado: !t.ocultaAMano, precioManual: false, actualizado: now
        });
        if (categoria) t.categoria = categoria;
        await setPromos(env, all);
        return json({ promo: t, vinculado: !isNew && Boolean(t.campana), actualizado: !isNew, warning: null });
      }
      if (yaEsta) return json({ error: 'Ese link ya está cargado y no pude leer el producto.' }, 409);
      ids = extractIds([link, ...res.seen, res.finalUrl], res.body);
      const all = await getPromos(env);
      const target = matchCampaign(all, rankIds([link, ...res.seen, res.finalUrl], res.body));
      if (target) {
        target.link = link;
        target.linkAfiliado = true;
        target.linkAuto = false;
        target.actualizado = Date.now();
        await setPromos(env, all);
        return json({ promo: target, vinculado: true, warning: null });
      }
      data = await fetchProduct(env, ids, isProductPage(res.finalUrl) ? res.body : '');
      if (data.error) { warning = data.error; data = {}; }
      else if (!num(data.precio)) warning = 'Mercado Libre no devolvió el precio. Completalo a mano o tocá “Actualizar precios” más tarde.';
    } catch (e) {
      warning = 'No pude abrir el link (' + ((e && e.message) || e) + ').';
    }
    const precio = num(data.precio);
    const promo = {
      id: newId(),
      tienda: 'ml',
      link,
      titulo: data.titulo ? str(data.titulo, 140) : 'Producto sin nombre: completalo',
      precio,
      precioAntes: num(data.precioAntes) > precio ? num(data.precioAntes) : 0,
      imagen: data.imagen || '',
      itemId: data.itemId || ids.itemId || null,
      productId: data.productId || ids.productId || null,
      categoria,
      nota: '',
      activo: data.activo !== false,
      publicado: precio > 0 && Boolean(data.titulo),
      fecha: Date.now(),
      actualizado: Date.now()
    };
    const fresh = await getPromos(env);
    fresh.push(promo);
    await setPromos(env, fresh);
    return json({ promo, warning });
  }

  if (method === 'POST' && path === '/api/promos') {
    const b = await req.json();
    const clean = {
      tienda: STORE_KEYS.includes(b.tienda) ? b.tienda : 'otra',
      titulo: str(b.titulo, 140),
      link: str(b.link, 600),
      precio: num(b.precio),
      precioAntes: num(b.precioAntes),
      imagen: /^https:\/\//i.test(b.imagen || '') ? str(b.imagen, 600) : '',
      categoria: str(b.categoria, 40),
      nota: str(b.nota, 160),
      video: /^https:\/\//i.test(b.video || '') ? str(b.video, 600) : '',
      publicado: b.publicado !== false,
      ocultaAMano: b.publicado === false,
      precioManual: num(b.precio) > 0
    };
    if (!/^https?:\/\//i.test(clean.link)) return json({ error: 'El link tiene que empezar con https://' }, 400);
    if (!clean.titulo) return json({ error: 'Falta el nombre del producto.' }, 400);
    if (clean.precioAntes <= clean.precio) clean.precioAntes = 0;
    const promos = await getPromos(env);
    const i = promos.findIndex(p => p.id === b.id);
    // Solo cuenta como precio "a mano" si de verdad lo cambiaste (ocultar/mostrar no lo congela).
    if (i >= 0) clean.precioManual = Boolean(promos[i].precioManual) || clean.precio !== promos[i].precio || clean.precioAntes !== (promos[i].precioAntes || 0);
    if (i >= 0) promos[i] = { ...promos[i], ...clean };
    else promos.push({ id: newId(), ...clean, activo: true, itemId: null, productId: null, fecha: Date.now(), actualizado: Date.now() });
    await setPromos(env, promos);
    return json({ ok: true });
  }

  // Carga masiva: hasta 300 promos por llamada, en una sola escritura (cuida el límite diario de KV).
  if (method === 'POST' && path === '/api/promos/bulk') {
    const b = await req.json().catch(() => ({}));
    const items = Array.isArray(b.items) ? b.items.slice(0, 300) : [];
    const promos = await getPromos(env);
    const seen = new Set(promos.map(p => normText(p.titulo)));
    const ids = new Set(promos.filter(p => p.itemId).map(p => p.itemId));
    const now = Date.now();
    let ok = 0, skip = 0;
    for (const x of items) {
      const titulo = str(x.titulo, 140), link = str(x.link, 600), precio = num(x.precio);
      const itemId = /^MLA\d{6,}$/.test(x.itemId || '') ? x.itemId : null;
      const productId = /^MLA\d{6,}$/.test(x.productId || '') ? x.productId : null;
      if (!titulo || !precio || !/^https:\/\//i.test(link) || seen.has(normText(titulo)) || (itemId && ids.has(itemId))) { skip++; continue; }
      seen.add(normText(titulo)); if (itemId) ids.add(itemId);
      const antes = num(x.precioAntes);
      promos.push({
        id: newId(), tienda: STORE_KEYS.includes(x.tienda) ? x.tienda : 'otra', titulo, link, precio,
        precioAntes: antes > precio ? antes : 0,
        imagen: /^https:\/\//i.test(x.imagen || '') ? str(x.imagen, 600) : '',
        categoria: str(x.categoria, 40), nota: str(x.nota, 160), video: '',
        publicado: true, activo: true, precioManual: false, itemId, productId,
        fecha: now - ok, actualizado: now
      });
      ok++;
    }
    await setPromos(env, promos);
    return json({ ok: true, cargadas: ok, salteadas: skip, total: promos.length });
  }

  if (method === 'POST' && path === '/api/promos/link') {
    const b = await req.json();
    const link = str(b.link, 600);
    if (!/^https:\/\/(meli\.la|[^/]*mercadolibre\.com\.ar)\//i.test(link)) return json({ error: 'Pegá el link de afiliado que te da Mercado Libre (empieza con https://meli.la/).' }, 400);
    const promos = await getPromos(env);
    const p = promos.find(x => x.id === b.id);
    if (!p) return json({ error: 'No encontré esa promo.' }, 404);
    p.link = link; p.linkAfiliado = true; p.actualizado = Date.now();
    await setPromos(env, promos);
    return json({ ok: true });
  }

  if (method === 'DELETE' && path.startsWith('/api/promos/')) {
    const id = decodeURIComponent(path.slice('/api/promos/'.length));
    const promos = await getPromos(env);
    await setPromos(env, promos.filter(p => p.id !== id));
    return json({ ok: true });
  }

  if (method === 'POST' && path === '/api/campaigns') {
    const b = await req.json();
    const u = str(b.url, 1500);
    if (!/^https:\/\/[^/]*mercadolibre\.com\.ar\//i.test(u)) return json({ error: 'Pegá una dirección de mercadolibre.com.ar (la página de la campaña).' }, 400);
    const camps = await getCampaigns(env);
    if (camps.some(c => c.url === u)) return json({ error: 'Esa campaña ya está agregada.' }, 409);
    const camp = { id: newId(), url: u, nombre: 'Campaña nueva', nextUrl: null, pagina: 1, inicioVuelta: 0, ultimaVuelta: 0, productos: 0, error: null };
    camps.push(camp);
    await setCampaigns(env, camps);
    return json({ campaign: camp });
  }

  if (method === 'POST' && path === '/api/campaigns/sync') {
    const b = await req.json();
    const camps = await getCampaigns(env);
    const camp = camps.find(c => c.id === b.id);
    if (!camp) return json({ error: 'No encontré esa campaña.' }, 404);
    const r = await syncCampaignStep(env, camp);
    await setCampaigns(env, (await getCampaigns(env)).map(c => (c.id === camp.id ? camp : c)));
    return json(r);
  }

  if (method === 'DELETE' && path.startsWith('/api/campaigns/')) {
    const id = decodeURIComponent(path.slice('/api/campaigns/'.length));
    await setCampaigns(env, (await getCampaigns(env)).filter(c => c.id !== id));
    await setPromos(env, (await getPromos(env)).filter(p => p.campana !== id));
    return json({ ok: true });
  }

  if (method === 'POST' && path === '/api/site') {
    const b = await req.json();
    const prev = await getSite(env);
    await env.PROMOS.put('site', JSON.stringify({
      nombre: str(b.nombre, 40) || DEFAULT_SITE.nombre,
      bajada: str(b.bajada, 160),
      mattWord: b.mattWord != null ? str(b.mattWord, 60) : prev.mattWord,
      mattTool: b.mattTool != null ? str(b.mattTool, 60) : prev.mattTool,
      googleVerify: b.googleVerify != null ? str(b.googleVerify, 200).replace(/^.*content="([^"]+)".*$/, '$1').slice(0, 100) : (prev.googleVerify || '')
    }));
    return json({ ok: true });
  }

  if (method === 'POST' && path === '/api/prices') {
    const body = await req.json();
    const lines = String(body.text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 100);
    const promos = await getPromos(env);
    const results = [];
    let changed = 0;
    for (const line of lines) {
      let key, a, b;
      if (line.includes('|')) {
        const parts = line.split('|').map(x => x.trim());
        key = parts[0]; a = parts[1]; b = parts[2];
      } else {
        const parts = line.split(/\s+/);
        key = parts[0]; a = parts[1]; b = parts[2];
      }
      const precio = parseMoney(a);
      const antes = parseMoney(b);
      if (!key || !precio) { results.push('Sin precio válido: ' + line.slice(0, 70)); continue; }
      let found = [];
      if (/^https?:\/\//i.test(key)) {
        found = promos.filter(p => p.link === key);
      } else {
        const words = normText(key).split(' ').filter(Boolean);
        if (words.join('').length >= 3) found = promos.filter(p => { const t = ' ' + normText(p.titulo) + ' '; return words.every(w => t.includes(w)); });
      }
      if (!found.length) { results.push('No encontré: ' + key.slice(0, 60)); continue; }
      if (found.length > 1) { results.push('Hay ' + found.length + ' promos que coinciden con “' + key.slice(0, 40) + '”: usá un nombre más específico.'); continue; }
      const t = found[0];
      t.precio = precio;
      t.precioManual = true;
      t.precioAntes = antes > precio ? antes : 0;
      t.actualizado = Date.now();
      if (t.titulo && t.titulo.indexOf('completalo') < 0) t.publicado = true;
      changed++;
      results.push('Listo: ' + t.titulo.slice(0, 50) + ' → $' + precio + (t.precioAntes ? ' (antes $' + t.precioAntes + ')' : '') + (t.publicado === false ? ' [sigue oculta: falta el nombre]' : ''));
    }
    if (changed) await setPromos(env, promos);
    return json({ results, changed });
  }

  if (method === 'GET' && path.startsWith('/api/debug/')) {
    const id = decodeURIComponent(path.slice('/api/debug/'.length));
    const p = (await getPromos(env)).find(x => x.id === id);
    if (!p) return json({ error: 'No encontré esa promo.' }, 404);
    return json(await diagnose(env, p));
  }

  if (method === 'GET' && path === '/api/difusion') {
    const d = await getDifusion(env);
    return json({ posts: d.posts, xConfigurado: xConfigured(env), tgConfigurado: tgConfigured(env), xActivo: d.xEnabled !== false, horarios: SLOTS_TXT, avisosAdmin: (await getAdminSubs(env)).length });
  }

  if (method === 'POST' && path === '/api/difusion/run') {
    const b = await req.json().catch(() => ({}));
    const entry = await difusionTick(env, null, true, b.soloPreparar === true);
    if (!entry) return json({ error: 'No hay ofertas para difundir.' }, 400);
    return json({ ok: true, post: entry });
  }

  if (method === 'POST' && path === '/api/difusion/x') {
    const b = await req.json().catch(() => ({}));
    const d = await getDifusion(env);
    d.xEnabled = b.activo !== false;
    await setDifusion(env, d);
    return json({ ok: true, xActivo: d.xEnabled });
  }

  if (method === 'POST' && path === '/api/difusion/whatsapp') {
    const b = await req.json().catch(() => ({}));
    const d = await getDifusion(env);
    const e = d.posts.find(x => x.id === b.id);
    if (e) { e.whatsapp = true; await setDifusion(env, d); }
    return json({ ok: true });
  }

  if (method === 'POST' && path === '/api/refresh') {
    const r1 = await checkML(env, 22, false);
    const r2 = await checkVtex(env, 8, false);
    return json({ actualizadas: (r1.revisados || 0) + (r2.revisados || 0), ml: r1, vtex: r2 });
  }

  return json({ error: 'Ruta desconocida' }, 404);
}

// ---------- Mercado Libre ----------

async function mlCallback(url, env) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state || !(await env.PROMOS.get('oauth_state:' + state))) {
    return html(messagePage('No se pudo conectar', 'El enlace venció o no es válido. Volvé al panel y tocá “Conectar Mercado Libre” de nuevo.'), 400);
  }
  await env.PROMOS.delete('oauth_state:' + state);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: env.ML_CLIENT_ID,
    client_secret: env.ML_CLIENT_SECRET,
    code,
    redirect_uri: url.origin + '/ml/callback'
  });
  const r = await fetch(ML_API + '/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body
  });
  if (!r.ok) {
    const t = await r.text();
    return html(messagePage('Mercado Libre rechazó la conexión', 'Respuesta: ' + t.slice(0, 300)), 400);
  }
  await saveTokens(env, await r.json());
  return Response.redirect(url.origin + '/admin?ml=ok', 302);
}

async function saveTokens(env, t) {
  await env.PROMOS.put('ml_tokens', JSON.stringify({
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: Date.now() + (t.expires_in || 21600) * 1000
  }));
}

async function getToken(env) {
  const t = await env.PROMOS.get('ml_tokens', 'json');
  if (!t) return null;
  if (t.expires_at > Date.now() + 120000) return t.access_token;
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: env.ML_CLIENT_ID,
    client_secret: env.ML_CLIENT_SECRET,
    refresh_token: t.refresh_token
  });
  const r = await fetch(ML_API + '/oauth/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body
  });
  if (!r.ok) return null;
  const n = await r.json();
  await saveTokens(env, n);
  return n.access_token;
}

// Sigue las redirecciones del link corto (meli.la) y junta las URLs por las que pasa.
async function resolveLink(link) {
  let current = link;
  const seen = [link];
  for (let i = 0; i < 6; i++) {
    const r = await fetch(current, { redirect: 'manual', headers: BROWSER_HEADERS });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) {
      current = new URL(loc, current).toString();
      seen.push(current);
      continue;
    }
    let body = '';
    if ((r.headers.get('content-type') || '').includes('text/html')) body = (await r.text()).slice(0, 500000);
    return { finalUrl: current, seen, body };
  }
  return { finalUrl: current, seen, body: '' };
}

function decodeSafe(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }

// Busca el ID de la publicación (MLA123...) o del producto de catálogo (/p/MLA123...).
function extractIds(urls, body) {
  let itemId = null;
  let productId = null;
  for (const raw of urls) {
    const s = decodeSafe(raw || '');
    if (!itemId) { const m = s.match(/(?:item_id|wid)[=:]MLA-?(\d{6,})/i); if (m) itemId = 'MLA' + m[1]; }
    if (!productId) { const m = s.match(/\/p\/MLA-?(\d{5,})/i); if (m) productId = 'MLA' + m[1]; }
    if (!itemId) { const m = s.match(/\/MLA-(\d{6,})(?:-|$|\?)/i); if (m) itemId = 'MLA' + m[1]; }
  }
  if (!itemId && !productId && body) {
    // En páginas con varios productos, el producto compartido es el que más se repite.
    itemId = mostFrequent(body, /"item_id"\s*:\s*"MLA(\d{6,})"/g);
    productId = mostFrequent(body, /\/p\/MLA(\d{5,})/g);
    if (!itemId && !productId) itemId = mostFrequent(body, /MLA-?(\d{8,})/g);
  }
  return { itemId, productId };
}

// Todos los IDs que aparecen, del más repetido al menos.
function rankIds(urls, body) {
  const counts = new Map();
  const add = (txt, w) => { const re = /MLA-?(\d{6,})/g; let m; while ((m = re.exec(txt))) counts.set('MLA' + m[1], (counts.get('MLA' + m[1]) || 0) + w); };
  for (const u of urls) add(decodeSafe(u || ''), 50);
  add(body || '', 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]).slice(0, 25);
}

function matchCampaign(promos, ranked) {
  for (const id of ranked) {
    const hit = promos.find(p => p.campana && (!p.linkAfiliado || p.linkAuto) && (p.itemId === id || p.productId === id));
    if (hit) return hit;
  }
  return null;
}

function mostFrequent(body, re) {
  const counts = new Map();
  let m;
  while ((m = re.exec(body))) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  let best = null, n = 0;
  for (const [k, v] of counts) if (v > n) { best = k; n = v; }
  return best ? 'MLA' + best : null;
}

// Solo se lee el precio de la página si es la página de UN producto (no la página social con varios).
function isProductPage(url) {
  const u = String(url || '');
  if (/\/social\//i.test(u)) return false;
  return /\/p\/MLA|articulo\.mercadolibre|\/MLA-\d/i.test(u);
}

// Precio de venta actual (API de precios de Mercado Libre). Devuelve null si no hay datos.
async function salePrice(itemId, headers) {
  if (!itemId) return null;
  try {
    const r = await fetch(ML_API + '/items/' + itemId + '/sale_price?context=channel_marketplace', { headers });
    if (!r.ok) return null;
    const d = await r.json();
    if (!d || !d.amount) return null;
    return { precio: d.amount, precioAntes: d.regular_amount || 0 };
  } catch (e) {
    return null;
  }
}

// Lee el precio que muestra la página pública del producto (respaldo si la API no lo da).
function pricesFromHtml(body) {
  if (!body) return null;
  const toNum = v => {
    if (v == null) return 0;
    let t = String(v).trim();
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    const n = Math.round(parseFloat(t));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  let precio = 0;
  let m = body.match(/itemprop=["']price["'][^>]*content=["']([\d.,]+)["']/i) || body.match(/content=["']([\d.,]+)["'][^>]*itemprop=["']price["']/i);
  if (m) precio = toNum(m[1]);
  if (!precio) { m = body.match(/"offers"\s*:\s*\{[^}]*?"price"\s*:\s*"?([\d.]+)"?/); if (m) precio = toNum(m[1]); }
  if (!precio) { m = body.match(/"price"\s*:\s*\{\s*"value"\s*:\s*([\d.]+)/); if (m) precio = toNum(m[1]); }
  if (!precio) return null;
  let precioAntes = 0;
  m = body.match(/"original_price"\s*:\s*\{\s*"value"\s*:\s*([\d.]+)/) || body.match(/"original_price"\s*:\s*([\d.]+)/);
  if (m) precioAntes = toNum(m[1]);
  if (!precioAntes) {
    m = body.match(/andes-money-amount--previous[^>]*aria-label=["'][^"'\d]*([\d.,]+)/i) || body.match(/aria-label=["']Antes:\s*([\d.,]+)/i);
    if (m) precioAntes = toNum(m[1]);
  }
  if (precioAntes > precio && precio < precioAntes * 0.2) return null;
  return { precio, precioAntes: precioAntes > precio ? precioAntes : 0 };
}

async function fetchProduct(env, ids, html) {
  let { itemId, productId } = ids;
  if (!itemId && !productId) return { error: 'No encontré qué producto es en ese link.' };
  const token = await getToken(env);
  if (!token) return { error: 'Conectá tu cuenta de Mercado Libre en el panel.' };
  const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
  let out = null;

  if (itemId) {
    const r = await fetch(ML_API + '/items/' + itemId, { headers });
    if (r.ok) {
      const it = await r.json();
      const pic = (it.pictures && it.pictures[0] && (it.pictures[0].secure_url || it.pictures[0].url)) || it.secure_thumbnail || it.thumbnail || '';
      out = {
        titulo: it.title,
        precio: it.price || 0,
        precioAntes: it.original_price || 0,
        imagen: String(pic).replace(/^http:/, 'https:'),
        activo: it.status ? it.status === 'active' : true,
        itemId,
        productId: it.catalog_product_id || productId || null
      };
    } else if (!productId) {
      return { error: 'Mercado Libre respondió ' + r.status + ' al consultar ' + itemId + '.' };
    }
  }

  if (!out && productId) {
    const r = await fetch(ML_API + '/products/' + productId, { headers });
    if (!r.ok) return { error: 'Mercado Libre respondió ' + r.status + ' al consultar ' + productId + '.' };
    const pr = await r.json();
    const bb = pr.buy_box_winner || {};
    const pic = (pr.pictures && pr.pictures[0] && (pr.pictures[0].secure_url || pr.pictures[0].url)) || '';
    out = {
      titulo: pr.name,
      precio: bb.price || 0,
      precioAntes: bb.original_price || 0,
      imagen: String(pic).replace(/^http:/, 'https:'),
      activo: pr.status ? pr.status === 'active' : true,
      itemId: bb.item_id || itemId || null,
      productId
    };
    // Producto de catálogo sin publicación ganadora: busco una publicación para sacar el precio.
    if (!out.itemId) {
      try {
        const ri = await fetch(ML_API + '/products/' + productId + '/items?limit=1', { headers });
        if (ri.ok) {
          const di = await ri.json();
          const first = di && di.results && di.results[0];
          if (first && first.item_id) out.itemId = first.item_id;
        }
      } catch (e) {}
    }
  }

  // El precio sale de la API de precios; los campos viejos quedan solo como respaldo.
  const sp = await salePrice(out.itemId, headers);
  if (sp) {
    out.precio = sp.precio;
    out.precioAntes = sp.precioAntes;
  }
  if (!out.precio && html) {
    const hp = pricesFromHtml(html);
    if (hp) { out.precio = hp.precio; out.precioAntes = hp.precioAntes; }
  }
  return out;
}

// Junta lo que responde Mercado Libre para una promo, para encontrar fallas.
async function diagnose(env, p) {
  const out = { link: p.link, itemIdGuardado: p.itemId, productIdGuardado: p.productId };
  const cut = (t, n) => String(t || '').slice(0, n);
  try {
    const res = await resolveLink(p.link);
    out.urlFinal = cut(res.finalUrl, 300);
    out.redirecciones = res.seen.length - 1;
    out.htmlBytes = res.body.length;
    out.idsDetectados = extractIds([p.link, ...res.seen, res.finalUrl], res.body);
    out.esPaginaDeProducto = isProductPage(res.finalUrl);
    out.precioEnPagina = out.esPaginaDeProducto ? pricesFromHtml(res.body) : 'no se usa (página social con varios productos)';
    if (!out.precioEnPagina) out.inicioHtml = cut(res.body.replace(/\s+/g, ' '), 300);
  } catch (e) {
    out.errorAlAbrirLink = String((e && e.message) || e);
  }
  const token = await getToken(env);
  out.tokenOk = Boolean(token);
  if (!token) return out;
  const headers = { Authorization: 'Bearer ' + token, accept: 'application/json' };
  const itemId = p.itemId || (out.idsDetectados && out.idsDetectados.itemId);
  const productId = p.productId || (out.idsDetectados && out.idsDetectados.productId);
  const probe = async (label, url, pick) => {
    try {
      const r = await fetch(url, { headers });
      const t = await r.text();
      let d = null; try { d = JSON.parse(t); } catch (e) {}
      out[label] = { status: r.status, datos: d && pick ? pick(d) : cut(t, 200) };
    } catch (e) { out[label] = { error: String(e) }; }
  };
  if (itemId) {
    await probe('items', ML_API + '/items/' + itemId, d => ({ price: d.price, original_price: d.original_price, status: d.status, message: d.message }));
    await probe('sale_price', ML_API + '/items/' + itemId + '/sale_price?context=channel_marketplace', d => d);
  }
  if (productId) {
    await probe('products', ML_API + '/products/' + productId, d => ({ buy_box_winner: d.buy_box_winner ? { price: d.buy_box_winner.price, original_price: d.buy_box_winner.original_price, item_id: d.buy_box_winner.item_id } : null, status: d.status, message: d.message }));
  }
  return out;
}

// Actualiza precio, descuento y stock de las promos de Mercado Libre consultadas hace más tiempo.
async function refreshPrices(env, limit) {
  const promos = await getPromos(env);
  const updates = new Map();

  // Primero, hasta 3 promos de Mercado Libre que se importaron sin datos: vuelvo a abrir el link.
  const missing = promos.filter(p => p.tienda === 'ml' && !p.itemId && !p.productId).slice(0, 3);
  for (const p of missing) {
    try {
      const res = await resolveLink(p.link);
      const ids = extractIds([p.link, ...res.seen, res.finalUrl], res.body);
      if (ids.itemId || ids.productId) updates.set(p.id, { itemId: ids.itemId, productId: ids.productId });
    } catch (e) {}
  }

  const targets = promos
    .map(p => (updates.has(p.id) ? { ...p, ...updates.get(p.id) } : p))
    .filter(p => p.tienda === 'ml' && (p.itemId || p.productId || /meli\.la\//.test(p.link || '')))
    .sort((a, b) => (a.actualizado || 0) - (b.actualizado || 0))
    .slice(0, limit);

  for (const p of targets) {
    if (/meli\.la\//.test(p.link || '')) {
      try {
        const res = await resolveLink(p.link);
        const feat = parseFeatured(res.body);
        if (feat && (!p.campana || feat.itemId === p.itemId)) {
          updates.set(p.id, {
            titulo: feat.titulo.slice(0, 140), itemId: feat.itemId, productId: feat.productId || null,
            precio: feat.precio, precioAntes: feat.precioAntes, precioManual: false,
            imagen: feat.imagen || p.imagen || '', urlProducto: affiliateLink(feat.url, {}),
            activo: true, publicado: p.ocultaAMano ? false : true, actualizado: Date.now()
          });
          continue;
        }
      } catch (e) {}
    }
    if (!p.itemId && !p.productId) continue;
    let d = await fetchProduct(env, { itemId: p.itemId, productId: p.productId });
    if (!d.error && !num(d.precio)) {
      try {
        const res = await resolveLink(p.link);
        const hp = isProductPage(res.finalUrl) ? pricesFromHtml(res.body) : null;
        if (hp) d = { ...d, precio: hp.precio, precioAntes: hp.precioAntes };
      } catch (e) {}
    }
    if (d.error) {
      if (/Conectá/.test(d.error)) break;
      continue;
    }
    const precio = p.precioManual ? p.precio : (num(d.precio) || p.precio);
    const sinNombre = !p.titulo || p.titulo.indexOf('completalo') >= 0;
    const u = {
      ...(updates.get(p.id) || {}),
      itemId: d.itemId || p.itemId || null,
      productId: d.productId || p.productId || null,
      precio,
      precioAntes: p.precioManual ? (p.precioAntes || 0) : (num(d.precioAntes) > precio ? num(d.precioAntes) : 0),
      activo: d.activo !== false,
      imagen: p.imagen || d.imagen || '',
      actualizado: Date.now()
    };
    if (sinNombre && d.titulo) u.titulo = str(d.titulo, 140);
    // Si estaba oculta solo porque le faltaba el precio, ahora que lo tiene la muestro.
    if (p.publicado === false && !p.precio && precio > 0) u.publicado = true;
    updates.set(p.id, u);
  }

  if (!updates.size) return 0;
  const fresh = await getPromos(env);
  await setPromos(env, fresh.map(p => (updates.has(p.id) ? { ...p, ...updates.get(p.id) } : p)));
  return targets.length ? [...updates.values()].filter(u => u.actualizado).length : 0;
}

// ---------- carga automática de productos y chequeo reforzado ----------
// Pensado para el plan gratis de Cloudflare: cada ejecución usa menos de 50 consultas externas.
const AUTO_MAX_ACTIVOS = 3000;
const AUTO_PAGINAS = 3; // categorías por pasada (hasta 50 "más vendidos" cada una)
const AUTO_CATS = [
  ['MLA1051', 'Celulares'], ['MLA1648', 'Computación'], ['MLA1000', 'Electrónica'], ['MLA5726', 'Electrodomésticos'],
  ['MLA1574', 'Hogar'], ['MLA1276', 'Deportes'], ['MLA1246', 'Belleza'], ['MLA1144', 'Consolas y videojuegos'],
  ['MLA1430', 'Ropa y calzado'], ['MLA1132', 'Juguetes'], ['MLA1500', 'Herramientas y construcción'], ['MLA1071', 'Mascotas'],
  ['MLA1039', 'Cámaras'], ['', 'Ofertas']
];

async function getAuto(env) { return (await env.PROMOS.get('autostate', 'json')) || {}; }
async function setAuto(env, a) { await env.PROMOS.put('autostate', JSON.stringify(a)); }
function mlLink(url, site) { try { return affiliateLink(url, site); } catch (e) { return url; } }
function idsFromLink(l) {
  const s = String(l || '');
  const productId = (s.match(/\/p\/(MLA\d+)/) || [])[1] || null;
  let itemId = (s.match(/(?:item_id|wid)(?:=|:|%3A)(MLA\d+)/i) || [])[1] || null;
  if (!itemId && !productId) { const m = s.match(/\/MLA-(\d{6,})/); if (m) itemId = 'MLA' + m[1]; }
  return { itemId, productId };
}

// Saca de la lista los productos automáticos que terminaron hace días y respeta el máximo de activos.
function prune(promos, now) {
  const before = promos.length;
  let list = promos.filter(p => !(p.auto && p.activo === false && now - (p.actualizado || p.fecha || 0) > 2 * 864e5));
  const act = list.filter(p => p.activo !== false && p.publicado !== false);
  if (act.length > AUTO_MAX_ACTIVOS) {
    const drop = new Set(act.filter(p => p.auto).sort((a, b) => (a.vistoEn || a.fecha || 0) - (b.vistoEn || b.fecha || 0))
      .slice(0, act.length - AUTO_MAX_ACTIVOS).map(p => p.id));
    list = list.filter(p => !drop.has(p.id));
  }
  promos.length = 0;
  for (const p of list) promos.push(p);
  return before - promos.length;
}

// Carga productos nuevos. Con tu cuenta de Mercado Libre conectada usa las listas oficiales de "más vendidos"
// de cada categoría y subcategoría (la API de búsqueda y la página de ofertas están bloqueadas para Cloudflare).
async function autoLoad(env, cupos, fromCron) {
  const site = await getSite(env);
  const a = await getAuto(env);
  const promos = await getPromos(env);
  const now = Date.now();
  const byKey = new Map();
  for (const p of promos) {
    if (!p.itemId && !p.productId && storeKey(p) === 'ml') { const ids = idsFromLink(p.urlProducto || p.link); p.itemId = ids.itemId; p.productId = ids.productId; }
    if (p.itemId) byKey.set(p.itemId, p);
    if (p.productId) byKey.set(p.productId, p);
  }
  const seenT = new Set(promos.map(p => normText(p.titulo)));
  let nuevos = 0, actualizados = 0, leidas = 0, used = 0;
  const errores = [], cats = [], fuentes = [];
  let token = null;
  try { token = await getToken(env); used++; } catch (e) {}

  const add = (it, cname) => {
    const ex = (it.itemId && byKey.get(it.itemId)) || (it.productId && byKey.get(it.productId));
    if (ex) {
      if (!ex.precioManual && it.precio > 0) { ex.precio = it.precio; ex.precioAntes = it.precioAntes > it.precio ? it.precioAntes : 0; }
      if (!ex.imagen && it.imagen) ex.imagen = it.imagen;
      ex.activo = true; ex.fallos = 0; ex.vistoEn = now; ex.actualizado = now; ex.chequeado = now;
      actualizados++;
      return;
    }
    const nt = normText(it.titulo);
    if (!nt || seenT.has(nt) || !it.imagen || !(it.precio > 0) || !it.url) return;
    seenT.add(nt);
    const p = {
      id: newId(), tienda: 'ml', titulo: it.titulo.slice(0, 140), link: mlLink(it.url, site), urlProducto: mlLink(it.url, {}), linkAfiliado: true,
      precio: it.precio, precioAntes: it.precioAntes > it.precio ? it.precioAntes : 0, imagen: it.imagen, itemId: it.itemId || null, productId: it.productId || null,
      categoria: cname || '', nota: '', video: '', activo: true, publicado: true, precioManual: false, auto: true,
      fecha: now - nuevos, actualizado: now, vistoEn: now, chequeado: now
    };
    promos.push(p);
    if (p.itemId) byKey.set(p.itemId, p);
    if (p.productId) byKey.set(p.productId, p);
    nuevos++;
  };

  if (token) {
    const H = { authorization: 'Bearer ' + token, accept: 'application/json' };
    const fixImg = u => String(u || '').replace(/^http:/, 'https:').replace(/-I\.(jpg|webp)$/, '-O.$1');
    // Cola de categorías: cuando se vacía, se agrega la próxima categoría principal con todas sus subcategorías.
    let queue = Array.isArray(a.cola) ? a.cola : [];
    let ci = a.cat || 0;
    let guard = 0;
    while (queue.length < cupos && guard++ < 3) {
      const [cid, cname] = AUTO_CATS[ci % AUTO_CATS.length];
      ci++;
      if (!cid) continue;
      queue.push([cid, cname]);
      try {
        used++;
        const r = await fetch(ML_API + '/categories/' + cid, { headers: H });
        if (r.ok) {
          const d = await r.json();
          for (const ch of (d.children_categories || [])) queue.push([ch.id, cname, ch.name]);
        }
      } catch (e) {}
    }
    a.cat = ci % AUTO_CATS.length;
    for (let k = 0; k < cupos && queue.length && used < 30; k++) {
      const [cid, cname, sub] = queue.shift();
      cats.push(sub ? cname + ' › ' + sub : cname);
      try {
        used++;
        const r = await fetch(ML_API + '/highlights/MLA/category/' + cid, { headers: H });
        if (!r.ok) { errores.push('Más vendidos ' + (sub || cname) + ': ' + r.status); continue; }
        const d = await r.json();
        const content = (d.content || []).slice(0, 50);
        leidas++; fuentes.push('más vendidos');
        const itemIds = content.filter(c => c.type === 'ITEM').map(c => c.id).filter(id => !byKey.has(id));
        const prodIds = content.filter(c => c.type === 'PRODUCT').map(c => c.id).filter(id => !byKey.has(id));
        for (let i = 0; i < itemIds.length && used < 36; i += 20) {
          used++;
          const rr = await fetch(ML_API + '/items?ids=' + itemIds.slice(i, i + 20).join(',') + '&attributes=id,title,price,original_price,thumbnail,permalink,status,catalog_product_id', { headers: H });
          if (!rr.ok) { errores.push('Productos ' + rr.status); break; }
          for (const x of await rr.json()) {
            const b = x && x.code === 200 && x.body;
            if (!b || b.status !== 'active') continue;
            add({ titulo: String(b.title || ''), url: b.permalink, precio: Math.round(b.price || 0), precioAntes: Math.round(b.original_price || 0), imagen: fixImg(b.thumbnail), itemId: b.id, productId: b.catalog_product_id || null }, cname);
          }
        }
        let np = 0;
        for (const pid of prodIds) {
          if (used >= 38 || np >= 6) break;
          used++; np++;
          const rr = await fetch(ML_API + '/products/' + pid, { headers: H });
          if (!rr.ok) continue;
          const pr = await rr.json();
          const bb = pr.buy_box_winner;
          if (!bb || !bb.price || (pr.status && pr.status !== 'active')) continue;
          const pic = (pr.pictures && pr.pictures[0] && (pr.pictures[0].secure_url || pr.pictures[0].url)) || '';
          add({ titulo: String(pr.name || ''), url: pr.permalink || ('https://www.mercadolibre.com.ar/' + (slugify(pr.name || '', 80) || 'producto') + '/p/' + pid), precio: Math.round(bb.price), precioAntes: Math.round(bb.original_price || 0), imagen: fixImg(pic), itemId: bb.item_id || null, productId: pid }, cname);
        }
      } catch (e) { errores.push(String((e && e.message) || e).slice(0, 80)); }
    }
    a.cola = queue.slice(0, 400);
  } else {
    // Sin cuenta conectada: intenta la página de ofertas (Mercado Libre suele bloquearla para Cloudflare).
    const [cid, cname] = AUTO_CATS[(a.cat || 0) % AUTO_CATS.length];
    a.cat = ((a.cat || 0) + 1) % AUTO_CATS.length;
    cats.push(cname);
    try {
      const r = await fetch('https://www.mercadolibre.com.ar/ofertas?' + (cid ? 'category=' + cid + '&' : '') + 'page=1', { headers: BROWSER_HEADERS });
      const body = await r.text();
      const items = r.ok ? parseListing(body) : [];
      if (items.length) { leidas++; fuentes.push('página de ofertas'); for (const it of items) add(it, cid ? cname : ''); }
      else errores.push('Conectá tu cuenta de Mercado Libre: la página de ofertas está bloqueada (' + String(r.url || '').replace(/^https:\/\//, '').slice(0, 50) + ')');
    } catch (e) { errores.push(String((e && e.message) || e).slice(0, 80)); }
  }

  // Productos de Mercado Libre que estaban sin tu código de afiliado: se les agrega.
  let migrados = 0;
  for (const p of promos) {
    if (/^https:\/\/[^/]*mercadolibre\.com\.ar\//i.test(p.link || '') && !/matt_word=/.test(p.link)) { p.link = mlLink(p.link, site); migrados++; }
    else if (p.campana && !p.linkAfiliado && p.urlProducto && site.mattWord) { p.link = mlLink(p.urlProducto, site); p.linkAfiliado = true; p.linkAuto = true; migrados++; }
  }
  const podados = prune(promos, now);
  await setPromos(env, promos);
  if (fromCron) a.multiCron = now;
  a.load = { t: now, nuevos, actualizados, paginas: leidas, categorias: cats, fuentes: [...new Set(fuentes)], errores: errores.slice(0, 4), migrados, podados, total: promos.length, enCola: (a.cola || []).length };
  await setAuto(env, a);
  return a.load;
}

// Revisa precio y stock de Mercado Libre. Con la cuenta conectada usa la API (20 productos por consulta);
// si no, abre la página de cada producto.
async function checkML(env, budget, fromCron) {
  const a = await getAuto(env);
  const promos = await getPromos(env);
  const now = Date.now();
  const ml = promos.filter(p => storeKey(p) === 'ml' && !p.precioManual);
  for (const p of ml) if (!p.itemId && !p.productId) { const ids = idsFromLink(p.urlProducto || p.link); p.itemId = ids.itemId; p.productId = ids.productId; }
  ml.sort((x, y) => (x.chequeado || 0) - (y.chequeado || 0));
  let token = null;
  try { token = await getToken(env); } catch (e) {}
  let used = 1, revisados = 0, cambiaron = 0, bajas = 0, okCount = 0, failCount = 0;
  const pend = [];
  const fail = p => { failCount++; p.fallos = (p.fallos || 0) + 1; pend.push(p); };
  const good = (p, precio, antes) => {
    okCount++; p.fallos = 0;
    if (p.activo === false && p.publicado !== false) p.activo = true;
    if (precio > 0) { if (precio !== p.precio) cambiaron++; p.precio = precio; p.precioAntes = antes > precio ? antes : 0; }
    p.actualizado = now;
  };
  const ocultados = [];
  const gone = (p, why) => { okCount++; if (p.activo !== false) { bajas++; if (ocultados.length < 15) ocultados.push({ titulo: p.titulo.slice(0, 60), motivo: why || '', link: p.urlProducto || p.link }); } p.activo = false; p.fallos = 0; p.actualizado = now; };
  let modo = token ? 'API' : 'página del producto';
  const checked = new Set();
  if (token) {
    const H = { authorization: 'Bearer ' + token, accept: 'application/json' };
    const withItem = ml.filter(p => p.itemId);
    for (let i = 0; i < withItem.length && used < budget - 8; i += 20) {
      const chunk = withItem.slice(i, i + 20);
      used++;
      try {
        const r = await fetch(ML_API + '/items?ids=' + chunk.map(p => p.itemId).join(',') + '&attributes=id,price,original_price,status,available_quantity', { headers: H });
        if (!r.ok) throw new Error('API ' + r.status);
        const arr = await r.json();
        const m = new Map((arr || []).map(x => [x.body && x.body.id, x]));
        for (const p of chunk) {
          const x = m.get(p.itemId);
          p.chequeado = now; revisados++; checked.add(p.id);
          if (!x || x.code !== 200 || !x.body) { fail(p); continue; }
          const b = x.body;
          if (b.status && b.status !== 'active') { gone(p, 'estado: ' + b.status); continue; }
          if (b.available_quantity === 0) { gone(p, 'sin stock'); continue; }
          good(p, Math.round(b.price || 0), Math.round(b.original_price || 0));
        }
      } catch (e) { modo = 'API con errores (' + String(e.message || e).slice(0, 40) + ')'; break; }
    }
  }
  // Productos de catálogo (con la API) o cualquier producto (sin API): de a uno.
  let meli = 0;
  for (const p of ml) {
    if (used >= budget) break;
    if (checked.has(p.id)) continue;
    if (token && p.productId && !p.itemId) {
      used++;
      try {
        const r = await fetch(ML_API + '/products/' + p.productId, { headers: { authorization: 'Bearer ' + token, accept: 'application/json' } });
        p.chequeado = now; revisados++; checked.add(p.id);
        if (r.status === 404) { fail(p); continue; }
        if (!r.ok) continue;
        const d = await r.json();
        const bb = d.buy_box_winner;
        if (!bb || !bb.price) { fail(p); continue; }
        good(p, Math.round(bb.price), Math.round(bb.original_price || 0));
      } catch (e) {}
      continue;
    }
    let u = /mercadolibre\.com\.ar\//i.test(p.urlProducto || '') ? p.urlProducto : (/mercadolibre\.com\.ar\//i.test(p.link || '') ? p.link : '');
    if (!u && /meli\.la\//.test(p.link || '') && meli < 3) {
      meli++; used += 3;
      try {
        const res = await resolveLink(p.link);
        const feat = parseFeatured(res.body);
        p.chequeado = now; revisados++; checked.add(p.id);
        if (feat) { p.urlProducto = mlLink(feat.url, {}); good(p, feat.precio, feat.precioAntes); } else fail(p);
      } catch (e) {}
      continue;
    }
    if (!u || (token && p.itemId)) continue;
    used++;
    try {
      const clean = u.split('?')[0].split('#')[0];
      const r = await fetch(clean, { headers: BROWSER_HEADERS });
      p.chequeado = now; revisados++; checked.add(p.id);
      if (r.status === 404 || r.status === 410) { fail(p); continue; }
      if (!r.ok) continue;
      const body = (await r.text()).slice(0, 600000);
      if (/publicaci[oó]n (est[aá] )?(pausada|finalizada)|ya no est[aá] disponible|producto no disponible|sin stock disponible/i.test(body)) { gone(p, 'la página dice que no está disponible'); continue; }
      const hp = pricesFromHtml(body);
      if (hp) good(p, hp.precio, hp.precioAntes); else okCount++;
    } catch (e) {}
  }
  // Si fallaron todos, es un problema de conexión con Mercado Libre: no se oculta nada.
  const fiable = !(failCount >= 5 && okCount === 0);
  for (const p of pend) if (fiable && p.fallos >= 2 && p.activo !== false) { p.activo = false; bajas++; }
  await setPromos(env, promos);
  const fresh = await getAuto(env);
  if (fromCron) fresh.multiCron = now;
  fresh.ml = { t: now, revisados, cambiaron, bajas, modo, conectado: Boolean(token), totalML: ml.length, ocultados, avisoConexion: fiable ? '' : 'Mercado Libre no respondió: no se ocultó ningún producto.' };
  await setAuto(env, fresh);
  return fresh.ml;
}

// Revisa Frávega, Cetrogar y OnCity buscando el producto exacto por su dirección.
async function checkVtex(env, limit, fromCron) {
  const promos = await getPromos(env);
  const now = Date.now();
  const targets = promos.filter(p => VTEX_STORES.some(s => (p.link || '').startsWith(s.host)) && !p.precioManual)
    .sort((x, y) => (x.chequeado || 0) - (y.chequeado || 0)).slice(0, limit);
  let revisados = 0, cambiaron = 0, bajas = 0, okCount = 0, failCount = 0;
  const pend = [], errores = {};
  for (const p of targets) {
    const st = VTEX_STORES.find(s => p.link.startsWith(s.host));
    try {
      const path = new URL(p.link).pathname.replace(/\/$/, '');
      const r = await withTimeout(fetch(st.host + '/api/catalog_system/pub/products/search' + path, { headers: { accept: 'application/json', 'user-agent': BROWSER_HEADERS['user-agent'] } }), 6000);
      if (!r.ok && r.status !== 206) throw new Error('respondió ' + r.status);
      const d = await r.json();
      p.chequeado = now; revisados++;
      const it = Array.isArray(d) && d[0] && (d[0].items || [])[0];
      const offers = it ? (it.sellers || []).map(s => s.commertialOffer).filter(o => o && o.Price > 0 && o.AvailableQuantity > 0) : [];
      if (!offers.length) { failCount++; p.fallos = (p.fallos || 0) + 1; pend.push(p); continue; }
      const o = offers.sort((x, y) => x.Price - y.Price)[0];
      const precio = Math.round(o.Price), antes = o.ListPrice > o.Price ? Math.round(o.ListPrice) : 0;
      if (precio !== p.precio) cambiaron++;
      p.precio = precio; p.precioAntes = antes; p.fallos = 0; p.actualizado = now; okCount++;
      if (p.activo === false && p.publicado !== false) p.activo = true;
    } catch (e) { const k = st.nombre + ': ' + String((e && e.message) || e).slice(0, 50); errores[k] = (errores[k] || 0) + 1; }
  }
  const fiable = !(failCount >= 5 && okCount === 0);
  for (const p of pend) if (fiable && p.fallos >= 2 && p.activo !== false) { p.activo = false; bajas++; }
  if (targets.length) await setPromos(env, promos);
  const a = await getAuto(env);
  if (fromCron) a.multiCron = now;
  const errTxt = Object.entries(errores).map(([k, n]) => k + ' (' + n + ')').join(' · ');
  a.vtex = { t: now, revisados, cambiaron, bajas, intentados: targets.length, aviso: (fiable ? '' : 'Las tiendas no respondieron bien: no se ocultó ningún producto. ') + (errTxt ? 'Errores: ' + errTxt : '') };
  await setAuto(env, a);
  return a.vtex;
}

async function autoAdmin(req, url, env) {
  const path = url.pathname, method = req.method;
  if (method === 'GET' && path === '/api/auto') {
    const a = await getAuto(env);
    const promos = await getPromos(env);
    const now = Date.now();
    return json({ ...a, max: AUTO_MAX_ACTIVOS, total: promos.length, activos: promos.filter(p => isVisible(p)).length,
      auto: promos.filter(p => p.auto).length, horariosExtra: Boolean(a.multiCron && now - a.multiCron < 4 * 3600e3) });
  }
  if (method === 'POST' && path === '/api/auto/load') return json(await autoLoad(env, AUTO_PAGINAS, false));
  if (method === 'POST' && path === '/api/auto/check') {
    const ml = await checkML(env, 22, false);
    const vtex = await checkVtex(env, 8, false);
    return json({ ml, vtex });
  }
  return null;
}

// ---------- campañas automáticas ----------

async function getCampaigns(env) { return (await env.PROMOS.get('campaigns', 'json')) || []; }
async function setCampaigns(env, list) { await env.PROMOS.put('campaigns', JSON.stringify(list)); }

function decodeEntities(t) {
  return String(t || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

// Lee las tarjetas de producto de una página de Mercado Libre (listado, campaña o tienda).
function parseListing(html) {
  const out = [];
  const seen = new Set();
  const money = label => { const m = String(label || '').match(/(\d[\d.]*)\s*pesos?/); return m ? Math.round(Number(m[1].replace(/\./g, ''))) : 0; };
  const parts = html.split(/class="(?:andes-card )?poly-card[\s"]/).slice(1);
  for (const card of parts) {
    const t = card.match(/<a[^>]*href="([^"]+)"[^>]*class="poly-component__title"[^>]*>([\s\S]*?)<\/a>/) ||
              card.match(/<a[^>]*class="poly-component__title"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!t) continue;
    const url = decodeEntities(t[1]);
    const titulo = decodeEntities(t[2].replace(/<[^>]+>/g, '')).trim();
    const cur = card.match(/poly-price__current[\s\S]*?aria-label="([^"]+)"/);
    const prev = card.match(/(?:poly-price__previous|andes-money-amount--previous)[^>]*aria-label="([^"]+)"/);
    const precio = cur ? money(cur[1]) : 0;
    const precioAntes = prev ? money(prev[1]) : 0;
    let imagen = '';
    const img = card.match(/<img[^>]*class="poly-component__picture"[^>]*>/);
    if (img) {
      const ds = img[0].match(/data-src="([^"]+)"/);
      const sr = img[0].match(/\ssrc="([^"]+)"/);
      imagen = (ds && ds[1]) || (sr && !sr[1].startsWith('data:') ? sr[1] : '') || '';
    }
    const productId = (url.match(/\/p\/(MLA\d+)/) || [])[1] || null;
    let itemId = (url.match(/(?:item_id%3A|item_id:|wid=)(MLA\d+)/) || [])[1] || null;
    if (!itemId) { const m = url.match(/\/MLA-(\d+)/); if (m) itemId = 'MLA' + m[1]; }
    if (!productId && !itemId) continue; // publicidad u otros links que no son productos
    const key = itemId || productId;
    if (!titulo || !precio || seen.has(key)) continue;
    seen.add(key);
    out.push({ titulo, url, precio, precioAntes: precioAntes > precio ? precioAntes : 0, imagen, itemId, productId });
  }
  return out;
}

// El producto que compartiste aparece destacado arriba en la página del link (meli.la).
function parseFeatured(html) {
  const i = String(html || '').indexOf('rl-card-featured');
  if (i < 0) return null;
  const items = parseListing(html.slice(i, i + 30000));
  return items[0] || null;
}

function nextPageUrl(html, base) {
  const m = html.match(/andes-pagination__button--next[\s\S]{0,400}?href="([^"]+)"/) ||
            html.match(/<a[^>]*title="Siguiente"[^>]*href="([^"]+)"/) ||
            html.match(/<a[^>]*href="([^"]+)"[^>]*title="Siguiente"/);
  if (!m) return null;
  try { return new URL(decodeEntities(m[1]), base).toString(); } catch (e) { return null; }
}

// Link al producto con tu código de afiliado.
function affiliateLink(url, site) {
  const u = new URL(url.split('#')[0]);
  const clean = new URL(u.origin + u.pathname);
  const pf = u.searchParams.get('pdp_filters');
  if (pf) clean.searchParams.set('pdp_filters', pf);
  if (site.mattWord) clean.searchParams.set('matt_word', site.mattWord);
  if (site.mattTool) clean.searchParams.set('matt_tool', site.mattTool);
  return clean.toString();
}

// Procesa UNA página de la campaña (así cada ejecución es corta). Avanza sola a la siguiente.
async function syncCampaignStep(env, camp) {
  const pageUrl = camp.nextUrl || camp.url;
  if (!camp.nextUrl) { camp.inicioVuelta = Date.now(); camp.pagina = 1; camp.vistos = 0; }
  let html = '';
  try {
    const r = await fetch(pageUrl, { headers: BROWSER_HEADERS });
    if (!r.ok) throw new Error('Mercado Libre respondió ' + r.status);
    html = await r.text();
  } catch (e) {
    camp.error = String((e && e.message) || e);
    camp.nextUrl = null;
    return { ok: false, error: camp.error, terminado: true };
  }
  const t = html.match(/<title>([^<]*)<\/title>/);
  if (t && camp.pagina === 1) camp.nombre = decodeEntities(t[1]).replace(/\s*\|\s*MercadoLibre.*$/i, '').trim() || camp.nombre;
  const items = parseListing(html);
  if (!items.length && camp.pagina === 1) {
    camp.error = 'No encontré productos en la página (' + html.length + ' bytes).';
    camp.nextUrl = null;
    return { ok: false, error: camp.error, terminado: true };
  }
  const site = await getSite(env);
  const promos = await getPromos(env);
  const now = Date.now();
  let nuevos = 0;
  for (const it of items) {
    const key = it.itemId || it.productId;
    let p = promos.find(x => (x.itemId && x.itemId === it.itemId) || (!it.itemId && x.productId && x.productId === it.productId) || x.campanaKey === key);
    if (p) {
      if (!p.precioManual) { p.precio = it.precio; p.precioAntes = it.precioAntes; }
      if (!p.imagen && it.imagen) p.imagen = it.imagen;
      if (!p.titulo || p.titulo.indexOf('completalo') >= 0) p.titulo = it.titulo.slice(0, 140);
      p.activo = true;
      p.vistoEn = now;
      p.actualizado = now;
      if (!p.urlProducto) p.urlProducto = affiliateLink(it.url, {});
      if (!p.linkAfiliado && site.mattWord) { p.link = affiliateLink(it.url, site); p.linkAfiliado = true; p.linkAuto = true; }
      if (p.precio > 0 && p.publicado === false && p.campana && !p.ocultaAMano) p.publicado = true;
    } else {
      nuevos++;
      promos.push({
        id: newId(), tienda: 'ml', link: site.mattWord ? affiliateLink(it.url, site) : '', urlProducto: affiliateLink(it.url, {}), linkAfiliado: Boolean(site.mattWord), linkAuto: Boolean(site.mattWord), titulo: it.titulo.slice(0, 140),
        precio: it.precio, precioAntes: it.precioAntes, imagen: it.imagen,
        itemId: it.itemId, productId: it.productId, categoria: '', nota: '',
        activo: true, publicado: true, campana: camp.id, campanaKey: key,
        fecha: now, actualizado: now, vistoEn: now
      });
    }
  }
  const next = nextPageUrl(html, pageUrl);
  camp.vistos = (camp.vistos || 0) + items.length;
  let terminado = false;
  if (next && camp.pagina < 6) {
    camp.nextUrl = next;
    camp.pagina++;
  } else {
    terminado = true;
    camp.nextUrl = null;
    camp.ultimaVuelta = now;
    camp.productos = camp.vistos;
    // Lo que ya no aparece en la campaña se oculta (la oferta terminó).
    for (const p of promos) if (p.campana === camp.id && (p.vistoEn || 0) < camp.inicioVuelta) p.activo = false;
  }
  camp.error = null;
  await setPromos(env, promos);
  return { ok: true, pagina: camp.pagina, productos: items.length, nuevos, terminado };
}

// Para el cron: avanza la campaña que hace más que no se actualiza (o la que quedó a medias).
async function syncNextCampaign(env) {
  const camps = await getCampaigns(env);
  if (!camps.length) return;
  const camp = camps.find(c => c.nextUrl) || camps.slice().sort((a, b) => (a.ultimaVuelta || 0) - (b.ultimaVuelta || 0))[0];
  await syncCampaignStep(env, camp);
  await setCampaigns(env, (await getCampaigns(env)).map(c => (c.id === camp.id ? camp : c)));
}

// ---------- comparador de precios en vivo ----------

const VTEX_STORES = [
  { key: 'fravega', nombre: 'Frávega', host: 'https://www.fravega.com' },
  { key: 'cetrogar', nombre: 'Cetrogar', host: 'https://www.cetrogar.com.ar' },
  { key: 'oncity', nombre: 'OnCity', host: 'https://www.oncity.com' }
];
// Tiendas extra solo para el comparador en vivo (no se usan en alertas ni en el chequeo de precios,
// así no se pasa del límite de pedidos por ejecución del plan gratis). Piden menos resultados para no gastar CPU.
const COMPARE_EXTRA = [
  { key: 'carrefour', nombre: 'Carrefour', host: 'https://www.carrefour.com.ar', n: 12 },
  { key: 'jumbo', nombre: 'Jumbo', host: 'https://www.jumbo.com.ar', n: 12 },
  { key: 'dia', nombre: 'Día', host: 'https://diaonline.supermercadosdia.com.ar', n: 12 },
  { key: 'easy', nombre: 'Easy', host: 'https://www.easy.com.ar', n: 12 },
  { key: 'naldo', nombre: 'Naldo', host: 'https://www.naldo.com.ar', n: 12 },
  { key: 'motorola', nombre: 'Motorola', host: 'https://www.motorola.com.ar', n: 12 },
  { key: 'whirlpool', nombre: 'Whirlpool', host: 'https://www.whirlpool.com.ar', n: 12 },
  { key: 'electrolux', nombre: 'Electrolux', host: 'https://www.tienda.electrolux.com.ar', n: 12 },
  { key: 'farmacity', nombre: 'Farmacity', host: 'https://www.farmacity.com', n: 12 }
];
const ACCESORIOS = ['funda', 'cable', 'protector', 'vidrio', 'templado', 'cargador', 'case', 'soporte', 'film', 'repuesto', 'adaptador', 'correa', 'malla', 'estuche', 'lamina', 'mica', 'carcasa', 'replica', 'compatible', 'estilo', 'tipo', 'skin', 'sticker', 'molde', 'papel', 'bandeja', 'rejilla', 'accesorio', 'accesorios', 'kit', 'repuestos'];

function relevant(items, q) {
  const toks = normText(q).split(' ').filter(t => t.length >= 2);
  const acc = ACCESORIOS.filter(a => !toks.includes(a));
  return items.filter(it => {
    const t = ' ' + normText(it.titulo) + ' ';
    if (!toks.every(k => t.includes(k))) return false;
    const first = t.indexOf(' ' + toks[0]), para = t.indexOf(' para ');
    if (para >= 0 && para < first) return false;
    return !acc.some(a => t.includes(' ' + a + ' ') || t.includes(' ' + a + 's '));
  }).sort((a, b) => a.precio - b.precio).slice(0, 4);
}
function withTimeout(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('tardó demasiado')), ms))]); }

async function searchVtex(st, q) {
  const u = st.host + '/api/catalog_system/pub/products/search?ft=' + encodeURIComponent(q) + '&_from=0&_to=' + ((st.n || 30) - 1);
  const r = await fetch(u, { headers: { accept: 'application/json', 'user-agent': BROWSER_HEADERS['user-agent'] } });
  if (!r.ok && r.status !== 206) throw new Error('respondió ' + r.status);
  const d = await r.json();
  const out = [];
  for (const p of d || []) {
    const it = (p.items || [])[0]; if (!it) continue;
    const sellers = (it.sellers || []).map(s => s.commertialOffer).filter(o => o && o.AvailableQuantity > 0 && o.Price > 0);
    if (!sellers.length) continue;
    const o = sellers.sort((a, b) => a.Price - b.Price)[0];
    out.push({ titulo: String(p.productName || '').slice(0, 140), precio: Math.round(o.Price), precioAntes: o.ListPrice > o.Price ? Math.round(o.ListPrice) : 0,
      imagen: ((it.images || [])[0] || {}).imageUrl || '', link: p.link || (st.host + '/' + p.linkText + '/p') });
  }
  return out;
}
async function searchML(q, env) {
  const site = await getSite(env);
  // 1) API oficial con la cuenta conectada (lo más confiable desde Cloudflare)
  try {
    const token = await getToken(env);
    if (token) {
      const r = await fetch(ML_API + '/sites/MLA/search?limit=30&q=' + encodeURIComponent(q), { headers: { authorization: 'Bearer ' + token, accept: 'application/json' } });
      if (r.ok) {
        const d = await r.json();
        const out = (d.results || []).filter(x => x.price > 0).map(x => ({
          titulo: String(x.title || '').slice(0, 140), precio: Math.round(x.price), precioAntes: x.original_price > x.price ? Math.round(x.original_price) : 0,
          imagen: String(x.thumbnail || '').replace(/^http:/, 'https:').replace(/-I\.(jpg|webp)$/, '-O.$1'), link: affiliateLink(x.permalink, site)
        }));
        if (out.length) return out;
      }
    }
  } catch (e) {}
  // 2) Página de resultados
  const slug = normText(q).replace(/\s+/g, '-');
  const r = await fetch('https://listado.mercadolibre.com.ar/' + encodeURIComponent(slug) + '_NoIndex_True', { headers: BROWSER_HEADERS });
  if (!r.ok) throw new Error('respondió ' + r.status);
  return parseListing(await r.text()).map(x => ({ titulo: x.titulo, precio: x.precio, precioAntes: x.precioAntes, imagen: x.imagen, link: affiliateLink(x.url, site) }));
}

async function comparar(url, env, ctx) {
  const q = str(url.searchParams.get('q'), 80);
  if (normText(q).length < 3) return json({ q, tiendas: [] });
  const cacheKey = new Request('https://cache.oferton/comparar-v3?q=' + encodeURIComponent(normText(q)));
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const jobs = [{ key: 'ml', nombre: 'Mercado Libre', run: () => searchML(q, env) }].concat(VTEX_STORES.concat(COMPARE_EXTRA).map(st => ({ key: st.key, nombre: st.nombre, run: () => searchVtex(st, q) })));
  const res = await Promise.all(jobs.map(async j => {
    try { return { tienda: j.key, nombre: j.nombre, items: relevant(await withTimeout(j.run(), 6000), q) }; }
    catch (e) { return { tienda: j.key, nombre: j.nombre, items: [], error: String((e && e.message) || e).slice(0, 80) }; }
  }));
  const resp = new Response(JSON.stringify({ q, consultado: Date.now(), tiendas: res }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=1800' }
  });
  ctx.waitUntil(cache.put(cacheKey, resp.clone()));
  return resp;
}

// Proxy de imágenes de productos (solo tiendas conocidas) para poder armar videos en el navegador.
const IMG_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(kwcdn\.com|mlstatic\.com|vteximg\.com\.br|vtexassets\.com)\//i;
async function imgProxy(url) {
  const u = url.searchParams.get('u') || '';
  if (!IMG_HOSTS.test(u)) return new Response('Imagen no permitida', { status: 400 });
  const r = await fetch(u, { headers: { 'user-agent': BROWSER_HEADERS['user-agent'], accept: 'image/avif,image/webp,image/*' } });
  if (!r.ok) return new Response('No se pudo traer la imagen', { status: 502 });
  const type = r.headers.get('content-type') || 'image/jpeg';
  if (!/^image\//.test(type)) return new Response('No es una imagen', { status: 415 });
  return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400' } });
}

// ---------- Historial de precios, Club Ofertón, cupones y ofertas relámpago ----------
// Usa la base D1 "oferton-db" (binding DB). Si el binding no está, todo esto se apaga sin romper el sitio.
const CLUB_LEVELS = [{ n: 'Bronce', min: 0, mult: 1 }, { n: 'Plata', min: 300, mult: 2 }, { n: 'Oro', min: 1000, mult: 3 }];
const PTS = { dia: 5, racha: 25, bienvenida: 20, invitado: 20, referido: 50, visita: 2, visitaTope: 20, push: 30 };
const PTS_POR_CHANCE = 50;
const RELAMPAGO_HORAS = 6;
const CUPON_TIENDAS = { todas: 'Todas las tiendas', ml: 'Mercado Libre', temu: 'Temu', fravega: 'Frávega', cetrogar: 'Cetrogar', oncity: 'OnCity', amazon: 'Amazon', ali: 'AliExpress', carrefour: 'Carrefour', dia: 'Día', otra: 'Otra tienda' };
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const DEFAULT_CUPONES = [{ id: 'temu-ref', tipo: 'cupon', tienda: 'temu', titulo: 'Código de bienvenida de Temu', codigo: 'alv492681', detalle: 'Si es tu primera compra en Temu, registrate con este código para acceder a los beneficios para usuarios nuevos.', link: 'https://temu.to/k/gvaqu19bqgq', dias: [], vence: '' }];

function arNow(t) { return new Date((t || Date.now()) - 3 * 3600e3); }
function arDay(t) { return arNow(t).toISOString().slice(0, 10); }
function arDow(t) { return arNow(t).getUTCDay(); }
function dayStartTs(t) { const d = arNow(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + 3 * 3600e3; }
function monthStartTs(t) { const d = arNow(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + 3 * 3600e3; }
function monthName(t) { return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', month: 'long', year: 'numeric' }).format(new Date(t || Date.now())); }
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
function randStr(n, abc) { const a = crypto.getRandomValues(new Uint8Array(n)); return [...a].map(x => abc[x % abc.length]).join(''); }
function isFlash(p, now) { return (p.relampagoHasta || 0) > (now || Date.now()); }
function storeKey(p) {
  const l = p.link || '';
  if (/temu\./i.test(l)) return 'temu';
  if (/cetrogar\.com/i.test(l)) return 'cetrogar';
  if (/oncity\.com/i.test(l)) return 'oncity';
  if (/fravega\.com/i.test(l)) return 'fravega';
  if (/meli\.la|mercadolibre\./i.test(l)) return 'ml';
  return p.tienda || 'otra';
}
function levelOf(points) {
  let lv = CLUB_LEVELS[0];
  for (const l of CLUB_LEVELS) if (points >= l.min) lv = l;
  const next = CLUB_LEVELS[CLUB_LEVELS.indexOf(lv) + 1] || null;
  return { ...lv, next: next ? { n: next.n, min: next.min } : null };
}

// ----- Historial de precios -----
async function snapshotPrices(env) {
  if (!env.DB) return 0;
  const day = arDay();
  const ps = (await getPromos(env)).filter(p => p.id && p.precio > 0);
  const st = [];
  for (let i = 0; i < ps.length; i += 24) {
    const ch = ps.slice(i, i + 24);
    st.push(env.DB.prepare('INSERT INTO prices (pid, day, precio, antes) VALUES ' + ch.map(() => '(?,?,?,?)').join(',') +
      ' ON CONFLICT (pid, day) DO UPDATE SET precio = MIN(precio, excluded.precio), antes = excluded.antes')
      .bind(...ch.flatMap(p => [p.id, day, p.precio, p.precioAntes || 0])));
  }
  for (let i = 0; i < st.length; i += 40) await env.DB.batch(st.slice(i, i + 40));
  // Marcas para las tarjetas de la home (se guardan en KV para no consultar la base en cada visita).
  const since = arDay(Date.now() - 30 * 864e5);
  const r = await env.DB.prepare('SELECT pid, MIN(precio) mn, MAX(precio) mx, COUNT(*) n FROM prices WHERE day >= ? GROUP BY pid').bind(since).all();
  const byId = new Map(ps.map(p => [p.id, p]));
  const min = [];
  for (const h of r.results || []) { const p = byId.get(h.pid); if (p && h.n >= 7 && p.precio <= h.mn && h.mx > h.mn) min.push(h.pid); }
  await env.PROMOS.put('histflags', JSON.stringify({ min, day, t: Date.now() }));
  if (new Date().getUTCHours() < 3) await env.DB.prepare('DELETE FROM prices WHERE day < ?').bind(arDay(Date.now() - 400 * 864e5)).run();
  return ps.length;
}

async function priceHistory(env, pid) {
  if (!env.DB) return [];
  const r = await env.DB.prepare('SELECT day, precio, antes FROM prices WHERE pid = ? AND day >= ? ORDER BY day').bind(pid, arDay(Date.now() - 90 * 864e5)).all();
  return r.results || [];
}

function priceVerdict(p, hist) {
  const last30 = hist.filter(h => h.day >= arDay(Date.now() - 30 * 864e5));
  const pr = last30.map(h => h.precio).concat([p.precio]);
  const mn = Math.min(...pr), mx = Math.max(...pr);
  const out = { n: hist.length, mn, mx, desde: hist[0] ? hist[0].day : arDay() };
  if (last30.length < 7) { out.k = 'nuevo'; out.t = 'Empezamos a seguir este precio el ' + fmtDay(out.desde) + '. En unos días vas a ver si es el más bajo.'; }
  else if (p.precio <= mn && mx > mn) { out.k = 'min'; out.t = 'Es el precio más bajo de los últimos 30 días.'; }
  else if (p.precio <= mn) { out.k = 'igual'; out.t = 'El precio se mantuvo estable en los últimos 30 días.'; }
  else if (p.precio <= mn * 1.05) { out.k = 'casi'; out.t = 'Está cerca del mínimo de 30 días (' + pesos(mn) + ').'; }
  else { out.k = 'alto'; out.t = 'Ojo: en los últimos 30 días estuvo a ' + pesos(mn) + '. Si no te apura, activá un aviso.'; }
  if (p.precioAntes > p.precio && last30.length >= 14 && p.precioAntes > mx * 1.15) {
    out.dudoso = 'El precio “antes” de ' + pesos(p.precioAntes) + ' no lo vimos en los últimos 30 días: el descuento real es menor al que anuncia la tienda.';
  }
  return out;
}
function fmtDay(d) { const [y, m, dd] = String(d).split('-'); return Number(dd) + '/' + Number(m); }

function historyChart(hist, p) {
  const pts = hist.map(h => ({ d: h.day, v: h.precio }));
  const today = arDay();
  if (!pts.length || pts[pts.length - 1].d !== today) pts.push({ d: today, v: p.precio });
  if (pts.length < 2) return '';
  const W = 640, H = 230, L = 8, R = 8, T = 30, B = 32;
  const vs = pts.map(x => x.v), mn = Math.min(...vs), mx = Math.max(...vs), span = (mx - mn) || mx * 0.1 || 1;
  const t0 = Date.parse(pts[0].d), t1 = Date.parse(pts[pts.length - 1].d), ts = (t1 - t0) || 1;
  const X = d => L + (Date.parse(d) - t0) / ts * (W - L - R), Y = v => T + (1 - (v - (mn - span * 0.1)) / (span * 1.2)) * (H - T - B);
  let path = '';
  pts.forEach((x, i) => { path += (i ? ' H' + X(x.d).toFixed(1) + ' V' : 'M' + X(x.d).toFixed(1) + ' ') + Y(x.v).toFixed(1); });
  const area = path + ' V' + (H - B) + ' H' + L + ' Z';
  const iMin = vs.indexOf(mn);
  return '<figure class="hchart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Evolución del precio: mínimo ' + pesos(mn) + ', máximo ' + pesos(mx) + '">' +
    '<path d="' + area + '" class="ha"/><path d="' + path + '" class="hl"/>' +
    '<circle cx="' + X(pts[iMin].d).toFixed(1) + '" cy="' + Y(mn).toFixed(1) + '" r="5" class="hm"/>' +
    '<circle cx="' + X(pts[pts.length - 1].d).toFixed(1) + '" cy="' + Y(p.precio).toFixed(1) + '" r="5" class="hn"/>' +
    '<text x="' + L + '" y="' + (H - 6) + '" class="ht">' + fmtDay(pts[0].d) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" class="ht" text-anchor="end">Hoy</text>' +
    '<text x="' + L + '" y="18" class="ht">Máx. ' + pesos(mx) + ' · Mín. ' + pesos(mn) + '</text></svg></figure>';
}

function historyBox(p, hist) {
  const v = priceVerdict(p, hist);
  const icon = { min: '🟢', igual: '🟢', casi: '🟡', alto: '🟠', nuevo: '📈' }[v.k];
  return '<section class="hbox hbox-' + v.k + '" aria-labelledby="hbox-t"><h2 id="hbox-t">¿Es oferta de verdad?</h2>' +
    '<p class="hverd">' + icon + ' ' + escHtml(v.t) + '</p>' + (v.dudoso ? '<p class="hwarn">⚠️ ' + escHtml(v.dudoso) + '</p>' : '') +
    historyChart(hist, p) + '<p class="meta-s">Registramos el precio de este producto todos los días. Historial de los últimos 90 días.</p></section>';
}

// Refresco de precios de Frávega, Cetrogar y OnCity con su API pública (pocas por pasada por el límite del plan gratis).
async function refreshVtex(env, limit) {
  const promos = await getPromos(env);
  const targets = promos.filter(p => VTEX_STORES.some(s => (p.link || '').startsWith(s.host)) && !p.precioManual)
    .sort((a, b) => (a.actualizado || 0) - (b.actualizado || 0)).slice(0, limit);
  const updates = new Map();
  for (const p of targets) {
    const st = VTEX_STORES.find(s => p.link.startsWith(s.host));
    try {
      const path = new URL(p.link).pathname.replace(/\/$/, '');
      const items = await withTimeout(searchVtex(st, normText(p.titulo).split(' ').slice(0, 7).join(' ')), 6000);
      const it = items.find(x => { try { return new URL(x.link, st.host).pathname.replace(/\/$/, '') === path; } catch (e) { return false; } });
      updates.set(p.id, it ? { precio: it.precio, precioAntes: it.precioAntes > it.precio ? it.precioAntes : 0, activo: true, actualizado: Date.now() } : { actualizado: Date.now() });
    } catch (e) { updates.set(p.id, { actualizado: Date.now() }); }
  }
  if (!updates.size) return 0;
  const fresh = await getPromos(env);
  await setPromos(env, fresh.map(p => (updates.has(p.id) ? { ...p, ...updates.get(p.id) } : p)));
  return [...updates.values()].filter(u => u.precio).length;
}

// ----- Club Ofertón -----
async function clubSettings(env) { return { premio: '', contacto: '', ganador: null, ...((await env.PROMOS.get('club', 'json')) || {}) }; }
async function memberByToken(env, t) {
  if (!t || typeof t !== 'string' || t.length < 10) return null;
  return env.DB.prepare('SELECT * FROM members WHERE th = ?').bind(await sha(t.replace(/[\s-]/g, '').toUpperCase())).first();
}
async function award(env, mid, kind, pts, k) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO events (mid, kind, pts, k, ts) VALUES (?,?,?,?,?)').bind(mid, kind, pts, k, Date.now()).run();
  if (!r.meta || !r.meta.changes) return false;
  await env.DB.prepare('UPDATE members SET points = points + ? WHERE id = ?').bind(pts, mid).run();
  return true;
}
async function checkin(env, m) {
  const day = arDay();
  if (m.last_day === day) return [];
  const streak = m.last_day === arDay(Date.now() - 864e5) ? (m.streak || 0) + 1 : 1;
  const days = (m.days || 0) + 1;
  await env.DB.prepare('UPDATE members SET last_day = ?, streak = ?, days = ? WHERE id = ?').bind(day, streak, days, m.id).run();
  const got = [];
  if (await award(env, m.id, 'dia', PTS.dia, 'dia:' + m.id + ':' + day)) got.push('+' + PTS.dia + ' por entrar hoy');
  if (streak % 7 === 0 && await award(env, m.id, 'racha', PTS.racha, 'racha:' + m.id + ':' + day)) got.push('+' + PTS.racha + ' por ' + streak + ' días seguidos');
  // El que te invitó cobra cuando entraste 3 días distintos (así no se premian cuentas truchas).
  if (m.ref_by && !m.ref_paid && days >= 3) {
    await env.DB.prepare('UPDATE members SET ref_paid = 1 WHERE id = ?').bind(m.id).run();
    await award(env, m.ref_by, 'referido', PTS.referido, 'ref:' + m.id);
  }
  return got;
}
async function memberData(env, id, got) {
  const m = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
  const ms = monthStartTs();
  const [mp, refs, evs] = await Promise.all([
    env.DB.prepare('SELECT COALESCE(SUM(pts),0) s FROM events WHERE mid = ? AND ts >= ?').bind(id, ms).first(),
    env.DB.prepare('SELECT COUNT(*) c, COALESCE(SUM(ref_paid),0) ok FROM members WHERE ref_by = ?').bind(id).first(),
    env.DB.prepare('SELECT kind, pts, ts FROM events WHERE mid = ? ORDER BY ts DESC LIMIT 12').bind(id).all()
  ]);
  const lv = levelOf(m.points);
  const cfg = await clubSettings(env);
  const now = Date.now();
  const rel = (await getPromos(env)).filter(p => isFlash(p, now) && p.publicado !== false && p.activo !== false && p.precio > 0)
    .map(p => ({ id: p.id, tienda: storeKey(p), titulo: p.titulo, link: p.link, precio: p.precio, precioAntes: p.precioAntes, imagen: p.imagen, hasta: p.relampagoHasta }));
  return {
    code: m.code, name: m.name, points: m.points, streak: m.streak, days: m.days,
    nivel: lv.n, mult: lv.mult, proximo: lv.next, mes: mp.s, chances: Math.floor(mp.s / PTS_POR_CHANCE) * lv.mult,
    invitados: refs.c, invitadosOk: refs.ok, actividad: evs.results || [], got: got || [],
    link: siteUrl(env) + '/?ref=' + m.code, premio: cfg.premio, contacto: cfg.contacto,
    ganador: cfg.ganador ? { code: cfg.ganador.code, name: cfg.ganador.name, mes: cfg.ganador.mes, vos: cfg.ganador.code === m.code } : null,
    relampago: rel
  };
}

async function clubApi(req, url, env) {
  if (!env.DB) return json({ error: 'El Club Ofertón se está activando. Probá en un rato.' }, 503);
  const path = url.pathname;
  const b = await req.json().catch(() => ({}));
  const iph = (await sha('ofip:' + (req.headers.get('cf-connecting-ip') || ''))).slice(0, 16);

  if (path === '/club/join') {
    const n = await env.DB.prepare('SELECT COUNT(*) c FROM members WHERE iph = ? AND created > ?').bind(iph, Date.now() - 864e5).first();
    if (n.c >= 3) return json({ error: 'Ya se crearon varias cuentas desde esta conexión hoy. Probá mañana.' }, 429);
    const token = randStr(16, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');
    let code = '';
    for (let i = 0; i < 6 && !code; i++) {
      const c = randStr(6, 'ABCDEFGHJKMNPQRSTUVWXYZ23456789');
      if (!(await env.DB.prepare('SELECT 1 FROM members WHERE code = ?').bind(c).first())) code = c;
    }
    let ref = null;
    if (b.ref) {
      const r = await env.DB.prepare('SELECT id, iph FROM members WHERE code = ?').bind(str(b.ref, 12).toUpperCase()).first();
      if (r && r.iph !== iph) ref = r.id;
    }
    const id = newId();
    await env.DB.prepare('INSERT INTO members (id, code, th, name, points, ref_by, iph, created) VALUES (?,?,?,?,0,?,?,?)')
      .bind(id, code, await sha(token), str(b.name, 24) || 'Miembro', ref, iph, Date.now()).run();
    const got = ['+' + PTS.bienvenida + ' de bienvenida'];
    await award(env, id, 'bienvenida', PTS.bienvenida, 'bienv:' + id);
    if (ref && await award(env, id, 'invitado', PTS.invitado, 'inv:' + id)) got.push('+' + PTS.invitado + ' porque te invitó un amigo');
    const m = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
    got.push(...await checkin(env, m));
    return json({ token: token.replace(/(.{4})(?=.)/g, '$1-'), ...(await memberData(env, id, got)) });
  }

  if (path === '/club/visit') {
    const owner = b.ref ? await env.DB.prepare('SELECT id, iph FROM members WHERE code = ?').bind(str(b.ref, 12).toUpperCase()).first() : null;
    if (!owner || owner.iph === iph) return json({ ok: true });
    const me = await memberByToken(env, b.t);
    if (me && me.id === owner.id) return json({ ok: true });
    const hoy = await env.DB.prepare("SELECT COALESCE(SUM(pts),0) s FROM events WHERE mid = ? AND kind = 'visita' AND ts >= ?").bind(owner.id, dayStartTs()).first();
    if (hoy.s < PTS.visitaTope) await award(env, owner.id, 'visita', PTS.visita, 'vis:' + owner.id + ':' + iph + ':' + arDay());
    return json({ ok: true });
  }

  const m = await memberByToken(env, b.t);
  if (!m) return json({ error: 'No encontramos tu cuenta. Revisá el código de acceso.' }, 401);
  if (path === '/club/me') { const got = await checkin(env, m); return json(await memberData(env, m.id, got)); }
  if (path === '/club/push') { const ok = await award(env, m.id, 'push', PTS.push, 'push:' + m.id); return json({ ok, ...(await memberData(env, m.id, ok ? ['+' + PTS.push + ' por activar los avisos'] : [])) }); }
  if (path === '/club/name') { await env.DB.prepare('UPDATE members SET name = ? WHERE id = ?').bind(str(b.name, 24) || 'Miembro', m.id).run(); return json(await memberData(env, m.id)); }
  return json({ error: 'No encontrado' }, 404);
}

// ----- Cupones y promos bancarias -----
async function getCupones(env) { const c = await env.PROMOS.get('cupones', 'json'); return Array.isArray(c) ? c : DEFAULT_CUPONES; }
function cuponVigente(c, now) { return !(c.vence && c.vence < arDay(now)); }
function cuponHoy(c, now) { return cuponVigente(c, now) && (!c.dias || !c.dias.length || c.dias.includes(arDow(now))); }
function cuponCard(c) {
  const dias = c.dias && c.dias.length ? (c.dias.length === 7 ? 'Todos los días' : c.dias.map(d => DIAS[d]).join(', ')) : 'Todos los días';
  return '<article class="cup' + (c.tipo === 'banco' ? ' banco' : '') + '"><div class="cup-h"><span class="cup-t">' + (c.tipo === 'banco' ? '🏦 Promo bancaria' : '🎁 Cupón') + '</span><span class="cup-s">' + escHtml(CUPON_TIENDAS[c.tienda] || 'Tienda') + '</span></div>' +
    '<h3>' + escHtml(c.titulo) + '</h3>' + (c.detalle ? '<p>' + escHtml(c.detalle) + '</p>' : '') +
    '<p class="cup-m">' + escHtml(dias) + (c.vence ? ' · Vence el ' + fmtDay(c.vence) : '') + '</p>' +
    '<div class="cup-a">' + (c.codigo ? '<button class="cup-c" type="button" data-copy="' + escHtml(c.codigo) + '">' + escHtml(c.codigo) + ' <small>Copiar</small></button>' : '') +
    (c.link ? '<a class="cup-l" href="' + escHtml(c.link) + '" target="_blank" rel="sponsored nofollow noopener">Ir a la tienda →</a>' : '') + '</div></article>';
}
function cuponesForStore(list, key, now) { return list.filter(c => cuponHoy(c, now) && (c.tienda === 'todas' || c.tienda === key)); }

async function cuponesPage(env) {
  const site = await getSite(env);
  const now = Date.now();
  const all = (await getCupones(env)).filter(c => cuponVigente(c, now));
  const hoy = all.filter(c => cuponHoy(c, now)), otros = all.filter(c => !cuponHoy(c, now));
  const body = '<h1 class="seo-h1">Cupones y promos bancarias de hoy</h1><p class="intro">Códigos de descuento y promociones con bancos y billeteras para pagar menos en las tiendas online de Argentina. Hoy es ' + DIAS[arDow(now)].toLowerCase() + '. Confirmá las condiciones en la tienda antes de pagar.</p>' +
    '<h2>Para usar hoy</h2>' + (hoy.length ? '<div class="cupgrid">' + hoy.map(cuponCard).join('') + '</div>' : '<p class="intro">Hoy no hay cupones cargados. Volvé mañana.</p>') +
    (otros.length ? '<h2>Otros días de la semana</h2><div class="cupgrid">' + otros.map(cuponCard).join('') + '</div>' : '') +
    '<div class="clubcta"><div><b>⭐ Club Ofertón</b><p>Sumá puntos, accedé a ofertas relámpago antes que nadie y participá de sorteos.</p></div><a class="cta" href="/club">Unirme gratis →</a></div>';
  return html(seoLayout(site, { env, path: '/cupones', title: 'Cupones de descuento y promos bancarias de hoy | ' + site.nombre, desc: 'Cupones, códigos de descuento y promociones bancarias del día para Mercado Libre, Temu, Frávega y más tiendas de Argentina.', body, crumbs: '<a href="/">Inicio</a> › Cupones' }), 200, { 'cache-control': 'public, max-age=300' });
}

async function clubPage(env) {
  const site = await getSite(env);
  const cfg = await clubSettings(env);
  const body = '<section class="club" id="club"><div class="club-hero"><span class="kicker">Club Ofertón · gratis</span><h1>Sumá puntos y ganá premios</h1>' +
    '<p>Entrá todos los días, invitá a tus amigos y compartí ofertas. Con tus puntos subís de nivel, ves las ofertas relámpago antes que nadie y participás del sorteo del mes.</p></div>' +
    '<div id="club-app"><p class="intro">Cargando…</p></div>' +
    '<h2>Cómo sumar puntos</h2><div class="ways">' +
      '<div><b>+' + PTS.dia + '</b><span>Por entrar cada día</span></div>' +
      '<div><b>+' + PTS.racha + '</b><span>Cada 7 días seguidos</span></div>' +
      '<div><b>+' + PTS.referido + '</b><span>Por cada amigo que se une y entra 3 días</span></div>' +
      '<div><b>+' + PTS.visita + '</b><span>Por cada persona que abre una oferta que compartiste (hasta ' + PTS.visitaTope + ' por día)</span></div>' +
      '<div><b>+' + PTS.push + '</b><span>Por activar los avisos de ofertas</span></div>' +
      '<div><b>+' + PTS.bienvenida + '</b><span>De regalo al unirte</span></div></div>' +
    '<h2>Niveles</h2><div class="levels">' +
      '<div><b>🥉 Bronce</b><span>Desde 0 puntos</span><p>Ofertas relámpago 6 horas antes que el resto y 1 chance en el sorteo por cada ' + PTS_POR_CHANCE + ' puntos del mes.</p></div>' +
      '<div><b>🥈 Plata</b><span>Desde 300 puntos</span><p>Todo lo de Bronce y el doble de chances en el sorteo.</p></div>' +
      '<div><b>🥇 Oro</b><span>Desde 1000 puntos</span><p>Todo lo de Plata y el triple de chances en el sorteo.</p></div></div>' +
    '<h2>Sorteo del mes</h2><p class="intro">' + (cfg.premio ? 'Este mes sorteamos: <b>' + escHtml(cfg.premio) + '</b>. ' : 'Pronto vamos a anunciar el premio de este mes. ') +
      'Participás con los puntos que sumás en el mes, sin obligación de compra. <a href="/club/bases" style="color:var(--link);font-weight:700">Bases y condiciones</a>.</p>' +
    (cfg.ganador ? '<p class="intro">Ganador de ' + escHtml(cfg.ganador.mes) + ': <b>' + escHtml(cfg.ganador.name) + '</b> (código ' + escHtml(cfg.ganador.code) + ').</p>' : '') +
    '<p class="meta-s">No te pedimos email, teléfono ni datos personales. Tu cuenta vive en este dispositivo; guardá tu código de acceso para entrar desde otro.</p></section>';
  return html(seoLayout(site, { env, path: '/club', title: 'Club Ofertón: sumá puntos y ganá premios | ' + site.nombre, desc: 'Unite gratis al Club Ofertón: puntos por entrar e invitar amigos, ofertas relámpago antes que nadie y sorteos todos los meses.', body, crumbs: '<a href="/">Inicio</a> › Club', script: CLUB_PAGE_JS }), 200, { 'cache-control': 'public, max-age=120' });
}

async function basesPage(env) {
  const site = await getSite(env);
  const cfg = await clubSettings(env);
  const n = escHtml(site.nombre);
  const items = [
    'Organiza: ' + n + ' (' + escHtml(siteUrl(env)) + ').',
    'Participación gratuita y sin obligación de compra. Pueden participar personas mayores de 18 años con residencia en la República Argentina que tengan una cuenta del Club ' + n + '.',
    'Premio del mes: ' + (cfg.premio ? escHtml(cfg.premio) : 'se publica en la página del Club al comienzo de cada mes') + '. El premio no es canjeable por dinero.',
    'Chances: cada ' + PTS_POR_CHANCE + ' puntos sumados durante el mes calendario dan 1 chance (2 en nivel Plata y 3 en nivel Oro). Los puntos se obtienen solo con las acciones descriptas en la página del Club.',
    'El sorteo se hace al terminar cada mes, al azar y en proporción a las chances de cada cuenta. El código de la cuenta ganadora se publica en la página del Club.',
    'La persona ganadora tiene 30 días desde la publicación para reclamar el premio' + (cfg.contacto ? ' escribiendo a ' + escHtml(cfg.contacto) : ' por los canales de contacto de ' + n) + ', con su código de acceso y un documento que acredite su identidad y edad. Si no lo reclama, el premio queda desierto.',
    'Se descalifican las cuentas creadas en forma masiva, las autoinvitaciones y cualquier intento de sumar puntos de forma fraudulenta.',
    n + ' puede modificar estas bases avisando en esta página. Participar implica aceptar estas bases.'
  ];
  const body = '<h1 class="seo-h1">Bases y condiciones del sorteo del Club</h1><ol class="bases">' + items.map(t => '<li>' + t + '</li>').join('') + '</ol>';
  return html(seoLayout(site, { env, path: '/club/bases', title: 'Bases y condiciones del Club | ' + site.nombre, desc: 'Bases y condiciones del sorteo mensual del Club ' + site.nombre + '.', body, crumbs: '<a href="/">Inicio</a> › <a href="/club">Club</a> › Bases' }), 200);
}

async function clubRoute(req, url, env) {
  const path = url.pathname;
  if (req.method === 'GET' && path === '/club') return clubPage(env);
  if (req.method === 'GET' && path === '/club/bases') return basesPage(env);
  if (req.method === 'GET' && path === '/cupones') return cuponesPage(env);
  if (req.method === 'POST' && path.startsWith('/club/')) return clubApi(req, url, env);
  return null;
}

// ----- Panel: Club, cupones y relámpago -----
async function clubAdmin(req, url, env) {
  const path = url.pathname, method = req.method;
  if (method === 'GET' && path === '/api/club') {
    const cfg = await clubSettings(env);
    if (!env.DB) return json({ cfg, db: false, cupones: await getCupones(env) });
    const ms = monthStartTs();
    const [tot, hoy, top] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) c FROM members').first(),
      env.DB.prepare('SELECT COUNT(*) c FROM members WHERE last_day = ?').bind(arDay()).first(),
      env.DB.prepare('SELECT m.code, m.name, m.points, COALESCE(SUM(e.pts),0) mes FROM events e JOIN members m ON m.id = e.mid WHERE e.ts >= ? GROUP BY e.mid ORDER BY mes DESC LIMIT 10').bind(ms).all()
    ]);
    const hist = await env.DB.prepare('SELECT COUNT(DISTINCT pid) p, COUNT(DISTINCT day) d FROM prices').first();
    return json({ cfg, db: true, miembros: tot.c, activosHoy: hoy.c, top: top.results || [], historial: hist, cupones: await getCupones(env) });
  }
  if (method === 'POST' && path === '/api/club') {
    const b = await req.json();
    const cfg = await clubSettings(env);
    cfg.premio = str(b.premio, 120); cfg.contacto = str(b.contacto, 120);
    await env.PROMOS.put('club', JSON.stringify(cfg));
    return json({ ok: true, cfg });
  }
  if (method === 'POST' && path === '/api/club/sortear') {
    if (!env.DB) return json({ error: 'Falta conectar la base de datos (binding DB).' }, 400);
    const b = await req.json().catch(() => ({}));
    // Por defecto sortea el mes anterior (el sorteo se hace cuando terminó el mes).
    const actual = b.mes === 'actual';
    const desde = actual ? monthStartTs() : monthStartTs(monthStartTs() - 864e5), hasta = actual ? Date.now() : monthStartTs();
    const r = await env.DB.prepare('SELECT m.id, m.code, m.name, m.points, SUM(e.pts) mes FROM events e JOIN members m ON m.id = e.mid WHERE e.ts >= ? AND e.ts < ? GROUP BY e.mid').bind(desde, hasta).all();
    const pool = (r.results || []).map(x => ({ ...x, ch: Math.floor(x.mes / PTS_POR_CHANCE) * levelOf(x.points).mult })).filter(x => x.ch > 0);
    const total = pool.reduce((s, x) => s + x.ch, 0);
    if (!total) return json({ error: 'Todavía nadie tiene chances en ese mes.' }, 400);
    let k = crypto.getRandomValues(new Uint32Array(1))[0] % total, win = pool[0];
    for (const x of pool) { if (k < x.ch) { win = x; break; } k -= x.ch; }
    const cfg = await clubSettings(env);
    cfg.ganador = { code: win.code, name: win.name, mes: monthName(desde + 864e5), chances: win.ch, total, participantes: pool.length, ts: Date.now() };
    await env.PROMOS.put('club', JSON.stringify(cfg));
    return json({ ok: true, ganador: cfg.ganador });
  }
  if (method === 'POST' && path === '/api/cupones') {
    const b = await req.json();
    const list = await getCupones(env);
    const c = {
      id: str(b.id, 20) || newId(), tipo: b.tipo === 'banco' ? 'banco' : 'cupon', tienda: CUPON_TIENDAS[b.tienda] ? b.tienda : 'todas',
      titulo: str(b.titulo, 90), codigo: str(b.codigo, 40), detalle: str(b.detalle, 240),
      link: /^https:\/\//i.test(b.link || '') ? str(b.link, 600) : '',
      dias: (Array.isArray(b.dias) ? b.dias : []).map(Number).filter(d => d >= 0 && d <= 6),
      vence: /^\d{4}-\d{2}-\d{2}$/.test(b.vence || '') ? b.vence : ''
    };
    if (!c.titulo) return json({ error: 'Poné un título.' }, 400);
    const i = list.findIndex(x => x.id === c.id);
    if (i >= 0) list[i] = c; else list.unshift(c);
    await env.PROMOS.put('cupones', JSON.stringify(list));
    return json({ ok: true, cupones: list });
  }
  if (method === 'DELETE' && path.startsWith('/api/cupones/')) {
    const id = decodeURIComponent(path.slice('/api/cupones/'.length));
    const list = (await getCupones(env)).filter(x => x.id !== id);
    await env.PROMOS.put('cupones', JSON.stringify(list));
    return json({ ok: true, cupones: list });
  }
  if (method === 'POST' && path === '/api/relampago') {
    const b = await req.json();
    const promos = await getPromos(env);
    const p = promos.find(x => x.id === b.id);
    if (!p) return json({ error: 'No encontré esa promo.' }, 404);
    const h = Math.max(0, Math.min(72, Number(b.horas)));
    p.relampagoHasta = h ? Date.now() + h * 3600e3 : 0;
    await setPromos(env, promos);
    return json({ ok: true, relampagoHasta: p.relampagoHasta });
  }
  return null;
}

const CLUB_CSS = String.raw`
.clubb{display:inline-flex;align-items:center;gap:6px;background:#FFD60A;color:#16173A;font-weight:800;font-size:.9rem;padding:9px 13px;border-radius:999px;box-shadow:0 2px 6px rgba(22,23,58,.18);text-decoration:none;white-space:nowrap}
.clubb:hover{filter:brightness(1.05)}
.hdr-act{display:flex;align-items:center;gap:8px}
.clubban{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin:22px 0 4px;padding:20px 22px;border-radius:18px;background:linear-gradient(120deg,#16173A,#3B1E7A 60%,#FF3D2E);color:#fff;box-shadow:var(--shadow)}
.clubban h2{margin:4px 0 6px;font-family:"Archivo",Impact,sans-serif;font-weight:900;font-size:1.45rem;line-height:1.15}
.clubban p{margin:0;opacity:.9;max-width:60ch}
.clubban .kicker,.club .kicker{display:inline-block;background:#FFD60A;color:#16173A;font-weight:800;font-size:.75rem;letter-spacing:.06em;text-transform:uppercase;padding:4px 10px;border-radius:6px}
.clubban .cta,.clubcta .cta{background:#FFD60A;color:#16173A;border:0;font-weight:800;padding:13px 20px;border-radius:12px;text-decoration:none;white-space:nowrap;display:inline-block}
.clubban .pts{font-family:"Archivo",Impact,sans-serif;font-weight:900;font-size:2rem;color:#FFD60A}
.cupgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.cup{background:var(--surface);border-radius:14px;box-shadow:var(--shadow);padding:16px;display:flex;flex-direction:column;gap:6px;border-top:5px solid #FF5A1F;min-width:0}
.cup.banco{border-top-color:#2E7DFF}
.cup-h{display:flex;justify-content:space-between;gap:8px;font-size:.8rem;font-weight:700;color:var(--muted)}
.cup h3{margin:2px 0;font-size:1.05rem;line-height:1.3}
.cup p{margin:0;font-size:.9rem;color:var(--muted)}
.cup .cup-m{font-size:.8rem}
.cup-a{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:8px}
.cup-c{border:2px dashed #FF5A1F;background:transparent;color:var(--ink);font:800 1rem "Figtree",sans-serif;padding:8px 12px;border-radius:10px;cursor:pointer;letter-spacing:.04em}
.cup-c small{font-weight:700;color:#FF5A1F;letter-spacing:0;margin-left:4px}
.cup-l{display:inline-block;background:var(--brand);color:#fff;font-weight:800;padding:10px 14px;border-radius:10px;text-decoration:none;font-size:.9rem}
.clubcta{display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;margin:26px 0 8px;padding:18px;border-radius:16px;background:var(--surface);box-shadow:var(--shadow)}
.clubcta p{margin:4px 0 0;color:var(--muted)}
.flashlock{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:18px;border-radius:14px;background:repeating-linear-gradient(135deg,var(--surface),var(--surface) 14px,rgba(255,214,10,.12) 14px,rgba(255,214,10,.12) 28px);box-shadow:var(--shadow);width:100%}
.flashlock b{font-size:1.05rem}
.flashlock p{margin:4px 0 0;color:var(--muted)}
.flashlock a{background:#FFD60A;color:#16173A;font-weight:800;padding:12px 18px;border-radius:12px;text-decoration:none;white-space:nowrap}
.fltime{display:inline-block;background:#16173A;color:#FFD60A;font-weight:800;font-size:.75rem;padding:3px 8px;border-radius:6px;margin-bottom:4px}
.hbadge{position:absolute;bottom:8px;left:8px;background:#00A650;color:#fff;font-weight:800;font-size:.72rem;padding:4px 8px;border-radius:6px}
.hbox{margin-top:22px;background:var(--surface);border-radius:18px;box-shadow:var(--shadow);padding:18px 20px;border-left:6px solid #7A8199}
.hbox h2{margin:0 0 8px!important;font-size:1.25rem!important}
.hbox-min,.hbox-igual{border-left-color:#00A650}.hbox-casi{border-left-color:#F2C200}.hbox-alto{border-left-color:#FF8A00}
.hverd{font-weight:700;font-size:1.05rem;margin:0 0 6px}
.hwarn{background:rgba(255,138,0,.12);border-radius:10px;padding:10px 12px;margin:8px 0;font-weight:600}
.hchart{margin:10px 0 4px}
.hchart svg{width:100%;height:auto;display:block}
.hchart .hl{fill:none;stroke:#FF3D2E;stroke-width:3;stroke-linejoin:round}
.hchart .ha{fill:rgba(255,61,46,.1)}
.hchart .hm{fill:#00A650}.hchart .hn{fill:#FF3D2E;stroke:#fff;stroke-width:2}
.hchart .ht{font:700 17px "Figtree",sans-serif;fill:var(--muted)}
.meta-s{font-size:.82rem;color:var(--muted);margin:6px 0 0}
.paytoday{margin-top:16px;padding:12px 14px;border-radius:12px;background:var(--bg);display:grid;gap:6px}
.paytoday b{font-size:.95rem}
.paytoday a{color:var(--link);font-weight:700}
.seo-h1{font-family:"Archivo",Impact,sans-serif;font-weight:900;font-size:1.8rem;margin:6px 0 8px;line-height:1.15}
.club-hero{background:linear-gradient(120deg,#16173A,#3B1E7A 60%,#FF3D2E);color:#fff;border-radius:18px;padding:24px 22px;box-shadow:var(--shadow)}
.club-hero h1{margin:8px 0;font-family:"Archivo",Impact,sans-serif;font-weight:900;font-size:2rem;line-height:1.1}
.club-hero p{margin:0;opacity:.92;max-width:62ch}
#club-app{margin:16px 0}
.cbox{background:var(--surface);border-radius:16px;box-shadow:var(--shadow);padding:18px;display:grid;gap:12px;margin-bottom:14px;min-width:0}
.cbox h3{margin:0;font-size:1.1rem}
.cbox input{font:500 1rem "Figtree",sans-serif;padding:12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink);width:100%;box-sizing:border-box}
.cbtn{border:0;background:var(--brand);color:#fff;font:800 1rem "Figtree",sans-serif;padding:13px 18px;border-radius:12px;cursor:pointer;text-decoration:none;text-align:center;display:inline-block}
.cbtn.sec{background:transparent;color:var(--link);padding:6px 0;font-weight:700;text-align:left}
.cbtn.wa{background:#25D366;color:#073B1C}
.cstats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.cstats div{background:var(--bg);border-radius:12px;padding:12px}
.cstats b{display:block;font-family:"Archivo",Impact,sans-serif;font-weight:900;font-size:1.7rem;color:var(--brand)}
.cstats span{font-size:.85rem;color:var(--muted)}
.cbar{height:12px;border-radius:99px;background:var(--bg);overflow:hidden}
.cbar i{display:block;height:100%;background:linear-gradient(90deg,#FF3D2E,#FFD60A)}
.crow{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.creflink{font:700 .95rem "Figtree",sans-serif;background:var(--bg);padding:10px 12px;border-radius:10px;word-break:break-all;flex:1 1 100%;min-width:0}
.cact{display:grid;gap:4px;font-size:.9rem}
.cact div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line);padding:6px 0}
.cact b{color:#00A650}
.cwin{background:#FFD60A;color:#16173A;border-radius:14px;padding:14px;font-weight:700}
.ways,.levels{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.ways div,.levels div{background:var(--surface);border-radius:14px;box-shadow:var(--shadow);padding:14px;display:grid;gap:4px}
.ways b{font-family:"Archivo",Impact,sans-serif;font-weight:900;font-size:1.6rem;color:var(--brand)}
.ways span,.levels span{color:var(--muted);font-size:.9rem}
.levels p{margin:4px 0 0;font-size:.92rem}
.bases{display:grid;gap:10px;max-width:80ch;line-height:1.55}
@media (max-width:680px){.clubb{padding:8px 11px;font-size:.82rem}.clubban{padding:16px}.clubban h2{font-size:1.2rem}.club-hero h1{font-size:1.6rem}.seo-h1{font-size:1.45rem}}
`;

// Script de la página /club
const CLUB_PAGE_JS = String.raw`
(function(){
  var el=document.getElementById('club-app');if(!el)return;
  function g(k){try{return localStorage.getItem(k)||''}catch(e){return ''}}
  function s(k,v){try{if(v)localStorage.setItem(k,v);else localStorage.removeItem(k)}catch(e){}}
  function esc(x){return String(x==null?'':x).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  var money=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0});
  var KIND={dia:'Entraste hoy',racha:'Racha de 7 días',bienvenida:'Bienvenida',invitado:'Te invitó un amigo',referido:'Se sumó un amigo',visita:'Alguien abrió tu oferta',push:'Activaste los avisos'};
  async function post(p,b){var r=await fetch(p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b||{})});var d=await r.json().catch(function(){return{}});if(!r.ok){var e=new Error(d.error||'No se pudo completar.');e.status=r.status;throw e}return d}
  function joinHtml(msg){
    var ref=g('ofref');
    return '<div class="cbox"><h3>Unite gratis</h3><p style="margin:0">Elegí un nombre para mostrar (puede ser un apodo). No te pedimos email ni teléfono.</p>'+(ref?'<p style="margin:0">🎉 Te invitó un amigo: sumás puntos extra al unirte.</p>':'')+
      '<input id="cj-n" maxlength="24" placeholder="Tu nombre o apodo"><button class="cbtn" id="cj">Unirme al Club</button><p class="err" style="margin:0;color:#FF3D2E">'+esc(msg||'')+'</p></div>'+
      '<div class="cbox"><h3>¿Ya tenés cuenta?</h3><p style="margin:0">Ingresá el código de acceso que guardaste.</p><input id="cl-t" placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off"><button class="cbtn sec" id="cl">Entrar con mi código</button></div>';
  }
  function meHtml(d){
    var lv=d.proximo?Math.min(100,Math.round(d.points/d.proximo.min*100)):100;
    var wa='https://wa.me/?text='+encodeURIComponent('Sumate gratis al Club Ofertón: comparás precios, encontrás las mejores ofertas y ganás premios '+d.link);
    return (d.got&&d.got.length?'<div class="cwin" style="background:#E9FFF1;color:#0B5A2E">✨ '+esc(d.got.join(' · '))+'</div>':'')+
      (d.ganador&&d.ganador.vos?'<div class="cwin">🏆 ¡Ganaste el sorteo de '+esc(d.ganador.mes)+'! '+(d.contacto?'Escribinos a '+esc(d.contacto):'Escribinos')+' con tu código de acceso para reclamar el premio.</div>':'')+
      '<div class="cbox"><h3>Hola, '+esc(d.name)+' 👋</h3><div class="cstats"><div><b>'+d.points+'</b><span>puntos</span></div><div><b>'+esc(d.nivel)+'</b><span>tu nivel</span></div><div><b>'+d.chances+'</b><span>chances en el sorteo de este mes</span></div><div><b>'+(d.streak||0)+'</b><span>días seguidos</span></div></div>'+
      (d.proximo?'<div><div class="cbar"><i style="width:'+lv+'%"></i></div><p class="meta-s">Te faltan '+(d.proximo.min-d.points)+' puntos para '+esc(d.proximo.n)+'.</p></div>':'<p class="meta-s">Llegaste al nivel más alto. ¡Bien ahí!</p>')+
      (d.premio?'<p style="margin:0">🎁 Sorteo de este mes: <b>'+esc(d.premio)+'</b></p>':'')+'</div>'+
      (d.relampago&&d.relampago.length?'<div class="cbox"><h3>⚡ Ofertas relámpago para vos</h3>'+d.relampago.map(function(p){var off=p.precioAntes>p.precio?Math.round((1-p.precio/p.precioAntes)*100):0;return '<div class="crow">'+(p.imagen?'<img src="'+esc(p.imagen)+'" alt="" width="64" height="64" style="object-fit:contain;background:#fff;border-radius:10px">':'')+'<div style="flex:1;min-width:0"><b>'+esc(p.titulo)+'</b><div>'+money.format(p.precio)+(off?' · '+off+'% OFF':'')+'</div></div><a class="cbtn" href="'+esc(p.link)+'" target="_blank" rel="sponsored nofollow noopener">Ver</a></div>'}).join('')+'</div>':'')+
      '<div class="cbox"><h3>Invitá amigos y sumá '+50+' puntos por cada uno</h3><p style="margin:0">Compartí tu link. Cuando tu amigo se une y entra 3 días distintos, los puntos son tuyos. También sumás cuando alguien abre una oferta que compartiste.</p>'+
      '<div class="crow"><span class="creflink" id="c-link">'+esc(d.link)+'</span><button class="cbtn" id="c-copy">Copiar</button><a class="cbtn wa" href="'+esc(wa)+'" target="_blank" rel="noopener">WhatsApp</a></div>'+
      '<p class="meta-s">Amigos que se unieron: '+d.invitados+' · ya te dieron puntos: '+d.invitadosOk+'</p></div>'+
      '<div class="cbox"><h3>Tu actividad</h3><div class="cact">'+(d.actividad||[]).map(function(a){return '<div><span>'+esc(KIND[a.kind]||a.kind)+' · '+new Date(a.ts).toLocaleDateString('es-AR')+'</span><b>+'+a.pts+'</b></div>'}).join('')+'</div></div>'+
      '<div class="cbox"><h3>Tu código de acceso</h3><p style="margin:0">Guardalo (por ejemplo, mandátelo por WhatsApp) para entrar desde otro celular o si borrás los datos del navegador. No se lo pases a nadie.</p><div class="crow"><span class="creflink" id="c-tok" data-t="'+esc(g('ofclub'))+'">••••-••••-••••-••••</span><button class="cbtn sec" id="c-show">Mostrar</button></div><button class="cbtn sec" id="c-out">Salir de esta cuenta</button></div>';
  }
  async function show(){
    var t=g('ofclub');
    if(!t){el.innerHTML=joinHtml();return}
    try{var d=await post('/club/me',{t:t});s('ofcode',d.code);el.innerHTML=meHtml(d)}
    catch(e){if(e.status===401){s('ofclub','');s('ofcode','');el.innerHTML=joinHtml('Tu sesión expiró. Volvé a entrar con tu código.')}else el.innerHTML='<div class="cbox"><p>'+esc(e.message)+'</p></div>'}
  }
  el.addEventListener('click',async function(e){
    var b=e.target.closest('button');if(!b)return;
    try{
      if(b.id==='cj'){b.disabled=true;var d=await post('/club/join',{name:document.getElementById('cj-n').value,ref:g('ofref')});s('ofclub',d.token);s('ofcode',d.code);s('ofref','');el.innerHTML=meHtml(d);
        var tk=document.getElementById('c-tok');tk.textContent=d.token;document.getElementById('c-show').textContent='Ocultar';window.scrollTo(0,el.offsetTop-80)}
      else if(b.id==='cl'){var t=document.getElementById('cl-t').value.trim();if(!t)return;b.disabled=true;var d2=await post('/club/me',{t:t});s('ofclub',t);s('ofcode',d2.code);el.innerHTML=meHtml(d2)}
      else if(b.id==='c-copy'){var tx=document.getElementById('c-link').textContent;try{await navigator.clipboard.writeText(tx);b.textContent='¡Copiado!'}catch(x){prompt('Copiá tu link:',tx)}}
      else if(b.id==='c-show'){var k=document.getElementById('c-tok');if(b.textContent==='Mostrar'){k.textContent=k.getAttribute('data-t');b.textContent='Ocultar'}else{k.textContent='••••-••••-••••-••••';b.textContent='Mostrar'}}
      else if(b.id==='c-out'){if(confirm('¿Salir? Para volver a entrar vas a necesitar tu código de acceso.')){s('ofclub','');s('ofcode','');show()}}
    }catch(err){b.disabled=false;if(b.id==='cj')el.innerHTML=joinHtml(err.message);else alert(err.message)}
  });
  show();
})();
`;

// Script chico para todas las páginas: registra visitas que llegan con ?ref= y copia cupones.
const REF_JS = String.raw`
(function(){
  try{var r=new URLSearchParams(location.search).get('ref');if(r&&/^[A-Z0-9]{4,10}$/i.test(r)){var mine=localStorage.getItem('ofcode')||'';if(r.toUpperCase()!==mine){if(!localStorage.getItem('ofclub'))localStorage.setItem('ofref',r.toUpperCase());fetch('/club/visit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ref:r,t:localStorage.getItem('ofclub')||''})}).catch(function(){})}}}catch(e){}
  document.addEventListener('click',async function(e){var b=e.target.closest('[data-copy]');if(!b)return;var c=b.getAttribute('data-copy');try{await navigator.clipboard.writeText(c);var s=b.querySelector('small');if(s)s.textContent='¡Copiado!'}catch(x){prompt('Copiá el código:',c)}});
})();
`;

// ---------- SEO: páginas por producto, categoría y comparación ----------

const POPULARES = [
  'iphone 17 pro max', 'iphone 17', 'samsung galaxy s25', 'motorola edge', 'xiaomi redmi note',
  'smart tv 55', 'smart tv 65', 'smart tv 43', 'notebook', 'notebook gamer', 'playstation 5', 'nintendo switch',
  'auriculares bluetooth', 'airpods', 'smartwatch', 'tablet', 'freidora de aire', 'aire acondicionado',
  'heladera no frost', 'lavarropas', 'microondas', 'cafetera', 'aspiradora robot', 'ventilador', 'termotanque',
  'colchon', 'zapatillas running', 'perfume', 'bicicleta', 'monitor'
];
function slugify(t, max) { return normText(t).split(' ').filter(Boolean).join('-').slice(0, max || 70).replace(/-+$/, ''); }
function productPath(p) { return '/p/' + (slugify(p.titulo, 70) || 'oferta') + '-' + p.id; }
function categoryPath(c) { return '/c/' + slugify(c, 40); }
function comparePath(q) { return '/comparar/' + slugify(q, 60); }
function shareWa(text, url) { return 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url); }

function seoLayout(site, o) {
  const name = escHtml(site.nombre);
  const canon = siteUrl(o.env) + o.path;
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + escHtml(o.title) + '</title><meta name="description" content="' + escHtml(o.desc) + '"><link rel="canonical" href="' + escHtml(canon) + '">' +
    '<meta name="theme-color" content="#FF3D2E"><meta property="og:type" content="' + (o.ogType || 'website') + '"><meta property="og:site_name" content="' + name + '">' +
    '<meta property="og:title" content="' + escHtml(o.title) + '"><meta property="og:description" content="' + escHtml(o.desc) + '"><meta property="og:url" content="' + escHtml(canon) + '">' +
    (o.image ? '<meta property="og:image" content="' + escHtml(o.image) + '"><meta name="twitter:card" content="summary_large_image">' : '<meta name="twitter:card" content="summary">') +
    (site.googleVerify ? '<meta name="google-site-verification" content="' + escHtml(site.googleVerify) + '">' : '') +
    '<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="icon" href="/icon-192.png">' +
    (o.jsonld ? '<script type="application/ld+json">' + safeJson(o.jsonld) + '</script>' : '') +
    PUBLIC_FONTS + '<style>' + PUBLIC_CSS + SEO_CSS + CLUB_CSS + '</style></head><body>' +
    '<header class="hdr"><div class="wrap"><div class="hdr-row" style="grid-template-columns:auto 1fr">' +
      '<a class="logo" href="/">' + '<span class="logo-mark" aria-hidden="true">' + ICONS.tag + '</span><span><span class="logo-name">' + name + '</span><span class="logo-sub">Las ofertas que todos buscan</span></span></a>' +
      '<form class="search" action="/" method="get" role="search"><label for="q" class="sr">Buscar</label><input type="search" id="q" name="q" placeholder="Buscá y compará precios…" value="' + escHtml(o.q || '') + '"><button type="submit" aria-label="Buscar">' + ICONS.search + '</button></form>' +
    '</div></div></header>' +
    '<main class="wrap seo">' + (o.crumbs ? '<nav class="crumbs" aria-label="Ruta">' + o.crumbs + '</nav>' : '') + o.body + '</main>' +
    '<footer class="foot"><div class="wrap"><div class="foot-grid">' +
      '<div><p class="logo-name" style="font-family:Archivo,Impact,sans-serif;font-weight:900;color:#fff">' + name + '</p><p>' + escHtml(site.bajada) + '</p></div>' +
      '<div><h4>Búsquedas populares</h4><p class="foot-links">' + POPULARES.slice(0, 14).map(q => '<a href="' + comparePath(q) + '">Precio ' + escHtml(q) + '</a>').join(' · ') + '</p></div>' +
      '<div><h4>Transparencia</h4><p>Algunos links son de afiliado: si comprás a través de ellos podemos recibir una comisión, sin costo extra para vos. Los precios los define cada tienda y pueden cambiar.</p></div>' +
    '</div><div class="foot-bottom"><a href="/cupones" style="color:#fff">Cupones</a> · <a href="/club" style="color:#fff">Club Ofertón</a> · © ' + new Date().getFullYear() + ' ' + name + ' · Hecho en Argentina</div></div></footer>' +
    '<script>' + REF_JS + (o.script || '') + '</script></body></html>';
}

const SEO_CSS = String.raw`
.seo{padding-top:18px;padding-bottom:10px}
.crumbs{font-size:.85rem;color:var(--muted);margin-bottom:12px}
.crumbs a{color:var(--link)}
.pp{display:grid;grid-template-columns:minmax(0,440px) 1fr;gap:28px;background:var(--surface);border-radius:18px;box-shadow:var(--shadow);padding:22px}
.pp .pimg{background:#fff;border-radius:14px;aspect-ratio:1;display:grid;place-items:center;overflow:hidden}
.pp .pimg img{width:100%;height:100%;object-fit:contain;padding:10px}
.pp h1{margin:6px 0 10px;font-size:1.45rem;line-height:1.25}
.pp .now strong{font-size:2.3rem}
.pp .go{display:inline-block;margin-top:16px;padding:15px 28px;font-size:1.05rem}
.share{display:inline-flex;align-items:center;gap:8px;margin-top:12px;margin-left:8px;padding:13px 18px;border-radius:9px;background:#25D366;color:#073B1C;font-weight:800;font-size:.95rem}
.seo h2{font-family:"Archivo",Impact,sans-serif;font-weight:850;font-size:1.4rem;margin:28px 0 12px}
.seo .intro{color:var(--muted);max-width:75ch;margin:0 0 16px}
.foot-links a{color:#fff;opacity:.85}
.foot-links a:hover{opacity:1;text-decoration:underline}
.chips-links{display:flex;flex-wrap:wrap;gap:8px}
.chips-links a{background:var(--surface);border-radius:999px;padding:8px 14px;font-weight:600;font-size:.9rem;box-shadow:var(--shadow)}
.chips-links a:hover{background:var(--brand);color:#fff}
@media (max-width:760px){.pp{grid-template-columns:1fr;padding:14px}.pp .now strong{font-size:1.8rem}.share{margin-left:0}}
`;

function miniCard(p) {
  const o = offPct(p);
  return '<article class="card"><a href="' + productPath(p) + '" style="display:contents"><div class="pic">' + (p.imagen ? '<img src="' + escHtml(p.imagen) + '" alt="' + escHtml(shortTitle(p.titulo, 80)) + '" loading="lazy">' : '') + (o >= 30 ? '<span class="ribbon' + (o >= 60 ? ' hot' : '') + '">' + (o >= 60 ? 'OFERTÓN' : 'OFERTA') + '</span>' : '') + '</div>' +
    '<div class="body"><span class="storeb">' + escHtml(storeName(p)) + '</span><h3>' + escHtml(p.titulo) + '</h3>' +
    (o ? '<span class="was">' + pesos(p.precioAntes) + '</span>' : '') + '<div class="now"><strong>' + pesos(p.precio) + '</strong>' + (o ? '<span class="pct">' + o + '% OFF</span>' : '') + '</div>' +
    '<span class="go">Ver oferta</span></div></a></article>';
}

async function productPage(env, url, id) {
  const site = await getSite(env);
  const all = (await getPromos(env)).filter(isVisible);
  const p = all.find(x => x.id === id);
  if (!p) return null;
  const o = offPct(p), tienda = storeName(p), path = productPath(p);
  if (url.pathname !== path) return Response.redirect(siteUrl(env) + path, 301);
  const code = ((p.nota || '').match(/c[oó]digo\s+([a-z0-9]{5,})/i) || [])[1];
  const rel = all.filter(x => x.id !== p.id && x.categoria === p.categoria).sort((a, b) => offPct(b) - offPct(a)).slice(0, 8);
  const hist = await priceHistory(env, p.id).catch(() => []);
  const cups = cuponesForStore(await getCupones(env), storeKey(p), Date.now());
  const cmpQ = normText(p.titulo).split(' ').slice(0, 4).join(' ');
  const title = shortTitle(p.titulo, 70) + ' a ' + pesos(p.precio) + (o ? ' (' + o + '% OFF)' : '') + ' | ' + site.nombre;
  const desc = 'Precio de ' + shortTitle(p.titulo, 90) + ': ' + pesos(p.precio) + ' en ' + tienda + (o ? ', antes ' + pesos(p.precioAntes) : '') + '. Compará precios entre tiendas de Argentina en ' + site.nombre + '.';
  const jsonld = { '@context': 'https://schema.org', '@type': 'Product', name: p.titulo, image: p.imagen ? [p.imagen] : undefined, category: p.categoria || undefined,
    offers: { '@type': 'Offer', priceCurrency: 'ARS', price: p.precio, availability: 'https://schema.org/InStock', url: siteUrl(env) + path, seller: { '@type': 'Organization', name: tienda } } };
  const body = '<article class="pp"><div class="pimg">' + (p.imagen ? '<img src="' + escHtml(p.imagen) + '" alt="' + escHtml(p.titulo) + '">' : '') + '</div><div>' +
    '<span class="storeb">' + escHtml(tienda) + (p.categoria ? ' · ' + escHtml(p.categoria) : '') + '</span><h1>' + escHtml(p.titulo) + '</h1>' +
    (o ? '<div class="was">' + pesos(p.precioAntes) + '</div>' : '') + '<div class="now"><strong>' + pesos(p.precio) + '</strong>' + (o ? '<span class="pct">' + o + '% OFF</span>' : '') + '</div>' +
    (o && p.precioAntes - p.precio >= 1000 ? '<p class="save">Ahorrás ' + pesos(p.precioAntes - p.precio) + '</p>' : '') +
    (code ? '<p><span class="code">Código: ' + escHtml(code) + '</span></p>' : '') +
    '<a class="go" href="' + escHtml(p.link) + '" target="_blank" rel="sponsored nofollow noopener">Ver oferta en ' + escHtml(tienda) + ' →</a>' +
    '<a class="share" href="' + escHtml(shareWa('Mirá esta oferta: ' + shortTitle(p.titulo, 60) + ' a ' + pesos(p.precio), siteUrl(env) + path)) + '" target="_blank" rel="noopener">Compartir por WhatsApp</a>' +
    '<p class="intro" style="margin-top:18px">¿Querés ver si está más barato en otra tienda? <a style="color:var(--link);font-weight:700" href="' + comparePath(cmpQ) + '">Comparar precios de “' + escHtml(cmpQ) + '”</a>. El precio y el stock los define ' + escHtml(tienda) + ' y pueden cambiar.</p>' +
    (cups.length ? '<div class="paytoday"><b>💳 Pagá menos hoy en ' + escHtml(tienda) + '</b>' + cups.slice(0, 3).map(c => '<span>' + (c.tipo === 'banco' ? '🏦 ' : '🎁 ') + escHtml(c.titulo) + (c.codigo ? ' · código <b>' + escHtml(c.codigo) + '</b>' : '') + '</span>').join('') + '<a href="/cupones">Ver todos los cupones →</a></div>' : '') +
    '</div></article>' + historyBox(p, hist) +
    (rel.length ? '<h2>Más ofertas en ' + escHtml(p.categoria) + '</h2><div class="grid">' + rel.map(miniCard).join('') + '</div><p style="margin-top:14px"><a style="color:var(--link);font-weight:700" href="' + categoryPath(p.categoria) + '">Ver todas las ofertas de ' + escHtml(p.categoria) + ' →</a></p>' : '');
  const crumbs = '<a href="/">Inicio</a> › ' + (p.categoria ? '<a href="' + categoryPath(p.categoria) + '">' + escHtml(p.categoria) + '</a> › ' : '') + escHtml(shortTitle(p.titulo, 50));
  return html(seoLayout(site, { env, path, title, desc, image: p.imagen, jsonld, body, crumbs, ogType: 'product' }), 200, { 'cache-control': 'public, max-age=300' });
}

async function categoryPage(env, url, slug) {
  const site = await getSite(env);
  const all = (await getPromos(env)).filter(isVisible);
  const cats = [...new Set(all.map(p => p.categoria).filter(Boolean))];
  const cat = cats.find(c => slugify(c, 40) === slug);
  if (!cat) return null;
  const list = all.filter(p => p.categoria === cat).sort((a, b) => offPct(b) - offPct(a));
  const max = list.length ? Math.max(...list.map(offPct)) : 0;
  const title = 'Ofertas de ' + cat + ': hasta ' + max + '% OFF | ' + site.nombre;
  const desc = list.length + ' ofertas de ' + cat + ' en Mercado Libre, Temu, Frávega y más tiendas de Argentina. Compará precios y encontrá el más barato.';
  const body = '<h1 style="font-family:Archivo,Impact,sans-serif;font-weight:900;font-size:2rem;margin:4px 0 6px">Ofertas de ' + escHtml(cat) + '</h1>' +
    '<p class="intro">' + escHtml(desc) + '</p><div class="chips-links" style="margin-bottom:18px">' + cats.filter(c => c !== cat).map(c => '<a href="' + categoryPath(c) + '">' + escHtml(c) + '</a>').join('') + '</div>' +
    '<div class="grid">' + list.slice(0, 120).map(miniCard).join('') + '</div>';
  const jsonld = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Ofertas de ' + cat, itemListElement: list.slice(0, 30).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: siteUrl(env) + productPath(p), name: p.titulo })) };
  return html(seoLayout(site, { env, path: categoryPath(cat), title, desc, image: list[0] && list[0].imagen, jsonld, body, crumbs: '<a href="/">Inicio</a> › ' + escHtml(cat) }), 200, { 'cache-control': 'public, max-age=600' });
}

async function comparePage(env, url, ctx, slug) {
  const q = slug.replace(/-/g, ' ').trim();
  if (normText(q).length < 3) return null;
  const site = await getSite(env);
  const r = await comparar(new URL(siteUrl(env) + '/comparar?q=' + encodeURIComponent(q)), env, ctx);
  const d = await r.json();
  const promos = (await getPromos(env)).filter(isVisible);
  // Busca coincidencias por tienda (así Mercado Libre y Temu aparecen aunque otras tiendas sean más baratas).
  const byStore = {};
  for (const p of promos) { const x = { titulo: p.titulo, precio: p.precio, precioAntes: p.precioAntes, imagen: p.imagen, link: productPath(p), tienda: storeName(p) }; (byStore[x.tienda] = byStore[x.tienda] || []).push(x); }
  const loc = Object.values(byStore).flatMap(list => relevant(list, q));
  const rows = [];
  for (const t of d.tiendas || []) { const it = t.items && t.items[0]; if (it) rows.push({ ...it, tiendaN: t.nombre, n: t.items.length }); }
  const seenLoc = {};
  for (const it of loc) { if (rows.some(x => x.tiendaN === it.tienda) || seenLoc[it.tienda]) continue; seenLoc[it.tienda] = 1; rows.push({ ...it, tiendaN: it.tienda, n: 1 }); }
  const ps = rows.map(x => x.precio).sort((a, b) => a - b), med = ps[Math.floor(ps.length / 2)] || 0;
  const odd = x => ps.length >= 3 && x.precio < med * 0.35;
  rows.sort((a, b) => (odd(a) - odd(b)) || (a.precio - b.precio));
  const best = rows.find(x => !odd(x));
  // Mercado Libre y Temu van siempre arriba como "Recomendado"; "Mejor precio" sigue en la más barata.
  const isRec = x => x.tiendaN === 'Mercado Libre' || x.tiendaN === 'Temu';
  const recPerks = x => x.tiendaN === 'Mercado Libre' ? 'Compra Protegida · Envíos a todo el país' : 'Envío gratis · Devolución gratis';
  const ordered = rows.filter(isRec).concat(rows.filter(x => !isRec(x)));
  rows.length = 0; rows.push(...ordered);
  const Q = q.charAt(0).toUpperCase() + q.slice(1);
  const fecha = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const title = 'Precio ' + Q + ' en Argentina: comparamos ' + Math.max(rows.length, 4) + ' tiendas | ' + site.nombre;
  const desc = best ? 'El ' + Q + ' más barato hoy: ' + pesos(best.precio) + ' en ' + best.tiendaN + '. Comparamos precios en Mercado Libre, Frávega, Carrefour, Jumbo, Easy y más. Actualizado el ' + fecha + '.' : 'Compará el precio de ' + Q + ' en Mercado Libre, Frávega, Carrefour, Jumbo, Easy y más tiendas de Argentina.';
  const body = '<h1 style="font-family:Archivo,Impact,sans-serif;font-weight:900;font-size:2rem;margin:4px 0 6px">Precio de ' + escHtml(Q) + ' en Argentina</h1>' +
    '<p class="intro">' + escHtml(desc) + '</p>' +
    '<section class="cmp" style="display:block"><div class="cmp-h"><h2 style="margin:0">Comparador de precios</h2><a class="share" style="margin:0" href="' + escHtml(shareWa('Comparé el precio de ' + Q + ':', siteUrl(env) + comparePath(q))) + '" target="_blank" rel="noopener">Compartir</a><p style="flex-basis:100%">Precios consultados el ' + fecha + '. Confirmá el precio final en la tienda.</p></div>' +
    (rows.length ? rows.map(x => '<div class="cmp-row' + (x === best ? ' best' : '') + (isRec(x) ? ' rec' : '') + '"><div class="cmp-st">' + escHtml(x.tiendaN) + (x === best ? ' <span class="cmp-badge">Mejor precio</span>' : '') + '</div>' +
      (x.imagen ? '<img src="' + escHtml(x.imagen) + '" alt="" loading="lazy">' : '<span></span>') +
      '<div class="cmp-t">' + (isRec(x) ? '<span class="cmp-rec">⭐ Recomendado</span><br>' : '') + '<a href="' + escHtml(x.link) + '" rel="sponsored nofollow noopener" target="_blank">' + escHtml(x.titulo) + '</a>' + (isRec(x) ? '<small class="cmp-perks">✓ ' + escHtml(recPerks(x)) + '</small>' : '') + (odd(x) ? '<small style="display:block;color:var(--price)">Precio muy distinto al resto: puede no ser el mismo producto.</small>' : '') + '</div>' +
      '<div class="cmp-p"><strong>' + pesos(x.precio) + '</strong><a class="go" href="' + escHtml(x.link) + '" rel="sponsored nofollow noopener" target="_blank">Ver en ' + escHtml(x.tiendaN) + '</a></div></div>').join('') : '<p class="cmp-none">No encontramos este producto ahora. Probá con otra búsqueda.</p>') +
    '</section>' +
    '<p style="margin:16px 0"><a class="go" style="display:inline-block;padding:12px 20px" href="/?q=' + encodeURIComponent(q) + '">🔔 Avisame si baja de precio</a></p>' +
    '<h2>Otras búsquedas populares</h2><div class="chips-links">' + POPULARES.filter(x => x !== q).map(x => '<a href="' + comparePath(x) + '">' + escHtml(x) + '</a>').join('') + '</div>';
  const jsonld = best ? { '@context': 'https://schema.org', '@type': 'Product', name: Q, offers: { '@type': 'AggregateOffer', priceCurrency: 'ARS', lowPrice: best.precio, highPrice: Math.max(...rows.filter(x => !odd(x)).map(x => x.precio)), offerCount: rows.length } } : null;
  return html(seoLayout(site, { env, path: comparePath(q), title, desc, image: best && best.imagen, jsonld, body, q, crumbs: '<a href="/">Inicio</a> › Comparar › ' + escHtml(Q) }), 200, { 'cache-control': 'public, max-age=1800' });
}

async function sitemap(env) {
  const base = siteUrl(env);
  const all = (await getPromos(env)).filter(isVisible);
  const cats = [...new Set(all.map(p => p.categoria).filter(Boolean))];
  const day = new Date().toISOString().slice(0, 10);
  const u = (loc, pr, lm) => '<url><loc>' + escHtml(base + loc) + '</loc>' + (lm ? '<lastmod>' + lm + '</lastmod>' : '') + '<priority>' + pr + '</priority></url>';
  const xml = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    u('/', '1.0', day) + u('/cupones', '0.9', day) + u('/club', '0.7', day) + cats.map(c => u(categoryPath(c), '0.8', day)).join('') + POPULARES.map(q => u(comparePath(q), '0.8', day)).join('') +
    all.map(p => u(productPath(p), '0.6', new Date(p.actualizado || p.fecha || Date.now()).toISOString().slice(0, 10))).join('') + '</urlset>';
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

async function seoRoute(req, url, env, ctx) {
  if (req.method !== 'GET') return null;
  const path = url.pathname;
  if (path === '/robots.txt') return new Response('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /push/\nSitemap: ' + siteUrl(env) + '/sitemap.xml\n', { headers: { 'content-type': 'text/plain' } });
  if (path === '/sitemap.xml') return sitemap(env);
  let m = path.match(/^\/p\/(?:[a-z0-9-]*-)?([a-z0-9]{6,20})$/);
  if (m) return (await productPage(env, url, m[1])) || notFoundPage(env);
  m = path.match(/^\/c\/([a-z0-9-]{2,40})$/);
  if (m) return (await categoryPage(env, url, m[1])) || notFoundPage(env);
  m = path.match(/^\/comparar\/([a-z0-9-]{3,60})$/);
  if (m) return (await comparePage(env, url, ctx, m[1])) || notFoundPage(env);
  return null;
}
async function notFoundPage(env) {
  const site = await getSite(env);
  return html(seoLayout(site, { env, path: '/', title: 'No encontramos esa oferta | ' + site.nombre, desc: 'La oferta terminó o cambió de lugar.', body: '<h1>Esta oferta ya no está disponible</h1><p class="intro">Puede que haya terminado. <a style="color:var(--link)" href="/">Mirá las ofertas de hoy</a>.</p>' }), 404);
}

// ---------- Telegram (canal automático, gratis) ----------
function tgConfigured(env) { return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID); }
async function postToTelegram(env, text, image) {
  const api = 'https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN;
  const body = image ? { chat_id: env.TELEGRAM_CHAT_ID, photo: image, caption: text.slice(0, 1000) } : { chat_id: env.TELEGRAM_CHAT_ID, text };
  let r = await fetch(api + (image ? '/sendPhoto' : '/sendMessage'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok && image) r = await fetch(api + '/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.ok) throw new Error('Telegram: ' + (d.description || r.status));
  return d.result && d.result.message_id;
}

// ---------- avisos push (Web Push estándar, sin datos personales) ----------

const PUSH_HOSTS = /^https:\/\/([a-z0-9.-]+\.)?(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)\//i;
const DIGEST_HOUR_UTC = 21; // 18 hs de Argentina
const PUSH_PER_TICK = 15;   // envíos por pasada del cron (el plan gratis limita las llamadas externas)
const ALERT_QUERIES_PER_TICK = 3;

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function ub64(s) { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function catBytes(...a) { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; }
const utf8 = s => new TextEncoder().encode(s);

async function getVapid(env) {
  let v = await env.PROMOS.get('vapid', 'json');
  if (!v) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    v = { priv: await crypto.subtle.exportKey('jwk', kp.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)) };
    await env.PROMOS.put('vapid', JSON.stringify(v));
  }
  return v;
}
async function vapidHeader(env, endpoint) {
  const v = await getVapid(env);
  const h = b64u(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const p = b64u(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:avisos@oferton.com.ar' })));
  const key = await crypto.subtle.importKey('jwk', v.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(h + '.' + p));
  return 'vapid t=' + h + '.' + p + '.' + b64u(sig) + ', k=' + v.pub;
}
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
// Cifrado aes128gcm (RFC 8291 / RFC 8188), un solo registro.
async function encryptPush(sub, text) {
  const uaPub = ub64(sub.keys.p256dh), auth = ub64(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, catBytes(utf8('WebPush: info'), new Uint8Array([0]), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, catBytes(utf8('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdf(salt, ikm, catBytes(utf8('Content-Encoding: nonce'), new Uint8Array([0])), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, catBytes(utf8(text), new Uint8Array([2]))));
  return catBytes(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, ct);
}
async function sendPush(env, sub, data) {
  const body = await encryptPush(sub, JSON.stringify(data));
  const r = await fetch(sub.endpoint, {
    method: 'POST', body,
    headers: { authorization: await vapidHeader(env, sub.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'normal' }
  });
  return r.status;
}

async function subId(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', utf8(endpoint));
  return [...new Uint8Array(h)].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('');
}
async function getSub(env, endpoint) { return env.PROMOS.get('sub:' + await subId(endpoint), 'json'); }
async function putSub(env, s) { await env.PROMOS.put('sub:' + s.id, JSON.stringify(s)); }
async function listSubs(env) {
  const out = []; let cursor;
  do {
    const r = await env.PROMOS.list({ prefix: 'sub:', cursor });
    out.push(...r.keys.map(k => k.name)); cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return out;
}
function cleanAlert(a) {
  const q = str(a && a.q, 80);
  if (normText(q).length < 3) return null;
  return { q, max: num(a.max), last: 0, avisado: 0, creado: Date.now() };
}
// Rutas públicas de avisos. Devuelve null si la ruta no es de avisos.
async function pushRoute(req, url, env) {
  const path = url.pathname;
  if (path === '/sw.js') return new Response(SW_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', 'service-worker-allowed': '/' } });
  if (path === '/manifest.webmanifest') {
    const site = await getSite(env);
    return new Response(JSON.stringify({ name: site.nombre, short_name: site.nombre, start_url: '/?src=app', display: 'standalone', background_color: '#F3F4F8', theme_color: '#FF3D2E', lang: 'es-AR',
      icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }), { headers: { 'content-type': 'application/manifest+json' } });
  }
  const ic = path.match(/^\/(icon-192|icon-512|apple-touch-icon)\.png$/);
  if (ic) {
    const b = await env.PROMOS.get('icon:' + ic[1], 'arrayBuffer');
    return b ? new Response(b, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } }) : new Response('No encontrado', { status: 404 });
  }
  if (!path.startsWith('/push/')) return null;
  if (path === '/push/key' && req.method === 'GET') return json({ key: (await getVapid(env)).pub });
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
  const b = await req.json().catch(() => ({}));
  const endpoint = String((b.sub && b.sub.endpoint) || b.endpoint || '');
  if (!PUSH_HOSTS.test(endpoint)) return json({ error: 'Suscripción inválida.' }, 400);
  let s = await getSub(env, endpoint);
  if (path === '/push/subscribe') {
    const keys = b.sub && b.sub.keys;
    if (!keys || !keys.p256dh || !keys.auth) return json({ error: 'Faltan las claves de la suscripción.' }, 400);
    s = s || { id: await subId(endpoint), alertas: [], creado: Date.now() };
    s.sub = { endpoint, keys: { p256dh: str(keys.p256dh, 200), auth: str(keys.auth, 60) } };
    if (typeof b.diario === 'boolean') s.diario = b.diario;
    const a = cleanAlert(b.alerta);
    if (a) { s.alertas = (s.alertas || []).filter(x => normText(x.q) !== normText(a.q)); s.alertas.unshift(a); s.alertas = s.alertas.slice(0, 10); }
    s.fallas = 0;
    await putSub(env, s);
    return json({ ok: true, diario: !!s.diario, alertas: s.alertas });
  }
  if (!s) return json({ ok: true, diario: false, alertas: [], nuevo: true });
  if (path === '/push/me') return json({ ok: true, diario: !!s.diario, alertas: s.alertas || [] });
  if (path === '/push/delete-alert') { s.alertas = (s.alertas || []).filter(x => normText(x.q) !== normText(b.q)); await putSub(env, s); return json({ ok: true, alertas: s.alertas }); }
  if (path === '/push/unsubscribe') { await env.PROMOS.delete('sub:' + s.id); return json({ ok: true }); }
  return json({ error: 'Ruta desconocida' }, 404);
}

function digestMessage(promos, env) {
  const top = promos.filter(isVisible).filter(p => p.imagen && offPct(p) >= 15 && offPct(p) < 90).sort((a, b) => offPct(b) - offPct(a));
  const pick = [], seenStore = {};
  for (const p of top) { const s = storeName(p); if ((seenStore[s] || 0) >= 2) continue; seenStore[s] = (seenStore[s] || 0) + 1; pick.push(p); if (pick.length === 5) break; }
  if (!pick.length) return null;
  return {
    title: '🔥 Las 5 mejores ofertas de hoy',
    body: pick.map(p => '-' + offPct(p) + '% ' + shortTitle(p.titulo, 38)).join('\n'),
    image: pick[0].imagen, url: siteUrl(env) + '/?o=' + encodeURIComponent(pick[0].id) + '&src=push', tag: 'diario'
  };
}
async function bestPrice(q, env, promos) {
  const items = [];
  const res = await Promise.all([{ key: 'ml', run: () => searchML(q, env) }].concat(VTEX_STORES.map(st => ({ key: st.key, run: () => searchVtex(st, q) })))
    .map(async j => { try { return relevant(await withTimeout(j.run(), 6000), q).map(x => ({ ...x, tienda: j.key })); } catch (e) { return []; } }));
  res.forEach(r => items.push(...r));
  const loc = relevant(promos.filter(isVisible).map(p => ({ titulo: p.titulo, precio: p.precio, precioAntes: p.precioAntes, imagen: p.imagen, link: siteUrl(env) + '/?o=' + p.id, tienda: storeName(p) })), q);
  items.push(...loc);
  if (!items.length) return null;
  const ps = items.map(x => x.precio).sort((a, b) => a - b), med = ps[Math.floor(ps.length / 2)];
  const ok = items.filter(x => !(ps.length >= 3 && x.precio < med * 0.35)).sort((a, b) => a.precio - b.precio);
  return ok[0] || null;
}

async function pushTick(env, event) {
  const now = new Date(event && event.scheduledTime ? event.scheduledTime : Date.now());
  const st = (await env.PROMOS.get('pushstate', 'json')) || { cola: [], dia: '' };
  let budget = PUSH_PER_TICK;
  const ids = await listSubs(env);
  // Resumen diario: se arma una vez por día y se manda de a poco.
  const dia = now.toISOString().slice(0, 10);
  if (now.getUTCHours() === DIGEST_HOUR_UTC && st.dia !== dia) {
    const msg = digestMessage(await getPromos(env), env);
    if (msg) { st.msg = msg; st.cola = ids.slice(); st.dia = dia; }
  }
  while (st.cola && st.cola.length && budget > 0) {
    const id = st.cola.shift();
    const s = await env.PROMOS.get(id, 'json');
    if (!s || (!s.diario && !st.todos)) continue;
    budget--;
    const code = await sendPush(env, s.sub, st.msg).catch(() => 0);
    if (code === 404 || code === 410) await env.PROMOS.delete(id);
  }
  if (!st.cola || !st.cola.length) st.todos = false;
  // Alertas de precio: se revisan pocas búsquedas por pasada, rotando.
  const promos = await getPromos(env);
  const conAlertas = [];
  for (const id of ids) { const s = await env.PROMOS.get(id, 'json'); if (s && s.alertas && s.alertas.length) conAlertas.push(s); }
  const qs = [...new Set(conAlertas.flatMap(s => s.alertas.map(a => normText(a.q))))];
  const start = (st.rot || 0) % Math.max(1, qs.length);
  const toCheck = qs.concat(qs).slice(start, start + Math.min(ALERT_QUERIES_PER_TICK, qs.length));
  st.rot = start + toCheck.length;
  for (const nq of toCheck) {
    const best = await bestPrice(nq, env, promos);
    if (!best) continue;
    for (const s of conAlertas) {
      let changed = false;
      for (const a of s.alertas) {
        if (normText(a.q) !== nq || budget <= 0) continue;
        const target = a.max || (a.last ? a.last * 0.97 : 0);
        const recent = Date.now() - (a.avisado || 0) < 20 * 3600e3;
        if (target && best.precio <= target && !recent) {
          budget--;
          const code = await sendPush(env, s.sub, {
            title: '🔔 Bajó: ' + shortTitle(a.q, 40), body: pesos(best.precio) + ' en ' + (best.tienda === 'ml' ? 'Mercado Libre' : (VTEX_STORES.find(x => x.key === best.tienda) || {}).nombre || best.tienda) + ' · ' + shortTitle(best.titulo, 60),
            image: best.imagen || undefined, url: siteUrl(env) + '/?q=' + encodeURIComponent(a.q) + '&src=alerta', tag: 'alerta-' + nq.slice(0, 20)
          }).catch(() => 0);
          if (code === 404 || code === 410) { await env.PROMOS.delete('sub:' + s.id); break; }
          a.avisado = Date.now(); changed = true;
        }
        if (!a.last || best.precio < a.last) { a.last = best.precio; changed = true; }
      }
      if (changed) await putSub(env, s);
    }
  }
  await env.PROMOS.put('pushstate', JSON.stringify(st));
}

const SW_JS = String.raw`
self.addEventListener('install',function(){self.skipWaiting()});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim())});
self.addEventListener('push',function(e){
  var d={};try{d=e.data.json()}catch(x){d={title:'Ofertón',body:e.data?e.data.text():''}}
  e.waitUntil(self.registration.showNotification(d.title||'Ofertón',{body:d.body||'',icon:'/icon-192.png',badge:'/icon-192.png',image:d.image||undefined,tag:d.tag||undefined,data:{url:d.url||'/'}}));
});
self.addEventListener('notificationclick',function(e){
  e.notification.close();var u=(e.notification.data&&e.notification.data.url)||'/';
  if(u.indexOf('http')===0&&u.indexOf(self.location.origin)!==0){e.waitUntil(self.clients.openWindow(u));return}
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(function(ws){for(var i=0;i<ws.length;i++){if(ws[i].url.indexOf(self.location.origin)===0&&'focus' in ws[i]){ws[i].navigate(u);return ws[i].focus()}}return self.clients.openWindow(u)}));
});
`;


async function pushAdmin(req, url, env) {
  const path = url.pathname, method = req.method;
  if (method === 'GET' && path === '/api/push/stats') {
    const ids = await listSubs(env); let diario = 0, alertas = 0;
    for (const id of ids) { const s = await env.PROMOS.get(id, 'json'); if (!s) continue; if (s.diario) diario++; alertas += (s.alertas || []).length; }
    const st = (await env.PROMOS.get('pushstate', 'json')) || {};
    const icon = !!(await env.PROMOS.get('icon:icon-192', 'arrayBuffer'));
    return json({ suscriptos: ids.length, diario, alertas, enCola: (st.cola || []).length, iconos: icon });
  }
  if (method === 'POST' && path === '/api/push/icons') {
    const b = await req.json().catch(() => ({}));
    for (const k of ['icon-192', 'icon-512', 'apple-touch-icon']) if (b[k]) await env.PROMOS.put('icon:' + k, ub64(String(b[k]).replace(/^data:image\/png;base64,/, '').replace(/\+/g, '-').replace(/\//g, '_')));
    return json({ ok: true });
  }
  if (method === 'POST' && path === '/api/push/admin') {
    const b = await req.json().catch(() => ({}));
    const sub = b.sub || {};
    if (!PUSH_HOSTS.test(String(sub.endpoint || '')) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return json({ error: 'Suscripción inválida.' }, 400);
    let list = (await getAdminSubs(env)).filter(x => x.endpoint !== sub.endpoint);
    if (b.off) { await env.PROMOS.put('adminsubs', JSON.stringify(list)); return json({ ok: true, total: list.length }); }
    list.unshift({ endpoint: sub.endpoint, keys: { p256dh: str(sub.keys.p256dh, 200), auth: str(sub.keys.auth, 60) } });
    list = list.slice(0, 5);
    await env.PROMOS.put('adminsubs', JSON.stringify(list));
    const prueba = await sendPush(env, list[0], { title: '✅ Avisos de posteos activados', body: 'Te vamos a avisar a las ' + SLOTS_TXT + ' con el posteo listo para X.', url: '/admin', tag: 'x-ok' }).catch(() => 0);
    return json({ ok: true, total: list.length, prueba });
  }
  if (method === 'POST' && path === '/api/push/broadcast') {
    const b = await req.json().catch(() => ({}));
    const title = str(b.title, 80), body = str(b.body, 180);
    if (!title) return json({ error: 'Falta el título.' }, 400);
    const st = (await env.PROMOS.get('pushstate', 'json')) || {};
    st.msg = { title, body, url: /^https?:\/\//.test(b.url || '') ? str(b.url, 300) : siteUrl(env) + '/?src=push', tag: 'anuncio' };
    st.cola = await listSubs(env); st.todos = true;
    await env.PROMOS.put('pushstate', JSON.stringify(st));
    await pushTick(env, null);
    const st2 = (await env.PROMOS.get('pushstate', 'json')) || {};
    return json({ ok: true, total: st.cola.length, pendientes: (st2.cola || []).length });
  }
  return null;
}

// ---------- difusión (X automático + mensajes listos para WhatsApp) ----------

// Horarios en UTC del cron "0 */3 * * *": 12, 15, 18, 21, 0 y 3 UTC = 9, 12, 15, 18, 21 y 0 hs de Argentina.
const SLOTS_UTC = [12, 15, 18, 21, 0, 3];
const SLOTS_TXT = '9, 12, 15, 18, 21 y 0 hs';
function xIntent(text) { return 'https://x.com/intent/post?text=' + encodeURIComponent(text); }
async function getAdminSubs(env) { return (await env.PROMOS.get('adminsubs', 'json')) || []; }
// Aviso "un toque": te llega una notificación y al tocarla se abre X con el posteo listo.
async function notifyAdminPost(env, entry) {
  const subs = await getAdminSubs(env);
  if (!subs.length) return 0;
  let ok = 0;
  const keep = [];
  for (const s of subs) {
    const code = await sendPush(env, s, { title: '📣 Posteo listo para X', body: shortTitle(entry.titulo, 70) + ' · Tocá para publicarlo', image: entry.imagen || undefined, url: xIntent(entry.texto), tag: 'x-' + entry.id }).catch(() => 0);
    if (code === 404 || code === 410) continue;
    keep.push(s);
    if (code >= 200 && code < 300) ok++;
  }
  if (keep.length !== subs.length) await env.PROMOS.put('adminsubs', JSON.stringify(keep));
  return ok;
}

function siteUrl(env) { return String(env.SITE_URL || 'https://oferton.pachebelle100501.workers.dev').replace(/\/$/, ''); }
async function getDifusion(env) { const d = (await env.PROMOS.get('difusion', 'json')) || {}; d.posts = d.posts || []; return d; }
async function setDifusion(env, d) { await env.PROMOS.put('difusion', JSON.stringify(d)); }
function isVisible(p) { return p.publicado !== false && p.activo !== false && p.precio > 0 && p.link && !(p.campana && !p.linkAfiliado) && !isFlash(p); }
function storeName(p) {
  if (/temu\./i.test(p.link || '')) return 'Temu';
  if (/cetrogar\.com/i.test(p.link || '')) return 'Cetrogar';
  if (/oncity\.com/i.test(p.link || '')) return 'OnCity';
  return ({ ml: 'Mercado Libre', amazon: 'Amazon', ali: 'AliExpress', carrefour: 'Carrefour', dia: 'Día', fravega: 'Frávega', cetrogar: 'Cetrogar', oncity: 'OnCity' })[p.tienda] || 'la tienda';
}
function offPct(p) { return p.precioAntes > p.precio && p.precio > 0 ? Math.round((1 - p.precio / p.precioAntes) * 100) : 0; }
function pesos(n) { return '$' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
function shortTitle(t, max) {
  t = String(t || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/[\s,.;:(-]+\S*$/, '') + '…';
}

function pickPromo(promos, posts) {
  const recent = new Set(posts.filter(x => Date.now() - x.fecha < 14 * 864e5).map(x => x.promoId));
  const vis = promos.filter(isVisible);
  let pool = vis.filter(p => offPct(p) >= 10 && p.imagen && !recent.has(p.id));
  if (!pool.length) pool = vis.filter(p => !recent.has(p.id));
  if (!pool.length) pool = vis;
  if (!pool.length) return null;
  const last = posts[0];
  if (last) { const other = pool.filter(p => storeName(p) !== last.tienda); if (other.length >= 3) pool = other; }
  pool.sort((a, b) => offPct(b) - offPct(a));
  const top = pool.slice(0, 10);
  return top[Math.floor(Math.random() * top.length)];
}

function buildPost(p, env) {
  const o = offPct(p), tienda = storeName(p);
  const link = siteUrl(env) + productPath(p);
  const head = o >= 50 ? '🔥 ¡OFERTÓN! ' + o + '% OFF en ' + tienda : (o ? '💥 ' + o + '% OFF en ' + tienda : '💥 Oferta en ' + tienda);
  const precio = (o ? 'Antes ' + pesos(p.precioAntes) + ' → ' : '') + 'Ahora ' + pesos(p.precio);
  const code = ((p.nota || '').match(/c[oó]digo\s+([a-z0-9]{5,})/i) || [])[1];
  const lines = [head, '', shortTitle(p.titulo, 100), precio];
  if (code) lines.push('🎁 Código: ' + code);
  lines.push('', '👉 ' + link, '', '#ofertas #descuentos #Argentina');
  return { text: lines.join('\n'), link };
}

function xConfigured(env) { return Boolean(env.X_API_KEY && env.X_API_SECRET && env.X_ACCESS_TOKEN && env.X_ACCESS_SECRET); }
function oauthPct(s) { return encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()); }
async function hmacSha1(key, data) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
// Publica en X con la API oficial (OAuth 1.0a, permisos de lectura y escritura).
async function postToX(env, text) {
  const url = 'https://api.x.com/2/tweets';
  const oauth = {
    oauth_consumer_key: env.X_API_KEY, oauth_nonce: crypto.randomUUID().replace(/-/g, ''), oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)), oauth_token: env.X_ACCESS_TOKEN, oauth_version: '1.0'
  };
  const params = Object.keys(oauth).sort().map(k => oauthPct(k) + '=' + oauthPct(oauth[k])).join('&');
  const base = ['POST', oauthPct(url), oauthPct(params)].join('&');
  oauth.oauth_signature = await hmacSha1(oauthPct(env.X_API_SECRET) + '&' + oauthPct(env.X_ACCESS_SECRET), base);
  const auth = 'OAuth ' + Object.keys(oauth).sort().map(k => oauthPct(k) + '="' + oauthPct(oauth[k]) + '"').join(', ');
  const r = await fetch(url, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  const body = await r.text();
  if (!r.ok) throw new Error('X respondió ' + r.status + ': ' + body.slice(0, 220));
  try { return JSON.parse(body).data.id; } catch (e) { return 'ok'; }
}

async function difusionTick(env, event, force, soloPreparar) {
  const now = new Date(event && event.scheduledTime ? event.scheduledTime : Date.now());
  if (!force && !SLOTS_UTC.includes(now.getUTCHours())) return null;
  const d = await getDifusion(env);
  const slot = force ? 'manual-' + now.toISOString() : now.toISOString().slice(0, 13);
  if (!force && d.posts.some(x => x.slot === slot)) return null;
  const p = pickPromo(await getPromos(env), d.posts);
  if (!p) return null;
  const post = buildPost(p, env);
  const entry = { id: newId(), slot, fecha: Date.now(), promoId: p.id, tienda: storeName(p), titulo: p.titulo, imagen: p.imagen || '', texto: post.text, link: post.link, x: null, xError: null, whatsapp: false };
  if (!soloPreparar && xConfigured(env) && d.xEnabled !== false) {
    try { entry.x = await postToX(env, post.text); } catch (e) { entry.xError = String((e && e.message) || e).slice(0, 300); }
  }
  if (!soloPreparar && tgConfigured(env)) {
    try { entry.tg = await postToTelegram(env, post.text, p.imagen); } catch (e) { entry.tgError = String((e && e.message) || e).slice(0, 200); }
  }
  if (!force) { try { entry.avisado = await notifyAdminPost(env, entry); } catch (e) {} }
  d.posts.unshift(entry);
  d.posts = d.posts.slice(0, 60);
  await setDifusion(env, d);
  return entry;
}

// ---------- páginas ----------

const CSS = String.raw`
:root{--paper:#EEF1F8;--ink:#14204A;--tag:#FFFFFF;--price:#D7261E;--sticker:#FFD23F;--sticker-ink:#14204A;--muted:#5B6385;--line:#D3D8E8;--btn:#14204A;--btn-ink:#FFFFFF;--ok:#1C7C4A;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--paper:#0E1430;--ink:#EEF0FA;--tag:#19214A;--price:#FF6257;--muted:#A3AACB;--line:#2C3566;--btn:#FFD23F;--btn-ink:#14204A;--ok:#5FD39A;color-scheme:dark}}
*,*::before,*::after{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:400 1rem/1.5 "Figtree",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
.top{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px;padding:40px 0 24px}
.top h1{margin:0;font-family:"Archivo",Impact,"Arial Narrow",sans-serif;font-stretch:118%;font-weight:900;font-size:clamp(2.6rem,9vw,4.75rem);line-height:.9;letter-spacing:-.02em}
.tagline{margin:10px 0 0;color:var(--muted);font-size:1.05rem;max-width:44ch}
.btn{font:600 .95rem/1 "Figtree",system-ui,sans-serif;padding:12px 16px;border-radius:10px;border:2px solid var(--ink);background:transparent;color:var(--ink);cursor:pointer}
.btn.primary{background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}
.btn:disabled{opacity:.5;cursor:wait}
:focus-visible{outline:3px solid var(--sticker);outline-offset:2px}
.chips{display:flex;gap:8px;overflow-x:auto;padding:4px 2px 12px;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;display:inline-flex;align-items:center;gap:8px;font:600 .95rem/1 "Figtree",system-ui,sans-serif;padding:10px 14px;border-radius:999px;border:2px solid var(--line);background:var(--tag);color:var(--ink);cursor:pointer}
.chip[aria-pressed="true"]{border-color:var(--ink);background:var(--ink);color:var(--paper)}
.dot{width:10px;height:10px;border-radius:50%;flex:none}
.tools{padding:4px 0 24px}
.tools input{width:100%;max-width:420px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:28px 22px;padding-bottom:48px}
.tag{position:relative;display:flex;flex-direction:column;gap:10px;background:var(--tag);border:2px solid var(--ink);border-radius:16px;padding:34px 20px 20px}
.tag::before{content:"";position:absolute;top:14px;left:18px;width:12px;height:12px;border-radius:50%;background:var(--paper);border:2px solid var(--ink)}
.tag img{width:100%;aspect-ratio:1;object-fit:contain;background:#fff;border-radius:10px}
.store{display:flex;align-items:center;gap:8px;font-weight:600;font-size:.9rem;color:var(--muted);margin-top:-6px;padding-left:22px}
.off{position:absolute;top:-14px;right:-8px;transform:rotate(7deg);background:var(--sticker);color:var(--sticker-ink);font-family:"Archivo",Impact,sans-serif;font-stretch:80%;font-weight:900;font-size:1.5rem;line-height:1;border-radius:50%;width:66px;height:66px;display:grid;place-items:center;border:2px solid var(--ink);z-index:1}
.tag h2{margin:0;font-size:1.05rem;font-weight:700;line-height:1.3}
.cat{margin:0;font-size:.85rem;color:var(--muted)}
.prices{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;margin-top:auto}
.prices s{color:var(--muted);font-size:.95rem}
.price{font-family:"Archivo",Impact,"Arial Narrow",sans-serif;font-stretch:72%;font-weight:900;font-size:2.5rem;line-height:1;color:var(--price)}
.nota{margin:0;font-size:.9rem;border-left:3px solid var(--sticker);padding-left:10px}
.go{display:block;text-align:center;text-decoration:none;font-weight:700;padding:13px 14px;border-radius:10px;background:var(--btn);color:var(--btn-ink)}
.empty{grid-column:1/-1;border:2px dashed var(--line);border-radius:16px;padding:40px 24px;text-align:center;color:var(--muted)}
.empty strong{display:block;color:var(--ink);font-size:1.15rem;margin-bottom:6px}
footer{border-top:2px solid var(--line);padding:24px 0 40px;color:var(--muted);font-size:.88rem}
footer p{margin:0 0 6px;max-width:70ch}
input,select,textarea{font:500 1rem/1.3 "Figtree",system-ui,sans-serif;padding:11px 12px;border-radius:10px;border:2px solid var(--line);background:var(--tag);color:var(--ink);width:100%}
label{display:grid;gap:6px;font-weight:600;font-size:.9rem}
label small{font-weight:400;color:var(--muted)}
.card{background:var(--tag);border:2px solid var(--line);border-radius:16px;padding:20px;margin-bottom:20px;display:grid;gap:14px}
.card h2{margin:0;font-family:"Archivo",Impact,sans-serif;font-stretch:105%;font-weight:800;font-size:1.35rem}
.card p{margin:0}
.head{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
.head div{display:flex;gap:8px;flex-wrap:wrap}
code{background:var(--paper);padding:2px 6px;border-radius:6px;word-break:break-all}
.ok{color:var(--ok);font-weight:700}
.log{margin:0;padding-left:20px;display:grid;gap:4px;font-size:.92rem}
.item{display:grid;grid-template-columns:56px 1fr;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}
.item img,.item .ph{width:56px;height:56px;object-fit:contain;background:#fff;border-radius:8px;border:1px solid var(--line)}
.item strong{display:block;line-height:1.3}
.meta{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:.88rem;color:var(--muted)}
.badge{font-weight:700}
.badge.hidden{color:var(--price)}
.acts{grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap}
.acts button{font:600 .85rem/1 "Figtree",system-ui,sans-serif;padding:9px 12px;border-radius:8px;border:1.5px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}
.acts button.danger{border-color:var(--price);color:var(--price)}
dialog{border:2px solid var(--ink);border-radius:16px;background:var(--tag);color:var(--ink);padding:0;width:min(520px,calc(100vw - 24px))}
dialog::backdrop{background:rgba(10,14,35,.55)}
dialog form{display:grid;gap:14px;padding:22px}
dialog h3{margin:0;font-family:"Archivo",Impact,sans-serif;font-weight:800;font-size:1.4rem}
.row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.check{display:flex;gap:10px;align-items:center;font-weight:600}
.check input{width:auto}
.actions{display:flex;justify-content:flex-end;gap:8px}
.err{color:var(--price);font-weight:600;min-height:1.2em;margin:0}
`;

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">';

const PUBLIC_FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Figtree:wght@400;500;600;700;800&display=swap" rel="stylesheet">';

const PUBLIC_CSS = String.raw`
:root{
  --bg:#F3F4F8;--surface:#FFFFFF;--ink:#16173A;--muted:#5F6382;--line:#E3E5EF;
  --brand:#FF3D2E;--brand-2:#FF8A00;--brand-ink:#FFFFFF;--hot:#FFD60A;--hot-ink:#16173A;
  --navy:#16173A;--navy-2:#24265A;--deal:#00A650;--deal-bg:#E6F7EE;--link:#2D5BFF;
  --shadow:0 1px 2px rgba(22,23,58,.06),0 4px 14px rgba(22,23,58,.06);
  --shadow-hi:0 2px 4px rgba(22,23,58,.08),0 14px 34px rgba(22,23,58,.14);
  color-scheme:light}
@media (prefers-color-scheme:dark){:root{
  --bg:#0D0E24;--surface:#171936;--ink:#EEF0FF;--muted:#A5A9CC;--line:#2A2D58;
  --navy:#08091A;--navy-2:#14163A;--deal:#3DDC84;--deal-bg:#12301F;--link:#8FA8FF;
  --shadow:0 1px 2px rgba(0,0,0,.4);--shadow-hi:0 14px 34px rgba(0,0,0,.5);color-scheme:dark}}
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*{animation:none!important;transition:none!important}}
body{margin:0;background:var(--bg);color:var(--ink);font:400 1rem/1.45 "Figtree",system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}
img{display:block;max-width:100%}
button{font:inherit;color:inherit}
:focus-visible{outline:3px solid var(--hot);outline-offset:2px;border-radius:6px}
.wrap{max-width:1240px;margin:0 auto;padding:0 16px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Barra superior */
.promo-bar{background:var(--navy);color:#fff;font-size:.85rem;font-weight:600;text-align:center;padding:7px 16px}
.promo-bar b{color:var(--hot)}
.hdr{position:sticky;top:0;z-index:20;background:linear-gradient(100deg,var(--brand) 0%,#FF5A1F 55%,var(--brand-2) 100%);color:var(--brand-ink);box-shadow:0 2px 10px rgba(255,61,46,.25)}
.hdr-row{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:20px;padding:12px 0}
.logo{display:flex;align-items:center;gap:10px}
.logo-mark{width:42px;height:42px;border-radius:12px;background:var(--hot);display:grid;place-items:center;transform:rotate(-8deg);box-shadow:0 3px 0 rgba(22,23,58,.25)}
.logo-name{font-family:"Archivo",Impact,sans-serif;font-stretch:115%;font-weight:900;font-size:1.75rem;letter-spacing:-.02em;line-height:1}
.logo-sub{display:block;font-size:.7rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;opacity:.9;margin-top:2px}
.search{display:flex;background:#fff;border-radius:10px;box-shadow:0 2px 6px rgba(22,23,58,.18);overflow:hidden;max-width:640px;width:100%;justify-self:center}
.search input{flex:1;border:0;outline:0;padding:13px 16px;font:500 1rem/1.2 "Figtree",system-ui,sans-serif;color:#16173A;background:#fff;min-width:0}
.search input::placeholder{color:#8A8DA8}
.search button{border:0;background:#fff;border-left:1px solid #E3E5EF;padding:0 16px;cursor:pointer;color:#16173A;display:grid;place-items:center}
.hdr-trust{display:flex;align-items:center;gap:8px;font-size:.85rem;font-weight:700;white-space:nowrap}
.hdr-trust svg{flex:none}
.catnav{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;padding:0 0 10px}
.catnav::-webkit-scrollbar{display:none}
.catnav button{flex:none;border:0;background:transparent;color:#fff;font-weight:600;font-size:.92rem;padding:6px 12px;border-radius:999px;cursor:pointer;opacity:.92}
.catnav button:hover{background:rgba(255,255,255,.16);opacity:1}
.catnav button[aria-pressed="true"]{background:#fff;color:var(--brand);opacity:1}

/* Hero */
.hero{position:relative;margin-top:20px;border-radius:20px;overflow:hidden;min-height:300px;box-shadow:var(--shadow-hi)}
.slide{position:absolute;inset:0;display:grid;grid-template-columns:1.1fr 1fr;align-items:center;gap:24px;padding:40px 80px;color:#fff;opacity:0;visibility:hidden;transition:opacity .6s ease,visibility .6s}
.slide.on{opacity:1;visibility:visible;position:relative}
.s1{background:radial-gradient(circle at 85% 20%,rgba(255,214,10,.35),transparent 45%),linear-gradient(120deg,#16173A,#3A1C71 60%,#FF3D2E)}
.s2{background:radial-gradient(circle at 80% 80%,rgba(255,255,255,.18),transparent 40%),linear-gradient(120deg,#FF3D2E,#FF8A00)}
.s3{background:radial-gradient(circle at 85% 20%,rgba(61,220,132,.3),transparent 45%),linear-gradient(120deg,#0B3D2E,#00A650 70%,#7ED957)}
.kicker{display:inline-block;background:var(--hot);color:var(--hot-ink);font-weight:800;font-size:.8rem;letter-spacing:.06em;text-transform:uppercase;padding:6px 10px;border-radius:6px}
.slide h2{font-family:"Archivo",Impact,sans-serif;font-stretch:110%;font-weight:900;font-size:clamp(2rem,4.6vw,3.4rem);line-height:.98;letter-spacing:-.02em;margin:14px 0 10px}
.slide p{margin:0 0 20px;font-size:1.08rem;opacity:.95;max-width:40ch}
.cta{display:inline-flex;align-items:center;gap:8px;background:#fff;color:#16173A;font-weight:800;padding:13px 22px;border-radius:10px;border:0;cursor:pointer;box-shadow:0 4px 0 rgba(0,0,0,.18);transition:transform .15s}
.cta:hover{transform:translateY(-2px)}
.stack{position:relative;height:230px}
.stack img{position:absolute;width:170px;height:170px;object-fit:contain;background:#fff;border-radius:18px;padding:10px;box-shadow:0 18px 40px rgba(0,0,0,.3)}
.stack img:nth-child(1){left:6%;top:30px;transform:rotate(-8deg)}
.stack img:nth-child(2){left:36%;top:0;z-index:2;width:190px;height:190px}
.stack img:nth-child(3){left:66%;top:40px;transform:rotate(7deg)}
.dots{position:absolute;bottom:14px;left:0;right:0;display:flex;justify-content:center;gap:8px;z-index:3}
.dots button{width:10px;height:10px;border-radius:999px;border:0;background:rgba(255,255,255,.5);cursor:pointer;padding:0;transition:width .3s}
.dots button[aria-current="true"]{width:28px;background:#fff}
.harrow{position:absolute;top:50%;transform:translateY(-50%);z-index:3;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.92);color:#16173A;cursor:pointer;display:grid;place-items:center;box-shadow:var(--shadow)}
.harrow.l{left:12px}.harrow.r{right:12px}

/* Confianza */
.trust{display:grid;grid-template-columns:repeat(4,1fr);gap:0;background:var(--surface);border-radius:14px;box-shadow:var(--shadow);margin:20px 0 8px;overflow:hidden}
.trust div{display:flex;gap:12px;align-items:center;padding:16px 18px;border-right:1px solid var(--line)}
.trust div:last-child{border-right:0}
.trust .ic{flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--deal-bg);color:var(--deal)}
.trust strong{display:block;font-size:.95rem;line-height:1.2}
.trust span{font-size:.82rem;color:var(--muted)}

/* Secciones */
.sec{margin:30px 0 0}
.sec-h{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:14px}
.sec-h h2{margin:0;font-family:"Archivo",Impact,sans-serif;font-stretch:105%;font-weight:850;font-size:1.6rem;letter-spacing:-.01em;display:flex;align-items:center;gap:10px}
.sec-h a,.sec-h button.lnk{color:var(--link);font-weight:700;font-size:.95rem;background:none;border:0;cursor:pointer;padding:0}
.flash-badge{display:inline-flex;align-items:center;gap:6px;background:var(--brand);color:#fff;font-family:"Figtree",sans-serif;font-size:.78rem;font-weight:800;letter-spacing:.04em;text-transform:uppercase;padding:5px 9px;border-radius:6px}
.flash-badge::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--hot);animation:pulse 1.4s infinite}
@keyframes pulse{50%{opacity:.25}}

/* Carrusel */
.rail-wrap{position:relative}
.rail{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(200px,1fr);gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:4px 2px 10px}
.rail::-webkit-scrollbar{display:none}
.rail>*{scroll-snap-align:start}
@media (min-width:1000px){.rail{grid-auto-columns:calc((100% - 70px)/6)}}
.rarrow{position:absolute;top:40%;z-index:2;width:42px;height:42px;border-radius:50%;border:0;background:var(--surface);color:var(--ink);box-shadow:var(--shadow-hi);cursor:pointer;display:grid;place-items:center}
.rarrow.l{left:-14px}.rarrow.r{right:-14px}

/* Categorías */
.cats{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px}
.catc{background:var(--surface);border:0;border-radius:14px;box-shadow:var(--shadow);padding:14px 10px 12px;text-align:center;cursor:pointer;transition:transform .15s,box-shadow .15s;display:grid;justify-items:center;gap:8px}
.catc:hover{transform:translateY(-3px);box-shadow:var(--shadow-hi)}
.catc .ci{width:72px;height:72px;border-radius:50%;background:#fff;overflow:hidden;border:3px solid var(--bg);box-shadow:0 0 0 2px var(--brand)}
.catc .ci img{width:100%;height:100%;object-fit:contain}
.catc strong{font-size:.9rem;line-height:1.2}
.catc span{font-size:.78rem;color:var(--muted)}

/* Tarjeta de producto */
.card{position:relative;display:flex;flex-direction:column;background:var(--surface);border-radius:12px;box-shadow:var(--shadow);overflow:hidden;transition:box-shadow .2s,transform .2s;min-width:0}
.card:hover{box-shadow:var(--shadow-hi);transform:translateY(-2px)}
.card .pic{position:relative;background:#fff;aspect-ratio:1;border-bottom:1px solid var(--line)}
.card .pic img{width:100%;height:100%;object-fit:contain;padding:10px;transition:transform .3s}
.card:hover .pic img{transform:scale(1.04)}
.ribbon{position:absolute;top:10px;left:0;background:var(--brand);color:#fff;font-weight:800;font-size:.8rem;padding:4px 10px 4px 8px;border-radius:0 6px 6px 0}
.ribbon.hot{background:var(--hot);color:var(--hot-ink)}
.card .body{display:flex;flex-direction:column;gap:6px;padding:12px 14px 14px;flex:1}
.storeb{display:inline-flex;align-items:center;gap:6px;font-size:.78rem;font-weight:700;color:var(--muted)}
.storeb i{width:8px;height:8px;border-radius:50%}
.card h3{margin:0;font-size:.92rem;font-weight:500;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:2.6em}
.was{color:var(--muted);font-size:.85rem;text-decoration:line-through}
.now{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px}
.now strong{font-size:1.55rem;font-weight:500;letter-spacing:-.01em;line-height:1.1}
.pct{color:var(--deal);font-weight:700;font-size:.95rem}
.save{font-size:.8rem;font-weight:700;color:var(--deal)}
.code{align-self:flex-start;font-size:.78rem;font-weight:700;background:var(--hot);color:var(--hot-ink);border-radius:6px;padding:3px 7px}
.go{margin-top:auto;display:block;text-align:center;font-weight:800;font-size:.92rem;padding:11px 12px;border-radius:9px;background:var(--brand);color:#fff;transition:filter .15s}
.go:hover{filter:brightness(1.08)}
.card .stretch::after{content:"";position:absolute;inset:0;z-index:1}
.card .go{position:relative;z-index:2}

.vbtn{position:absolute;right:8px;bottom:8px;z-index:3;display:inline-flex;align-items:center;gap:5px;border:0;border-radius:999px;padding:7px 11px 7px 9px;background:rgba(22,23,58,.82);color:#fff;font-weight:700;font-size:.78rem;cursor:pointer;backdrop-filter:blur(4px);box-shadow:0 2px 8px rgba(0,0,0,.25);transition:background .15s}
.vbtn:hover{background:var(--brand)}
.reel{border:0;padding:0;background:transparent;max-width:none;max-height:none;width:100%;height:100%}
.reel::backdrop{background:rgba(8,9,26,.86)}
.reel-box{position:relative;margin:auto;height:100%;max-height:100dvh;display:flex;flex-direction:column;justify-content:center;gap:12px;width:min(420px,100%);padding:16px}
.reel-media{position:relative;aspect-ratio:9/16;max-height:72dvh;width:auto;margin:0 auto;background:#000;border-radius:18px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.6)}
.reel-media video,.reel-media iframe{width:100%;height:100%;border:0;display:block;object-fit:cover}
.reel-info{background:var(--surface);color:var(--ink);border-radius:14px;padding:12px 14px;display:grid;gap:6px}
.reel-info .rt{margin:0;font-size:.9rem;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.reel-x{position:absolute;top:8px;right:8px;z-index:2;width:42px;height:42px;border-radius:50%;border:0;background:#fff;color:#16173A;font-size:1.4rem;line-height:1;cursor:pointer;box-shadow:var(--shadow-hi)}

.feat{margin-top:20px;display:grid;grid-template-columns:minmax(0,320px) 1fr;gap:24px;align-items:center;background:var(--surface);border-radius:20px;box-shadow:var(--shadow-hi);padding:20px;border:3px solid var(--hot)}
.feat[hidden]{display:none}
.feat .fpic{position:relative;background:#fff;border-radius:14px;aspect-ratio:1;overflow:hidden}
.feat .fpic img{width:100%;height:100%;object-fit:contain;padding:8px}
.feat .fk{display:inline-block;background:var(--hot);color:var(--hot-ink);font-weight:800;font-size:.78rem;letter-spacing:.05em;text-transform:uppercase;padding:5px 9px;border-radius:6px}
.feat h2{margin:10px 0 8px;font-size:1.35rem;line-height:1.25}
.feat .now strong{font-size:2.2rem}
.feat .go{display:inline-block;margin-top:14px;padding:14px 26px;font-size:1rem}
@media (max-width:680px){.feat{grid-template-columns:1fr;padding:14px}.feat .now strong{font-size:1.7rem}}

.cmp{background:var(--surface);border-radius:16px;box-shadow:var(--shadow-hi);padding:18px 18px 8px;margin-bottom:24px;border-top:5px solid var(--brand)}
.cmp[hidden]{display:none}
.cmp-h{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 14px;margin-bottom:6px}
.cmp-h h2{margin:0;font-family:"Archivo",Impact,sans-serif;font-stretch:105%;font-weight:850;font-size:1.35rem}
.cmp-h p{margin:0;color:var(--muted);font-size:.85rem}
.cmp-row{display:grid;grid-template-columns:150px 64px 1fr auto;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line)}
.cmp-row:first-of-type{border-top:0}
.cmp-row.best{background:linear-gradient(90deg,var(--deal-bg),transparent 70%);border-radius:10px;padding-left:8px;padding-right:8px}
.cmp-st{display:flex;align-items:center;gap:8px;font-weight:800;font-size:.95rem}
.cmp-st i{width:10px;height:10px;border-radius:50%;flex:none}
.cmp-row img{width:64px;height:64px;object-fit:contain;background:#fff;border-radius:8px;border:1px solid var(--line)}
.cmp-t{min-width:0}
.cmp-t a{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:.9rem;line-height:1.3}
.cmp-t small{color:var(--muted);font-size:.78rem}
.cmp-p{text-align:right;display:grid;justify-items:end;gap:4px}
.cmp-p strong{font-size:1.3rem;font-weight:600;white-space:nowrap}
.cmp-p .go{padding:8px 14px;font-size:.85rem;margin:0}
.cmp-badge{margin-left:6px;background:var(--deal);color:#fff;font-weight:800;font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;padding:3px 8px;border-radius:999px}.cmp-rec{display:inline-block;margin:0 0 5px;background:#FFE600;color:#2D3277;font-weight:800;font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;padding:3px 8px;border-radius:999px}.cmp-row.rec{background:linear-gradient(90deg,#FFF8CC,transparent 75%);border:2px solid #FFE600;border-radius:12px;padding-left:10px;padding-right:10px;margin:4px 0}.cmp-row.rec+.cmp-row{border-top:0}.cmp-perks{display:block;margin-top:4px;font-size:.8rem;font-weight:700;color:#00A650}.cmp-row.rec .go{font-size:1rem;padding:12px 18px;box-shadow:0 3px 10px rgba(0,0,0,.18)}
.cmp-none{color:var(--muted);font-size:.88rem;grid-column:2/-1}
.cmp-load{height:14px;border-radius:7px;background:linear-gradient(90deg,var(--line),var(--bg),var(--line));background-size:200% 100%;animation:shim 1.2s infinite;grid-column:2/-1}
@keyframes shim{to{background-position:-200% 0}}
@media (max-width:680px){.cmp-row{grid-template-columns:52px 1fr;grid-template-areas:"st st" "img t" "p p";gap:6px 10px}.cmp-st{grid-area:st}.cmp-row img{grid-area:img;width:52px;height:52px}.cmp-t{grid-area:t}.cmp-p{grid-area:p;display:flex;justify-content:space-between;align-items:center}.cmp-none,.cmp-load{grid-column:1/-1}}

/* Listado principal */
.layout{display:grid;grid-template-columns:240px minmax(0,1fr);gap:22px;align-items:start}
.side{position:sticky;top:130px;background:var(--surface);border-radius:14px;box-shadow:var(--shadow);padding:18px}
.side h3{margin:0 0 10px;font-size:1rem}
.side h4{margin:16px 0 8px;font-size:.82rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
.opt{display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;background:none;border:0;padding:7px 8px;border-radius:8px;cursor:pointer;font-size:.92rem}
.opt:hover{background:var(--bg)}
.opt[aria-pressed="true"]{background:var(--brand);color:#fff;font-weight:700}
.opt small{opacity:.7}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px}
.bar p{margin:0;color:var(--muted);font-size:.95rem}
.bar p b{color:var(--ink)}
.bar select{font:600 .92rem "Figtree",sans-serif;padding:9px 12px;border-radius:9px;border:1px solid var(--line);background:var(--surface);color:var(--ink)}
.mfilters{display:none;gap:8px;overflow-x:auto;scrollbar-width:none;margin-bottom:12px}
.mfilters::-webkit-scrollbar{display:none}
.mfilters button{flex:none;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:8px 12px;font-weight:600;font-size:.88rem;cursor:pointer}
.mfilters button[aria-pressed="true"]{background:var(--brand);border-color:var(--brand);color:#fff}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}
.more{display:block;margin:22px auto 0;border:2px solid var(--brand);background:transparent;color:var(--brand);font-weight:800;padding:12px 26px;border-radius:10px;cursor:pointer}
.more:hover{background:var(--brand);color:#fff}
.empty{grid-column:1/-1;background:var(--surface);border-radius:14px;padding:40px 24px;text-align:center;color:var(--muted)}
.empty strong{display:block;color:var(--ink);font-size:1.15rem;margin-bottom:6px}

/* Cómo funciona */
.how{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.how div{background:var(--surface);border-radius:14px;box-shadow:var(--shadow);padding:20px}
.how b{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:var(--brand);color:#fff;font-family:"Archivo",sans-serif;font-weight:900;margin-bottom:10px}
.how h3{margin:0 0 4px;font-size:1.05rem}
.how p{margin:0;color:var(--muted);font-size:.92rem}

/* Pie */
.foot{margin-top:48px;background:var(--navy);color:#C9CBE6;padding:36px 0 28px;font-size:.9rem}
.foot-grid{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:28px}
.foot h4{color:#fff;margin:0 0 10px;font-size:.95rem}
.foot p{margin:0 0 8px;max-width:60ch}
.foot ul{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.foot .logo-name{color:#fff;font-size:1.5rem}
.foot-bottom{border-top:1px solid rgba(255,255,255,.12);margin-top:26px;padding-top:16px;font-size:.82rem;color:#9497BC}
.pop{display:flex;flex-wrap:wrap;gap:8px}
.pop a{background:var(--surface);border-radius:999px;padding:8px 14px;font-weight:600;font-size:.9rem;box-shadow:var(--shadow)}
.pop a:hover{background:var(--brand);color:#fff}
.pop a.popc{background:var(--navy);color:#fff}
.shr{position:relative;z-index:2;display:flex;align-items:center;justify-content:center;gap:6px;border:1.5px solid #25D366;background:transparent;color:#128C3E;font-weight:800;font-size:.82rem;padding:7px 10px;border-radius:9px;cursor:pointer}
.shr:hover{background:#25D366;color:#073B1C}
.hdr-act{display:flex;align-items:center;gap:14px}
.bell{display:inline-flex;align-items:center;gap:7px;border:0;background:#fff;color:var(--brand);font-weight:800;font-size:.88rem;padding:9px 14px;border-radius:999px;cursor:pointer;box-shadow:0 2px 6px rgba(22,23,58,.18)}
.bell:hover{background:var(--hot);color:var(--hot-ink)}
.av{border:0;padding:0;border-radius:18px;width:min(460px,calc(100vw - 24px));background:var(--surface);color:var(--ink);box-shadow:var(--shadow-hi)}
.av::backdrop{background:rgba(8,9,26,.6)}
.av-box{position:relative;padding:22px;display:grid;gap:12px;margin:0}
.av-box h3{margin:0;font-family:"Archivo",Impact,sans-serif;font-weight:850;font-size:1.35rem;padding-right:36px}
.av-box p{margin:0;color:var(--muted);font-size:.93rem}
.av-x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:50%;border:0;background:var(--bg);font-size:1.3rem;cursor:pointer;color:var(--ink)}
.av-opt{display:flex;gap:10px;align-items:flex-start;background:var(--bg);border-radius:12px;padding:12px;font-weight:600;cursor:pointer}
.av-opt input{margin-top:3px;width:18px;height:18px;accent-color:var(--brand)}
.av-opt small{display:block;font-weight:400;color:var(--muted)}
.av-in{display:grid;gap:6px;font-weight:600;font-size:.9rem}
.av-in input{font:500 1rem "Figtree",sans-serif;padding:11px 12px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
.av-btn{border:0;background:var(--brand);color:#fff;font-weight:800;font-size:1rem;padding:13px;border-radius:10px;cursor:pointer}
.av-btn.sec{background:transparent;color:var(--muted);font-weight:600;font-size:.88rem;padding:6px}
.av-list{display:grid;gap:6px}
.av-list div{display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--bg);border-radius:10px;padding:8px 10px;font-size:.9rem}
.av-list button{border:0;background:none;color:var(--price);font-weight:700;cursor:pointer}
.cmp-bell{border:0;background:var(--hot);color:var(--hot-ink);font-weight:800;font-size:.85rem;padding:7px 12px;border-radius:999px;cursor:pointer}
.toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:40;background:var(--navy);color:#fff;padding:12px 18px;border-radius:12px;font-weight:600;box-shadow:var(--shadow-hi);max-width:calc(100vw - 32px)}
@media (max-width:680px){.hdr-act{position:absolute;top:12px;right:16px}.hdr-act .hdr-trust{display:none}.bell span{display:none}.bell{padding:9px}}
.totop{position:fixed;right:16px;bottom:16px;z-index:30;width:48px;height:48px;border-radius:50%;border:0;background:var(--navy);color:#fff;box-shadow:var(--shadow-hi);cursor:pointer;display:grid;place-items:center;opacity:0;pointer-events:none;transition:opacity .2s}
.totop.show{opacity:1;pointer-events:auto}

@media (max-width:980px){
  .layout{grid-template-columns:minmax(0,1fr)}
  .side{display:none}
  .mfilters{display:flex}
  .trust{grid-template-columns:repeat(2,1fr)}
  .trust div:nth-child(2){border-right:0}
  .trust div:nth-child(-n+2){border-bottom:1px solid var(--line)}
  .hdr-trust{display:none}
  .hdr-row{grid-template-columns:auto 1fr}
  .foot-grid{grid-template-columns:1fr}
}
@media (max-width:680px){
  .hdr-row{grid-template-columns:1fr;gap:10px;padding:10px 0}
  .logo-mark{width:34px;height:34px}
  .logo-name{font-size:1.45rem}
  .logo-sub{display:none}
  .slide{grid-template-columns:1fr;padding:26px 22px 44px}
  .stack{display:none}
  .hero{min-height:0}
  .harrow{display:none}
  .trust div{padding:12px}
  .trust span{display:none}
  .promo-bar .x{display:none}
  .trust .ic{width:34px;height:34px}
  .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .rail{grid-auto-columns:46%}
  .rarrow{display:none}
  .card .body{padding:10px}
  .now strong{font-size:1.25rem}
  .how{grid-template-columns:1fr}
  .sec-h h2{font-size:1.3rem}
  .side{top:auto}
}
`;

const PUBLIC_JS = String.raw`
(function(){
  var STORES={ml:{n:'Mercado Libre',c:'#F2C200'},amazon:{n:'Amazon',c:'#FF9900'},ali:{n:'AliExpress',c:'#E43225'},carrefour:{n:'Carrefour',c:'#1E5BC6'},dia:{n:'Día',c:'#D2232A'},fravega:{n:'Frávega',c:'#6B2C91'},cetrogar:{n:'Cetrogar',c:'#E2001A'},oncity:{n:'OnCity',c:'#0072CE'},temu:{n:'Temu',c:'#FB7701'},otra:{n:'Otra tienda',c:'#7A8199'},jumbo:{n:'Jumbo',c:'#00A650'},easy:{n:'Easy',c:'#E30613'},naldo:{n:'Naldo',c:'#F26522'},motorola:{n:'Motorola',c:'#001428'},whirlpool:{n:'Whirlpool',c:'#EEB111'},electrolux:{n:'Electrolux',c:'#041E42'},farmacity:{n:'Farmacity',c:'#0072BC'}};
  var raw=JSON.parse(document.getElementById('data').textContent);
  var promos=raw.map(function(p){var t=p.tienda;if(t==='otra'||!STORES[t]){var L=p.link||'';if(/temu\./i.test(L))t='temu';else if(/cetrogar\.com/i.test(L))t='cetrogar';else if(/oncity\.com/i.test(L))t='oncity';else if(/fravega\.com/i.test(L))t='fravega';else if(/mercadolibre\.com/i.test(L))t='ml'}if(!STORES[t])t='otra';
    var off=(p.precioAntes>p.precio&&p.precio>0)?Math.round((1-p.precio/p.precioAntes)*100):0;
    return {t:t,titulo:p.titulo||'',link:p.link,precio:p.precio||0,antes:off?p.precioAntes:0,off:off,img:p.imagen||'',cat:p.categoria||'',nota:p.nota||'',fecha:p.fecha||0,video:p.video||'',id:p.id||'',h:p.h||0}});
  promos.forEach(function(p,i){p.i=i});
  var money=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0});
  var state={cat:'all',store:'all',min:0,q:'',sort:'off',shown:24};
  var PAGE=24;
  function $(id){return document.getElementById(id)}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function norm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')}
  function byOff(a,b){return b.off-a.off}
  function ppath(p){var s=norm(p.titulo).replace(/[^a-z0-9]+/g,' ').trim().split(' ').join('-').slice(0,70).replace(/-+$/,'');return '/p/'+(s||'oferta')+'-'+p.id}
  function shortT(t){t=String(t||'');return t.length>60?t.slice(0,60).replace(/\s+\S*$/,'')+'…':t}
  function slugQ(q){return norm(q).replace(/[^a-z0-9]+/g,' ').trim().split(' ').join('-').slice(0,60)}
  async function share(path,text){var rc='';try{rc=localStorage.getItem('ofcode')||''}catch(e){}var u=location.origin+path+(rc?(path.indexOf('?')>=0?'&':'?')+'ref='+rc:'');try{if(navigator.share){await navigator.share({title:'Ofertón',text:text,url:u});return}}catch(e){if(e&&e.name==='AbortError')return}window.open('https://wa.me/?text='+encodeURIComponent(text+' '+u),'_blank','noopener')}
  document.addEventListener('click',function(e){var b=e.target.closest('[data-share]');if(!b)return;e.preventDefault();share(b.getAttribute('data-share'),b.getAttribute('data-st')||'Mirá esto en Ofertón')});

  function card(p,opts){
    var s=STORES[p.t];
    var ribbon=p.off>=60?'<span class="ribbon hot">OFERTÓN</span>':(p.off>=30?'<span class="ribbon">OFERTA</span>':'');
    var save=p.antes?p.antes-p.precio:0;
    var code=(p.nota.match(/c[oó]digo\s+([a-z0-9]{5,})/i)||[])[1];
    var cta='Ver oferta';
    return '<article class="card">'+
      '<div class="pic">'+(p.img?'<img src="'+esc(p.img)+'" alt="" loading="lazy" decoding="async">':'')+ribbon+(p.h?'<span class="hbadge">📉 Mínimo en 30 días</span>':'')+(p.video?'<button class="vbtn" data-video="'+p.i+'" aria-label="Ver video de '+esc(p.titulo)+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Ver video</button>':'')+'</div>'+
      '<div class="body">'+
        '<span class="storeb"><i style="background:'+s.c+'"></i>'+esc(s.n)+'</span>'+
        '<h3><a class="stretch" href="'+esc(p.link)+'" target="_blank" rel="sponsored nofollow noopener">'+esc(p.titulo)+'</a></h3>'+
        (p.antes?'<span class="was">'+money.format(p.antes)+'</span>':'')+
        '<div class="now"><strong>'+money.format(p.precio)+'</strong>'+(p.off>=1?'<span class="pct">'+p.off+'% OFF</span>':'')+'</div>'+
        (save>=1000&&!(opts&&opts.compact)?'<span class="save">Ahorrás '+money.format(save)+'</span>':'')+
        (code?'<span class="code">Código: '+esc(code)+'</span>':'')+
        '<a class="go" href="'+esc(p.link)+'" target="_blank" rel="sponsored nofollow noopener" tabindex="-1">'+esc(cta)+'</a>'+
        '<button class="shr" type="button" data-share="'+esc(ppath(p))+'" data-st="'+esc(shortT(p.titulo)+' a '+money.format(p.precio))+'">Compartir</button>'+
      '</div></article>';
  }

  // Categorías
  var cc={};promos.forEach(function(p){if(p.cat)cc[p.cat]=(cc[p.cat]||0)+1});
  var cats=Object.keys(cc).sort(function(a,b){return cc[b]-cc[a]});
  function catImg(c){var best=promos.filter(function(p){return p.cat===c&&p.img}).sort(byOff)[0];return best?best.img:''}

  // Barra de categorías (header)
  function renderCatnav(){
    $('catnav').innerHTML='<button data-cat="all" aria-pressed="'+(state.cat==='all')+'">Todas las ofertas</button>'+
      cats.map(function(c){return '<button data-cat="'+esc(c)+'" aria-pressed="'+(state.cat===c)+'">'+esc(c)+'</button>'}).join('');
  }

  // Hero
  function heroSlides(){
    var top=promos.slice().sort(byOff);
    var maxOff=top.length?top[0].off:0;
    var temu=promos.filter(function(p){return p.t==='temu'}).sort(byOff);
    var ml=promos.filter(function(p){return p.t==='ml'}).sort(byOff);
    var imgs=function(list){return list.filter(function(p){return p.img}).slice(0,3).map(function(p){return '<img src="'+esc(p.img)+'" alt="">'}).join('')};
    var slides=[];
    slides.push({k:'Las ofertas que todos buscan',h:'Hasta '+maxOff+'% OFF<br>hoy en Ofertón',p:promos.length+' ofertas de las mejores tiendas online de Argentina, revisadas todos los días.',b:'Ver las mejores',act:'top',cls:'s1',im:imgs(top)});
    if(ml.length)slides.push({k:'Mercado Libre',h:'Ofertas de<br>Mercado Libre',p:ml.length+' productos con descuento, con la compra protegida de siempre.',b:'Ver ofertas',act:'store:ml',cls:'s2',im:imgs(ml)});
    if(temu.length){var code=((temu[0].nota||'').match(/c[oó]digo\s+([a-z0-9]{5,})/i)||[])[1];
      slides.push({k:'Temu',h:'Hasta '+temu[0].off+'% OFF<br>en Temu',p:temu.length+' productos'+(code?' · Usá el código '+code+' para tu descuento de bienvenida.':'.'),b:'Ver ofertas de Temu',act:'store:temu',cls:'s3',im:imgs(temu)});}
    return slides;
  }
  var cur=0,timer=null,slides=[];
  function renderHero(){
    slides=heroSlides();
    $('hero').innerHTML=slides.map(function(s,i){return '<div class="slide '+s.cls+(i===0?' on':'')+'" role="group" aria-roledescription="diapositiva" aria-label="'+(i+1)+' de '+slides.length+'">'+
      '<div><span class="kicker">'+esc(s.k)+'</span><h2>'+s.h+'</h2><p>'+esc(s.p)+'</p><button class="cta" data-act="'+s.act+'">'+esc(s.b)+' →</button></div>'+
      '<div class="stack" aria-hidden="true">'+s.im+'</div></div>'}).join('')+
      (slides.length>1?'<button class="harrow l" data-go="-1" aria-label="Anterior"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6"/></svg></button><button class="harrow r" data-go="1" aria-label="Siguiente"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 6l6 6-6 6"/></svg></button><div class="dots">'+slides.map(function(_,i){return '<button data-dot="'+i+'" aria-label="Ir a la diapositiva '+(i+1)+'" aria-current="'+(i===0)+'"></button>'}).join('')+'</div>':'');
    start();
  }
  function show(i){var n=slides.length;if(!n)return;cur=(i+n)%n;var el=$('hero').querySelectorAll('.slide');el.forEach(function(s,j){s.classList.toggle('on',j===cur)});$('hero').querySelectorAll('[data-dot]').forEach(function(d,j){d.setAttribute('aria-current',j===cur)})}
  function start(){clearInterval(timer);if(slides.length>1&&!matchMedia('(prefers-reduced-motion: reduce)').matches)timer=setInterval(function(){show(cur+1)},6000)}
  $('hero').addEventListener('click',function(e){
    var g=e.target.closest('[data-go]');if(g){show(cur+ +g.getAttribute('data-go'));start();return}
    var d=e.target.closest('[data-dot]');if(d){show(+d.getAttribute('data-dot'));start();return}
    var a=e.target.closest('[data-act]');if(a){var v=a.getAttribute('data-act');
      if(v==='top'){state.store='all';state.cat='all';state.sort='off'}else if(v.indexOf('store:')===0){state.store=v.slice(6);state.cat='all'}
      state.shown=PAGE;refresh();$('todas').scrollIntoView()}
  });
  $('hero').addEventListener('mouseenter',function(){clearInterval(timer)});
  $('hero').addEventListener('mouseleave',start);

  // Rieles
  function rail(id,list){$(id).innerHTML=list.map(function(p){return card(p,{compact:true})}).join('')}
  document.addEventListener('click',function(e){var r=e.target.closest('[data-rail]');if(!r)return;var el=$(r.getAttribute('data-rail'));el.scrollBy({left:(+r.getAttribute('data-dir'))*el.clientWidth*.9,behavior:'smooth'})});

  // Grilla de categorías
  function renderCats(){
    $('catgrid').innerHTML=cats.map(function(c){var im=catImg(c);return '<button class="catc" data-cat="'+esc(c)+'"><span class="ci">'+(im?'<img src="'+esc(im)+'" alt="" loading="lazy">':'')+'</span><strong>'+esc(c)+'</strong><span>'+cc[c]+' ofertas</span></button>'}).join('');
  }

  // Listado
  function filtered(){
    var q=norm(state.q).trim().split(/\s+/).filter(Boolean);
    var list=promos.filter(function(p){
      if(state.store!=='all'&&p.t!==state.store)return false;
      if(state.cat!=='all'&&p.cat!==state.cat)return false;
      if(state.min&&p.off<state.min)return false;
      if(q.length){var t=norm(p.titulo+' '+p.cat+' '+STORES[p.t].n);for(var i=0;i<q.length;i++)if(t.indexOf(q[i])<0)return false}
      return true;
    });
    var s=state.sort;
    list.sort(s==='low'?function(a,b){return a.precio-b.precio}:s==='high'?function(a,b){return b.precio-a.precio}:s==='new'?function(a,b){return b.fecha-a.fecha}:byOff);
    return list;
  }
  function opt(kind,val,label,count){var on=String(state[kind])===String(val);return '<button class="opt" data-k="'+kind+'" data-v="'+esc(val)+'" aria-pressed="'+on+'"><span>'+esc(label)+'</span>'+(count!=null?'<small>'+count+'</small>':'')+'</button>'}
  function renderSide(){
    var sc={};promos.forEach(function(p){sc[p.t]=(sc[p.t]||0)+1});
    var stores=Object.keys(STORES).filter(function(k){return sc[k]});
    var h='<h3>Filtrar</h3><h4>Tienda</h4>'+opt('store','all','Todas',promos.length)+stores.map(function(k){return opt('store',k,STORES[k].n,sc[k])}).join('')+
      '<h4>Categoría</h4>'+opt('cat','all','Todas',null)+cats.map(function(c){return opt('cat',c,c,cc[c])}).join('')+
      '<h4>Descuento</h4>'+opt('min',0,'Cualquiera',null)+[20,40,60].map(function(m){return opt('min',m,m+'% o más',promos.filter(function(p){return p.off>=m}).length)}).join('');
    $('side').innerHTML=h;
    var m=[['store','all','Todas las tiendas']].concat(stores.map(function(k){return ['store',k,STORES[k].n]})).concat([['min',40,'40% OFF o más']]);
    $('mfilters').innerHTML=m.map(function(x){var on=String(state[x[0]])===String(x[1]);return '<button data-k="'+x[0]+'" data-v="'+esc(x[1])+'" aria-pressed="'+on+'">'+esc(x[2])+'</button>'}).join('');
  }
  function renderGrid(){
    var list=filtered();
    var label=[];if(state.cat!=='all')label.push(state.cat);if(state.store!=='all')label.push(STORES[state.store].n);if(state.q)label.push('“'+state.q+'”');
    $('count').innerHTML='<b>'+list.length+'</b> ofertas'+(label.length?' en '+esc(label.join(' · ')):'');
    $('todas-t').textContent=state.cat!=='all'?state.cat:(state.store!=='all'?'Ofertas de '+STORES[state.store].n:'Todas las ofertas');
    if(!list.length){$('grid').innerHTML='<div class="empty"><strong>No encontramos ofertas con esos filtros</strong>Probá con otra palabra o sacá algún filtro.</div>';$('more').hidden=true;return}
    $('grid').innerHTML=list.slice(0,state.shown).map(function(p){return card(p)}).join('');
    $('more').hidden=list.length<=state.shown;
    $('more').textContent='Ver más ofertas ('+(list.length-state.shown)+')';
  }
  function refresh(){renderCatnav();renderSide();renderGrid()}

  function setFilter(k,v){state[k]=k==='min'?+v:v;state.shown=PAGE;refresh()}
  document.addEventListener('click',function(e){
    var b=e.target.closest('[data-k]');if(b){setFilter(b.getAttribute('data-k'),b.getAttribute('data-v'));return}
    var c=e.target.closest('[data-cat]');if(c&&!c.closest('#hero')){state.cat=c.getAttribute('data-cat');state.shown=PAGE;refresh();$('todas').scrollIntoView();return}
  });
  $('more').addEventListener('click',function(){state.shown+=PAGE;renderGrid()});
  $('sort').addEventListener('change',function(e){state.sort=e.target.value;state.shown=PAGE;renderGrid()});
  // Comparador: precios en vivo de varias tiendas + lo que ya tenemos cargado
  var LIVE=['ml','fravega','cetrogar','oncity'],cmpSeq=0,cmpTimer;
  var ACC=['funda','cable','protector','vidrio','templado','cargador','case','soporte','film','repuesto','adaptador','correa','malla','estuche','lamina','mica','carcasa','replica','compatible','estilo','tipo','skin','sticker','molde','papel','bandeja','rejilla','accesorio','accesorios','kit','repuestos'];
  function localMatches(q,only){
    var toks=norm(q).replace(/[^a-z0-9]+/g,' ').trim().split(' ').filter(function(t){return t.length>=2});
    var acc=ACC.filter(function(a){return toks.indexOf(a)<0});
    var by={};
    promos.forEach(function(p){if(only?p.t!==only:LIVE.indexOf(p.t)>=0)return;var t=' '+norm(p.titulo).replace(/[^a-z0-9]+/g,' ')+' ';
      if(!toks.every(function(k){return t.indexOf(k)>=0}))return;var f=t.indexOf(' '+toks[0]),pa=t.indexOf(' para ');if(pa>=0&&pa<f)return;if(acc.some(function(a){return t.indexOf(' '+a+' ')>=0}))return;
      (by[p.t]=by[p.t]||[]).push({titulo:p.titulo,precio:p.precio,precioAntes:p.antes,imagen:p.img,link:p.link})});
    return Object.keys(by).map(function(k){return {tienda:k,nombre:STORES[k].n,items:by[k].sort(function(a,b){return a.precio-b.precio}).slice(0,4)}});
  }
  // Tiendas destacadas: siempre arriba y con sus ventajas. El cartel "Mejor precio" queda en la que de verdad es más barata.
  var REC=['ml','temu'];
  function recPerks(k){
    if(k==='ml')return 'Compra Protegida · Envíos a todo el país';
    if(k==='temu'){var tp=promos.filter(function(p){return p.t==='temu'&&p.nota})[0];var code=tp&&(tp.nota.match(/c[oó]digo\s+([a-z0-9]{5,})/i)||[])[1];return 'Envío gratis · Devolución gratis'+(code?' · Código '+code:'')}
    return '';
  }
  function cmpRow(t,best,loading,odd,rec){
    var s=STORES[t.tienda]||STORES.otra,it=t.items&&t.items[0];
    var head='<div class="cmp-st"><i style="background:'+s.c+'"></i>'+esc(t.nombre||s.n)+(best?' <span class="cmp-badge">Mejor precio</span>':'')+'</div>';
    if(loading)return '<div class="cmp-row">'+head+'<div class="cmp-load"></div></div>';
    if(!it)return '<div class="cmp-row">'+head+'<div class="cmp-none">'+(t.error?'No pudimos consultar esta tienda ahora.':'No encontramos este producto acá.')+'</div></div>';
    var off=it.precioAntes>it.precio?Math.round((1-it.precio/it.precioAntes)*100):0;
    var more=t.items.length>1?'<small>'+(t.items.length-1)+(t.items.length>2?' opciones':' opción')+' más desde '+money.format(t.items[1].precio)+'</small>':'';
    return '<div class="cmp-row'+(best?' best':'')+(rec?' rec':'')+'">'+head+(it.imagen?'<img src="'+esc(it.imagen)+'" alt="" loading="lazy">':'<span></span>')+
      '<div class="cmp-t">'+(rec?'<span class="cmp-rec">⭐ Recomendado</span><br>':'')+'<a href="'+esc(it.link)+'" target="_blank" rel="sponsored nofollow noopener">'+esc(it.titulo)+'</a>'+(rec&&recPerks(t.tienda)?'<small class="cmp-perks">✓ '+esc(recPerks(t.tienda))+'</small>':'')+more+(odd?'<small style="display:block;color:var(--price)">Precio muy distinto al resto: puede no ser el mismo producto.</small>':'')+'</div>'+
      '<div class="cmp-p"><strong>'+money.format(it.precio)+'</strong>'+(off?'<span class="pct">'+off+'% OFF</span>':'')+
      '<a class="go" href="'+esc(it.link)+'" target="_blank" rel="sponsored nofollow noopener">Ver en '+esc(t.nombre||s.n)+'</a></div></div>';
  }
  function renderCmp(q,list,loading){
    var box=$('cmp');
    var ps=list.filter(function(t){return t.items&&t.items[0]}).map(function(t){return t.items[0].precio}).sort(function(a,b){return a-b});
    var med=ps.length?ps[Math.floor(ps.length/2)]:0;
    function isOdd(t){var it=t.items&&t.items[0];return !!(it&&ps.length>=3&&it.precio<med*0.35)}
    var rows=list.slice().sort(function(a,b){var x=a.items&&a.items[0],y=b.items&&b.items[0];if(!x&&!y)return 0;if(!x)return 1;if(!y)return -1;var ox=isOdd(a),oy=isOdd(b);if(ox!==oy)return ox?1:-1;return x.precio-y.precio});
    var bestP=rows[0]&&rows[0].items&&rows[0].items[0]&&!isOdd(rows[0])?rows[0].items[0].precio:0;
    function isRec(t){return !loading&&REC.indexOf(t.tienda)>=0&&!!(t.items&&t.items[0])}
    rows=rows.filter(isRec).concat(rows.filter(function(t){return !isRec(t)}));
    box.innerHTML='<div class="cmp-h"><h2>Comparador: “'+esc(q)+'”</h2>'+(loading?'':'<span style="display:flex;gap:8px;flex-wrap:wrap"><button class="cmp-bell" type="button" data-alert="'+esc(q)+'" data-best="'+(bestP||'')+'">🔔 Avisame si baja</button><button class="shr" type="button" data-share="/comparar/'+esc(slugQ(q))+'" data-st="Comparé el precio de '+esc(q)+':">Compartir</button></span>')+'<p style="flex-basis:100%">'+(loading?'Consultando precios en las tiendas…':'Precios consultados en vivo. Confirmá el precio final en la tienda.')+'</p></div>'+
      rows.map(function(t){return cmpRow(t,!loading&&bestP&&t.items&&t.items[0]&&t.items[0].precio===bestP,loading&&LIVE.indexOf(t.tienda)>=0&&!t.items,!loading&&isOdd(t),isRec(t))}).join('');
    box.hidden=false;
  }
  function runCmp(q){
    q=String(q||'').trim();var my=++cmpSeq;
    if(norm(q).replace(/[^a-z0-9]/g,'').length<3){$('cmp').hidden=true;return}
    var local=localMatches(q);
    renderCmp(q,LIVE.map(function(k){return {tienda:k,nombre:STORES[k].n}}).concat(local),true);
    fetch('/comparar?q='+encodeURIComponent(q)).then(function(r){return r.json()}).then(function(d){if(my!==cmpSeq)return;var ts=(d.tiendas||[]).map(function(t){if(t.items&&t.items.length)return t;var lm=localMatches(q,t.tienda)[0];return lm?{tienda:t.tienda,nombre:t.nombre,items:lm.items}:t}).filter(function(t){return LIVE.indexOf(t.tienda)>=0||(t.items&&t.items.length)});renderCmp(q,ts.concat(local),false)})
      .catch(function(){if(my!==cmpSeq)return;renderCmp(q,LIVE.map(function(k){return {tienda:k,nombre:STORES[k].n,items:[],error:1}}).concat(local),false)});
  }
  var qi=$('q'),tq;
  qi.addEventListener('input',function(){clearTimeout(tq);clearTimeout(cmpTimer);tq=setTimeout(function(){state.q=qi.value;state.shown=PAGE;renderGrid()},150);cmpTimer=setTimeout(function(){runCmp(qi.value)},900)});
  $('sform').addEventListener('submit',function(e){e.preventDefault();clearTimeout(cmpTimer);state.q=qi.value;state.shown=PAGE;renderGrid();runCmp(qi.value);$('todas').scrollIntoView()});
  (function(){var q0=new URLSearchParams(location.search).get('q');if(q0){qi.value=q0;state.q=q0;setTimeout(function(){renderGrid();runCmp(q0);$('todas').scrollIntoView()},0)}})();
  $('verTop').addEventListener('click',function(){state.sort='off';state.cat='all';state.store='all';state.min=40;$('sort').value='off';state.shown=PAGE;refresh();$('todas').scrollIntoView()});
  var tt=$('totop');addEventListener('scroll',function(){tt.classList.toggle('show',scrollY>900)},{passive:true});
  tt.addEventListener('click',function(){scrollTo({top:0})});

  // Video tipo reel: no se carga nada hasta que la persona toca "Ver video"
  function embed(u){
    var m=u.match(/(?:youtube\.com\/(?:shorts\/|watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/i);
    if(m)return '<iframe src="https://www.youtube.com/embed/'+m[1]+'?autoplay=1&playsinline=1&rel=0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen title="Video del producto"></iframe>';
    m=u.match(/instagram\.com\/(?:reel|reels|p)\/([\w-]+)/i);
    if(m)return '<iframe src="https://www.instagram.com/reel/'+m[1]+'/embed" allowfullscreen title="Video del producto"></iframe>';
    m=u.match(/tiktok\.com\/.*video\/(\d+)/i);
    if(m)return '<iframe src="https://www.tiktok.com/embed/v2/'+m[1]+'" allowfullscreen title="Video del producto"></iframe>';
    return '<video src="'+esc(u)+'" controls autoplay playsinline preload="none"></video>';
  }
  var dlg=$('reel'),lastBtn=null;
  function openReel(p){
    $('reel-media').innerHTML=embed(p.video);
    $('reel-info').innerHTML='<p class="rt">'+esc(p.titulo)+'</p><div class="now"><strong>'+money.format(p.precio)+'</strong>'+(p.off?'<span class="pct">'+p.off+'% OFF</span>':'')+'</div><a class="go" href="'+esc(p.link)+'" target="_blank" rel="sponsored nofollow noopener">Ver oferta en '+esc(STORES[p.t].n)+'</a>';
    if(dlg.showModal)dlg.showModal();else dlg.setAttribute('open','');
  }
  function closeReel(){$('reel-media').innerHTML='';if(dlg.open)dlg.close();if(lastBtn)lastBtn.focus()}
  document.addEventListener('click',function(e){var v=e.target.closest('[data-video]');if(!v)return;e.preventDefault();e.stopPropagation();lastBtn=v;openReel(promos[+v.getAttribute('data-video')])},true);
  $('reel-x').addEventListener('click',closeReel);
  dlg.addEventListener('click',function(e){if(e.target===dlg)closeReel()});
  dlg.addEventListener('close',function(){$('reel-media').innerHTML=''});

  // Oferta destacada cuando llegan desde un link compartido (?o=id)
  (function(){
    var id=new URLSearchParams(location.search).get('o');if(!id)return;
    var p=promos.find(function(x){return x.id===id});if(!p)return;
    var s=STORES[p.t];var code=(p.nota.match(/c[oó]digo\s+([a-z0-9]{5,})/i)||[])[1];
    var f=$('feat');f.hidden=false;
    f.innerHTML='<div class="fpic">'+(p.img?'<img src="'+esc(p.img)+'" alt="">':'')+(p.video?'<button class="vbtn" data-video="'+p.i+'"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>Ver video</button>':'')+'</div>'+
      '<div><span class="fk">La oferta que estabas buscando</span><h2>'+esc(p.titulo)+'</h2>'+
      '<span class="storeb"><i style="background:'+s.c+'"></i>'+esc(s.n)+'</span>'+
      (p.antes?'<div class="was">'+money.format(p.antes)+'</div>':'')+
      '<div class="now"><strong>'+money.format(p.precio)+'</strong>'+(p.off?'<span class="pct">'+p.off+'% OFF</span>':'')+'</div>'+
      (code?'<span class="code">Código: '+esc(code)+'</span><br>':'')+
      '<a class="go" href="'+esc(p.link)+'" target="_blank" rel="sponsored nofollow noopener">Ver oferta en '+esc(s.n)+' →</a></div>';
  })();

  // Avisos push
  var AV=$('av'),avc=$('av-c');
  function toast(m){var t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(t._t);t._t=setTimeout(function(){t.hidden=true},4200)}
  var ios=/iphone|ipad|ipod/i.test(navigator.userAgent),standalone=(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)||navigator.standalone;
  var canPush='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  function u8(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var b=atob(s),o=new Uint8Array(b.length);for(var i=0;i<b.length;i++)o[i]=b.charCodeAt(i);return o}
  async function currentSub(){if(!canPush)return null;var r=await navigator.serviceWorker.getRegistration('/');return r?r.pushManager.getSubscription():null}
  async function ensureSub(){
    var reg=await navigator.serviceWorker.register('/sw.js',{scope:'/'});await navigator.serviceWorker.ready;
    var perm=await Notification.requestPermission();if(perm!=='granted')throw new Error('Para recibir avisos tenés que permitir las notificaciones en tu navegador.');
    var s=await reg.pushManager.getSubscription();if(s)return s;
    var k=(await (await fetch('/push/key')).json()).key;
    return reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8(k)});
  }
  async function post(p,b){var r=await fetch(p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});var d=await r.json().catch(function(){return{}});if(!r.ok)throw new Error(d.error||'No se pudo guardar.');return d}
  function noPushHtml(){return ios&&!standalone?'<h3 id="av-t">Avisos en iPhone</h3><p>En iPhone, los avisos funcionan cuando agregás Ofertón a tu pantalla de inicio:</p><p><b>1.</b> Tocá el botón Compartir de Safari.<br><b>2.</b> Elegí “Agregar a inicio”.<br><b>3.</b> Abrí Ofertón desde ese ícono y tocá 🔔 Avisos.</p>':'<h3 id="av-t">Avisos</h3><p>Tu navegador no permite notificaciones. Probá con Chrome, Edge o Firefox.</p>'}
  async function openAvisos(){
    if(!canPush){avc.innerHTML=noPushHtml();AV.showModal();return}
    avc.innerHTML='<h3 id="av-t">Avisos de ofertas</h3><p>Cargando…</p>';AV.showModal();
    var s=await currentSub(),me={diario:true,alertas:[]};
    if(s){try{me=await post('/push/me',{endpoint:s.endpoint});if(me.nuevo)me.diario=true}catch(e){}}
    avc.innerHTML='<h3 id="av-t">Avisos de ofertas</h3><p>Te avisamos con una notificación en este dispositivo. No te pedimos email, teléfono ni datos personales.</p>'+
      '<label class="av-opt"><input type="checkbox" id="av-d"'+(me.diario?' checked':'')+'><span>Resumen diario<small>Las 5 mejores ofertas del día, a las 18 hs.</small></span></label>'+
      '<div><b style="font-size:.9rem">Tus alertas de precio</b><div class="av-list" id="av-l">'+((me.alertas||[]).length?me.alertas.map(function(a){return '<div><span>'+esc(a.q)+(a.max?' · hasta '+money.format(a.max):'')+'</span><button type="button" data-del="'+esc(a.q)+'">Quitar</button></div>'}).join(''):'<p style="font-size:.85rem">Todavía no tenés. Buscá un producto y tocá “🔔 Avisame si baja” en el comparador.</p>')+'</div></div>'+
      '<button class="av-btn" type="button" id="av-save">'+(s?'Guardar':'Activar avisos')+'</button>'+(s?'<button class="av-btn sec" type="button" id="av-off">Desactivar todos los avisos</button>':'');
  }
  function openAlert(q,best){
    if(!canPush){avc.innerHTML=noPushHtml();AV.showModal();return}
    var sug=best?Math.floor(best*0.95/100)*100:'';
    avc.innerHTML='<h3 id="av-t">🔔 Avisame si baja</h3><p>Te mandamos una notificación cuando “'+esc(q)+'” esté por debajo del precio que elijas, en cualquiera de las tiendas.</p>'+
      (best?'<p>Hoy el mejor precio es <b>'+money.format(best)+'</b>.</p>':'')+
      '<label class="av-in">Avisame cuando cueste menos de<input id="av-max" type="number" inputmode="numeric" min="1" step="100" value="'+sug+'" placeholder="Ej: 2500000"></label>'+
      '<label class="av-opt"><input type="checkbox" id="av-d2" checked><span>También quiero el resumen diario<small>Las 5 mejores ofertas, a las 18 hs.</small></span></label>'+
      '<button class="av-btn" type="button" id="av-alert" data-q="'+esc(q)+'">Crear aviso</button>';
    AV.showModal();
  }
  avc.addEventListener('click',async function(e){
    var b=e.target.closest('button');if(!b)return;
    try{
      if(b.id==='av-save'){b.disabled=true;var s=await ensureSub();await post('/push/subscribe',{sub:s.toJSON(),diario:$('av-d').checked});AV.close();toast('Listo: los avisos quedaron activados en este dispositivo.');clubPush()}
      else if(b.id==='av-alert'){b.disabled=true;var s2=await ensureSub();await post('/push/subscribe',{sub:s2.toJSON(),diario:$('av-d2').checked,alerta:{q:b.getAttribute('data-q'),max:+$('av-max').value||0}});AV.close();toast('Aviso creado. Te avisamos si baja de precio.');clubPush()}
      else if(b.id==='av-off'){var s3=await currentSub();if(s3){await post('/push/unsubscribe',{endpoint:s3.endpoint});await s3.unsubscribe()}AV.close();toast('Desactivaste los avisos.')}
      else if(b.hasAttribute('data-del')){var s4=await currentSub();if(s4){await post('/push/delete-alert',{endpoint:s4.endpoint,q:b.getAttribute('data-del')});b.parentNode.remove()}}
    }catch(err){b.disabled=false;toast(err.message||'No se pudo completar.')}
  });
  $('bell').addEventListener('click',function(){openAvisos()});
  document.addEventListener('click',function(e){var b=e.target.closest('[data-alert]');if(b)openAlert(b.getAttribute('data-alert'),+b.getAttribute('data-best')||0)});

  // Club Ofertón (puntos, relámpago)
  function gs(k){try{return localStorage.getItem(k)||''}catch(e){return ''}}
  var clubT=gs('ofclub');
  function clubPush(){if(!clubT)return;post('/club/push',{t:clubT}).then(function(d){if(d.ok){$('clubpts').textContent=d.points+' pts';toast('¡Sumaste 30 puntos del Club por activar los avisos!')}}).catch(function(){})}
  function flashCards(list){return list.map(function(r){var off=r.precioAntes>r.precio?Math.round((1-r.precio/r.precioAntes)*100):0;var p={t:STORES[r.tienda]?r.tienda:'otra',titulo:r.titulo||'',link:r.link,precio:r.precio,antes:off?r.precioAntes:0,off:off,img:r.imagen||'',cat:'',nota:'',fecha:0,video:'',id:r.id,i:-1,h:0};return card(p,{compact:true}).replace('<div class="body">','<div class="body"><span class="fltime">⚡ Exclusiva hasta las '+new Date(r.hasta).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})+'</span>')}).join('')}
  async function clubInit(){
    var ban=$('clubban'),fr=$('relam');
    if(!clubT){if(fr)fr.outerHTML='<div class="flashlock"><div><b>⚡ Hay '+fr.getAttribute('data-n')+' ofertas relámpago ahora</b><p>Durante las primeras horas son solo para los miembros del Club. Unirte es gratis.</p></div><a href="/club">Unirme gratis</a></div>';return}
    try{
      var d=await post('/club/me',{t:clubT});
      try{localStorage.setItem('ofcode',d.code)}catch(e){}
      $('clubpts').textContent=d.points+' pts';
      if(ban)ban.innerHTML='<div><span class="kicker">Club Ofertón · nivel '+esc(d.nivel)+'</span><h2><span class="pts">'+d.points+'</span> puntos</h2><p>'+(d.got&&d.got.length?'✨ '+esc(d.got.join(' · '))+'. ':'')+(d.proximo?'Te faltan '+(d.proximo.min-d.points)+' para '+esc(d.proximo.n)+'. ':'')+'Tenés '+d.chances+' chances en el sorteo del mes. Compartí ofertas y sumá más.</p></div><a class="cta" href="/club">Ver mi Club →</a>';
      if(fr){if(d.relampago&&d.relampago.length)fr.innerHTML=flashCards(d.relampago);else{var sec=fr.closest('section');if(sec)sec.hidden=true}}
    }catch(e){if(/cuenta/.test(e.message||'')){try{localStorage.removeItem('ofclub')}catch(x){}}}
  }
  clubInit();

  // Inicio
  $('stat-n').textContent=promos.length;
  renderHero();
  var top=promos.slice().sort(byOff);
  rail('flash',top.slice(0,12));
  var recent=promos.slice().sort(function(a,b){return b.fecha-a.fecha});
  var used={};top.slice(0,12).forEach(function(p){used[p.link+p.titulo]=1});
  rail('nuevas',recent.filter(function(p){return !used[p.link+p.titulo]}).slice(0,12));
  renderCats();
  refresh();
})();
`;

const ICONS = {
  check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  store: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9l1.5-5h13L20 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/></svg>',
  wallet: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/></svg>',
  clock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
  tag: '<svg width="24" height="24" viewBox="0 0 24 24" fill="#16173A"><path d="M3 12.2V4.5A1.5 1.5 0 0 1 4.5 3h7.7a1.5 1.5 0 0 1 1 .44l7.4 7.4a1.5 1.5 0 0 1 0 2.12l-7.7 7.7a1.5 1.5 0 0 1-2.12 0l-7.4-7.4a1.5 1.5 0 0 1-.38-1.06z"/><circle cx="8" cy="8" r="1.8" fill="#FFD60A"/></svg>',
  up: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
  left: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6"/></svg>',
  right: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 6l6 6-6 6"/></svg>'
};

function railSection(id, title, extra) {
  return '<section class="sec" aria-labelledby="' + id + '-t"><div class="sec-h"><h2 id="' + id + '-t">' + title + '</h2>' + (extra || '') + '</div>' +
    '<div class="rail-wrap"><button class="rarrow l" data-rail="' + id + '" data-dir="-1" aria-label="Anterior">' + ICONS.left + '</button>' +
    '<div class="rail" id="' + id + '"></div>' +
    '<button class="rarrow r" data-rail="' + id + '" data-dir="1" aria-label="Siguiente">' + ICONS.right + '</button></div></section>';
}

async function publicPage(env, url) {
  const site = await getSite(env);
  const allPromos = await getPromos(env);
  const hf = new Set(((await env.PROMOS.get('histflags', 'json')) || {}).min || []);
  const nFlash = allPromos.filter(p => isFlash(p) && p.publicado !== false && p.activo !== false && p.precio > 0).length;
  const cupHoy = (await getCupones(env)).filter(c => cuponHoy(c)).slice(0, 4);
  const visible = allPromos
    .filter(p => p.publicado !== false && p.activo !== false && p.precio > 0 && p.link && !(p.campana && !p.linkAfiliado) && !isFlash(p))
    .map(p => ({ id: p.id, tienda: p.tienda, titulo: p.titulo, link: p.link, precio: p.precio, precioAntes: p.precioAntes, imagen: p.imagen, categoria: p.categoria, nota: p.nota, fecha: p.fecha, video: p.video || '', h: hf.has(p.id) ? 1 : 0 }));
  const name = escHtml(site.nombre);
  const featId = url ? url.searchParams.get('o') : null;
  const feat = featId ? visible.find(p => p.id === featId) : null;
  const ogTitle = feat ? (offPct(feat) ? offPct(feat) + '% OFF: ' : '') + shortTitle(feat.titulo, 90) : site.nombre + ' · Las ofertas que todos buscan';
  const ogDesc = feat ? 'Ahora ' + pesos(feat.precio) + (offPct(feat) ? ' (antes ' + pesos(feat.precioAntes) + ')' : '') + ' en ' + storeName(feat) + '. Encontrala en ' + site.nombre + '.' : site.bajada;
  const ogImg = feat && /^https:/.test(feat.imagen || '') ? feat.imagen : '';
  const fecha = new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'long' }).format(new Date());
  const tagMark = '<span class="logo-mark" aria-hidden="true">' + ICONS.tag + '</span>';
  return '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + name + ' · Las ofertas que todos buscan</title>' +
    '<meta name="description" content="' + escHtml(site.bajada) + '">' +
    '<meta name="theme-color" content="#FF3D2E">' +
    '<meta property="og:type" content="website"><meta property="og:site_name" content="' + name + '">' +
    '<meta property="og:title" content="' + escHtml(ogTitle) + '">' +
    '<meta property="og:description" content="' + escHtml(ogDesc) + '">' +
    (ogImg ? '<meta property="og:image" content="' + escHtml(ogImg) + '"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="' + escHtml(ogImg) + '">' : '<meta name="twitter:card" content="summary">') +
    '<meta name="twitter:title" content="' + escHtml(ogTitle) + '"><meta name="twitter:description" content="' + escHtml(ogDesc) + '">' +
    (site.googleVerify ? '<meta name="google-site-verification" content="' + escHtml(site.googleVerify) + '">' : '') + '<link rel="canonical" href="' + siteUrl(env) + '/">' +
    '<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="' + name + '">' +
    '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#FF3D2E"/><text x="16" y="23" font-size="19" font-family="Arial Black,Arial" font-weight="900" text-anchor="middle" fill="#FFD60A">%</text></svg>') + '">' +
    PUBLIC_FONTS + '<style>' + PUBLIC_CSS + CLUB_CSS + '</style></head><body>' +
    '<div class="promo-bar">🔥 <b><span id="stat-n">' + visible.length + '</span> ofertas activas</b> · Actualizado el ' + escHtml(fecha) + '<span class="x"> · Comprás directo en la tienda oficial</span></div>' +
    '<header class="hdr"><div class="wrap">' +
      '<div class="hdr-row">' +
        '<a class="logo" href="/" aria-label="' + name + ', inicio">' + tagMark + '<span><span class="logo-name">' + name + '</span><span class="logo-sub">Las ofertas que todos buscan</span></span></a>' +
        '<form class="search" id="sform" role="search"><label for="q" class="sr">Buscar ofertas</label><input type="search" id="q" placeholder="Buscá y compará precios: iPhone, freidora, zapatillas…" autocomplete="off"><button type="submit" aria-label="Buscar">' + ICONS.search + '</button></form>' +
        '<div class="hdr-act"><a class="clubb" id="clubb" href="/club" aria-label="Club Ofertón">⭐ <span id="clubpts">Club</span></a><button class="bell" id="bell" type="button" aria-label="Avisos de ofertas"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span>Avisos</span></button><div class="hdr-trust">' + ICONS.check + 'Links verificados</div></div>' +
      '</div>' +
      '<nav class="catnav" id="catnav" aria-label="Categorías"></nav>' +
    '</div></header>' +
    '<div class="wrap">' +
      '<section class="feat" id="feat" hidden aria-label="La oferta que abriste"></section>' +
      '<section class="hero" id="hero" aria-roledescription="carrusel" aria-label="Destacados"></section>' +
      '<section class="trust" aria-label="Por qué elegirnos">' +
        '<div><span class="ic">' + ICONS.check + '</span><p style="margin:0"><strong>Ofertas revisadas</strong><span>Chequeamos cada link y precio</span></p></div>' +
        '<div><span class="ic">' + ICONS.store + '</span><p style="margin:0"><strong>Tiendas oficiales</strong><span>Comprás directo en la tienda</span></p></div>' +
        '<div><span class="ic">' + ICONS.wallet + '</span><p style="margin:0"><strong>Sin costo extra</strong><span>Pagás lo mismo que en la tienda</span></p></div>' +
        '<div><span class="ic">' + ICONS.clock + '</span><p style="margin:0"><strong>Actualizado a diario</strong><span>Nuevas ofertas todos los días</span></p></div>' +
      '</section>' +
      '<section class="clubban" id="clubban"><div><span class="kicker">Club Ofertón · gratis</span><h2>Sumá puntos y ganá premios</h2><p>Entrá todos los días, invitá amigos y compartí ofertas. Ofertas relámpago antes que nadie y un sorteo todos los meses.</p></div><a class="cta" href="/club">Unirme gratis →</a></section>' +
      (nFlash ? '<section class="sec" aria-labelledby="relam-t"><div class="sec-h"><h2 id="relam-t"><span class="flash-badge">⚡ Relámpago</span> Solo para el Club</h2><a class="lnk" href="/club">¿Qué es?</a></div><div class="rail" id="relam" data-n="' + nFlash + '"></div></section>' : '') +
      railSection('flash', '<span class="flash-badge">Ofertón</span> Los descuentos más grandes', '<button class="lnk" id="verTop">Ver todos</button>') +
      '<section class="sec" aria-labelledby="cats-t"><div class="sec-h"><h2 id="cats-t">Explorá por categoría</h2></div><div class="cats" id="catgrid"></div></section>' +
      (cupHoy.length ? '<section class="sec" aria-labelledby="cup-t"><div class="sec-h"><h2 id="cup-t">🎁 Cupones y promos de hoy</h2><a class="lnk" href="/cupones">Ver todos</a></div><div class="cupgrid">' + cupHoy.map(cuponCard).join('') + '</div></section>' : '') +
      railSection('nuevas', 'Recién llegadas') +
      '<section class="sec" id="todas" aria-labelledby="todas-t" style="scroll-margin-top:130px"><div class="cmp" id="cmp" hidden aria-live="polite"></div><div class="sec-h"><h2 id="todas-t">Todas las ofertas</h2></div>' +
        '<div class="layout"><aside class="side" id="side" aria-label="Filtros"></aside><div>' +
          '<div class="mfilters" id="mfilters"></div>' +
          '<div class="bar"><p id="count" aria-live="polite"></p><label><span class="sr">Ordenar por</span><select id="sort"><option value="off">Mayor descuento</option><option value="low">Menor precio</option><option value="high">Mayor precio</option><option value="new">Más recientes</option></select></label></div>' +
          '<div class="grid" id="grid"></div><button class="more" id="more" hidden>Ver más ofertas</button>' +
        '</div></div></section>' +
      '<section class="sec" aria-labelledby="pop-t"><div class="sec-h"><h2 id="pop-t">Búsquedas populares</h2></div><div class="pop">' +
        POPULARES.map(q => '<a href="' + comparePath(q) + '">' + escHtml(q) + '</a>').join('') + '</div>' +
        '<div class="pop" style="margin-top:10px">' + [...new Set(visible.map(p => p.categoria).filter(Boolean))].map(c => '<a class="popc" href="' + categoryPath(c) + '">Ofertas de ' + escHtml(c) + '</a>').join('') + '</div></section>' +
      '<section class="sec" aria-labelledby="how-t"><div class="sec-h"><h2 id="how-t">Cómo funciona ' + name + '</h2></div><div class="how">' +
        '<div><b>1</b><h3>Buscamos las ofertas</h3><p>Todos los días revisamos las tiendas online más grandes del país y elegimos los mejores descuentos.</p></div>' +
        '<div><b>2</b><h3>Elegís la que te gusta</h3><p>Filtrá por tienda, categoría o porcentaje de descuento y encontrá lo que buscás en segundos.</p></div>' +
        '<div><b>3</b><h3>Comprás en la tienda</h3><p>El botón te lleva directo a la tienda oficial. Pagás ahí, con sus garantías y su protección de compra.</p></div>' +
      '</div></section>' +
    '</div>' +
    '<footer class="foot"><div class="wrap"><div class="foot-grid">' +
      '<div><p class="logo-name" style="font-family:Archivo,Impact,sans-serif;font-weight:900;font-stretch:115%">' + name + '</p><p>' + escHtml(site.bajada) + '</p></div>' +
      '<div><h4>Transparencia</h4><p>Algunos links son de afiliado: si comprás a través de ellos podemos recibir una comisión, sin ningún costo extra para vos.</p></div>' +
      '<div><h4>Antes de comprar</h4><p>Los precios y el stock los define cada tienda y pueden cambiar. Confirmá todo en la tienda antes de pagar.</p><p>Los avisos son notificaciones del navegador: no guardamos tu email ni tu teléfono, y los podés desactivar cuando quieras desde 🔔 Avisos.</p></div>' +
    '</div><div class="foot-bottom">© ' + new Date().getFullYear() + ' ' + name + ' · Hecho en Argentina</div></div></footer>' +
    '<dialog class="reel" id="reel" aria-label="Video del producto"><div class="reel-box"><button class="reel-x" id="reel-x" aria-label="Cerrar video">×</button><div class="reel-media" id="reel-media"></div><div class="reel-info" id="reel-info"></div></div></dialog>' +
    '<dialog class="av" id="av" aria-labelledby="av-t"><form method="dialog" class="av-box" id="av-f"><button class="av-x" value="x" aria-label="Cerrar">×</button><div id="av-c"></div></form></dialog>' +
    '<div class="toast" id="toast" role="status" hidden></div>' +
    '<button class="totop" id="totop" aria-label="Volver arriba">' + ICONS.up + '</button>' +
    '<script id="data" type="application/json">' + safeJson(visible) + '</script><script>' + PUBLIC_JS + REF_JS + '</script></body></html>';
}

const ADMIN_JS = String.raw`
(function(){
  var STORES={ml:'Mercado Libre',amazon:'Amazon',ali:'AliExpress',carrefour:'Carrefour',dia:'Día',fravega:'Frávega',cetrogar:'Cetrogar',oncity:'OnCity',otra:'Otra tienda'};
  var key='';try{key=localStorage.getItem('ofertonKey')||''}catch(e){}
  var st=null,armed=null;
  var app=document.getElementById('app');
  var money=new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0});
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}

  async function api(method,path,body){
    var r=await fetch(path,{method:method,headers:{'content-type':'application/json','x-admin-key':key},body:body?JSON.stringify(body):undefined});
    var d={};try{d=await r.json()}catch(e){}
    if(!r.ok){var err=new Error(d.error||('Error '+r.status));err.status=r.status;throw err}
    return d;
  }

  function showLogin(msg){
    app.innerHTML='<header class="top"><div><h1>Panel</h1><p class="tagline">Ingresá la contraseña que configuraste en Cloudflare.</p></div></header>'+
      '<form class="card" id="login"><label>Contraseña<input type="password" id="pw" required autocomplete="current-password"></label><p class="err">'+esc(msg||'')+'</p><div><button class="btn primary">Entrar</button></div></form>';
    document.getElementById('login').addEventListener('submit',async function(e){
      e.preventDefault();key=document.getElementById('pw').value;
      try{await load();try{localStorage.setItem('ofertonKey',key)}catch(x){}}catch(err){key='';showLogin(err.status===401?'Contraseña incorrecta.':err.message)}
    });
  }

  async function load(){st=await api('GET','/api/state');render()}

  function mlBlock(){
    var m=st.ml;
    if(!m.configured)return '<p>Faltan los secretos <code>ML_CLIENT_ID</code> y <code>ML_CLIENT_SECRET</code> en la configuración del Worker.</p>';
    var redirect='<p>Dirección de redirección para tu app de Mercado Libre: <code>'+esc(m.redirectUri)+'</code></p>';
    if(!m.connected)return redirect+'<div><button class="btn primary" data-act="connect">Conectar Mercado Libre</button></div>';
    return '<p class="ok">Conectado. Los links se completan solos.</p>'+redirect+'<div><button class="btn" data-act="connect">Reconectar</button></div>';
  }

  function render(){
    var promos=st.promos.slice().sort(function(a,b){return(b.fecha||0)-(a.fecha||0)});
    app.innerHTML=
      '<header class="top"><div><h1>Panel</h1><p class="tagline"><a href="/" target="_blank" rel="noopener">Ver el sitio público</a></p></div><div><button class="btn" data-act="logout">Salir</button></div></header>'+
      '<section class="card" id="difu"><h2>Difusión</h2><p class="meta">Cargando…</p></section>'+
      '<section class="card" id="pushc"><h2>Avisos push</h2><p class="meta">Cargando…</p></section>'+
      '<section class="card" id="autoc"><h2>Carga automática y chequeo de precios</h2><p class="meta">Cargando…</p></section>'+
      '<section class="card" id="matc"><h2>📥 Material para Claude</h2><p class="meta">Cargando…</p></section>'+
      '<section class="card" id="vids"><h2>Videos para TikTok y Reels</h2></section>'+
      '<section class="card" id="clubc"><h2>Club Ofertón</h2><p class="meta">Cargando…</p></section>'+
      '<section class="card" id="cupc"><h2>Cupones y promos bancarias</h2></section>'+
      '<section class="card"><h2>Mercado Libre</h2>'+mlBlock()+'</section>'+
      '<section class="card"><h2>Campañas automáticas</h2><p>Pegá la dirección de una página de ofertas de Mercado Libre (la campaña de afiliados que te llega, una tienda oficial o una búsqueda). El sitio carga todos sus productos con precio y foto y los mantiene actualizados. Cada uno se publica cuando le asignás tu link de afiliado.</p>'+
        '<input id="campUrl" placeholder="https://listado.mercadolibre.com.ar/..."><div><button class="btn primary" data-act="campAdd">Agregar campaña</button></div><ol class="log" id="campLog"></ol>'+
        '<div>'+(st.campaigns.length?st.campaigns.map(campRow).join(''):'<p class="meta">Todavía no agregaste campañas.</p>')+'</div>'+
        (function(){var n=st.promos.filter(function(x){return x.campana&&!x.linkAfiliado&&x.activo!==false}).length;return n?'<p><strong>'+n+' productos esperan tu link de afiliado.</strong> Abajo, en cada uno: “Abrir en ML”, generá el link con la barra de afiliados y tocá “Pegar link”. O pegá todos los meli.la juntos en “Importar links” y el sitio los asigna solo.</p>':''})()+'</section>'+
      '<section class="card"><h2>Importar links de Mercado Libre</h2><p>Pegá tus links de afiliado, uno por línea. Para asignar categoría: <code>https://meli.la/xxxx | Hogar</code>. Si el link ya estaba cargado, se actualiza.</p>'+
        '<textarea id="links" rows="6" placeholder="https://meli.la/..."></textarea><div><button class="btn primary" data-act="import">Importar links</button></div><ol class="log" id="log"></ol></section>'+
      '<section class="card"><h2>Cargar precios</h2><p>Una promo por línea: el nombre (o un pedazo), el precio y el precio anterior. Por ejemplo: <code>Microondas Digital Atma | 89999 | 129999</code>. El precio anterior es opcional.</p>'+
        '<textarea id="pricesTxt" rows="6" placeholder="Nombre del producto | precio | precio anterior"></textarea><div><button class="btn primary" data-act="prices">Cargar precios</button></div><ol class="log" id="pricesLog"></ol></section>'+
      '<section class="card"><div class="head"><h2>Tus promos ('+promos.length+')</h2><div><button class="btn" data-act="add">Agregar a mano</button><button class="btn" data-act="refresh">Actualizar precios</button></div></div>'+
        '<p id="refreshMsg" class="meta"></p><div id="list">'+(promos.length?promos.map(row).join(''):'<p class="meta">Todavía no cargaste promos. Empezá pegando links arriba.</p>')+'</div></section>'+
      '<section class="card"><h2>Ajustes del sitio</h2><form id="fs"><label>Nombre<input name="nombre" maxlength="40" value="'+esc(st.site.nombre)+'"></label>'+
        '<label>Bajada<textarea name="bajada" rows="2" maxlength="160">'+esc(st.site.bajada)+'</textarea></label>'+
        '<label>Código de verificación de Google Search Console<input name="googleVerify" maxlength="200" value="'+esc(st.site.googleVerify||'')+'" placeholder="Pegá la etiqueta meta o solo el código"><small>Sirve para que Google te confirme que el sitio es tuyo.</small></label>'+
        '<div><button class="btn primary">Guardar ajustes</button></div></form></section>'+
      editorHtml();
    document.getElementById('fs').addEventListener('submit',async function(e){
      e.preventDefault();var f=e.target;
      try{await api('POST','/api/site',{nombre:f.elements.nombre.value,bajada:f.elements.bajada.value,googleVerify:f.elements.googleVerify.value});await load()}catch(err){alert(err.message)}
    });
    document.getElementById('fe').addEventListener('submit',saveEditor);
    loadDifu();
    loadPush();
    loadVideos();
    loadMaterial();
    loadClub();
    loadAuto();
  }

  // ---------- Carga automática y chequeo de precios ----------
  var autoMsg='';
  async function loadAuto(msg){
    var el=document.getElementById('autoc');if(!el)return;msg=msg||autoMsg;autoMsg='';
    try{
      var a=await api('GET','/api/auto');
      var f=function(t){return t?new Date(t).toLocaleString('es-AR',{weekday:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'todavía no'};
      var L=a.load||{},M=a.ml||{},V=a.vtex||{};
      el.innerHTML='<h2>Carga automática y chequeo de precios</h2>'+
        '<p>Cada 3 horas entran productos nuevos de las listas de más vendidos de Mercado Libre, recorriendo categorías y subcategorías, con tu código de afiliado. También se revisan precios y stock, y los productos que se terminan se ocultan solos. El máximo es de '+a.max+' productos activos.</p>'+
        '<p><strong>'+a.activos+'</strong> productos visibles · '+a.total+' cargados en total · '+(a.auto||0)+' cargados automáticamente.</p>'+
        (a.horariosExtra?'<p class="ok">Los 4 horarios automáticos están funcionando.</p>':'<p class="badge hidden">Faltan los horarios extra (10, 20 y 30 de cada 3 horas) en Cloudflare → Settings → Trigger events. Mientras tanto funciona en modo reducido.</p>')+
        '<div class="meta"><span><strong>Productos nuevos:</strong> '+f(L.t)+' · '+(L.nuevos||0)+' nuevos · '+(L.actualizados||0)+' actualizados'+(L.categorias?' · '+esc(L.categorias.join(', ')):'')+(L.podados?' · '+L.podados+' viejos sacados':'')+(L.fuentes&&L.fuentes.length?' · fuente: '+esc(L.fuentes.join(', ')):'')+(L.enCola?' · '+L.enCola+' subcategorías en cola':'')+'</span>'+(L.errores&&L.errores.length?'<span class="badge hidden">'+esc(L.errores.join(' · '))+'</span>':'')+'</div>'+
        '<div class="meta"><span><strong>Mercado Libre:</strong> '+f(M.t)+' · '+(M.revisados||0)+' revisados · '+(M.cambiaron||0)+' cambiaron de precio · '+(M.bajas||0)+' ocultados · modo: '+esc(M.modo||'-')+'</span>'+(M.avisoConexion?'<span class="badge hidden">'+esc(M.avisoConexion)+'</span>':'')+(M.t&&!M.conectado?'<span class="badge hidden">Conectá tu cuenta de Mercado Libre (más abajo) para revisar 20 veces más productos por pasada.</span>':'')+'</div>'+
        (M.ocultados&&M.ocultados.length?'<details><summary class="meta">Ver ejemplos de productos ocultados en el último chequeo</summary><ul class="log">'+M.ocultados.map(function(o){return '<li><a href="'+esc(o.link)+'" target="_blank" rel="noopener">'+esc(o.titulo)+'</a> · '+esc(o.motivo)+'</li>'}).join('')+'</ul></details>':'')+
        '<div class="meta"><span><strong>Frávega, Cetrogar y OnCity:</strong> '+f(V.t)+' · '+(V.revisados||0)+' revisados · '+(V.cambiaron||0)+' cambiaron · '+(V.bajas||0)+' ocultados</span>'+(V.aviso?'<span class="badge hidden">'+esc(V.aviso)+'</span>':'')+'</div>'+
        '<div><button class="btn primary" data-aact="load">Cargar productos nuevos ahora</button> <button class="btn" data-aact="check">Revisar precios ahora</button></div>'+
        '<p class="meta" id="automsg">'+esc(msg||'')+'</p>';
    }catch(err){el.innerHTML='<h2>Carga automática y chequeo de precios</h2><p class="err">'+esc(err.message)+'</p>'}
  }
  document.addEventListener('click',async function(e){
    var b=e.target.closest('[data-aact]');if(!b)return;
    var a=b.getAttribute('data-aact'),m=document.getElementById('automsg');
    b.disabled=true;if(m)m.textContent=a==='load'?'Buscando productos nuevos en Mercado Libre…':'Revisando precios y stock…';
    try{
      var r=await api('POST',a==='load'?'/api/auto/load':'/api/auto/check',{});
      var txt=a==='load'?('Listo: '+r.nuevos+' productos nuevos y '+r.actualizados+' actualizados.'+(r.errores&&r.errores.length?' Avisos: '+r.errores.join(' · '):'')):('Listo: '+r.ml.revisados+' de Mercado Libre y '+r.vtex.revisados+' de otras tiendas revisados. '+(r.ml.cambiaron+r.vtex.cambiaron)+' cambiaron de precio y '+(r.ml.bajas+r.vtex.bajas)+' se ocultaron.');
      autoMsg=txt;await load();
    }catch(err){b.disabled=false;if(m)m.textContent=err.message}
  });

  // ---------- Club Ofertón, cupones y relámpago ----------
  var clubSt=null;
  var DIASN=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
  var CTIEND={todas:'Todas las tiendas',ml:'Mercado Libre',temu:'Temu',fravega:'Frávega',cetrogar:'Cetrogar',oncity:'OnCity',amazon:'Amazon',ali:'AliExpress',carrefour:'Carrefour',dia:'Día',otra:'Otra tienda'};
  async function loadClub(){
    var cc=document.getElementById('clubc'),cu=document.getElementById('cupc');if(!cc)return;
    try{clubSt=await api('GET','/api/club')}catch(err){cc.innerHTML='<h2>Club Ofertón</h2><p class="err">'+esc(err.message)+'</p>';return}
    var c=clubSt.cfg||{},g=c.ganador;
    var flash=st.promos.filter(function(p){return (p.relampagoHasta||0)>Date.now()});
    cc.innerHTML='<h2>Club Ofertón</h2>'+(clubSt.db?'<p><strong>'+clubSt.miembros+'</strong> miembros · '+clubSt.activosHoy+' entraron hoy · historial de precios: '+((clubSt.historial||{}).p||0)+' productos, '+((clubSt.historial||{}).d||0)+' días</p>':'<p class="err">Falta conectar la base de datos: en Cloudflare, Settings → Bindings → D1 database, nombre <code>DB</code>, base <code>oferton-db</code>.</p>')+
      '<form id="clubf" style="display:grid;gap:10px"><label>Premio del sorteo de este mes<input name="premio" maxlength="120" value="'+esc(c.premio||'')+'" placeholder="Ej: Gift card de $50.000 en Mercado Libre"></label>'+
      '<label>Contacto para reclamar el premio<input name="contacto" maxlength="120" value="'+esc(c.contacto||'')+'" placeholder="Ej: Instagram @oferton.com.ar o un email"></label><div><button class="btn primary">Guardar</button> <span class="meta" id="clubmsg"></span></div></form>'+
      '<h3 style="margin:16px 0 6px">Sorteo</h3>'+(g?'<p>Último ganador ('+esc(g.mes)+'): <strong>'+esc(g.name)+'</strong> · código <code>'+esc(g.code)+'</code> · '+g.chances+' de '+g.total+' chances, '+g.participantes+' participantes.</p>':'<p class="meta">Todavía no hiciste ningún sorteo.</p>')+
      '<div><button class="btn" data-cact="sortear">Sortear el mes anterior</button> <button class="btn" data-cact="sortearActual">Sortear el mes actual (prueba)</button></div>'+
      '<p class="meta">Antes de anunciar un premio real, revisá las bases en <a href="/club/bases" target="_blank" rel="noopener">/club/bases</a>.</p>'+
      ((clubSt.top||[]).length?'<h3 style="margin:16px 0 6px">Top del mes</h3>'+clubSt.top.map(function(m,i){return '<div class="meta"><span>'+(i+1)+'. '+esc(m.name)+' ('+esc(m.code)+')</span><span>'+m.mes+' pts este mes · '+m.points+' en total</span></div>'}).join(''):'')+
      '<h3 style="margin:16px 0 6px">⚡ Relámpago activas ('+flash.length+')</h3>'+(flash.length?flash.map(function(p){return '<div class="meta"><span>'+esc(p.titulo.slice(0,70))+'</span><span>pública a las '+new Date(p.relampagoHasta).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})+'</span></div>'}).join(''):'<p class="meta">Marcá una promo con “⚡ Relámpago” en la lista de promos: durante 6 horas solo la ven los miembros del Club.</p>');
    document.getElementById('clubf').addEventListener('submit',async function(e){e.preventDefault();var f=e.target;try{await api('POST','/api/club',{premio:f.premio.value,contacto:f.contacto.value});document.getElementById('clubmsg').textContent='Guardado.'}catch(x){document.getElementById('clubmsg').textContent=x.message}});
    renderCup();
  }
  function renderCup(){
    var cu=document.getElementById('cupc');if(!cu||!clubSt)return;
    var list=clubSt.cupones||[];
    cu.innerHTML='<h2>Cupones y promos bancarias ('+list.length+')</h2><p class="meta">Se muestran en <a href="/cupones" target="_blank" rel="noopener">/cupones</a>, en la home y en la página de cada producto de esa tienda.</p>'+
      list.map(function(c){return '<div class="item"><div class="ph" style="display:grid;place-items:center;font-size:1.5rem">'+(c.tipo==='banco'?'🏦':'🎁')+'</div><div><strong>'+esc(c.titulo)+'</strong><div class="meta"><span>'+esc(CTIEND[c.tienda]||c.tienda)+'</span>'+(c.codigo?'<span>Código '+esc(c.codigo)+'</span>':'')+'<span>'+(c.dias&&c.dias.length?c.dias.map(function(d){return DIASN[d]}).join(' '):'Todos los días')+'</span>'+(c.vence?'<span>vence '+esc(c.vence)+'</span>':'')+'</div></div>'+
        '<div class="acts"><button data-cact="edit" data-cid="'+esc(c.id)+'">Editar</button><button data-cact="del" data-cid="'+esc(c.id)+'">Borrar</button></div></div>'}).join('')+
      '<form id="cupf" style="display:grid;gap:10px;margin-top:12px"><h3 style="margin:0" id="cupft">Agregar cupón o promo</h3><input type="hidden" name="id">'+
      '<label>Tipo<select name="tipo"><option value="cupon">🎁 Cupón / código</option><option value="banco">🏦 Promo bancaria o billetera</option></select></label>'+
      '<label>Tienda<select name="tienda">'+Object.keys(CTIEND).map(function(k){return '<option value="'+k+'">'+esc(CTIEND[k])+'</option>'}).join('')+'</select></label>'+
      '<label>Título<input name="titulo" maxlength="90" required placeholder="Ej: 25% de reintegro con tarjeta X"></label>'+
      '<label>Código (si tiene)<input name="codigo" maxlength="40"></label>'+
      '<label>Detalle<input name="detalle" maxlength="240" placeholder="Tope de reintegro, compra mínima, medios de pago…"></label>'+
      '<label>Link (opcional)<input name="link" type="url" placeholder="https://…"></label>'+
      '<div><span class="meta">Días (vacío = todos):</span> '+DIASN.map(function(d,i){return '<label style="display:inline-flex;gap:4px;margin-right:8px"><input type="checkbox" name="dia" value="'+i+'">'+d+'</label>'}).join('')+'</div>'+
      '<label>Vence (opcional)<input name="vence" type="date"></label>'+
      '<div><button class="btn primary">Guardar cupón</button> <span class="meta" id="cupmsg"></span></div></form>';
    document.getElementById('cupf').addEventListener('submit',async function(e){
      e.preventDefault();var f=e.target;var dias=[].slice.call(f.querySelectorAll('[name=dia]:checked')).map(function(x){return +x.value});
      try{var r=await api('POST','/api/cupones',{id:f.id.value,tipo:f.tipo.value,tienda:f.tienda.value,titulo:f.titulo.value,codigo:f.codigo.value,detalle:f.detalle.value,link:f.link.value,dias:dias,vence:f.vence.value});clubSt.cupones=r.cupones;renderCup()}catch(x){document.getElementById('cupmsg').textContent=x.message}
    });
  }
  document.addEventListener('click',async function(e){
    var b=e.target.closest('[data-cact]');if(!b)return;
    var a=b.getAttribute('data-cact'),cid=b.getAttribute('data-cid');
    try{
      if(a==='sortear'||a==='sortearActual'){if(!confirm('¿Hacer el sorteo ahora? El ganador se publica en la página del Club.'))return;var r=await api('POST','/api/club/sortear',{mes:a==='sortearActual'?'actual':'anterior'});alert('Ganó '+r.ganador.name+' (código '+r.ganador.code+')');loadClub()}
      else if(a==='del'){if(!confirm('¿Borrar este cupón?'))return;var r2=await api('DELETE','/api/cupones/'+encodeURIComponent(cid));clubSt.cupones=r2.cupones;renderCup()}
      else if(a==='edit'){var c=(clubSt.cupones||[]).find(function(x){return x.id===cid});var f=document.getElementById('cupf');if(!c||!f)return;
        ['id','tipo','tienda','titulo','codigo','detalle','link','vence'].forEach(function(k){f[k].value=c[k]||''});[].forEach.call(f.querySelectorAll('[name=dia]'),function(x){x.checked=(c.dias||[]).indexOf(+x.value)>=0});document.getElementById('cupft').textContent='Editar cupón';f.scrollIntoView({behavior:'smooth'})}
    }catch(x){alert(x.message)}
  });

  // ---------- Videos para TikTok / Reels (se generan en el navegador) ----------
  var TRENDS=[['Smart TV 55','smart tv 55'],['PlayStation 5','playstation 5'],['Aire acondicionado split inverter','aire acondicionado inverter'],['Samsung Galaxy A57','samsung galaxy a57'],['Notebook','notebook'],['Ventilador de techo','ventilador de techo'],['Óleo capilar','oleo capilar'],['Sérum ácido hialurónico','serum acido hialuronico'],['Cápsulas de café','capsulas cafe'],['Yogurtera','yogurtera'],['Almohada cervical','almohada cervical'],['Squishy','squishy'],['Cámara de seguridad','camara seguridad'],['Kit Starlink','starlink']];
  function vnorm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
  var VACC=['funda','cable','protector','vidrio','templado','cargador','case','soporte','film','repuesto','adaptador','correa','malla','estuche','lamina','mica','carcasa','replica','compatible','estilo','tipo','skin','sticker','molde','papel','bandeja','rejilla','accesorio','accesorios','kit'];
  function vmatch(q){
    var toks=vnorm(q).split(' ').filter(function(t){return t.length>=2});var acc=VACC.filter(function(a){return toks.indexOf(a)<0});
    return st.promos.filter(function(p){if(p.publicado===false||p.activo===false||!p.precio||!p.imagen||(p.campana&&!p.linkAfiliado))return false;var t=' '+vnorm(p.titulo)+' ';if(!toks.every(function(k){return t.indexOf(k)>=0}))return false;var f=t.indexOf(' '+toks[0]),pa=t.indexOf(' para ');if(pa>=0&&pa<f)return false;return !acc.some(function(a){return t.indexOf(' '+a+' ')>=0})});
  }
  function vstore(p){var l=p.link||'';if(/temu\./i.test(l))return 'Temu';if(/cetrogar/i.test(l))return 'Cetrogar';if(/oncity/i.test(l))return 'OnCity';if(/fravega/i.test(l))return 'Frávega';if(/meli\.la|mercadolibre/i.test(l))return 'Mercado Libre';return STORES[p.tienda]||'la tienda'}
  function hasRef(p){return /temu\.to|meli\.la/i.test(p.link||'')}
  function voff(p){return p.precioAntes>p.precio?Math.round((1-p.precio/p.precioAntes)*100):0}
  function vslug(p){var s=vnorm(p.titulo).split(' ').join('-').slice(0,70).replace(/-+$/,'');return '/p/'+(s||'oferta')+'-'+p.id}

  // ---------- Material para Claude (videos crudos guardados en el sitio) ----------
  var matMsg='';
  function mb(b){return (Math.round(b/1048576*10)/10)+' MB'}
  async function copyTxt(t){try{await navigator.clipboard.writeText(t)}catch(er){var x=document.createElement('textarea');x.value=t;document.body.appendChild(x);x.select();document.execCommand('copy');x.remove()}}
  async function loadMaterial(msg){
    var el=document.getElementById('matc');if(!el)return;msg=msg||matMsg;matMsg='';
    try{
      var d=await api('GET','/api/material');
      var est=['nuevo','en edición','listo','publicado'];
      var rows=d.videos.map(function(v){
        var sel='<select data-matest="'+esc(v.id)+'" style="width:auto;padding:6px 8px;font-size:.85rem">'+est.map(function(s){return '<option'+(s===v.estado?' selected':'')+'>'+s+'</option>'}).join('')+'</select>';
        return '<div class="item"><div class="ph" style="display:grid;place-items:center;font-size:1.6rem">'+(/^image/.test(v.tipo)?'🖼️':'🎬')+'</div><div><strong>'+esc(v.nombre)+'</strong>'+
          '<div class="meta"><span>'+mb(v.size)+'</span><span>'+new Date(v.fecha).toLocaleString('es-AR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+'</span>'+(v.listo?'':'<span class="badge hidden">Subida incompleta</span>')+'</div>'+
          (v.nota?'<p style="margin:4px 0 0">📝 '+esc(v.nota)+'</p>':'')+(v.resultado?'<p class="ok" style="margin:4px 0 0">🤖 '+esc(v.resultado)+'</p>':'')+'</div>'+
          '<div class="acts">'+(v.listo?sel+'<button data-matsee="'+esc(v.link)+'">Ver</button><button data-matcopy="'+esc(v.link)+'">Copiar link</button><button data-matnota="'+esc(v.id)+'">Editar nota</button>':'')+'<button class="danger" data-matdel="'+esc(v.id)+'">Borrar</button></div></div>'
      }).join('');
      var pct=Math.min(100,Math.round(d.usado/d.max*100));
      el.innerHTML='<h2>📥 Material para Claude</h2>'+
        '<p>Subí tus videos crudos (hablando a cámara, abriendo o probando un producto, tomas del local) y fotos. Claude los toma, saca los mejores momentos y arma varios cortos verticales para TikTok, Reels y Shorts con subtítulos. <strong>Nada se publica sin que lo apruebes.</strong></p>'+
        '<label>¿Qué querés que haga con estos videos? (opcional)<textarea id="matnota" rows="2" maxlength="600" placeholder="Ej.: es el ventilador de la promo de hoy, link meli.la/xxxx. Sacame 3 cortos."></textarea></label>'+
        '<input type="file" id="matin" accept="video/*,image/*" multiple>'+
        '<div><button class="btn primary" data-act="matup">Subir</button></div>'+
        '<p class="meta" id="matmsg" aria-live="polite">'+esc(msg||'')+'</p>'+
        '<p class="meta">Espacio usado: '+mb(d.usado)+' de '+mb(d.max)+' ('+pct+'%) · '+(d.almacenamiento==='r2'?'Cloudflare R2':'almacenamiento gratis del sitio')+'. Borrá los videos ya publicados para liberar lugar.</p>'+
        (rows||'<p class="meta">Todavía no subiste nada.</p>')+
        '<details style="margin-top:10px"><summary>Link de tu bandeja para Claude</summary><p class="meta">Pasale este link a Claude una sola vez. Con él ve lo que subiste y te deja el resultado en cada video. No lo compartas con nadie más.</p><p><code style="word-break:break-all">'+esc(d.feed)+'</code></p><div><button class="btn" data-matcopy="'+esc(d.feed)+'">Copiar link</button></div></details>';
    }catch(err){el.innerHTML='<h2>📥 Material para Claude</h2><p class="err">'+esc(err.message)+'</p>'}
  }
  async function matUpload(){
    var inp=document.getElementById('matin'),msg=document.getElementById('matmsg'),nota=document.getElementById('matnota').value;
    var files=Array.prototype.slice.call(inp.files||[]);if(!files.length){msg.textContent='Elegí uno o más archivos primero.';return}
    var btn=document.querySelector('[data-act="matup"]');btn.disabled=true;var hechos=0;
    try{
      for(var i=0;i<files.length;i++){
        var f=files[i];
        var c=await api('POST','/api/material',{nombre:f.name,tipo:f.type||'video/mp4',size:f.size,nota:nota});
        for(var n=0;n<c.partes;n++){
          msg.textContent='Subiendo '+f.name+' ('+(i+1)+' de '+files.length+'): '+Math.round(n/c.partes*100)+'%… no cierres esta pestaña.';
          var part=f.slice(n*c.parte,Math.min(f.size,(n+1)*c.parte)),ok=false,last='';
          for(var t=0;t<3&&!ok;t++){
            try{var r=await fetch('/api/material/'+c.id+'/'+n,{method:'PUT',headers:{'x-admin-key':key,'content-type':'application/octet-stream'},body:part});if(r.ok)ok=true;else{var j={};try{j=await r.json()}catch(x){}last=j.error||('Error '+r.status)}}catch(e){last=e.message}
          }
          if(!ok)throw new Error('No se pudo subir '+f.name+': '+last);
        }
        await api('POST','/api/material/'+c.id+'/fin');hechos++;
      }
      inp.value='';await loadMaterial('¡Listo! Subiste '+hechos+' archivo'+(hechos===1?'':'s')+'. Avisale a Claude o esperá la próxima revisión.');
    }catch(err){btn.disabled=false;await loadMaterial(err.message+(hechos?' (Se subieron '+hechos+'.)':''))}
  }
  document.addEventListener('click',async function(e){
    var b=e.target.closest('[data-act="matup"],[data-matsee],[data-matcopy],[data-matnota],[data-matdel]');if(!b)return;e.preventDefault();
    try{
      if(b.getAttribute('data-act')==='matup')return await matUpload();
      if(b.hasAttribute('data-matsee'))return window.open(b.getAttribute('data-matsee'),'_blank','noopener');
      if(b.hasAttribute('data-matcopy')){await copyTxt(b.getAttribute('data-matcopy'));b.textContent='¡Copiado!';return}
      if(b.hasAttribute('data-matnota')){var t=prompt('Nota para Claude:');if(t==null)return;await api('POST','/api/material/'+b.getAttribute('data-matnota'),{nota:t});return await loadMaterial('Nota guardada.')}
      if(b.hasAttribute('data-matdel')){if(!confirm('¿Borrar este archivo? No se puede deshacer.'))return;await api('DELETE','/api/material/'+b.getAttribute('data-matdel'));return await loadMaterial('Borrado.')}
    }catch(err){await loadMaterial(err.message)}
  });
  document.addEventListener('change',async function(e){
    var s=e.target.closest('[data-matest]');if(!s)return;
    try{await api('POST','/api/material/'+s.getAttribute('data-matest'),{estado:s.value})}catch(err){await loadMaterial(err.message)}
  });

  // ---------- Tus intros (clips de reacción guardados en este navegador) ----------
  function lsg(k){try{return localStorage.getItem(k)||''}catch(e){return ''}}
  function lss(k,v){try{localStorage.setItem(k,v)}catch(e){}}
  function idb(){return new Promise(function(ok,ko){var r=indexedDB.open('oferton-clips',1);r.onupgradeneeded=function(){r.result.createObjectStore('clips',{keyPath:'id'})};r.onsuccess=function(){ok(r.result)};r.onerror=function(){ko(r.error)}})}
  async function clipsAll(){try{var db=await idb();return await new Promise(function(ok,ko){var q=db.transaction('clips').objectStore('clips').getAll();q.onsuccess=function(){ok((q.result||[]).sort(function(a,b){return a.ts-b.ts}))};q.onerror=function(){ko(q.error)}})}catch(e){return []}}
  async function clipPut(c){var db=await idb();return new Promise(function(ok,ko){var tx=db.transaction('clips','readwrite');tx.objectStore('clips').put(c);tx.oncomplete=ok;tx.onerror=function(){ko(tx.error)}})}
  async function clipDel(id){var db=await idb();return new Promise(function(ok,ko){var tx=db.transaction('clips','readwrite');tx.objectStore('clips').delete(id);tx.oncomplete=ok;tx.onerror=function(){ko(tx.error)}})}
  async function renderClips(){
    var el=document.getElementById('vclips');if(!el)return;
    var cl=await clipsAll();
    el.innerHTML=cl.length?cl.map(function(c,i){return '<div style="display:flex;gap:8px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:6px 0"><span>'+(i+1)+'. '+esc(c.name)+' · '+Math.round(c.size/1024/1024*10)/10+' MB</span><button type="button" class="btn" style="padding:6px 10px;font-size:.8rem" data-vclipdel="'+esc(c.id)+'">Quitar</button></div>'}).join('')+'<p style="margin:6px 0 0">El próximo video usa la intro n.º '+(((+lsg('ofClipIdx')||0)%cl.length)+1)+'.</p>':'Todavía no cargaste intros. Sin intro, los videos salen como antes.';
  }
  var vrefs=[];

  function videosHtml(){
    var refs=st.promos.filter(function(p){return hasRef(p)&&p.imagen&&p.precio&&p.publicado!==false&&p.activo!==false&&voff(p)>=20&&voff(p)<90}).sort(function(a,b){return voff(b)-voff(a)}).slice(0,12);
    vrefs=refs;
    var trend=TRENDS.map(function(t){var m=vmatch(t[1]).sort(function(a,b){return (hasRef(b)-hasRef(a))||(a.precio-b.precio)})[0];return {t:t,p:m}});
    function row(label,p,q){return '<div class="item">'+(p&&p.imagen?'<img src="/img?u='+encodeURIComponent(p.imagen)+'" alt="">':'<div class="ph"></div>')+'<div><strong>'+esc(label)+'</strong><div class="meta">'+(p?'<span>'+esc(p.titulo.slice(0,70))+'</span><span>'+money.format(p.precio)+(voff(p)?' (-'+voff(p)+'%)':'')+'</span><span class="badge'+(hasRef(p)?'':' hidden')+'">'+(hasRef(p)?'Con tu link':'Sin tu link')+'</span>':'<span>No está en tu catálogo: el video usa el comparador en vivo.</span>')+'</div></div>'+
      '<div class="acts"><button data-vid="'+(p?esc(p.id):'')+'" data-vq="'+esc(q||'')+'">🎬 Generar video</button></div></div>'}
    return '<h2>Videos para TikTok y Reels</h2><p class="meta">Cada video dura 12 segundos, es vertical (1080×1920) y termina con “Encontralo en Ofertón · Link en mi perfil”. Se arma acá mismo en tu navegador y se descarga solo. Dejá esta pestaña abierta mientras se graba.</p>'+
      '<div style="display:grid;gap:10px;border:2px solid var(--line);border-radius:12px;padding:14px"><strong>🎥 Tus intros (formato reacción)</strong><p class="meta">Grabate en vertical de 5 a 15 segundos diciendo algo como “La comparativa de hoy es esta 👇” y después reaccionando. El video arranca con vos en pantalla completa y después quedás en un círculo arriba a la derecha mientras corre el producto. Cargá varias intros distintas: se van rotando solas. Quedan guardadas solo en este navegador.</p>'+
      '<input type="file" id="vclipin" accept="video/*" multiple>'+
      '<label class="check"><input type="checkbox" id="vuse"'+(lsg('ofUseClips')==='0'?'':' checked')+'> Usar mis intros en los videos</label>'+
      '<label>Segundos en pantalla completa<input type="number" id="vintro" min="1" max="8" step="0.5" value="'+esc(lsg('ofIntroSeg')||'3')+'" style="max-width:120px"></label>'+
      '<div id="vclips" class="meta">Cargando…</div>'+
      '<div><button class="btn primary" type="button" id="vrand">🎲 Video con un producto al azar con tu link</button></div></div>'+
      '<p id="vmsg" class="meta"></p><div id="vprev"></div>'+
      '<h3 style="margin:14px 0 4px">Lo más buscado ahora (CyberMonday 2026)</h3>'+trend.map(function(x){return row(x.t[0],x.p,x.t[1])}).join('')+
      '<h3 style="margin:18px 0 4px">Tus productos con link de referido</h3>'+refs.map(function(p){return row(vstore(p),p,'')}).join('');
  }

  function loadImg(src){return new Promise(function(ok){if(!src)return ok(null);var i=new Image();i.onload=function(){ok(i)};i.onerror=function(){ok(null)};i.src=src})}
  function rr(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
  function wrap(g,text,maxW,maxLines){var words=String(text).split(/\s+/),lines=[],cur='';for(var i=0;i<words.length;i++){var t=cur?cur+' '+words[i]:words[i];if(g.measureText(t).width>maxW&&cur){lines.push(cur);cur=words[i];if(lines.length===maxLines)break}else cur=t}if(lines.length<maxLines&&cur)lines.push(cur);if(lines.length===maxLines&&i<words.length){var l=lines[maxLines-1];while(g.measureText(l+'…').width>maxW&&l.length)l=l.slice(0,-1);lines[maxLines-1]=l+'…'}return lines}
  function ease(x){x=Math.max(0,Math.min(1,x));return 1-Math.pow(1-x,3)}
  function pop(x){x=Math.max(0,Math.min(1,x));var c=1.7;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2)}

  async function makeVideo(d,clip){
    var W=1080,H=1920,FPS=30,T=12.5;
    var c=document.createElement('canvas');c.width=W;c.height=H;var g=c.getContext('2d');
    var cv=null,IN=0;
    if(clip){
      cv=document.createElement('video');cv.playsInline=true;cv.preload='auto';cv.src=URL.createObjectURL(clip.blob);
      await new Promise(function(ok,ko){cv.onloadeddata=ok;cv.onerror=function(){ko(new Error('No pude leer tu intro “'+clip.name+'”. Probá con otro archivo (mp4).'))}});
      IN=Math.min(Math.max(1,+(lsg('ofIntroSeg')||3)||3),cv.duration||3);
    }
    await Promise.all([document.fonts.load('900 80px Archivo'),document.fonts.load('700 40px Figtree')]).catch(function(){});
    var img=await loadImg(d.imagen?'/img?u='+encodeURIComponent(d.imagen):'');
    var logo=await loadImg(URL.createObjectURL(new Blob([ICON_SVG],{type:'image/svg+xml'})));
    var money2=function(n){return '$'+String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'.')};
    function frame(t){
      var grd=g.createLinearGradient(0,0,W*0.6,H);grd.addColorStop(0,'#FF3D2E');grd.addColorStop(.55,'#FF5A1F');grd.addColorStop(1,'#FF8A00');g.fillStyle=grd;g.fillRect(0,0,W,H);
      g.save();g.globalAlpha=.08;g.fillStyle='#fff';for(var k=-4;k<12;k++){g.beginPath();var o=(t*60)%240;g.moveTo(k*240+o,0);g.lineTo(k*240+o+120,0);g.lineTo(k*240+o-600,H);g.lineTo(k*240+o-720,H);g.fill()}g.restore();
      // logo
      if(logo)g.drawImage(logo,W/2-250,150,100,100);g.fillStyle='#fff';g.font='900 78px Archivo, sans-serif';g.textBaseline='middle';g.fillText('Ofertón',W/2-130,202);
      // hook
      var a1=ease(t/0.5);g.save();g.globalAlpha=a1;g.font='900 64px Archivo, sans-serif';var hook=d.hook||'¿Lo estabas buscando?';var hw=g.measureText(hook).width+56;g.fillStyle='#FFD60A';rr(g,(W-hw)/2,300,hw,100,22);g.fill();g.fillStyle='#16173A';g.textAlign='center';g.fillText(hook,W/2,352);g.restore();g.textAlign='left';
      // product image card
      var s=0.86+0.14*ease(t/0.7)+0.02*Math.sin(t*2);var cw=680*s,cx=(W-cw)/2,cy=430+(680-cw)/2;
      g.save();g.shadowColor='rgba(120,20,0,.35)';g.shadowBlur=50;g.shadowOffsetY=20;g.fillStyle='#fff';rr(g,cx,cy,cw,cw,44);g.fill();g.restore();
      if(img){var r=Math.min((cw-60)/img.width,(cw-60)/img.height);var iw=img.width*r,ih=img.height*r;g.drawImage(img,cx+(cw-iw)/2,cy+(cw-ih)/2,iw,ih)}
      if(d.off&&t>3){var bp=pop((t-3)/0.5);g.save();g.translate(cx+cw-40,cy+40);g.rotate(.15);g.scale(bp,bp);g.fillStyle='#FFD60A';g.beginPath();g.arc(0,0,105,0,Math.PI*2);g.fill();g.strokeStyle='#16173A';g.lineWidth=6;g.stroke();g.fillStyle='#16173A';g.textAlign='center';g.font='900 70px Archivo, sans-serif';g.fillText('-'+d.off+'%',0,8);g.restore();g.textAlign='left'}
      // title
      g.fillStyle='#fff';g.font='800 54px Figtree, sans-serif';var lines=wrap(g,d.titulo,940,2);lines.forEach(function(l,i){g.fillText(l,70,1180+i*66)});
      var py=1320;
      if(t<3){g.save();g.globalAlpha=ease(t/0.8);g.font='700 44px Figtree, sans-serif';g.fillText('Mirá cuánto sale 👇',70,py+40);g.restore()}
      else if(t<7.6||!d.rows||d.rows.length<2){
        var u=ease((t-3)/0.5);g.save();g.translate(0,(1-u)*200);g.globalAlpha=u;
        g.fillStyle='#16173A';rr(g,60,py,960,230,34);g.fill();
        if(d.antes){g.fillStyle='rgba(255,255,255,.7)';g.font='700 46px Figtree, sans-serif';var at='Antes '+money2(d.antes);g.fillText(at,100,py+62);var aw=g.measureText(at).width;g.fillRect(100,py+62,aw,5)}
        g.fillStyle='#FFD60A';g.font='900 108px Archivo, sans-serif';g.fillText(money2(d.precio),100,py+(d.antes?160:120));
        g.fillStyle='#fff';g.font='700 40px Figtree, sans-serif';g.textAlign='right';g.fillText('en '+d.tienda,990,py+62);g.textAlign='left';
        g.restore();
        if(t>=7.6&&(!d.rows||d.rows.length<2)){var u2=ease((t-7.6)/0.4);g.save();g.globalAlpha=u2;g.fillStyle='#FFD60A';rr(g,60,py+250,960,96,26);g.fill();g.fillStyle='#16173A';g.font='900 48px Archivo, sans-serif';g.textAlign='center';g.fillText(d.extra||'Compará precios gratis',W/2,py+300);g.restore();g.textAlign='left'}
      } else {
        var u3=ease((t-7.6)/0.4);g.save();g.globalAlpha=u3;
        d.rows.slice(0,3).forEach(function(rw,i){var y=py+i*112;g.fillStyle=rw.best?'#E9FFF1':'#fff';rr(g,60,y,960,100,26);g.fill();if(rw.best){g.strokeStyle='#FFD60A';g.lineWidth=8;g.stroke()}
          g.fillStyle='#16173A';g.font='800 44px Figtree, sans-serif';g.fillText(rw.n,96,y+52);var nw=g.measureText(rw.n).width;if(rw.best){g.fillStyle='#00A650';g.font='900 30px Figtree, sans-serif';g.fillText('MÁS BARATO',96+nw+24,y+52)}
          g.fillStyle='#16173A';g.font='900 56px Archivo, sans-serif';g.textAlign='right';g.fillText(money2(rw.p),985,y+54);g.textAlign='left'});
        g.restore();
      }
      // CTA
      if(t>10){var u4=ease((t-10)/0.4);g.save();g.globalAlpha=u4*0.92;g.fillStyle='#16173A';g.fillRect(0,0,W,H);g.globalAlpha=u4;
        if(logo)g.drawImage(logo,W/2-110,560,220,220);g.fillStyle='#fff';g.textAlign='center';g.font='900 92px Archivo, sans-serif';g.fillText('Encontralo en',W/2,880);g.fillStyle='#FFD60A';g.font='900 150px Archivo, sans-serif';g.fillText('Ofertón',W/2,1030);
        g.fillStyle='#fff';g.font='700 52px Figtree, sans-serif';g.fillText('Comparamos precios por vos',W/2,1160);g.fillStyle='#FF5A1F';rr(g,W/2-330,1240,660,110,55);g.fill();g.fillStyle='#fff';g.font='900 52px Archivo, sans-serif';g.fillText('👉 Link en mi perfil',W/2,1297);g.restore();g.textAlign='left'}
    }
    var mime=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9','video/webm'].filter(function(m){return window.MediaRecorder&&MediaRecorder.isTypeSupported(m)})[0];
    if(!mime)throw new Error('Este navegador no puede grabar video. Probá con Chrome actualizado.');
    // Tu intro: pantalla completa al principio y después un círculo arriba a la derecha.
    function cover(v,x,y,w,h){var vw=v.videoWidth||W,vh=v.videoHeight||H,s=Math.max(w/vw,h/vh),dw=vw*s,dh=vh*s;g.drawImage(v,x+(w-dw)/2,y+(h-dh)/2,dw,dh)}
    function draw(t){
      if(!cv){frame(Math.min(t,T));return}
      if(t<IN){g.fillStyle='#000';g.fillRect(0,0,W,H);cover(cv,0,0,W,H);return}
      frame(Math.min(t-IN,T));
      var k=ease((t-IN)/0.45),bs=240,bx=W-bs-36,by=48;
      var x=bx*k,y=by*k,w=W+(bs-W)*k,h=H+(bs-H)*k,r=k*bs/2;
      g.save();rr(g,x,y,w,h,Math.max(1,r));g.clip();g.fillStyle='#000';g.fillRect(x,y,w,h);cover(cv,x,y,w,h);g.restore();
      g.save();g.lineWidth=8;g.strokeStyle='#FFD60A';rr(g,x,y,w,h,Math.max(1,r));g.stroke();g.restore();
    }
    var TT=IN+T;
    var stream=c.captureStream(FPS),actx=null;
    if(cv){actx=new (window.AudioContext||window.webkitAudioContext)();var asrc=actx.createMediaElementSource(cv);var adst=actx.createMediaStreamDestination();asrc.connect(adst);adst.stream.getAudioTracks().forEach(function(tr){stream.addTrack(tr)})}
    var rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8000000});var chunks=[];rec.ondataavailable=function(e){if(e.data.size)chunks.push(e.data)};
    var done=new Promise(function(ok){rec.onstop=ok});draw(0);rec.start(250);
    if(cv){await actx.resume();cv.currentTime=0;await cv.play()}
    var t0=performance.now();await new Promise(function(ok){(function loop(){var t=(performance.now()-t0)/1000;draw(Math.min(t,TT));if(t<TT)requestAnimationFrame(loop);else ok()})()});
    rec.stop();await done;
    if(cv){cv.pause();URL.revokeObjectURL(cv.src);try{actx.close()}catch(e){}}
    var blob=new Blob(chunks,{type:mime.split(';')[0]});
    return {blob:blob,ext:mime.indexOf('mp4')>=0?'mp4':'webm'};
  }

  async function videoFor(btn){
    var id=btn.getAttribute('data-vid'),q=btn.getAttribute('data-vq'),msg=document.getElementById('vmsg');
    var p=id?st.promos.find(function(x){return x.id===id}):null;var rows=[];
    if(q){try{var r=await (await fetch('/comparar?q='+encodeURIComponent(q))).json();(r.tiendas||[]).forEach(function(t){var it=t.items&&t.items[0];if(it)rows.push({n:t.nombre,p:it.precio,img:it.imagen,titulo:it.titulo})})}catch(e){}}
    if(p)rows.push({n:vstore(p),p:p.precio,img:p.imagen,titulo:p.titulo});
    var seen={};rows=rows.filter(function(x){if(seen[x.n])return false;seen[x.n]=1;return true});
    var ps=rows.map(function(x){return x.p}).sort(function(a,b){return a-b}),med=ps[Math.floor(ps.length/2)]||0;
    rows=rows.filter(function(x){return !(ps.length>=3&&x.p<med*0.35)}).sort(function(a,b){return a.p-b.p});
    if(rows.length)rows[0].best=true;
    if(!p&&!rows.length){msg.textContent='No encontré precios para “'+q+'” ahora. Probá más tarde.';return}
    var main=p||{titulo:rows[0].titulo,precio:rows[0].p,precioAntes:0,imagen:rows[0].img};
    var tienda=p?vstore(p):rows[0].n;
    var code=((main.nota||'').match(/c[oó]digo\s+([a-z0-9]{5,})/i)||[])[1];
    var d={titulo:main.titulo,precio:main.precio,antes:voff(main)?main.precioAntes:0,off:voff(main),imagen:main.imagen||(rows[0]&&rows[0].img),tienda:tienda,
      rows:rows.length>=2?rows:null,hook:q?'¿Buscás '+(btn.closest('.item').querySelector('strong').textContent)+'?':'¿Lo estabas buscando?',
      extra:code?'🎁 Usá el código '+code:(voff(main)?'Ahorrás '+('$'+String(Math.round(main.precioAntes-main.precio)).replace(/\B(?=(\d{3})+(?!\d))/g,'.')):'Compará precios gratis')};
    if(d.hook.length>26)d.hook='¿Lo estabas buscando?';
    var clip=null,uc=document.getElementById('vuse');
    if(!uc||uc.checked){var cl=await clipsAll();if(cl.length){var ix=(+lsg('ofClipIdx')||0)%cl.length;clip=cl[ix];lss('ofClipIdx',String(ix+1))}}
    btn.disabled=true;msg.textContent='Grabando video'+(clip?' con tu intro “'+clip.name+'”':'')+'… no cambies de pestaña.';
    try{
      var v=await makeVideo(d,clip);var url=URL.createObjectURL(v.blob);renderClips();
      var name='oferton-'+vnorm(q||main.titulo).split(' ').slice(0,4).join('-')+'.'+v.ext;
      var a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
      document.getElementById('vprev').innerHTML='<video src="'+url+'" controls playsinline style="width:220px;border-radius:12px;margin:6px 0"></video><p class="meta">Descargado: '+esc(name)+' ('+Math.round(v.blob.size/1024)+' KB). Link para tu perfil: '+esc(location.origin+(p?vslug(p):'/comparar/'+vnorm(q).split(' ').join('-')))+'</p>';
      msg.textContent='¡Listo! El video quedó en tu carpeta de Descargas.';
    }catch(err){msg.textContent=err.message}
    btn.disabled=false;
  }
  document.addEventListener('click',function(e){var b=e.target.closest('[data-vid]');if(b){e.preventDefault();videoFor(b)}});
  function loadVideos(){var el=document.getElementById('vids');if(el){el.innerHTML=videosHtml();renderClips()}}
  document.addEventListener('change',async function(e){
    var t=e.target;
    if(t.id==='vclipin'){var fs=[].slice.call(t.files||[]);for(var i=0;i<fs.length;i++){var f=fs[i];if(f.size>200*1024*1024){alert(f.name+' pesa más de 200 MB. Usá un clip más corto.');continue}await clipPut({id:Date.now().toString(36)+i,name:f.name,size:f.size,type:f.type,blob:f,ts:Date.now()+i})}t.value='';renderClips()}
    else if(t.id==='vintro'){lss('ofIntroSeg',String(Math.min(8,Math.max(1,+t.value||3))))}
    else if(t.id==='vuse'){lss('ofUseClips',t.checked?'1':'0')}
  });
  document.addEventListener('click',async function(e){
    var d=e.target.closest('[data-vclipdel]');if(d){await clipDel(d.getAttribute('data-vclipdel'));renderClips();return}
    if(e.target.closest('#vrand')){
      if(!vrefs.length){document.getElementById('vmsg').textContent='No hay productos con tu link y descuento para armar un video.';return}
      var n=(+lsg('ofRandIdx')||0)%vrefs.length;lss('ofRandIdx',String(n+1));
      var b=document.querySelector('#vids [data-vid="'+vrefs[n].id+'"]');if(b)videoFor(b);
    }
  });


  var ICON_SVG="<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 512 512\" width=\"512\" height=\"512\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"#FF3D2E\"/><stop offset=\"0.55\" stop-color=\"#FF5A1F\"/><stop offset=\"1\" stop-color=\"#FF8A00\"/><\/linearGradient><filter id=\"sh\" x=\"-20%\" y=\"-20%\" width=\"140%\" height=\"140%\"><feDropShadow dx=\"0\" dy=\"10\" stdDeviation=\"10\" flood-color=\"#8A1400\" flood-opacity=\"0.35\"/><\/filter><\/defs><rect width=\"512\" height=\"512\" rx=\"112\" fill=\"url(#bg)\"/><g fill=\"#FFD60A\"><path d=\"M424 64 l9 22 22 9 -22 9 -9 22 -9 -22 -22 -9 22 -9z\"/><path d=\"M96 392 l6 15 15 6 -15 6 -6 15 -6 -15 -15 -6 15 -6z\" opacity=\".9\"/><\/g><g transform=\"rotate(-14 256 262)\" filter=\"url(#sh)\"><path d=\"M150 150 H380 Q402 150 402 172 V352 Q402 374 380 374 H150 L86 262 Z\" fill=\"#FFD60A\" stroke=\"#FFD60A\" stroke-width=\"18\" stroke-linejoin=\"round\"/><circle cx=\"140\" cy=\"262\" r=\"17\" fill=\"#FF5A1F\"/><g fill=\"none\" stroke=\"#16173A\" stroke-linecap=\"round\"><circle cx=\"232\" cy=\"212\" r=\"27\" stroke-width=\"20\"/><circle cx=\"326\" cy=\"312\" r=\"27\" stroke-width=\"20\"/><line x1=\"338\" y1=\"196\" x2=\"220\" y2=\"328\" stroke-width=\"24\"/><\/g><\/g><\/svg>";
  async function makeIcons(){
    var url=URL.createObjectURL(new Blob([ICON_SVG],{type:'image/svg+xml'}));
    var img=new Image();await new Promise(function(ok,ko){img.onload=ok;img.onerror=ko;img.src=url});
    var out={};[['icon-192',192],['icon-512',512],['apple-touch-icon',180]].forEach(function(x){var c=document.createElement('canvas');c.width=c.height=x[1];var g=c.getContext('2d');if(x[0]==='apple-touch-icon'){g.fillStyle='#FF3D2E';g.fillRect(0,0,x[1],x[1])}g.drawImage(img,0,0,x[1],x[1]);out[x[0]]=c.toDataURL('image/png')});
    URL.revokeObjectURL(url);await api('POST','/api/push/icons',out);
  }
  async function loadPush(){
    var el=document.getElementById('pushc');if(!el)return;
    try{var d=await api('GET','/api/push/stats');if(!d.iconos){try{await makeIcons();d.iconos=true}catch(e){}}
      el.innerHTML='<h2>Avisos push</h2><p><strong>'+d.suscriptos+'</strong> dispositivos suscriptos · '+d.diario+' con resumen diario · '+d.alertas+' alertas de precio'+(d.enCola?' · '+d.enCola+' envíos en cola':'')+'</p>'+
        '<p class="meta">El resumen diario sale solo a las 18 hs. Las alertas de precio se revisan cada 3 horas. Por el plan gratis de Cloudflare se mandan hasta 15 avisos por pasada; el resto queda en cola para la siguiente.</p>'+
        '<form id="pf" style="display:grid;gap:10px"><label>Mandar un aviso a todos<input name="t" maxlength="80" placeholder="🔥 Hot Sale: hasta 60% OFF en tecnología"></label><label>Texto<input name="b" maxlength="180" placeholder="Entrá y compará precios en Ofertón"></label><label>Link (opcional)<input name="u" type="url" placeholder="https://…"></label><div><button class="btn primary">Enviar aviso</button></div><p class="meta" id="pmsg"></p></form>';
      document.getElementById('pf').addEventListener('submit',async function(e){e.preventDefault();var f=e.target,m=document.getElementById('pmsg');if(!f.t.value.trim()){m.textContent='Poné un título.';return}if(!confirm('¿Mandar este aviso a los '+d.suscriptos+' dispositivos?'))return;try{var r=await api('POST','/api/push/broadcast',{title:f.t.value,body:f.b.value,url:f.u.value});m.textContent='Enviado a '+(r.total-r.pendientes)+'. '+(r.pendientes?r.pendientes+' quedan en cola.':'');f.reset()}catch(err){m.textContent=err.message}});
    }catch(err){el.innerHTML='<h2>Avisos push</h2><p class="err">'+esc(err.message)+'</p>'}
  }

  var difu=null;
  async function loadDifu(){
    try{difu=await api('GET','/api/difusion')}catch(err){var el0=document.getElementById('difu');if(el0)el0.innerHTML='<h2>Difusión</h2><p class="err">'+esc(err.message)+'</p>';return}
    var el=document.getElementById('difu');if(!el)return;
    var xs=difu.xConfigurado?(difu.xActivo?'<span class="ok">X conectado: publica solo a las '+esc(difu.horarios)+'.</span> <button class="btn" data-dact="xoff">Pausar X</button>':'<strong>X en pausa.</strong> <button class="btn primary" data-dact="xon">Reanudar X</button>'):
      '<strong>X todavía no está conectado.</strong> Cargá los secretos <code>X_API_KEY</code>, <code>X_API_SECRET</code>, <code>X_ACCESS_TOKEN</code> y <code>X_ACCESS_SECRET</code> en Cloudflare. Mientras tanto se preparan igual los mensajes para WhatsApp.';
    var list=difu.posts.slice(0,12);
    el.innerHTML='<div class="head"><h2>Difusión</h2><div><button class="btn" data-dact="prep">Preparar uno nuevo</button>'+(difu.xConfigurado&&difu.xActivo?'<button class="btn primary" data-dact="run">Publicar uno ahora en X</button>':'')+'</div></div>'+
      '<p>'+xs+'</p><p>'+(difu.tgConfigurado?'<span class="ok">Telegram conectado: cada oferta se publica sola en tu canal.</span>':'<strong>Telegram sin conectar.</strong> Cargá los secretos <code>TELEGRAM_BOT_TOKEN</code> y <code>TELEGRAM_CHAT_ID</code> en Cloudflare.')+'</p><p class="meta">Cada día, a las '+esc(difu.horarios)+', se elige una oferta distinta. Para tu canal de WhatsApp: tocá “Copiar para WhatsApp”, abrí el canal y pegá. La vista previa con foto aparece sola.</p>'+
      '<div style="display:grid;gap:8px;border:2px solid var(--line);border-radius:12px;padding:12px"><strong>📣 X (@OFERTON_AR) en un toque, gratis</strong><p class="meta">A las '+esc(difu.horarios)+' te llega una notificación al celular. La tocás, se abre X con el posteo y el link ya escritos, y tocás “Postear”. '+(difu.avisosAdmin?'<span class="ok">Avisos activados en '+difu.avisosAdmin+' dispositivo(s).</span>':'Todavía no activaste los avisos.')+'</p><div><button class="btn primary" data-dact="xpush">Activar avisos en este dispositivo</button> <button class="btn" data-dact="xpushoff">Desactivar en este dispositivo</button></div></div>'+
      '<p id="difuMsg" class="meta"></p>'+
      (list.length?list.map(function(x){
        var est=(x.x?'<span class="badge">Publicado en X</span>':(x.xError?'<span class="badge hidden">X falló: '+esc(x.xError)+'</span>':''))+(x.tg?'<span class="badge">Publicado en Telegram</span>':(x.tgError?'<span class="badge hidden">'+esc(x.tgError)+'</span>':''));
        return '<div class="item">'+(x.imagen?'<img src="'+esc(x.imagen)+'" alt="">':'<div class="ph"></div>')+'<div><strong>'+esc(x.titulo)+'</strong><div class="meta"><span>'+esc(new Date(x.fecha).toLocaleString('es-AR',{weekday:'short',hour:'2-digit',minute:'2-digit'}))+'</span>'+est+(x.whatsapp?'<span class="badge">Copiado para WhatsApp</span>':'')+'</div></div>'+
          '<pre style="grid-column:1/-1;white-space:pre-wrap;margin:0;font:inherit;font-size:.88rem;background:var(--paper);padding:10px;border-radius:8px">'+esc(x.texto)+'</pre>'+
          '<div class="acts"><a class="btn primary" style="padding:9px 12px;font-size:.85rem;text-decoration:none" target="_blank" rel="noopener" href="https://x.com/intent/post?text='+encodeURIComponent(x.texto)+'">Publicar en X</a><button data-dact="copy" data-did="'+esc(x.id)+'">Copiar para WhatsApp</button>'+(x.x&&x.x!=='ok'?'<a class="btn" style="padding:9px 12px;font-size:.85rem;text-decoration:none" target="_blank" rel="noopener" href="https://x.com/i/web/status/'+esc(x.x)+'">Ver en X</a>':'')+'</div></div>';
      }).join(''):'<p class="meta">Todavía no hay publicaciones. El primer turno es a las 9, 12, 18 o 21 hs, o tocá “Preparar uno nuevo”.</p>');
  }
  document.addEventListener('click',async function(e){
    var b=e.target.closest('[data-dact]');if(!b)return;
    var a=b.getAttribute('data-dact'),msg=document.getElementById('difuMsg');
    try{
      if(a==='copy'){var x=difu.posts.find(function(p){return p.id===b.getAttribute('data-did')});
        try{await navigator.clipboard.writeText(x.texto)}catch(er){var t=document.createElement('textarea');t.value=x.texto;document.body.appendChild(t);t.select();document.execCommand('copy');t.remove()}
        b.textContent='¡Copiado! Pegalo en tu canal';await api('POST','/api/difusion/whatsapp',{id:x.id});return}
      if(a==='xpush'||a==='xpushoff'){
        if(!('serviceWorker' in navigator)||!('PushManager' in window))throw new Error('Este navegador no permite notificaciones. En iPhone, primero agregá la página a la pantalla de inicio.');
        b.disabled=true;
        var reg=await navigator.serviceWorker.register('/sw.js',{scope:'/'});await navigator.serviceWorker.ready;
        var sub=await reg.pushManager.getSubscription();
        if(a==='xpushoff'){if(sub)await api('POST','/api/push/admin',{sub:sub.toJSON(),off:true});if(msg)msg.textContent='Avisos desactivados en este dispositivo.';await loadDifu();return}
        if(await Notification.requestPermission()!=='granted')throw new Error('Tenés que permitir las notificaciones.');
        if(!sub){var k=(await (await fetch('/push/key')).json()).key;var s2=k.replace(/-/g,'+').replace(/_/g,'/');while(s2.length%4)s2+='=';var raw=atob(s2),u8=new Uint8Array(raw.length);for(var i=0;i<raw.length;i++)u8[i]=raw.charCodeAt(i);sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:u8})}
        var rr=await api('POST','/api/push/admin',{sub:sub.toJSON()});
        await loadDifu();var m2=document.getElementById('difuMsg');if(m2)m2.textContent=rr.prueba>=200&&rr.prueba<300?'Listo: te mandamos una notificación de prueba.':'Avisos guardados, pero la notificación de prueba no salió (código '+rr.prueba+').';return}
      b.disabled=true;
      if(a==='prep'){await api('POST','/api/difusion/run',{soloPreparar:true})}
      else if(a==='run'){var r=await api('POST','/api/difusion/run',{});if(r.post.xError)alert('X dio un error: '+r.post.xError)}
      else if(a==='xoff'||a==='xon'){await api('POST','/api/difusion/x',{activo:a==='xon'})}
      await loadDifu();
    }catch(err){if(msg)msg.textContent=err.message;b.disabled=false}
  });

  function campRow(c){
    var when=c.ultimaVuelta?new Date(c.ultimaVuelta).toLocaleString('es-AR'):'nunca';
    return '<div class="item"><div class="ph"></div><div><strong>'+esc(c.nombre)+'</strong><div class="meta"><span>'+(c.productos||0)+' productos</span><span>Actualizada: '+esc(when)+'</span>'+(c.error?'<span class="badge hidden">'+esc(c.error)+'</span>':'')+'</div></div>'+
      '<div class="acts"><button data-act="campSync" data-cid="'+esc(c.id)+'">Actualizar ahora</button><button data-act="campDel" data-cid="'+esc(c.id)+'"'+(armed===c.id?' class="danger">¿Borrar campaña y sus promos?':'>Borrar')+'</button></div></div>';
  }

  async function syncCampaign(cid,log){
    for(var i=0;i<8;i++){
      var r=await api('POST','/api/campaigns/sync',{id:cid});
      if(!r.ok){log('Error: '+r.error);return}
      log('Página '+(r.terminado?'final':r.pagina-1)+': '+r.productos+' productos ('+r.nuevos+' nuevos)');
      if(r.terminado)break;
    }
  }

  function row(p){
    var falta=p.campana&&!p.linkAfiliado;
    var status=falta?'<span class="badge hidden">Falta tu link</span>':(p.publicado===false?'<span class="badge hidden">Oculta</span>':(p.activo===false?'<span class="badge hidden">Terminó / sin stock</span>':'<span class="badge">Visible</span>'));
    var off=(p.precioAntes>p.precio&&p.precio>0)?Math.round((1-p.precio/p.precioAntes)*100):0;
    return '<div class="item">'+(p.imagen?'<img src="'+esc(p.imagen)+'" alt="">':'<div class="ph"></div>')+
      '<div><strong>'+esc(p.titulo)+'</strong><div class="meta"><span>'+esc(STORES[p.tienda]||'Otra tienda')+'</span><span>'+(p.precio?money.format(p.precio):'Sin precio')+(off?' (-'+off+'%)':'')+'</span>'+status+'</div></div>'+
      '<div class="acts">'+(falta?'<a class="btn primary" style="padding:9px 12px;font-size:.85rem;text-decoration:none" href="'+esc(p.urlProducto||'#')+'" target="_blank" rel="noopener">Abrir en ML</a><button data-act="pasteLink" data-id="'+esc(p.id)+'">Pegar link</button>':'')+'<button data-act="edit" data-id="'+esc(p.id)+'">Editar</button><button data-act="toggle" data-id="'+esc(p.id)+'">'+(p.publicado===false?'Mostrar':'Ocultar')+'</button>'+'<button data-act="flash" data-id="'+esc(p.id)+'">'+((p.relampagoHasta||0)>Date.now()?'⚡ Quitar relámpago':'⚡ Relámpago')+'</button>'+
      '<button data-act="del" data-id="'+esc(p.id)+'"'+(armed===p.id?' class="danger">¿Borrar seguro?':'>Borrar')+'</button><button data-act="diag" data-id="'+esc(p.id)+'">Diagnóstico</button></div></div>';
  }

  function editorHtml(){
    return '<dialog id="dlg"><form id="fe"><h3 id="dlgTitle">Promo</h3><input type="hidden" name="id">'+
      '<label>Tienda<select name="tienda">'+Object.keys(STORES).map(function(k){return '<option value="'+k+'">'+esc(STORES[k])+'</option>'}).join('')+'</select></label>'+
      '<label>Producto<input name="titulo" required maxlength="140"></label>'+
      '<label>Link de afiliado<input name="link" type="url" required placeholder="https://..."></label>'+
      '<div class="row"><label>Precio ahora<input name="precio" type="number" min="0" step="1" inputmode="numeric"></label><label>Precio antes<input name="precioAntes" type="number" min="0" step="1" inputmode="numeric"></label></div>'+
      '<label>Foto<input name="imagen" type="url" placeholder="https://..."><small>Opcional: link a la imagen del producto.</small></label>'+
      '<label>Categoría<input name="categoria" maxlength="40" placeholder="Tecnología"></label>'+
      '<label>Nota<textarea name="nota" rows="2" maxlength="160" placeholder="Envío gratis, 6 cuotas sin interés"></textarea></label>'+
      '<label>Video (opcional) <small>Link de YouTube, Instagram Reel, TikTok o un .mp4</small><input name="video" type="url" maxlength="600" placeholder="https://www.youtube.com/shorts/..."></label>'+
      '<label class="check"><input type="checkbox" name="publicado"> Mostrar en el sitio</label>'+
      '<p class="err" id="feErr"></p><div class="actions"><button type="button" class="btn" data-act="close">Cancelar</button><button class="btn primary">Guardar promo</button></div></form></dialog>'+
      '<dialog id="dbg"><form method="dialog"><h3>Diagnóstico</h3><pre id="dbgOut" style="white-space:pre-wrap;word-break:break-all;font-size:.8rem;max-height:60vh;overflow:auto;margin:0"></pre><div class="actions"><button class="btn primary">Cerrar</button></div></form></dialog>';
  }

  function openEditor(p){
    var f=document.getElementById('fe');f.reset();document.getElementById('feErr').textContent='';
    document.getElementById('dlgTitle').textContent=p?'Editar promo':'Nueva promo';
    var d=p||{tienda:'ml',publicado:true};
    ['id','tienda','titulo','link','precio','precioAntes','imagen','categoria','nota','video'].forEach(function(k){if(d[k]!=null&&d[k]!==0)f.elements[k].value=d[k]});
    f.elements.publicado.checked=p?(p.publicado!==false||(p.precio>0&&p.titulo.indexOf('completalo')<0)):true;
    document.getElementById('dlg').showModal();
  }

  async function saveEditor(e){
    e.preventDefault();var f=e.target;
    var body={id:f.elements.id.value||null,tienda:f.elements.tienda.value,titulo:f.elements.titulo.value,link:f.elements.link.value,precio:f.elements.precio.value,precioAntes:f.elements.precioAntes.value,imagen:f.elements.imagen.value,categoria:f.elements.categoria.value,nota:f.elements.nota.value,video:f.elements.video.value,publicado:f.elements.publicado.checked};
    try{await api('POST','/api/promos',body);document.getElementById('dlg').close();await load()}catch(err){document.getElementById('feErr').textContent=err.message}
  }

  async function runImport(btn){
    var links=[];
    document.getElementById('links').value.split(/\r?\n/).forEach(function(line){
      var parts=line.split('|');var cat=parts.length>1?parts.slice(1).join('|').trim():'';
      parts[0].split(/\s+/).forEach(function(u){if(/^https?:\/\//i.test(u))links.push({u:u,c:cat})});
    });
    var log=document.getElementById('log');log.innerHTML='';
    if(!links.length){log.innerHTML='<li>Pegá al menos un link que empiece con https://</li>';return}
    btn.disabled=true;
    for(var i=0;i<links.length;i++){
      var L=links[i];links[i]=L.u;
      var li=document.createElement('li');li.textContent='Importando '+L.u+'…';log.appendChild(li);
      try{
        var d=await api('POST','/api/import',{link:L.u,categoria:L.c});
        li.textContent=d.vinculado?('Asignado a: '+d.promo.titulo+', '+money.format(d.promo.precio)):d.actualizado?('Actualizado: '+d.promo.titulo+', '+money.format(d.promo.precio)):(d.warning?('Quedó oculta para completar a mano: '+links[i]+'. '+d.warning):('Listo: '+d.promo.titulo+', '+money.format(d.promo.precio)));
      }catch(err){li.textContent='No se importó '+links[i]+': '+err.message}
    }
    btn.disabled=false;
    var keep=log.innerHTML;await load();document.getElementById('log').innerHTML=keep;
  }

  app.addEventListener('click',async function(e){
    var b=e.target.closest('[data-act]');if(!b)return;
    var act=b.getAttribute('data-act'),id=b.getAttribute('data-id');
    var p=id?st.promos.find(function(x){return x.id===id}):null;
    try{
      if(act==='logout'){key='';try{localStorage.removeItem('ofertonKey')}catch(x){}showLogin()}
      else if(act==='connect'){var d=await api('POST','/api/ml/connect');location.href=d.url}
      else if(act==='import')await runImport(b);
      else if(act==='add')openEditor(null);
      else if(act==='edit')openEditor(p);
      else if(act==='close')b.closest('dialog').close();
      else if(act==='flash'&&p){var on=(p.relampagoHasta||0)>Date.now();await api('POST','/api/relampago',{id:id,horas:on?0:6});await load()}
      else if(act==='toggle'&&p){var c=Object.assign({},p,{publicado:p.publicado===false});await api('POST','/api/promos',c);await load()}
      else if(act==='del'&&p){
        if(armed!==id){armed=id;render();setTimeout(function(){if(armed===id){armed=null;render()}},4000);return}
        armed=null;await api('DELETE','/api/promos/'+encodeURIComponent(id));await load();
      }
      else if(act==='diag'&&p){var o=document.getElementById('dbgOut');o.textContent='Consultando a Mercado Libre…';document.getElementById('dbg').showModal();try{var dd=await api('GET','/api/debug/'+encodeURIComponent(id));o.textContent=JSON.stringify(dd,null,2)}catch(x){o.textContent='Error: '+x.message}}
      else if(act==='campAdd'){
        var cu=document.getElementById('campUrl').value.trim();
        var cl=document.getElementById('campLog');cl.innerHTML='';
        var logc=function(t){var li=document.createElement('li');li.textContent=t;cl.appendChild(li)};
        if(!cu){logc('Pegá la dirección de la campaña.');return}
        b.disabled=true;
        var cr=await api('POST','/api/campaigns',{url:cu});
        logc('Campaña agregada. Leyendo productos…');
        await syncCampaign(cr.campaign.id,logc);
        var keepc=cl.innerHTML;await load();document.getElementById('campLog').innerHTML=keepc;
      }
      else if(act==='campSync'){
        var cid=b.getAttribute('data-cid');var cl2=document.getElementById('campLog');cl2.innerHTML='';
        b.disabled=true;
        await syncCampaign(cid,function(t){var li=document.createElement('li');li.textContent=t;cl2.appendChild(li)});
        var keep2=cl2.innerHTML;await load();document.getElementById('campLog').innerHTML=keep2;
      }
      else if(act==='campDel'){
        var cid2=b.getAttribute('data-cid');
        if(armed!==cid2){armed=cid2;render();setTimeout(function(){if(armed===cid2){armed=null;render()}},4000);return}
        armed=null;await api('DELETE','/api/campaigns/'+encodeURIComponent(cid2));await load();
      }
      else if(act==='pasteLink'&&p){
        var nl=prompt('Pegá el link de afiliado (meli.la) de: '+p.titulo);
        if(!nl)return;
        await api('POST','/api/promos/link',{id:id,link:nl.trim()});await load();
      }
      else if(act==='prices'){
        var txt=document.getElementById('pricesTxt').value;
        if(!txt.trim()){document.getElementById('pricesLog').innerHTML='<li>Pegá al menos una línea.</li>';return}
        b.disabled=true;
        var pr=await api('POST','/api/prices',{text:txt});
        await load();
        document.getElementById('pricesLog').innerHTML=pr.results.map(function(x){return '<li>'+esc(x)+'</li>'}).join('');
      }
      else if(act==='refresh'){b.disabled=true;var r=await api('POST','/api/refresh');await load();document.getElementById('refreshMsg').textContent='Se actualizaron '+r.actualizadas+' promos.'}
    }catch(err){if(err.status===401){key='';showLogin('La sesión venció. Ingresá de nuevo.')}else alert(err.message)}
  });

  if(key)load().catch(function(err){key='';showLogin(err.status===401?'':err.message)});else showLogin();
})();
`;

function adminPage() {
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>Panel</title>' + FONTS + '<style>' + CSS + '</style></head><body>' +
    '<div class="wrap" id="app"></div><script>' + ADMIN_JS + '</script></body></html>';
}

function messagePage(title, text) {
  return '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + escHtml(title) + '</title>' +
    FONTS + '<style>' + CSS + '</style></head><body><div class="wrap"><header class="top"><div><h1>' + escHtml(title) + '</h1><p class="tagline">' + escHtml(text) + '</p></div></header>' +
    '<p><a class="btn" href="/admin">Volver al panel</a></p></div></body></html>';
}

