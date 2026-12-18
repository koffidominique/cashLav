#!/usr/bin/env bash
# Génère un certificat TLS auto-signé local (127.0.0.1) pour le mock Neon Auth HTTPS.
set -euo pipefail
DIR="$(cd "$(dirname "$0")/../.." && pwd)/.cache/e2e"
mkdir -p "$DIR"
openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout "$DIR/key.pem" -out "$DIR/cert.pem" -days 3 \
  -subj "/CN=127.0.0.1" -addext "subjectAltName=IP:127.0.0.1,DNS:localhost" 2>/dev/null
echo "Certificats TLS locaux prêts : $DIR/{cert,key}.pem"
