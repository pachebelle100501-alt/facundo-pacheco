# Gestión de operaciones (enero 2027)

1. **Medir** (`apps/alertas-cripto/medicion/`): qué salida y qué filtro se sostienen en 90 días.
2. **Registro**: `grafico-comun/publico/registro.js` dibuja entradas y salidas, y resume aciertos por moneda. Alertas le pasa las señales (`historial.js`, `deMoneda`) y la terminal, las operaciones de la cuenta (`mis-operaciones.js`).
3. **Salida automática de Trading Latino**: la terminal cierra lo abierto desde esa señal cuando sale el modelo (`latino-regla.js`, `sw.js`). Viene apagada.
4. **Fuerza de la señal** de Trading Latino: según lo medido.
5. Después: abrir desde alertas con una sola confirmación.

Publicar cada paso necesita el OK de Facundo.
