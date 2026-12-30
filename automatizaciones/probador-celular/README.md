# Probador de celular

Abre una web en varios celulares simulados, toca los botones como un usuario y arma un informe con los errores y las capturas. No usa IA: correrlo no gasta tokens.

```
node automatizaciones/probador-celular/probar.mjs apps/fotos-pro
node automatizaciones/probador-celular/probar.mjs https://mi-sitio.com --celulares todos --pantallas 15
```

- `--celulares`: `sofia` (iPhone SE), `martin` (iPhone 15), `lucia` (Android de 360 px, modo oscuro), `raul` (Pixel 7, letra al 130 %), `carla` (iPhone acostado), `tablet` (iPad Mini) o `todos`. Sin esta opción usa `sofia,lucia`. Se agregan más en `celulares.mjs`.
- `--pantallas`: máximo por celular (10).
- `--salida`: carpeta del informe (`informe-celular/`, no se sube al repo). Deja `informe.html`, `resumen.md` y las capturas.

## Qué encuentra
Contenido que se sale de la pantalla, texto cortado, chico o difícil de leer, botones tapados, chicos o sin nombre, imágenes rotas, pedidos que fallan y errores de programa.

## Seguridad
Bloquea los pedidos que no sean de lectura (POST, PUT, DELETE), saltea botones como comprar, borrar, pagar o enviar, y entra sin ninguna sesión iniciada.

## Límites
- Todos los celulares corren sobre Chromium: el tamaño y el toque son los del iPhone, pero no el motor de Safari.
- No entra a pantallas con usuario y clave, ni prueba apps de Play Store o App Store.
- Una carpeta local no tiene sus `/api`: los 404 de `/api/...` son esperables. Para probar completo, usar la dirección publicada.

Necesita Node 20 o más y Playwright (`npm i -g playwright && npx playwright install chromium`; en la nube ya está).
Pruebas: `node --test pruebas/probar.test.mjs` dentro de esta carpeta.
