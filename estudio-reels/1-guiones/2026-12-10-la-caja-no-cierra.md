# La caja no cierra · guion v2 (animado 3D)
- Motor: skill `herramientas/shorts-animados-3d` (caricatura 2D en mundo 3D, Three.js + Remotion), plantilla base `puente/` (pueblo y personajes que caminan).
- Duración: unos 24 s · vertical 1080×1920 · 30 fps · pilar: Dolor → solución
- Voz: **la graba Facundo** (`voz.wav`). Ritmo de la skill: 3,2–3,8 palabras por segundo, de corrido y casi sin silencios.
- Sin subtítulos en la versión principal. Cifras discretas arriba del cuadro.
- Música: **sí**, original y generada con `plantillas/audio/music.py`, tono cálido de barrio (guitarra y percusión suave), 19 dB debajo de la voz. Final a −14 LUFS.
- Estado: **voz recibida** (`2-crudo/la-caja-no-cierra/voz.m4a`, 19,1 s, −19,5 LUFS, limpia). Tiempos por palabra en `palabras.json`. **Manda el plan v3 de abajo**: Facundo grabó su propio texto, más corto.

## Voz en off (85 palabras, unos 24 s)
> Faltan cuarenta mil pesos y nadie sabe dónde están.
> Once de la noche, kiosco de Ramón.
> Cuenta una vez: trescientos cuarenta. Cuenta otra: trescientos cincuenta y dos. El cuaderno dice trescientos ochenta.
> Por suerte, Ramón anota todo.
> Por desgracia, lo anota en un cuaderno… que se mojó con gaseosa.
> Fijate: un vuelto mal dado por hora, en un día largo, son cuarenta lucas.
> Con Alitienda cada venta se anota sola, y la caja te cierra en un minuto.
> Ramón ahora cierra… y se va a dormir.

(Ramón es un personaje inventado. La cuenta del vuelto es ilustrativa: ~$3.300 por hora × 12 h ≈ $40.000.)

## Plan de tomas (la cámara siempre en movimiento, 0–1 cortes)
| Frase | Imagen | Cifra arriba | Sonido (−15 dB) |
|---|---|---|---|
| «Faltan cuarenta mil…» | La cámara entra rápido hacia el mostrador de un kiosco de barrio de noche: luz fría del tubo, calle oscura, heladera que brilla. El cajón abierto y casi vacío | **−$40.000** | clack del cajón + golpe grave |
| «Once de la noche…» | Deslizamiento lateral: Ramón (caricatura, delantal) detrás del mostrador, persiana a medio bajar | 23:04 | zumbido del tubo y la heladera |
| «Cuenta una vez… otra…» | Primer plano de las manos contando billetes. Acercamiento lento | $340.000 → $352.000 | billetes + tic |
| «El cuaderno dice…» | La cámara sube al cuaderno sobre el mostrador | $380.000 | página que pasa |
| «Por suerte… / Por desgracia…» | Corte (el único): la botella de gaseosa se vuelca en cámara lenta sobre el cuaderno y la tinta se corre | — | whoosh lento y grave + chapoteo |
| «Fijate: un vuelto…» | Toma abierta del día en el kiosco: clientes que entran y salen y moneditas que se caen del mostrador, una por cliente | −$3.300/h | monedas, campanita de la puerta |
| «Con Alitienda…» | Ramón con el celular. Pantalla con la venta y un *beep*, con brillo verde #0B7A52 | ✔ | beep de escáner + ticket |
| «…la caja te cierra en un minuto» | En el celular: «Esperado $380.000 · Contado $380.000 ✔» | $380.000 ✔ | ding de caja |
| «Ramón ahora cierra… y se va a dormir.» | La cámara sale a la calle mientras baja la persiana. Logo verde Alitienda en la persiana. El video termina en la última palabra | — | persiana que baja |

## Cómo grabar la voz (celular, 5 minutos)
1. En un lugar chico y con cosas blandas (un placard con ropa es ideal). Sin ventilador ni tele.
2. Celular a un palmo de la boca, de costado (no de frente, así no explotan las «p»).
3. App de grabadora en calidad alta (WAV o M4A, los dos sirven).
4. Leé el texto **de corrido, con energía de contar un chisme del barrio**, en unos 24 s. Hacé 3 tomas seguidas en la misma grabación.
5. Subila a `estudio-reels/2-crudo/la-caja-no-cierra/` con el nombre `voz` (cualquier extensión).

Yo elijo la mejor toma, limpio el ruido, saco los tiempos de cada palabra y sincronizo la animación.

## Caption
¿Te pasó de cerrar la caja y que no te dé? 😩
Vuelto mal dado, fiado sin anotar, el cuaderno que se moja… y a la noche faltan $40.000.
Con Alitienda cada venta queda registrada sola y el cierre de caja te sale en 1 minuto, desde el celu.
👉 Probá la demo gratis, link en bio. Hecho en Argentina 🇦🇷

#almacen #kiosco #comerciodebarrio #cierredecaja #emprendedoresargentinos #puntodeventa #alitienda

## Plan v3 · sincronizado con la voz grabada (19,1 s · 30 fps)
Texto grabado: «Faltan cuarenta mil pesos. ¿Será un vuelto mal dado, o un fiado sin anotar? ¿Alguien se lo llevó? Con Alitienda eso no pasa: queda todo registrado. Y podés probar la demo ya mismo.»

Ritmo: unas 1,8 palabras por segundo (la skill sugiere 3,2–3,8). Las pausas se llenan con movimiento de cámara y sonido. No se acelera la voz.

| Cuadros | Palabras | Imagen | Cifra arriba | Sonido |
|---|---|---|---|---|
| 0–70 | «Faltan cuarenta mil pesos» | La cámara entra hacia el mostrador del kiosco de noche. Cajón abierto, Ramón con cara de susto | **−$40.000** (en «cuarenta», cuadro 30) | clack del cajón en el cuadro 0 + golpe grave en el 30 |
| 70–115 | «será…» (pausa larga) | Ramón cuenta billetes con un acercamiento lento a las manos | $340.000 → $352.000 | billetes + tic |
| 115–145 | «un vuelto mal dado» | Recuerdo con tono cálido: un vuelto de más que se va en la mano de un cliente | — | monedas |
| 145–225 | «o un fiado sin anotar» | El cuaderno de fiado con una página en blanco que pasa sola | — | página |
| 250–300 | «¿Alguien se lo llevó?» | Toma tipo cámara de seguridad del local vacío. Sombra sospechosa | REC 23:04 | grave de tensión |
| 300–330 | «Con…» (pausa) | 1 s de casi silencio. La cámara gira hacia el celular sobre el mostrador | — | música que corta |
| 330–385 | «Alitienda eso no pasa» | El celular se ilumina con brillo verde #0B7A52 y aparece la venta registrada | ✔ | beep de escáner |
| 385–470 | «queda todo registrado» | La pantalla del cierre de caja: «Esperado $380.000 · Contado $380.000 ✔». Ramón sonríe | $380.000 ✔ | ding de caja |
| 470–573 | «y podés probar la demo ya mismo» | La cámara sale a la calle, baja la persiana con el logo verde Alitienda y aparece «Probá la demo gratis · link en bio». Termina en «mismo» | demo gratis | persiana + la música cierra |
