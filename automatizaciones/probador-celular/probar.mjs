#!/usr/bin/env node
// Prueba una web en varios celulares simulados. No usa IA: no gasta tokens.
// Uso: node probar.mjs <carpeta o dirección> [--celulares sofia,raul|todos] [--pantallas 10] [--salida carpeta]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CELULARES, RAPIDOS } from './celulares.mjs';
import { revisarPantalla, listarTocables } from './revisar.mjs';
import { armarHtml, armarResumen, juntar } from './informe.mjs';

const PELIGROSO = /elimin|borr|compr|vend|pag(ar|o)|envi|public|confirm|transfer|retir|deposit|operar|orden|cerrar (posici|sesi|todo)|delete|remove|buy|sell|pay|send|submit|logout/i;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

function cargarPlaywright() {
  const pedir = createRequire(import.meta.url);
  try { return pedir('playwright'); } catch {}
  try { return pedir(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } catch {}
  throw new Error('Falta Playwright: npm i -g playwright && npx playwright install chromium');
}

async function servir(carpeta) {
  const raiz = path.resolve(carpeta);
  const s = createServer(async (q, r) => {
    try {
      let f = path.resolve(raiz, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname));
      if (f !== raiz && !f.startsWith(raiz + path.sep)) throw 0;
      if ((await stat(f)).isDirectory()) f = path.join(f, 'index.html');
      let datos = await readFile(f);
      // Las páginas hechas como artefacto de Claude no traen el armazón: lo pone claude.ai. Acá se imita.
      if (/\.html$/i.test(f) && !/<!doctype|<html/i.test(datos.toString('utf8', 0, 2000)))
        datos = '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>[hidden]{display:none!important}</style>' + datos;
      const tipo = TIPOS[path.extname(f).toLowerCase()] || 'application/octet-stream';
      r.writeHead(200, { 'content-type': /^text|json|javascript/.test(tipo) ? `${tipo}; charset=utf-8` : tipo }).end(datos);
    } catch { r.writeHead(404).end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}/`, cerrar: () => s.close() };
}

async function probarCelular(navegador, equipos, id, inicio, { pantallas, salida }) {
  const cel = CELULARES[id];
  const ctx = await navegador.newContext({ ...equipos[cel.equipo], locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', serviceWorkers: 'block', ...cel.opciones });
  const origen = new URL(inicio).origin;
  const hallazgos = [], vistas = [], tocados = new Set(), firmas = new Set();
  let pantalla = 'Inicio', bloqueados = 0;
  // Solo lectura: nada de lo que se toca puede mandar datos.
  await ctx.route('**/*', (ruta) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(ruta.request().method())) return ruta.continue();
    bloqueados++;
    return ruta.abort('blockedbyclient');
  });
  const pag = await ctx.newPage();
  const anotar = (tipo, gravedad, donde, detalle) => hallazgos.push({ tipo, gravedad, donde, detalle, pantalla });
  pag.on('pageerror', (e) => anotar('Error de programa', 'alta', 'código', String(e.message).slice(0, 200)));
  pag.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) anotar('No carga', r.url().startsWith(origen) ? 'alta' : 'media', new URL(r.url()).pathname.slice(0, 80), `respuesta ${r.status()} de ${new URL(r.url()).host}`); });
  pag.on('dialog', (d) => d.dismiss().catch(() => {}));

  const abrir = async () => {
    await pag.goto(inicio, { waitUntil: 'load', timeout: 45000 });
    if (cel.letra) await pag.addStyleTag({ content: `html{-webkit-text-size-adjust:${cel.letra}%!important;text-size-adjust:${cel.letra}%!important}` }).catch(() => {});
    await pag.waitForTimeout(900);
  };
  const tocar = async (c) => { await pag.locator(c).first().tap({ timeout: 2500 }); await pag.waitForTimeout(500); };
  const firma = () => pag.evaluate(() => location.pathname + location.hash + '|' + document.body.innerText.replace(/[\d.,:%$+-]+/g, '').replace(/\s+/g, ' ').slice(0, 3000));

  const cola = [{ pasos: [], nombre: 'Inicio' }];
  while (cola.length && vistas.length < pantallas) {
    const { pasos, nombre } = cola.shift();
    pantalla = nombre;
    try {
      await abrir();
      for (const p of pasos) await tocar(p);
    } catch (e) {
      if (!pasos.length) throw e;
      const ventana = await pag.evaluate(() => {
        for (let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); e; e = e.parentElement) {
          const r = e.getBoundingClientRect();
          if (getComputedStyle(e).position === 'fixed' && r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9) return true;
        }
      }).catch(() => false);
      if (/intercepts pointer events/.test(e.message) && ventana) anotar('Una ventana tapa todo', 'alta', nombre.split(' → ').slice(0, -1).pop() || 'Inicio', 'hay una ventana abierta encima y no deja tocar el resto; si es un aviso inicial, puede ser a propósito');
      else if (/intercepts pointer events/.test(e.message)) anotar('Botón tapado', 'alta', nombre.split(' → ').pop(), 'otro elemento está encima y no deja tocarlo');
      continue;
    }
    if (new URL(pag.url()).origin !== origen) continue;
    const f = await firma();
    if (firmas.has(f)) continue;
    firmas.add(f);
    hallazgos.push(...(await pag.evaluate(revisarPantalla)).map((h) => ({ ...h, pantalla })));
    const foto = `${id}-${String(vistas.length + 1).padStart(2, '0')}.jpg`;
    await pag.screenshot({ path: path.join(salida, foto), type: 'jpeg', quality: 70, scale: 'css' });
    vistas.push({ nombre, foto });
    if (pasos.length >= 3) continue;
    for (const t of await pag.evaluate(listarTocables)) {
      const clave = t.href || t.camino + t.texto;
      if (tocados.has(clave) || t.nueva || PELIGROSO.test(t.texto)) continue;
      if (t.href && (!/^https?:/.test(t.href) || new URL(t.href).origin !== origen)) continue;
      tocados.add(clave);
      cola.push({ pasos: [...pasos, t.camino], nombre: (pasos.length ? nombre + ' → ' : '') + (t.texto || 'botón sin nombre') });
    }
  }
  await ctx.close();
  return { id, nombre: cel.nombre, hallazgos, vistas, bloqueados, pendientes: cola.length };
}

export async function probar(destino, { celulares = RAPIDOS, pantallas = 10, salida }) {
  const { chromium, devices } = cargarPlaywright();
  const local = /^https?:\/\//.test(destino) ? null : await servir(destino);
  const inicio = local ? local.url : destino;
  await mkdir(salida, { recursive: true });
  const navegador = await chromium.launch();
  const resultados = [];
  try {
    // De a dos, para que alcance con una PC modesta.
    const cola = [...celulares];
    await Promise.all([0, 1].map(async () => {
      for (let id; (id = cola.shift());) {
        try { resultados.push(await probarCelular(navegador, devices, id, inicio, { pantallas, salida })); }
        catch (e) { resultados.push({ id, nombre: CELULARES[id].nombre, hallazgos: [], vistas: [], bloqueados: 0, pendientes: 0, fallo: e.message.split('\n')[0] }); }
      }
    }));
  } finally { await navegador.close(); local?.cerrar(); }
  resultados.sort((a, b) => celulares.indexOf(a.id) - celulares.indexOf(b.id));
  const errores = juntar(resultados);
  await writeFile(path.join(salida, 'informe.html'), await armarHtml(destino, resultados, errores, salida));
  await writeFile(path.join(salida, 'resumen.md'), armarResumen(destino, resultados, errores));
  return { resultados, errores };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), op = {}, sueltos = [];
  for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? (op[args[i].slice(2)] = args[++i]) : sueltos.push(args[i]);
  const celulares = op.celulares === 'todos' ? Object.keys(CELULARES) : op.celulares?.split(',') || RAPIDOS;
  const malos = celulares.filter((c) => !CELULARES[c]);
  const pantallas = Number(op.pantallas || 10);
  if (!sueltos[0] || malos.length || !(pantallas > 0)) {
    console.error(`${malos.length ? `No existe: ${malos}\n` : ''}Uso: node probar.mjs <carpeta o dirección> [--celulares ${Object.keys(CELULARES)}|todos] [--pantallas 10] [--salida carpeta]`);
    process.exit(2);
  }
  const salida = path.resolve(op.salida || 'informe-celular');
  const { resultados, errores } = await probar(sueltos[0], { celulares, pantallas, salida });
  console.log(armarResumen(sueltos[0], resultados, errores, 15));
  console.log(`Informe con capturas: ${path.join(salida, 'informe.html')}`);
  if (resultados.every((r) => r.fallo)) process.exit(1);
}
