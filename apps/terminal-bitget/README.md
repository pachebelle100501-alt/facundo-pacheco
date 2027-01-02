# Terminal Bitget: cambios

Mejoras de la terminal publicada en Vercel (proyecto `terminal-bitget`). **Este repo es público, así que acá no está el código completo**: solo los módulos nuevos y `parche.mjs`, que los conecta con el código que ya está en Vercel.

El gráfico, los dibujos, las alertas y el buscador son los de [`../grafico-comun`](../grafico-comun), iguales en la app de alertas.

- `publico/riesgo.js`: MMR de la cuenta = `mmr / effEquity` de `/api/v3/account/assets`.
- `api/moneda.js` (ficha) y `api/puestos.js` (top 250 para el buscador): CoinGecko y, si falla, CoinPaprika. `COINGECKO_DEMO_KEY` es opcional. La app de alertas también las usa.
- `publico/gestion.js` (pantalla) y `gestion-regla.js` (cuentas, sin red): cerrar 25 %, 50 %, 75 % o todo, cambiar TP y stop, y break even.
- `publico/avisos-tp.js`: suscribe el celular al mismo servidor de avisos que la app de alertas. Manda moneda, entrada, stop y TP; nunca tamaño, plata ni claves.
- `publico/sw.js`: recibe el aviso «objetivo 1». Por defecto muestra «Tocá para pasar el stop a break even» (abre `/#be=BTCUSDT`). En automático comprueba en Bitget que el TP1 se haya ejecutado, mueve el stop, vuelve a leer y avisa cómo salió.
- `toque.js`: «Abrir ahora con plata real» en la app de alertas manda la orden sin volver a confirmar. El enlace va firmado con la llave compartida, sirve una vez y por 1 minuto. Arriesga 1 %, usa el apalancamiento de la terminal y respeta los límites de `verde-regla.js` (`frenos`). Sin firma válida, queda cargada para confirmar.
- Líneas de TP y stop de lo abierto: se deslizan en el gráfico (`gestion.lineasDe` y `mover`). El cartel dice cuánto se gana o se pierde en cada precio (`resultadoEn`, sin comisiones). Al soltar pide confirmar; recién ahí se manda.
- Órdenes que esperan: ver gráfico y editar entrada, cantidad, stop y TP (`gestion.editarOrden`, a mano o deslizando). Pasa por las mismas revisiones que una orden nueva (`armarApertura`). La pasarela suma `modify-order`, siempre con stop.
- Posiciones: de mayor a menor por tamaño, PNL o ROI, y filtro por ganando o perdiendo (`ordenarPosiciones`).
- Seguimiento: posiciones y entradas en espera van solas al servidor de avisos (moneda y lado para el giro; entrada, stop, TP y vencimiento para el resto).
- Enlace con la app de alertas (`publico/enlace.js`): en cada lectura de la cuenta deja moneda, lado, entrada, stop y TP cifrados en `/api/enlace` (rewrite a `/api/seguir` de la app de alertas). La llave se crea acá y pasa a la app en `#enlace=…`, una vez por aparato. Nunca manda tamaños, plata ni claves.
- Entrada vencida: Bitget no tiene órdenes con vencimiento, así que la cancela la terminal. Solo toca las que mandó ella con una señal que vence. Cerrada, lo hace `sw.js` si está prendida la baja automática.
- Compras en semáforo verde automáticas (`publico/verde-regla.js` y `sw.js`): apagadas de entrada, se prenden en Cuenta. 1 % de la cuenta si salta el stop, apalancamiento máximo del contrato y del tramo, cruzado, sin tope de cantidad. No abre con MMR arriba de 20 %, si los stops juntos pasan 20 % de la cuenta, si ya hay algo en la moneda o si algún dato no se pudo leer. La señal llega por `/api/seguir` de la app de alertas (operación especial `auto:verde`) y la orden se firma en el celular. Una señal se procesa una sola vez y una orden dudosa nunca se repite.
- Porcentaje ganado en Resultados, PNL (`publico/capital.js`): encadena lo cerrado sobre el capital de ese momento. El capital se anota en el celular cada 4 horas (`terminal.capital`), así un ingreso o retiro no cuenta como ganancia. Lo anterior a la primera anotación se estima y dice «aprox.».
- `publico/permiso.js`: el permiso del modo automático. Queda solo en IndexedDB del celular, con llaves que no se pueden extraer. Se borra al apagarlo o al borrar la clave.
- Cantidad al modificar: después de un TP el stop conserva en Bitget la cantidad original; `cuerpoModificar` la baja a lo que queda, porque si no la rechaza (25157).
- `pruebas/`: `node --test pruebas/*.test.mjs`. `gestion.test.mjs` usa un doble de `logica.js`; con `PUBLICO=/ruta/publico` corre con el real (así corre al publicar).

`vercel.json` necesita `https://alertas-cripto.pachebelle100501.workers.dev` en `connect-src`.

## Publicar
Base: archivos `src/` del deploy `dpl_UWLenc2djfoZ58t1oUGhTRexSsMx`, citados por su SHA-1 (el `uid`). Encima van los dos archivos de `api/`, `package.json` y `vercel.json`. El `npm run build` baja `apps/` de GitHub en un commit fijo y corre `parche.mjs`. Si un texto no coincide, la publicación se corta.

Las fechas de desbloqueo de tokens no están: no hay fuente gratis (la de DefiLlama es paga). La ficha muestra cuánto falta liberar, titulares y enlaces.
