import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import auditar_repo as ar  # noqa: E402


def _repo(tmp_path):
    (tmp_path / ".claude" / "skills" / "heditor").mkdir(parents=True)
    (tmp_path / ".claude" / "skills" / "product-shots-main").mkdir()
    (tmp_path / ".claude" / "settings.json").write_text(
        json.dumps({"enabledPlugins": {"hallmark@hallmark": True, "viejo@x": False}}))
    ag = tmp_path / ".claude" / "agents"
    ag.mkdir()
    (ag / "equipo-web.md").write_text(
        "Usa `frontend-design`.\nSkill extra: `hallmark`, `viejo`, `plug:algo`.\n")
    (ag / "equipo-video.md").write_text("Skills extra del repo: `heditor`, `product-shots*`, `no-existe`.\n")
    (tmp_path / "CLAUDE.md").write_text("| Área | Agente |\n|---|---|\n| Web | `equipo-web` |\n| Apps | `equipo-apps` |\n")
    (tmp_path / "web").mkdir()
    (tmp_path / "web" / ".gitkeep").write_text("")
    (tmp_path / "media" / "p" / "crudo").mkdir(parents=True)
    (tmp_path / "media" / "p" / "crudo" / "v.mp4").write_bytes(b"0" * 2 * 1048576)
    return tmp_path


def test_placeholders(tmp_path):
    assert ar.carpetas_placeholder(_repo(tmp_path)) == ["web"]


def test_archivos_grandes(tmp_path):
    r = _repo(tmp_path)
    assert ar.archivos_grandes(r, 1) == [("media/p/crudo/v.mp4", 2.0)]
    assert ar.archivos_grandes(r, 5) == []


def test_referencias_rotas(tmp_path):
    rotas = ar.referencias_rotas(_repo(tmp_path))
    # 'frontend-design' no está en una línea "Skill extra"; 'plug:algo' es de plugin; 'viejo' está deshabilitado.
    assert rotas == [("equipo-video.md", "no-existe"), ("equipo-web.md", "viejo")]


def test_plugins_apagados_en_uso(tmp_path):
    r = _repo(tmp_path)
    (r / ".claude" / "agents" / "equipo-apps.md").write_text("Usa `viejo:algo` y `hallmark:x`.\n")
    assert ar.plugins_apagados_en_uso(r) == [("equipo-apps.md", "viejo:algo")]


def test_agentes_faltantes(tmp_path):
    assert ar.agentes_faltantes(_repo(tmp_path)) == ["equipo-apps"]


def test_informe_y_codigo_salida(tmp_path, capsys):
    r = _repo(tmp_path)
    assert ar.main(["--raiz", str(r), "--max-mb", "1"]) == 1
    out = capsys.readouterr().out
    assert "media/p/crudo/v.mp4" in out and "`no-existe`" in out and "equipo-apps" in out


def test_repo_limpio(tmp_path):
    (tmp_path / "CLAUDE.md").write_text("sin tabla")
    texto, errores = ar.informe(tmp_path)
    assert not errores and texto.count("- Nada.") == 2


def test_repo_real_sin_referencias_rotas():
    raiz = Path(__file__).resolve().parents[3]
    assert ar.referencias_rotas(raiz) == []
    assert ar.agentes_faltantes(raiz) == []
