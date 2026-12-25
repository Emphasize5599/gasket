#!/usr/bin/env bash
# Installs New Mexico with the Gasket Truck Routes image and drives around Albuquerque's roads closed to trucks.
# Needs Docker and Node. usage: tools/valhalla-truck-bans.sh <image>
# UPGRADE_FROM=<image>: installs the map with that older image, then starts <image> on the same data folder. If that starts
# failing with no change here, the roads were probably redrawn in OpenStreetMap: make a new list with tools/valhalla-bans.sh.
set -euo pipefail
IMAGE=$1 WEB=gasket-bans DATA=$(mktemp -d)
trap 'docker rm -f "$WEB" >/dev/null 2>&1 || true; sudo rm -rf "$DATA"' EXIT
# New Mexico is only for this test, so it isn't in the app's list.
cat > "$DATA/start.js" <<'JS'
const V = require('/app/server.js');
// The map server sometimes refuses GitHub for a while: wait 30, 60 and 90 s between tries, not 5, 10 and 15.
const app = V.createApp({ retryMs: 30000, areas: [{ id: 'us-new-mexico', name: 'New Mexico', path: 'north-america/us/new-mexico', bytes: 137262825, check: [[35.0844, -106.6504, 'US', 'NM']] }] });
app.boot(); app.ui.listen(3000, '0.0.0.0'); app.gateway.listen(8002, '0.0.0.0');
JS
chmod 755 "$DATA"
server() { docker run -d --init --name "$WEB" --entrypoint sh -p 127.0.0.1:3000:3000 -p 127.0.0.1:8002:8002 -v "$DATA:/data" -e GASKET_BUILD_LOG=1 "$1" -c \
  'mkdir -p /data/maps && chown 1000:1000 /data /data/maps && HOME=/tmp exec setpriv --reuid=1000 --regid=1000 --clear-groups node /data/start.js' >/dev/null; }
server "${UPGRADE_FROM:-$IMAGE}"
status() { curl -sf http://127.0.0.1:3000/local/status; }
for _ in $(seq 60); do status >/dev/null && break; sleep 1; done
curl -sf -X POST -H 'X-Gasket: 1' -d '{"area":"us-new-mexico","hills":false,"confirm":true}' http://127.0.0.1:3000/local/start; echo
while :; do
  s=$(status)
  [ "$(jq -r .state <<<"$s")" = ready ] && [ "$(jq -r '.truckBans.state // ""' <<<"$s")" != adding ] && break
  if [ "$(jq -r '.failed.error // ""' <<<"$s")" ]; then jq .failed <<<"$s"; docker logs --tail 80 "$WEB"; exit 1; fi
  sleep 2
done
jq -c .current <<<"$s"
# 0.1.1 had no rules of ours, so its log doesn't name them.
[ "${UPGRADE_FROM:-}" ] || { docker logs "$WEB" >"$DATA.log" 2>&1; grep -m1 'Using LUA script' "$DATA.log"; rm -f "$DATA.log"; }
if [ "${UPGRADE_FROM:-}" ]; then
  docker stop "$WEB" >/dev/null; docker rm "$WEB" >/dev/null; server "$IMAGE"
  for _ in $(seq 120); do s=$(status || echo '{}'); [ "$(jq -r '.state + " " + .truckBans.state' <<<"$s")" = "ready checked" ] && break; sleep 1; done
  jq -c '{state, truckBans, warning, current, building}' <<<"$s"; docker logs "$WEB"
  jq -e '.state == "ready" and .truckBans.state == "checked" and .warning == null and .current.needsReinstall == false and .building == null' <<<"$s" >/dev/null
fi
node tools/valhalla-truck-bans.js http://127.0.0.1:8002
