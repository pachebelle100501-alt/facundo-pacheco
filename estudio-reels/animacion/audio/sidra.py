"""«Vendí sidra que no tenía»: música original + efectos sintetizados + voz de Facundo -> mezcla.wav (-14 LUFS).
Todo se genera acá (numpy), sin muestras de terceros: cero copyright.
Uso: python3 audio/mezcla.py   (desde estudio-reels/animacion)
"""
import subprocess, numpy as np, pyloudnorm as pyln, scipy.io.wavfile as wf
from scipy.signal import butter, sosfilt

SR, FPS, TOTAL = 48000, 30, 700
N = int(TOTAL / FPS * SR)
rng = np.random.default_rng(7)
t_ = lambda d: np.arange(int(d * SR)) / SR
fr = lambda f: f / FPS  # cuadro -> segundos

def lp(x, fc): return sosfilt(butter(2, fc, "low", fs=SR, output="sos"), x)
def hp(x, fc): return sosfilt(butter(2, fc, "high", fs=SR, output="sos"), x)
def bp(x, a, b): return sosfilt(butter(2, [a, b], "band", fs=SR, output="sos"), x)
def put(buf, x, t, g=1.0):
    i = int(t * SR); j = min(len(buf), i + len(x))
    if i < len(buf): buf[i:j] += g * x[: j - i]

# ---------------- instrumentos ----------------
def pluck(f, dur=1.6, bright=0.5):
    """cuerda pulsada (Karplus-Strong): guitarra criolla suave"""
    n, p = int(dur * SR), max(2, int(SR / f))
    buf = rng.uniform(-1, 1, p) * 0.5
    buf = lp(np.concatenate([buf, np.zeros(p)]), 1500 + 4000 * bright)[:p]
    out = np.zeros(n); d = 0.996
    for i in range(n):
        v = buf[i % p]; out[i] = v
        buf[i % p] = d * 0.5 * (v + buf[(i + 1) % p])
    return out * np.exp(-t_(dur) * 1.2)

def bass(f, dur=0.9):
    t = t_(dur); return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 3.5) * np.minimum(1, t * 200)

def shaker(dur=0.09):
    return hp(rng.normal(0, 1, int(dur * SR)), 5000) * np.exp(-t_(dur) * 45)

def kick():
    t = t_(0.25); return np.sin(2 * np.pi * (50 + 70 * np.exp(-t * 30)) * t) * np.exp(-t * 14)

NOTE = lambda n: 440 * 2 ** ((n - 69) / 12)

# ---------------- música (chacarera-pop tranquila, 100 bpm) ----------------
music = np.zeros(N)
beat = 60 / 112
prog = [(48, [55, 60, 64]), (55, [55, 59, 62]), (57, [57, 60, 64]), (53, [53, 57, 60])]  # C G Am F (festivo)
cache = {}
def P(n, bright=0.5):
    k = (n, bright)
    if k not in cache: cache[k] = pluck(NOTE(n), 1.6, bright)
    return cache[k]
bar = 0; t = 0.0
while t < TOTAL / FPS:
    root, ch = prog[bar % 4]
    for b in range(4):
        tb = t + b * beat
        put(music, bass(NOTE(root - 12)), tb, 0.55 if b in (0, 2) else 0.0)
        # rasguido arpegiado
        for k, n in enumerate(ch + [ch[0] + 12]):
            put(music, P(n + 12, 0.45), tb + k * 0.018 + (beat / 2 if b % 2 else 0), 0.18)
        put(music, shaker(), tb, 0.12); put(music, shaker(), tb + beat / 2, 0.07)
        if b in (0, 2): put(music, kick(), tb, 0.35)
    bar += 1; t += 4 * beat
# la música corta en «Con…» (cuadro 300) y vuelve más brillante en «Alitienda» (332)
env = np.ones(N); tt = np.arange(N) / SR
env[(tt > fr(199)) & (tt < fr(262))] = 0.35
env[(tt > fr(262)) & (tt < fr(290))] = 0.08
env *= np.clip((fr(TOTAL) - tt) / 0.6, 0, 1)  # cierre
music *= env
music = lp(music, 7000)

# ---------------- efectos (cada pico en su cuadro) ----------------
sfx = np.zeros(N)
def clack():  # cajón de la caja que se abre
    t = t_(0.35); x = bp(rng.normal(0, 1, len(t)), 800, 4000) * np.exp(-t * 40)
    return x + 0.6 * np.sin(2 * np.pi * 180 * t) * np.exp(-t * 18)
def thump():  # golpe grave en «cuarenta»
    t = t_(0.6); return np.sin(2 * np.pi * (45 + 40 * np.exp(-t * 12)) * t) * np.exp(-t * 6)
def bills():  # billetes que se cuentan
    out = np.zeros(int(1.6 * SR))
    for k in range(8): put(out, bp(rng.normal(0, 1, int(0.06 * SR)), 2000, 8000) * np.exp(-t_(0.06) * 60), k * 0.19)
    return out
def page():
    t = t_(0.5); return bp(rng.normal(0, 1, len(t)), 1500, 7000) * np.sin(np.pi * t / 0.5) ** 2 * 0.6
def whoosh(d=0.6):
    t = t_(d); x = rng.normal(0, 1, len(t)); return bp(x, 300, 2500) * np.sin(np.pi * t / d) ** 2
def tension():
    t = t_(1.6); return (np.sin(2 * np.pi * 55 * t) + 0.5 * np.sin(2 * np.pi * 58 * t)) * np.minimum(1, t * 3) * np.exp(-t * 1.2)
def beep():
    t = t_(0.16); return np.sin(2 * np.pi * 2400 * t) * np.minimum(1, t * 400) * np.exp(-t * 6)
def ding():
    t = t_(1.2); return sum(np.sin(2 * np.pi * f * t) * a for f, a in [(1318, 1), (2637, 0.4), (3951, 0.15)]) * np.exp(-t * 3.5)
def rolldown():  # persiana metálica que baja
    t = t_(2.0); x = bp(rng.normal(0, 1, len(t)), 400, 3000) * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 14 * t)))
    return x * np.minimum(1, t * 4) * np.minimum(1, (2.0 - t) * 3)

def pop():  # estallido de fuego artificial: golpe grave + chispas
    t = t_(1.2); return np.sin(2 * np.pi * 60 * t) * np.exp(-t * 9) * 0.8 + hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 3) * 0.25 * (rng.random(len(t)) < 0.08)
def buzz():  # «agotado»
    t = t_(0.35); return np.sign(np.sin(2 * np.pi * 140 * t)) * 0.3 * np.exp(-t * 4)
put(sfx, beep(), fr(60), 0.7)                       # entra el pedido
put(sfx, ding(), fr(139), 0.6); put(sfx, bills(), fr(142), 0.4); put(sfx, clack(), fr(139), 0.5)
put(sfx, whoosh(0.5), fr(160) - 0.2, 0.5); put(sfx, thump(), fr(199), 0.9)
put(sfx, whoosh(), fr(212) - 0.3, 0.5); put(sfx, thump(), fr(235), 0.8); put(sfx, tension(), fr(214), 0.6)
put(sfx, whoosh(), fr(262) - 0.3, 0.5); put(sfx, beep(), fr(272), 0.6)
put(sfx, buzz(), fr(447), 0.7)
put(sfx, ding(), fr(571), 0.6)
put(sfx, whoosh(0.8), fr(605) - 0.4, 0.5); put(sfx, rolldown(), fr(615), 0.35)
for k in (620, 640, 662, 680): put(sfx, pop(), fr(k), 0.8)

# ---------------- voz ----------------
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "public/sidra/voz.m4a", "-ac", "1", "-ar", str(SR), "out/voz48.wav"], check=True)
_, v = wf.read("out/voz48.wav"); v = v.astype(np.float64) / 32768
voice = np.zeros(N); voice[: min(N, len(v))] = v[:N]

# ---------------- mezcla: voz al frente, música -19 dB, efectos -15 dB, final -14 LUFS ----------------
meter = pyln.Meter(SR)
def norm(x, lufs): return x * 10 ** ((lufs - meter.integrated_loudness(x)) / 20)
voice = norm(voice, -16); music = norm(music, -16 - 19); sfx = norm(sfx, -16 - 15)
mix = voice + music + sfx
mix = norm(mix, -14)
peak = np.max(np.abs(mix))
if peak > 0.89: mix = np.tanh(mix / 0.89) * 0.89  # limitador suave (~-1 dBTP)
print("LUFS final:", round(meter.integrated_loudness(mix), 1), "pico:", round(20 * np.log10(np.max(np.abs(mix))), 1), "dBFS")
st = np.stack([mix, mix], 1)
wf.write("out/mezcla-sidra.wav", SR, (st * 32767).astype(np.int16))
