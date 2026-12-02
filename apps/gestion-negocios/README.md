# Gestión de negocios (plantilla basada en Mi Kiosco)

App de gestión para vender a comercios: **una copia por cliente** (Worker + base D1 propios).

## Qué trae
- **Vender** (punto de venta, lector de códigos, voz) · **Caja** (turnos, movimientos) · **Resumen** (ventas, ganancia, más vendidos)
- **Productos y stock** (mínimos, vencimientos, conteo) · **Compras a proveedores** (lectura de facturas con IA, deudas) · **Precios** (comparador)
- **Fiado / clientes** · **Tienda online** en `/tienda` (pedidos por WhatsApp, avisos push, QR)
- **Clientes y fidelización**: puntos por compra y canje al cobrar, cupones de descuento, y lista de clientes que dejaron de venir (local + tienda online) para escribirles por WhatsApp con un toque.
- **Ideas para mejorar**: alertas automáticas con los números del negocio (ventas que bajan, productos a pérdida, stock que se agota, plata parada, días flojos, deudas) y un plan semanal escrito por IA.
- Resumen diario por Telegram, copias de seguridad, cobro con Mercado Pago, se instala como app.

## Marca de cada cliente
En `clientes/<slug>/wrangler.toml`, sección `[vars]`:
| Variable | Qué es | Ejemplo |
|---|---|---|
| `APP_NAME` | Nombre que ve el cliente | `Almacén Rosa` |
| `RUBRO` | Palabra para "el ___" en textos. Usar un sustantivo **masculino** | `almacén`, `local`, `negocio`, `comercio` |
| `ACCENT` | Color principal (las otras variantes se calculan solas) | `#2563eb` |

## Alta de un cliente nuevo
```bash
npm install
npx wrangler login                     # una sola vez, con tu cuenta de Cloudflare
bash scripts/nuevo-cliente.sh almacen-rosa "Almacén Rosa" almacén "#2563eb"
```
El script pide confirmación, crea la base D1 y publica `gestion-<slug>`. El dueño entra a la dirección que muestra y crea su contraseña.

El resumen diario por Telegram usa un cron y el plan gratis de Cloudflare permite **5 por cuenta**, así que viene apagado. Para activarlo en un cliente: `CRON=1 bash scripts/nuevo-cliente.sh ...`.

Probar sin crear nada: `DRY=1 bash scripts/nuevo-cliente.sh ...`

## Actualizar a todos los clientes
```bash
for c in clientes/*/wrangler.toml; do npx wrangler deploy -c "$c"; done
```

## Probar en local
```bash
npm run dev    # http://localhost:8787  (la IA de facturas necesita conexión a Cloudflare)
```

## Archivos
- `src/worker.js`: servidor (API, base de datos, tienda).
- `src/public/app.html`: panel · `tienda.html`: tienda pública · `tienda-panel.js`: configuración de la tienda dentro del panel.
- Los textos usan marcadores `{{APP}}`, `{{RUBRO}}`, `{{ACC...}}` que el servidor reemplaza con la marca del cliente.

Los secretos (token de Mercado Pago o Telegram) los carga cada dueño desde **Ajustes** y quedan en su propia base, nunca en el repositorio.
