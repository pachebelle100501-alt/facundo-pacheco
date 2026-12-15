# Consorcio al Día

App del consorcio: rendición de servicios con comprobantes, deudas por unidad, pagos, ingresos, resúmenes mensuales, avisos de cobro y planilla Excel.

- **Web pública:** https://consorcio-al-dia.pachebelle100501.workers.dev (los vecinos ven todo sin cuenta; `?u=7D` abre el estado de cuenta de una unidad)
- **Datos:** Supabase, proyecto `consorcio-al-dia` (región São Paulo, plan gratis)
- **Planilla Google Sheets:** "Consorcio TORRE 3 – Planilla" en Drive

## Cómo funciona la deuda
Cada unidad tiene un **libro de movimientos**: deudas (cargos) y pagos. Deuda = cargos − pagos.
- El **día 1 de cada mes** se suma sola la cuota fija de cada unidad (expensas y cochera), con `pg_cron`. Si no paga, se acumula.
- Se pueden cargar deudas extra o **futuras** (ej. 6 cuotas de un gasto extraordinario) desde "Agregar deuda".
- El recargo por mora (% después del día de vencimiento) se calcula al mostrar, no se guarda.

## Carpetas
| Ruta | Qué es |
|---|---|
| `web/` | Código de la app (HTML, CSS, JS) |
| `supabase/schema.sql` | Tablas, seguridad (RLS), funciones y tarea mensual |
| `supabase/acceso_vecinos.sql` | Opción "exigir ingreso" para el panel de Accesos (WhatsApp + código) |
| `worker/` | Worker de Cloudflare que sirve la app |
| `google-sheets/Codigo.gs` | Script para que la planilla se actualice desde la app |
| `build.mjs`, `publicar.sh` | Armar y publicar una nueva versión |
| `index.html`, `servicios.html` | Versión anterior (artifact de Claude). Ya no se usa. |

## Publicar cambios
```bash
CONSORCIO_EMAIL=tu@correo CONSORCIO_CLAVE=tu-clave ./publicar.sh
```
Sube la app armada al bucket `sitio` de Supabase; el Worker la sirve (tarda hasta 1 minuto en verse).

## Seguridad
- La clave de `web/config.js` es la pública ("publishable"): solo permite leer lo público.
- Solo administradores escriben (reglas RLS). Teléfonos y correos de las unidades solo los ve la administración.
- La cuenta de administración se activa con un **código de un solo uso** (no está en el repo).
