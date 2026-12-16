---
name: crear-videos
description: "Crea y automatiza videos animados verticales (Reels, TikTok, Shorts) de punta a punta con herramientas gratuitas: idea, guion, voz con emoción (Tomás por defecto), subtítulos karaoke, animación con código (Remotion), control de calidad y preparación para publicar, para la cuenta propia o de clientes. Úsala cuando la persona pida hacer un video animado o explicativo, una tanda de reels, copiar un estilo de referencia o automatizar contenido diario. No la uses para editar grabaciones reales con cara (usá equipo-video-foto) ni para generar video con IA paga."
---

# Crear videos animados gratis

Todo el proceso usa herramientas gratuitas: **Remotion** (animación con React; gratis para personas y empresas de hasta 3 personas), **ffmpeg**, **edge-tts** (voces neuronales naturales, sin cuenta), **Piper** (voz local de respaldo) y fondos libres de **Pexels**. No uses servicios pagos ni gastes créditos sin que la persona lo apruebe.

## Reglas que vienen de los videos estudiados

1. **Un estilo por proyecto y por conversación.** Mezclar 2D, 3D y otros estilos en el mismo proyecto arruina los resultados. Cada estilo tiene su carpeta `media/<proyecto>/`.
2. **Aprobación por etapas.** Mostrá idea → guion → guion visual antes de animar. Cambiar un guion cuesta poco; volver a renderizar cuesta mucho.
3. **La creatividad la aporta la persona.** Si todos los videos salen iguales, pedile un ángulo nuevo o referencias de otras cuentas; no repitas la misma fórmula.
4. **El primer resultado no es el final.** Los primeros 10–15 videos se pulen. Cada corrección que la persona pida (fuentes, colores, ritmo) se guarda en `estilo.md` para no repetirla.
5. **Clonar un estilo exige medir.** Al copiar referencias, sacá medidas concretas (colores hex, tamaños, duración de planos, ritmo de subtítulos); una descripción vaga da un parecido vago.

## Ahorro de tokens (obligatorio)

- Nunca leas un video entero. Para analizar referencias extraé pocos fotogramas con ffmpeg (1 cada 2–3 s, a 360 px de ancho) y mirá solo los necesarios.
- No leas `node_modules`, `out/` ni archivos de audio o video.
- Reutilizá la plantilla y `estilo.md` en vez de reescribir componentes. Para un video nuevo cambiá solo `guion.json`.
- Renderizá primero una prueba corta o un fotograma (`npx remotion still`) antes del video completo.
- Usá un modelo más barato (Sonnet) para tareas mecánicas; reservá el más caro para analizar el estilo la primera vez.

## Flujo

### 0. Preparar (una vez por computadora)
Comprobá `node`, `ffmpeg` y `python3`. Instalá `pip install edge-tts` (y opcionalmente Piper; ver [voz](references/voz.md)). En Linux sin Chrome, Remotion usa el navegador que descarga solo; si hay Playwright, pasá `--browser-executable` con su `chrome-headless-shell`.

**En la nube (Claude Code web):** las herramientas no quedan instaladas entre sesiones. Al empezar: `pip install edge-tts` (y `pip install bpy` solo si vas a usar 3D), y `npm install` en la carpeta del proyecto. Si hay un proxy con certificado propio, definí `CA_BUNDLE` con la ruta del certificado (por ejemplo `/root/.ccr/ca-bundle.crt`). Remotion: si no puede descargar su navegador, pasá `--browser-executable` con un `chrome-headless-shell` ya instalado (Playwright suele tener uno en `/opt/pw-browsers`). Los videos terminados se entregan como archivo; lo que quede en la nube sin guardar se pierde.

### 1. Proyecto
Copiá `plantilla/` de esta skill a `media/<proyecto>/` y corré `npm install`. Guardá ahí todo: referencias, guion, voz, salidas.

### 2. Estilo (opcional, si hay referencias)
Seguí [copiar un estilo](references/estilo.md). Resultado: `estilo.md` con medidas y reglas visuales.

### 3. Idea y guion
Pedí tema y público. Proponé 3–5 ideas con gancho. Con la elegida escribí el guion: gancho en los primeros 2 s, una idea por escena, frases cortas, cierre con llamado a la acción. 20–60 s en total.

### 4. Guion visual
Completá `guion.json`: por escena `texto` (lo que se lee en pantalla), `locucion` (opcional, lo que se dice), `icono`, `fondo`, `acento`. Si el estilo necesita otro tipo de escena, agregá un componente nuevo en `src/` y un campo `tipo`. Mostralo y esperá aprobación.

### 5. Voz
Voz predeterminada: **Tomás** (`edge:es-AR-TomasNeural`), con base enérgica estilo reel. Si `marca.json` indica otra, usá esa.
- Escribí la `locucion` con emoción: cada frase puede empezar con `[entusiasmo]`, `[sorpresa]`, `[misterio]`, `[calma]`, `[urgente]`, `[complice]` o `[serio]`. Alterná emociones: un tono parejo suena robótico. Números en palabras, comas donde va la pausa, `...` para suspenso.
- `python3 voz.py guion.json` genera `public/voz.wav` con calidad de locutor (-14 LUFS), los tiempos de cada palabra para los subtítulos karaoke y la duración de cada escena.
- Voz grabada por la persona: `public/escena_01.wav`, `escena_02.wav`… y `python3 voz.py grabada guion.json`.
- Sin internet: `python3 voz.py <modelo>.onnx guion.json` (Piper, más robótica). Detalles en [voz](references/voz.md).

### 5b. Personaje 3D (opcional, más profesional)
Para un presentador 3D que habla sincronizado con la voz, después del paso 5 corré `blender/personaje3d.py` y agregá `"fondo3d": "fondo3d.mp4"` al guion. Remotion pone encima títulos, subtítulos y voz. Color y forma del personaje en `"personaje"` del guion o de `marca.json`. Tiempos, instalación y motor en [3D](references/blender3d.md). Siempre primero `--borrador` de una sola escena; el render final corre solo y no gasta tokens.

### 6. Animar y revisar
`npx remotion still src/index.ts Video prueba.png --frame=60 --props=guion.json` para revisar un cuadro. Antes de entregar comprobá: texto dentro de los márgenes, subtítulos legibles, voz sincronizada, nada cortado.

### 7. Render
`npx remotion render src/index.ts Video out/<nombre>.mp4 --props=guion.json`. Después corré `python3 qa.py out/<nombre>.mp4 guion.json`: si dice NO PASA, corregí antes de entregar. Puede tardar; no importa.

### 8. Tanda de reels
Para muchos videos cortos: una tabla CSV con gancho, revelación, descripción y hashtags (una fila por reel), un `guion.json` por fila y renders en serie. Las descripciones van a un `descripciones.txt`. Fondos de video: Pexels (gratis, sin atribución obligatoria). La música en tendencia la agrega la persona en Edits o CapCut gratis al publicar.

### 9. Automatizar y clientes
Para producir todos los días, para varias cuentas o para clientes, seguí [automatización](references/automatizacion.md). Cada cuenta tiene su `marca.json` (copiá `plantilla/marcas/ejemplo/`): nicho, tono, voz, colores, horarios y temas prohibidos. Leelo antes de escribir cualquier guion.

## Entrega
El `.mp4` en `media/<proyecto>/final/`, el guion usado y las correcciones nuevas en `estilo.md`. Publicar en redes solo si la persona lo pide y confirma; los scripts de publicación corren en modo ensayo por defecto.
