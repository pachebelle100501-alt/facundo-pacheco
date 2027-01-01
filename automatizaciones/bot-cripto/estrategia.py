"""Lógica pura de la estrategia (sin conexión al exchange), para poder testearla.

DCA/martingala long con filtro de tendencia:
- Abre un ciclo solo si el precio está sobre la media de 200 días (y, opcional, RSI bajo).
- Compra extra cada vez que cae: primera a -3%, distancias ×1,2, tamaños ×1,3.
- Cierra todo al +5% sobre el precio promedio.
- Stop de emergencia: si la pérdida abierta supera `stop_cuenta` del capital, cierra y se detiene.
"""
from dataclasses import dataclass, field, asdict


@dataclass
class Config:
    apalancamiento: float = 2.0
    primera_caida: float = 0.03      # primera compra extra a -3%
    escala_distancia: float = 1.2    # cada distancia es ×1,2 la anterior
    escala_volumen: float = 1.3      # cada compra es ×1,3 la anterior
    caida_maxima: float = 0.80       # no poner compras más abajo de -80%
    toma_ganancia: float = 0.05      # +5% sobre el promedio
    usar_filtro_ma200: bool = True
    rsi_maximo: float | None = None  # ej. 40 = solo abrir si RSI(14, 4h) <= 40. None = sin filtro
    stop_cuenta: float = 0.60        # cierra si pierde 60% del capital del ciclo (protege de liquidación en 2x)
    comision: float = 0.0005


def escalera(cfg: Config):
    """Devuelve [(caída desde entrada, fracción del capital)] para orden inicial + extras."""
    niveles, d = [0.0], cfg.primera_caida
    while niveles[-1] + d <= cfg.caida_maxima + 1e-9:
        niveles.append(niveles[-1] + d)
        d *= cfg.escala_distancia
    pesos = [cfg.escala_volumen ** i for i in range(len(niveles))]
    tot = sum(pesos)
    return [(n, p / tot) for n, p in zip(niveles, pesos)]


@dataclass
class Estado:
    capital: float                     # USDT asignados al bot (se reinvierte)
    en_ciclo: bool = False
    entrada: float = 0.0
    capital_ciclo: float = 0.0
    llenadas: int = 0
    cantidad: float = 0.0              # BTC en posición
    costo: float = 0.0                 # USDT nocionales pagados
    detenido: bool = False
    historial: list = field(default_factory=list)

    @property
    def promedio(self):
        return self.costo / self.cantidad if self.cantidad else 0.0

    def to_dict(self):
        return asdict(self)


def decidir(cfg: Config, est: Estado, precio: float, ma200: float | None, rsi: float | None):
    """Devuelve lista de acciones: ('comprar', cantidad_btc) / ('cerrar', motivo)."""
    if est.detenido:
        return []
    acciones = []
    esc = escalera(cfg)
    if not est.en_ciclo:
        if cfg.usar_filtro_ma200 and (ma200 is None or precio < ma200):
            return []
        if cfg.rsi_maximo is not None and (rsi is None or rsi > cfg.rsi_maximo):
            return []
        nocional = est.capital * esc[0][1] * cfg.apalancamiento
        return [("abrir", nocional / precio)]
    # compras extra
    while est.llenadas < len(esc) and precio <= est.entrada * (1 - esc[est.llenadas][0]):
        nocional = est.capital_ciclo * esc[est.llenadas][1] * cfg.apalancamiento
        acciones.append(("comprar", nocional / precio))
        est.llenadas += 1  # se marca acá para no repetir; aplicar() suma cantidad/costo
    if acciones:
        return acciones
    perdida = est.cantidad * (est.promedio - precio)
    if perdida >= est.capital_ciclo * cfg.stop_cuenta:
        return [("cerrar", "stop")]
    if precio >= est.promedio * (1 + cfg.toma_ganancia):
        return [("cerrar", "ganancia")]
    return []


def aplicar(cfg: Config, est: Estado, accion, precio: float, cantidad_real: float | None = None):
    tipo = accion[0]
    if tipo == "abrir":
        q = cantidad_real or accion[1]
        est.en_ciclo, est.entrada, est.capital_ciclo, est.llenadas = True, precio, est.capital, 1
        est.cantidad, est.costo = q, q * precio
        est.capital -= q * precio * cfg.comision
    elif tipo == "comprar":
        q = cantidad_real or accion[1]
        est.cantidad += q
        est.costo += q * precio
        est.capital -= q * precio * cfg.comision
    elif tipo == "cerrar":
        pnl = est.cantidad * (precio - est.promedio) - est.cantidad * precio * cfg.comision
        est.capital += pnl
        est.historial.append({"motivo": accion[1], "pnl": round(pnl, 2), "capital": round(est.capital, 2)})
        est.en_ciclo, est.cantidad, est.costo, est.llenadas = False, 0.0, 0.0, 0
        if accion[1] == "stop":
            est.detenido = True


def rsi(cierres, n=14):
    if len(cierres) <= n:
        return None
    g = l = 0.0
    for i in range(1, len(cierres)):
        d = cierres[i] - cierres[i - 1]
        up, dn = max(d, 0), max(-d, 0)
        if i <= n:
            g += up / n; l += dn / n
        else:
            g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n
    return 100.0 if l == 0 else 100 - 100 / (1 + g / l)
