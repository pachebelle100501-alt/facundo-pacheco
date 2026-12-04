"""Pasa datos históricos por la MISMA lógica del bot para verificarla.
Uso: python simular.py velas_1h.json [AAAA-MM-DD]
velas_1h.json = lista de [timestamp_ms, maximo, minimo, cierre] (velas de 1 hora de BTCUSDT).
"""
import json, sys, datetime as dt
from estrategia import Config, Estado, decidir, aplicar, rsi

datos = json.load(open(sys.argv[1]))
desde = dt.datetime.fromisoformat(sys.argv[2] if len(sys.argv) > 2 else "2020-01-01").replace(tzinfo=dt.timezone.utc)
cfg = Config(**json.load(open("config.example.json"))["estrategia"]) if len(sys.argv) < 4 else Config()
est = Estado(capital=1000.0)
diarios, ma = [], None
cierres4h = []
pico, caida_max = 1000.0, 0.0
for t, hi, lo, c in datos:
    fecha = dt.datetime.fromtimestamp(t / 1000, dt.timezone.utc)
    if fecha.hour == 0:
        diarios.append(c); ma = sum(diarios[-200:]) / 200 if len(diarios) >= 200 else None
    if fecha.hour % 4 == 0:
        cierres4h.append(c); cierres4h = cierres4h[-200:]
    if fecha < desde:
        continue
    # orden intrabar: primero el mínimo, después el máximo
    for p in (lo, hi):
        for acc in decidir(cfg, est, p, ma, rsi(cierres4h)):
            aplicar(cfg, est, acc, p)
    valor = est.capital + (est.cantidad * (c - est.promedio) if est.en_ciclo else 0)
    pico = max(pico, valor); caida_max = max(caida_max, 1 - valor / pico)
    if est.detenido:
        break
años = (datos[-1][0] / 1000 - desde.timestamp()) / 31557600
final = est.capital + (est.cantidad * (datos[-1][3] - est.promedio) if est.en_ciclo else 0)
print(f"Desde {desde.date()}: $1000 -> ${final:,.0f} | anual {((final/1000)**(1/años)-1)*100:.1f}% | "
      f"caída máx {caida_max*100:.0f}% | ciclos {len(est.historial)} | stops {sum(h['motivo']=='stop' for h in est.historial)}")
