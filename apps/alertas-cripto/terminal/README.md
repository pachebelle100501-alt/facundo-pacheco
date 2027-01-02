# Terminal de la app de alertas: cambios

`parche.mjs` pone el gráfico de [`../../grafico-comun`](../../grafico-comun) en `terminal.html`. `puente.js` conserva los dibujos ya guardados y suma las alertas del gráfico a la lista de la app, que es la que avisa con todo cerrado (solo cripto, con precio spot).

- `senales-ya.js`: muestra al instante la última lectura del radar (celular, después servidor con `/api/saltos?ya=1`) y la reemplaza cuando llega la nueva, que tarda unos 30 s. También guarda el historial, 30 días.
- `verde-auto.js` y `verde-auto-api.js`: `/api/seguir` contesta la operación `auto:verde` de la terminal con las compras en semáforo verde nuevas (última hora), para que las abra sola.
- `saltos-memoria.js`: se agrega al final de `api/saltos.js`. Guarda cada lectura en Runtime Cache de Vercel (`@vercel/functions`). Si no está, todo sigue como antes, pero sin el atajo.
- `historial.js`: sección Historial. Volumen y Trading Latino (`/latino/log`).
- Tocar un aviso abre `terminal.html#aviso-SOL`, que lleva a la señal vigente de esa moneda.
- Objetivos de las señales de volumen (30/12/2026): TP1 a 1,75 veces el riesgo, TP2 a 5 y TP3 en +100 %, de menor a mayor. El short en contra no cambia. `pruebas/objetivos.publicacion.mjs` lo comprueba durante el build, sobre la regla ya parchada.
- `seguir-solo.js` (dentro de `terminal-real.js`): al tocar «Operar en Bitget» la operación queda en seguimiento y va al servidor de avisos.
- `enlazar.js` (también dentro de `terminal-real.js`): una sola lista con lo abierto en Bitget. La terminal deja la lectura cifrada en `/api/seguir` (`enlace-api.js`, Runtime Cache, 30 días) y la app la lee cada minuto con la llave que recibió una vez en `#enlace=…`. Junta las repetidas (una por moneda y lado), respeta stop y TP reales y pasa a Terminadas lo que se cerró.
- `seguir-consejo.js` (lo usa `api/seguir.js`): avisos de giro en 1 h, giro que se deshace y break even al llegar 1 a 1, y el consejo de la lista. También avisa si va en contra (mitad del camino al stop, o 3 % sin stop), dónde conviene un cierre parcial y las zonas de 4 h donde el precio ya se dio vuelta. En lo enlazado calla los avisos que ya da la terminal. No cambia el plan; no toca las `term:`, que ya avisa la terminal. Sin medir.
- `pruebas/seguir.publicacion.mjs` lo comprueba durante el build sobre los archivos ya parchados.
- `node --test pruebas/*.test.mjs`.

## Publicar
Primero la terminal de Bitget: de ahí salen `/api/moneda` y `/api/puestos` (el plan gratis de Vercel permite 12 funciones y esta app ya las usa).

Base: archivos `src/` del deploy `dpl_GJQ1cu7SexrDfnpGXHWA1s3yMxWk`, por SHA-1, más `mercado.js` y `aciertos.js` de la terminal. El build baja `apps/` de GitHub en un commit fijo, corre `parche.mjs` y después `build.mjs`. `vercel.json` suma dos rewrites a la terminal y el servidor de avisos en `connect-src`.

Con `@vercel/functions` en `package.json`, `installCommand` pasa a `npm install --ignore-scripts --no-audit --no-fund` (el `package-lock.json` no la tiene).
