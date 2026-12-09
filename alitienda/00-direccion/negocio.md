# Ficha del negocio — Alitienda
_Fuente: alitienda.com.ar, relevado 2026-12-09. Marcado con (?) = no está en la web, confirmar._

## Qué es
- **Software de gestión + tienda online + fidelización para comercios de barrio** (SaaS por suscripción). "Vendé en el mostrador y online con el mismo stock."
- Lema: "Todo tu negocio en un solo lugar". Propuesta: 7 herramientas en 1, por menos de lo que se paga hoy en dos sistemas separados.
- Hecho en Argentina. Funciona en el navegador (celular, tablet, PC), sin instalar.
- Demo pública sin registro: demo.alitienda.com.ar (con datos de ejemplo por rubro).

## Cliente ideal
Dueños de comercios chicos de cercanía: almacén, kiosco, verdulería, carnicería, panadería, rotisería, pet shop, ferretería, librería, dietética. Hoy anotan en cuaderno, toman pedidos de WhatsApp a mano y no saben cuánto ganan. Poco técnicos.

## Producto (módulos)
| Módulo | Estado |
|---|---|
| Caja y números (ingresos, gastos, turnos, fiado) | activo |
| Stock (alertas, vencimientos) | activo |
| Proveedores (pedidos, precios, deudas, factura por foto) | activo |
| Tienda online con marca propia (pedidos armados, catálogo por WhatsApp/IG) | activo (plan Negocio+) |
| Clientes que vuelven (puntos, cupones, mensajes WhatsApp) | activo (plan Negocio+) |
| Ideas con IA (promos, precios, reposición, plan semanal) | activo (plan Pro) |
| Cobros y avisos (Mercado Pago, resumen diario por Telegram, backups) | activo |
| Factura electrónica ARCA (A, B, C) | próximamente |
| Carga de productos desde una foto (IA Cloudflare) | en desarrollo |

## Planes y precios (finales, ARS, débito automático Mercado Pago, sin permanencia)
| Plan | Mensual | Incluye |
|---|---|---|
| Básico | $34.900 | caja, stock, proveedores, clientes; 1 usuario; soporte email |
| Negocio | $59.900 | + tienda online, puntos/cupones/WhatsApp; 3 usuarios; soporte WhatsApp |
| Pro | $99.900 | + IA, dominio propio, videollamada mensual, soporte prioritario |
- Puesta en marcha y carga inicial: $90.000 pago único (gratis en plan anual). Incluye configuración, carga de productos/clientes y 1 h de capacitación.
- Anual: pagás 10, usás 12, precio congelado.
- Ajuste por IPC cada 3 meses con 30 días de aviso.
- **Oferta Fundador**: primeros 10 negocios, plan Negocio a $39.900 congelado 12 meses + instalación gratis, a cambio de opinión y permiso para mostrar su logo. Cupos: 10 de 10 libres (al relevar).

## Canales de venta
- Landing alitienda.com.ar → demo → WhatsApp (+54 9 341 707-6730) → suscripción por Mercado Pago.
- **Programa de referidos**: 20% de cada pago del negocio referido durante sus primeros 12 pagos; se cobra por alias/CVU, disponible a los 15 días. Público: contadores, proveedores/distribuidoras, clientes.
- Instagram @alitienda.com.ar.

## Operación
- Alta: suscripción → instalación y carga por el equipo → capacitación 1 h → soporte por WhatsApp.
- Baja: datos guardados 30 días y entregables en planilla.
- Ubicación: Rosario, Santa Fe.
- Infraestructura: Cloudflare. Web (`alitienda`), demo (`gestion-demo`, versión maestra del código) y **`alitienda-app`: todos los comercios en una sola app, cada uno con su base propia y su dirección `<comercio>.alitienda.com.ar`**. Preparada para +100 comercios. Ver `apps/alitienda-app/README.md`.

## Etapa y objetivo
- Etapa: lanzamiento, buscando los primeros clientes reales (programa Fundador).
- Objetivo próximos 90 días (aprobado 2026-12-09): completar los 10 cupos Fundador, 30 clientes pagos, 10 referidores activos, churn < 5% mensual, lanzar factura ARCA.

## A completar por el dueño
- Condición fiscal: dueño empleado en relación de dependencia, clave fiscal nivel 3. Monotributo a tramitar antes del primer cobro (ver `08-legal-administracion/monotributo.md`).
- Equipo humano: el dueño solo, con agentes de IA.
- Clientes activos hoy: 0. MRR: $0 (2026-12-09).
- Costos fijos mensuales (infra, herramientas, sueldos): 
