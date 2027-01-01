# Bot cripto DCA con filtro de tendencia

Bot para Binance Futuros (USDⓈ-M) que compra BTC en escalera cuando cae y vende con +5% sobre el promedio. Solo arranca ciclos nuevos si BTC está sobre su media de 200 días.

> No es asesoramiento financiero. Puede perder plata. Probar primero en modo `demo` y `testnet`.

## Estrategia (config por defecto)

| Parámetro | Valor |
|---|---|
| Apalancamiento | 2x, margen aislado |
| Compras | orden inicial + extras a -3%, -6,6%, -10,9%, -16,1%, -22,3%, -29,8%, -38,7%, -49,5%, -62,4%, -77,9% |
| Tamaños | cada compra ×1,3 la anterior; entre todas usan el 100% del capital |
| Salida | +5% sobre el precio promedio, después reinicia reinvirtiendo |
| Filtro | solo abre ciclo nuevo con precio > media de 200 días |
| Stop de emergencia | si la pérdida abierta llega al 60% del capital, cierra y se detiene |
| RSI | opcional (`rsi_maximo`), apagado: en las pruebas no mejoró de forma estable |

## Resultados con datos históricos (velas de 1 h, BTCUSDT, $1.000)

Verificado con `simular.py`, que usa exactamente la misma lógica del bot:

| Desde | Resultado | Anual | Caída máx | Stops |
|---|---|---|---|---|
| ene 2020 | $2.720 | 15,5% | 37% | 0 |
| nov 2021 (pico) | $1.306 | 5,4% | 37% | 0 |
| ene 2024 | $1.016 | 0,6% | 37% | 0 |

No incluye funding de futuros. **El objetivo de 5–10% mensual no se alcanzó con ninguna estrategia probada** (DCA, grid, RSI; más de 25.000 configuraciones). Lo realista es 0–15% anual con caídas de hasta ~40%.

## Cómo usarlo

1. Python 3.10+ y `pip install -r requirements.txt`.
2. `cp config.example.json config.json` y ajustar `capital`.
3. Crear la API key en Binance: permisos **lectura + futuros**, **sin retiros**, restringida por IP.
4. Exportar las claves (nunca en el repo):
   ```bash
   export BINANCE_API_KEY=...
   export BINANCE_API_SECRET=...
   ```
5. Correr en orden:
   - `"modo": "demo"` → `python bot.py` (no manda órdenes, simula con precios reales).
   - `"modo": "testnet"` → claves de https://testnet.binancefuture.com (plata ficticia).
   - `"modo": "real"` → `python bot.py --confirmo-real`.

El bot guarda su estado en `estado.json` (se puede reiniciar sin perder el ciclo) y el registro en `bot.log`. Tiene que quedar corriendo (PC prendida o un VPS). Binance bloquea IPs de EE. UU.

## Verificar la lógica

```bash
python simular.py velas_1h.json 2020-01-01
```
`velas_1h.json`: lista de `[timestamp_ms, maximo, minimo, cierre]` de BTCUSDT 1 h (se puede bajar de `https://data-api.binance.vision/api/v3/klines`).
