# Plan: que los gráficos carguen siempre y sacar lo viejo

- **Rama:** `claude/project-thread-nt8cni`
- **Estado:** en revisión

## Objetivo
Que los gráficos de las dos apps no queden vacíos y retirar lo que ya fue reemplazado.

## Pasos
- [x] 1. Pedidos a Bitget con reintentos, límite de espera y prioridad para lo que se está mirando.
- [x] 2. El gráfico reintenta solo, con botón, y al volver internet o la pantalla.
- [x] 3. En la terminal, leer la sesión guardada no interrumpe el gráfico que se está abriendo.
- [x] 4. App de alertas: fuera las órdenes simuladas y el interruptor de movimiento brusco, que el servidor ya no manda.
- [ ] 5. Vista previa, OK de Facundo y publicar.

## Cómo verificar
- `node --test` en cada carpeta `pruebas`; las de `verde` y `pasarela` corren completas al publicar.
