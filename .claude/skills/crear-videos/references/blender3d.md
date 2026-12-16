# Personaje 3D con Blender (gratis)

`plantilla/blender/personaje3d.py` arma un personaje de dibujo animado (cuerpo redondo, ojos grandes, boca, brazos) que:
- mueve la boca con cada palabra de la voz (usa los tiempos de `voz.py`),
- parpadea cada ~3 s, rebota y se balancea,
- gesticula con los brazos en palabras fuertes (con `!`, `?` o largas),
- cambia el color del fondo con cada escena y la cámara se acerca despacio.

Personalizar en el guion o en `marca.json`: `"personaje": {"color": "#4cc9f0"}`. Para otro diseño (otra forma, accesorios, un objeto del tema), editá solo la sección "Personaje" del script y probá con `--borrador`.

## Instalar en tu PC (Windows)
1. Instalá Blender desde blender.org (gratis). Anotá dónde quedó `blender.exe`.
2. En la carpeta del episodio, después de `voz.py`:
   `"C:\\Program Files\\Blender Foundation\\Blender 5.x\\blender.exe" -b -P blender/personaje3d.py -- guion.json --borrador`
3. Si se ve bien, el final: mismo comando sin `--borrador`. Con placa de video agregá `--motor eevee`.
Alternativa sin instalar Blender: `pip install bpy` (necesita la versión de Python que pida bpy) y `python blender/personaje3d.py guion.json`.

## Tiempos medidos
| Dónde | Modo | Tiempo |
|---|---|---|
| Nube, 4 núcleos sin placa | borrador (540x960, Cycles 8 muestras) | 5 min por 6 s de video |
| Nube, 4 núcleos sin placa | final (1080x1920, 48 muestras) | estimado 1,5–2 h por 30 s |
| PC con placa de video | final con `--motor eevee` | estimado 5–15 min por 30 s |

El render no gasta tokens: Claude solo escribe el guion y lanza el comando. Dejalo corriendo y revisá el resultado.

## Errores comunes
- Colores lavados: el script convierte los hex a color lineal y usa la vista Standard; no cambies a AgX/Filmic si querés colores de dibujo animado.
- El personaje tapa los subtítulos: subí la cámara (`cam.location` z) o bajá el tamaño del cuerpo.
- Boca quieta: falta `palabras` en el guion; corré `voz.py` antes que Blender.
