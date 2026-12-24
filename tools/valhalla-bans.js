'use strict';
// Makes and checks the truck ban list for installed maps (umbrel-store/gasket-valhalla/bans.js).
//   list <with our rules.tar> <without.tar> <version> <out.json>   what our rules add, road by road
//   apply <map.tar> <list.json>                                     adds it to a map
//   hops <map.tar> [n]                                             is a long hop ever looser than a road under it?
//        n: this many may lack only a limit that also counts for deliveries. Valhalla keeps one limit of each kind for a hop
//        when it builds a map, so with two equal ones the stricter can be lost. That many the untouched map has.
//   sum <map.tar> <out.json>                                       the limits on every road, for compare
//   compare <a> <b> (map.tar or out.json)                                         are the limits on every road the same?
//   heights <map.tar> <cm> <south,west,north,east>                 main roads there with a lower height limit
const fs = require('fs');
const B = require('../umbrel-store/gasket-valhalla/bans.js');
const [cmd, a, b, c, d] = require.main === module ? process.argv.slice(2) : [];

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

/** Long hops against the roads under them. Every limit that lasts, for every kind of vehicle it is for. */
function hops(a) {
  const LASTING = [1, 2, 3, 4, 5, 9], under = new Map(); let checked = 0, limits = 0, strict = 0, exempt = 0; const bad = [];
  for (const { id, t, p, by } of edges(a)) if ((id & 7) < 2) for (const [n, rs] of by) {
    const e = p.edgeAt + n * B.EDGE, own = rs.filter((r) => LASTING.includes(r.type)); if (B.isShortcut(t, e) || !own.length) continue;
    const i = B.infoAt(t, p, e), s = B.shape(t, i, B.isForward(t, e)), k = (id & 7) + ' ' + s[0]; if (!under.has(k)) under.set(k, []); under.get(k).push({ s: s.join(' '), n: s.length, way: B.wayId(t, i), own });
  }
  for (const { id, t, p, by } of edges(a)) if ((id & 7) < 2) for (let n = 0; n < p.edges; n++) {
    const e = p.edgeAt + n * B.EDGE; if (!B.isShortcut(t, e)) continue;
    const s = B.shape(t, B.infoAt(t, p, e), B.isForward(t, e)), roads = []; s.forEach((x, k) => { for (const r of under.get((id & 7) + ' ' + x) || []) if (r.n <= s.length - k && s.slice(k, k + r.n).join(' ') === r.s) roads.push(r); });
    checked++; const have = by.get(n) || [];
    for (const r of roads) for (const q of r.own) for (let bit = 1; bit < 4096; bit *= 2) if (q.modes & bit) { limits++; if (!have.some((h) => h.type === q.type && h.modes & bit && h.value <= q.value && h.except <= q.except)) { const only = have.some((h) => h.type === q.type && h.modes & bit && h.value <= q.value); if (only) exempt++; bad[only ? 'push' : 'unshift'](`hop from ${s[0]} to ${s[s.length - 1]}: way ${r.way} has ${rec(q).join(':')}, the hop ${have.map((h) => rec(h).join(':')).join(' ') || 'nothing'}`); bit = 4096; } }
    if (roads.length && have.some((h) => h.type === 4 && h.modes & 8 && !roads.some((r) => r.own.some((q) => q.type === 4 && q.modes & 8 && q.value <= h.value)))) strict++;
  }
  return { checked, limits, strict, exempt, bad };
}
module.exports = { hops };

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
  const r = B.apply(a, list, a + '.undo');
  console.log(JSON.stringify(Object.assign(r, { mapBytes: before, ms: Date.now() - t0, peakMemoryMB: Math.round(process.resourceUsage().maxRSS / 1024) })));
} else if (cmd === 'hops') {
  const h = hops(a);
  console.log(`long hops ${h.checked}, limits of roads under them ${h.limits}, looser than a road: ${h.bad.length - h.exempt}, only for deliveries: ${h.exempt}, stricter for trucks than every road: ${h.strict}`);
  h.bad.slice(0, 12).forEach((s) => console.log('  ' + s)); if (h.bad.length > h.exempt || h.exempt > (+b || 0)) process.exitCode = 1;
} else if (cmd === 'heights') {
  const [s, w, n, o] = c.split(',').map((x) => x * 1e6), out = new Map();
  for (const { id, t, p, by } of edges(a)) if ((id & 7) === 0) for (const [k, rs] of by) {
    const e = p.edgeAt + k * B.EDGE, low = rs.filter((r) => r.type === 1 && r.value < BigInt(b)); if (!low.length) continue;
    const i = B.infoAt(t, p, e), l = B.shape(t, i, B.isForward(t, e)), at = l.find((x) => { const [y, z] = x.split(',').map(Number); return y >= s && y <= n && z >= w && z <= o; }); if (!at) continue;
    const key = (B.isShortcut(t, e) ? 'long hop' : 'way ' + B.wayId(t, i)) + ' ' + (B.isForward(t, e) ? 'forward' : 'backward') + ' ' + low.map((r) => Number(r.value) / 100 + ' m').join('/'); if (!out.has(key)) out.set(key, l[0] + ' to ' + l[l.length - 1]);
  }
  console.log(`${out.size} main road pieces and long hops with less than ${b / 100} m there`); for (const [k, v] of out) console.log('  ' + k + ', ' + v);
} else if (cmd === 'compare' || cmd === 'sum') {
  const sum = (file) => {
    if (/\.json$/.test(file)) { const j = JSON.parse(fs.readFileSync(file, 'utf8')); return Object.assign(j, { m: new Map(j.m) }); }
    const m = new Map(); let shortcuts = 0, limited = 0, tiles = 0;
    for (const { t, p, by } of edges(file)) { tiles++; for (let n = 0; n < p.edges; n++) { const e = p.edgeAt + n * B.EDGE; if (B.isShortcut(t, e)) { shortcuts++; if (by.has(n)) limited++; continue; } if (!by.has(n)) continue; const i = B.infoAt(t, p, e), f = B.isForward(t, e), s = B.shape(t, i, f); m.set([B.wayId(t, i), f, s[0], s[s.length - 1], s.length].join('|'), by.get(n).map((r) => rec(r).join(':')).sort().join(' ')); } }
    return { m, tiles, shortcuts, limited };
  };
  if (cmd === 'sum') { const s = sum(a); fs.writeFileSync(b, JSON.stringify(Object.assign(s, { m: [...s.m] }))); process.exit(0); }
  const x = sum(a), y = sum(b), bad = [];
  for (const [k, v] of x.m) if (y.m.get(k) !== v) bad.push(`${k}: ${v} / ${y.m.get(k) || 'none'}`);
  for (const [k, v] of y.m) if (!x.m.has(k)) bad.push(`${k}: none / ${v}`);
  console.log(`tiles ${x.tiles} / ${y.tiles}, roads with limits ${x.m.size} / ${y.m.size}, long hops ${x.shortcuts} (${x.limited} limited) / ${y.shortcuts} (${y.limited} limited), different: ${bad.length}`);
  bad.slice(0, 12).forEach((s) => console.log('  ' + s)); if (bad.length) process.exitCode = 1;
}
