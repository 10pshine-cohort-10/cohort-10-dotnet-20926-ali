#!/usr/bin/env bash
# Starts the API and walks through sign-up, login and the dashboard. Run from backend/.
set -euo pipefail

base=http://localhost:5014
# No request may hang the run.
curl() { command curl --connect-timeout 5 --max-time 30 "$@"; }
dotnet run --no-build --project src/TaskManagement.Api &
api=$!
trap 'kill $api' EXIT

ready=false
for _ in $(seq 30); do
  if curl -sf "$base/health" >/dev/null; then ready=true; break; fi
  sleep 2
done
$ready || { echo "API did not become healthy" >&2; exit 1; }

user='{"fullName":"Smoke Test","email":"smoke-'"$(date +%s)-$RANDOM"'@example.com","password":"Passw0rd!"}'
curl -sf -H 'Content-Type: application/json' -d "$user" "$base/api/auth/register" >/dev/null
token=$(curl -sf -H 'Content-Type: application/json' -d "$user" "$base/api/auth/login" | jq -r .token)
curl -sf -H "Authorization: Bearer $token" "$base/api/tasks/summary" | jq -e '.total == 0'
