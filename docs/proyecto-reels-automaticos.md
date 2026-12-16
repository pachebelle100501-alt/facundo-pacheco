# Proyecto: reels y shorts automáticos

Meta: una fábrica de videos animados que publica todos los días en Instagram y YouTube, primero para cuentas propias y después como servicio para clientes.

## Estado (16/12/2026)
- Hecho: skill `crear-videos` (guion → voz con emoción → subtítulos karaoke → animación → control de calidad). Probado en la nube.
- Falta: estilos visuales más ricos (personajes), banco de ideas por nicho, publicación automática, tareas programadas, panel para clientes.

## Fases
1. **Calidad (ahora):** 15–20 videos para una cuenta propia, publicando a mano. Ajustar estilo y voz hasta que no haya que corregir nada. Medir retención y seguidores.
2. **Producción diaria:** banco de ideas por nicho, generación por lotes, carpeta de pendientes para aprobar desde el celular.
3. **Publicación automática:** API de Instagram y YouTube Data API (o Metricool). Siempre modo ensayo primero.
4. **Clientes:** una carpeta `media/<cliente>/` con su `marca.json`; reporte mensual de resultados.
5. **Escala:** correr en un servidor (no depender de la PC prendida), personajes 3D si hay GPU.

## Oferta para clientes (hipótesis a validar)
| Plan | Incluye | A definir |
|---|---|---|
| Básico | 12 reels/mes, estilo de plantilla, el cliente publica | precio |
| Estándar | 30 reels/mes, estilo propio de marca, publicación programada | precio |
| Premium | Diario en Instagram + YouTube, personajes propios, reporte de métricas | precio |

Antes de vender: 2–3 cuentas de muestra con resultados, contrato que aclare uso de IA, revisión de contenidos y quién es dueño de la cuenta.

## Costos
- Gratis: Remotion (hasta 3 personas; con más, licencia), edge-tts, ffmpeg, Pexels, APIs de Instagram y YouTube.
- Pagos: la suscripción de Claude (los tokens son el costo principal: reutilizar plantilla y estilo), Metricool si se usa para muchas marcas, un servidor cuando se escale.

## Decisiones pendientes
- Nicho y nombre de la primera cuenta propia de prueba.
- Publicación: API directa (gratis, más trámite) o Metricool (más simple, puede costar).
- Dónde corre la automatización: PC propia o servidor.
