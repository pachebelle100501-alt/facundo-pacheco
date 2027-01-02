// Corre dentro de la página. Devuelve los errores visibles de la pantalla actual.
export function revisarPantalla() {
  const ancho = document.documentElement.clientWidth;
  const errores = [];
  const nombre = (e) => {
    const texto = (e.getAttribute('aria-label') || e.innerText || e.placeholder || e.alt || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const id = e.id ? '#' + e.id : e.classList[0] ? '.' + e.classList[0] : '';
    return `${e.tagName.toLowerCase()}${id}${texto ? ` «${texto}»` : ''}`;
  };
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  };
  const sumar = (tipo, gravedad, e, detalle) => errores.push({ tipo, gravedad, donde: e ? nombre(e) : 'página', detalle });
  // Lo que está dentro de un contenedor con scroll o recorte propio no ensancha la página.
  const contenido = (e) => {
    for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement)
      if (getComputedStyle(p).overflowX !== 'visible') return true;
    return false;
  };
  const todos = [...document.body.querySelectorAll('*')].filter(visible);

  const vp = document.querySelector('meta[name=viewport]')?.content || '';
  if (!vp) sumar('Sin configuración para celular', 'alta', null, 'falta la etiqueta viewport: se ve como en una computadora');
  else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(vp)) sumar('No deja agrandar', 'baja', null, 'la página bloquea el zoom con los dedos');

  if (document.documentElement.scrollWidth > ancho + 1) {
    const culpables = todos.filter((e) => e.getBoundingClientRect().right + scrollX > ancho + 1 && !contenido(e));
    const hojas = culpables.filter((e) => !culpables.some((o) => o !== e && e.contains(o))).slice(0, 3);
    for (const e of hojas.length ? hojas : [null]) sumar('Se sale de la pantalla', 'alta', e, `la página mide ${document.documentElement.scrollWidth} px y la pantalla ${ancho} px`);
  }

  const tocables = todos.filter((e) => e.matches('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[onclick]'));
  for (const e of tocables) {
    const r = e.getBoundingClientRect();
    const enTexto = e.tagName === 'A' && getComputedStyle(e).display === 'inline';
    const conEtiqueta = e.matches('input') && e.labels?.length;
    if (!enTexto && !conEtiqueta && (r.width < 24 || r.height < 24)) sumar('Botón muy chico', 'media', e, `${Math.round(r.width)}×${Math.round(r.height)} px; lo mínimo es 24×24`);
    if (e.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=button]):not([type=submit]):not([type=color]),select,textarea') && parseFloat(getComputedStyle(e).fontSize) < 16)
      sumar('El iPhone hace zoom solo al escribir', 'baja', e, `letra de ${parseFloat(getComputedStyle(e).fontSize)} px; hace falta 16`);
    if (e.matches('input:not([type=submit]):not([type=button]),select,textarea') && !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.placeholder && !e.title)
      sumar('Campo sin nombre', 'baja', e, 'no se sabe qué hay que completar');
    if (e.matches('button,a[href],[role=button]') && !e.innerText.trim() && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.title && !e.querySelector('img[alt]:not([alt=""]),svg title'))
      sumar('Botón sin nombre', 'baja', e, 'un lector de pantalla no puede decir qué hace');
  }

  for (const e of todos) {
    const c = getComputedStyle(e);
    const texto = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.trim()).join('');
    if (!texto) continue;
    const corta = (v) => v === 'hidden' || v === 'clip';
    if (c.textOverflow !== 'ellipsis' && c.webkitLineClamp === 'none' && e.clientWidth > 1 &&
      ((corta(c.overflowX) && e.scrollWidth > e.clientWidth + 2) || (corta(c.overflowY) && e.scrollHeight > e.clientHeight + 4)))
      sumar('Texto cortado', 'alta', e, 'el texto no entra en su lugar');
    if (parseFloat(c.fontSize) < 10) sumar('Letra muy chica', 'media', e, `${parseFloat(c.fontSize)} px`);
    const contraste = calcularContraste(e, c);
    if (contraste && contraste < 3) sumar('Texto difícil de leer', 'media', e, `contraste ${contraste.toFixed(1)}; lo recomendado es 4,5`);
  }
  for (const i of document.images) if (i.complete && !i.naturalWidth && i.getAttribute('src') && visible(i)) sumar('Imagen rota', 'alta', i, i.getAttribute('src').slice(0, 80));
  return errores;

  function calcularContraste(e, c) {
    const leer = (s) => { const m = s.match(/^rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(/[\s,/]+/).map(Number); return { v, a: v[3] ?? 1 }; };
    const letra = leer(c.color);
    if (!letra || letra.a < 1 || e.disabled || e.closest('[disabled]') || c.backgroundClip === 'text') return null;
    let fondo = [255, 255, 255];
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.backgroundImage !== 'none' || +s.opacity < 1 || ['fixed', 'absolute', 'sticky'].includes(s.position)) return null;
      const f = leer(s.backgroundColor);
      if (!f) return null;
      if (f.a === 1) { fondo = f.v; break; }
      if (f.a > 0) return null;
      if (p === document.documentElement && s.colorScheme.includes('dark')) return null;
    }
    const luz = (v) => { const [r, g, b] = v.slice(0, 3).map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const [x, y] = [luz(letra.v), luz(fondo)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  }
}

// Lista lo que se puede tocar, con un camino CSS para volver a encontrarlo.
export function listarTocables() {
  const camino = (e) => {
    const partes = [];
    for (; e && e !== document.body; e = e.parentElement) {
      if (e.id && document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) { partes.unshift('#' + CSS.escape(e.id)); return partes.join(' > '); }
      partes.unshift(`${e.tagName.toLowerCase()}:nth-child(${[...e.parentElement.children].indexOf(e) + 1})`);
    }
    return 'body > ' + partes.join(' > ');
  };
  return [...document.querySelectorAll('button,a[href],[role=button],[role=tab],summary')]
    .filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !e.disabled)
    .map((e) => ({ camino: camino(e), texto: (e.getAttribute('aria-label') || e.innerText || e.title || '').trim().replace(/\s+/g, ' ').slice(0, 40), href: e.tagName === 'A' ? e.href : '', nueva: e.target === '_blank' || e.hasAttribute('download') }));
}
