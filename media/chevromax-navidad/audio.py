# Mezcla por etapas -> public/voz.wav
# 1) voz limpia (crudo/voz-limpia, ya sin ruido) con EQ y compresión  2) efectos + música navideña  3) la música baja sola cuando hablás
import json, subprocess, sys, os
ARCH = sys.argv[1] if len(sys.argv) > 1 else 'escenas.json'
e = json.load(open(ARCH)); E = e['escenas']; VZ = 'crudo/voz-limpia/'; SX = 'crudo/sfx/'; TMP = 'crudo/'
T = round(sum(x['seg'] for x in E), 3)
CADENA = ('equalizer=f=180:t=q:w=1:g=2,equalizer=f=3200:t=q:w=1.2:g=3.5,equalizer=f=9000:t=q:w=1:g=1.5,'
          'acompressor=threshold=-24dB:ratio=4:attack=3:release=60:makeup=5dB,alimiter=limit=0.9')

def mezclar(pistas, salida, extra=''):
    ins, flt = [], []
    for k, (path, at, vol, pre) in enumerate(pistas):
        ins += ['-i', path]
        flt.append(f'[{k}:a]{pre}aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay={int(at*1000)}:all=1,volume={vol},apad=whole_dur={T}[a{k}]')
    mix = ''.join(f'[a{k}]' for k in range(len(pistas))) + f'amix=inputs={len(pistas)}:normalize=0:duration=longest,atrim=0:{T}{extra}[o]'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(flt) + ';' + mix, '-map', '[o]', salida], check=True)

voces, fx, t = [], [], 0.0
for i, x in enumerate(E):
    R = x.get('recorte', 0)
    voces.append((VZ + x['voz'], t + x['vozEn'], 1.0, (f'atrim=start={R},asetpts=PTS-STARTPTS,' if R else '') + CADENA + ','))
    if i: fx.append((SX + 'whoosh.wav', max(0, t - 0.25), 0.2, ''))
    if x.get('flash') is not None: fx.append((SX + 'chime.wav', t + x['flash'], 0.3, ''))
    if x['tipo'] == 'regalo':
        b = t + x['explota']
        fx += [(SX + 'pop.wav', b, 0.45, ''), (SX + 'chime.wav', b + 0.05, 0.22, ''), (SX + 'whoosh.wav', b + 0.05, 0.22, '')]
        if x.get('grande'): fx.append((SX + 'boom.wav', b, 0.45, ''))
    t += x['seg']
fx.append((SX + 'bells.wav', 0, 0.25, ''))
M = e.get('musicaDesde', 0)
if not os.path.exists(TMP + 'musica_loop.wav'):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '1', '-i', 'public/musica.wav', TMP + 'musica_loop.wav'], check=True)
fx.append((TMP + 'musica_loop.wav', 0, 0.32, f'atrim=start={M},asetpts=PTS-STARTPTS,' if M else ''))

mezclar(voces, TMP + 'bus_voz.wav', ',loudnorm=I=-13:TP=-1.5')
mezclar(fx, TMP + 'bus_fx.wav')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', TMP + 'bus_voz.wav', '-i', TMP + 'bus_fx.wav', '-filter_complex',
    '[0:a]asplit=2[v][sc];[1:a][sc]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=300[f];'
    f'[v][f]amix=inputs=2:normalize=0:duration=first,atrim=0:{T},loudnorm=I=-13:TP=-1:LRA=7,aresample=48000[o]',
    '-map', '[o]', '-ac', '2', 'public/' + (e['voz'] or 'voz.wav')], check=True)
print('ok', T)
