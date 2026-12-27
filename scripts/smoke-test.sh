#!/usr/bin/env bash
# Calls a running API to check the main paths on a real SQL Server.
set -euo pipefail

base=http://localhost:5014
json='Content-Type: application/json'
# No request may hang the run.
curl() { command curl --connect-timeout 5 --max-time 30 "$@"; }

ready=false
for _ in $(seq 30); do
  if curl -sf "$base/health" >/dev/null; then ready=true; break; fi
  sleep 2
done
$ready || { echo "API did not become healthy" >&2; exit 1; }

user='{"fullName":"Smoke Test","email":"smoke-'"$(date +%s)-$RANDOM"'@example.com","password":"Passw0rd!"}'
curl -sf -H "$json" -d "$user" "$base/api/auth/register" >/dev/null
token=$(curl -sf -H "$json" -d "$user" "$base/api/auth/login" | jq -r .token)
auth="Authorization: Bearer $token"

curl -sf -H "$auth" "$base/api/tasks/summary" | jq -e '.total == 0'

task='{"title":"100% [done] _ok","priority":"High","dueDate":"2027-01-11","categoryId":1}'
id=$(curl -sf -H "$auth" -H "$json" -d "$task" "$base/api/tasks" | jq -r .id)

# Wildcard characters must be searched as typed on SQL Server too.
curl -sf -G -H "$auth" --data-urlencode 'search=% [done] _' "$base/api/tasks" | jq -e '.total == 1'
curl -sf -G -H "$auth" --data-urlencode 'search=%x' "$base/api/tasks" | jq -e '.total == 0'
curl -sf -H "$auth" "$base/api/tasks/$id" | jq -e '.dueDate == "2027-01-11" and (.createdAt | endswith("Z"))'
curl -sf -X PATCH -H "$auth" -H "$json" -d '{"status":"Completed"}' "$base/api/tasks/$id/status" >/dev/null
curl -sf -H "$auth" "$base/api/tasks?status=Completed&page=1&pageSize=1" | jq -e '.total == 1'
curl -sf -H "$auth" "$base/api/tasks/export" | grep -F '100% [done] _ok' >/dev/null
printf 'Title,DueDate\nImported,2027-01-11\n' |
  curl -sf -H "$auth" -F 'file=@-;filename=tasks.csv' "$base/api/tasks/import" | jq -e '.imported == 1'
curl -sf -X DELETE -H "$auth" "$base/api/tasks/$id"
curl -sf -H "$auth" "$base/api/users/me" | jq -e '.role == "User"'
