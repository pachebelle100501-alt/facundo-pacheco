---
name: llm-wiki
description: Armar y mantener una wiki del proyecto en markdown (patrón LLM Wiki de Andrej Karpathy). Usar cuando la persona pide que el agente "recuerde" un proyecto, ingiera documentos o fuentes, o arme una base de conocimiento que crezca con cada fuente.
---

# LLM Wiki

La idea completa está en [idea.md](idea.md) (gist de Karpathy, copia sin cambios).

1. Ubicación: `wiki/<proyecto>/` dentro del repo, salvo que la persona indique otra.
2. Estructura mínima: `index.md` (mapa y enlaces), `log.md` (qué fuente se agregó y cuándo), una página por entidad o tema, `fuentes/` con los originales o enlaces.
3. Al agregar una fuente: leerla, actualizar las páginas afectadas, anotar contradicciones con lo anterior y sumar una línea a `log.md`.
4. Al responder: leer primero `index.md` y las páginas enlazadas; si la respuesta aporta algo nuevo, guardarlo en la wiki.
5. Revisión periódica: páginas huérfanas, enlaces rotos, afirmaciones sin fuente.
