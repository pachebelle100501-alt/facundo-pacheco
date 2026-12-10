# Flujo: Claude planifica, Codex ejecuta

Claude (razonar, planificar, revisar) y Codex (programar) trabajan en **la misma rama de GitHub**. El repo es la "nube" que comparten: se pasan el trabajo con archivos y commits, no con un proxy. Cada uno usa su propia cuenta (plan de Claude y plan de ChatGPT), sin riesgo de bloqueo.

## Pasos
1. **Rama:** una rama por tarea, `tarea/<nombre>`, creada desde `main`. Nunca trabajen los dos en `main`.
2. **Claude planifica:** le pedís "armá el plan para X". Copia `docs/planes/_plantilla.md` a `docs/planes/<nombre>.md`, lo completa, pone Estado = *listo para Codex*, commit y push a la rama.
3. **Codex ejecuta:** en Codex (app, CLI o web conectada al repo) abrís la misma rama y le decís: "Ejecutá `docs/planes/<nombre>.md`". Codex lee `AGENTS.md`, hace los pasos, marca los checks y pushea.
4. **Claude revisa:** le pedís "revisá la rama `tarea/<nombre>`". Hace `git pull`, revisa el diff y las Dudas, y corrige o agrega pasos al plan.
5. **Cierre:** cuando está bien, Claude abre el PR a `main` y vos lo aprobás.

## Reglas para no pisarse
- **Turnos:** trabaja uno por vez. Antes de empezar, siempre `git pull`.
- El plan es la única fuente de verdad: lo que no está en el plan, no se hace.
- Commits chicos: `claude: ...` / `codex: ...` para saber quién hizo qué.
- Si hay conflicto de merge, lo resuelve Claude.

## Por qué ahorra tokens
- Claude no escribe todo el código, solo el plan y la revisión.
- Codex no necesita razonar el diseño: recibe pasos concretos.
- El plan en un archivo evita repetir contexto en cada chat.
