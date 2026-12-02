// Motor de edición: todo corre en el navegador, sin subir fotos a ningún servidor.
const PRESETS = {
  producto:   { nombre: 'Producto',      desc: 'Fondo blanco, centrado, sombra', w: 2000, h: 2000, encuadre: 'sujeto', fondo: true, sombra: true, margen: 0.10, ajustes: { auto: 1, contraste: 10, saturacion: 5, calidez: 0, sombras: 10, nitidez: 60, vineta: 0 } },
  marketplace:{ nombre: 'Marketplace',   desc: 'MercadoLibre / Amazon 1200px',   w: 1200, h: 1200, encuadre: 'sujeto', fondo: true, sombra: false, margen: 0.06, ajustes: { auto: 1, contraste: 8, saturacion: 5, calidez: 0, sombras: 10, nitidez: 50, vineta: 0 } },
  retrato:    { nombre: 'Retrato',       desc: 'Piel cálida, 4:5, viñeta suave', w: 1600, h: 2000, encuadre: 'cubrir', fondo: false, ajustes: { auto: 0.8, contraste: 6, saturacion: 0, calidez: 8, sombras: 20, nitidez: 20, vineta: 25 } },
  instagram:  { nombre: 'Post redes',    desc: 'Instagram / Facebook 4:5',       w: 1080, h: 1350, encuadre: 'cubrir', fondo: false, ajustes: { auto: 1, contraste: 14, saturacion: 18, calidez: 3, sombras: 15, nitidez: 45, vineta: 10 } },
  historia:   { nombre: 'Historia',      desc: 'Stories / Reels 9:16',           w: 1080, h: 1920, encuadre: 'historia', fondo: false, ajustes: { auto: 1, contraste: 12, saturacion: 15, calidez: 2, sombras: 15, nitidez: 40, vineta: 0 } },
  inmueble:   { nombre: 'Inmueble',      desc: 'Ambientes luminosos 16:9',       w: 1920, h: 1080, encuadre: 'cubrir', fondo: false, ajustes: { auto: 1, contraste: 8, saturacion: 12, calidez: 2, sombras: 40, nitidez: 40, vineta: 0 } },
  comida:     { nombre: 'Comida',        desc: 'Colores apetitosos 1:1',         w: 1080, h: 1080, encuadre: 'cubrir', fondo: false, ajustes: { auto: 1, contraste: 12, saturacion: 25, calidez: 10, sombras: 15, nitidez: 50, vineta: 15 } },
  original:   { nombre: 'Solo mejorar',  desc: 'Mismo tamaño, más calidad',      w: 0, h: 0, encuadre: 'original', fondo: false, ajustes: { auto: 1, contraste: 8, saturacion: 8, calidez: 0, sombras: 15, nitidez: 40, vineta: 0 } },
};

const SLIDERS = [
  ['auto', 'Corrección automática', 0, 1, 0.05],
  ['contraste', 'Contraste', -30, 40, 1],
  ['saturacion', 'Saturación', -50, 50, 1],
  ['calidez', 'Calidez', -30, 30, 1],
  ['sombras', 'Aclarar sombras', 0, 60, 1],
  ['nitidez', 'Nitidez', 0, 100, 1],
  ['vineta', 'Viñeta', 0, 60, 1],
];

const MAX_LADO = 2400;

function lienzo(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

function aLienzo(img) {
  const k = Math.min(1, MAX_LADO / Math.max(img.width, img.height));
  const c = lienzo(Math.round(img.width * k), Math.round(img.height * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// ---------- Color ----------
function percentil(hist, total, p) {
  let acc = 0, objetivo = total * p;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= objetivo) return i; }
  return 255;
}

function mejorar(c, a, mascara) {
  const ctx = c.getContext('2d');
  const im = ctx.getImageData(0, 0, c.width, c.height), d = im.data, n = d.length / 4;
  const usar = i => !mascara || mascara[i] > 128; // medir solo el sujeto si hay máscara
  const hr = new Uint32Array(256), hg = new Uint32Array(256), hb = new Uint32Array(256);
  let cuenta = 0;
  for (let i = 0, p = 0; p < n; p++, i += 4) if (usar(p)) { hr[d[i]]++; hg[d[i + 1]]++; hb[d[i + 2]]++; cuenta++; }
  cuenta = cuenta || 1;

  // Niveles por canal (corrige exposición y dominante de color), mezclado según "auto".
  const lo = [hr, hg, hb].map(h => percentil(h, cuenta, 0.005));
  const hi = [hr, hg, hb].map(h => percentil(h, cuenta, 0.995));
  const loC = Math.min(...lo), hiC = Math.max(...hi);
  const t = a.auto;
  const luts = [0, 1, 2].map(ch => {
    const l0 = lo[ch] * 0.7 + loC * 0.3, h0 = hi[ch] * 0.7 + hiC * 0.3; // balance de blancos suave
    const lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) {
      const est = Math.min(1, Math.max(0, (v - l0) / Math.max(1, h0 - l0)));
      lut[v] = (1 - t) * (v / 255) + t * est;
    }
    return lut;
  });

  // Exposición: gamma para llevar la luminancia media a ~0.5
  let suma = 0;
  for (let i = 0, p = 0; p < n; p += 7, i += 28) if (usar(p)) suma += 0.299 * luts[0][d[i]] + 0.587 * luts[1][d[i + 1]] + 0.114 * luts[2][d[i + 2]];
  const media = Math.max(0.02, suma / Math.max(1, cuenta / 7));
  const gamma = 1 + t * (Math.min(1.6, Math.max(0.65, Math.log(0.48) / Math.log(media))) - 1);

  const k = a.contraste / 100, sh = a.sombras / 100, cal = a.calidez / 100, sat = 1 + a.saturacion / 100;
  const tonal = new Uint8ClampedArray(256 * 3);
  for (let ch = 0; ch < 3; ch++) for (let v = 0; v < 256; v++) {
    let x = Math.pow(luts[ch][v], 1 / gamma);
    x += sh * 0.5 * x * Math.pow(1 - x, 2) * 4 * 0.5;            // levanta sombras
    x = x + k * (x - 0.5) * (1 - Math.abs(2 * x - 1)) * 1.2 + k * (x - 0.5) * 0.3; // curva S
    if (ch === 0) x += cal * 0.12 * (1 - x); if (ch === 2) x -= cal * 0.12 * x;     // calidez
    tonal[ch * 256 + v] = Math.round(Math.min(1, Math.max(0, x)) * 255);
  }
  for (let i = 0; i < d.length; i += 4) {
    let r = tonal[d[i]], g = tonal[256 + d[i + 1]], b = tonal[512 + d[i + 2]];
    if (sat !== 1) { const L = 0.299 * r + 0.587 * g + 0.114 * b; r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  ctx.putImageData(im, 0, 0);
}

function enfocar(c, cantidad) {
  if (cantidad <= 0) return;
  const ctx = c.getContext('2d'), w = c.width, h = c.height;
  const im = ctx.getImageData(0, 0, w, h), s = im.data, o = new Uint8ClampedArray(s);
  const k = cantidad / 100 * 0.9;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4;
    for (let ch = 0; ch < 3; ch++) {
      const j = i + ch;
      const vec = (s[j - 4] + s[j + 4] + s[j - w * 4] + s[j + w * 4]) / 4;
      o[j] = s[j] + k * (s[j] - vec) * 2;
    }
  }
  im.data.set(o); ctx.putImageData(im, 0, 0);
}

// ---------- Fondo ----------
// Sin IA: rellena desde los bordes los píxeles parecidos al color del fondo (fondos lisos).
function mascaraSimple(c) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const borde = [];
  for (let x = 0; x < w; x += 4) borde.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += 4) borde.push(y * w, y * w + w - 1);
  const med = ch => { const v = borde.map(p => d[p * 4 + ch]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const ref = [med(0), med(1), med(2)];
  const dif = borde.map(p => Math.hypot(d[p * 4] - ref[0], d[p * 4 + 1] - ref[1], d[p * 4 + 2] - ref[2])).sort((a, b) => a - b);
  const tol = Math.min(70, Math.max(22, dif[Math.floor(dif.length * 0.9)] * 1.6));
  const fondo = new Uint8Array(w * h), pila = [];
  for (const p of borde) pila.push(p);
  while (pila.length) {
    const p = pila.pop(); if (fondo[p]) continue;
    const i = p * 4;
    if (Math.hypot(d[i] - ref[0], d[i + 1] - ref[1], d[i + 2] - ref[2]) > tol) continue;
    fondo[p] = 1;
    const x = p % w;
    if (x > 0) pila.push(p - 1); if (x < w - 1) pila.push(p + 1);
    if (p >= w) pila.push(p - w); if (p < w * (h - 1)) pila.push(p + w);
  }
  const m = new Uint8ClampedArray(w * h);
  for (let p = 0; p < w * h; p++) m[p] = fondo[p] ? 0 : 255;
  return suavizarMascara(m, w, h);
}

function suavizarMascara(m, w, h) {
  const o = new Uint8ClampedArray(m);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    o[p] = (m[p] * 4 + m[p - 1] + m[p + 1] + m[p - w] + m[p + w]) / 8;
  }
  return o;
}

let modeloIA = null;
async function mascaraIA(c) {
  if (!modeloIA) modeloIA = import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.4.5/+esm');
  const { removeBackground } = await modeloIA;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const sal = await removeBackground(blob);
  const img = await createImageBitmap(sal);
  const t = lienzo(c.width, c.height), tx = t.getContext('2d');
  tx.drawImage(img, 0, 0, c.width, c.height);
  const d = tx.getImageData(0, 0, c.width, c.height).data, m = new Uint8ClampedArray(c.width * c.height);
  for (let p = 0; p < m.length; p++) m[p] = d[p * 4 + 3];
  return m;
}

function aplicarMascara(c, m) {
  const ctx = c.getContext('2d'), im = ctx.getImageData(0, 0, c.width, c.height);
  for (let p = 0; p < m.length; p++) im.data[p * 4 + 3] = m[p];
  ctx.putImageData(im, 0, 0);
}

function cajaSujeto(m, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 40) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? { x: 0, y: 0, w, h } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// ---------- Encuadre ----------
function componer(c, p, opc, caja) {
  const W = p.w || c.width, H = p.h || c.height;
  const out = lienzo(W, H), o = out.getContext('2d');
  o.imageSmoothingQuality = 'high';
  if (opc.fondoColor && (opc.quitarFondo || opc.formato !== 'image/png')) { o.fillStyle = opc.fondoColor; o.fillRect(0, 0, W, H); }

  if (p.encuadre === 'sujeto' && caja) {
    const disp = Math.min(W * (1 - 2 * p.margen) / caja.w, H * (1 - 2 * p.margen) / caja.h);
    const dw = caja.w * disp, dh = caja.h * disp, dx = (W - dw) / 2, dy = (H - dh) / 2;
    if (p.sombra && opc.quitarFondo) {
      const cy = dy + dh, rx = dw * 0.45, ry = Math.max(6, dh * 0.035);
      o.save(); o.translate(W / 2, cy); o.scale(1, ry / rx);
      const g = o.createRadialGradient(0, 0, 0, 0, 0, rx);
      g.addColorStop(0, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      o.fillStyle = g; o.beginPath(); o.arc(0, 0, rx, 0, Math.PI * 2); o.fill(); o.restore();
    }
    o.drawImage(c, caja.x, caja.y, caja.w, caja.h, dx, dy, dw, dh);
  } else if (p.encuadre === 'historia') {
    const kc = Math.max(W / c.width, H / c.height), chico = lienzo(Math.max(1, W / 24 | 0), Math.max(1, H / 24 | 0));
    chico.getContext('2d').drawImage(c, (W - c.width * kc) / 2 / 24, (H - c.height * kc) / 2 / 24, c.width * kc / 24, c.height * kc / 24);
    o.drawImage(chico, 0, 0, W, H); o.fillStyle = 'rgba(0,0,0,.25)'; o.fillRect(0, 0, W, H);
    const k = Math.min(W / c.width, H / c.height);
    o.drawImage(c, (W - c.width * k) / 2, (H - c.height * k) / 2, c.width * k, c.height * k);
  } else if (p.encuadre === 'cubrir') {
    const k = Math.max(W / c.width, H / c.height), dw = c.width * k, dh = c.height * k;
    const foco = H > W ? 0.4 : 0.5; // retratos: prioriza la parte de arriba (rostro)
    o.drawImage(c, (W - dw) / 2, (H - dh) * foco, dw, dh);
  } else {
    o.drawImage(c, 0, 0);
  }
  if (opc.ajustes.vineta > 0) {
    const g = o.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${opc.ajustes.vineta / 100})`);
    o.globalCompositeOperation = 'source-atop'; o.fillStyle = g; o.fillRect(0, 0, W, H);
  }
  return out;
}

// ---------- Flujo completo ----------
async function procesar(img, p, opc, avisar = () => {}) {
  const c = aLienzo(img);
  let m = null;
  if (opc.quitarFondo) {
    if (opc.usarIA) {
      try { avisar('Quitando fondo con IA…'); m = await mascaraIA(c); }
      catch (e) { console.warn('IA no disponible, uso método simple', e); avisar('IA no disponible, uso método simple…'); }
    }
    if (!m) m = mascaraSimple(c);
  }
  avisar('Mejorando luz y color…');
  mejorar(c, opc.ajustes, m);
  enfocar(c, opc.ajustes.nitidez);
  let caja = null;
  if (m) { aplicarMascara(c, m); caja = cajaSujeto(m, c.width, c.height); }
  else if (p.encuadre === 'sujeto') caja = { x: 0, y: 0, w: c.width, h: c.height };
  return componer(c, p, opc, caja);
}

if (typeof module !== 'undefined') module.exports = { PRESETS, SLIDERS, procesar };
