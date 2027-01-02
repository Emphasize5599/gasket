'use strict';
// Railroad bridges over roads, from an OpenStreetMap file instead of a query server (docs/RAIL_BRIDGES.md, "From a map file").
//   node tools/rail-from-map.js DIR FILE.osm.pbf [name]      needs osmium-tool
// Writes the four files tools/gen-rail-bridges.js reads: pairs.tsv, heights.tsv, tags.json, level.tsv (where roads cross tracks on the level). Call it once per map with another name:
// what was found in each is kept in DIR/part-NAME.json and joined, so a bridge on a border that is in two maps counts once.
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process'), { crossings, beneath, RAILS, ROADS, KEYS } = require('./gen-rail-bridges.js');
const CELL = 0.01, cells = (a, b, pad = 0) => { const o = [], y0 = Math.floor((Math.min(a[1], b[1]) - pad) / CELL), y1 = Math.floor((Math.max(a[1], b[1]) + pad) / CELL), x0 = Math.floor((Math.min(a[0], b[0]) - pad) / CELL), x1 = Math.floor((Math.max(a[0], b[0]) + pad) / CELL); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.push((y + 9000) * 36000 + x + 18000); return o; };
const pick = (p, keys) => Object.fromEntries(keys.filter(k => p[k] != null).map(k => [k, p[k]]));

/** The join, fed line by line. rail(x) first, then road(x), both as osmium's GeoJSON features; done() -> {pairs, tags, heights}. */
function join() {
  const grid = new Map(), pairs = [], tags = {}, heights = {}, level = []; let rails = 0, roads = 0;
  return {
    rail(f) {
      const p = f.properties, c = f.geometry.coordinates; if (!RAILS.includes(p.railway) || !p.bridge || p.bridge === 'no') return;
      const la = c.map(q => q[1]), ln = c.map(q => q[0]), y = (Math.min(...la) + Math.max(...la)) / 2, x = (Math.min(...ln) + Math.max(...ln)) / 2; if (!(x > -180 && x < -52 && y > 17 && y < 72)) return;      // the same box as the query's
      const b = { id: p['@id'], p, c }; rails++; for (let i = 1; i < c.length; i++) for (const k of cells(c[i - 1], c[i], 1.5e-4)) { const l = grid.get(k); if (!l) grid.set(k, [b]); else if (!l.includes(b)) l.push(b); }
    },
    road(f) {
      const p = f.properties, c = f.geometry.coordinates, near = new Set(); roads++; if (!ROADS.includes(p.highway)) return;
      for (let i = 1; i < c.length; i++) for (const k of cells(c[i - 1], c[i])) { const l = grid.get(k); if (l) l.forEach(b => near.add(b)); }
      for (const b of near) { if (b.id === p['@id'] || !crossings(b.c, c).length && !beneath(b.c, c).some(s => s.on)) continue; pairs.push([b.id, b.p.railway, p['@id'], p.highway, b.c, c]); tags[b.id] = pick(b.p, KEYS); tags[p['@id']] = pick(p, KEYS); if (p.maxheight) heights[p['@id']] = [p.highway, p.maxheight]; }
    },
    /** A point of the map where tracks are marked as crossed on the level: kept when it is on one of the bridges. */
    point(f) { const c = f.geometry.coordinates, is = p => Math.abs(p[0] - c[0]) < 1e-6 && Math.abs(p[1] - c[1]) < 1e-6; if ((grid.get(cells(c, c)[0]) || []).some(b => b.c.some(is))) level.push([f.properties['@id'], c]); },
    done: () => ({ pairs, tags, heights, level, rails, roads })
  };
}
/** Parts of several maps -> the three files' contents. */
function files(parts) {
  const url = i => '<https://www.openstreetmap.org/way/' + i + '>', q = s => '"' + String(s).replace(/[\t\r\n]+/g, ' ') + '"', wkt = c => '"LINESTRING(' + c.map(p => p.join(' ')).join(',') + ')"', seen = new Map(), tags = {}, heights = {}, level = new Map();
  for (const p of parts) { p.pairs.forEach(x => seen.set(x[0] + ' ' + x[2], x)); Object.assign(tags, p.tags); Object.assign(heights, p.heights); (p.level || []).forEach(([i, c]) => level.set(i, c)); }
  return { 'pairs.tsv': ['?r\t?k\t?w\t?hw\t?g\t?wg'].concat([...seen.values()].map(x => [url(x[0]), q(x[1]), url(x[2]), q(x[3]), wkt(x[4]), wkt(x[5])].join('\t'))).join('\n') + '\n', 'heights.tsv': ['?r\t?hw\t?m'].concat(Object.entries(heights).map(([i, [hw, m]]) => [url(i), q(hw), q(m)].join('\t'))).join('\n') + '\n', 'tags.json': JSON.stringify(tags), 'level.tsv': ['?n\t?wg'].concat([...level].map(([i, c]) => '<https://www.openstreetmap.org/node/' + i + '>\t"POINT(' + c.join(' ') + ')"')).join('\n') + '\n' };
}
module.exports = { join, files };

if (require.main === module) (async () => {
  const [dir, pbf, name = 'map'] = process.argv.slice(2); if (!pbf) throw Error('See the top of this file'); fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now(), tmp = f => path.join(dir, 'tmp-' + f), osmium = (...a) => execFileSync('osmium', a, { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim(), say = s => console.log('railroad bridges, ' + name + ': ' + s + ' (' + Math.round((Date.now() - t0) / 1000) + ' s)');
  // where the points are goes into a file (about 16 bytes each): all US roads in memory were too much for GitHub's 16 GB (2027-01-01).
  // A closed way marked as an area comes out as a polygon and is left out; a road that is just a loop is a line and counts
  const read = (file, each, what = 'linestring') => new Promise((ok, no) => {
    fs.rmSync(tmp('nodes'), { force: true }); const p = spawn('osmium', ['export', '--no-progress', '-i', 'sparse_file_array,' + tmp('nodes'), '-f', 'geojsonseq', '--geometry-types=' + what, '-a', 'id', '-o', '-', file], { stdio: ['ignore', 'pipe', 'inherit'] });
    require('readline').createInterface({ input: p.stdout, crlfDelay: Infinity }).on('line', l => { const i = l.indexOf('{'); if (i >= 0) each(JSON.parse(l.slice(i))); }).on('close', () => p.exitCode == null ? p.on('close', c => c ? no(Error('osmium export stopped with ' + c)) : ok()) : p.exitCode ? no(Error('osmium export stopped with ' + p.exitCode)) : ok()); p.on('error', no);
  });
  try {
    const day = osmium('fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf) || osmium('fileinfo', '-g', 'header.option.timestamp', pbf), J = join();
    osmium('tags-filter', '--no-progress', '-O', '-o', tmp('a.osm.pbf'), pbf, 'w/railway=' + RAILS.join()); osmium('tags-filter', '--no-progress', '-O', '-o', tmp('b.osm.pbf'), tmp('a.osm.pbf'), 'w/bridge'); await read(tmp('b.osm.pbf'), J.rail); say(J.done().rails + ' bridges');
    osmium('tags-filter', '--no-progress', '-O', '-o', tmp('l.osm.pbf'), pbf, 'n/railway=level_crossing,tram_level_crossing,crossing'); await read(tmp('l.osm.pbf'), J.point, 'point'); say(J.done().level.length + ' level crossings on them');
    osmium('tags-filter', '--no-progress', '-O', '-o', tmp('r.osm.pbf'), pbf, 'w/highway=' + ROADS.join()); say('roads taken out, ' + (fs.statSync(tmp('r.osm.pbf')).size / 1e9).toFixed(1) + ' GB'); await read(tmp('r.osm.pbf'), J.road);
    const d = J.done(); say(d.roads + ' roads, ' + d.pairs.length + ' pairs'); if (!d.pairs.length) throw Error('no railroad bridge over a road: not a usable map'); fs.writeFileSync(path.join(dir, 'part-' + name + '.json'), JSON.stringify({ day, ...d }));
    const parts = fs.readdirSync(dir).filter(f => /^part-.*\.json$/.test(f)).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); for (const [f, s] of Object.entries(files(parts))) fs.writeFileSync(path.join(dir, f), s);
    const old = parts.map(p => new Date(p.day)).filter(x => x > 0).sort((a, b) => a - b)[0]; if (old) fs.utimesSync(path.join(dir, 'pairs.tsv'), old, old);      // the list's date is the map's
  } finally { fs.readdirSync(dir).filter(f => f.startsWith('tmp-')).forEach(f => fs.rmSync(path.join(dir, f))); }
})().catch(e => { console.error(e); process.exit(1); });
