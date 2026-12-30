---
name: probador-celular
description: Prueba una web o app web en varios celulares simulados y reporta errores con capturas. Usar cuando pidan probar, revisar o testear una página o app en celular, o antes de publicar una.
---
# Probador de celular

1. Correr `node automatizaciones/probador-celular/probar.mjs <carpeta o dirección>` desde la raíz del repo. Por defecto usa 2 celulares; `--celulares todos` solo antes de publicar o si lo piden.
2. Leer solo la salida del comando. No abrir `informe.html` (trae las fotos adentro y es enorme).
3. Mirar como máximo 2 o 3 capturas, las de errores de gravedad alta, para confirmar que son reales. Los 404 de `/api/` en una carpeta local no son errores.
4. Responder con los errores confirmados, del más grave al más leve, y adjuntar `informe.html`. Arreglar solo si lo piden; después volver a correr con los mismos celulares.

Opciones y límites: `automatizaciones/probador-celular/README.md`.
