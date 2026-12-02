const $ = id => document.getElementById(id);
const estado = { fotos: [], actual: -1, preset: 'producto', ajustes: {}, cola: Promise.resolve() };

// Presets
for (const [clave, p] of Object.entries(PRESETS)) {
  const b = document.createElement('button');
  b.dataset.preset = clave;
  b.innerHTML = `${p.nombre}<small>${p.desc}</small>`;
  b.onclick = () => elegirPreset(clave);
  $('presets').append(b);
}

// Sliders
for (const [clave, txt, min, max, paso] of SLIDERS) {
  const l = document.createElement('label');
  l.className = 'row';
  l.innerHTML = `${txt}<input type="range" min="${min}" max="${max}" step="${paso}" data-k="${clave}">`;
  l.querySelector('input').oninput = e => { estado.ajustes[clave] = +e.target.value; reprocesar(); };
  $('sliders').append(l);
}

function elegirPreset(clave) {
  estado.preset = clave;
  const p = PRESETS[clave];
  estado.ajustes = { ...p.ajustes };
  document.querySelectorAll('#presets button').forEach(b => b.classList.toggle('activo', b.dataset.preset === clave));
  document.querySelectorAll('#sliders input').forEach(i => i.value = estado.ajustes[i.dataset.k]);
  $('quitarFondo').checked = p.fondo;
  estado.fotos.forEach(f => f.salida = null);
  reprocesar();
}

['quitarFondo', 'usarIA', 'colorFondo', 'formato'].forEach(id => $(id).onchange = () => { estado.fotos.forEach(f => f.salida = null); reprocesar(); });

// Carga de fotos
const drop = $('drop');
$('file').onchange = e => cargar(e.target.files);
drop.ondragover = e => { e.preventDefault(); drop.classList.add('sobre'); };
drop.ondragleave = () => drop.classList.remove('sobre');
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('sobre'); cargar(e.dataTransfer.files); };

async function cargar(lista) {
  for (const f of [...lista].filter(f => f.type.startsWith('image/'))) {
    const img = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const miniatura = document.createElement('img');
    miniatura.src = URL.createObjectURL(f);
    const foto = { nombre: f.name.replace(/\.[^.]+$/, ''), img, miniatura, salida: null };
    miniatura.onclick = () => mostrar(estado.fotos.indexOf(foto));
    estado.fotos.push(foto);
    $('tira').append(miniatura);
  }
  if (estado.actual < 0 && estado.fotos.length) mostrar(0);
  $('bajarTodo').disabled = !estado.fotos.length;
}

function opciones() {
  return { ajustes: estado.ajustes, quitarFondo: $('quitarFondo').checked, usarIA: $('usarIA').checked, fondoColor: $('colorFondo').value, formato: $('formato').value };
}

function mostrar(i) {
  estado.actual = i;
  estado.fotos.forEach((f, j) => f.miniatura.classList.toggle('activo', j === i));
  reprocesar();
}

let pendiente = 0;
function reprocesar() {
  const foto = estado.fotos[estado.actual];
  if (!foto) return;
  const yo = ++pendiente;
  clearTimeout(reprocesar.t);
  reprocesar.t = setTimeout(async () => {
    $('estado').textContent = 'Procesando…';
    $('bajar').disabled = true;
    const salida = await procesarFoto(foto);
    if (yo !== pendiente) return;
    pintar(foto.img, salida);
    $('estado').textContent = `Listo: ${salida.width}×${salida.height}px`;
    $('bajar').disabled = false;
  }, 120);
}

function procesarFoto(foto) {
  // Una sola edición a la vez para no trabar el navegador.
  const p = estado.cola.then(async () => {
    foto.salida = await procesar(foto.img, PRESETS[estado.preset], opciones(), t => $('estado').textContent = t);
    return foto.salida;
  });
  estado.cola = p.catch(() => {});
  return p;
}

function pintar(img, salida) {
  const W = salida.width, H = salida.height;
  const a = $('antes'), d = $('despues');
  a.width = d.width = W; a.height = d.height = H;
  const ax = a.getContext('2d');
  const k = Math.max(W / img.width, H / img.height);
  ax.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
  d.getContext('2d').drawImage(salida, 0, 0);
  const comp = $('comparar');
  comp.classList.remove('vacio');
  comp.style.aspectRatio = `${W} / ${H}`;
}

$('divisor').oninput = e => $('despuesWrap').style.clipPath = `inset(0 0 0 ${e.target.value}%)`;

// Descargas
const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function descargar(foto) {
  const salida = foto.salida || await procesarFoto(foto);
  const tipo = $('formato').value;
  const blob = await new Promise(r => salida.toBlob(r, tipo, 0.92));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${foto.nombre}-${estado.preset}.${ext[tipo]}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$('bajar').onclick = () => descargar(estado.fotos[estado.actual]);
$('bajarTodo').onclick = async () => {
  for (const [i, f] of estado.fotos.entries()) {
    $('estado').textContent = `Descargando ${i + 1} de ${estado.fotos.length}…`;
    await descargar(f);
  }
  $('estado').textContent = 'Descargas listas';
};

elegirPreset('producto');
