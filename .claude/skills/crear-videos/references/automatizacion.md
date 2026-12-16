# Automatizar reels y shorts (proyecto grande)

Objetivo: que cada cuenta (propia o de un cliente) reciba videos todos los días con la menor intervención posible, sin herramientas pagas salvo las que el cliente ya tenga.

Basado en las ideas de Reels Autopilot (github.com/diogoX451/reels-autopilot, en portugués). De ese proyecto se toman ideas, no código: su licencia no fue revisada y usa piezas pagas (Deepgram) o pesadas (Blender) que acá se reemplazan.

## Cadena diaria

| Paso | Qué hace | Herramienta gratis | Reels Autopilot usaba |
|---|---|---|---|
| 1. Pauta | Busca qué está funcionando en el nicho y propone temas | Claude + búsqueda web; vidIQ solo con permiso (créditos) | Búsqueda de virales |
| 2. Guion | Escribe el episodio con gancho, emoción y cierre según `marca.json` | Claude | Claude Code |
| 3. Voz | Locución con emoción y tiempos por palabra | edge-tts (`voz.py`) | Deepgram (pago) |
| 4. Imagen | Escenas animadas | Remotion (plantilla); Blender 3D solo con GPU | Blender + Remotion |
| 5. Control de calidad | Bloquea videos con fallas | `qa.py` | portao.py |
| 6. Aprobación | El dueño o cliente aprueba o pide cambios | Carpeta `pendientes/` o mensaje | — |
| 7. Publicación | Sube y programa | Ver abajo | API de Instagram |
| 8. Medición | Qué video funcionó, para alimentar el paso 1 | Estadísticas de la plataforma | — |

## Estructura por cliente
```
media/<cliente>/
  marca.json          # nicho, tono, voz, colores, horarios, plataformas, temas prohibidos
  estilo.md           # correcciones acumuladas (fuentes, ritmo, colores)
  ideas.csv           # banco de temas: gancho, revelación, descripción, hashtags, estado
  episodios/<fecha>-<tema>/   # guion.json, public/voz.wav, out/video.mp4, qa.txt
  publicados.csv      # fecha, plataforma, enlace, métricas
```

## Publicación (cada opción requiere el sí del dueño de la cuenta)
- **Instagram (API oficial de Meta):** cuenta profesional, app en developers.facebook.com y token de acceso (vence a los 60 días, se renueva). El video debe estar en una URL pública cuando se publica. Para manejar cuentas de clientes, Meta exige revisar la app (App Review).
- **YouTube Shorts (YouTube Data API):** proyecto en Google Cloud y autorización OAuth del canal. Cada subida consume cuota diaria gratuita (≈6 subidas por día con la cuota inicial).
- **Metricool:** programa en Instagram, TikTok, YouTube y más desde un solo lugar; ya hay un conector disponible. Es la vía más simple para clientes, pero puede requerir plan pago según la cantidad de marcas.
- **Manual asistido:** el video y su descripción quedan listos en `final/` y la persona los sube. Es el punto de partida recomendado hasta validar la calidad.

Por defecto todo script de publicación corre en modo ensayo y solo publica con `--publicar`.

## Automatización horaria
- Una tarea programada por día por cliente (en la PC con cron o en la nube). La PC tiene que estar prendida si corre local.
- Claude sin pedir permiso (modo automático) solo en una máquina o usuario aparte, con acceso únicamente a la carpeta del proyecto.
- Al principio, aprobación manual (`"aprobacion": "manual"` en `marca.json`); pasar a automático recién cuando 10–15 videos seguidos salgan bien.

## Reglas y riesgos
- Etiquetar el contenido hecho con IA cuando la plataforma lo pida.
- Música: usar la biblioteca de la plataforma al publicar; nunca incrustar música con derechos.
- Datos curiosos: verificar con una fuente; `temas_prohibidos` se respeta siempre.
- Nada de claves o tokens en el repositorio: variables de entorno o gestor de secretos.
- Tokens de Claude: cada episodio reutiliza plantilla y estilo; solo cambia `guion.json`.
