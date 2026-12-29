# Terminal Bitget: cambios

Mejoras de la terminal publicada en Vercel (proyecto `terminal-bitget`). **Este repo es público, así que acá no está el código completo**: solo los módulos nuevos y `parche.mjs`, que los conecta con el código que ya está en Vercel.

- `publico/historia.js`: velas por tramos. Las semanales se arman con diarias, porque la API v3 de Bitget no las da.
- `publico/riesgo.js`: MMR de la cuenta = `mmr / effEquity` de `/api/v3/account/assets`.
- `publico/ficha.js` y `api/moneda.js`: ficha de la moneda. CoinGecko, si falla CoinPaprika, y Google Noticias. `COINGECKO_DEMO_KEY` es opcional.
- `pruebas/`: `node --test pruebas/logica.test.mjs`.

## Publicar
Base: archivos `src/` del deploy `dpl_UWLenc2djfoZ58t1oUGhTRexSsMx`, citados por su SHA-1 (el `uid`). Encima van `api/moneda.js`, `package.json` y `vercel.json`. El `npm run build` baja esta carpeta de GitHub en un commit fijo y corre `parche.mjs`. Si un texto no coincide, la publicación se corta.

Las fechas de desbloqueo de tokens no están: no hay fuente gratis (la de DefiLlama es paga). La ficha muestra cuánto falta liberar, titulares y enlaces.
