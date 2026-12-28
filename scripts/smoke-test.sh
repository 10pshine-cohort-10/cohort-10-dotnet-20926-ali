#!/usr/bin/env bash
# Starts the API and walks through sign-up, login and the dashboard. Run from backend/.
set -euo pipefail

# A different port each run, so another run or a local API is not picked up by mistake.
base=http://localhost:${SMOKE_PORT:-$((20000 + RANDOM % 20000))}
# No request may hang the run.
curl() { command curl --connect-timeout 5 --max-time 30 "$@"; }
# Otherwise another server could answer in place of the one started here.
if curl -s "$base/health" >/dev/null; then echo "$base is already in use" >&2; exit 1; fi
dotnet run --no-build --project src/TaskManagement.Api -- --urls "$base" &
api=$!
trap 'kill $api 2>/dev/null' EXIT

ready=false
for _ in $(seq 30); do
  kill -0 $api 2>/dev/null || { echo "API stopped while starting" >&2; exit 1; }
  if curl -sf "$base/health" >/dev/null; then ready=true; break; fi
  sleep 2
done
$ready || { echo "API did not become healthy" >&2; exit 1; }

user='{"fullName":"Smoke Test","email":"smoke-'"$(date +%s)-$RANDOM"'@example.com","password":"Passw0rd!"}'
curl -sf -H 'Content-Type: application/json' -d "$user" "$base/api/auth/register" >/dev/null
token=$(curl -sf -H 'Content-Type: application/json' -d "$user" "$base/api/auth/login" | jq -r .token)
curl -sf -H "Authorization: Bearer $token" "$base/api/tasks/summary" | jq -e '.total == 0'
