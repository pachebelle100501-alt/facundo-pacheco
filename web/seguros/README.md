# Sitio de seguros

- `publico/`: la página, el panel (`/panel`) y el texto de privacidad. Los textos y datos editables están en `CONFIG` (`publico/index.html`).
- `src/`: el servidor (Cloudflare Worker). Guarda consultas y solicitudes en la base D1 `seguros`.
- Probar: `npm install`, crear `.dev.vars` con `PANEL_CLAVE=...` y `npm run dev`. Pruebas: `npm test`.

## Recorrido
1. La persona simula y toca "Recibir este plan por WhatsApp" o "Quiero contratarlo".
2. Ingresa con Google (o escribe su nombre), deja su WhatsApp y acepta el uso de datos.
3. Queda guardada en el panel. Si la API de WhatsApp está configurada, recibe la información sola.
4. Para contratar completa una solicitud. No emite pólizas ni cobra: eso lo hace la aseguradora.

## Ponerlo en línea
La base D1 `seguros` ya está creada con su tabla.
1. En Cloudflare: Workers & Pages → Create application → importar `facundo-pacheco` desde GitHub.
2. Nombre `seguros`, directorio raíz `web/seguros`, comando de despliegue `npx wrangler deploy`.
3. En Settings → Variables and Secrets, agregar el secreto `PANEL_CLAVE` (larga, única).

Cambios futuros de la base: agregar un archivo en `migrations/` y aplicarlo con `npm run deploy` desde una computadora.

## Google
En Google Cloud, crear un "ID de cliente de OAuth" de tipo aplicación web, con la dirección del sitio como origen autorizado, y ponerlo en `GOOGLE_CLIENT_ID`. Sin ese dato el botón no aparece y se usa nombre + WhatsApp.

## Envío automático de WhatsApp
Requiere un número en la plataforma de WhatsApp de Meta y dos plantillas aprobadas (idioma `es_AR`). Cargar `WHATSAPP_PHONE_ID`, `AVISO_A` y el secreto `WHATSAPP_TOKEN`.

- `info_plan`: "Hola {{1}}, esta es la información que pediste. {{2}}. En el link podés ver tu plan y pedir la contratación. Si preferís que te lo expliquemos, respondé este mensaje." Botón de URL dinámica: `https://DIRECCION/?plan={{1}}`
- `aviso_consulta`: "{{1}} de {{2}}. {{3}}. Mirá los datos en el panel."
