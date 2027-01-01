"""Bot DCA con filtro de tendencia para Binance Futuros (USDⓈ-M) vía ccxt.

Modos (config.json -> "modo"):
  demo     : no envía órdenes, simula con precios reales (por defecto).
  testnet  : envía órdenes a la testnet de Binance Futuros (plata ficticia).
  real     : envía órdenes reales. Usar solo después de probar demo/testnet.

Claves: variables de entorno BINANCE_API_KEY y BINANCE_API_SECRET (nunca en el repo).
La API key debe tener SOLO permiso de lectura + futuros. Nunca de retiro.
"""
import json, os, time, logging, sys
from dataclasses import asdict
import ccxt
from estrategia import Config, Estado, decidir, aplicar, rsi

AQUI = os.path.dirname(os.path.abspath(__file__))
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s",
                    handlers=[logging.FileHandler(os.path.join(AQUI, "bot.log")), logging.StreamHandler()])
log = logging.info


def cargar_config():
    with open(os.path.join(AQUI, "config.json")) as f:
        c = json.load(f)
    return c, Config(**c.get("estrategia", {}))


def conectar(c):
    ex = ccxt.binanceusdm({
        "apiKey": os.getenv("BINANCE_API_KEY", ""),
        "secret": os.getenv("BINANCE_API_SECRET", ""),
        "enableRateLimit": True,
    })
    if c["modo"] == "testnet":
        ex.set_sandbox_mode(True)
    if c["modo"] in ("testnet", "real"):
        ex.set_leverage(int(c["estrategia"].get("apalancamiento", 2)), c["simbolo"])
        try:
            ex.set_margin_mode("isolated", c["simbolo"])
        except Exception as e:  # ya estaba en aislado
            log(f"margen: {e}")
    return ex


def ruta_estado():
    return os.path.join(AQUI, "estado.json")


def leer_estado(capital):
    p = ruta_estado()
    if os.path.exists(p):
        with open(p) as f:
            return Estado(**json.load(f))
    return Estado(capital=capital)


def guardar_estado(est):
    with open(ruta_estado(), "w") as f:
        json.dump(asdict(est), f, indent=2)


def indicadores(ex, simbolo):
    diarias = ex.fetch_ohlcv(simbolo, "1d", limit=201)
    cierres_d = [x[4] for x in diarias[:-1]]  # sin la vela en curso
    ma200 = sum(cierres_d[-200:]) / 200 if len(cierres_d) >= 200 else None
    h4 = ex.fetch_ohlcv(simbolo, "4h", limit=200)
    return ma200, rsi([x[4] for x in h4[:-1]])


def ejecutar(ex, c, accion, est):
    simbolo, modo = c["simbolo"], c["modo"]
    if modo == "demo":
        return None
    if accion[0] in ("abrir", "comprar"):
        q = float(ex.amount_to_precision(simbolo, accion[1]))
        o = ex.create_order(simbolo, "market", "buy", q)
        return o.get("filled") or q
    if accion[0] == "cerrar":
        q = float(ex.amount_to_precision(simbolo, est.cantidad))
        ex.create_order(simbolo, "market", "sell", q, params={"reduceOnly": True})
        return q


def main():
    c, cfg = cargar_config()
    if c["modo"] == "real" and "--confirmo-real" not in sys.argv:
        sys.exit("Modo real: volvé a correr con --confirmo-real después de probar en demo y testnet.")
    ex = conectar(c)
    est = leer_estado(c["capital"])
    log(f"Inicio modo={c['modo']} simbolo={c['simbolo']} capital={est.capital:.2f}")
    ultimo_ind = 0
    ma200 = r = None
    while True:
        try:
            if time.time() - ultimo_ind > 900:  # indicadores cada 15 min
                ma200, r = indicadores(ex, c["simbolo"]); ultimo_ind = time.time()
            precio = ex.fetch_ticker(c["simbolo"])["last"]
            for acc in decidir(cfg, est, precio, ma200, r):
                q = ejecutar(ex, c, acc, est)
                aplicar(cfg, est, acc, precio, q)
                log(f"{acc[0]} {acc[1] if acc[0]!='cerrar' else ''} @ {precio:.1f} | prom {est.promedio:.1f} "
                    f"| ordenes {est.llenadas} | capital {est.capital:.2f}")
                guardar_estado(est)
            if est.detenido:
                log("Bot detenido por stop de cuenta. Revisar antes de reiniciar (borrar estado.json)."); break
        except Exception as e:
            log(f"error: {e}")
        time.sleep(c.get("intervalo_seg", 60))


if __name__ == "__main__":
    main()
