# Blood en proyectos nuevos

[Blood](https://github.com/anomalyco/blood) es un lenguaje de programación, no un plugin. Versión probada: **0.0.28** (31/12/2026), pre-alpha.

## Cuándo usarlo
- **Sí:** proyectos nuevos propios donde un corte no perjudica a un cliente: herramientas, comandos, APIs internas, prototipos.
- **No:** proyectos que ya existen; sitios de clientes, pagos o datos personales en producción (sin compatibilidad entre versiones y con criptografía propia sin auditar); apps de celular; flujos n8n; temas de Shopify.
- Si dudás, usar las herramientas web habituales y decirlo en una línea.

## Empezar (nube, Linux; unos 6 segundos)
```sh
curl -fsSL https://blood-lang.org/install.sh -o /tmp/blood.sh && sh /tmp/blood.sh --version 0.0.28
export PATH="$HOME/.blood/bin:$PATH"
```
Sin `--version` el instalador falla en la nube: no puede consultar la última versión.
En la PC (Windows) es experimental y necesita Visual Studio Build Tools, así que se programa en la nube.

## Gastar poco
1. Partir de `ejemplo-api/` (API con SQLite y prueba) en vez de leer la documentación.
2. No leer la guía completa: `blood map --sig 'http.*'`, `blood show <símbolo>`, `blood pkg search <tema>`.
3. Ciclo: editar, `blood check`, `blood test`; al final `blood lint` y `blood build`.
4. Si traba tres veces seguidas en lo mismo, pasar a JavaScript y avisar.

## Trampas encontradas
- `blood pkg add` pide permisos y no cambia nada: hay que copiar las líneas `Dep` y `Grant`. Un paquete que ya es `Dep` directo no lleva `Grant`, aunque la herramienta lo sugiera.
- Un error de otro paquete (`sql.Error`) no se puede devolver desde la API: usar un `struct` propio con `impl http.Status`.
- En `http.call` el tercer argumento son los encabezados y el cuarto el cuerpo, siempre por posición. Si se confunden, compila igual y la prueba puede pasar por el motivo equivocado.

## Publicar
- `blood build` da un ejecutable para un servidor propio, con HTTPS adelante (Caddy, nginx o Cloudflare).
- Ese ejecutable no sirve en Cloudflare Workers. Para eso existe [`blood-web`](https://github.com/anomalyco/blood-web), que sus autores marcan como experimental y piden no depender de él. No lo probamos.

## Medición
La misma API (alta y listado de consultas, con SQLite y una prueba), hecha una vez en cada lenguaje:

| | Blood | JavaScript (Node 22) |
|---|---|---|
| Código sin la prueba ni la configuración | ~1.900 caracteres | 1.507 caracteres |
| Intentos hasta compilar o andar | 3 | 1 |
| Primera prueba | 18 s | 0,1 s |
| Revisión tras cambiar una línea | 0,07 s | no aplica |
| Resultado ante los mismos 8 pedidos | mismos códigos | mismos códigos |

Es una sola tarea chica: orienta, no demuestra.
