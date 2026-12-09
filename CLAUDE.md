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
- **Opus** planifica: `coordinador`.
- **Sonnet** programa y escribe: todos los `equipo-*`.
- **Haiku** lee y explora: `lector`. Usarlo siempre para búsquedas y lectura de archivos en vez de leer todo con un modelo caro.

## Carpetas
- `web/<sitio>/` · `apps/<app>/` · `automatizaciones/<flujo>/`
- `media/<proyecto>/{crudo,editado,final}/`
- `redes/calendario/` · `dropshipping/productos.md`
- `docs/` — guías y plugins recomendados
- `estudio-reels/` — estudio de Reels de @alitienda.com.ar (proyecto propio: abrir Claude Code ahí)
- `alitienda/` — empresa alitienda.com.ar por áreas, Claude como director (proyecto propio)

## Reglas comunes
- Confirmar antes de publicar, enviar, pagar, borrar o gastar créditos.
- Nada de secretos en el repo.
- Verificar el resultado antes de darlo por terminado.

## Mantenimiento
Revisión semanal según `docs/revision-semanal.md`. Antes de nombrar un skill o MCP en un agente, verificar que esté instalado.
