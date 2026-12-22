#!/usr/bin/env bash
# Compare two deployments of notavibe.dev path by path: today's Worker + Pages, and the site container.
#
#   bin/site-parity.sh https://notavibe.dev https://<new-origin>
#   HOST_B=notavibe.dev bin/site-parity.sh https://notavibe.dev http://localhost:18080
#
# For each path it compares the status, the security and caching headers, and a SHA-256 of the body,
# and prints SAME or DIFF per field. Exit status is the number of paths with any DIFF (0 = parity).
# HOST_A / HOST_B send a Host header to that side (for a port-forward or a bare IP).
# SKIP_MCP=1 leaves out the two /mcp requests (POST /mcp runs a real MCP initialize on the app).
#
# Expected differences: /stats.json and /mcp bodies are live data, so only their status and headers
# mean anything. HTML bodies match only when both sides were built from the same commit (?v=<sha12>).
set -u

if [ $# -ne 2 ]; then
  echo "usage: $0 <base-url-A> <base-url-B>" >&2
  exit 2
fi
A=${1%/}
B=${2%/}

HEADERS="content-type location content-security-policy content-security-policy-report-only
x-content-type-options referrer-policy x-frame-options permissions-policy
access-control-allow-origin cache-control"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

INIT='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"site-parity","version":"1"}}}'

# fetch <side> <base> <host> <method> <path> [body]
fetch() {
  local side=$1 base=$2 host=$3 method=$4 path=$5 body=${6:-}
  local args=(-s -o "$TMP/$side.body" -D "$TMP/$side.head" -X "$method" --max-time 20)
  [ -n "$host" ] && args+=(-H "Host: $host")
  if [ -n "$body" ]; then
    args+=(-H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" --data "$body")
  fi
  curl "${args[@]}" "$base$path" >/dev/null 2>&1 || : >"$TMP/$side.head"
}

# field <side> <name>: status line code, a header's value, or the body hash
field() {
  local side=$1 name=$2
  case $name in
    status) awk 'toupper($1) ~ /^HTTP/ {c=$2} END {print c}' "$TMP/$side.head" ;;
    body) shasum -a 256 "$TMP/$side.body" 2>/dev/null | cut -c1-16 ;;
    *) tr -d '\r' <"$TMP/$side.head" | awk -v n="$name" 'BEGIN{IGNORECASE=1} tolower($0) ~ "^"n":" {sub(/^[^:]*:[ \t]*/, ""); v=$0} END {print v}' ;;
  esac
}

diffs=0
check() {
  local label=$1 method=$2 path=$3 body=${4:-}
  fetch a "$A" "${HOST_A:-}" "$method" "$path" "$body"
  fetch b "$B" "${HOST_B:-}" "$method" "$path" "$body"
  local bad=0 out="" name va vb
  for name in status $HEADERS body; do
    va=$(field a "$name"); vb=$(field b "$name")
    [ -z "$va$vb" ] && continue
    if [ "$va" = "$vb" ]; then
      out+="    SAME $name: ${va:0:100}"$'\n'
    else
      bad=1
      out+="    DIFF $name"$'\n'"      A: ${va:0:200}"$'\n'"      B: ${vb:0:200}"$'\n'
    fi
  done
  if [ $bad -eq 0 ]; then echo "SAME  $label"; else echo "DIFF  $label"; diffs=$((diffs + 1)); fi
  printf '%s' "$out"
}

check "GET /"                     GET  /
check "GET /privacy/"             GET  /privacy/
check "GET /privacy (redirect)"   GET  /privacy
check "GET a stylesheet"          GET  /styles/hashicorp-tokens.css
check "GET /prototype.html"       GET  /prototype.html
check "GET a project page"        GET  /react/react
check "GET a missing project"     GET  /notavibe-parity/no-such-repo-zz
check "GET a missing site path"   GET  /notavibe-parity-missing
check "GET /stats.json"           GET  /stats.json
check "GET /request"              GET  /request
check "GET /methodology"          GET  /methodology
check "GET /sitemaps/projects.xml" GET /sitemaps/projects.xml
if [ "${SKIP_MCP:-0}" != 1 ]; then
  check "GET /mcp"                GET  /mcp
  check "POST /mcp initialize"    POST /mcp "$INIT"
fi

echo
echo "$diffs path(s) differ"
exit "$diffs"
