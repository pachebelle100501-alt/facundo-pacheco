import { readFile } from 'node:fs/promises';
import path from 'node:path';

const ORDEN = { alta: 0, media: 1, baja: 2 };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// El mismo error en varios celulares o pantallas cuenta una sola vez.
export function juntar(resultados) {
  const mapa = new Map();
  for (const r of resultados) for (const h of r.hallazgos) {
    const clave = `${h.tipo}|${h.donde}`;
    const e = mapa.get(clave) || { ...h, celulares: new Set(), pantallas: new Set() };
    e.celulares.add(r.id); e.pantallas.add(h.pantalla);
    mapa.set(clave, e);
  }
  return [...mapa.values()].sort((a, b) => ORDEN[a.gravedad] - ORDEN[b.gravedad] || b.celulares.size - a.celulares.size);
}

const cuenta = (errores) => ['alta', 'media', 'baja'].map((g) => `${errores.filter((e) => e.gravedad === g).length} de gravedad ${g}`).join(', ');

export function armarResumen(destino, resultados, errores, tope = 60) {
  const l = [`# Prueba en celular: ${destino}`, `${errores.length} errores distintos: ${cuenta(errores)}.`, ''];
  for (const r of resultados) l.push(`- ${r.id} (${r.nombre}): ${r.fallo ? `NO SE PUDO PROBAR: ${r.fallo}` : `${r.vistas.length} pantallas${r.pendientes ? `, quedaron ${r.pendientes} botones sin recorrer` : ''}${r.bloqueados ? `, ${r.bloqueados} envíos bloqueados` : ''}`}`);
  l.push('');
  for (const e of errores.slice(0, tope)) l.push(`- [${e.gravedad}] ${e.tipo}: ${e.donde}. ${e.detalle} (${[...e.celulares].join(', ')}; en «${[...e.pantallas][0]}»)`);
  if (errores.length > tope) l.push(`- … y ${errores.length - tope} más en el informe.`);
  return l.join('\n') + '\n';
}

export async function armarHtml(destino, resultados, errores, carpeta) {
  const bloques = [];
  for (const r of resultados) {
    const fotos = await Promise.all(r.vistas.map(async (v) => `<figure><img loading="lazy" alt="Captura de ${esc(v.nombre)}" src="data:image/jpeg;base64,${(await readFile(path.join(carpeta, v.foto))).toString('base64')}"><figcaption>${esc(v.nombre)}</figcaption></figure>`));
    bloques.push(`<h2>${esc(r.nombre)}</h2>${r.fallo ? `<p>No se pudo probar: ${esc(r.fallo)}</p>` : `<div class="fotos">${fotos.join('')}</div>`}`);
  }
  return `<!DOCTYPE html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prueba en celular</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:1000px;margin:auto;padding:16px;overflow-wrap:anywhere}h1{font-size:1.5rem}h2{font-size:1.15rem;margin-top:2rem}ul{list-style:none;padding:0}li{padding:10px 0;border-bottom:1px solid #8885}small{opacity:.75}.g{display:inline-block;min-width:3.6em;font-weight:700}.alta{color:light-dark(#b3261e,#ff8a80)}.media{color:light-dark(#8a5a00,#ffc561)}.fotos{display:flex;gap:12px;overflow-x:auto;padding-bottom:8px}figure{margin:0;flex:0 0 200px}img{width:100%;border:1px solid #8886;border-radius:10px}figcaption{font-size:.8rem}</style>
<h1>Prueba en celular: ${esc(destino)}</h1><p>${errores.length} errores distintos: ${cuenta(errores)}.</p>
<ul>${errores.map((e) => `<li><span class="g ${e.gravedad}">${e.gravedad}</span> <b>${esc(e.tipo)}</b>: ${esc(e.donde)}<br>${esc(e.detalle)}<br><small>${esc([...e.celulares].join(', '))} · en «${esc([...e.pantallas].slice(0, 3).join('», «'))}»</small></li>`).join('')}</ul>
${bloques.join('')}</html>`;
}
