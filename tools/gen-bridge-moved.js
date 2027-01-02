// Bridges whose listed place was wrong, so the map gave them somebody else's road: tools/bridge-moved.json, read by gen-bridge-map.js on top of its own matches.
// The old federal copy had Hazelton Road's closed bridge over the White River 1.2 km west, on US 41, and "the only road there" was US 41. The 2026 file has the right place.
// A certain match farther from the 2026 place than 150 m and half the bridge is looked up again there, by the same rules. Docs: docs/BRIDGE_MAP.md.
// Run: node --max-old-space-size=6000 tools/gen-bridge-moved.js <folder with the 2026 file, one json line a bridge> <cacheFolder> <old federal copies, json ...>
const fs = require('fs'), path = require('path'), M = require('./gen-bridge-map.js'), FILE = path.join(__dirname, 'bridge-moved.json');
const KY = 111132, far = (a, b, c, d) => Math.hypot((a - c) * KY, (b - d) * 111320 * Math.cos(a * Math.PI / 180)), plain = s => String(s || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
const NO = '^(footway|path|cycleway|steps|proposed|bridleway|corridor|pedestrian|platform|crossing|bus_stop|street_lamp|elevator)$', wait = ms => new Promise(r => setTimeout(r, ms)), at = b => b.la.toFixed(5) + ',' + b.ln.toFixed(5);

/** Is this certain match somewhere else than the bridge? x: a line of bridge-map.json, b: the bridge in the 2026 file {la, ln, len in feet}. */
function elsewhere(x, b) { return x[1] === 's' && far(x[2], x[3], b.la, b.ln) > 150 + (b.len || 0) * 0.3048 / 2; }

async function around(places, file) {
  const have = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, todo = places.filter(p => !have[p]);
  for (let i = 0; i < todo.length; i += 25) {
    const some = todo.slice(i, i + 25), q = '[out:json][timeout:90];(' + some.map(p => { const [a, b] = p.split(',').map(Number), dy = 200 / KY, dx = 200 / (111320 * Math.cos(a * Math.PI / 180)), box = '(' + [a - dy, b - dx, a + dy, b + dx].map(x => x.toFixed(5)).join() + ')'; return 'way[highway]["highway"!~"' + NO + '"]' + box + ';way[railway]' + box + ';way[waterway]' + box + ';'; }).join('') + ');out tags geom qt;';
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'bridge-list-check/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) }); if (!r.ok) throw Error('The map server refused: http ' + r.status); const j = await r.json(); if (j.remark) throw Error(j.remark);
    const ways = j.elements.filter(e => e.geometry).map(e => ({ id: e.id, k: e.tags.highway ? 'h' : e.tags.railway ? 'r' : 'w', h: e.tags.highway || e.tags.railway || e.tags.waterway, t: e.tags, g: e.geometry.map(g => [g.lat, g.lon]) }));
    some.forEach(p => { const [a, b] = p.split(',').map(Number); have[p] = ways.filter(w => M.nearest(w.g, a, b)[0] <= 200); }); fs.writeFileSync(file, JSON.stringify(have)); await wait(15000);
  }
  return have;
}

async function main() {
  const [dir, cache, ...old] = process.argv.slice(2), now = new Map(), by = new Map(), found = new Map();
  fs.readdirSync(dir).filter(f => /\.jsonl$/.test(f)).forEach(f => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach(l => { if (!l) return; const b = JSON.parse(l); if (b.la) now.set(+b.s + '|' + String(b.id).trim(), b); }));
  const cell = (a, b) => a.toFixed(3) + ',' + b.toFixed(3); M.read(true).forEach(x => { if (x[1] !== 's') return; const [la, ln, over, under] = x[0].split('|'), k = cell(+la, +ln); (by.get(k) || by.set(k, []).get(k)).push({ la: +la, ln: +ln, over, under, x }); });
  const joined = new Set(); old.forEach(f => { const j = JSON.parse(fs.readFileSync(f, 'utf8')), rows = Array.isArray(j) ? j : j.rows || j.data.rows || j.data; rows.forEach(r => {
    const b = r.LATDD && now.get(+r.STATE_CODE_001 + '|' + String(r.STRUCTURE_NUMBER_008).trim()); if (!b) return; const road = plain(r.FACILITY_CARRIED_007);
    for (let i = -1; i < 2; i++) for (let k = -1; k < 2; k++) (by.get(cell(r.LATDD + i / 1000, r.LONGDD + k / 1000)) || []).forEach(m => { const o = plain(m.over); if (far(r.LATDD, r.LONGDD, m.la, m.ln) > 3 || !road || !o || !road.includes(o.slice(0, 5)) && !o.includes(road.slice(0, 5))) return; joined.add(m.x[0]); if (elsewhere(m.x, b)) found.set(m.x[0], { ...m, b }); });
  }); });
  const ways = await around([...new Set([...found.values()].map(m => at(m.b)))], path.join(cache, 'moved-ways.json')), out = [], n = { sure: 0, doubt: 0, none: 0 };
  [...found.values()].sort((a, b) => a.la - b.la || a.ln - b.ln).forEach(m => { const r = M.match({ lat: +m.b.la.toFixed(5), lng: +m.b.ln.toFixed(5), over: m.over, under: m.under, lenM: Math.round((m.b.len || 0) * 0.3048) }, ways[at(m.b)]), e = M.entry({ lat: m.la, lng: m.ln, over: m.over, under: m.under }, r); n[r.v]++; out.push([...e, 'its place in the 2026 federal file, ' + m.b.id.trim() + ', is ' + Math.round(far(m.x[2], m.x[3], m.b.la, m.b.ln)) + ' m from where it was matched before (' + ((m.x[5] || []).join(', ') || 'same name') + ')']); });
  fs.writeFileSync(FILE, '{"about":"Made by tools/gen-bridge-moved.js; docs/BRIDGE_MAP.md. © OpenStreetMap contributors, Open Database License 1.0. Bridges the older federal copy has at a wrong place, matched again at their place in the 2026 federal file. Same columns as bridge-map.json, which these lines replace, and why. To undo one, delete its line and run the list generators.",\n"bridges":[\n' + out.map(x => JSON.stringify(x)).join(',\n') + '\n]}\n');
  console.log('certain matches compared with the 2026 file', joined.size, '| somewhere else', found.size, n);
}
module.exports = { elsewhere, FILE };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
