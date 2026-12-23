#!/usr/bin/env bash
# Installs a small made-up map with the Gasket Truck Routes image and checks truck bans by time of day.
# Needs Docker, Node and osmium-tool. usage: tools/valhalla-truck-hours.sh <image> [folder: keep the map there and stop]
# UPGRADE_FROM=<image>: installs the map with that older image, then starts <image> on the same data folder.
set -euo pipefail
IMAGE=$1 WEB=gasket-hours DATA=$(mktemp -d)
trap 'docker rm -f "$WEB" >/dev/null 2>&1 || true; sudo rm -rf "$DATA"' EXIT
mkdir "$DATA/src"
node tools/valhalla-truck-hours.js map "$DATA/src"
osmium sort "$DATA/src/map.osm" -o "$DATA/src/map-latest.osm.pbf"
(cd "$DATA/src" && md5sum map-latest.osm.pbf > map-latest.osm.pbf.md5)
# The app downloads this map from a stand-in for Geofabrik inside the container.
cat > "$DATA/start.js" <<'JS'
const V = require('/app/server.js'), fs = require('fs'), http = require('http');
http.createServer((q, r) => {
  const f = '/data/src' + q.url;
  if (!/^\/[a-z.5-]+$/.test(q.url) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  const b = fs.readFileSync(f); r.writeHead(200, { 'Content-Length': b.length }); r.end(q.method === 'HEAD' ? undefined : b);
}).listen(9000, '127.0.0.1');
const app = V.createApp({ geofabrik: 'http://127.0.0.1:9000', areas: [{ id: 'made-up', name: 'Made-up map', path: 'map', bytes: 10000 }], bans: '/data/src/bans.json' });
app.boot(); app.ui.listen(3000, '0.0.0.0'); app.gateway.listen(8002, '0.0.0.0');
JS
cp tests/fixtures/valhalla/bans.json "$DATA/src/"
chmod -R a+rX "$DATA"
server() { docker run -d --init --name "$WEB" --entrypoint sh -p 127.0.0.1:3000:3000 -p 127.0.0.1:8002:8002 -v "$DATA:/data" -e GASKET_BUILD_LOG=1 "$1" -c \
  'mkdir -p /data/maps && chown 1000:1000 /data /data/maps && HOME=/tmp exec setpriv --reuid=1000 --regid=1000 --clear-groups node /data/start.js' >/dev/null; }
server "${UPGRADE_FROM:-$IMAGE}"
status() { curl -sf http://127.0.0.1:3000/local/status; }
for _ in $(seq 60); do status >/dev/null && break; sleep 1; done
curl -sf -X POST -H 'X-Gasket: 1' -d '{"area":"made-up","hills":false,"confirm":true}' http://127.0.0.1:3000/local/start; echo
for _ in $(seq 300); do
  s=$(status)
  [ "$(jq -r .state <<<"$s")" = ready ] && [ "$(jq -r '.truckBans.state // ""' <<<"$s")" != adding ] && break
  if [ "$(jq -r '.failed.error // ""' <<<"$s")" ]; then jq .failed <<<"$s"; docker logs --tail 80 "$WEB"; exit 1; fi
  sleep 1
done
[ "$(jq -r .state <<<"$s")" = ready ] || { echo "not ready after 5 minutes"; docker logs --tail 80 "$WEB"; exit 1; }
if [ "${UPGRADE_FROM:-}" ]; then
  docker stop "$WEB" >/dev/null; docker rm "$WEB" >/dev/null; before=$(sudo md5sum "$DATA"/maps/*/area.poly); server "$IMAGE"
  for _ in $(seq 90); do s=$(status || echo '{}'); [ "$(jq -r '.state + " " + .truckBans.state' <<<"$s")" = "ready checked" ] && break; sleep 1; done
  jq -c '{state, truckBans, warning, needsReinstall: .current.needsReinstall, building}' <<<"$s"; docker logs "$WEB"
  jq -e '.state == "ready" and .truckBans.state == "checked" and .warning == null and .current.needsReinstall == false and .building == null' <<<"$s" >/dev/null
  [ "$before" = "$(sudo md5sum "$DATA"/maps/*/area.poly)" ] # the same map folder, not a new install
fi
if [ "${2:-}" ]; then mkdir -p "$2"; sudo cp "$DATA"/maps/*/valhalla_tiles.tar "$DATA"/maps/*/valhalla.json "$2/"; sudo chmod -R a+rX "$2"; exit 0; fi
node tools/valhalla-truck-hours.js http://127.0.0.1:8002
