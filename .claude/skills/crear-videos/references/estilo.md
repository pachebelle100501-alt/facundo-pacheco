# Copiar un estilo desde videos de referencia

1. Guardá 3–6 videos del mismo estilo en `referencias/`. Más ejemplos dan un análisis más fiel. No mezcles estilos.
2. Extraé fotogramas livianos: `ffmpeg -i ref1.mp4 -vf "fps=1/2,scale=360:-1" frames/ref1_%03d.png`. Para cortes rápidos usá `fps=1`.
3. Mirá solo lo necesario: primer cuadro, un cuadro por escena y el cierre.
4. Si hay voz, transcribila con subtítulos existentes o pedile el texto a la persona; no gastes créditos en transcribir sin aprobación.
5. Anotá en `estilo.md`, con medidas:
   - Paleta (hex), tipografía (peso, tamaño relativo al alto, mayúsculas), posición del texto.
   - Personajes u objetos: forma, contorno, sombras, si tienen ojos o cara.
   - Ritmo: duración promedio de plano, transiciones, movimientos de cámara (zoom, paneo).
   - Subtítulos: palabra por palabra o por frase, color de resaltado, animación de entrada.
   - Estructura del guion: tipo de gancho, cantidad de escenas, cierre.
6. Implementá el estilo como componentes en `src/` y probá un solo fotograma comparándolo con la referencia.
7. Si no se parece, volvé a medir lo que difiere en vez de describirlo de nuevo.

Opusker (complemento gratuito de Claude Code con muchos estilos pictóricos) aparece en los videos estudiados, pero no fue verificado: cada video le toma 30–60 min y muchos tokens según su propio autor. Usarlo solo si la persona lo pide.
