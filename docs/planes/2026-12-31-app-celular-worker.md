# App celular: optimizador + nodo de trabajo para Claude

Dispositivo: Poco F7 Pro (Snapdragon 8 Gen 3, 12-16 GB RAM, HyperOS/Android 15). APK propio, fuera de Play Store.

## Idea
El celular no recibe conexiones entrantes. Es un **nodo que consulta una cola** (solo salida), ejecuta trabajos y sube resultados.

```
Claude --(API, token)--> Cloudflare Worker + D1 (cola) + R2 (archivos)
                              ^ poll cada pocos seg / WorkManager
                         App Android (servicio en primer plano)
                              -> ejecuta trabajo -> sube resultado a R2
```

## Piezas
1. `apps/celular-worker/backend/` — Worker (Hono) + D1 (jobs) + R2 (entradas/salidas). Auth por token en secret.
2. `apps/celular-worker/android/` — Kotlin + Compose.
   - **Modo Trabajo**: servicio en primer plano, solo con cargador/Wi-Fi (configurable), temperatura/batería vigiladas.
   - Ejecutores v1: `video.render` / `video.transcode` (ffmpeg + codec por hardware MediaCodec/H.265), `image.process`, `file.zip`.
   - Ejecutores v2 vía Termux (`RUN_COMMAND`): Node/Python para build de sitios (Astro/Vite), scripts, Playwright no.
   - **Optimizador** (sin root): almacenamiento y duplicados, apps por uso/tamaño, limpiar caché propio, estado de batería/temperatura/RAM, modo ahorro por perfiles, accesos a ajustes ocultos de HyperOS.
3. CLI/skill para que Claude encole trabajos: `automatizaciones/celular-cola/`.

## Límites reales
- Sin root no se pueden "acelerar" otras apps ni liberar RAM de verdad; solo gestión y atajos.
- Celular < PC para renders largos (throttling térmico); sirve bien para clips cortos y transcodificación.
- Builds de sitios pesados: solo vía Termux, v2.

## Etapas
1. Backend de cola + token (probar con curl).
2. APK mínimo: login, Modo Trabajo, ejecutor ffmpeg. Compilar con GitHub Actions y publicar APK.
3. Optimizador.
4. Termux bridge (sitios web).
