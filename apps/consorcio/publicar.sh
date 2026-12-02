#!/usr/bin/env bash
# Publica la app: arma dist/ y lo sube al bucket "sitio" de Supabase.
# El Worker de Cloudflare (worker/worker.js) sirve esos archivos en la web.
# Uso: CONSORCIO_EMAIL=... CONSORCIO_CLAVE=... ./publicar.sh   (cuenta de administración)
set -euo pipefail
cd "$(dirname "$0")"
URL=https://lcjefdfbawwtxvareisf.supabase.co
KEY=$(grep -o 'sb_publishable_[A-Za-z0-9_-]*' web/config.js)
node build.mjs
TOKEN=$(curl -sf "$URL/auth/v1/token?grant_type=password" -H "apikey: $KEY" -H "Content-Type: application/json" \
  -d "$(printf '{"email":"%s","password":"%s"}' "$CONSORCIO_EMAIL" "$CONSORCIO_CLAVE")" | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])")
for f in index.html manifest.webmanifest icon.svg; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$URL/storage/v1/object/sitio/$f" -H "apikey: $KEY" \
    -H "Authorization: Bearer $TOKEN" -H "x-upsert: true" -H "cache-control: max-age=60" --data-binary @"dist/$f")
  echo "$f -> $code"
done
