#!/usr/bin/env bash
# Deploy the site to the server in one go, from a checkout on your own machine:
#
#   tools/deploy.sh                 build, test, upload, switch, smoke test (rolls back if that fails)
#   tools/deploy.sh --skip-tests    the same without the unit tests
#   tools/deploy.sh --rollback      switch back to the previous release on the server
#   tools/deploy.sh --dry-run       everything up to the upload, nothing is sent
#
# Options: --host <ssh host> (default taktx-preview, an entry in ~/.ssh/config), --dir <server path>
# (default /opt/taktx), --allow-dirty (deploy uncommitted changes; the release name says so).
# Server layout and first-time setup: docs/runbook-hosting.md. This script never touches DNS, the
# server's .env or GitHub; it runs only where you start it. Works with the bash 3.2 of macOS.

set -euo pipefail

HOST=taktx-preview
DIR=/opt/taktx
KEEP=5
TESTS=1; DRY=0; DIRTY=0; ROLLBACK=0
while [ $# -gt 0 ]; do
  case "$1" in
    --host) HOST="$2"; shift 2 ;;
    --dir) DIR="$2"; shift 2 ;;
    --skip-tests) TESTS=0; shift ;;
    --dry-run) DRY=1; shift ;;
    --allow-dirty) DIRTY=1; shift ;;
    --rollback) ROLLBACK=1; shift ;;
    -h|--help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "deploy: unknown option $1 (see --help)" >&2; exit 2 ;;
  esac
done

say() { printf '\033[32m==>\033[0m %s\n' "$*"; }
die() { printf '\033[31mdeploy:\033[0m %s\n' "$*" >&2; exit 1; }

cd "$(dirname "$0")/.."

# The part that runs on the server: switch, start, smoke test, roll back. One script, sent over ssh,
# so the server needs nothing but bash, docker compose and curl.
remote() {
  cat <<'REMOTE'
set -euo pipefail
DIR="$1"; ACTION="$2"; RELEASE="${3:-}"; KEEP="${4:-5}"
cd "$DIR"
current() { readlink releases/current 2>/dev/null || true; }
switch_to() {
  ln -sfn "$1" releases/current.new && mv -T releases/current.new releases/current
  # </dev/null: this script itself arrives on stdin, nothing it runs may read from there
  # Built once per release, from the code uploaded with it; a rollback reuses that release's image
  # (building again would put the newest code under the old tag).
  docker image inspect "taktx-assistant:$1" >/dev/null 2>&1 </dev/null \
    || RELEASE="$1" docker compose build assistant >/dev/null </dev/null
  # The release's image is also 'latest': a manual 'docker compose up' (no RELEASE set, e.g. after
  # changing .env) then starts this release's code, not an older image.
  docker tag "taktx-assistant:$1" taktx-assistant:latest </dev/null
  RELEASE="$1" docker compose up -d --force-recreate </dev/null
}
env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n 1 | cut -d= -f2- | tr -d "'\"" || true; }
smoke() {
  local site mode ok=1 code want
  site="$(env_value SITE_ADDRESS)"; site="${site:-taktx.io}"
  mode="$(env_value SITE_MODE)"; mode="${mode:-production}"
  # preview-locked asks for a password first: 401 is the right answer from outside.
  want=200; [ "$mode" = preview-locked ] && want=401
  for i in $(seq 1 30); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --resolve "$site:443:127.0.0.1" "https://$site/" </dev/null || true)"
    [ "$code" = "$want" ] && break; sleep 2
  done
  for u in / /en/ /flow/; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --resolve "$site:443:127.0.0.1" "https://$site$u" </dev/null || true)"
    printf '   %-8s %s\n' "$u" "$code"; [ "$code" = "$want" ] || ok=0
  done
  # The assistant, from inside its container (no password, no proxy in between).
  if docker compose exec -T assistant node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/assistant/health').then(r=>r.json()).then(h=>{console.log('   assistant',JSON.stringify(h));process.exit(h.available?0:1)}).catch(()=>process.exit(1))" </dev/null; then :; else
    echo '   assistant not available'; ok=0
  fi
  [ "$ok" = 1 ]
}
case "$ACTION" in
  deploy)
    previous="$(current)"
    echo "   previous release: ${previous:-none}"
    switch_to "$RELEASE"
    if smoke; then
      ls -1dt releases/2* 2>/dev/null | tail -n +"$((KEEP + 1))" | xargs -r rm -rf
      echo "   live: $RELEASE"
    else
      echo '   smoke test failed'
      if [ -n "$previous" ] && [ -d "releases/$previous" ]; then
        echo "   rolling back to $previous"; switch_to "$previous"; smoke || true
      fi
      exit 3
    fi ;;
  rollback)
    now="$(current)"
    previous="$(ls -1dt releases/2* | xargs -n1 basename | grep -vx "$now" | head -n 1 || true)"
    [ -n "$previous" ] || { echo '   no earlier release on the server'; exit 1; }
    echo "   from $now to $previous"
    switch_to "$previous"; smoke ;;
esac
REMOTE
}

if [ "$ROLLBACK" = 1 ]; then
  say "Rolling back on $HOST"
  remote | ssh "$HOST" bash -s -- "$DIR" rollback
  exit $?
fi

# 1. What is being deployed
[ "$DRY" = 1 ] || command -v rsync >/dev/null || die "rsync is not installed"
branch="$(git rev-parse --abbrev-ref HEAD)"
commit="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ]; then
  [ "$DIRTY" = 1 ] || die "uncommitted changes; commit them first, or pass --allow-dirty"
  commit="$commit-dirty"
fi
if git fetch -q origin "$branch" 2>/dev/null && [ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ]; then
  if git merge-base --is-ancestor HEAD FETCH_HEAD; then die "origin/$branch has newer commits: git pull first"; fi
  say "note: this checkout has commits that are not on origin/$branch"
fi
RELEASE="$(date -u +%Y%m%d-%H%M%S)-$commit"
say "Deploying $branch @ $commit to $HOST:$DIR as $RELEASE"

# 2. Can we reach the server? (before spending minutes on a build)
if [ "$DRY" = 0 ]; then
  ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST" "test -f '$DIR/.env' && command -v docker >/dev/null" \
    || die "cannot reach $HOST, or $DIR/.env or docker is missing there (runbook §2, §3)"
fi

# 3. Build and test (the server runs Node 22; another major locally can make the tests disagree)
node_v="$(node -v 2>/dev/null)" || die "node does not start here ($(command -v node || echo 'not found')); repair it (Homebrew: brew reinstall node) or put a working Node 22 first in PATH"
[ "${node_v#v22.}" != "$node_v" ] || say "note: local Node is $node_v; the server runs Node 22"
say "Installing dependencies"; npm ci --no-audit --no-fund --loglevel=error
say "Building (site, /flow/, Caddy snippet)"; npm run --silent build
if [ "$TESTS" = 1 ]; then
  say "Unit tests"
  LOG="$(mktemp)"
  if ! npm run --silent test:site >"$LOG" 2>&1; then
    # Show what failed, not the whole run: each failing test with its error.
    grep -n -A 14 '^ *not ok' "$LOG" | grep -v -E '^[0-9]+-\s*(duration_ms|type|location|\.\.\.|---)' | head -n 80 >&2
    printf '   full output: %s\n' "$LOG" >&2
    die "unit tests failed (npm run test:site)"
  fi
  rm -f "$LOG"
fi

# 4. Package
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/release" "$STAGE/app"
cp -R dist/pages "$STAGE/release/site"
cp -R dist/caddy "$STAGE/release/caddy"
cp deploy/Caddyfile deploy/compose.yaml "$STAGE/app/"
cp -R deploy/modes "$STAGE/app/modes"
cp -R assistant "$STAGE/app/assistant"
say "Release: $(du -sh "$STAGE/release" | cut -f1) of site files"
if [ "$DRY" = 1 ]; then say "Dry run: nothing sent. The package was in $STAGE (removed now)."; exit 0; fi

# 5. Upload (files readable for the assistant's non-root user, whatever the local permissions)
say "Uploading"
rsync -az --chmod=Da+rx,Fa+r "$STAGE/release/" "$HOST:$DIR/releases/$RELEASE/"
rsync -az --chmod=Da+rx,Fa+r "$STAGE/app/" "$HOST:$DIR/"

# 6. Switch, start, smoke test; the server rolls back by itself if the smoke test fails
say "Switching and starting"
if remote | ssh "$HOST" bash -s -- "$DIR" deploy "$RELEASE" "$KEEP"; then
  say "Done: $RELEASE is live on $HOST"
else
  die "the new release did not pass the smoke test; the server is back on the previous release (logs: ssh $HOST 'cd $DIR && docker compose logs --tail 50')"
fi
