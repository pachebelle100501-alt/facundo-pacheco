# alitienda-web — alta automática por Mercado Pago

Agregado al worker `alitienda` (landing + suscripciones). Cuando Mercado Pago aprueba una suscripción, el comercio queda creado y activo en `alitienda-app` sin intervención.

## Flujo
1. El cliente se suscribe en alitienda.com.ar → Mercado Pago.
2. Vuelve a `/api/gracias?s=<id>`: la página consulta el pago y, apenas está aprobado, muestra su dirección `<comercio>.alitienda.com.ar` y la contraseña **una sola vez**.
3. Por las dudas, también se activa por:
   - **webhook** `https://alitienda.com.ar/api/mp/webhook` (configurarlo en el panel de Mercado Pago);
   - **control cada hora** (pendientes de los últimos 3 días) y repaso diario a las 9 UTC de todas las vigentes.
4. Si estaba en prueba (mismo email o WhatsApp), se convierte su comercio: no pierde datos.
5. Cobro pausado o cancelado → acceso pausado (datos guardados). Si se reactiva, vuelve solo.

La web llama a la app por un *service binding* (`APP` → entrypoint `Admin`): no hay claves entre ambas.

## Avisos al dueño (opcional)
Secretos `AVISO_TG_TOKEN` (bot de Telegram) y `AVISO_TG_CHAT` en el worker `alitienda`: avisa cada comercio nuevo, activación o pausa.

## Desplegar / actualizar
```
CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node desplegar-web.mjs
```
Conserva código, secretos y archivos estáticos; reemplaza la versión anterior del agregado. Para volver atrás: Cloudflare → Workers → alitienda → Deployments → versión anterior.

## Panel de funciones por comercio
`funciones-panel.js` (lo sube `desplegar-web.mjs` junto con el alta automática) agrega `alitienda.com.ar/panel-gestion/comercios`: una tarjeta por comercio con interruptores por función; lo que no entra en el plan aparece con 🔒 "requiere plan X". Mismo usuario y contraseña del panel (lo valida contra `/panel-gestion`), guarda vía `env.APP.setFunciones`. Probado en local; en producción desde 2026-12-09 (versión 77da9276; volver atrás: 1d93ab15).

## Panel: color, logo y ARCA
En producción desde 2026-12-09 (publicado junto con la promo Navidad (`promo-navidad.js`, el script la vuelve a sumar hasta el 31/12/2026); volver atrás: 13568f84). En /panel-gestion/comercios, cada tarjeta tiene "Color y logo" y "Factura ARCA".
