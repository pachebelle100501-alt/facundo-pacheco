"""Genera la locución gratis con Piper (local) y ajusta la duración de cada escena.

Uso: python3 voz.py MODELO.onnx [guion.json]
Cada escena usa "locucion" si existe; si no, "texto". Deja public/voz.wav y
actualiza "segundos" y "audio" en el guion.
"""
import json, subprocess, sys, wave, tempfile, os

modelo = sys.argv[1]
ruta = sys.argv[2] if len(sys.argv) > 2 else 'guion.json'
g = json.load(open(ruta, encoding='utf-8'))
PAUSA = 0.35
os.makedirs('public', exist_ok=True)
tmp = tempfile.mkdtemp()
partes = []
for i, e in enumerate(g['escenas']):
    frase = e.get('locucion') or e['texto']
    wav = os.path.join(tmp, f'{i:03d}.wav')
    subprocess.run([sys.executable, '-m', 'piper', '-m', modelo, '-f', wav], input=frase.encode(), check=True, capture_output=True)
    with wave.open(wav) as w:
        dur = w.getnframes() / w.getframerate()
    e['segundos'] = round(dur + PAUSA, 2)
    partes.append(wav)
lista = os.path.join(tmp, 'lista.txt')
filtro = f'apad=pad_dur={PAUSA}'
# cada parte con su pausa al final, luego se concatenan
pads = []
for p in partes:
    q = p.replace('.wav', '_p.wav')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', p, '-af', filtro, q], check=True)
    pads.append(q)
with open(lista, 'w') as f:
    for q in pads:
        f.write(f"file '{q}'\n")
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, 'public/voz.wav'], check=True)
g['audio'] = 'voz.wav'
json.dump(g, open(ruta, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('Listo:', sum(e['segundos'] for e in g['escenas']), 's en', len(partes), 'escenas')
