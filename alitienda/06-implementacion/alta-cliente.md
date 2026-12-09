# Alta de un comercio (prueba y cliente pago)

## Cómo está armada la app hoy
Cada comercio es **su propia copia**: un Worker de Cloudflare + una base D1 (como `mi-kiosco` o `gestion-demo`). No comparten datos. Ventaja: aislamiento total y simple. Costo: cada alta es un deploy, y cada mejora hay que desplegarla en todas las copias.

## Prueba gratis con todas las funciones (14 días)
1. El comercio pide la prueba por WhatsApp → nombre del negocio, rubro, WhatsApp, email.
2. Crear su copia: base D1 `ali-<slug>` con el esquema de `gestion-demo` **sin datos**, Worker `ali-<slug>` con todas las funciones activas (plan Pro), dirección `<slug>.alitienda.com.ar`.
3. Cargar productos base del rubro (plantilla) + su logo y colores. Contraseña inicial enviada por WhatsApp; se cambia en el primer ingreso.
4. Videollamada o visita de 30–60 min: primera venta, cierre de caja, compartir la tienda.
5. Seguimiento: día 1 (¿vendió?), día 4 (¿cerró caja?), día 7 (¿usó tienda/puntos?), día 12 (oferta de plan).
6. Día 14: si se suscribe → se queda con todo lo cargado y se activa su plan. Si no → se bloquea el acceso, se guardan los datos 30 días y se le ofrecen en planilla.

Regla: máximo 5 pruebas en simultáneo (es una persona sola dando soporte).

## Ficha por cliente (`clientes/<slug>.md`, sin contraseñas)
Rubro, plan, fecha de alta, fin de prueba, dirección, estado (prueba / activo / baja), notas de soporte.

## A automatizar (equipo-apps, pendiente de aprobación)
`alta-comercio <slug> <rubro>`: crea D1 + esquema, despliega Worker, asigna subdominio, carga plantilla de rubro, genera contraseña. Y `actualizar-todos`: despliega la versión nueva en todas las copias.
Pasar a una sola app multi-comercio cuando haya ~20 clientes o cuando desplegar en todas las copias se vuelva lento.
