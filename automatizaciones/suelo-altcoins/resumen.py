"""Resumen de mercado para la pestaña Resumen de alertas-cripto.
Uso: python3 resumen.py diario|semanal
Lee apps/alertas-cripto/suelos-data.json (top 80 del ranking) y velas cerradas de Binance spot.
Escribe apps/alertas-cripto/resumen-<tipo>.json. El campo "nota" lo completa la tarea programada."""
import json, os, sys, time, subprocess, urllib.request, concurrent.futures as cf, datetime as dt
import numpy as np

API = 'https://data-api.binance.vision/api/v3/'
RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
APP = os.path.join(RAIZ, 'apps', 'alertas-cripto')
TIPO = sys.argv[1] if len(sys.argv) > 1 else 'diario'
assert TIPO in ('diario', 'semanal')
SEM = TIPO == 'semanal'
N = 7 if SEM else 1                      # velas diarias por periodo


def velas(sym, interval='1d', limit=400):
    for i in range(3):
        try:
            k = json.load(urllib.request.urlopen(f'{API}klines?symbol={sym}&interval={interval}&limit={limit}', timeout=30))
            ms = 86400000 if interval == '1d' else 7 * 86400000
            k = [x for x in k if x[0] + ms <= time.time() * 1000]          # solo velas cerradas
            return np.array([[x[0], float(x[1]), float(x[2]), float(x[3]), float(x[4]), float(x[7])] for x in k])
        except Exception:
            time.sleep(2 + i * 3)
    return None


def rsi(c, n=14):
    d = np.diff(c)
    up, dn = np.where(d > 0, d, 0.0), np.where(d < 0, -d, 0.0)
    au, ad = up[:n].mean(), dn[:n].mean()
    for u, w in zip(up[n:], dn[n:]):
        au, ad = (au * (n - 1) + u) / n, (ad * (n - 1) + w) / n
    return 100.0 if ad == 0 else 100 - 100 / (1 + au / ad)


def atr(k, n=14):
    h, l, c = k[:, 2], k[:, 3], k[:, 4]
    tr = np.maximum(h[1:] - l[1:], np.maximum(abs(h[1:] - c[:-1]), abs(l[1:] - c[:-1])))
    a = tr[:n].mean()
    for t in tr[n:]:
        a = (a * (n - 1) + t) / n
    return a


r = lambda x, d=4: float(f'{x:.{d}g}')
fecha = lambda ms: str(dt.datetime.fromtimestamp(ms / 1000, dt.UTC).date())


def ficha(sym):
    k = velas(sym + 'USDT')
    c = k[:, 4]
    p = k[-N:]                                            # velas del periodo
    ma50, ma200 = c[-50:].mean(), c[-200:].mean()
    a = atr(k) if not SEM else atr(velas(sym + 'USDT', '1w', 60))
    rs = rsi(c) if not SEM else rsi(velas(sym + 'USDT', '1w', 120)[:, 4])
    prev = c[-N - 1]
    sesgo = ('alcista' if c[-1] > ma50 > ma200 else 'bajista' if c[-1] < ma50 < ma200 else 'neutral')
    return dict(precio=r(c[-1], 6), var=round(float(c[-1] / prev - 1), 4), alto=r(p[:, 2].max(), 6), bajo=r(p[:, 3].min(), 6),
                rsi=round(float(rs), 1), ma50=r(ma50, 6), ma200=r(ma200, 6), atr=r(a, 4), sesgo=sesgo,
                max_ref=r(k[-N * 2 - 6:, 2].max() if not SEM else k[-30:, 2].max(), 6),
                min_ref=r(k[-N * 2 - 6:, 3].min() if not SEM else k[-30:, 3].min(), 6),
                min365=r(c[-365:].min(), 6), fecha=fecha(k[-1][0]))


def var_periodo(sym):
    k = velas(sym + 'USDT', limit=N + 2)
    if k is None or len(k) < N + 1:
        return None
    return sym, k[-1][4] / k[-N - 1][4] - 1, k[-1][4], fecha(k[-1][0])


ar = lambda x: f'{x:,.0f}'.replace(',', '.')


def puntos(m, b):
    """Qué se espera: reglas simples sobre tendencia, RSI, volatilidad y niveles."""
    per = 'la semana que viene' if SEM else 'mañana'
    lo, hi = b['precio'] - b['atr'], b['precio'] + b['atr']
    out = [f"Rango típico para {per}: {ar(lo)} – {ar(hi)} (±1 ATR{' semanal' if SEM else ''})."]
    out.append({'alcista': 'Tendencia alcista: precio sobre la media de 50 y la de 50 sobre la de 200.',
                'bajista': 'Tendencia bajista: precio debajo de la media de 50 y la de 50 debajo de la de 200.',
                'neutral': 'Tendencia mixta: las medias de 50 y 200 no marcan dirección clara.'}[b['sesgo']])
    if b['rsi'] < 30:
        out.append(f"RSI {str(b['rsi']).replace('.', ',')}: sobreventa. Suelen venir rebotes técnicos, no siempre el giro.")
    elif b['rsi'] > 70:
        out.append(f"RSI {str(b['rsi']).replace('.', ',')}: sobrecompra. Más riesgo de corrección.")
    else:
        out.append(f"RSI {str(b['rsi']).replace('.', ',')}: zona neutral.")
    out.append(f"Niveles a mirar: resistencia {ar(b['max_ref'])}, soporte {ar(b['min_ref'])}, "
               f"mínimo de 12 meses {ar(b['min365'])}.")
    if b['precio'] < b['min365'] * 1.05:
        out.append('BTC está a menos de 5 % de su mínimo de 12 meses: si lo pierde, las altcoins suelen acompañar.')
    am = m['amplitud']
    if am['suben'] >= am['n'] * 0.7:
        out.append('Amplitud fuerte: la mayoría del top 80 subió. Buen apoyo si BTC sostiene.')
    elif am['bajan'] >= am['n'] * 0.7:
        out.append('Amplitud débil: la mayoría del top 80 bajó. Prudencia con las altcoins.')
    return out


def ranking_previo():
    try:
        s = subprocess.run(['git', '-C', RAIZ, 'show', 'HEAD:apps/alertas-cripto/suelos-data.json'],
                           capture_output=True, text=True, check=True).stdout
        return json.loads(s)
    except Exception:
        return None


def main():
    sd = json.load(open(os.path.join(APP, 'suelos-data.json')))
    i = {c: k for k, c in enumerate(sd['cols'])}
    filas = sd['filas'][:80]
    with cf.ThreadPoolExecutor(8) as ex:
        btc, eth = ex.map(ficha, ['BTC', 'ETH'])
        vs = [v for v in ex.map(var_periodo, [f[i['moneda']] for f in filas]) if v]
    vs = [v for v in vs if v[3] == btc['fecha']]
    vd = {v[0]: v for v in vs}
    cambios = sorted(vs, key=lambda v: v[1])
    amp = dict(n=len(vs), suben=int(sum(v[1] > 0 for v in vs)), bajan=int(sum(v[1] < 0 for v in vs)),
               mediana=round(float(np.median([v[1] for v in vs])), 4) if vs else 0)
    perdieron, cerca = [], []
    for k, f in enumerate(filas[:50]):
        m, mn = f[i['moneda']], f[i['min365']]
        if m not in vd:
            continue
        d = vd[m][2] / mn - 1
        item = dict(m=m, precio=r(vd[m][2], 6), min=mn, dist=round(float(d), 4), puesto=k + 1)
        if d < 0:
            perdieron.append(item)
        elif d < 0.05:
            cerca.append(item)
    out = dict(tipo=TIPO, fecha=btc['fecha'], generado=dt.datetime.now(dt.UTC).isoformat(timespec='minutes'),
               btc=btc, eth=eth, amplitud=amp,
               suben=[dict(m=v[0], var=round(float(v[1]), 4)) for v in cambios[::-1][:5]],
               bajan=[dict(m=v[0], var=round(float(v[1]), 4)) for v in cambios[:5]],
               suelos=dict(perdieron=perdieron, cerca=sorted(cerca, key=lambda x: x['dist'])),
               ranking_actualizado=sd['actualizado'], nota='')
    out['espera'] = puntos(out, btc)
    if SEM:
        prev = ranking_previo()
        if prev and prev.get('actualizado') != sd['actualizado']:
            j = {c: k for k, c in enumerate(prev['cols'])}
            a = {f[i['moneda']] for f in sd['filas'][:50]}
            b = {f[j['moneda']] for f in prev['filas'][:50]}
            out['ranking'] = dict(previo=prev['actualizado'], entraron=sorted(a - b), salieron=sorted(b - a))
    dest = os.path.join(APP, f'resumen-{TIPO}.json')
    try:
        viejo = json.load(open(dest))
    except Exception:
        viejo = {}
    if viejo.get('fecha') == out['fecha'] and viejo.get('nota'):
        out['nota'] = viejo['nota']                       # no pisar la nota del mismo día
    json.dump(out, open(dest, 'w'), ensure_ascii=False, indent=1)
    print(dest, out['fecha'], 'BTC', btc['precio'], f"{btc['var']:+.2%}", 'amplitud', amp,
          'perdieron', [x['m'] for x in perdieron])


if __name__ == '__main__':
    main()
