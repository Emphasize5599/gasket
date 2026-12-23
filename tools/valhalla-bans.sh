#!/usr/bin/env bash
# Makes umbrel-store/gasket-valhalla/bans.json: what truck-limits.lua adds, road by road, for maps built without it.
# The tagged roads are built into a small map twice, with our rules and with Valhalla's own, and the difference is kept.
# Afterwards run tools/valhalla-semi-limits.js, which adds the limits for tractor-trailers and the sourced ones.
# Needs Docker, Node, osmium-tool, about 20 GB of disk and an hour or less, mostly downloading.
# usage: tools/valhalla-bans.sh <Gasket Truck Routes image> <out.json> <area.osm.pbf or Geofabrik path>...
#   e.g. tools/valhalla-bans.sh gasket-valhalla:test bans.json north-america/us north-america/canada
set -euo pipefail
IMAGE=$1 OUT=$2; shift 2
W=$(mktemp -d); chmod 777 "$W"; trap 'sudo rm -rf "$W"' EXIT
KEYS=(); for k in maxweight:hgv maxweightrating:hgv maxweightrating maxlength:hgv; do KEYS+=("w/$k" "w/$k:forward" "w/$k:backward"); done
n=0
for a in "$@"; do
  n=$((n + 1)); f=$a
  if [ ! -f "$a" ]; then
    f="$W/a.osm.pbf"; rm -f "$f"; ok=
    for t in 1 2 3 4 5 6; do curl -fL --connect-timeout 30 --speed-limit 50000 --speed-time 60 -C - -sS -A gasket-valhalla -o "$f" "https://download.geofabrik.de/$a-latest.osm.pbf" && ok=1 && break; sleep $((t * 30)); done
    [ "$ok" ] || { echo "could not download $a"; exit 1; }
  fi
  osmium tags-filter "$f" "${KEYS[@]}" w/hgv:conditional -o "$W/t.osm.pbf" --overwrite; osmium tags-filter "$W/t.osm.pbf" w/highway -o "$W/$n.osm.pbf"; rm -f "$W/a.osm.pbf" "$W/t.osm.pbf"
done
osmium merge "$W"/[0-9]*.osm.pbf -o "$W/roads.osm.pbf"; osmium fileinfo -e "$W/roads.osm.pbf" | grep -E "Number of (ways|nodes)"
cat > "$W/go.sh" <<'X'
set -e; cd /w
cp /app/graph.lua ours.lua; sed '/^-- Appended to Valhalla/,$d' /app/graph.lua > base.lua; cmp -s ours.lua base.lua && { echo "the rules are missing from this image"; exit 1; }
for v in ours base; do
  cp /app/borders.sqlite $v.sqlite
  valhalla_build_config --mjolnir-tile-dir /w/$v --mjolnir-tile-extract /w/$v.tar --mjolnir-admin /w/$v.sqlite | jq --arg l "/w/$v.lua" '.mjolnir.graph_lua_name=$l|del(.mjolnir.timezone,.additional_data.elevation)' > $v.json
  { valhalla_build_tiles -c $v.json roads.osm.pbf && valhalla_build_extract -c $v.json -O; } > $v.log 2>&1 || { tail -30 $v.log; exit 1; }
done
chmod -R a+rX /w
X
docker run --rm --user 0 -v "$W:/w" --entrypoint bash "$IMAGE" /w/go.sh
node "$(dirname "$0")/valhalla-bans.js" list "$W/ours.tar" "$W/base.tar" "$(date -u +%F)" "$OUT"
