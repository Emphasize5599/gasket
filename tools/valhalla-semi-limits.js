'use strict';
// Adds two parts to the truck ban list for installed maps (umbrel-store/gasket-valhalla/bans.json, see bans.js):
//   semi     bridges and roads with their own limit for tractor-trailers, from OpenStreetMap. The same rules as truck-limits.lua.
//   sourced  limits OpenStreetMap doesn't have, from the official pages in tools/valhalla-sourced-limits.json.
// usage: node tools/valhalla-semi-limits.js fetch <ways.json>          asks the Overpass API (a few minutes)
//        node tools/valhalla-semi-limits.js sourced <bans.json>       writes only the second part again
//        node tools/valhalla-semi-limits.js add <ways.json> <bans.json> writes both parts into the list
const fs = require('fs');
const B = require('../umbrel-store/gasket-valhalla/bans.js');
const SOURCED = require('./valhalla-sourced-limits.json');

const HEIGHT = 1, LENGTH = 3, WEIGHT = 4, ALL = 233, UNITS = { '': 1, t: 1, tonne: 1, tonnes: 1, st: 1, ton: 1, tons: 1, lb: 1 / 2000, lbs: 1 / 2000, kg: 1 / 1000 };
const hundredths = (v) => { const f = Math.fround; return Math.trunc(f(f(v) * 100)); };
/** Short tons as written to what a US map holds. */
const stored = (st) => B.metric(hundredths(st));
function weight(text) {
  if (text == null || /[@;]/.test(text)) return null;
  const m = /^(\d+\.?\d*)([a-z]*)$/.exec(text.toLowerCase().replace(/\s+/g, '').replace(/(\d),(\d{3})/, '$1$2').replace(/,/g, '.')); if (!m || !(m[2] in UNITS)) return null;
  const v = +m[1]; return Math.round(v * (m[2] === '' && v >= 1000 ? 1 / 2000 : UNITS[m[2]]) * 100) / 100;
}
function length(text) {
  const s = String(text || '').trim(); let m = /^(\d+(?:\.\d+)?)\s*(?:'|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/.exec(s);
  if (m) return Math.round((m[1] * 0.3048 + (m[2] || 0) * 0.0254) * 100) / 100;
  m = /^(\d+(?:\.\d+)?)\s*m?$/.exec(s); return m ? +m[1] : null;
}
const parts = (text) => (text || '').toLowerCase().split(';').map((p) => /^\s*(.*?)\s*@\s*(.*?)\s*$/.exec(p)).filter(Boolean);
/** maxweight:hgv and the like, as truck-limits.lua reads them: {value, single}. */
function truckOnly(t, way) {
  let value = null, single = null;
  for (const tag of ['maxweight:hgv', 'maxweightrating:hgv', 'maxweightrating']) for (const key of [tag, tag + ':' + way]) {
    const plain = weight(t[key]); if (plain == null) continue;
    let v = plain; for (const [, what, when] of parts(t[key + ':conditional'])) if (/trailer|axle/.test(when)) { const o = weight(what); if (o > v) v = o; }
    if (single == null || plain < single) single = plain; if (value == null || v < value) value = v;
  }
  return value == null ? null : { value: Math.max(value, 3), single };
}
function semi(t) {
  for (const tag of ['maxweight:hgv_articulated', 'maxweightrating:hgv_articulated']) { const v = weight(t[tag]); if (v != null) return Math.max(v, 3); }
  for (const tag of ['maxweight:hgv:conditional', 'maxweight:conditional']) for (const [, what, when] of parts(t[tag])) if (when.replace(/[\s()]/g, '') === 'trailer') { const v = weight(what); if (v != null) return Math.max(v, 3); }
  return null;
}
/** What one road needs: { raise } and { ways } entries as in bans.js, or nothing. */
function road(t) {
  const ordinary = !/^motorway(_link)?$/.test(t.highway), out = {}, add = [], to = semi(t), exempt = ordinary ? 1 : 0;
  if (to != null) {
    const only = ['forward', 'backward'].map((w) => truckOnly(t, w)), every = ['maxweight', 'maxweight:forward', 'maxweight:backward'].map((k) => weight(t[k]));
    const all = every.filter((v) => v != null && v < to), low = only.filter((l) => l && l.single < to), was = new Set(all.concat(only.filter((l) => l && l.value < to).map((l) => l.value)).map(stored));
    const singles = all.length ? all.concat(low.map((l) => l.single)) : low.map((l) => l.single);
    if (singles.length) out.raise = [String(stored(to)), B.roadStep(stored(Math.min(...singles))), all.length ? 0 : exempt, String(stored(Math.min(...singles))), ...[...was].filter((v) => v !== stored(to)).map(String)];
    only.forEach((l, k) => { if (l ? l.value > to : !(every[0] != null && every[0] <= to)) add.push([k ? 0 : 1, WEIGHT, ALL, exempt, String(stored(to))]); });
  }
  const long = length(t['maxlength:hgv_articulated']);
  if (long != null) for (const [d, w] of [[1, 'forward'], [0, 'backward']]) {
    const there = [t.maxlength, t['maxlength:' + w], t['maxlength:hgv']].map((x) => x == null ? null : length(x)).filter((x) => x != null);
    if (!there.some((x) => x <= long)) add.push([d, LENGTH, ALL, exempt, String(hundredths(Math.max(long, 6)))]);
  }
  if (add.length) out.ways = add;
  return out;
}
/** The map tiles a road can be in: ramps can be in any level. */
function tilesOf(t, points, into) {
  const levels = /_link$/.test(t.highway) ? [0, 1, 2] : /^(motorway|trunk|primary)$/.test(t.highway) ? [0] : /^(secondary|tertiary)$/.test(t.highway) ? [1] : [2];
  for (const p of points) for (const l of levels) { const s = [4, 1, 0.25][l]; into.add((Math.floor((p.lat + 90) / s) * (360 / s) + Math.floor((p.lon + 180) / s)) * 8 + l); }
}
const sorted = (s) => [...s].sort((a, b) => a - b);

function sourced(list) {
  const own = { tiles: new Set(), ways: {}, heights: {}, roads: [] };
  for (const s of SOURCED.roads) {
    const [type, value] = s.type === 'height' ? [HEIGHT, s.cm] : s.type === 'length' ? [LENGTH, hundredths(Math.round(s.feet * 0.3048 * 100) / 100)] : [WEIGHT, stored(s.pounds / 2000)];
    for (const w of s.ways) own.ways[w] = [1, 0].map((d) => [d, type, 72, 0, String(value)]);
    s.tiles.forEach((t) => own.tiles.add(t)); own.roads.push({ name: s.name, limit: s.type === 'height' ? 'height ' + s.cm + ' cm' : s.type === 'length' ? s.feet + ' ft' : s.pounds + ' lb', source: s.source, checked: s.checked });
  }
  for (const s of SOURCED.heights) { own.heights[s.way] = [String(s.tagged), String(s.value)]; s.tiles.forEach((t) => own.tiles.add(t)); own.roads.push({ name: s.name, limit: `height ${s.value} cm instead of ${s.tagged}`, source: s.source, checked: s.checked }); }
  list.sourced = { tiles: sorted(own.tiles), ways: own.ways, heights: own.heights, roads: own.roads };
}
function add(waysFile, listFile) {
  const list = JSON.parse(fs.readFileSync(listFile, 'utf8')), found = JSON.parse(fs.readFileSync(waysFile, 'utf8')), made = { tiles: new Set(), ways: {}, raise: {} };
  for (const e of found.elements) {
    if (!e.tags || !e.tags.highway || !e.geometry) continue;
    const r = road(e.tags); if (r.raise) made.raise[e.id] = r.raise; if (r.ways) made.ways[e.id] = r.ways;
    if (r.raise || r.ways) tilesOf(e.tags, e.geometry.filter(Boolean), made.tiles);
  }
  list.semi = { tiles: sorted(made.tiles), ways: made.ways, raise: made.raise };
  sourced(list); const own = list.sourced;
  const { version, revision, tiles, ways, ...rest } = list;
  fs.writeFileSync(listFile, JSON.stringify({ version, revision: (revision || 1) + 1, tiles, ways, ...rest }));
  console.log(`${Object.keys(made.raise).length} roads with a limit for single trucks and another for tractor-trailers, ${Object.keys(made.ways).length} closed to more, ${Object.keys(own.ways).length} from official pages; ${list.semi.tiles.length} tiles; ${fs.statSync(listFile).size} bytes`);
}
async function fetchWays(out) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ask = async (q) => {
    for (let n = 1; ; n++) {
      try {
        const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'generic-client', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
        const j = JSON.parse(await r.text()); if (j.remark) throw new Error(j.remark); return j.elements;
      } catch (e) { if (n > 5) throw e; await sleep(12000); }
    }
  };
  const ids = new Set();
  for (const f of ['["maxweight:hgv_articulated"]', '["maxweightrating:hgv_articulated"]', '["maxlength:hgv_articulated"]', '["maxweight:hgv:conditional"~"trailer"]', '["maxweight:conditional"~"trailer"]']) {
    (await ask(`[out:json][timeout:120];area["ISO3166-1"="US"][admin_level=2]->.a;way["highway"]${f}(area.a);out ids;`)).forEach((e) => ids.add(e.id)); await sleep(3000);
  }
  const all = [...ids], elements = [];
  for (let i = 0; i < all.length; i += 400) { elements.push(...await ask(`[out:json][timeout:60];way(id:${all.slice(i, i + 400).join(',')});out tags geom;`)); console.log(`${elements.length} of ${all.length}`); await sleep(2500); }
  fs.writeFileSync(out, JSON.stringify({ elements }));
}
module.exports = { road, weight, length, stored, tilesOf };
if (require.main === module) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'fetch') fetchWays(a).catch((e) => { console.error(e.message); process.exit(1); }); else if (cmd === 'add') add(a, b); else if (cmd === 'sourced') { const list = JSON.parse(fs.readFileSync(a, 'utf8')); sourced(list); list.revision++; fs.writeFileSync(a, JSON.stringify(list)); console.log('revision ' + list.revision); } else { console.error('fetch <ways.json> | sourced <bans.json> | add <ways.json> <bans.json>'); process.exit(1); }
}
