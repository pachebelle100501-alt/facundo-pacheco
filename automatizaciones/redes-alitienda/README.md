# Redes de Alitienda en automático

Una publicación por día, a las 19:00 de Argentina, en Instagram y Facebook. **No usa tokens de Claude ni servicios pagos**: GitHub Actions corre `redes.py` cada mañana, dibuja las placas y deja programados los próximos 3 días en Buffer.

## Qué sale
| Día | Tipo |
|---|---|
| Lunes y jueves | Consejo para el comercio (carrusel de 5 placas) |
| Martes | Hoy / Con Alitienda |
| Miércoles | Un rubro |
| Viernes | Pregunta |
| Sábado | Una función |
| Domingo | Frase |

Las fechas especiales (Día de la Madre, Navidad, 25 de Mayo…) reemplazan a la pieza del día. Las demás piezas vuelven recién a las 17 semanas, con otros colores.

## Activarlo (una sola vez)
1. En [Buffer](https://publish.buffer.com/channels), conectar el Instagram @alitienda.com.ar y la página de Facebook. El plan gratis admite 3 canales y 10 publicaciones en espera por canal.
2. En [Buffer → API](https://publish.buffer.com/settings/api), crear una clave con todos los permisos de `account`, `posts` y `assets`.
3. Guardarla en GitHub como secreto [`BUFFER_API_KEY`](https://github.com/pachebelle100501-alt/facundo-pacheco/settings/secrets/actions/new). Nunca en un archivo: el repo es público.

Desde ahí publica solo. Para probar antes: Actions → «Redes de Alitienda» → Run workflow, que por defecto es un ensayo y no programa nada.

## Cambiar algo
- **Contenido:** editar `contenido.txt`, una pieza por línea.
- **Horario, días y hashtags:** constantes al principio de `redes.py`.
- **Pausar:** Actions → «Redes de Alitienda» → Disable workflow.

## Si falla
GitHub marca la corrida en rojo y avisa por mail. No duplica: antes de programar mira si el canal ya tiene algo a esa hora.
