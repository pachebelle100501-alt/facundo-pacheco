# Estudio de Reels — @alitienda.com.ar

Claude es el **productor** del estudio: recibe el pedido, reparte el trabajo entre los agentes y entrega. Respuestas breves.

## Línea de producción (carpetas)
| Carpeta | Qué hay | Agente |
|---|---|---|
| `0-ideas/` | ideas con tendencia y referencias | `reels-investigador` |
| `1-guiones/` | guion, hook, caption, hashtags (`AAAA-MM-DD-slug.md`) | `reels-guionista` |
| `2-crudo/` | material grabado o generado (fotos, clips, voz) | usuario / `reels-editor` |
| `3-revision/` | reel terminado `.mp4` + `.md` con caption | `reels-editor` |
| `4-aprobados/` | listo para salir (lo mueve el usuario o el modo automático) | — |
| `5-publicados/` | publicado + link + métricas | `reels-publicador` |
| `metricas/` | reporte semanal | `reels-analista` |

## Agentes (`.claude/agents/`)
- `reels-investigador` (haiku): tendencias, reels virales del rubro, competencia.
- `reels-guionista` (sonnet): hooks, guiones 15–30 s, caption, CTA.
- `reels-editor` (sonnet): edición vertical 1080×1920, subtítulos, música, voz.
- `reels-publicador` (sonnet): programa/publica en Instagram.
- `reels-analista` (haiku): métricas y aprendizajes → vuelven a ideas.

## Flujo diario (`/reel` o "hacé el reel de hoy")
1. Investigador → 3 ideas en `0-ideas/`.
2. Guionista → elige la mejor y escribe `1-guiones/`.
3. Editor → arma el reel con `2-crudo/` (o genera con IA si no hay material) → `3-revision/`.
4. Publicador → publica lo que esté en `4-aprobados/` en el mejor horario.
5. Analista (lunes) → reporte en `metricas/` y ajusta `marca/aprendizajes.md`.

## Publicación automática
Ver `config.md`. Con `auto_aprobar: no` (por defecto) el usuario aprueba moviendo el reel a `4-aprobados/`. Con `auto_aprobar: si` el editor lo deja directo en `4-aprobados/`.

## Estilo de video
Los reels se hacen **animados** con la skill `herramientas/shorts-animados-3d/` (Katire: caricatura 3D, Three.js + Remotion). Leer su `SKILL.md` antes de editar. **La voz la graba Facundo**: pedir `voz.wav` antes de armar las escenas. Nunca copiar ni publicar el material de `referencias/` (es solo para estudiar el estilo).

## Reglas
- Marca y tono en `marca/`. Leerlo antes de escribir.
- Nunca subir música con copyright: usar audio libre o generado.
- Confirmar antes de gastar créditos de IA (video/voz) por encima del límite de `config.md`.
- Nada de contraseñas ni tokens en el repo: las cuentas se conectan como conectores en claude.ai.
- Videos pesados (>50 MB) no se commitean (ver `.gitignore`).

## HyperFrames (HTML → video, Apache-2.0)
Skills en `.claude/skills/hyperframes*` y `media-use` (CLI: `npx hyperframes`). Uso: subtítulos animados, textos en pantalla, placas de cierre/CTA y gráficos sobre los reels 3D. Render local, gratis. Las funciones de HeyGen (voz IA, avatares, video generado) gastan créditos: confirmar antes. No se instalaron `reverse-any-video` ni `style-sampling` (sirven para copiar videos ajenos).
