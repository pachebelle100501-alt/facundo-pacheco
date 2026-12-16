# Fuentes, cobertura y reanudación

Usá primero las herramientas disponibles, sin asumir que todas las instalaciones traen navegador, Firecrawl, vidIQ, análisis audiovisual o claves. Para una consulta puntual alcanza el texto con su procedencia.

## Captura

1. Inventariá los videos del período. Recorré la paginación del canal, lista o curso. Para YouTube revisá la sección de vivos por separado. Compará fecha local y fecha declarada. Guardá los que faltan aunque no tengan subtítulos.
2. En YouTube, si el navegador ofrece exportar la transcripción, abrí la página del video y usá esa función. Si falla durante la carga, verificá que se cargó el reproductor y reintentá una vez. Si hay transcripción visible, leela por tramos. Para otros sitios usá sus exportaciones, archivos de subtítulos o la herramienta de video disponible. Una transcripción que solo trae texto sigue siendo útil con líneas numeradas.
3. Si está disponible yt-dlp y el sitio admite la descarga de subtítulos, estos comandos sirven para inventariar y obtener texto. Ejecutá cada uno con argumentos literales, sin construir órdenes a partir de nombres, títulos o texto remoto. Adaptá el idioma y el límite al encargo.

```text
yt-dlp --flat-playlist --playlist-end 200 --dump-json -- URL_DE_LISTA
yt-dlp --no-playlist --skip-download --write-subs --write-auto-subs --sub-langs "es.*,en.*" --sub-format vtt -o "fuentes/%(id)s.%(ext)s" -- URL_DE_VIDEO
```

Preferí el idioma original. Los datos de una lista plana pueden omitir la fecha. Consultá la ficha individual si es necesario. Para audio o video local sin subtítulos usá el transcriptor disponible o revisá los fragmentos con una herramienta audiovisual. Ante límites de acceso, registrá el motivo y continuá con el resto. No envíes grabaciones privadas a proveedores externos sin autorización. Conservá en el proyecto los originales necesarios, fuera de la carpeta de la skill.

## Registro portátil

El script usa Node.js 18 o posterior, sin paquetes. Resolvé la ruta de `scripts/corpus.mjs` desde esta skill. Los ejemplos llaman al script desde su carpeta, con PROYECTO como ruta absoluta de trabajo. Si no hay Node, mantené el mismo inventario y fichas como archivos de texto.

Creá un archivo JSON UTF-8 con una lista como esta. Los nombres de archivo son relativos al JSON. Usá IDs estables, fechas locales ISO y un ID diferente por plataforma si pueden coincidir. Para una fuente inaccesible omití archivo. Si falta la fecha, usá null.

```json
[{"id":"ZsWu5XldV60","fecha":"2026-12-08","titulo":"Vivo 1072","url":"https://www.youtube.com/watch?v=ZsWu5XldV60","archivo":"fuentes/ZsWu5XldV60.txt","origen":"Subtítulos automáticos en español"}]
```

```text
node scripts/corpus.mjs importar PROYECTO FUENTES.json
node scripts/corpus.mjs estado PROYECTO
node scripts/corpus.mjs siguientes PROYECTO 5 2026-11-29
node scripts/corpus.mjs leer PROYECTO ID 1 120
node scripts/corpus.mjs buscar PROYECTO "zona de impacto" ID
node scripts/corpus.mjs registrar PROYECTO FICHA.json
node scripts/corpus.mjs resumen PROYECTO 2026-11-29
```

- Importá TXT plano o con marcas [m:ss] o [h:mm:ss], SRT o VTT. Conservá un idioma por ID. Importar agrega o actualiza, sin borrar lo omitido. La huella de contenido detecta copias de texto idéntico. Agrupá también las repeticiones parciales por evento o ejemplo. Cambios de texto o tiempos requieren revisar de nuevo. Si falla una reimportación se conserva y se informa la versión anterior.
- En siguientes y resumen la fecha de corte es opcional e inclusiva. Con corte excluye las fechas desconocidas. Congelá el listado de desarrollo y prueba antes de empezar. Para no ver respuestas futuras, usá buscar con un ID de desarrollo, nunca sobre toda la colección antes de cerrar las reglas.
- Leé de principio a fin en ventanas manejables con un pequeño solapamiento. Leer devuelve número de línea, hora disponible, hash y total. Buscar es una ayuda literal, no demuestra cobertura. Con videos largos guardá el avance parcial en `avance/ID.json` con hash, última línea, notas y dudas. Reanudá solo si coincide el hash. No marques revisado un muestreo.
- Registrá una ficha por versión al terminar el video. Ejemplo de estructura, reemplazando los valores con el resultado real de leer. El ancla debe ser un fragmento breve fiel del rango indicado. Para gráficos usá el texto cercano como localizador y documentá por separado el fotograma y minuto de la demostración.

```json
{"id":"v1","hash":"huella devuelta por leer","hasta":320,"resumen":"Delimita la entrada y luego la corrige.","hallazgos":[{"de":85,"a":90,"tipo":"declarado","dato":"Corrige la entrada a 1,80","ancla":"1,80","entidad":"INJ","categoria":"futuros","estado":"corregido"}]}
```

Los tipos admitidos son declarado, observado, inferido y dudoso. Si no hay hallazgos relevantes dejá la lista vacía y explicalo en el resumen. El registro valida la ubicación del ancla, no su interpretación. Para corregir una ficha archivá la versión anterior fuera de fichas antes de volver a registrarla. Guardá las decisiones entre tandas en el proyecto, sin depender de la conversación. Si hay 200 fuentes, informá por separado las pendientes, duplicadas, inaccesibles, revisadas y descartadas.
