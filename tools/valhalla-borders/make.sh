#!/usr/bin/env bash
# Makes borders.osm.pbf: complete borders of the US, Canada, Mexico and Greenland and their states, for the Gasket Truck
# Routes image. Run it again only to pick up border changes. Needs osmium-tool and python3.
# usage: tools/valhalla-borders/make.sh [north-america.osm.pbf, or borders already filtered from it]
# Without a file it downloads Geofabrik's North America map (about 20 GB). That map lacks the parts of the US border
# around the far islands; those few lines are fetched from OpenStreetMap itself.
set -euo pipefail
OUT=$(cd "$(dirname "$0")" && pwd)/borders.osm.pbf WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
SRC=${1:-}
if [ -z "$SRC" ]; then
  SRC=$WORK/na.osm.pbf
  curl -fL --connect-timeout 30 --speed-limit 50000 --speed-time 60 --retry 10 --retry-all-errors -C - -A gasket-valhalla -o "$SRC" https://download.geofabrik.de/north-america-latest.osm.pbf
fi
# One expression per country: a list with * in it matches nothing.
osmium tags-filter "$SRC" r/ISO3166-1=US,CA,MX,GL,BM,PM 'r/ISO3166-2=US-*' 'r/ISO3166-2=CA-*' 'r/ISO3166-2=MX-*' 'r/ISO3166-2=GL-*' -o "$WORK/a.osm.pbf"
osmium tags-filter -R "$WORK/a.osm.pbf" r/boundary=administrative -f opl -o "$WORK/rel.opl"
osmium cat "$WORK/a.osm.pbf" -t way -f opl -o "$WORK/way.opl"
python3 - "$WORK" <<'PY'
import re, sys, time, urllib.request, xml.etree.ElementTree as ET
work = sys.argv[1]
# US islands with their own ISO code that a North America map doesn't hold: Puerto Rico, US Virgin Islands
EXTRA = [4422604, 286898]
rels, tags = {}, {}
for l in open(work + '/rel.opl', encoding='utf-8'):
    f = l.rstrip('\n').split(' ')
    t = dict(x.split('=', 1) for x in next(x for x in f if x.startswith('T'))[1:].split(',') if '=' in x)
    if t.get('admin_level') not in ('2', '4'): continue
    i = int(f[0][1:]); tags[i] = t
    rels[i] = [int(m[1:].split('@')[0]) for m in next(x for x in f if x.startswith('M'))[1:].split(',') if m.startswith('w')]
count = {}
for i, t in tags.items():
    if t['admin_level'] == '4' and 'ISO3166-2' in t: count[t['ISO3166-2'][:2]] = count.get(t['ISO3166-2'][:2], 0) + 1
print('states', count)
if count.get('US', 0) < 51 or count.get('CA') != 13 or count.get('MX') != 32: sys.exit('states are missing')
have = {int(l.split(' ', 1)[0][1:]) for l in open(work + '/way.opl', encoding='utf-8')}
def get(path):
    for n in range(5):
        try:
            r = urllib.request.Request('https://api.openstreetmap.org/api/0.6/' + path, headers={'User-Agent': 'gasket-valhalla-borders'})
            with urllib.request.urlopen(r, timeout=60) as a: root = ET.fromstring(a.read())
            time.sleep(1); return root
        except Exception as e:
            print('retry', path[:40], e); time.sleep(10 * (n + 1))
    sys.exit('OpenStreetMap could not be reached')
found = {}
for i in EXTRA:
    if i in rels: continue
    r = get('relation/%d' % i).find('relation'); found[('relation', i)] = r
    rels[i] = [int(m.get('ref')) for m in r.findall('member') if m.get('type') == 'way']
missing = sorted({w for v in rels.values() for w in v} - have)
for i, v in rels.items():
    n = [w for w in v if w not in have]
    if n: print('relation', i, tags.get(i, {}).get('name', ''), 'missing', len(n), 'of', len(v))
box = {}
nodes = set()
for k in range(0, len(missing), 100):
    for w in get('ways?ways=' + ','.join(map(str, missing[k:k + 100]))).findall('way'):
        found[('way', int(w.get('id')))] = w; nodes.update(int(n.get('ref')) for n in w.findall('nd'))
nodes = sorted(nodes); lat = {}
for k in range(0, len(nodes), 700):
    for n in get('nodes?nodes=' + ','.join(map(str, nodes[k:k + 700]))).findall('node'): found[('node', int(n.get('id')))] = n; lat[int(n.get('id'))] = (float(n.get('lat')), float(n.get('lon')))
for w in missing:
    p = [lat[int(n.get('ref'))] for n in found[('way', w)].findall('nd')]
    print('added way %d near %.2f,%.2f (%d points)' % (w, p[0][0], p[0][1], len(p)))
root = ET.Element('osm', version='0.6')
for key in sorted(found, key=lambda k: (['node', 'way', 'relation'].index(k[0]), k[1])): root.append(found[key])
ET.ElementTree(root).write(work + '/extra.osm', encoding='utf-8')
open(work + '/ids', 'w').write('\n'.join('r%d' % i for i in sorted(rels)))
PY
osmium merge "$WORK/a.osm.pbf" "$WORK/extra.osm" -o "$WORK/m.osm.pbf"
# 1 = some members weren't found: border relations also list towns and label points, which aren't needed.
osmium getid -r -t -i "$WORK/ids" "$WORK/m.osm.pbf" -o "$WORK/f.osm.pbf" || { [ $? = 1 ] && [ -s "$WORK/f.osm.pbf" ]; }
osmium cat "$WORK/f.osm.pbf" -f opl,add_metadata=false -o "$WORK/f.opl"
python3 - "$WORK" <<'PY'
import sys
work = sys.argv[1]
want = {l.strip() for l in open(work + '/ids')}; seen = set(); ways = set(); need = {}
for l in open(work + '/f.opl', encoding='utf-8'):
    f = l.rstrip('\n').split(' ')
    if f[0][0] == 'w': ways.add(f[0])
    elif f[0][0] == 'r':
        seen.add(f[0]); need[f[0]] = {m.split('@')[0] for m in next(x for x in f if x.startswith('M'))[1:].split(',') if m.startswith('w')}
if want - seen: sys.exit('borders missing: %s' % sorted(want - seen))
gaps = {r: len(need[r] - ways) for r in want if need[r] - ways}
if gaps: sys.exit('borders with missing parts: %s' % gaps)
print('all %d borders have every part' % len(want))
PY
# Only the borders themselves keep their tags; editing history isn't needed.
osmium cat "$WORK/f.osm.pbf" -f pbf,add_metadata=false -o "$OUT" --overwrite
osmium check-refs "$OUT"
osmium fileinfo -e "$OUT" | grep -iE "number of|size" ; ls -la "$OUT"
