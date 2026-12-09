# Alta de un comercio (prueba y cliente pago)

La herramienta está en `apps/alitienda-app/` (ver su README). Cada comercio tiene su dirección `<comercio>.alitienda.com.ar` y su propia base, dentro de una sola app: el alta tarda segundos y cada mejora llega a todos a la vez.

## Cliente que paga en la web (automático)
Se suscribe en alitienda.com.ar → al aprobarse el pago, la página de gracias le muestra su dirección y contraseña. Si tenía prueba (mismo email o WhatsApp), conserva sus datos. Si el cobro se pausa o cancela, el acceso se pausa solo. Nosotros: escribirle por WhatsApp para coordinar la carga inicial (paso 3 de abajo). Detalle: `apps/alitienda-web/README.md`.

## Prueba gratis con todas las funciones (14 días)
1. El comercio pide la prueba por WhatsApp → nombre, rubro, WhatsApp, email.
2. `node alta-comercio.mjs alta <direccion> "<Nombre>" --rubro <rubro> --whatsapp <nro> --dias 14` → devuelve dirección, contraseña y el mensaje para mandarle.
3. Llamada o visita de 30–60 min: cargar sus productos, primera venta, cierre de caja, compartir la tienda.
4. Seguimiento: día 1 (¿vendió?), día 4 (¿cerró caja?), día 7 (¿usó tienda/puntos?), día 12 (oferta de plan). `info` muestra productos, ventas y última venta.
5. Día 14: se suscribe → `activar <direccion> --plan negocio`. No se suscribe → la app sola muestra "Terminó tu prueba" y guarda los datos 30 días.

Regla: máximo 5 pruebas en simultáneo mientras el soporte lo da una sola persona.

## Ficha por cliente (`clientes/<direccion>.md`, sin contraseñas)
Rubro, plan, fecha de alta, notas de soporte y próximos pasos. El estado oficial está en el registro (`lista`).
