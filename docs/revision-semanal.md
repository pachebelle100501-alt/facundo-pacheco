# Revisión semanal del espacio de trabajo

Corre cada lunes 9:00 (Buenos Aires). Objetivo: espacio limpio, liviano en tokens y al día.

## Pasos
1. **Plugins y conectores**: listar los activos. Marcar los que fallan al conectar, los duplicados y los que no sirven a ningún equipo de `CLAUDE.md`.
2. **Repo**: correr `python3 automatizaciones/revision-semanal/auditar_repo.py` (detecta lo siguiente; sale con código 1 si hay referencias rotas). Buscar archivos sin uso, carpetas vacías de más, archivos grandes en `media/` que deberían estar fuera del repo, y referencias rotas en `.claude/agents/` (skills o MCPs que ya no existen).
3. **Novedades**: buscar skills, plugins y conectores nuevos útiles para web, apps, automatizaciones, video/foto, redes y dropshipping. Máximo 5 sugerencias, con motivo.
4. **Informe**: mensaje corto con 3 listas: quitar, agregar, arreglar. Con links a configuración cuando aplique.

5. **Medir**: `claude -p "/context"` y anotar el total. Referencia 2026-12-28: 47,8k tokens al abrir sin recortes, 26,5k con ellos (sin contar los conectores de la cuenta).

## Reglas
- No borrar, instalar ni desinstalar nada sin aprobación.
- Cambios al repo siempre por PR.
- Plugins y conectores de la cuenta los quita el usuario en https://claude.ai/customize.
