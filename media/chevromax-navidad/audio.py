# Mezcla voz propia (al frente) + efectos + ambiente según escenas.json -> public/voz.wav
import json, subprocess
e = json.load(open('escenas.json')); E = e['escenas']; VZ = 'crudo/voz-propia/'; SX = 'crudo/sfx/'
ins, flt, voces, fx, k, t = [], [], [], [], 0, 0.0
# Voz con fuerza: limpia graves, cuerpo, presencia, compresión fuerte y limitador.
CADENA = ('highpass=f=85,equalizer=f=180:t=q:w=1:g=2.5,equalizer=f=3200:t=q:w=1.2:g=4,equalizer=f=9000:t=q:w=1:g=2,'
          'acompressor=threshold=-26dB:ratio=5:attack=3:release=60:makeup=6dB,alimiter=limit=0.9,')
def add(path, at, vol, pre='', voz=False):
    global k
    ins.extend(['-i', path]); flt.append(f'[{k}:a]{pre}aresample=48000,aformat=channel_layouts=stereo,adelay={int(at*1000)}:all=1,volume={vol}[a{k}]')
    (voces if voz else fx).append(k); k += 1
for i, x in enumerate(E):
    add(VZ + x['voz'], t + x['vozEn'], 1.0, f"atrim=start={x['recorte']},asetpts=PTS-STARTPTS,{CADENA}", voz=True)
    if i: add(SX + 'whoosh.wav', max(0, t - 0.25), 0.22)
    if x['tipo'] == 'cuenta':
        for j in range(3): add(SX + 'tick.wav', t + j * x['seg'] / 3, 0.4)
    if x.get('flash') is not None: add(SX + 'chime.wav', t + x['flash'], 0.3)
    if x['tipo'] == 'regalo':
        b = t + x['explota']; add(SX + 'pop.wav', b, 0.45); add(SX + 'chime.wav', b + 0.05, 0.22); add(SX + 'whoosh.wav', b + 0.05, 0.25)
        if x.get('grande'): add(SX + 'boom.wav', b, 0.45)
    t += x['seg']
add(SX + 'bells.wav', 0, 0.3); add(SX + 'bells.wav', t - E[-1]['seg'] + 0.1, 0.22)
ins.extend(['-stream_loop', '-1', '-i', 'public/ambiente.wav']); flt.append(f'[{k}:a]atrim=0:{t},volume=0.07[a{k}]'); fx.append(k); k += 1
v = ''.join(f'[a{j}]' for j in voces) + f'amix=inputs={len(voces)}:normalize=0:duration=longest,loudnorm=I=-12:TP=-1.2,asplit=2[voz][sc]'
f = ''.join(f'[a{j}]' for j in fx) + f'amix=inputs={len(fx)}:normalize=0:duration=longest[fx0];[fx0][sc]sidechaincompress=threshold=0.03:ratio=8:attack=10:release=250[fx]'
mix = f'[voz][fx]amix=inputs=2:normalize=0:duration=longest,atrim=0:{t},loudnorm=I=-13:TP=-1:LRA=7,aresample=48000[out]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(flt) + ';' + v + ';' + f + ';' + mix, '-map', '[out]', '-ac', '2', 'public/voz.wav'], check=True)
print('ok', t)
