# Voz gratis

Orden recomendado: edge-tts (natural) → voz grabada por la persona → Piper (sin internet).

## edge-tts (voces neuronales de Microsoft Edge, gratis, sin cuenta)
`pip install edge-tts`. Necesita internet. Es un servicio no oficial: si deja de funcionar, pasá a la voz grabada o a Piper.

Voces en español probadas:
- `es-AR-TomasNeural` (hombre, Argentina)
- `es-AR-ElenaNeural` (mujer, Argentina)
- `es-MX-JorgeNeural` (hombre, México)

Para ver todas: `edge-tts --list-voices | grep es-`. Para ajustar el ritmo: `--velocidad +5%` o `-10%`.
Detrás de un proxy con certificado propio, definí `CA_BUNDLE=/ruta/al/certificado.crt` antes de correr `voz.py`.

## Voz grabada por la persona
- Un archivo por escena: `public/escena_01.wav`, `escena_02.wav`… (mp3 o m4a también sirven si se renombran a .wav después de convertir con ffmpeg).
- Grabar con el celular en un lugar silencioso, a un palmo del micrófono. Leer la `locucion` de cada escena.
- `python3 voz.py grabada guion.json` recorta los silencios del principio y del final y sincroniza.

## Piper (local, sin internet, más robótica)
```
pip install piper-tts
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/claude/high/es_MX-claude-high.onnx
curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/claude/high/es_MX-claude-high.onnx.json
```
Uso: `python3 voz.py es_MX-claude-high.onnx guion.json`.

## ElevenLabs (opcional, el más natural)
Plan gratuito con créditos limitados: generá el audio en su web, descargalo por escena y usá el modo `grabada`. Si se usa la API, la clave va en una variable de entorno, nunca en el repo.

## Descartado
Kokoro (no se pudo instalar con Python 3.13). Clonación de voz local (XTTS, F5-TTS): necesita una placa de video potente.
