// Low bridges a truck passes beneath: which road on the map runs under which bridge, and where exactly. tools/under-map.json, read by the list generators
// (the part underMap of lowbridges-data.js). Rules, counts, doubts: docs/UNDER_MAP.md.
// Run: node --max-old-space-size=8000 tools/gen-under-map.js FOLDER   (the downloads of tools/gen-bridge-map.js), then tools/gen-low-bridges.js and tools/road-data.js base
//   --list FILE --now FOLDER: the federal list the rows were made from, and the 2026 files by state (one JSON a line: s, id, la, ln, len in feet)
const fs = require('fs'), path = require('path'), L = require('../assets/web/lowbridges.js'), M = require('./gen-bridge-map.js');
const FILE = path.join(__dirname, 'under-map.json'), KY = 111132, kx = la => 111320 * Math.cos(la * Math.PI / 180), plain = M.plain;
const NOROAD = /^(footway|path|cycleway|steps|proposed|bridleway|corridor|pedestrian|platform|construction|abandoned|razed|elevator|dismantled|disused)$/, SMALL = /^(service|track|raceway|busway|services|rest_area|escape)$/;
const deck = w => !!w.t.bridge && w.t.bridge !== 'no' || !!w.t['bridge:name'], link = w => /_link$/.test(w.h);
// a ramp is listed in many ways: RAMP I 95 NB, CONN IH45 SB TO IH610 EB, RP F/IH45, I-10 EXIT 5
const RAMP = /\b(RAMPS?|RMPS?|RP|OFFRP|ONRP|CONN|CONNECTOR|CONNCTR|CNNCTR|EXIT|TURNAROUND|U ?TURN|LOOP RP)\b|\d ?(NB|SB|EB|WB|[NSEW])? TO (THE )?(I|IH|IR|US|SH|SR|STATE|RT|RTE|NB|SB|EB|WB)\b|(WB|EB|NB|SB)RAMP/, OLD = /\b(OLD|FORMER)\b/, HOV = /\b(HOV|EXPRESS|MANAGED|REVERSIBLE|TEXPRESS)\b/, RAILS = /\b(RR|R R|RAILROAD|RAILWAY|RWY|RY|BNSF|BNRR|CSXT?|UPRR|UP|NSRR|NS|AMTRAK|CONRAIL|TRACKS?|METRO ?RAIL|TRANSIT|TREN|SUBWAY)\b/;
// MIAMI RIVER isn't Miami Avenue, but RIVER ROAD and MILL CREEK RD are roads
const WATER = /\b(?:(?!AND\b)[A-Z]+ ){0,2}(RIVER|RIV|RVR|CREEK|CRK|CK|CR(?! ?\d)|BAYOU|BYU|BROOK|CANAL|LAKE|FORK|FRK|BRANCH|RUN|SLOUGH|DITCH|CHANNEL|DRAIN|WASH|BAY|GULCH|DRAW|STREAM|GULLY|ARROYO)\b(?! (RD|ROAD|DR|DRIVE|ST|STREET|AVE?|AVENUE|LN|LANE|BLVD|PKWY|PARKWAY|HWY|HIGHWAY|WAY|PIKE|TRAIL|PL|PLACE|CT|COURT|CIR|CIRCLE|LOOP|XING|CROSSING)\b)/g;
const WAY = /\b(RD|ROAD|DR|DRIVE|ST|STREET|AVE?|AVENUE|LN|LANE|BLVD|PKWY|HWY|HIGHWAY|WAY|PIKE)\b/;
/** The roads in a listed text: no rivers, no railroads, I-95NB as I-95 NB, US 90A as US 90 ALT. */
const roads = s => String(s || '').replace(/\bR\/R\b/gi, 'RR').replace(/\b(US[- ]?\d+)A\b/gi, '$1 ALT').replace(/(\d)([NSEW]B[LMR]{0,2})\b/gi, '$1 $2').split(/\s*[\/&;,]\s*|\band\b/i).map(x => plain(x).replace(WATER, ' ').trim()).filter(x => x && !(RAILS.test(x) && !L.numbers(x).length && !WAY.test(x))).join(' / ');
const roadsIn = roads;      // match() has its own `roads`
/** Does a way have the listed road's name, and is it the same sort of road: a ramp for a ramp, a frontage road for one, old for OLD, a carpool lane for one? */
function fits(w, text) {
  const list = roads(text), t = plain(list), n = M.names(w.t); if (w.k === 'r') return RAILS.test(plain(text)); if (!n.length || !t) return false;
  const front = L.FRONT.test(t), own = n.some(x => L.FRONT.test(plain(x))); if (RAMP.test(t) !== link(w) || front && (/^motorway/.test(w.h) || /^I ?\d/.test(w.t.ref || '')) || own && !front) return false;
  if ((OLD.test(t) ? !n.some(x => OLD.test(plain(x))) : M.shown(w.t).some(x => OLD.test(plain(x)))) || HOV.test(t) !== n.some(x => HOV.test(plain(x)))) return false; return L.named(n, list);
}
/**
 * b: {lat, lng, under, over, clear}; ways: everything on the map 110 m around -> {v, why, lat, lng, brg, off, names, fits, top, id}.
 *   sure   the road and the spot where the listed bridge passes over it
 *   doubt  something there speaks for it and something against it
 *   none   no road beneath a bridge there on the map
 * Being wrong here could keep quiet about a low bridge, so every sure needs the name of the bridge's own road or nothing else it could be.
 */
function match(b, ways) {
  const road = ways.filter(w => w.k === 'h' && !NOROAD.test(w.h)), tops = ways.filter(w => w.k !== 'w' && !NOROAD.test(w.h) && deck(w)), hits = [], group = new Map();
  M.chains(road, (x, y) => { const a = M.shown(x), c = M.shown(y); return a.length || c.length ? a.some(n => c.includes(n)) : true; }).forEach((c, i) => c.ways.forEach(w => group.set(w.id, M.shown(w.t).slice(0, 2).join('/') || 'no name ' + i)));
  road.forEach(r => tops.forEach(d => {
    if (d.id === r.id || (+(d.t.layer || 1) <= +(r.t.layer || (deck(r) ? 1 : 0)))) return;
    M.crossings(d.g, r.g, b.lat, b.lng, 120).forEach(([lat, lng]) => hits.push({ lat: +lat.toFixed(5), lng: +lng.toFixed(5), brg: Math.round(M.nearest(r.g, lat, lng)[1]) % 180, off: Math.hypot((lat - b.lat) * KY, (lng - b.lng) * kx(lat)), r, d, road: group.get(r.id), top: M.shown(d.t).join('/') || (d.k === 'r' ? 'railroad' : 'no name'), low: fits(r, b.under), high: fits(d, b.over), flip: fits(r, b.over), flop: fits(d, b.under) }));
  }));
  hits.sort((x, y) => x.off - y.off); if (!hits.length) return { v: 'none', why: road.some(r => fits(r, b.under)) ? 'the road is there, no bridge over it on the map' : 'no road beneath a bridge there' };
  const say = (v, why, h) => ({ v, why, lat: h.lat, lng: h.lng, brg: h.brg, off: Math.round(h.off), names: M.shown(h.r.t), fits: h.low, top: h.top, id: h.r.id });
  const roads = (l, m) => new Set(l.filter(h => h.off <= m).map(h => h.road)).size, both = hits.filter(h => h.low && h.high), low = hits.filter(h => h.low), high = hits.filter(h => h.high);
  if (both.length) {
    const h = both[0]; if (roads(both, h.off + 40) > 1) return say('doubt', 'two roads by that name', h);
    // 40 m or more away: only when nothing at the listed spot could be meant
    if (h.off > 25 && hits.some(x => x.off <= Math.min(20, h.off - 15) && x.road !== h.road)) return say('doubt', 'another road beneath a bridge is nearer', h);
    return say('sure', 'its road beneath its bridge', h);
  }
  const turned = hits.find(h => h.flip && h.flop && !h.low && h.off <= 60); if (turned) {
    // clear only for two ordinary roads with nothing else crossing there: the list has the top and the bottom the wrong way round
    const clean = turned.off <= 25 && plain(b.under) !== plain(b.over) && !RAMP.test(plain(b.under + ' ' + b.over)) && !L.FRONT.test(plain(b.under + ' ' + b.over)) && turned.d.k === 'h' && !link(turned.r) && !link(turned.d) && hits.filter(h => h.off <= 60).every(h => h.flip && h.flop);
    return clean ? say('sure', 'the list has the two roads the wrong way round', turned) : say('doubt', 'the two roads are swapped on the map', turned);
  }
  if (low.length) { const h = low[0]; return new Set(low.filter(x => x.off <= h.off + 60).map(x => x.top)).size === 1 && roads(low, h.off + 60) === 1 && h.off <= 25 ? say('sure', 'its road, beneath the only bridge over it there', h) : say('doubt', 'its road, beneath a bridge by another name', h); }
  if (high.length) {
    const h = high[0], listed = L.numbers(plain(b.under)).filter(n => /^(I|US)/.test(n)), its = L.numbers(plain(h.names = M.shown(h.r.t).join(' / '))), near = hits.filter(x => x.off <= 60);
    if ((b.clear || []).some(c => L.named(M.names(h.r.t), c))) return { v: 'none', why: 'the list says this road there has more room' };
    const against = listed.length && its.length && !listed.some(n => its.includes(n)) || /^motorway$/.test(h.r.h) && !its.some(n => L.numbers(plain(b.under)).includes(n)) || RAMP.test(plain(b.under)) !== link(h.r) || L.FRONT.test(plain(b.under)) && /^motorway/.test(h.r.h);
    // Fallsington Avenue, Morrisville PA: a side road by the bridge's own name runs beneath it too, but the list means the railroad
    if (!against && L.named(M.names(h.r.t), roadsIn(b.over))) return say('doubt', 'the road beneath has the name of the road on top', h);
    return h.off <= 15 && new Set(near.map(x => x.road)).size === 1 && !SMALL.test(h.r.h) && !against && !link(h.r) ? say('sure', 'the only road beneath its bridge, by another name', h) : against ? { v: 'none', why: 'beneath its bridge, but another sort of road' } : say('doubt', 'beneath its bridge by another name, and not alone or not right there', h);
  }
  return hits[0].off <= 25 ? say('doubt', 'neither name fits', hits[0]) : { v: 'none', why: 'neither name fits, and not right there' };
}
// ---------- the kept answers, and the list's part ----------
const key = b => [b.lat.toFixed(5), b.lng.toFixed(5), b.under, b.over].join('|'), clean = n => n.slice(0, 4).map(x => x.replace(/[|~;]/g, ' '));
/** Kept for a bridge: n nothing, k the list is right as it is (its road, 15 m at most), s and d with the place and, where the listed name doesn't fit, the map's. */
const entry = (b, m) => m.v === 'none' ? [key(b), 'n', m.why] : m.v === 'sure' && m.fits && m.off <= 15 ? [key(b), 'k'] : [key(b), m.v === 'sure' ? 's' : 'd', m.lat, m.lng, m.brg, m.fits ? null : clean(m.names), m.id, m.why];
let kept = null; const read = () => kept || (kept = fs.existsSync(FILE) ? new Map(JSON.parse(fs.readFileSync(FILE, 'utf8')).bridges.map(x => [x[0], x])) : new Map());
function listed(d) { let la = 0; return !d.text ? [] : d.text.split('~').map(s => { const p = s.split('|'); la += parseInt(p[0], 36); return { lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, cm: +p[2], lenM: +p[3], under: p[4] || '', over: p[5] || '', clear: p[6] ? p[6].split(';') : null }; }); }
/** As overlay() in gen-bridge-map.js, by row number: put in last, nothing may be sorted afterwards. */
function overlay(d, matches = read()) {
  let was = 0; const n = x => Math.round(x * 1e5).toString(36), out = [];
  listed(d).forEach((b, i) => { const m = matches.get(key(b)); if (!m || m[1] !== 's' && m[1] !== 'd') return; const [, v, lat, lng, brg, names] = m; out.push([(i - was).toString(36), n(lat - b.lat), n(lng - b.lng), brg, names == null ? '' : names.length ? names.join(';') : '-', v === 'd' ? 'd' : ''].join('|').replace(/\|+$/, '')); was = i; });
  return out.join('~');
}
/** Places where the newer federal file has the bridge somewhere else: farther than 150 m plus half its length. The road found at the old place can't be certain. Some 2026 longitudes lack their minus. */
function elsewhere(rows, now) {
  const at = new Map(now.map(b => [+b.s + '|' + String(b.id).trim(), b])), out = new Set();
  rows.forEach(r => { const b = at.get(+r.STATE_CODE_001 + '|' + String(r.STRUCTURE_NUMBER_008).trim()); if (b && b.la && Math.hypot((b.la - r.LATDD) * KY, (Math.abs(b.ln) - Math.abs(r.LONGDD)) * kx(r.LATDD)) > 150 + (b.len || 0) * 0.1524) out.add(r.LATDD.toFixed(5) + ',' + r.LONGDD.toFixed(5)); });
  return out;
}
const unsure = m => m.v === 'sure' ? { ...m, v: 'doubt', why: 'the 2026 federal file has this bridge somewhere else' } : m;
function main() {
  const dir = process.argv[2]; if (!dir) throw Error('Give the folder with the downloads'); const d = require('../assets/web/lowbridges-data.js'), before = read(), out = new Map(), by = new Map(), count = {}, point = b => b.lat.toFixed(5) + ',' + b.lng.toFixed(5);
  const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; }, now = arg('--now');
  const moved = now ? elsewhere(JSON.parse(fs.readFileSync(arg('--list'), 'utf8')).rows, fs.readdirSync(now).filter(f => /\.jsonl$/.test(f)).flatMap(f => fs.readFileSync(path.join(now, f), 'utf8').split('\n').filter(Boolean).map(l => { const b = JSON.parse(l); return { s: b.s, id: b.id, la: b.la, ln: b.ln, len: b.len }; }))) : new Set();
  const all = listed(d); all.forEach(b => (by.get(point(b)) || by.set(point(b), []).get(point(b))).push(b)); const take = (b, m) => { if (out.has(key(b))) return; const e = entry(b, m); out.set(key(b), e); const k = { n: 'none', k: 'right', s: 'placed', d: 'doubt' }[e[1]] + ': ' + (m.why || ''); count[k] = (count[k] || 0) + 1; };
  M.around(dir, 'under', (p, ways) => (by.get(p) || []).forEach(b => { const m = match(b, ways); take(b, moved.has(p) && !(m.fits && m.off <= 15) ? unsure(m) : m); })); const asked = new Set(JSON.parse(fs.readFileSync(path.join(dir, 'done-ov.json'), 'utf8')).under);
  all.forEach(b => { if (out.has(key(b))) return; if (asked.has(point(b))) take(b, { v: 'none', why: 'nothing on the map there' }); else if (before.has(key(b))) out.set(key(b), before.get(key(b))); });
  fs.writeFileSync(FILE, '{"about":"Made by tools/gen-under-map.js; docs/UNDER_MAP.md. © OpenStreetMap contributors, Open Database License 1.0. One line a bridge: listed latitude|longitude|beneath|on top, then k the list is right, s certain, d doubtful, n nothing found, with the latitude, longitude and bearing of the road beneath, the map’s names where the listed one doesn’t fit, way number, why. To undo one, change s or d to n and run tools/gen-low-bridges.js and tools/road-data.js base.",\n"date":' + JSON.stringify(new Date().toISOString().slice(0, 10)) + ',\n"bridges":[\n' + [...out.values()].map(x => JSON.stringify(x)).join(',\n') + '\n]}\n');
  console.log(out.size + ' of ' + all.length); Object.entries(count).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log(String(n).padStart(6), k));
}
module.exports = { elsewhere, unsure, match, fits, entry, key, listed, overlay, read, FILE, RAMP };
if (require.main === module) main();
