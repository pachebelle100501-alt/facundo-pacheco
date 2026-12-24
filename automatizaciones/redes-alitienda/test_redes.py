"""python3 -m unittest automatizaciones/redes-alitienda/test_redes.py"""
import argparse, datetime as dt, os, pathlib, sys, tempfile, unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import redes

BANCO = redes.leer_banco()
INSTAGRAM = {"id": "ig", "name": "alitienda.com.ar", "displayName": "Alitienda", "service": "instagram", "isQueuePaused": False}
FACEBOOK = {"id": "fb", "name": "Alitienda", "displayName": "Alitienda", "service": "facebook", "isQueuePaused": False}
AJENO = {"id": "xx", "name": "chevroletrosario.arg", "displayName": "chevroletrosario.arg", "service": "instagram", "isQueuePaused": False}


def dias(n):
    return [redes.EPOCA + dt.timedelta(days=i) for i in range(n)]


class Calendario(unittest.TestCase):
    def test_hay_pieza_todos_los_dias_y_entra_en_instagram(self):
        for d in dias(365 * 3):
            self.assertLess(len(redes.texto(redes.pieza_del_dia(d, BANCO), d)), 2200)

    def test_no_repite_antes_de_cien_dias(self):
        ultima = {}
        for d in dias(365 * 2):
            p = redes.pieza_del_dia(d, BANCO)
            clave = (p["tipo"], p["campos"][0])
            if clave in ultima:
                self.assertGreater((d - ultima[clave]).days, 100, clave)
            ultima[clave] = d

    def test_fechas_moviles(self):
        self.assertEqual(redes.resolver_fecha("10-d3", 2027), dt.date(2027, 10, 17))
        self.assertEqual(redes.resolver_fecha("06-d3-7", 2027), dt.date(2027, 6, 13))


class Publicacion(unittest.TestCase):
    def correr(self, canales, publicar, ocupado=False):
        creados = []

        def gql(consulta, **v):
            if "organizations" in consulta:
                return {"account": {"organizations": [{"id": "org"}]}}
            if "channels(" in consulta:
                return {"channels": canales}
            if "posts(" in consulta:
                return {"posts": {"edges": [{"node": {"id": "1"}}] if ocupado else []}}
            creados.append(v["i"])
            return {"createPost": {"post": {"id": "nuevo"}}}

        manana = dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=1)
        args = argparse.Namespace(desde=manana, dias=2, salida=pathlib.Path(tempfile.gettempdir()), publicar=publicar)
        with mock.patch.dict(os.environ, BUFFER_API_KEY="prueba"), mock.patch.object(redes, "gql", gql), \
                mock.patch.object(redes, "dibujar", lambda *a: [pathlib.Path("a.jpg")]), \
                mock.patch.object(redes, "subir", lambda *a: "img"), mock.patch.object(redes.time, "sleep"), \
                mock.patch("builtins.print"):
            redes.publicar(args, BANCO)
        return creados

    def test_programa_solo_en_alitienda(self):
        creados = self.correr([AJENO, INSTAGRAM, FACEBOOK], True)
        self.assertEqual({c["channelId"] for c in creados}, {"ig", "fb"})
        self.assertEqual(len(creados), 4)
        self.assertTrue(all(c["dueAt"].endswith("T22:00:00.000Z") for c in creados))

    def test_ensayo_no_programa(self):
        self.assertEqual(self.correr([INSTAGRAM], False), [])

    def test_no_duplica(self):
        self.assertEqual(self.correr([INSTAGRAM], True, ocupado=True), [])

    def test_corta_si_falta_la_cuenta(self):
        with self.assertRaises(SystemExit):
            self.correr([AJENO], True)


if __name__ == "__main__":
    unittest.main()
