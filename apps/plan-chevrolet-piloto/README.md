# Avisos push del CRM piloto (plan-chevrolet-piloto)
El Worker publicado (Cloudflare, D1 `plan-chevrolet-piloto`) NO está en este repo; se lee con el conector de Cloudflare.
`lead-push.js` agrega: push de Chrome por vendedor, link de WhatsApp con mensaje armado y service worker.
Falta integrarlo al worker (rutas `/api/lead-ext` con LEAD_TOKEN, `/crm/api/push`, `/crm/sw.js`, botón "Activar avisos") y publicar: requiere token de Cloudflare.
Secretos necesarios: VAPID_PUBLIC, VAPID_PRIVATE, LEAD_TOKEN (nunca en el repo).
