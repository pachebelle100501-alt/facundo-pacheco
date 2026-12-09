# Decisiones

| Fecha | Decisión | Responsable | Próximo paso |
|---|---|---|---|
| 2026-12-09 | Objetivo 90 días: 10 Fundador, 30 pagos, churn < 5% | director | plan semanal con `/reunion` |
| 2026-12-09 | App multi-comercio `alitienda-app` en producción (una base por comercio, subdominio propio, alta con `alta-comercio.mjs`) | director | ✅ alta automática hecha |
| 2026-12-09 | Prueba gratis 14 días con la app completa (plan Pro) en subdominio propio | director | definir condiciones en `06-implementacion/alta-cliente.md` |
| 2026-12-09 | Alta automática: pago aprobado en Mercado Pago → comercio activo y contraseña en la página de gracias; pago caído → acceso pausado | director | configurar webhook en Mercado Pago y avisos por Telegram |
| 2026-12-09 | Límites por plan: Básico sin tienda/puntos/IA, Negocio sin IA, Pro y prueba con todo; el dueño puede apagar funciones por comercio (12 interruptores, núcleo de venta siempre prendido) | director | desplegar panel `/panel-gestion/comercios` y probar en `prueba-alitienda` |
