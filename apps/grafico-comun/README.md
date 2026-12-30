# Gráfico compartido

El mismo gráfico para la terminal de Bitget y la terminal de la app de alertas. Un cambio acá llega a las dos al volver a publicarlas.

- `publico/vista-grafico.js`: pantalla completa (contrato, tiempos, dibujos editables, indicadores, historial, ficha).
- `publico/avisos.js`: alertas puestas en el gráfico. Suenan con la app abierta; con todo cerrado avisa solo la app de alertas.
- `publico/contratos.js` y `publico/sectores.js`: buscador con filtros. Los sectores se arman a mano en `sectores.js`; el top 100 sale de `/api/puestos`.
- `publico/historia.js`: velas por tramos. Las semanales se arman con diarias, porque la API v3 de Bitget no las da.
- `publico/niveles.js`: BOS, CHoCH, Fair Value Gap, zonas de rebote, máximos y mínimos, POC y liquidaciones estimadas. Solo cuentas y el dibujo de la capa. Cada uno se prende y se apaga; el botón Niveles oculta todo.
- `publico/ficha.js`, `ui.js`, `comun.css`.
- `parche-comun.mjs`: cambios sobre `mercado.js` y `grafico.js`, que solo están en Vercel.
- `pruebas/`: `node --test pruebas/comun.test.mjs`.
