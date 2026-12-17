# Link prolijo del sitio piloto

**Activo:** https://chevromax-rosario.netlify.app (Netlify, proyecto `chevromax-rosario`, id aa7ff402-32d5-44c1-b9bb-bd972f8b1d29).

Netlify reenvía todo al sitio piloto (Cloudflare Worker `plan-chevrolet-piloto`).
Formulario, WhatsApp con reparto y CRM (`/crm`) funcionan igual. Si Cloudflare se cae, este link también.

## Links por campaña
| Link | Se registra en el CRM como |
|---|---|
| chevromax-rosario.netlify.app/navidad | reel-navidad |

Para sumar una campaña: agregar otro `[[redirects]]` en `netlify.toml` ANTES del `/*` y volver a desplegar esta carpeta.

`vercel.json`: configuración equivalente usada antes en Vercel (plan gratis no comercial).
