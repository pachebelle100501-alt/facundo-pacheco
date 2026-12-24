#!/usr/bin/env python3
"""Contenido diario de Alitienda sin tokens: elige la pieza del día, dibuja las placas y las programa en Buffer.

  python3 redes.py calendario --desde 2027-01-01 --dias 365    lista qué sale cada día
  python3 redes.py placas --desde 2027-01-01 --dias 7 --salida DIR   dibuja sin publicar
  python3 redes.py publicar --dias 3               ensayo contra Buffer, no programa nada
  python3 redes.py publicar --dias 3 --publicar    programa de verdad

Publicar necesita la variable de entorno BUFFER_API_KEY.
"""
import argparse, base64, datetime as dt, html, json, os, pathlib, shutil, subprocess, sys, tempfile, time
import urllib.error, urllib.request

AQUI = pathlib.Path(__file__).resolve().parent
CUENTA = "alitienda.com.ar"        # único nombre de Instagram donde se puede publicar
PAGINA_FB = "alitienda"            # la página de Facebook tiene que contener este texto
HORA_UTC = 22                      # 19:00 de Argentina
DIAS = ["consejo", "dolor", "rubro", "consejo", "pregunta", "funcion", "frase"]   # lunes a domingo
EPOCA = dt.date(2026, 12, 28)      # un lunes: desde acá se cuenta la rotación
TAGS = {
    "consejo": "#comercio #almacen #kiosco #emprendedoresargentinos #alitienda",
    "dolor": "#comerciantes #stock #almacen #kiosco #alitienda",
    "rubro": "#comerciodebarrio #negociolocal #pymeargentina #alitienda",
    "pregunta": "#comerciantes #comerciodebarrio #kiosco #almacen #alitienda",
    "funcion": "#gestioncomercial #stock #tiendaonline #pymeargentina #alitienda",
    "frase": "#comerciodebarrio #comerciantes #pymeargentina #alitienda",
    "fecha": "#comerciodebarrio #comerciantes #argentina #alitienda",
}
CTA = [
    "Probá la demo gratis, sin registrarte: alitienda.com.ar",
    "Mirá cómo quedaría tu negocio: alitienda.com.ar",
    "Entrá a alitienda.com.ar y hacé una venta de prueba.",
]
CAMPOS = {"consejo": 5, "dolor": 3, "rubro": 5, "pregunta": 4, "funcion": 3, "frase": 2, "fecha": 4}


# ---------- contenido ----------

def leer_banco(ruta=AQUI / "contenido.txt"):
    banco, seccion = {}, None
    for n, linea in enumerate(ruta.read_text(encoding="utf-8").splitlines(), 1):
        linea = linea.strip()
        if not linea or linea.startswith("#"):
            continue
        if linea.startswith("["):
            seccion = linea.strip("[]")
            banco[seccion] = []
            continue
        campos = [c.strip() for c in linea.split(" | ")]
        if len(campos) != CAMPOS[seccion] or not all(campos):
            raise ValueError(f"contenido.txt línea {n}: [{seccion}] lleva {CAMPOS[seccion]} campos")
        banco[seccion].append(campos)
    return banco


def resolver_fecha(regla, anio):
    """'12-25', '06-d3' (tercer domingo de junio) o '06-d3-7' (una semana antes)."""
    partes = regla.split("-")
    mes = int(partes[0])
    if partes[1].startswith("d"):
        primero = dt.date(anio, mes, 1)
        dia = primero + dt.timedelta(days=(6 - primero.weekday()) % 7 + 7 * (int(partes[1][1:]) - 1))
        return dia - dt.timedelta(days=int(partes[2]) if len(partes) > 2 else 0)
    return dt.date(anio, mes, int(partes[1]))


def pieza_del_dia(fecha, banco):
    for f in banco["fecha"]:
        if resolver_fecha(f[0], fecha.year) == fecha:
            return {"tipo": "fecha", "campos": f, "vuelta": fecha.year}
    semana, dia = divmod((fecha - EPOCA).days, 7)
    tipo = DIAS[dia]
    # Los tipos que salen más de una vez por semana avanzan de a uno por salida.
    n = semana * DIAS.count(tipo) + DIAS[:dia].count(tipo)
    vuelta, i = divmod(n, len(banco[tipo]))
    return {"tipo": tipo, "campos": banco[tipo][i], "vuelta": vuelta}


def texto(p, fecha):
    c, t = p["campos"], p["tipo"]
    cta = CTA[fecha.toordinal() % len(CTA)]
    if t == "consejo":
        cuerpo = f"{c[0]} 👇\n\n1. {c[1]}\n2. {c[2]}\n3. {c[3]}\n\n{c[4]}\n\n📌 Guardalo para tenerlo a mano."
    elif t == "dolor":
        cuerpo = f"Hoy: {c[0][0].lower() + c[0][1:]}.\nCon Alitienda: {c[1][0].lower() + c[1][1:]}.\n\n{c[2]}\n\n{cta}"
    elif t == "rubro":
        cuerpo = f"{c[0]}: así te ayuda Alitienda 👇\n\n✅ {c[2]}\n✅ {c[3]}\n✅ {c[4]}\n\nHay una demo para probar, gratis y sin registrarte: alitienda.com.ar"
    elif t == "pregunta":
        cuerpo = f"{c[0]}\n\n🅰️ {c[1]}\n🅱️ {c[2]}\n\n{c[3]}"
    elif t == "funcion":
        cuerpo = f"{c[0]}\n\n{c[1]}\n{c[2]}\n\n{cta}"
    elif t == "frase":
        cuerpo = f"{c[0]}\n\n{c[1]}"
    else:
        cuerpo = f"{c[1]}\n\n{c[2]}\n\n{c[3]}"
    return f"{cuerpo}\n\n{TAGS[t]}"


# ---------- placas ----------

PALETAS = [  # fondo, texto, acento, texto sobre el acento
    ("#0B7A52", "#FFFFFF", "#F2B33D", "#16191F"),
    ("#F6F3EA", "#16191F", "#0B7A52", "#FFFFFF"),
    ("#16191F", "#FFFFFF", "#6FE3B4", "#16191F"),
    ("#F2B33D", "#16191F", "#0B7A52", "#FFFFFF"),
]
BASE = {"consejo": 0, "dolor": 1, "rubro": 3, "pregunta": 2, "funcion": 1, "frase": 0, "fecha": 2}


def tam(s, grande, chico, corte=28, fin=110):
    """Cuerpo de letra según el largo del texto."""
    k = min(1, max(0, (len(s) - corte) / (fin - corte)))
    return round(grande - (grande - chico) * k)


def placas_html(p):
    c, t = p["campos"], p["tipo"]
    e = html.escape
    fondo, tinta, acento, sobre = PALETAS[(BASE[t] + p["vuelta"]) % len(PALETAS)]
    h1 = lambda s, g=132, m=84: f'<h1 style="font-size:{tam(s, g, m)}px">{e(s)}</h1>'
    if t == "consejo":
        cuerpos = [h1(c[0], 136, 100) + '<p class="pie">Deslizá →</p>']
        cuerpos += [f'<div class="num">{i}</div>' + h1(s, 104, 80) for i, s in enumerate(c[1:4], 1)]
        cuerpos += [h1(c[4], 104, 84) + '<p class="pie">Guardalo para tenerlo a mano</p>']
    elif t == "dolor":
        cuerpos = [f'<div class="caja hoy"><b>Hoy</b><p>{e(c[0])}</p></div>'
                   f'<div class="caja con"><b>Con Alitienda</b><p>{e(c[1])}</p></div>']
    elif t == "rubro":
        cuerpos = [h1(c[0], 150, 100) + "<ul>" + "".join(f"<li>{e(x)}</li>" for x in c[2:5]) + "</ul>"
                   + '<p class="boton">Probá la demo gratis</p>']
    elif t == "pregunta":
        cuerpos = [h1(c[0], 136, 96) + f'<div class="op"><i>A</i>{e(c[1])}</div><div class="op"><i>B</i>{e(c[2])}</div>']
    elif t == "funcion":
        cuerpos = [h1(c[0], 140, 104) + f'<p class="bajada">{e(c[1])}</p>']
    elif t == "frase":
        cuerpos = [h1(c[0], 124, 92)]
    else:
        cuerpos = [h1(c[1], 132, 108) + f'<p class="bajada">{e(c[2])}</p>']
    fuente = (AQUI / "Inter.ttf").as_uri()
    css = f"""@font-face{{font-family:I;src:url({fuente});font-weight:100 900}}
*{{margin:0;box-sizing:border-box}}html,body{{width:1080px;height:1350px;overflow:hidden}}
body{{background:{fondo};color:{tinta};font-family:I;padding:88px 84px 80px;display:flex;flex-direction:column}}
main{{flex:1;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:52px}}
h1{{font-weight:800;line-height:1.04;letter-spacing:-.035em;text-wrap:balance}}
.bajada{{font-size:54px;line-height:1.3;font-weight:500;text-wrap:pretty}}
.pie{{font-size:44px;font-weight:600;color:{acento}}}
.num{{width:150px;height:150px;border-radius:40px;background:{acento};color:{sobre};font-size:96px;font-weight:800;display:grid;place-items:center}}
.caja{{width:100%;border-radius:44px;padding:54px 56px}}.caja b{{font-size:40px;font-weight:700}}
.caja p{{font-size:62px;line-height:1.16;font-weight:700;letter-spacing:-.02em;margin-top:18px;text-wrap:pretty}}
.hoy{{border:4px solid {tinta}}}.con{{background:{acento};color:{sobre}}}
ul{{list-style:none;padding:0;width:100%}}li{{font-size:54px;font-weight:600;line-height:1.22;padding:32px 0;border-top:4px solid {tinta}}}
.boton{{background:{acento};color:{sobre};font-size:50px;font-weight:700;padding:32px 52px;border-radius:32px}}
.op{{width:100%;background:{acento};color:{sobre};border-radius:36px;padding:32px 36px;font-size:56px;font-weight:700;display:flex;align-items:center;gap:36px}}
.op i{{font-style:normal;flex:none;width:96px;height:96px;border-radius:26px;background:{fondo};color:{tinta};display:grid;place-items:center}}
footer{{display:flex;align-items:center;gap:22px;font-size:40px;font-weight:700}}
footer span{{margin-left:auto;font-weight:500;font-size:36px}}"""
    logo = ('<svg width="68" height="68" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#fff"/>'
            '<path d="M9 24l7-16 7 16M11.8 18h8.4" fill="none" stroke="#0B7A52" stroke-width="3" '
            'stroke-linecap="round" stroke-linejoin="round"/></svg>')
    return [f'<!doctype html><meta charset="utf-8"><style>{css}</style><main>{x}</main>'
            f'<footer>{logo}Alitienda<span>alitienda.com.ar</span></footer>' for x in cuerpos]


def navegador():
    opciones = [os.environ.get("CHROME"), "google-chrome", "chromium", "/opt/pw-browsers/chromium"]
    for o in opciones:
        if o and (shutil.which(o) or os.path.isfile(o)):
            return o
    sys.exit("No encontré Chrome. Indicá la ruta en la variable CHROME.")


def dibujar(p, carpeta, nombre):
    from PIL import Image
    carpeta.mkdir(parents=True, exist_ok=True)
    salida = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, doc in enumerate(placas_html(p), 1):
            origen, png = pathlib.Path(tmp, f"{i}.html"), pathlib.Path(tmp, f"{i}.png")
            origen.write_text(doc, encoding="utf-8")
            subprocess.run([navegador(), "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
                            "--allow-file-access-from-files", "--window-size=1080,1350",
                            f"--screenshot={png}", origen.as_uri()],
                           check=True, capture_output=True, timeout=90)
            jpg = carpeta / f"{nombre}-{i}.jpg"
            with Image.open(png) as im:
                if im.size != (1080, 1350):
                    raise RuntimeError(f"La placa salió de {im.size}, no de 1080x1350")
                im.convert("RGB").save(jpg, quality=92)
            salida.append(jpg)
    return salida


# ---------- Buffer ----------

def pedir(url, cuerpo, cabeceras):
    pedido = urllib.request.Request(url, data=cuerpo, method="POST", headers={
        "Authorization": "Bearer " + os.environ["BUFFER_API_KEY"], "User-Agent": "redes-alitienda/1.0", **cabeceras})
    try:
        with urllib.request.urlopen(pedido, timeout=90) as r:
            return json.load(r)
    except urllib.error.HTTPError as err:
        sys.exit(f"Buffer respondió {err.code}: {err.read().decode(errors='replace')[:500]}")


def gql(consulta, **variables):
    r = pedir("https://api.buffer.com", json.dumps({"query": consulta, "variables": variables}).encode(),
              {"Content-Type": "application/json"})
    if r.get("errors"):
        sys.exit("Buffer rechazó la consulta: " + json.dumps(r["errors"], ensure_ascii=False)[:500])
    return r["data"]


def canales():
    """Solo las cuentas de Alitienda: la misma cuenta de Buffer tiene canales de otros negocios."""
    hallados = []
    for org in gql("{ account { organizations { id } } }")["account"]["organizations"]:
        lista = gql("query($i: ChannelsInput!) { channels(input: $i) { id name displayName service isQueuePaused } }",
                    i={"organizationId": org["id"]})["channels"]
        for c in lista:
            nombre = (c["name"] or "").lower()
            visible = (c["displayName"] or "").lower()
            if (c["service"] == "instagram" and nombre == CUENTA) or \
               (c["service"] == "facebook" and PAGINA_FB in nombre + " " + visible):
                hallados.append({**c, "org": org["id"]})
    if not any(c["service"] == "instagram" for c in hallados):
        sys.exit(f"En Buffer no está conectado el Instagram @{CUENTA}.")
    return hallados


def ya_hay(canal, vence):
    """Evita duplicar: mira si el canal ya tiene algo a esa hora."""
    margen = dt.timedelta(minutes=30)
    d = gql("query($i: PostsInput!) { posts(input: $i) { edges { node { id } } } }", i={
        "organizationId": canal["org"],
        "filter": {"channelIds": [canal["id"]], "status": ["scheduled", "sending", "sent"],
                   "dueAt": {"start": iso(vence - margen), "end": iso(vence + margen)}}})
    return bool(d["posts"]["edges"])


def subir(jpg, org):
    b64 = lambda s: base64.b64encode(s.encode()).decode()
    datos = jpg.read_bytes()
    r = pedir("https://uploads.buffer.com/uploads", datos, {
        "Tus-Resumable": "1.0.0", "Content-Type": "application/offset+octet-stream",
        "Upload-Length": str(len(datos)),
        "Upload-Metadata": f"filename {b64(jpg.name)},organizationId {b64(org)}"})
    return r["id"]


def programar(canal, vence, cuerpo, ids, alt):
    meta = {"instagram": {"type": "post", "shouldShareToFeed": True}} if canal["service"] == "instagram" \
        else {"facebook": {"type": "post"}}
    r = gql("""mutation($i: CreatePostInput!) { createPost(input: $i) {
        ... on PostActionSuccess { post { id } } ... on MutationError { message } } }""", i={
        "channelId": canal["id"], "text": cuerpo, "schedulingType": "automatic", "mode": "customScheduled",
        "dueAt": iso(vence), "metadata": meta,
        "assets": [{"image": {"id": x, "metadata": {"altText": a}}} for x, a in zip(ids, alt)]})["createPost"]
    if "post" not in r:
        raise RuntimeError(r.get("message", "Buffer no explicó el error"))
    return r["post"]["id"]


def iso(d):
    return d.strftime("%Y-%m-%dT%H:%M:%S.000Z")


def alternativos(p, n):
    if p["tipo"] == "consejo":
        return p["campos"][:n]
    desde = 1 if p["tipo"] == "fecha" else 0
    return [". ".join(x for i, x in enumerate(p["campos"]) if i >= desde and not (p["tipo"] == "rubro" and i == 1))[:900]]


def publicar(args, banco):
    if not os.environ.get("BUFFER_API_KEY"):
        sys.exit("Falta el secreto BUFFER_API_KEY.")
    lista, ahora, fallas = canales(), dt.datetime.now(dt.timezone.utc), 0
    print("Canales:", ", ".join(f"{c['service']} {c['name']}" for c in lista))
    for fecha in fechas(args):
        vence = dt.datetime(fecha.year, fecha.month, fecha.day, HORA_UTC, tzinfo=dt.timezone.utc)
        if vence < ahora + dt.timedelta(minutes=10):
            print(fecha, "ya pasó la hora, sigo")
            continue
        p = pieza_del_dia(fecha, banco)
        pendientes = [c for c in lista if not ya_hay(c, vence)]
        if not pendientes:
            print(fecha, "ya estaba programado")
            continue
        placas = dibujar(p, args.salida, str(fecha))
        for c in pendientes:
            if not args.publicar:
                print(fecha, c["service"], "ENSAYO:", p["tipo"], "·", p["campos"][0], f"({len(placas)} placas)")
                continue
            try:
                ids = [subir(x, c["org"]) for x in placas]
                programar(c, vence, texto(p, fecha), ids, alternativos(p, len(placas)))
                print(fecha, c["service"], "programado:", p["tipo"], "·", p["campos"][0])
            except RuntimeError as err:
                fallas += 1
                print(fecha, c["service"], "FALLÓ:", err)
            time.sleep(1)
    if fallas:
        sys.exit(f"{fallas} publicaciones no se pudieron programar.")


# ---------- comandos ----------

def fechas(args):
    return [args.desde + dt.timedelta(days=i) for i in range(args.dias)]


def main():
    hoy = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=3)).date()
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("comando", choices=["calendario", "placas", "publicar"])
    a.add_argument("--desde", type=dt.date.fromisoformat, default=hoy)
    a.add_argument("--dias", type=int, default=3)
    a.add_argument("--salida", type=pathlib.Path, default=pathlib.Path(tempfile.gettempdir(), "redes-alitienda"))
    a.add_argument("--publicar", action="store_true", help="programa de verdad; sin esto es un ensayo")
    args = a.parse_args()
    banco = leer_banco()
    if args.comando == "publicar":
        return publicar(args, banco)
    for f in fechas(args):
        p = pieza_del_dia(f, banco)
        print(f, p["tipo"].ljust(8), p["campos"][1 if p["tipo"] == "fecha" else 0])
        if args.comando == "placas":
            dibujar(p, args.salida, str(f))
            (args.salida / f"{f}.txt").write_text(texto(p, f), encoding="utf-8")


if __name__ == "__main__":
    main()
