#!/usr/bin/env bash
# Adds the truck bans to a real map the way an update does, and checks every road and long hop on it afterwards.
# The same OpenStreetMap download is built with the rules of 0.1.1 (none of ours), of 0.1.2, and of today.
# Needs Docker, Node and, for "major", osmium-tool. usage, in this order:
#   tools/valhalla-bans-maps.sh fetch <work folder> <Geofabrik path> [all | major]   does nothing when the download is already there
#   tools/valhalla-bans-maps.sh map <work folder> <image> <0.1.1 | 0.1.2 | today>    builds one map, adds the bans, checks it
#   tools/valhalla-bans-maps.sh app <work folder> <image> <variant>                  runs the app on that map, as it was before the bans
# major: only roads from motorway down to tertiary, with their ramps. All long hops run over those, so a whole country fits.
# OLD=<folder of an older bans.js and bans.json>: what those say on the same map, for comparison only.
set -euo pipefail
DO=$1 W=$2
HERE=$(cd "$(dirname "$0")/.." && pwd) APP=$HERE/umbrel-store/gasket-valhalla; export NODE_OPTIONS=--max-old-space-size=12000
say() { echo "== $(date -u +%T) $*"; }
mkdir -p "$W/osm"; chmod 777 "$W"; df -h "$W" | tail -1; free -g | sed -n 2,3p; bad=0
if [ "$DO" = fetch ]; then
AREA=$3 ROADS=${4:-all}
[ ! -s "$W/osm/a.osm.pbf" ] || { say "already downloaded"; ls -la "$W/osm"; exit 0; }
say "download $AREA"
for t in 1 2 3 4 5 6; do curl -fL --connect-timeout 30 --speed-limit 50000 --speed-time 60 -C - -sS -A gasket-valhalla -o "$W/part.osm.pbf" "https://download.geofabrik.de/$AREA-latest.osm.pbf" && break; [ "$t" = 6 ] && exit 1; sleep $((t * 30)); done
if [ "$ROADS" = major ]; then
  say "keep the major roads"; k=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link
  osmium tags-filter "$W/part.osm.pbf" "w/highway=$k" w/route=ferry -o "$W/b.osm.pbf" --overwrite; mv "$W/b.osm.pbf" "$W/part.osm.pbf"
fi
mv "$W/part.osm.pbf" "$W/osm/a.osm.pbf"; ls -la "$W/osm"; exit 0
fi

IMAGE=$3 v=$4
if [ "$DO" = map ]; then
docker run --rm --entrypoint cat ghcr.io/emphasize5599/gasket-valhalla:0.1.2 /app/graph.lua > "$W/0.1.2.lua"
docker run --rm --entrypoint cat "$IMAGE" /app/graph.lua > "$W/today.lua"
sed '/^-- Appended to Valhalla/,$d' "$W/today.lua" > "$W/0.1.1.lua"
cmp -s "$W/0.1.1.lua" "$W/today.lua" && { echo "the rules are missing from this image"; exit 1; }; cmp -s "$W/0.1.2.lua" "$W/today.lua" && { echo "0.1.2 has today's rules?"; exit 1; }
cat > "$W/go.sh" <<'X'
set -e; cd /w; v=$1; cp /app/borders.sqlite b.sqlite
valhalla_build_config --mjolnir-tile-dir /w/tiles --mjolnir-tile-extract "/w/$v.tar" --mjolnir-admin /w/b.sqlite | jq --arg l "/w/$v.lua" '.mjolnir.graph_lua_name=$l|del(.mjolnir.timezone,.additional_data.elevation)' > c.json
{ valhalla_build_tiles -c c.json osm/a.osm.pbf && valhalla_build_extract -c c.json -O; } > log 2>&1 || { tail -30 log; exit 1; }
rm -rf tiles *.bin; chmod a+rw "$v.tar"
X
  say "build with the rules of $v"; docker run --rm --user 0 -v "$W:/w" --entrypoint bash "$IMAGE" /w/go.sh "$v"; ls -la "$W/$v.tar"; df -h "$W" | tail -1
  case $v in 0.1.1) parts=all ;; 0.1.2) parts=semi ;; *) parts=sourced ;; esac
  T="$W/$v.tar" U="$W/undo-$v"
  say "$v as built"; node "$HERE/tools/valhalla-bans.js" hops "$T" | tee "$W/built" || true; own=$(sed -n 's/.*only for deliveries: \([0-9]*\),.*/\1/p' "$W/built")
  if [ -n "${OLD:-}" ]; then
    say "$v with the older bans.js"
    if node "$OLD/bans.js" "$T" "$OLD/bans.json" "$U" '' $parts; then node "$HERE/tools/valhalla-bans.js" hops "$T" || true; node "$OLD/bans.js" "$T" "$OLD/bans.json" "$U" undo; fi
  fi
  say "$v with today's bans.js ($parts)"
  /usr/bin/time -f 'took %es, %M KB of memory' node "$APP/bans.js" "$T" "$APP/bans.json" "$U" '' $parts | tee "$W/said.json" || exit 1
  jq -e '.strict == null' "$W/said.json" >/dev/null || { echo "FAILED: only without the higher limits"; bad=1; }
  node "$HERE/tools/valhalla-bans.js" hops "$T" "$own" || { echo "looser hops on $v"; bad=1; }; node "$HERE/tools/valhalla-bans.js" sum "$T" "$W/limits-$v.json"
  [ $bad = 0 ]; exit
fi

say "the app on the $v map, before the bans"
D="$W/data"; mkdir -p "$D/maps/x-1"; node "$APP/bans.js" "$W/$v.tar" "$APP/bans.json" "$W/undo-$v" undo; mv "$W/$v.tar" "$D/maps/x-1/valhalla_tiles.tar"
printf 'x\n1\n -179 15\n -50 15\n -50 75\n -179 75\nEND\nEND\n' > "$D/maps/x-1/area.poly"
docker run --rm --entrypoint sh "$IMAGE" -c 'valhalla_build_config --mjolnir-tile-dir /data/maps/x-1/none --mjolnir-tile-extract /data/maps/x-1/valhalla_tiles.tar' | jq 'del(.mjolnir.timezone,.mjolnir.admin,.additional_data.elevation) | .httpd.service.listen="tcp://127.0.0.1:8012"' > "$D/maps/x-1/valhalla.json" # the port server.js expects; 8002 is the app's own
limits=0; [ "$v" = 0.1.2 ] && limits=1; [ "$v" = today ] && limits=2
jq -n --argjson l $limits '{area:"us",name:"Test",dir:"x-1",config:"/data/maps/x-1/valhalla.json",borders:1,elevation:false,mapDate:"2026-12-22T00:00:00.000Z",builtAt:"2026-12-22T00:00:00.000Z",mapBytes:1,measured:{}} + (if $l>0 then {truckLimits:$l} else {} end)' > "$D/current.json"
sudo chown -R 1000:1000 "$D"
docker run -d --init --name bans-map -p 127.0.0.1:3000:3000 -p 127.0.0.1:8002:8002 -v "$D:/data" "$IMAGE" >/dev/null; trap 'docker rm -f bans-map >/dev/null 2>&1 || true' EXIT
for _ in $(seq 900); do s=$(curl -sf http://127.0.0.1:3000/local/status || echo '{}'); case $(jq -r '.truckBans.state // ""' <<<"$s") in checked | not_checked) break ;; esac; sleep 2; done
jq -c '{state,truckBans,warning,current}' <<<"$s"; docker logs --tail 20 bans-map
jq -e '.state=="ready" and .truckBans.state=="checked" and .truckBans.message==null and .warning==null' <<<"$s" >/dev/null || { echo "FAILED: the app did not add the bans"; bad=1; }
# Informative: a 72 ft semi over CA 152 (Hecker Pass), CA 175 and WY 22, when those are on the map.
for p in 'CA 152|36.9150,-121.7560|37.0050,-121.5680' 'CA 175|38.9730,-123.1160|39.0430,-122.9160' 'WY 22|43.4799,-110.7624|43.6000,-111.1100'; do IFS='|' read -r n f t <<<"$p"
  curl -s http://127.0.0.1:8002/route -d "{\"locations\":[{\"lat\":${f%,*},\"lon\":${f#*,}},{\"lat\":${t%,*},\"lon\":${t#*,}}],\"units\":\"miles\",\"costing\":\"truck\",\"costing_options\":{\"truck\":{\"height\":4.11,\"width\":2.59,\"length\":21.95,\"weight\":36.28,\"axle_count\":5}}}" | jq -c --arg n "$n" '[$n, .gasket.truckBans.state, .trip.summary.length // .error]'; done
# I-95 between the George Washington Bridge and Hunts Point: which heights are left there, and a 13 ft 6 in truck both ways.
node "$HERE/tools/valhalla-bans.js" heights "$D/maps/x-1/valhalla_tiles.tar" 411 40.805,-73.975,40.862,-73.835 || true
for p in 'east|40.8545,-73.9700|40.8095,-73.8803' 'west|40.8095,-73.8803|40.8545,-73.9700' 'through east|40.8545,-73.9700|40.8890,-73.8180' 'through west|40.8890,-73.8180|40.8545,-73.9700'; do IFS='|' read -r n f t <<<"$p"; for h in 3.0 4.06 4.11 4.27; do
  curl -s http://127.0.0.1:8002/route -d "{\"locations\":[{\"lat\":${f%,*},\"lon\":${f#*,}},{\"lat\":${t%,*},\"lon\":${t#*,}}],\"units\":\"miles\",\"costing\":\"truck\",\"costing_options\":{\"truck\":{\"height\":$h,\"width\":2.59,\"length\":21.95,\"weight\":36.28,\"axle_count\":5}}}" | jq -c --arg n "I-95 Bronx $n, $h m" '[$n, .trip.summary.length // .error, ([.trip.legs[]?.maneuvers[].street_names[]?] | unique | map(select(test("^I |Bruckner|Cross Bronx"))))]'; done; done
[ $bad = 0 ] && say "all good" || { say "FAILED"; exit 1; }
