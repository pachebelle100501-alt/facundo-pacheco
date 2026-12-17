# Altcoins cerca del suelo: análisis del 16-dic-2026

Ranking completo (80 monedas, se actualiza cada semana): `suelo-altcoins-actual.md` y `suelo-altcoins-actual.csv`.
Script: `automatizaciones/suelo-altcoins/actualizar.py`.

## Dónde está el mercado
| | 2018 | 2022 | Hoy |
|---|---|---|---|
| Caída de BTC desde el pico | −84 % | −77 % | **−65 %** (124.659 → 44.038) |
| Días del pico al suelo | 363 | 376 | **436** desde el pico (6-oct-2025) |
| Caída mediana de las altcoins desde su ATH hasta el suelo | — | −94 % | **110 de 204 están en mínimos con caídas ≥ 90 %** |

Por tiempo, BTC ya pasó la fecha en que tocó fondo en los dos ciclos anteriores. La caída es menor, pero sigue la tendencia de que cada ciclo cae menos (−84 → −77 → −65). Marcó un mínimo nuevo el **5-dic-2026 (43.079 USD)**: ese es el nivel que hay que vigilar.

## Qué funcionó en los ciclos anteriores (y qué no)
Medí unas 9.000 situaciones (moneda × fecha, cada 14 días) de los mercados bajistas de 2018–19 y 2022–23. En cada una miré qué pasó en los 12 meses siguientes.

1. **El mercado manda.** Las variables propias de cada moneda (caída desde el ATH, distancia al mínimo, media de 200 días, fuerza contra BTC, volumen) casi no predicen cuál cae menos. Un modelo con ellas no se sostuvo de un ciclo al otro: su capacidad para ordenarlas fue apenas mejor que el azar (AUC ≈ 0,55). Por eso **no hay una moneda con 80 o 90 % de probabilidad**, y quien la prometa exagera.
2. **Dos perfiles sí se repitieron:**
   - **Rebotó desde un mínimo de hace más de 90 días** (y está 30 % o más por encima): sostuvo ese mínimo el **63–68 %** de las veces en 2022. Son candidatas a **suelo ya hecho**.
   - **En mínimos** (a menos de 15 % de su mínimo de 12 meses): casi siempre marcan un mínimo algo más bajo, pero entre un 33 y un 40 % no bajaron más de 20 % adicional. Están **cerca del suelo**. Más castigo no da más seguridad: las de −95 % no rindieron mejor que las de −80 %.
3. En 2022, las que ya habían rebotado fueron las que más tarde **volvieron a caer 20 % o más** desde el precio del momento. Que el suelo esté hecho no impide otra caída fuerte en el camino.

## Probabilidad usada
**"Suelo hecho o a menos de 20 %":** que en los próximos 12 meses la moneda no rompa su mínimo de 12 meses, o no caiga más de 20 % desde el precio actual.

| Grupo | Prob. base | Evidencia (2022, momento análogo / todo el ciclo bajista; 2018) |
|---|---|---|
| Ya habría hecho suelo (rebotó) | **60 %** | 68 % / 63 %; 33 % en 2018 (muestra chica) |
| En mínimos, caída ≥ 90 % | 35 % | 33 % / 38 %; 67 % (n = 9) |
| En mínimos, caída 85–90 % | 30 % | 34 % / 25 %; 0 % (n = 3) |
| En mínimos, caída < 85 % (ETH, SOL, XRP, BNB…) | 35 % | 40 % / 22 %; 44 % (n = 9) |
| Intermedio | 35 % | 34 % / 34 %; 67 % (n = 12) |

Descuento por liquidez: −5 puntos si el volumen diario es menor a 3 M USD y −10 si es menor a 1 M. La base histórica no incluye las monedas que Binance deslistó, y las chicas son las que más mueren.

## Selección
**Top 50:** las 36 que ya habrían hecho suelo (de 50 a 60 %) y las 14 más líquidas en mínimos (ETH, SOL, XRP, BNB, DOGE, TRX, SUI, LTC, ADA, TAO, WLFI, TRUMP, MMT, WLD).
**Puestos 51 a 80:** el resto de las líquidas en mínimos (AVAX, ALGO, XLM, HBAR, FET, DOT, APT, TIA, RENDER, OP, LINK, BCH…), con 30–35 %.

Lectura práctica:
- **Las de 60 %** (ZEC, NEAR, PEPE, UNI, ENA, STRK, AAVE, INJ, ARB, QNT…) son las que con más probabilidad ya tocaron fondo, pero ya están 40–230 % arriba de ese fondo. Es posible otro retroceso fuerte sin perder el mínimo.
- **Las de 35 %** (ETH, SOL, XRP, BNB, DOGE…) son las que están en el precio más bajo, pero lo más probable es que marquen un mínimo algo más bajo. Conviene entrar escalonado y no todo de una vez.

## Qué invalida o mejora el escenario
- **Si BTC cierra una semana bajo 43.079 USD** (el mínimo del 5-dic), las probabilidades del grupo "en mínimos" bajan: en 2022, el último tramo de caída tras FTX hizo −25 % adicional.
- **Si BTC hace un mínimo más alto y recupera la media de 200 días**, en 2019 y 2023 eso marcó el comienzo del tramo alcista: subiría la probabilidad de todo el ranking.

## Limitaciones
- Solo hay dos ciclos de referencia y el de 2018 tiene pocas monedas con datos. Las probabilidades son aproximadas (±10 puntos).
- Hay sesgo de supervivencia: las monedas deslistadas no están en la base.
- Usa velas diarias cerradas de Binance spot. Las monedas que no cotizan en Binance (HYPE, XMR) no aparecen.
- No es una recomendación de inversión.
