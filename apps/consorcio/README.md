# Consorcio al Día

App web para administrar un consorcio desde el celular. Una sola app con dos caras: la vista pública para vecinos y las pestañas de administración (solo con la cuenta dueña).

## Links

| Qué | Link | Estado |
|---|---|---|
| **App principal** (vecinos + administración) | https://claude.ai/artifact/QLLoA3nJsB6hFZfwPPpmFN | En uso. Link público. |
| Panel viejo (solo respaldo) | https://claude.ai/artifact/ExiWSLcvmdXNbwKnCdftGi | No usar. Sus datos ya no se sincronizan. Pendiente: quitarle link público/invitados y borrarlo cuando se confirme. |

## Archivos

- `servicios.html` — fuente de la app principal (se publica como artifact).
- `index.html` — fuente del panel viejo (respaldo, no se actualiza más).

## Qué ve cada uno

**Vecinos (sin cuenta):**
- Bloque "Pagar expensas": alias, titular, CBU, copiar alias, regla de recargo.
- Pestaña **Resúmenes**: lista de meses → servicios pagados con comprobantes (hasta 10 por servicio).
- Pestaña **Deudas**: deuda por unidad (solo número de unidad y monto, sin nombres). Es una copia que se actualiza al tocar "Guardar y publicar".
- Botón "Instalar app" (agregar a pantalla de inicio en Android/iPhone).

**Administración (cuenta dueña):**
- **Servicios**: cargar servicios por mes, montos, alias del proveedor, fecha, comprobantes, nuevo mes.
- **Ingresos**: ingresos por mes; saldo anterior automático (o manual).
- **Resumen**: ingresos + saldo anterior − egresos (= servicios del mes) = saldo de caja; deudas a hoy; copiar resumen.
- **Deudas**: 42 unidades, detalle con recargo, copiar mensaje, registrar pago.
- **Avisos**: datos de cobro, avisos de WhatsApp en 3 niveles (recordatorio, mora, aviso previo legal), envío rápido, teléfono y correo por unidad.

## Dónde viven los datos

| Dato | Dónde | Quién lo ve |
|---|---|---|
| Servicios, comprobantes, meses, datos de pago, copia pública de deudas | Dentro de la página (se guarda con "Guardar y publicar") | Todos |
| Deudas por unidad, teléfonos, correos, avisos enviados, pagos registrados | Base de datos del artifact: `unidades`, `avisos`, `pagos` | Solo administración |
| Ingresos por mes | Base de datos: `ingresos/{AAAA-MM}` | Solo administración |
| Configuración de cobro (alias, titular, día 15, recargo 10%) | Base de datos: `config/general` | Solo administración |

Reglas de la base: todas las colecciones con lectura y escritura nivel `admin`.

## Reglas de negocio

- Del 1 al 15 sin recargo; desde el 16, **10% de recargo** sobre la deuda total de la unidad (se calcula al mostrar, no se acumula).
- Avisos: el nivel sugerido sube si pasaron 7 días desde el último aviso y ya venció.
- El aviso de nivel 3 cita el art. 2048 del CCyC (certificado de deuda = título ejecutivo). Revisar con el abogado del consorcio.

## Cómo editar la app (para una sesión futura)

1. Antes de publicar, **leer la versión en vivo** (la administradora guarda datos desde la página): `Artifact read` con `path: "index.html"`, y copiar el bloque `<script type="application/json" id="state">` al archivo local.
2. Editar `servicios.html`, verificar sintaxis (`node --check` sobre el último `<script>`) y probar con Playwright simulando `window.claude`.
3. Publicar con `file_path` = `apps/consorcio/servicios.html` (mantiene el link). Si el publish se rechaza por versión nueva, combinar y volver a publicar.

## Pendientes

- Publicar las deudas por primera vez desde la app ("Guardar y publicar").
- Corregir montos de octubre y diciembre en Servicios (copiados de septiembre).
- Cargar ingresos de octubre, noviembre y diciembre.
- Correos automáticos por Gmail: falta confirmar cuenta y correo de prueba, y crear la tarea programada.
- Panel viejo: quitar acceso público e invitados; borrar cuando se confirme.
- Opcional: privacidad de deudas (solo total, o PIN por unidad).
