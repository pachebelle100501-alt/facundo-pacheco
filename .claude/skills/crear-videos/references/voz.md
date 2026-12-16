# Voz gratis

Orden recomendado: edge-tts con Tomás (natural, predeterminada) → voz grabada por la persona → Piper (sin internet).

## Emoción
edge-tts gratis no acepta estilos de emoción directos, así que `voz.py` los arma frase por frase cambiando ritmo, tono y volumen:

| Etiqueta | Ritmo | Tono | Volumen | Para |
|---|---|---|---|---|
| normal (base) | +8% | +2Hz | 0 | narración enérgica |
| entusiasmo | +15% | +10Hz | +10% | revelaciones, remates |
| sorpresa | +10% | +16Hz | +12% | ganchos, datos increíbles |
| misterio | -8% | -6Hz | -8% | antes de revelar |
| calma | -4% | -2Hz | -4% | explicaciones |
| urgente | +22% | +6Hz | +12% | llamado a la acción |
| complice | +2% | -2Hz | -6% | hablarle de vos a vos |
| serio | 0 | -8Hz | 0 | datos duros |

Ajustá los valores en `EMOCIONES` dentro de `voz.py` si una marca necesita otra personalidad. El audio final se ecualiza (presencia, compresión) y se normaliza a -14 LUFS, el volumen de Instagram y YouTube.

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
