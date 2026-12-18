# Aprendizajes — 4 reels sobre Claude (dic 2026)

Fuente: transcripción local (Whisper small) + fotogramas. Transcripciones en esta carpeta (`<id>.txt`). Son afirmaciones de creadores de contenido, no verificadas salvo donde se indica.

| ID | Autor | Fecha | Tema |
|---|---|---|---|
| [Dg0Nxs_B59_](https://www.instagram.com/reel/Dg0Nxs_B59_/) | @soyenriquerocha | 2026-12-11 | Menos instrucciones = Claude rinde mejor |
| [Dg9qRwsIzuK](https://www.instagram.com/reel/Dg9qRwsIzuK/) | @pedrommartinezz_ | 2026-12-15 | Checklist para publicar una web |
| [DhCsyl-Be_B](https://www.instagram.com/reel/DhCsyl-Be_B/) | @soyenriquerocha | 2026-12-17 | 4 herramientas para "vibe coding" |
| [DhDeoblT4yX](https://www.instagram.com/reel/DhDeoblT4yX/) | @millocreador.ia | 2026-12-17 | Setup para webs con Claude |

## 1. Menos reglas, mejor resultado (Dg0Nxs_B59_)
- Afirma que Anthropic recortó ~80 % de las instrucciones de Claude Code y funcionó mejor (no verificado).
- Estorban: MAYÚSCULAS tipo IMPORTANTE/OBLIGATORIO, "revisá dos veces", "no gastes tokens", reglas heredadas de modelos viejos.
- Propone `/doctor prompt audit` para auditar CLAUDE.md, reglas y skills (comando no verificado en este entorno).
- **Estado del repo:** `CLAUDE.md` y `.claude/agents/` ya no tienen palabras en mayúsculas de énfasis. Revisar en la revisión semanal que no vuelvan.

## 2. Checklist antes de publicar una web (Dg9qRwsIzuK)
Privacidad · términos · secretos fuera del front · HTTPS · aviso de cookies · title/description · imagen OG · favicon · sitemap.xml y robots.txt · alt en imágenes · comprimir imágenes · medir carga · contraste · móvil · 404 propia · enlaces rotos · validar formularios · anti-spam · analítica · un solo CTA destacado.
→ Útil para `equipo-web` como lista de verificación de entrega.

## 3. "Cuatricombo" (DhCsyl-Be_B)
| Herramienta | Qué hace | ¿Instalado aquí? |
|---|---|---|
| gstack (Garry Tan) | El agente cuestiona ideas, autoaudita, prueba la app, revisa antes de publicar | **Sí** (global, `scripts/instalar-gstack.sh`; repetir en cada entorno nuevo) |
| pstack (Lauren Tan, @poteto) — en video aparece `cursor/plugins/pstack` | Menos código, contra el "código basura" | **Sí**: `unslop` (solo invocación manual) |
| Skills de Matt Pocock: `/grill-me` | Te interroga antes de construir para entender el objetivo | **Sí** (`grill-me`) |
| LLM Wiki (Andrej Karpathy) | Arma una wiki del proyecto para no olvidar contexto | **Sí**: `llm-wiki` (envoltorio del gist) |

## 4. Webs con Claude (DhDeoblT4yX)
1. "Taste": referencias reales de diseño.
2. Skills de Emil Kowalski e "Impeccable" — **instaladas**: `emil-design-eng`, `impeccable`; "taste" como `design-taste-frontend` (sin la carpeta `assets/` de 112 MB): espaciado, párrafos, tipografía, jerarquía.
3. Figma MCP: acceso a diseños actuales y pasados (aquí requiere autorizar el conector).
4. Playwright: probar la web en tiempo real (botones, formularios) — **ya disponible** en este entorno.

## Patrón de los reels (para `equipo-redes`)
Gancho con contradicción o promesa ("no estás loco", "si solo decís 'hazme una web'…") → lista numerada rápida con rótulos en pantalla → CTA "comenta X y te lo paso por DM" (los 4 lo usan). Duración 30–73 s.
