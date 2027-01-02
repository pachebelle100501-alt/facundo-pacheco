# Estudio — guía de trabajo

Respuestas breves y precisas. Ahorrar tokens.

## Equipos (`.claude/agents/`)
| Área | Agente |
|---|---|
| Varias áreas / no está claro | `coordinador` |
| Páginas web, SEO, deploy | `equipo-web` |
| Automatizaciones, integraciones | `equipo-automatizaciones` |
| Apps, backend, bases de datos | `equipo-apps` |
| Video y foto | `equipo-video-foto` |
| Redes sociales | `equipo-redes` |
| Dropshipping / Shopify | `equipo-dropshipping` |
| Leer, buscar, resumir | `lector` |

## Modelos (ahorro de tokens)
- **Sonnet** hace todo: planificar, programar y escribir (`coordinador` y `equipo-*`).
- **Haiku** lee y explora: `lector`, para búsquedas que abarcan muchos archivos.
- **Opus** solo si Facundo lo pide.

## Cómo trabajar (gastar poco)
1. Tarea de una sola área: hacerla directo, sin agentes. Cada agente gasta su propio contexto.
2. Buscar con Grep y leer solo el tramo necesario. No releer archivos ya leídos.
3. Cargar una skill solo si la lista de abajo o la tarea la pide; una por vez.
4. Salidas largas (logs, JSON, tests): filtrar antes de mostrar.
5. Cambios de más de 3 archivos: plan corto en `docs/planes/` y seguirlo.
6. Tema nuevo, sesión nueva.

## Qué usar para cada tarea
- Workers, D1, deploy: `cloudflare:wrangler`, `cloudflare:workers-best-practices`
- Web o landing: `frontend-design`; negocio local: `pagina-web-negocio`
- Anuncios: `ads`, `ad-creative`
- Textos y ofertas: `copywriting`, `offers`
- Reels, guiones, captions: `social-media-skills:reels-script`, `social-media-skills:caption-writer`
- Métricas y programar posts: MCP Metricool
- Editar video: `heditor`, `aip:aip`
- Fotos de producto: `product-shots`
- Probar una web en celular: `probador-celular` (sin IA, no gasta tokens)
- Tecnom CRM: `tecnom-al-dia`
- Proyecto nuevo propio (herramienta, API interna, prototipo): lenguaje Blood, según `docs/blood/README.md`. No en proyectos existentes ni sitios de clientes.

## Carpetas
- `web/<sitio>/` · `apps/<app>/` · `automatizaciones/<flujo>/`
- `media/<proyecto>/{crudo,editado,final}/`
- `redes/calendario/` · `dropshipping/productos.md`
- `docs/` — guías y plugins recomendados

## Reglas comunes
- Confirmar antes de publicar, enviar, pagar, borrar o gastar créditos.
- Nada de secretos en el repo.
- Verificar el resultado antes de darlo por terminado.

## Mantenimiento
Revisión semanal según `docs/revision-semanal.md`. Antes de nombrar un skill o MCP en un agente, verificar que esté instalado.
