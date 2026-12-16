"""Genera la locución gratis y ajusta la duración de cada escena.

Uso:
  python3 voz.py edge:es-AR-TomasNeural [guion.json] [--velocidad +5%]   (natural, necesita internet)
  python3 voz.py MODELO.onnx [guion.json]                               (Piper, local, más robótica)
  python3 voz.py grabada [guion.json]   (usa public/escena_01.wav, escena_02.wav... grabadas por la persona)

Cada escena usa "locucion" si existe; si no, "texto". Deja public/voz.wav y
actualiza "segundos" y "audio" en el guion.
"""
import json, os, subprocess, sys, tempfile

args = [a for a in sys.argv[1:]]
velocidad = '+0%'
if '--velocidad' in args:
    i = args.index('--velocidad'); velocidad = args[i + 1]; del args[i:i + 2]
voz = args[0]
ruta = args[1] if len(args) > 1 else 'guion.json'
g = json.load(open(ruta, encoding='utf-8'))
PAUSA = 0.35
os.makedirs('public', exist_ok=True)
tmp = tempfile.mkdtemp()


def ff(*a):
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *a], check=True)


def duracion(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p],
                       capture_output=True, text=True, check=True)
    return float(r.stdout)


def edge(frase, salida, nombre):
    import asyncio
    if os.environ.get('CA_BUNDLE'):  # solo detrás de un proxy con certificado propio; antes de importar edge_tts
        import certifi; certifi.where = lambda: os.environ['CA_BUNDLE']
    import edge_tts
    mp3 = salida.replace('.wav', '.mp3')
    asyncio.run(edge_tts.Communicate(frase, nombre, rate=velocidad).save(mp3))
    ff('-i', mp3, '-ar', '24000', '-ac', '1', salida)


partes = []
for i, e in enumerate(g['escenas']):
    frase = e.get('locucion') or e['texto']
    wav = os.path.join(tmp, f'{i:03d}.wav')
    if voz.startswith('edge:'):
        edge(frase, wav, voz[5:])
    elif voz == 'grabada':
        origen = f'public/escena_{i + 1:02d}.wav'
        # recorta silencios al inicio y al final de la toma
        ff('-i', origen, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,'
           'silenceremove=start_periods=1:start_threshold=-45dB,areverse', '-ar', '24000', '-ac', '1', wav)
    else:
        subprocess.run([sys.executable, '-m', 'piper', '-m', voz, '-f', wav],
                       input=frase.encode(), check=True, capture_output=True)
    con_pausa = wav.replace('.wav', '_p.wav')
    ff('-i', wav, '-af', f'apad=pad_dur={PAUSA}', '-ar', '24000', '-ac', '1', con_pausa)
    e['segundos'] = round(duracion(con_pausa), 2)
    partes.append(con_pausa)

lista = os.path.join(tmp, 'lista.txt')
with open(lista, 'w') as f:
    f.writelines(f"file '{p}'\n" for p in partes)
ff('-f', 'concat', '-safe', '0', '-i', lista, 'public/voz.wav')
g['audio'] = 'voz.wav'
json.dump(g, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('Listo:', round(sum(e['segundos'] for e in g['escenas']), 2), 's en', len(partes), 'escenas')
