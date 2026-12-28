#!/usr/bin/env python3
"""Paso 2 de docs/revision-semanal.md: auditoría del repo.

Detecta:
- Carpetas que solo tienen .gitkeep (placeholders sin uso).
- Archivos grandes (por defecto > 10 MB), sobre todo en media/.
- Skills nombradas en las líneas "Skill(s) extra" de .claude/agents/ que no
  están en .claude/skills/ ni en enabledPlugins de .claude/settings.json.
- Agentes de la tabla de CLAUDE.md sin archivo en .claude/agents/.

Uso: python3 auditar_repo.py [--raiz RUTA] [--max-mb 10]
Sale con código 1 si hay referencias rotas (para usar en CI).
Solo lee; no borra ni modifica nada.
"""
import argparse
import fnmatch
import json
import re
import sys
from pathlib import Path

IGNORAR = {".git", "node_modules", "__pycache__", ".pytest_cache"}
RE_BACKTICK = re.compile(r"`([^`]+)`")
RE_AGENTE_TABLA = re.compile(r"^\|[^|]+\|\s*`([a-z0-9-]+)`\s*\|", re.M)


def _recorrer(raiz):
    for p in raiz.rglob("*"):
        if not any(parte in IGNORAR for parte in p.relative_to(raiz).parts):
            yield p


def carpetas_placeholder(raiz):
    out = []
    for d in _recorrer(raiz):
        if d.is_dir():
            hijos = [h.name for h in d.iterdir()]
            if hijos == [".gitkeep"]:
                out.append(d.relative_to(raiz).as_posix())
    return sorted(out)


def archivos_grandes(raiz, max_mb):
    limite = max_mb * 1024 * 1024
    out = []
    for f in _recorrer(raiz):
        if f.is_file() and f.stat().st_size > limite:
            out.append((f.relative_to(raiz).as_posix(), round(f.stat().st_size / 1048576, 1)))
    return sorted(out, key=lambda x: -x[1])


def skills_instaladas(raiz):
    nombres = set()
    sk = raiz / ".claude" / "skills"
    if sk.is_dir():
        nombres |= {d.name for d in sk.iterdir() if d.is_dir()}
    cfg = raiz / ".claude" / "settings.json"
    if cfg.is_file():
        try:
            plugins = json.loads(cfg.read_text(encoding="utf-8")).get("enabledPlugins", {})
        except json.JSONDecodeError:
            plugins = {}
        nombres |= {k.split("@")[0] for k, v in plugins.items() if v}
    return nombres


def plugins_apagados(raiz):
    """Plugins en false en settings.json que no están en true con otro origen."""
    cfg = raiz / ".claude" / "settings.json"
    if not cfg.is_file():
        return set()
    try:
        plugins = json.loads(cfg.read_text(encoding="utf-8")).get("enabledPlugins", {})
    except json.JSONDecodeError:
        return set()
    activos = {k.split("@")[0] for k, v in plugins.items() if v}
    return {k.split("@")[0] for k, v in plugins.items() if not v} - activos


def plugins_apagados_en_uso(raiz):
    """Referencias `plugin:skill` en agentes y CLAUDE.md a plugins apagados."""
    apagados = plugins_apagados(raiz)
    archivos = sorted((raiz / ".claude" / "agents").glob("*.md")) + [raiz / "CLAUDE.md"]
    return [(md.name, ref) for md in archivos if md.is_file()
            for ref in RE_BACKTICK.findall(md.read_text(encoding="utf-8"))
            if ":" in ref and ref.split(":")[0] in apagados]


def referencias_rotas(raiz):
    """Skills de 'Skill(s) extra' en agentes que no existen. Devuelve (agente, ref)."""
    instaladas = skills_instaladas(raiz)
    out = []
    agentes = raiz / ".claude" / "agents"
    if not agentes.is_dir():
        return out
    for md in sorted(agentes.glob("*.md")):
        for linea in md.read_text(encoding="utf-8").splitlines():
            if not linea.lower().startswith(("skill extra", "skills extra")):
                continue
            for ref in RE_BACKTICK.findall(linea):
                if ":" in ref:  # skill de plugin de la cuenta, no verificable acá
                    continue
                if not fnmatch.filter(instaladas, ref):
                    out.append((md.name, ref))
    return out


def agentes_faltantes(raiz):
    claude_md = raiz / "CLAUDE.md"
    if not claude_md.is_file():
        return []
    nombres = RE_AGENTE_TABLA.findall(claude_md.read_text(encoding="utf-8"))
    return [n for n in nombres if not (raiz / ".claude" / "agents" / f"{n}.md").is_file()]


def informe(raiz, max_mb=10):
    placeholders = carpetas_placeholder(raiz)
    grandes = archivos_grandes(raiz, max_mb)
    rotas = referencias_rotas(raiz) + plugins_apagados_en_uso(raiz)
    faltan = agentes_faltantes(raiz)
    lineas = ["# Auditoría del repo", ""]
    lineas.append("## Quitar (revisar)")
    lineas += [f"- Archivo grande: `{p}` ({mb} MB), mover fuera del repo" for p, mb in grandes]
    if not grandes:
        lineas.append("- Nada.")
    lineas += ["", "## Arreglar"]
    lineas += [f"- `{a}` nombra la skill `{r}`, que no está instalada" for a, r in rotas]
    lineas += [f"- CLAUDE.md lista el agente `{n}` pero falta `.claude/agents/{n}.md`" for n in faltan]
    if not (rotas or faltan):
        lineas.append("- Nada.")
    if placeholders:
        lineas += ["", "## Sin uso todavía (solo .gitkeep)"]
        lineas += [f"- `{p}/`" for p in placeholders]
    return "\n".join(lineas) + "\n", bool(rotas or faltan)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--raiz", default=Path(__file__).resolve().parents[2], type=Path)
    ap.add_argument("--max-mb", default=10, type=float)
    a = ap.parse_args(argv)
    texto, hay_errores = informe(a.raiz.resolve(), a.max_mb)
    print(texto, end="")
    return 1 if hay_errores else 0


if __name__ == "__main__":
    sys.exit(main())
