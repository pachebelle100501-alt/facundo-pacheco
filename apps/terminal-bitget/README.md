# Terminal Bitget: cambios

Mejoras de la terminal publicada en Vercel (proyecto `terminal-bitget`). **Este repo es público, así que acá no está el código completo**: solo los módulos nuevos y `parche.mjs`, que los conecta con el código que ya está en Vercel.

El gráfico, los dibujos, las alertas y el buscador son los de [`../grafico-comun`](../grafico-comun), iguales en la app de alertas.

- `publico/riesgo.js`: MMR de la cuenta = `mmr / effEquity` de `/api/v3/account/assets`.
- `api/moneda.js` (ficha) y `api/puestos.js` (top 250 para el buscador): CoinGecko y, si falla, CoinPaprika. `COINGECKO_DEMO_KEY` es opcional. La app de alertas también las usa.
- `pruebas/`: `node --test pruebas/logica.test.mjs`.

## Publicar
Base: archivos `src/` del deploy `dpl_UWLenc2djfoZ58t1oUGhTRexSsMx`, citados por su SHA-1 (el `uid`). Encima van los dos archivos de `api/`, `package.json` y `vercel.json`. El `npm run build` baja `apps/` de GitHub en un commit fijo y corre `parche.mjs`. Si un texto no coincide, la publicación se corta.

Las fechas de desbloqueo de tokens no están: no hay fuente gratis (la de DefiLlama es paga). La ficha muestra cuánto falta liberar, titulares y enlaces.
