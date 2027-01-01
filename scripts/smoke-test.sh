#!/usr/bin/env bash
# Starts the API and walks through sign-up, login and the dashboard. Run from backend/.
set -euo pipefail

# A different port each run, so another run or a local API is not picked up by mistake.
# The IPv4 address, not localhost, so that the API fails to start if the port is taken.
base=http://127.0.0.1:${SMOKE_PORT:-$((20000 + RANDOM % 20000))}
# No request may hang the run.
curl() { command curl --connect-timeout 5 --max-time 30 "$@"; }
log=$(mktemp)
dotnet run --no-build --project src/TaskManagement.Api -- --urls "$base" >"$log" 2>&1 &
api=$!
trap 'kill $api 2>/dev/null || true; cat "$log"; rm -f "$log"' EXIT

# Only the API started here writes to this log, so this line shows that it is the one on the port.
ready=false
for _ in $(seq 30); do
  kill -0 $api 2>/dev/null || { echo "API stopped while starting" >&2; exit 1; }
  if grep -qF "Now listening on: $base" "$log"; then ready=true; break; fi
  sleep 2
done
$ready || { echo "API did not start listening" >&2; exit 1; }
curl -sf "$base/health" >/dev/null

user='{"fullName":"Smoke Test","email":"smoke-'"$(date +%s)-$RANDOM"'@example.com","password":"Passw0rd!"}'
curl -sf -H 'Content-Type: application/json' -d "$user" "$base/api/auth/register" >/dev/null
token=$(curl -sf -H 'Content-Type: application/json' -d "$user" "$base/api/auth/login" | jq -r .token)
curl -sf -H "Authorization: Bearer $token" "$base/api/tasks/summary" | jq -e '.total == 0'
