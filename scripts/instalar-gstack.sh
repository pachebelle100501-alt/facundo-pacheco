#!/usr/bin/env bash
# Instala gstack (Garry Tan) en ~/.claude/skills/gstack. Hay que correrlo en cada entorno nuevo.
set -e
dest="$HOME/.claude/skills/gstack"
[ -d "$dest/.git" ] || git clone --depth 1 https://github.com/garrytan/gstack "$dest"
cd "$dest" && ./setup --host claude
