# Gestión de negocios (plantilla basada en Mi Kiosco)

App de gestión para vender a comercios: **una copia por cliente** (Worker + base D1 propios).

## Qué trae
- **Vender** (punto de venta, lector de códigos, voz) · **Caja** (turnos, movimientos) · **Resumen** (ventas, ganancia, más vendidos)
- **Productos y stock** (mínimos, vencimientos, conteo) · **Compras a proveedores** (lectura de facturas con IA, deudas) · **Precios** (comparador)
- **Fiado / clientes** · **Tienda online** en `/tienda` (pedidos por WhatsApp, avisos push, QR)
- **Clientes y fidelización**: puntos por compra y canje al cobrar, cupones de descuento, y lista de clientes que dejaron de venir (local + tienda online) para escribirles por WhatsApp con un toque.
- **Ideas para mejorar**: alertas automáticas con los números del negocio (ventas que bajan, productos a pérdida, stock que se agota, plata parada, días flojos, deudas) y un plan semanal escrito por IA.
- **Facturación electrónica ARCA**: Factura A, B o C desde el ticket de cada venta o por monto, CAE, QR y nota de crédito para anular.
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

## Facturación electrónica (ARCA)
Cada cliente factura con **su propio CUIT y certificado**. El certificado y la clave van como secretos del Worker (`ARCA_CERT`, `ARCA_KEY`): nunca en el repo ni en la base.

1. El cliente da de alta en ARCA un **punto de venta "Factura electrónica – Web Services"**.
2. Generá la clave y el pedido de certificado (la clave queda en `~/.arca/<slug>/`, fuera del repo):
   `bash scripts/arca-certificado.sh pedir <slug> <CUIT> "<Razón social>"`
3. Subí el `.csr` en ARCA y bajá el `.crt`:
   - **Pruebas**: servicio *WSASS – Autogestión Certificados Homologación* → crear certificado → *Crear autorización a servicio* `wsfe`.
   - **Real**: servicio *Administración de Certificados Digitales* → luego *Administrador de Relaciones* → asociar a *Facturación electrónica*.
4. Cargalo: `bash scripts/arca-certificado.sh cargar <slug> <archivo.crt>`
5. En la app: **Facturas → Datos fiscales** (CUIT, condición, punto de venta) → **Probar conexión**.

Por defecto usa **homologación** (pruebas, sin validez fiscal). Para facturar de verdad agregá en `[vars]` del cliente `ARCA_ENV = "produccion"`, cargá el certificado de producción y volvé a publicar.
Los precios se toman con IVA incluido (Factura A/B discrimina con la alícuota elegida en Datos fiscales). La conexión con ARCA funciona publicada en Cloudflare; con `npm run dev` puede fallar por el cifrado viejo de los servidores de ARCA.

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
- `src/arca.js`: facturación electrónica (WSAA + WSFEv1) · `src/public/arca-panel.html`: pantalla Facturas.
- `src/public/app.html`: panel · `tienda.html`: tienda pública · `tienda-panel.js`: configuración de la tienda dentro del panel.
- Los textos usan marcadores `{{APP}}`, `{{RUBRO}}`, `{{ACC...}}` que el servidor reemplaza con la marca del cliente.

Los secretos (token de Mercado Pago o Telegram) los carga cada dueño desde **Ajustes** y quedan en su propia base, nunca en el repositorio.
