"""Ranking semanal de altcoins cerca del suelo (datos diarios de Binance spot, pares USDT).
Uso: python3 actualizar.py [carpeta_cache]
Genera docs/suelo-altcoins-actual.csv y docs/suelo-altcoins-actual.md (resumen).
Probabilidad = proporcion historica (ciclos 2018 y 2022, momento analogo del mercado)
de monedas del mismo grupo que NO cayeron mas de 20% adicional en los 12 meses siguientes."""
import json, os, sys, time, urllib.request, concurrent.futures as cf, datetime as dt, csv
import numpy as np

API = 'https://data-api.binance.vision/api/v3/'
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp/suelo-altcoins-cache'
EXCLUIR = {'USDC','BUSD','TUSD','FDUSD','USDP','DAI','EUR','GBP','AEUR','PAXG','EURI','USDE','XUSD','BFUSD',
           'RLUSD','USD1','UST','WBTC','WBETH','BETH','BNSOL','BTC','XAUT','USDS','PYUSD','U','USD'}
VOL_MIN = 0.5e6          # volumen diario medio (30 d) en USDT
HIST_MIN = 365           # dias de historia minima
# Probabilidad calibrada por grupo (ver docs/suelo-altcoins-actual.md, seccion Metodo)
# "Suelo hecho o a menos de 20 %": en los 12 meses siguientes el precio no rompio su minimo de 12 meses
# o no cayo mas de 20 % desde el precio del momento. Calibrado en 2022 (momento analogo, n~1.000) y 2018.
PROB = {'Ya habria hecho suelo (reboto)': 0.60, 'En minimos, caida >=90%': 0.35, 'En minimos, caida 85-90%': 0.30,
        'En minimos, caida <85%': 0.35, 'Intermedio': 0.35}

def bajar(sym):
    f = f'{CACHE}/{sym}.json'
    datos = json.load(open(f)) if os.path.exists(f) else []
    inicio = datos[-1][0] if datos else 1514764800000   # 2018-01-01
    datos = datos[:-1] if datos else datos              # la ultima vela puede estar incompleta
    for _ in range(3):
        try:
            nuevos, st = [], inicio
            while True:
                d = json.load(urllib.request.urlopen(f'{API}klines?symbol={sym}&interval=1d&startTime={st}&limit=1000', timeout=30))
                nuevos += d
                if len(d) < 1000: break
                st = d[-1][0] + 86400000
            break
        except Exception:
            time.sleep(3)
    else:
        return
    datos += [[k[0], float(k[4]), float(k[7])] for k in nuevos]
    json.dump(datos, open(f, 'w'))

def main():
    os.makedirs(CACHE, exist_ok=True)
    info = json.load(urllib.request.urlopen(API + 'exchangeInfo?permissions=SPOT'))
    syms = [s['symbol'] for s in info['symbols'] if s['symbol'].isascii() and s['status'] == 'TRADING'
            and s['quoteAsset'] == 'USDT' and s['baseAsset'] not in EXCLUIR
            and not s['baseAsset'].endswith(('UP', 'DOWN', 'BULL', 'BEAR'))]
    with cf.ThreadPoolExecutor(10) as ex:
        list(ex.map(bajar, syms + ['BTCUSDT']))
    ahora = time.time() * 1000
    def serie(s):  # solo velas diarias cerradas
        k = np.array(json.load(open(f'{CACHE}/{s}.json')))
        return k[k[:, 0] + 86400000 <= ahora] if len(k) else k
    btc = serie('BTCUSDT')
    hoy = dt.datetime.fromtimestamp(btc[-1][0] / 1000, dt.UTC).date()
    fecha = lambda ms: str(dt.datetime.fromtimestamp(ms / 1000, dt.UTC).date())
    bc = btc[:, 1]; ipk = int(np.argmax(bc)); w = bc[-365:]
    mercado = dict(fecha=str(hoy), btc=bc[-1], pico=bc[ipk], fecha_pico=fecha(btc[ipk][0]),
                   caida=bc[-1] / bc[ipk] - 1, dias_pico=len(bc) - 1 - ipk, min365=w.min(),
                   fecha_min=fecha(btc[len(bc) - 365 + int(np.argmin(w))][0]))
    filas = []
    for s in syms:
        if not os.path.exists(f'{CACHE}/{s}.json'): continue
        k = serie(s)
        if len(k) < HIST_MIN or k[-1][0] < btc[-1][0] - 3 * 86400000: continue
        c, v = k[:, 1], k[:, 2]
        if v[-30:].mean() < VOL_MIN: continue
        x = c[-1]; ia = int(np.argmax(c)); w = c[-365:]; il = len(c) - 365 + int(np.argmin(w))
        dd = x / c[ia] - 1; dist = x / w.min() - 1; dias_min = len(c) - 1 - il
        ma200 = c[-200:].mean(); ma50 = c[-50:].mean()
        if dias_min >= 90 and dist >= 0.30: g = 'Ya habria hecho suelo (reboto)'
        elif dist <= 0.15 and dd <= -0.90: g = 'En minimos, caida >=90%'
        elif dist <= 0.15 and dd <= -0.85: g = 'En minimos, caida 85-90%'
        elif dist <= 0.15: g = 'En minimos, caida <85%'
        else: g = 'Intermedio'
        rs = (x / c[-91]) / (bc[-1] / bc[-91]) - 1
        volm = v[-30:].mean()
        # descuento por riesgo de deslistado (la base historica no incluye monedas muertas)
        pa = PROB[g] - (0.10 if volm < 1e6 else 0.05 if volm < 3e6 else 0)
        filas.append(dict(moneda=s[:-4], grupo=g, prob=round(pa, 2), prob_grupo=PROB[g], precio=x, caida_ath=dd, fecha_ath=fecha(k[ia][0]),
                          dias_desde_ath=len(c) - 1 - ia, sobre_min365=dist, fecha_min365=fecha(k[il][0]),
                          dias_desde_min=dias_min, vs_ma200=x / ma200 - 1, ma50_vs_ma200=ma50 / ma200 - 1,
                          rs_btc_90d=rs, volumen_30d_musd=v[-30:].mean() / 1e6))
    # orden: probabilidad ajustada, luego liquidez
    filas.sort(key=lambda r: (-r['prob'], -r['volumen_30d_musd']))
    for i, r in enumerate(filas, 1):
        r['puesto'] = i; r['top'] = 'top50' if i <= 50 else ('top80' if i <= 80 else '')
    out = f'{RAIZ}/docs/suelo-altcoins-actual.csv'
    cols = ['puesto','top','moneda','grupo','prob','prob_grupo','precio','caida_ath','fecha_ath','dias_desde_ath','sobre_min365',
            'fecha_min365','dias_desde_min','vs_ma200','ma50_vs_ma200','rs_btc_90d','volumen_30d_musd']
    with open(out, 'w', newline='') as fh:
        wr = csv.DictWriter(fh, fieldnames=cols); wr.writeheader()
        for r in filas:
            wr.writerow({c: (round(r[c], 4) if isinstance(r[c], float) else r[c]) for c in cols})
    json.dump(dict(mercado=mercado, n=len(filas)), open(f'{RAIZ}/docs/suelo-altcoins-mercado.json', 'w'), indent=1, default=float)
    informe(mercado, filas)
    app_datos(mercado, filas)
    print(json.dumps(mercado, default=float), len(filas), 'monedas ->', out)

def app_datos(m, filas):
    # Datos para la pestana Suelos de la app (apps/alertas-cripto). El precio se actualiza en vivo en la app.
    cols = ['moneda','grupo','prob','precio','ath','fecha_ath','min365','fecha_min365','vs_ma200','volumen_30d_musd']
    filas_app = []
    for r in filas:
        r = dict(r, ath=r['precio'] / (1 + r['caida_ath']), min365=r['precio'] / (1 + r['sobre_min365']))
        filas_app.append([float(f'{r[c]:.6g}') if isinstance(r[c], float) else r[c] for c in cols])
    datos = dict(actualizado=m['fecha'], mercado={k: (float(f'{v:.6g}') if isinstance(v, float) else v) for k, v in m.items()},
                 prob=PROB, cols=cols, filas=filas_app)
    with open(f'{RAIZ}/apps/alertas-cripto/suelos-data.js', 'w') as fh:
        fh.write('// Generado por automatizaciones/suelo-altcoins/actualizar.py. No editar a mano.\n')
        fh.write('window.SUELOS=' + json.dumps(datos, ensure_ascii=False, separators=(',', ':'), default=float) + ';\n')

def informe(m, filas):
    pc = lambda x: f'{x*100:+.0f} %'
    L = [f"# Altcoins cerca del suelo: actualizacion {m['fecha']}", '',
         f"**BTC:** {m['btc']:,.0f} USD, {m['caida']*100:.0f} % desde el pico de {m['pico']:,.0f} ({m['fecha_pico']}), "
         f"{m['dias_pico']} dias despues. Minimo de 12 meses: {m['min365']:,.0f} ({m['fecha_min']}).", '',
         f"Universo: {len(filas)} altcoins de Binance (par USDT, mas de 1 anio cotizando, volumen medio de 30 dias de al menos 0,5 M USD).", '',
         '**Probabilidad** = chance de que la moneda ya haya hecho su suelo o este a menos de 20 % de hacerlo, '
         'en los proximos 12 meses. Esta calibrada con lo que paso en los ciclos 2018 y 2022 y descontada por baja liquidez. '
         'El metodo esta en `docs/suelo-altcoins-2026.md`.', '',
         '| # | Moneda | Prob. | Grupo | Caida desde ATH | Sobre min. 12 m | Min. 12 m | vs MA200 | Vol. 30 d (M USD) |',
         '|---|---|---|---|---|---|---|---|---|']
    for r in filas[:80]:
        if r['puesto'] == 51: L.append('| | **51-80** | | | | | | | |')
        L.append(f"| {r['puesto']} | {r['moneda']} | {r['prob']*100:.0f} % | {r['grupo']} | {pc(r['caida_ath'])} | "
                 f"{pc(r['sobre_min365'])} | {r['fecha_min365']} | {pc(r['vs_ma200'])} | {r['volumen_30d_musd']:.1f} |")
    open(f'{RAIZ}/docs/suelo-altcoins-actual.md', 'w').write('\n'.join(L) + '\n')

if __name__ == '__main__':
    main()
