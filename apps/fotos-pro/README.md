# Fotos Pro

App web para subir fotos y descargarlas listas para vender o publicar. Todo corre en el navegador: las fotos no se suben a ningún servidor.

## Usar
Abrir `index.html` con un servidor estático (por ejemplo `python3 -m http.server` dentro de esta carpeta) o publicar la carpeta en Netlify / Vercel / GitHub Pages.

1. Arrastrar una o varias fotos.
2. Elegir el fin: Producto, Marketplace, Retrato, Post redes, Historia, Inmueble, Comida o Solo mejorar.
3. Ajustar si hace falta y descargar (JPG, PNG o WEBP).

## Qué hace automáticamente
- Corrige exposición, balance de blancos y contraste (niveles por canal + gamma).
- Aclara sombras, ajusta saturación y calidez según el preset.
- Enfoca (máscara de enfoque).
- Recorta al tamaño de cada red o tienda.
- Producto / Marketplace: quita el fondo, centra el objeto con margen y le pone sombra suave sobre fondo blanco (o el color elegido).
- Historia: foto completa sobre fondo desenfocado 9:16.

## Quitar fondo
- **Con IA** (opción por defecto): usa `@imgly/background-removal` desde CDN; la primera vez descarga el modelo (~40 MB) y después queda en caché.
- **Sin IA**: rellena desde los bordes el color del fondo. Funciona bien con fondos lisos. Se usa también si la IA no carga.

## Archivos
- `procesar.js` — motor de edición y presets.
- `app.js` — interfaz.
