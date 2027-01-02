import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { probar } from '../probar.mjs';

const aqui = import.meta.dirname;
const salida = () => mkdtemp(path.join(tmpdir(), 'probador-'));

test('encuentra los errores puestos a propósito y no toca lo peligroso', async () => {
  const dir = await salida();
  const { resultados, errores } = await probar(path.join(aqui, 'app-con-errores'), { celulares: ['sofia', 'raul'], salida: dir });
  const tipos = new Set(errores.map((e) => e.tipo));
  for (const t of ['Se sale de la pantalla', 'Texto cortado', 'Botón muy chico', 'Texto difícil de leer', 'Imagen rota', 'No carga', 'El iPhone hace zoom solo al escribir', 'Botón tapado', 'Error de programa'])
    assert.ok(tipos.has(t), `no encontró: ${t}`);
  for (const r of resultados) {
    assert.equal(r.fallo, undefined);
    assert.ok(r.bloqueados > 0, 'el envío tenía que bloquearse');
    assert.ok(r.vistas.some((v) => v.nombre === 'Ver detalle'));
    assert.ok(!r.vistas.some((v) => /Borrar/.test(v.nombre)));
  }
  assert.match(await readFile(path.join(dir, 'informe.html'), 'utf8'), /data:image\/jpeg/);
});

test('no inventa errores en una app sana', async () => {
  const { resultados, errores } = await probar(path.join(aqui, 'app-sana'), { celulares: ['sofia', 'lucia', 'raul', 'carla', 'tablet'], salida: await salida() });
  assert.ok(resultados.every((r) => !r.fallo && r.vistas.length));
  assert.deepEqual(errores.map((e) => `${e.tipo}: ${e.donde}`), []);
});
