#!/bin/bash
# Render the optional second virtual host after issuing nodewar-domain.
set -euo pipefail
ip=${1:?public IPv4 required}
domain=${2:?DNS hostname required}
[[ $ip =~ ^[0-9.]+$ && $domain =~ ^[a-zA-Z0-9.-]+$ ]]
sed -e '1,/^}$/d' \
    -e "s/listen PUBLIC_IP:/listen $ip:/g" \
    -e "s/PUBLIC_IP/$domain/g" \
    -e 's|live/nodewar/|live/nodewar-domain/|g' \
    "$(dirname "$0")/nginx.conf.template"
