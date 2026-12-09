# alitienda-app — la app de todos los comercios

Una sola app en Cloudflare (`alitienda-app`) atiende a todos los comercios. Cada comercio:
- entra por **`<comercio>.alitienda.com.ar`** (DNS comodín + ruta `*.alitienda.com.ar/*`);
- tiene **su propia base SQLite** (un Durable Object `Comercio`), aislada de los demás;
- figura en el registro `comercios` (D1 `alitienda`, la misma de la web): estado, plan, fin de prueba.

Escala: probado con 120 comercios (altas en 5 s). No hay límite práctico de comercios; cada base admite hasta 10 GB.

## Archivos
| Archivo | Para qué |
|---|---|
| `tenant.js` | Envoltorio multi-comercio: elige el comercio por subdominio, bloquea cuentas pausadas o con la prueba vencida, API `/__admin/*`, resumen diario por comercio (alarma propia). |
| `desplegar.mjs` | Sube la app. Toma el código **actual de `gestion-demo`** (versión maestra), lo envuelve con `tenant.js` y lo publica. Una mejora a la demo → `node desplegar.mjs` → llega a todos los comercios. |
| `alta-comercio.mjs` | Gestión diaria: alta, lista, info, activar, pausar, extender, clave, borrar. |

## Uso diario
```bash
export ALITIENDA_ADMIN_KEY=...            # secreto ADMIN_KEY del worker alitienda-app
node alta-comercio.mjs alta almacen-pepe "Almacén Pepe" --rubro almacen --whatsapp 341... --dias 14
node alta-comercio.mjs lista
node alta-comercio.mjs info almacen-pepe          # productos, ventas, última venta, tamaño
node alta-comercio.mjs activar almacen-pepe --plan negocio
node alta-comercio.mjs pausar almacen-pepe        # impago: se cierra el acceso, los datos quedan
node alta-comercio.mjs extender almacen-pepe 2027-01-15
node alta-comercio.mjs clave almacen-pepe         # "me olvidé la contraseña"
node alta-comercio.mjs borrar almacen-pepe --confirmar almacen-pepe   # borra TODO
```
`alta` imprime la dirección, la contraseña y un mensaje listo para mandar por WhatsApp.

Estados: `prueba` (hasta la fecha; después muestra "Terminó tu prueba"), `activo`, `suspendido`, `vencido` (prueba terminada hace +30 días, lo marca el cron diario), `baja`.

## Actualizar la app para todos
```bash
export CLOUDFLARE_API_TOKEN=...   # token con permisos: Workers Scripts (editar), D1 (editar), Zona DNS y Workers Routes (editar)
export CLOUDFLARE_ACCOUNT_ID=...
node desplegar.mjs                # --dominio solo la primera vez (ya hecho)
```
Si cambia el final de `worker.js` en la maestra, `desplegar.mjs` frena antes de subir (no rompe nada).

## Funciones por comercio
Núcleo siempre prendido: Vender, Caja, Productos/stock, Resumen, Ajustes. Funciones con interruptor (12): clientes y fiado, puntos y cupones, proveedores y compras, precios, presupuestos, equipo, impresora, reportes, tienda online (+ mayoristas), IA, ARCA, Telegram.

| Plan | Incluye |
|---|---|
| Básico | todo menos tienda, puntos e IA |
| Negocio / Fundador | todo menos IA |
| Pro y pruebas gratis | todo |

- Lo apagado (por plan o por el dueño) desaparece del menú y sus rutas `/api` quedan bloqueadas (403; las listas `customers`/`suppliers` vuelven vacías para no romper la carga). Tienda apagada → `/tienda` da 404. Telegram apagado → no se manda el resumen nocturno.
- Se guarda en `comercios.funciones` (JSON con las apagadas) y en el Durable Object del comercio (efecto inmediato al recargar).
- Panel: `alitienda.com.ar/panel-gestion/comercios` (ver `apps/alitienda-web/`). RPC `Admin`: `listarComercios()`, `funciones(slug)`, `setFunciones(slug, apagadas)`.
- Terminal: `node alta-comercio.mjs funciones <dir> [--apagar clientes,ia] [--prender-todo]`.

## Probado (2026-12-09)
- Local (wrangler): altas, duplicados, direcciones reservadas, aislamiento (el token de un comercio no sirve en otro), tienda pública, pausar/activar, prueba vencida, clave nueva invalida sesiones, borrado con confirmación, cron, 120 comercios.
- Producción: alta de `prueba-alitienda`, login, carga de producto, tienda, `prueba-alitienda.alitienda.com.ar`, redirección `www`, web y demo sin cambios.

## Pendiente (orden sugerido)
1. ~~Alta automática por Mercado Pago~~ ✅ hecho (ver `apps/alitienda-web/`).
2. ~~**Límites por plan y funciones por comercio**~~ (en producción desde 2026-12-09: app 234357b6, panel web 77da9276). Ver "Funciones por comercio".
3. ~~**Color y logo por comercio**~~ (en producción desde 2026-12-09, versión 234357b6; volver atrás: 97eafa6b): `node alta-comercio.mjs marca <dir> --color #E4572E --logo logo.png`. El color recolorea app y tienda; el logo reemplaza el ícono (pestaña e inicio del celu). Para el panel: `env.APP.marca(slug, {color, logo})`.
4. ~~**Certificado ARCA por comercio**~~ (en producción desde 2026-12-09, versión 50176fd6; volver atrás: 234357b6): `alta-comercio.mjs arca <dir> --cuit ...` genera clave + pedido (.csr) dentro del comercio (la clave privada nunca sale); se sube en ARCA, y `--cert archivo.crt` lo instala (verifica que corresponda). `--ambiente produccion` cuando ya probó en homologación. Panel: `env.APP.arca(slug, {pedido|certificado|ambiente})`.
5. ~~**Plantilla de productos por rubro**~~ (en producción desde 2026-12-09, versión 60917ce4; volver atrás: 50176fd6): `alta ... --rubro almacen` carga sola los productos típicos (precio sugerido, stock y costo en 0, fotos); también `alta-comercio.mjs plantilla <dir> <rubro>` si el comercio aún no tiene productos. 10 rubros: los de la demo.
6. **Costos**: el plan gratis de Workers da 100.000 pedidos por día. Con ~15 comercios activos pasar a Workers Paid (USD 5/mes).
