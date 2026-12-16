# Mezcla voz propia + efectos + ambiente según escenas.json -> public/voz.wav
import json, subprocess
e = json.load(open('escenas.json')); E = e['escenas']; VZ = 'crudo/voz-propia/'; SX = 'crudo/sfx/'
ins, flt, k, t = [], [], 0, 0.0
def add(path, at, vol, pre=''):
    global k
    ins.extend(['-i', path]); flt.append(f'[{k}:a]{pre}aresample=48000,adelay={int(at*1000)}:all=1,volume={vol}[a{k}]'); k += 1
for i, x in enumerate(E):
    add(VZ + x['voz'], t + x['vozEn'], 1.0, f"atrim=start={x['recorte']},asetpts=PTS-STARTPTS,highpass=f=90,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,")
    if i: add(SX + 'whoosh.wav', max(0, t - 0.25), 0.3)
    if x['tipo'] == 'cuenta':
        for j in range(3): add(SX + 'tick.wav', t + j * x['seg'] / 3, 0.6)
    if x.get('flash') is not None: add(SX + 'chime.wav', t + x['flash'], 0.45)
    if x['tipo'] == 'regalo':
        b = t + x['explota']; add(SX + 'pop.wav', b, 0.6); add(SX + 'chime.wav', b + 0.05, 0.35)
        if x.get('grande'): add(SX + 'boom.wav', b, 0.6)
    t += x['seg']
add(SX + 'bells.wav', 0, 0.45); add(SX + 'bells.wav', t - E[-1]['seg'] + 0.1, 0.35)
ins.extend(['-stream_loop', '-1', '-i', 'public/ambiente.wav']); flt.append(f'[{k}:a]atrim=0:{t},volume=0.18[a{k}]'); k += 1
mix = ''.join(f'[a{j}]' for j in range(k)) + f'amix=inputs={k}:normalize=0:duration=longest,atrim=0:{t},loudnorm=I=-14:TP=-1.5,aresample=48000[out]'
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(flt) + ';' + mix, '-map', '[out]', '-ac', '2', 'public/voz.wav'], check=True)
print('ok', t)
