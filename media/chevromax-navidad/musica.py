# "Jingle Bells" (J. Pierpont, 1857, dominio público) sintetizada: caja de música + bajo + cascabeles.
import numpy as np, wave, sys
SR = 48000; BPM = 112; B = 60 / BPM; DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 46
N = {'C4':261.63,'D4':293.66,'E4':329.63,'F4':349.23,'G4':392.0,'A4':440.0,'B4':493.88,'C5':523.25,'D5':587.33,'E5':659.25,'F5':698.46,'G5':783.99}
up = lambda n: N[n] * 2
L1 = [('E4',1),('E4',1),('E4',2),('E4',1),('E4',1),('E4',2),('E4',1),('G4',1),('C4',1.5),('D4',.5),('E4',4),('F4',1),('F4',1),('F4',1.5),('F4',.5),('F4',1),('E4',1),('E4',1),('E4',.5),('E4',.5)]
mel = L1 + [('E4',1),('D4',1),('D4',1),('E4',1),('D4',2),('G4',2)] + L1 + [('G4',1),('G4',1),('F4',1),('D4',1),('C4',4)]
bajo = ['C','C','C','C','F','C','G','G','C','C','C','C','F','C','G','C']
BN = {'C':65.41,'F':87.31,'G':98.0}
n = int(SR * DUR); out = np.zeros(n)
def nota(f, t0, d, amp, dec):
    i0 = int(t0 * SR); L = int(min(d + 1.2, DUR - t0) * SR)
    if L <= 0: return
    t = np.arange(L) / SR
    w = (np.sin(2*np.pi*f*t) + .45*np.sin(2*np.pi*2*f*t) + .25*np.sin(2*np.pi*3.01*f*t) + .12*np.sin(2*np.pi*4.2*f*t)) * np.exp(-dec*t)
    w *= np.minimum(1, t / 0.004)
    out[i0:i0+L] += amp * w[:len(out[i0:i0+L])]
largo = sum(d for _, d in mel) * B
t0 = 0.0
while t0 < DUR:
    t = t0
    for nn, d in mel:
        if t >= DUR: break
        nota(up(nn), t, d * B, .22, 3.2); t += d * B
    for k, r in enumerate(bajo):
        tb = t0 + k * 4 * B
        for beat in (0, 2):
            if tb + beat * B < DUR: nota(BN[r] * 2, tb + beat * B, B, .16, 2.0)
    t0 += largo
# cascabeles en corcheas
rng = np.random.default_rng(1); k = 0
while k * B / 2 < DUR:
    i0 = int(k * B / 2 * SR); L = int(0.09 * SR)
    ruido = rng.standard_normal(L); ruido = np.diff(np.concatenate([[0], ruido]))  # agudos
    amp = .05 if k % 2 else .08
    seg = out[i0:i0+L]; seg += amp * ruido[:len(seg)] * np.exp(-np.arange(len(seg)) / SR * 45)
    k += 1
out *= np.minimum(1, np.arange(n) / SR / 1.0) * np.minimum(1, (n - np.arange(n)) / SR / 1.5)
out /= np.abs(out).max() * 1.12
with wave.open('public/musica.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
print('ok', DUR)
