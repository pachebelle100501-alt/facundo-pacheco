# Voz gratis

## Piper (local, sin cuenta, sin límite)
```
pip install piper-tts
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/claude/high/es_MX-claude-high.onnx
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/claude/high/es_MX-claude-high.onnx.json
```
Otras voces en español: carpeta `es/` de `rhasspy/piper-voices` (es_ES, es_AR, es_MX). Guardá el modelo fuera del proyecto (por ejemplo `~/voces/`) para reutilizarlo.

Probado: `voz.py` genera la locución por escena, agrega 0,35 s de pausa y deja el audio sincronizado con el video.

## Voz propia
Grabá en un lugar silencioso, una toma por escena. Limpiá silencios con:
`ffmpeg -i in.wav -af silenceremove=start_periods=1:start_threshold=-45dB out.wav`

## ElevenLabs (opcional)
Suena más natural. Plan gratuito con créditos limitados: generá el audio en su web, descargalo y ponelo en `public/`. Si la persona usa la API, la clave va en una variable de entorno, nunca en el repo, y solo con el permiso de "texto a voz".
