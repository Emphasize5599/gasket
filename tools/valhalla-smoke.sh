#!/usr/bin/env bash
# Real check of the Gasket Truck Routes image: install an area from Geofabrik, then ask for truck routes the way the
# phone does, through the companion's server in a second container on the same Docker network. Needs Docker.
# usage: tools/valhalla-smoke.sh <image> [area] [hills true|false] [from lat,lon] [to lat,lon] [minutes] [states, like "US-AR"]
# minutes = the public Valhalla server's time for the same truck route; ours must be within 10%.
set -euo pipefail
IMAGE=$1 AREA=${2:-us-arkansas} HILLS=${3:-false} FROM=${4:-34.7465,-92.2896} TO=${5:-36.0822,-94.1719} MINUTES=${6:-} STATES=${7:-}
NET=gasket-smoke WEB=gasket-valhalla_web_1 COMP=gasket-companion_web_1 DATA=$(mktemp -d) TOKEN=$(head -c 24 /dev/urandom | base64 | tr -d '/+=')
loc() { echo "{\"lat\":${1%,*},\"lon\":${1#*,}}"; }
cleanup() { docker rm -f "$WEB" "$COMP" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; sudo rm -rf "$DATA" 2>/dev/null || true; }
trap cleanup EXIT
docker network create "$NET" >/dev/null
docker run -d --init --name "$WEB" --network "$NET" -p 127.0.0.1:3000:3000 -v "$DATA:/data" "$IMAGE" >/dev/null
docker run -d --name "$COMP" --network "$NET" -p 127.0.0.1:3001:3001 -e TOKEN="$TOKEN" -v "$PWD/umbrel-store/gasket-companion:/app:ro" node:22-bookworm-slim \
  node -e "require('/app/server.js').createServer(process.env.TOKEN).listen(3001)" >/dev/null
local_status() { curl -sf http://127.0.0.1:3000/local/status; }
ask() { local p=$1; shift; curl -s -w '\n%{http_code}' -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' "http://127.0.0.1:3001/v1/valhalla/$p" "$@"; }
for _ in $(seq 60); do local_status >/dev/null && curl -s -o /dev/null http://127.0.0.1:3001/v1/valhalla/status && break; sleep 1; done
echo "== machine"; local_status | jq -c .system
echo "== before a map"; ask status; echo; ask route -d '{}'; echo
echo "== installing $AREA (hills $HILLS)"
curl -sf -X POST -H 'X-Gasket: 1' -d "{\"area\":\"$AREA\",\"hills\":$HILLS,\"confirm\":true}" http://127.0.0.1:3000/local/start; echo
last=
while :; do
  s=$(local_status); st=$(jq -r .state <<<"$s"); step=$(jq -r '.building.step // ""' <<<"$s")
  [ "${step%% (*}" = "$last" ] || { last=${step%% (*}; echo "$(date -u +%T) $step"; }
  # after an install the limits OpenStreetMap lacks are added, which takes a few seconds
  [ "$st" = ready ] && [ "$(jq -r .truckBans.state <<<"$s")" != adding ] && break
  if [ "$(jq -r '.failed.error // ""' <<<"$s")" ]; then jq .failed <<<"$s"; docker logs --tail 80 "$WEB"; exit 1; fi
  sleep 2
done
echo "== ready"; jq -c '{area,mapDate,elevation,valhalla,current}' <<<"$(local_status)"
docker exec "$WEB" sh -c 'ls -la /data/maps/*/; ps -o user= -p 1; cat /proc/1/cmdline | tr "\0" " "'; echo
docker stats --no-stream --format 'idle after build: {{.MemUsage}}' "$WEB"
TRUCK='"costing":"truck","costing_options":{"truck":{"height":4.11,"width":2.59,"length":22,"weight":36.28,"axle_count":5}}'
echo "== status through the companion"; ask status | tee /tmp/status; echo; grep -q '"state":"ready"' /tmp/status
echo "== truck route $FROM to $TO"
/usr/bin/time -f 'took %es' curl -s -o /tmp/route.json -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:3001/v1/valhalla/route" -d "{\"locations\":[$(loc "$FROM"),$(loc "$TO")],$TRUCK,\"units\":\"miles\"}"
jq -ce '.trip.summary | {miles:.length, minutes:(.time/60|floor), has_toll}' /tmp/route.json
echo "== trace_attributes along it"
jq -c "{encoded_polyline:.trip.legs[0].shape,shape_match:\"edge_walk\",$TRUCK,filters:{action:\"include\",attributes:[\"edge.length\",\"edge.speed_limit\",\"edge.weighted_grade\",\"edge.truck_route\",\"edge.speed\",\"edge.road_class\",\"node.admin_index\",\"admin.country_code\",\"admin.state_code\"]}}" /tmp/route.json >/tmp/trace.json
curl -s -o /tmp/edges.json -w '%{http_code}\n' -H "Authorization: Bearer $TOKEN" http://127.0.0.1:3001/v1/valhalla/trace_attributes -d @/tmp/trace.json
jq -ce '{edges:(.edges|length), km:([.edges[].length]|add|floor), km_with_limit:([.edges[]|select(.speed_limit!=null)|.length]|add|floor), grades:([.edges[].weighted_grade]|unique|length)}' /tmp/edges.json
echo "== borders and travel time"
jq -c '{admins, speeds_kmh:([.edges[]|{c:.road_class,s:.speed,l:.length}]|group_by(.c)|map({(.[0].c):((map(.s*.l)|add)/(map(.l)|add)|round)})|add)}' /tmp/edges.json
got=$(jq -r '[.admins[]|(.country_code//"?")+"-"+(.state_code//"?")]|unique|join(" ")' /tmp/edges.json)
if [ -n "$STATES" ]; then [ "$got" = "$STATES" ] || { echo "expected $STATES, got $got"; exit 1; }; fi
if [ -n "$MINUTES" ]; then
  jq -c --argjson m "$MINUTES" '(.trip.summary.time/60) as $t | {minutes:($t|round), public:$m, ok:($t>$m*0.9 and $t<$m*1.1)}' /tmp/route.json | tee /tmp/minutes.json
  jq -e .ok /tmp/minutes.json >/dev/null || { echo "travel time is off"; exit 1; }
fi
echo "== the phone's planner"; TOKEN="$TOKEN" node tools/valhalla-planner-check.js http://127.0.0.1:3001 "$FROM" "$TO"
echo "== off the map (Denver)"; ask route -d "{\"locations\":[$(loc "$FROM"),{\"lat\":39.74,\"lon\":-104.99}],$TRUCK}" | tee /tmp/off; echo; grep -q valhalla_area /tmp/off
echo "== wrong token"; test "$(curl -s -o /dev/null -w '%{http_code}' -H 'Authorization: Bearer nope' http://127.0.0.1:3001/v1/valhalla/status)" = 401 && echo 401
echo "== after a restart"; docker restart "$WEB" >/dev/null; for _ in $(seq 60); do [ "$(local_status | jq -r .state)" = ready ] && break; sleep 1; done; test "$(local_status | jq -r .state)" = ready && echo ready
docker stop "$WEB" >/dev/null; echo "== app stopped"; ask route -d '{}' | tee /tmp/gone; echo; grep -q valhalla_not_installed /tmp/gone
echo "smoke test passed"
