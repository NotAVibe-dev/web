#!/usr/bin/env bash
# Guards which paths the public site forwards to the app (site/nginx/default.conf.template).
#
#   bin/route-check.sh
#
# 1. Static: every location in the apex server block that forwards to the app, with its method rule,
#    must match EXPECTED below exactly. Adding a location, widening a path or allowing another
#    method fails here until this list is updated in the same change.
# 2. Live: builds the site image, runs it with an upstream that refuses connections, and checks
#    the claim and account cases. 502 means nginx forwarded the request to the app; 404 means it
#    did not.
#
# Needs bash, python3 and docker. Removes its own container and image by name when it finishes.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CONF="$ROOT/site/nginx/default.conf.template"
NAME="notavibe-route-check"
IMAGE="notavibe-route-check:local"
PORT=18089

# The apex locations that forward to the app, as "location <match> | <method rule or any>".
# The project-page rule (/{owner}/{repo}) is here too: its misses go to the app through @app.
EXPECTED='location = /auth/github/callback | GET|HEAD
location = /auth/github/login | GET|HEAD
location = /auth/logout | POST
location = /auth/logout/all | POST
location = /account | GET|HEAD
location = /account/delete | GET|HEAD|POST
location = /account/deleted | GET|HEAD
location = /claim | GET|HEAD
location = /stats.json | any
location @app | any
location ~ ^/(static/|og-card\.png$|methodology/?$|request(/|$)|api/v1/|sitemaps/) | any
location ~ ^/[^/]+/[^/]+/?$ | GET|HEAD
location ~ ^/[^/]+/[^/]+/claim$ | GET|HEAD|POST
location ~ ^/[^/]+/[^/]+/claim/check$ | GET|HEAD
location ~ ^/mcp(/|$) | any'

actual="$(python3 -I - "$CONF" <<'EOF'
import re, sys
src = open(sys.argv[1]).read()
# Only the apex server block: the one with default_server.
blocks = re.split(r"\nserver \{", src)
apex = next(b for b in blocks if "default_server" in b)
out = []
for m in re.finditer(r"^    (location [^{]+?) \{\n(.*?)^    \}", apex, re.S | re.M):
    head, body = m.group(1).strip(), m.group(2)
    if "app-proxy.inc" not in body and "@app" not in body:
        continue
    rule = re.search(r"\$request_method (!~|!=) \^?\(?([A-Z|]+)\)?\$?\)", body)
    out.append(f"{head} | {rule.group(2) if rule else 'any'}")
print("\n".join(out))
EOF
)"
actual="$(printf '%s\n' "$actual" | LC_ALL=C sort)"
expected="$(printf '%s\n' "$EXPECTED" | LC_ALL=C sort)"

if [ "$actual" != "$expected" ]; then
  echo "FAIL static: the app-forwarding locations changed. Update EXPECTED in bin/route-check.sh"
  echo "only if the change is meant to widen what the public can reach."
  diff <(printf '%s\n' "$expected") <(printf '%s\n' "$actual") || true
  exit 1
fi
echo "static: $(printf '%s\n' "$actual" | wc -l | tr -d ' ') app-forwarding locations, as expected"

cleanup() {
  docker rm -f "notavibe-route-check" >/dev/null 2>&1 || true
  docker image rm "notavibe-route-check:local" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build -q -f "$ROOT/site/Dockerfile" -t "$IMAGE" "$ROOT" >/dev/null
docker run -d --name "$NAME" -p "127.0.0.1:$PORT:8080" \
  -e APP_UPSTREAM=127.0.0.1:9 -e ORIGIN_TOKEN=route-check "$IMAGE" >/dev/null
for _ in $(seq 1 30); do
  curl -s -o /dev/null "http://127.0.0.1:$PORT/healthz" && break
  sleep 0.5
done

fail=0
check() {
  local method=$1 path=$2 want=$3 got
  got=$(curl -s -o /dev/null -w '%{http_code}' -X "$method" -H 'Host: notavibe.dev' "http://127.0.0.1:$PORT$path")
  if [ "$got" = "$want" ]; then
    printf 'ok    %-6s %-24s %s\n' "$method" "$path" "$got"
  else
    printf 'FAIL  %-6s %-24s got %s, want %s\n' "$method" "$path" "$got" "$want"
    fail=1
  fi
}

# Forwarded to the app.
check GET  /account              502
check GET  /account/delete       502
check POST /account/delete       502
check GET  /account/deleted      502
check POST /auth/logout/all      502
check GET  /claim                502
check GET  /o/r/claim            502
check POST /o/r/claim            502
check GET  /o/r/claim/check      502
# Not forwarded.
check POST /account              404
check PUT  /account/delete       404
check POST /account/deleted      404
check GET  /auth/logout/all      404
check GET  /o/r/claim/install    404
check GET  /search               404

exit $fail
