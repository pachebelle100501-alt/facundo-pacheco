#!/usr/bin/env bash
# Certificado de ARCA (factura electrónica) para un cliente.
# La clave privada se guarda en ~/.arca/<slug>/ (FUERA del repo) y se carga como secreto del Worker.
#
# 1) Generar clave y pedido (CSR):
#      bash scripts/arca-certificado.sh pedir <slug> <CUIT> "<Razón social>"
#    Subí el .csr en ARCA y bajá el certificado (.crt):
#      - Pruebas (homologación): servicio "WSASS - Autogestión Certificados Homologación".
#        Después, en WSASS, "Crear autorización a servicio" para wsfe.
#      - Real (producción): servicio "Administración de Certificados Digitales" y luego, en
#        "Administrador de Relaciones de Clave Fiscal", asociar el certificado a "Facturación electrónica".
# 2) Cargar el certificado en la app del cliente:
#      bash scripts/arca-certificado.sh cargar <slug> <ruta al .crt>
set -euo pipefail
cd "$(dirname "$0")/.."
CMD="${1:-}"; SLUG="${2:-}"
[[ "$SLUG" =~ ^[a-z0-9][a-z0-9-]{1,40}$ ]] || { echo "Uso: $0 pedir <slug> <CUIT> \"<Razón social>\"  |  $0 cargar <slug> <archivo.crt>"; exit 1; }
DIR="$HOME/.arca/$SLUG"; CONF="clientes/$SLUG/wrangler.toml"

if [[ "$CMD" == "pedir" ]]; then
  CUIT="$(tr -dc '0-9' <<<"${3:-}")"; RAZON="${4:-}"
  [[ ${#CUIT} -eq 11 ]] || { echo "El CUIT tiene que tener 11 números."; exit 1; }
  [[ -n "$RAZON" && "$RAZON" != *[/=\"]* ]] || { echo "Falta la razón social (sin / = ni comillas)."; exit 1; }
  mkdir -p "$DIR"; chmod 700 "$DIR"
  [[ -e "$DIR/arca.key" ]] && { echo "Ya existe $DIR/arca.key. Borrala a mano si querés generar otra."; exit 1; }
  openssl genrsa -out "$DIR/arca.key" 2048 2>/dev/null; chmod 600 "$DIR/arca.key"
  openssl req -new -key "$DIR/arca.key" -subj "/C=AR/O=$RAZON/CN=$SLUG/serialNumber=CUIT $CUIT" -out "$DIR/arca.csr"
  echo "Listo. Subí este archivo en ARCA: $DIR/arca.csr"
  echo "La clave privada quedó en $DIR/arca.key (no la compartas ni la subas al repo)."
elif [[ "$CMD" == "cargar" ]]; then
  CRT="${3:-}"; [[ -f "$CRT" ]] || { echo "No encuentro el certificado: $CRT"; exit 1; }
  [[ -f "$DIR/arca.key" ]] || { echo "No encuentro la clave en $DIR/arca.key (¿generaste el pedido con 'pedir'?)."; exit 1; }
  [[ -f "$CONF" ]] || { echo "No existe $CONF."; exit 1; }
  K="$(openssl rsa -in "$DIR/arca.key" -noout -modulus | openssl md5)"; C="$(openssl x509 -in "$CRT" -noout -modulus | openssl md5)"
  [[ "$K" == "$C" ]] || { echo "Ese certificado no corresponde a la clave de $SLUG."; exit 1; }
  echo "Vence: $(openssl x509 -in "$CRT" -noout -enddate | cut -d= -f2)"
  read -r -p "¿Cargo el certificado en el Worker gestion-$SLUG? (s/n) " ok; [[ "$ok" == "s" ]] || exit 1
  npx wrangler secret put ARCA_CERT -c "$CONF" < "$CRT"
  npx wrangler secret put ARCA_KEY -c "$CONF" < "$DIR/arca.key"
  echo "Cargado. En la app: Facturas → Datos fiscales → Probar conexión."
else
  echo "Comando desconocido: usá 'pedir' o 'cargar'."; exit 1
fi
