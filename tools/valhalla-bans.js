'use strict';
// Makes and checks the truck ban list for installed maps (umbrel-store/gasket-valhalla/bans.js).
//   list <with our rules.tar> <without.tar> <version> <out.json>   what our rules add, road by road
//   apply <map.tar> <list.json>                                     adds it to a map
//   compare <a.tar> <b.tar>                                         are the limits on every road the same?
const fs = require('fs');
const B = require('../umbrel-store/gasket-valhalla/bans.js');
const [cmd, a, b, c, d] = process.argv.slice(2);

function* edges(file) {
  const fd = fs.openSync(file, 'r'), index = B.readIndex(fd);
  for (const [id, e] of index.at) {
    const t = B.readTile(fd, e), p = B.parse(t), by = new Map();
    for (const r of B.restrictions(t, p)) { if (!by.has(r.edge)) by.set(r.edge, []); by.get(r.edge).push(r); }
    yield { id, t, p, by };
  }
  fs.closeSync(fd);
}
const rec = (r) => [r.type, r.modes, r.except, String(r.value)];
const tileOf = (key, level) => { const [lat, lon] = key.split(',').map((x) => x / 1e6), s = [4, 1, 0.25][level]; return (Math.floor((lat + 90) / s) * (360 / s) + Math.floor((lon + 180) / s)) * 8 + level; };

if (cmd === 'list') {
  const read = (file, places) => {
    const ways = new Map();
    for (const { id, t, p, by } of edges(file)) for (const [n, rs] of by) {
      const e = p.edgeAt + n * B.EDGE; if (B.isShortcut(t, e)) continue;
      const i = B.infoAt(t, p, e), f = B.isForward(t, e) ? 1 : 0, w = B.wayId(t, i); if (!ways.has(w)) ways.set(w, new Map());
      for (const r of rs) ways.get(w).set([f, ...rec(r)].join('|'), [f, ...rec(r)]);
      if (places) { const ramp = (t.readUInt32LE(e + 20) >>> 8 & 63) === 1; if (!places.has(w)) places.set(w, new Set()); for (const k of B.shape(t, i, true)) for (const l of ramp ? [0, 1, 2] : [id & 7]) places.get(w).add(tileOf(k, l)); }
    }
    return ways;
  };
  const places = new Map(), ours = read(a, places), base = read(b), ways = {}, tiles = new Set();
  for (const [w, m] of ours) { const extra = [...m].filter(([k]) => !(base.get(w) && base.get(w).has(k))).map((x) => x[1]); if (extra.length) { ways[w] = extra; for (const t of places.get(w)) tiles.add(t); } }
  fs.writeFileSync(d, JSON.stringify({ version: c, tiles: [...tiles].sort((x, y) => x - y), ways }));
  console.log(`${Object.keys(ways).length} roads, ${tiles.size} tiles, ${fs.statSync(d).size} bytes, ${require('zlib').gzipSync(fs.readFileSync(d)).length} compressed`);
} else if (cmd === 'apply') {
  const t0 = Date.now(), list = JSON.parse(fs.readFileSync(b, 'utf8')), before = fs.statSync(a).size;
  const r = B.apply(a, list, (u) => fs.writeFileSync(a + '.undo', JSON.stringify(u)));
  console.log(JSON.stringify(Object.assign(r, { mapBytes: before, ms: Date.now() - t0, peakMemoryMB: Math.round(process.resourceUsage().maxRSS / 1024) })));
} else if (cmd === 'compare') {
  const sum = (file) => {
    const m = new Map(); let shortcuts = 0, limited = 0, tiles = 0;
    for (const { t, p, by } of edges(file)) { tiles++; for (let n = 0; n < p.edges; n++) { const e = p.edgeAt + n * B.EDGE; if (B.isShortcut(t, e)) { shortcuts++; if (by.has(n)) limited++; continue; } if (!by.has(n)) continue; const i = B.infoAt(t, p, e), f = B.isForward(t, e), s = B.shape(t, i, f); m.set([B.wayId(t, i), f, s[0], s[s.length - 1], s.length].join('|'), by.get(n).map((r) => rec(r).join(':')).sort().join(' ')); } }
    return { m, tiles, shortcuts, limited };
  };
  const x = sum(a), y = sum(b), bad = [];
  for (const [k, v] of x.m) if (y.m.get(k) !== v) bad.push(`${k}: ${v} / ${y.m.get(k) || 'none'}`);
  for (const [k, v] of y.m) if (!x.m.has(k)) bad.push(`${k}: none / ${v}`);
  console.log(`tiles ${x.tiles} / ${y.tiles}, roads with limits ${x.m.size} / ${y.m.size}, long hops ${x.shortcuts} (${x.limited} limited) / ${y.shortcuts} (${y.limited} limited), different: ${bad.length}`);
  bad.slice(0, 12).forEach((s) => console.log('  ' + s)); if (bad.length) process.exitCode = 1;
}
