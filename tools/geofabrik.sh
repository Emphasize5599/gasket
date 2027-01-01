#!/usr/bin/env bash
# Downloads one Geofabrik map: tools/geofabrik.sh <area, e.g. north-america/us> <file>. Goes on where it stopped; six tries.
set -euo pipefail
rm -f "$2"
for t in 1 2 3 4 5 6; do curl -fL --connect-timeout 30 --speed-limit 50000 --speed-time 60 -C - -sS -A gasket-valhalla -o "$2" "https://download.geofabrik.de/$1-latest.osm.pbf" && exit 0; sleep $((t * 30)); done
echo "could not download $1"; exit 1
