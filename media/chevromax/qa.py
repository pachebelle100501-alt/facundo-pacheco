"""Control de calidad: un video no se entrega ni se publica si no pasa.

Uso: python3 qa.py out/video.mp4 [guion.json]
Revisa formato vertical, duración, audio, volumen, cuadros negros y textos vacíos.
Sale con código 1 si algo falla.
"""
import json, re, subprocess, sys

video = sys.argv[1]
ruta = sys.argv[2] if len(sys.argv) > 2 else 'guion.json'
fallas, avisos = [], []


def probe(*a):
    return subprocess.run(['ffprobe', '-v', 'error', *a, video], capture_output=True, text=True).stdout.strip()


v = probe('-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0')
if not v:
    sys.exit('FALLA: no se puede leer el video')
w, h = map(int, v.split(',')[:2])
d = float(probe('-show_entries', 'format=duration', '-of', 'csv=p=0'))
a = probe('-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0')
if (w, h) != (1080, 1920): avisos.append(f'resolución {w}x{h} (Reels/Shorts usan 1080x1920)')
if d < 3: fallas.append(f'dura {d:.1f}s, muy corto')
if d > 90: fallas.append(f'dura {d:.1f}s: Reels acepta hasta 90s para alcance; Shorts hasta 180s')
if not a: fallas.append('no tiene audio')
else:
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', video, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
    m = re.findall(r'I:\s+(-?[\d.]+) LUFS', r)
    if m and not -17 <= float(m[-1]) <= -11: avisos.append(f'volumen {m[-1]} LUFS (ideal -14)')
r = subprocess.run(['ffmpeg', '-hide_banner', '-i', video, '-vf', 'blackdetect=d=0.5:pix_th=0.05', '-an', '-f', 'null', '-'], capture_output=True, text=True).stderr
if 'black_start' in r: fallas.append('tiene tramos negros de más de 0,5 s')
try:
    g = json.load(open(ruta, encoding='utf-8'))
    for i, e in enumerate(g['escenas'], 1):
        if not e.get('texto', '').strip(): fallas.append(f'escena {i} sin texto')
        if len(e.get('texto', '')) > 70: avisos.append(f'escena {i}: texto de {len(e["texto"])} caracteres, puede no entrar en pantalla')
except FileNotFoundError:
    avisos.append('sin guion para revisar textos')
for x in avisos: print('AVISO:', x)
for x in fallas: print('FALLA:', x)
print('OK' if not fallas else 'NO PASA', f'— {w}x{h}, {d:.1f}s')
sys.exit(1 if fallas else 0)
