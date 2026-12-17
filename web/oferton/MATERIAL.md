# Ofertón · Material para Claude

Apartado del panel (`/admin`) donde Facundo sube videos crudos y fotos para que Claude arme cortos.

## Dónde se guarda (gratis)
- Por defecto: en el KV `PROMOS` que ya usa el sitio, en partes de 16 MB. Tope: 600 MB en total, 500 MB por archivo (el plan gratis de KV da 1 GB y 1000 escrituras por día; un video de 100 MB son 7 escrituras).
- Opcional: si se activa R2 en Cloudflare y se vincula un bucket como `VIDEOS`, usa R2 (10 GB gratis). No hace falta tocar código.

## Rutas
| Ruta | Acceso | Para qué |
|---|---|---|
| `GET/POST /api/material`, `PUT /api/material/:id/:n`, `POST /api/material/:id/fin`, `POST/DELETE /api/material/:id` | contraseña del panel | subir, listar, editar nota/estado, borrar |
| `GET /m/:id/:token` | token propio del video | descargar el archivo (link directo para herramientas de edición) |
| `GET /m/feed/:token` | token de la bandeja | lista de lo subido, para Claude |
| `POST /m/feed/:token/:id` `{estado, resultado}` | token de la bandeja | Claude marca el estado y deja el resultado |

Estados: `nuevo` → `en edición` → `listo` → `publicado`.

## Cómo Claude arma los cortos
1. Lee la bandeja (`/m/feed/<token>`) y toma los videos en estado `nuevo`; los marca `en edición`.
2. Descarga cada video con su link y lo edita **gratis** en su entorno (ffmpeg + transcripción): saca de 3 a 5 momentos, formato 9:16, subtítulos grandes, gancho en los primeros 2 segundos, cierre con "Link en mi perfil".
3. Opcional, solo con OK de Facundo porque gasta créditos: OpusClip (AI Producer) con el link de descarga directo.
4. Deja los cortos para revisión (Library del proyecto) y en el video anota el resultado; queda `listo`.
5. Nada se publica sin aprobación. Después de publicar, Facundo (o Claude) lo pasa a `publicado` y conviene borrarlo para liberar espacio.

## Deploy
El código vive en `worker.js` (copia del Worker `oferton`). Se sube pegándolo en Cloudflare → Workers → oferton → Edit code, o con `wrangler deploy`. Requiere aprobación de Facundo.
