#!/usr/bin/env bash
# Crea y publica la app de gestión para un cliente nuevo.
# Uso:  bash scripts/nuevo-cliente.sh <slug> "<Nombre del negocio>" [rubro] [color]
# Ej.:  bash scripts/nuevo-cliente.sh almacen-rosa "Almacén Rosa" almacén "#2563eb"
# Requiere: npx wrangler login (una sola vez, con TU cuenta de Cloudflare).
# CRON=1 agrega el resumen diario por Telegram (el plan gratis permite 5 por cuenta).
# DRY=1 arma todo y verifica el paquete sin crear nada en Cloudflare.
set -euo pipefail
cd "$(dirname "$0")/.."

SLUG="${1:-}"; NOMBRE="${2:-}"; RUBRO="${3:-negocio}"; COLOR="${4:-#8B5CF6}"
[[ "$SLUG" =~ ^[a-z0-9][a-z0-9-]{1,40}$ ]] || { echo "Slug inválido: usá minúsculas, números y guiones (ej. almacen-rosa)."; exit 1; }
[[ -n "$NOMBRE" ]] || { echo "Falta el nombre del negocio."; exit 1; }
[[ "$COLOR" =~ ^#[0-9a-fA-F]{6}$ ]] || { echo "Color inválido: usá #RRGGBB."; exit 1; }
for v in "$NOMBRE" "$RUBRO"; do [[ "$v" != *'"'* ]] || { echo "No uses comillas en el nombre o rubro."; exit 1; }; done

WORKER="gestion-$SLUG"; DIR="clientes/$SLUG"; CONF="$DIR/wrangler.toml"
[[ -e "$CONF" ]] && { echo "Ya existe $CONF. Para actualizarlo: npx wrangler deploy -c $CONF"; exit 1; }

if [[ "${DRY:-0}" == "1" ]]; then
  DB_ID="00000000-0000-0000-0000-000000000000"
else
  echo "Se va a crear en tu cuenta de Cloudflare: Worker '$WORKER' + base D1 '$WORKER'."
  read -r -p "¿Seguimos? (s/n) " ok; [[ "$ok" == "s" ]] || exit 1
  OUT="$(npx wrangler d1 create "$WORKER" 2>&1)" || { echo "$OUT"; exit 1; }
  DB_ID="$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' <<<"$OUT" | head -1)"
  [[ -n "$DB_ID" ]] || { echo "No pude leer el id de la base:"; echo "$OUT"; exit 1; }
fi

mkdir -p "$DIR"
cat > "$CONF" <<EOF
# Cliente: $NOMBRE — generado $(date +%F) por scripts/nuevo-cliente.sh
name = "$WORKER"
main = "../../src/worker.js"
compatibility_date = "2026-11-01"
rules = [
  { type = "Text", globs = ["**/*.html", "**/*.webmanifest", "**/tienda-panel.js", "**/mayoristas-panel.js"], fallthrough = true },
  { type = "Data", globs = ["**/*.png"], fallthrough = true },
]

[vars]
APP_NAME = "$NOMBRE"
RUBRO = "$RUBRO"
ACCENT = "$COLOR"

[[d1_databases]]
binding = "DB"
database_name = "$WORKER"
database_id = "$DB_ID"

[ai]
binding = "AI"
EOF
# Resumen diario por Telegram: el plan gratis de Cloudflare permite solo 5 cron por cuenta.
if [[ "${CRON:-0}" == "1" ]]; then printf '\n[triggers]\ncrons = ["30 2 * * *"]\n' >> "$CONF"; fi

if [[ "${DRY:-0}" == "1" ]]; then
  npx wrangler deploy --dry-run -c "$CONF" --outdir "$DIR/.dist" >/dev/null && rm -rf "$DIR/.dist"
  echo "OK (prueba): $CONF armado y el paquete compila. No se creó nada en Cloudflare."
else
  npx wrangler deploy -c "$CONF"
  echo
  echo "Listo. Abrí la dirección de arriba: el primer ingreso pide crear la contraseña del dueño."
  echo "Tienda online del cliente: <esa dirección>/tienda"
fi
