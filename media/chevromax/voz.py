"""Locución gratis con emoción + tiempos por palabra para subtítulos sincronizados.

Uso:
  python3 voz.py [guion.json]                 (usa "voz" del guion o de la marca; por defecto Tomás)
  python3 voz.py edge:es-AR-TomasNeural guion.json
  python3 voz.py grabada guion.json           (public/escena_01.wav, escena_02.wav... grabadas)
  python3 voz.py MODELO.onnx guion.json       (Piper, sin internet, robótica)

Emoción: dentro de "locucion" (o "texto") cada frase puede empezar con una etiqueta:
  [entusiasmo] [sorpresa] [misterio] [calma] [urgente] [complice] [serio] [normal]
  Ej.: "[misterio] Nadie te contó esto. [sorpresa] ¡Tu celular siente electricidad!"
Sin etiqueta se usa la "emocion" de la escena o la base de la voz (enérgica, estilo reel).

Deja public/voz.wav, public/palabras.json y actualiza "segundos" y "audio" del guion.
"""
import json, os, re, subprocess, sys, tempfile

VOZ_DEFECTO = 'edge:es-AR-TomasNeural'
# rate, pitch, volume. Base enérgica: los reels se hablan más rápido y arriba que una lectura.
EMOCIONES = {
    'normal':     ('+8%',  '+2Hz', '+0%'),
    'entusiasmo': ('+15%', '+10Hz', '+10%'),
    'sorpresa':   ('+10%', '+16Hz', '+12%'),
    'misterio':   ('-8%',  '-6Hz', '-8%'),
    'calma':      ('-4%',  '-2Hz', '-4%'),
    'urgente':    ('+22%', '+6Hz', '+12%'),
    'complice':   ('+2%',  '-2Hz', '-6%'),
    'serio':      ('+0%',  '-8Hz', '+0%'),
}
PAUSA_ESCENA, PAUSA_FRASE = 0.30, 0.12
ETIQ = re.compile(r'\[(\w+)\]')

args = sys.argv[1:]
ruta = next((a for a in args if a.endswith('.json')), 'guion.json')
g = json.load(open(ruta, encoding='utf-8'))
voz = next((a for a in args if not a.endswith('.json')), None) or g.get('voz') or VOZ_DEFECTO
os.makedirs('public', exist_ok=True)
tmp = tempfile.mkdtemp()


def ff(*a):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *a], check=True)


def dur(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p],
                       capture_output=True, text=True, check=True)
    return float(r.stdout)


def frases(texto, emocion_escena):
    """Corta el texto en frases, cada una con su emoción."""
    actual, out = emocion_escena, []
    for trozo in re.split(r'(\[\w+\])', texto):
        m = ETIQ.fullmatch(trozo.strip())
        if m:
            actual = m.group(1) if m.group(1) in EMOCIONES else actual
            continue
        for f in re.findall(r'[^.!?…]+[.!?…]*', trozo):
            if f.strip():
                out.append((f.strip(), actual))
    return out


def edge(frase, emocion, wav):
    import asyncio
    if os.environ.get('CA_BUNDLE'):  # solo detrás de un proxy con certificado propio; antes de importar edge_tts
        import certifi; certifi.where = lambda: os.environ['CA_BUNDLE']
    import edge_tts
    rate, pitch, vol = EMOCIONES[emocion]
    c = edge_tts.Communicate(frase, voz[5:], rate=rate, pitch=pitch, volume=vol, boundary='WordBoundary', proxy=os.environ.get('HTTPS_PROXY'))
    mp3, palabras = wav[:-4] + '.mp3', []

    async def run():
        with open(mp3, 'wb') as f:
            async for m in c.stream():
                if m['type'] == 'audio':
                    f.write(m['data'])
                elif m['type'] == 'WordBoundary':
                    palabras.append({'p': m['text'], 'i': m['offset'] / 1e7, 'f': (m['offset'] + m['duration']) / 1e7})
    asyncio.run(run())
    ff('-i', mp3, '-ar', '24000', '-ac', '1', wav)
    return palabras


def silencio(seg, wav):
    ff('-f', 'lavfi', '-t', str(seg), '-i', 'anullsrc=r=24000:cl=mono', wav)


partes, todas, t = [], [], 0.0
n = 0
for i, e in enumerate(g['escenas']):
    texto = e.get('locucion') or e['texto']
    inicio = t
    if voz == 'grabada' or voz.endswith('.onnx'):
        wav = os.path.join(tmp, f'{n:04d}.wav'); n += 1
        if voz == 'grabada':
            ff('-i', f'public/escena_{i + 1:02d}.wav', '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,'
               'areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse', '-ar', '24000', '-ac', '1', wav)
        else:
            subprocess.run([sys.executable, '-m', 'piper', '-m', voz, '-f', wav],
                           input=ETIQ.sub('', texto).encode(), check=True, capture_output=True)
        partes.append(wav); t += dur(wav)
    else:
        for frase, emo in frases(texto, e.get('emocion', 'normal')):
            wav = os.path.join(tmp, f'{n:04d}.wav'); n += 1
            for p in edge(frase, emo, wav):
                todas.append({'p': p['p'], 'i': round(t + p['i'], 3), 'f': round(t + p['f'], 3), 'escena': i})
            partes.append(wav); t += dur(wav)
            pausa = os.path.join(tmp, f'{n:04d}.wav'); n += 1
            silencio(PAUSA_FRASE, pausa); partes.append(pausa); t += PAUSA_FRASE
    pausa = os.path.join(tmp, f'{n:04d}.wav'); n += 1
    silencio(PAUSA_ESCENA, pausa); partes.append(pausa); t += PAUSA_ESCENA
    e['segundos'] = round(t - inicio, 3)

lista = os.path.join(tmp, 'lista.txt')
with open(lista, 'w') as f:
    f.writelines(f"file '{p}'\n" for p in partes)
crudo = os.path.join(tmp, 'crudo.wav')
ff('-f', 'concat', '-safe', '0', '-i', lista, crudo)
# Voz de locutor: limpia graves, presencia, compresión suave y volumen de redes (-14 LUFS).
ff('-i', crudo, '-af', 'highpass=f=80,equalizer=f=200:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=1.2:g=3,'
   'acompressor=threshold=-20dB:ratio=3:attack=5:release=80:makeup=2,loudnorm=I=-14:TP=-1.5:LRA=7',
   '-ar', '48000', 'public/voz.wav')
json.dump(todas, open('public/palabras.json', 'w', encoding='utf-8'), ensure_ascii=False)
g['audio'] = 'voz.wav'
g['palabras'] = todas
json.dump(g, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('Listo:', round(t, 2), 's,', len(g['escenas']), 'escenas,', len(todas), 'palabras con tiempo')
