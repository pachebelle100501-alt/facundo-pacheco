# Ranking semanal de altcoins cerca del suelo

`python3 actualizar.py [carpeta_cache]`

- Descarga las velas diarias de Binance spot (pares USDT) desde 2018. Usa un cache incremental, por defecto `/tmp/suelo-altcoins-cache`.
- Clasifica cada altcoin en un grupo y le asigna la probabilidad calibrada (ver `docs/suelo-altcoins-2026.md`).
- Escribe `docs/suelo-altcoins-actual.csv`, `docs/suelo-altcoins-actual.md` (top 80) y `docs/suelo-altcoins-mercado.json`.
- Frecuencia recomendada: **semanal**, después del cierre del domingo (UTC).
- Sin claves ni secretos: usa la API pública `data-api.binance.vision`.

## Resumen diario y semanal (`resumen.py`)
`python3 resumen.py diario|semanal` → `apps/alertas-cripto/resumen-<tipo>.json` (pestaña Resumen).
- BTC y ETH: variación, rango, tendencia (medias 50/200), RSI, mínimo de 12 meses.
- Top 80 del ranking: amplitud, mayores subas y bajas, monedas del top 50 que perdieron o están cerca de su mínimo.
- "Qué se espera": rango ±1 ATR, tendencia, RSI y niveles. El campo `nota` lo escribe la tarea programada (si el día no cambió, se conserva).
- Semanal: además, entradas y salidas del top 50 contra el ranking del último commit (correr después de `actualizar.py` y antes del commit).
- Diario: tarea programada todos los días después del cierre de las 21 hs. Semanal: en la tarea del domingo.
