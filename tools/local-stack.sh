#!/usr/bin/env bash
# Runs the production stack (Caddy + assistant) locally with Docker, on http://localhost:8080/,
# with the labelled MOCK provider. Uses the current build (run `npm run build` first).
#   tools/local-stack.sh up | down | logs
set -euo pipefail
cd "$(dirname "$0")/.."
STACK=.stack
case "${1:-up}" in
  up)
    test -f dist/pages/index.html || { echo "run npm run build first"; exit 1; }
    test -f dist/caddy/site.caddy || node tools/caddy-config.mjs
    if [ -d "$STACK" ]; then (cd "$STACK" && docker compose -f compose.yaml -f compose.local.yaml down) || true; fi
    rm -rf "$STACK"; mkdir -p "$STACK/releases/local"
    cp -r dist/pages "$STACK/releases/local/site"; cp -r dist/caddy "$STACK/releases/local/caddy"
    ln -s local "$STACK/releases/current"
    cp deploy/Caddyfile deploy/compose.yaml deploy/compose.local.yaml "$STACK/"; rm -rf "$STACK/modes"; cp -r deploy/modes "$STACK/modes"; cp -r assistant "$STACK/assistant"
    printf 'ACME_EMAIL=dev@example.invalid\nASSISTANT_PROVIDER=mock\n# local tests only: production keeps the default limits\nRATE_PER_MINUTE=1000\nRATE_PER_DAY=100000\nGLOBAL_PER_MINUTE=100000\n' > "$STACK/.env"
    (cd "$STACK" && docker compose -f compose.yaml -f compose.local.yaml up -d --build --force-recreate)
    echo "http://localhost:8080/  (assistant: MOCK provider)"
    ;;
  down) (cd "$STACK" && docker compose -f compose.yaml -f compose.local.yaml down -v) ;;
  logs) (cd "$STACK" && docker compose -f compose.yaml -f compose.local.yaml logs --tail=100) ;;
esac
