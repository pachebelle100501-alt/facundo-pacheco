# Terminal de la app de alertas: cambios

`parche.mjs` pone el gráfico de [`../../grafico-comun`](../../grafico-comun) en `terminal.html`. `puente.js` conserva los dibujos ya guardados y suma las alertas del gráfico a la lista de la app, que es la que avisa con todo cerrado (solo cripto, con precio spot).

## Publicar
Primero la terminal de Bitget: de ahí salen `/api/moneda` y `/api/puestos` (el plan gratis de Vercel permite 12 funciones y esta app ya las usa).

Base: archivos `src/` del deploy `dpl_GJQ1cu7SexrDfnpGXHWA1s3yMxWk`, por SHA-1, más `mercado.js` y `aciertos.js` de la terminal. El build baja `apps/` de GitHub en un commit fijo, corre `parche.mjs` y después `build.mjs`. `vercel.json` suma dos rewrites a la terminal y el servidor de avisos en `connect-src`.
