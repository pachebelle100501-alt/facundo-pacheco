# Alertas cripto

Copia del código que está publicado (bajado de Vercel el 17/12/2026, deploy `dpl_819kAg8uDf9Ym4tiZXt3gp3YPVLY`).
Cada archivo se comprobó contra la huella SHA-1 que guarda Vercel.

- **Página (Vercel, proyecto `alertas-cripto`)**: `index.html` y los `.js` de esta carpeta. Se arma con `npm run build` (`build.mjs` → `dist/`).
- **APIs de Vercel**: `api/`. Proxies a Bitget y el análisis de velas.
- **Servidor de avisos (Cloudflare Worker `alertas-cripto`)**: `cloudflare/worker.js`. Avisos push, RSI del top 100 y guardián de posiciones. Usa la base D1 `alertas-cripto` y corre cada minuto.

## Falta en esta copia
La herramienta de Vercel corta los archivos largos, así que estos no se pudieron bajar enteros:
- `api/swing-history.js`, `api/swing-market.js` y `api/swing-weeks.js`. Siguen funcionando en Vercel; al publicar se referencian por su huella.
- `package-lock.json`. Se regenera con `npm install`.

**Importante:** publicá siempre desde esta carpeta. Publicar la versión vieja borró la app completa por unos minutos el 17/12.

## Pestaña Suelos
- La agrega `latino-ui.js` (botón y sección) y el contenido lo arma `suelos-ui.js`. `index.html` no se tocó.
- El ranking se lee de `suelos-data.json` **desde GitHub** (rama `claude/beautiful-wozniak-gpmvda`, repo público), así que la actualización semanal no necesita volver a publicar la app. Si esa rama se borra o se renombra, hay que cambiar `URL_DATOS` en `suelos-ui.js`.
- Lo genera `automatizaciones/suelo-altcoins/actualizar.py`. Una tarea programada lo corre los domingos a las 21:37 (hora de Argentina).
- Publicado el 17/12/2026 (deploy `dpl_FLhFv52bbCs71M2uDa4edf1Mzha7`).

## Pestaña Resumen y aviso de mínimos
- `resumen-ui.js` (pestaña agregada desde `latino-ui.js`, igual que Suelos) lee `resumen-diario.json` y `resumen-semanal.json` del repo (rama `claude/beautiful-wozniak-gpmvda`). Los genera `automatizaciones/suelo-altcoins/resumen.py`.
- Worker: `suelosTick` revisa cada 5 minutos el top 50 de Suelos contra el precio de Binance y manda un aviso cuando una moneda queda 0,5 % o más debajo de su mínimo de 12 meses (una vez por mínimo). Canal `suelos`, activo salvo que el suscriptor lo apague.
