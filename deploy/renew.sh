#!/bin/bash
set -euo pipefail
cd /opt/nodewar/https
docker run --rm -v "$PWD/letsencrypt:/etc/letsencrypt" -v "$PWD/acme:/var/www/acme" \
  certbot/certbot:latest renew --cert-name nodewar --non-interactive "$@"

# Retry a failed reload on the next timer run, even if renewal isn't due again.
sha256sum letsencrypt/live/nodewar/fullchain.pem > current.sha256
if ! cmp -s current.sha256 loaded.sha256; then
  docker exec nodewar-nginx nginx -t
  docker exec nodewar-nginx nginx -s reload
  mv current.sha256 loaded.sha256
fi
