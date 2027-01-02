# Gráfico compartido

El mismo gráfico para la terminal de Bitget y la terminal de la app de alertas. Un cambio acá llega a las dos al volver a publicarlas.

- `publico/vista-grafico.js`: pantalla completa (contrato, tiempos, dibujos editables, indicadores, historial, ficha).
- `publico/avisos.js`: alertas puestas en el gráfico. Suenan con la app abierta; con todo cerrado avisa solo la app de alertas.
- `publico/contratos.js` y `publico/sectores.js`: buscador con filtros. Los sectores se arman a mano en `sectores.js`; el top 100 sale de `/api/puestos`.
- `publico/historia.js`: velas por tramos. Las semanales se arman con diarias, porque la API v3 de Bitget no las da.
- `publico/niveles.js`: BOS, CHoCH, Fair Value Gap, zonas de rebote, máximos y mínimos, POC y liquidaciones estimadas. Solo cuentas y el dibujo de la capa. Cada uno se prende y se apaga; el botón Niveles oculta todo. POC y liquidaciones van con línea más marcada y su precio; el resto, sin precio.
- `publico/ote.js`: zonas OTE de 4 h y 1 día, la misma cuenta que «Mis monedas» (si cambia una, cambiar la otra).
- Los textos sobre las velas no se dibujan sueltos: van a `op` con prioridad y `grafico.js` pone solo los que entran sin pisar a otro (dibujos, OTE, niveles, BOS/CHoCH, FVG).
- El gráfico se pinta solo si cambió algo a la vista; quien cambie datos de la capa tiene que volver a llamar a `ponerCapa()`.
- `publico/mosaico.js`: los otros gráficos cuando se miran 2, 3 o 4 a la vez. Solo muestran; se dibuja y se opera en el principal. Con 1000 px o más de ancho la orden va al costado (`comun.css`).
- `publico/ficha.js`, `ui.js`, `comun.css`.
- `parche-comun.mjs`: cambios sobre `mercado.js` y `grafico.js`, que solo están en Vercel.
- `pruebas/`: `node --test pruebas/comun.test.mjs`.
