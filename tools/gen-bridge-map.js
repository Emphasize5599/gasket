// Finds the road on the map that each listed bridge carries: tools/bridge-map.json, read by the list generators (overlay()). Rules, counts, doubts: docs/BRIDGE_MAP.md.
// Run after the lists are built: node --max-old-space-size=8000 tools/gen-bridge-map.js <cacheFolder> [--fetch], then the list generators again.
//   --fetch  ask for the map around bridges that aren't in the cache yet (OpenStreetMap through QLever, ODbL). Without it nothing is downloaded.
const fs = require('fs'), path = require('path'), web = path.join(__dirname, '../assets/web/');
const L = require('../assets/web/lowbridges.js'), W = require('../assets/web/bridgeweights.js'), C = require('../assets/web/closedbridges.js');
const RAD = Math.PI / 180, KY = 111132, kx = la => 111320 * Math.cos(la * RAD), plain = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

// ---------- what the lists say ----------
const WATER = /\b(RIVER|RIV|RVR|CREEK|CRK|CEEK|CK|BROOK|BRK|BRANCH|BR|RUN|FORK|FK|BAYOU|BYU|LAKE|CANAL|POND|STREAM|STR|SLOUGH|SLU|DITCH|DRAIN|DRAINAGE|KILL|WASH|BAY|INLET|SWAMP|SPRINGS?|CHANNEL|OFLO|OVRFL|OVERFLOW|RELIEF|IRRIGATION|TRIB\w*|DRAW|GULCH|COULEE|LAGOON|LATERAL|PRONG|LICK|DAM|ARROYO|ACEQUIA|GUT|HOLLOW|GULLY|WATER)\b/;
const RAILS = /\b(RR|R R|RAILROAD|RAILWAY|RWY|RY|BNSF|BNRR|CSXT?|UPRR|NSRR|NS|UP|AMTRAK|CONRAIL|TRACKS?|MBTA|CTA|SEPTA|KCS|IC|CN)\b/;
const RAMP = /\b(RAMPS?|RMPS?|RP|OFFRP|ONRP|CONN|CONNECTOR|CONNCTR|CNNCTR|EXIT)\b/, OLD = /\b(OLD|FORMER|SERVICE|SVC|FRONTAGE|FRTG)\b/;
// a driveway beside the road, over the road's own ditch: never the road itself (FIELD ENTRANCE, SH 463 RT SIDE PVT)
const ASIDE = /\b(ENTR(ANCE)?|PVT|PRIVATE (DR|DRIVE|ENT\w*)|DRIVEWAY|DWY)\b/;
const NOTHING = /^(LOCAL|COUNTY|CITY|TOWN|TWP|TOWNSHIP|UNNAMED|UNKNOWN|PRIVATE|PUBLIC|ACCESS|FARM|RURAL|FIELD|DIRT|OLD)? ?(STREETS?|ROADS?|RDS?|ROUTES?|DRIVE|LANE|HIGHWAY|ACCESS|TRAIL)?$/;
/** What a bridge crosses, as the list says: w water, r railroad, h a road, '' can't tell. */
function beneath(s) { const t = plain(s); return WATER.test(t) ? 'w' : RAILS.test(t) ? 'r' : /\b(ROAD|RD|STREET|ST|AVE|AVENUE|HWY|HIGHWAY|US|SR|CR|I|IH|FM|SH|ROUTE|RTE|BLVD|DR|LANE|LN|PKWY|RAMP)\b|^[A-Z]{1,3} ?\d+/.test(t) ? 'h' : ''; }

// ---------- lines ----------
/** Nearest place of a line to a point: [meters, bearing 0-179, lat, lng, how far along]. Lines are [[lat, lng], ...]. */
function nearest(g, la, ln) {
  const k = kx(la); let m = [1e9], run = 0;
  for (let j = 1; j < g.length; j++) {
    const ax = (g[j - 1][1] - ln) * k, ay = (g[j - 1][0] - la) * KY, dx = (g[j][1] - g[j - 1][1]) * k, dy = (g[j][0] - g[j - 1][0]) * KY, q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy), l = Math.sqrt(q);
    if (d < m[0]) m = [d, (Math.atan2(dx, dy) / RAD + 360) % 180, g[j - 1][0] + t * (g[j][0] - g[j - 1][0]), g[j - 1][1] + t * (g[j][1] - g[j - 1][1]), run + t * l]; run += l;
  }
  return m;
}
function length(g) { let s = 0; for (let j = 1; j < g.length; j++) s += Math.hypot((g[j][0] - g[j - 1][0]) * KY, (g[j][1] - g[j - 1][1]) * kx(g[j][0])); return s; }
/** The place at a distance along a line, and the bearing there. */
function along(g, d) { for (let j = 1; j < g.length; j++) { const l = length([g[j - 1], g[j]]); if (d <= l || j === g.length - 1) { const t = l ? Math.min(1, d / l) : 0, k = kx(g[j][0]); return [g[j - 1][0] + t * (g[j][0] - g[j - 1][0]), g[j - 1][1] + t * (g[j][1] - g[j - 1][1]), (Math.atan2((g[j][1] - g[j - 1][1]) * k, (g[j][0] - g[j - 1][0]) * KY) / RAD + 360) % 180]; } d -= l; } }
/** Where two lines cross within reach of a point. Lines that only share an end don't: that is a junction. */
function crossings(a, b, la, ln, reach) {
  const out = [], k = kx(la), P = g => g.map(p => [(p[1] - ln) * k, (p[0] - la) * KY]), A = P(a), B = P(b);
  for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) {
    const [x, y] = A[i - 1], [u, v] = B[j - 1], ax = A[i][0] - x, ay = A[i][1] - y, bx = B[j][0] - u, by = B[j][1] - v, D = ax * by - ay * bx; if (!D) continue; const s = ((u - x) * by - (v - y) * bx) / D, t = ((u - x) * ay - (v - y) * ax) / D; if (s < 0 || s > 1 || t < 0 || t > 1) continue;
    if ((i === 1 && s < 1e-6 || i === A.length - 1 && s > 1 - 1e-6) && (j === 1 && t < 1e-6 || j === B.length - 1 && t > 1 - 1e-6)) continue;
    const X = x + s * ax, Y = y + s * ay; if (Math.hypot(X, Y) <= reach) out.push([la + Y / KY, ln + X / k]);
  }
  return out;
}
const turn = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };

// ---------- roads around a point ----------
const names = t => [...new Set([t.name, t.ref, t.alt_name, t.old_name, t.official_name, t.loc_name, t.name_1, t.name_2, t.old_ref, t.unsigned_ref, t['bridge:name'], t['tiger:name_base'] && (t['tiger:name_base'] + ' ' + (t['tiger:name_type'] || '')).trim(), t['tiger:name_base_1']].filter(Boolean).flatMap(s => s.split(/[;:]/)).map(s => s.trim()).filter(Boolean))];
const shown = t => [...new Set([t.name, t.ref].filter(Boolean).flatMap(s => s.split(';')).map(s => s.trim()).filter(Boolean))];      // what a router says
const deck = w => !!w.t.bridge && w.t.bridge !== 'no' || !!w.t['bridge:name'], SMALL = /^(service|track|raceway|busway|services|rest_area|escape|construction|abandoned|razed)$/;
/** Ways joined end to end that are one road: a name in common, or no name and straight on. */
function chains(ways, same) {
  const left = new Set(ways), out = [], end = p => p[0].toFixed(6) + ',' + p[1].toFixed(6);
  while (left.size) {
    const first = [...left][0]; left.delete(first); let g = first.g.slice(), part = [first];
    for (let more = true; more;) { more = false; for (const w of left) { if (!same(part, w)) continue; const h = w.g, a = end(g[0]), b = end(g[g.length - 1]), c = end(h[0]), d = end(h[h.length - 1]); let n = null;
      if (b === c) n = g.concat(h.slice(1)); else if (b === d) n = g.concat(h.slice(0, -1).reverse()); else if (a === d) n = h.concat(g.slice(1)); else if (a === c) n = h.slice().reverse().concat(g.slice(1)); if (!n) continue;
      const at = b === c || b === d ? g.length - 1 : h.length - 1; if (n.length > 2 && at > 0 && at < n.length - 1 && turn(along([n[at - 1], n[at]], 0)[2], along([n[at], n[at + 1]], 0)[2]) > 50) continue; g = n; part.push(w); left.delete(w); more = true; break; } }
    out.push({ ways: part, g });
  }
  return out;
}
const link = w => /_link$/.test(w.h), alike = (part, w) => part.some(p => { const a = shown(p.t), b = shown(w.t); return link(p) === link(w) && (!a.length && !b.length || a.some(x => b.includes(x))); });

/**
 * The road a listed bridge carries. b: {lat, lng, lenM, over, under, across}; ways: [{id, k: h w r, h: kind, t: tags, g: line}] around it.
 * -> {v: 'sure' | 'doubt' | 'none', why, lat, lng, brg, names, id, off, deck, fits} : where the bridge is on the map, which way the road runs there, and what the map calls it.
 */
function match(b, ways) {
  const over = plain(b.over), road = ways.filter(w => w.k === 'h' && !/^(footway|path|cycleway|steps|proposed|bridleway|corridor|pedestrian|platform|construction|abandoned|razed)$/.test(w.h)), low = ways.filter(w => w.k !== 'h'), kind = beneath(b.under);
  const fit = t => L.named(names(t).concat(names(t).map(n => plain(n).replace(/\b(COVERED )?BRIDGE\b/, ''))), b.over), ramp = RAMP.test(over), front = L.FRONT.test(over), old = OLD.test(over) || front, blank = NOTHING.test(over) || !over;
  // OLD US 50 isn't US 50, and a ramp of I-84 isn't I-84
  const digits = s => plain(s).match(/\d+/g) || [], is = r => { const N = r.ways.flatMap(w => names(w.t)), was = N.some(n => OLD.test(plain(n)) || L.FRONT.test(plain(n))), f = r.ways.some(w => fit(w.t)); if (ramp !== link(r.ways[0]) || front && r.ways.some(w => /^motorway/.test(w.h) || /^I ?\d/.test(w.t.ref || ''))) return false; if (old) return was ? f || N.some(n => digits(n).some(d => digits(over).includes(d))) : f && r.ways.every(w => SMALL.test(w.h)); return f && !(was && N.every(n => OLD.test(plain(n)))); };
  const R = chains(road, alike).map(r => ({ ...r, near: nearest(r.g, b.lat, b.lng), fits: is(r), link: link(r.ways[0]), small: r.ways.every(w => SMALL.test(w.h)), names: [...new Set(r.ways.flatMap(w => shown(w.t)))] }));
  const all = [];
  R.forEach(r => {
    const decks = chains(r.ways.filter(deck), () => true).map(d => { const len = length(d.g), m = along(d.g, len / 2); return { at: m, len, off: nearest(d.g, b.lat, b.lng)[0], g: d.g, id: d.ways[0].id, deck: true, covered: d.ways.some(w => w.t.covered === 'yes' || w.t.bridge === 'covered'), w: d.ways[0] }; });
    const spots = decks.slice(); low.forEach(w => { if (deck(w) || w.t.tunnel === 'yes' && w.k === 'r') return; crossings(r.g, w.g, b.lat, b.lng, 200).forEach(([la, ln]) => { if (decks.some(d => nearest(d.g, la, ln)[0] < 40)) return; const n = nearest(r.g, la, ln); spots.push({ at: [la, ln, n[1]], len: null, off: Math.hypot((la - b.lat) * KY, (ln - b.lng) * kx(la)), g: null, id: w.id, over: w }); }); });
    if (r.near[0] <= 150) spots.push({ at: [r.near[2], r.near[3], r.near[1]], len: null, off: r.near[0], g: null, id: null, bare: true });
    spots.forEach(s => {
      const c = { ...s, r, score: 0, why: [] }, add = (n, w) => { c.score += n; c.why.push(w); }, own = s.g || r.g;
      // what is beneath it there: named in the list, or at least of that kind
      const under = low.concat(road.filter(w => !r.ways.includes(w))).filter(w => (s.g ? crossings(s.g, w.g, s.at[0], s.at[1], 400).length : s.over === w || crossings(r.g, w.g, s.at[0], s.at[1], 25).length) && !(w.k === 'h' && deck(w) && +(w.t.layer || 1) >= +((s.w && s.w.t.layer) || 1)));
      c.below = under; const says = under.some(w => L.named(names(w.t), b.under) && names(w.t).length), sort = !kind || under.some(w => w.k === kind) || kind !== 'h' && !ways.some(w => w.k === kind && nearest(w.g, b.lat, b.lng)[0] <= 60);      // creeks are often missing on the map
      // the road goes beneath another one here, and isn't on a bridge: not the one on top
      const beneathOne = !s.deck && road.some(w => !r.ways.includes(w) && deck(w) && crossings(w.g, r.g, s.at[0], s.at[1], 40).length); if (beneathOne) c.under = true;
      c.fits = r.fits; c.says = says; c.sort = sort;
      if (r.fits) add(5, 'name'); if (s.deck) add(3, 'deck'); if (says) add(3, 'crosses it'); else if (kind && sort) add(1.5, 'crosses such a thing'); else if (kind && s.deck) add(-1.5, 'crosses something else');
      if (ramp && !r.link) add(-3, 'not a ramp'); if (!ramp && r.link) add(-3, 'a ramp'); if (r.small && !r.fits) add(-2, 'a small road'); if (old && !r.names.some(n => OLD.test(plain(n))) && !r.small) add(-2, 'not the old road'); if (!old && r.names.length && r.names.every(n => OLD.test(plain(n)))) add(-2, 'an old road');
      if (s.deck && b.lenM > 0) { const d = Math.abs(s.len - b.lenM); c.long = d <= Math.max(15, b.lenM * .4); if (c.long) add(1.5, 'length'); else if (s.len > b.lenM * 3 + 30 || s.len < b.lenM / 3 - 5) add(-1.5, 'another length'); }
      if (b.across && s.covered) add(2, 'covered'); add(-s.off / 25, Math.round(s.off) + ' m'); if (s.bare) add(-1, 'nothing marked'); all.push(c);
    });
  });
  const C = all.filter(c => !c.under && !(!c.r.fits && c.r.names.length && kind === 'h' && L.named(c.r.names, b.under))).sort((x, y) => y.score - x.score), best = C[0], answer = (v, why, c) => { if (c && c.g && Math.hypot((c.at[0] - b.lat) * KY, (c.at[1] - b.lng) * kx(c.at[0])) > 150) {      // a very long deck: stay by the listed point, at least 20 m onto it, not in the middle
      const q = nearest(c.g, b.lat, b.lng), L2 = length(c.g); let d = 0, at = null; for (let m = 20; m <= L2 - 20; m += 5) { const s = along(c.g, m), e = Math.hypot((s[0] - q[2]) * KY, (s[1] - q[3]) * kx(s[0])); if (!at || e < d) { d = e; at = s; } } if (at) c = { ...c, at };
      if (v === 'sure' && c.off > 30 && !c.long) { v = 'doubt'; why = 'its name, on a far longer bridge farther off'; } } return ({ v, why, ...(c && { lat: +c.at[0].toFixed(5), lng: +c.at[1].toFixed(5), brg: Math.round(c.at[2]) % 180, names: c.r.names, id: c.r.ways[0].id, off: Math.round(c.off), deck: !!c.deck, fits: c.r.names.length > 0 && c.r.ways.every(w => { const s = shown(w.t); return !s.length || L.named(s, b.over) && (!front || s.some(n => L.FRONT.test(plain(n)))); }), len: c.len && Math.round(c.len), score: +c.score.toFixed(1) }) }); };
  if (!best) return answer('none', R.length ? 'every road there runs beneath a bridge or is the one crossed' : 'no road on the map there');
  const apart = (c, d) => Math.hypot((c.at[0] - d.at[0]) * KY, (c.at[1] - d.at[1]) * kx(c.at[0]));
  const beside = c => c.r !== best.r && turn(c.at[2], best.at[2]) < 25 && c.r.names.some(n => best.r.names.includes(n)) && apart(c, best) < 60;      // the other half of a divided road
  // rivals: other roads that would do. Two places on one road are the same answer: who drives there crosses the bridge
  const rivals = C.filter(c => c.r !== best.r && !beside(c)), next = rivals[0], lead = next ? best.score - next.score : 99, clear = lead >= 2 || best.deck && best.off <= 10 && best.long && next.off >= best.off + 30, named = R.some(r => r.fits), split = C.some(c => c.r === best.r && c.deck && best.deck && c !== best && apart(c, best) > 40 && best.score - c.score < 1.5);
  // other roads that could be meant: not driveways, not the road that runs beneath
  const others = m => R.filter(r => r.near[0] <= m && !r.small && r !== best.r && !beside({ r, at: [r.near[2], r.near[3], r.near[1]] }) && !r.names.some(n => best.r.names.includes(n))), roads = others(60).length, evidence = best.deck || best.over, only = !roads, link1 = ramp === best.r.link, sure = why => answer('sure', why, best);
  if (ASIDE.test(over) && !best.r.small) return { v: 'none', why: 'an entrance beside the road, which the map doesn’t have' };
  if (best.r.small && !best.fits && !(blank && best.deck)) return answer('doubt', 'only a small road', best);
  if (best.fits) {
    const same = rivals.some(c => c.fits && c.off < best.off + 40);      // another road by that name
    if (evidence && best.off <= 150 && clear && !split && (best.off <= 60 || best.says || best.long && best.deck || only)) return sure('its name' + (best.deck ? ', on a bridge' : ', over ' + (best.over.k === 'w' ? 'water' : 'a railroad')));
    if (best.bare && !same && best.off <= (only ? 100 : 15) && kind !== 'h') return sure('its name, no bridge marked'); if (best.bare && !same && best.off <= 10) return sure('its name, no bridge marked');
    return answer('doubt', same || !clear ? 'two that fit' : 'its name, far off or nothing marked', best);
  }
  // the numbers contradict each other. An interstate is always listed as one: closing it for the bridge of another road would be the worst mistake (US 20 in Illinois, whose point is on I-294)
  const mine = L.numbers(over), its = L.numbers(best.r.names.join(' / '));
  if (best.r.names.some(n => /^I \d+$/.test(n)) && (front || !/\bI(NTERSTATE|H|R|S)? ?0*\d/.test(over))) { const own = all.find(c => c.deck && c.off <= 60 && c.r.ways.some(w => fit(w.t)) && !c.r.names.some(n => /^I \d+$/.test(n))); return own ? answer('doubt', 'its name, on a bridge beside an interstate', own) : mine.length || /\d/.test(over) ? answer('none', 'an interstate there, which the list doesn’t name') : answer('doubt', 'an interstate there, which the list doesn’t name', best); }
  if (its.length && mine.some(n => /^(I|US)/.test(n)) && !mine.some(n => its.includes(n))) return answer('doubt', 'the road there has another number', best);
  // no name that fits: the place has to be plain
  // the list gives a street's name, the map gives that road another one
  const clash = best.r.names.length > 0 && !/\d/.test(over) && /\b(ST|STREET|RD|ROAD|AVE?|AVENUE|DR|DRIVE|LN|LANE|BLVD|HWY|HIGHWAY|PIKE|PKWY|WAY|CT|COURT)\b/i.test(over);
  const right = best.deck && best.sort && link1 && best.off <= 15 && !rivals.some(c => c.deck && c.off < 40);
  if (named) return right && best.says && (best.long || best.off <= 5) ? sure('a bridge right there over what the list names, though another road has the name') : answer('doubt', 'another road there has the name', best);
  if (evidence && only && clear && link1 && (best.off <= 30 || best.deck && best.over && best.off <= 60 || best.deck && best.over && best.long && best.off <= 100) && (best.sort || best.deck && best.off <= 15 && kind !== 'h')) return sure('the only road there' + (best.deck ? ', on a bridge' : ', over what the list says'));
  if (best.deck && best.says && best.off <= 60 && clear && link1) return sure('on a bridge over what the list names');
  if (right && best.long && lead >= 2) return sure('the only bridge that fits, right there');
  if (best.bare && !clash && !others(100).length && best.off <= 15 && kind !== 'h' && kind !== 'r' && link1 && b.lenM <= 60) return sure('the only road for 100 m, no bridge marked');
  return answer('doubt', roads ? 'other roads there too' : best.deck ? 'a bridge, farther off' : best.bare ? 'the only road there, no bridge marked' : 'crosses such a thing, farther off', best);
}

/**
 * A bridge the road passes under: does the map agree with the listed point and road? ways: as for match(), 110 m around.
 * -> {v, lat, lng, brg, off, names, top}: 'right' the listed road passes beneath a bridge at most 40 m from the point; 'off' the same, farther away;
 *    'swapped' the listed road is the one on top and the other one runs beneath; 'other' a road passes beneath there, but by another name;
 *    'level' the listed road is there, with no bridge over it on the map; 'none' nothing of it.
 */
function under(b, ways) {
  const road = ways.filter(w => w.k === 'h' && !/^(footway|path|cycleway|steps|proposed|bridleway|corridor|pedestrian|platform|construction|abandoned|razed)$/.test(w.h)), tops = ways.filter(w => w.k !== 'w' && deck(w)), is = (w, text) => names(w.t).length > 0 && L.named(names(w.t), text), hits = [];
  road.forEach(r => tops.forEach(d => { if (d === r || deck(r) && +(d.t.layer || 1) <= +(r.t.layer || 1)) return; crossings(d.g, r.g, b.lat, b.lng, 120).forEach(([lat, lng]) => { const n = nearest(r.g, lat, lng); hits.push({ lat: +lat.toFixed(5), lng: +lng.toFixed(5), brg: Math.round(n[1]) % 180, off: Math.round(Math.hypot((lat - b.lat) * KY, (lng - b.lng) * kx(lat))), r, d, low: is(r, b.under), high: is(d, b.over), flip: is(r, b.over) && !is(r, b.under), flop: is(d, b.under) && !is(d, b.over) }); }); }));
  hits.sort((x, y) => x.off - y.off); const say = (v, h) => ({ v, ...(h && { lat: h.lat, lng: h.lng, brg: h.brg, off: h.off, names: shown(h.r.t), top: shown(h.d.t), sure: h.high }) }), good = hits.find(h => h.low && h.high) || hits.find(h => h.low);
  if (good) return say(good.off <= 40 ? 'right' : 'off', good); const turned = hits.find(h => h.flip && h.flop); if (turned) return say('swapped', turned); if (hits[0] && hits[0].off <= 40) return say('other', hits[0]);
  const r = road.find(w => is(w, b.under)); return r ? { v: 'level', off: Math.round(nearest(r.g, b.lat, b.lng)[0]), names: shown(r.t) } : { v: 'none' };
}

// ---------- the kept matches, and what goes into the lists ----------
const FILE = path.join(__dirname, 'bridge-map.json'), key = b => [b.lat.toFixed(5), b.lng.toFixed(5), b.over, b.under].join('|');
const lines = f => fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).bridges.map(x => [x[0], x]) : [];
let kept = null; /** The matches; those of bridge-moved.json (tools/gen-bridge-moved.js) replace the ones made at a wrong listed place. own: without them. */
const read = own => own ? new Map(lines(FILE)) : kept || (kept = new Map([...lines(FILE), ...lines(path.join(__dirname, 'bridge-moved.json'))]));
/**
 * The map's part of a list, for LowBridges.mapped(). list: the bridges in the order of the list, {lat, lng, over, under}. By place and names, so a rebuild needs no network;
 * a bridge that isn't in the file yet simply has no match.
 */
function overlay(list, matches = read()) {
  let was = 0; const n = x => Math.round(x * 1e5).toString(36), out = [];
  list.forEach((b, i) => { const m = matches.get(key(b)); if (!m || m[1] === 'n') return; const [, v, lat, lng, brg, names] = m; out.push([(i - was).toString(36), n(lat - b.lat), n(lng - b.lng), brg, names == null ? '' : names.length ? names.join(';') : '-', v === 'd' ? 'd' : ''].join('|').replace(/\|+$/, '')); was = i; });
  return out.join('~');
}
/** The same bridge list the app reads, before anything of the map: decoded from the packed text. at: which columns are what is crossed and the road. */
function rows(text, u, o) { let la = 0; return text ? text.split('~').map(s => { const p = s.split('|'); la += parseInt(p[0], 36); return { lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, under: p[u] || '', over: p[o] || '' }; }) : []; }
/** Puts the map's part into a list, last of all: it goes by row number, so nothing may be sorted or left out afterwards. key: a list of tools/road-data.js. */
function attach(key, d, matches) {
  if (key === 'weights') d.map = overlay(rows(d.text, 3, 4).concat(rows(d.rated, 3, 4)), matches); else if (key === 'closed') d.map = overlay(rows(d.text, 3, 4), matches);
  else if (key === 'low') { d.acrossMap = overlay(rows(d.across, 6, 7), matches); d.underMap = require('./gen-under-map.js').overlay(d); } return d;
}
/** Every bridge you drive over, and every one you drive under, as the shipped lists have them. */
function listed() {
  const w = require(web + 'bridgeweights-data.js'), l = require(web + 'lowbridges-data.js'), c = require(web + 'closedbridges-data.js'), len = (text, i) => text.split('~').map(s => +s.split('|')[i] || 0), of = (text, u, o, n, more) => { const N = len(text, n); return rows(text, u, o).map((b, i) => ({ ...b, lenM: N[i], ...more })); };
  return { over: [...of(w.text, 3, 4, 2, { list: 'weight' }), ...of(w.rated, 3, 4, 2, { list: 'weight, tons unknown' }), ...of(c.text, 3, 4, 2, { list: 'closed' }), ...of(l.across, 6, 7, 4, { list: 'low framing', across: true })], under: of(l.text, 4, 5, 3, { list: 'low' }) };
}

// ---------- the map ----------
// overpass-api.de: one request at a time, 40 places each, 11 s apart. Faster, and it refuses the connection for a while. Every answer is kept, so a run goes on where it stopped.
const wait = ms => new Promise(r => setTimeout(r, ms)), point = b => b.lat.toFixed(5) + ',' + b.lng.toFixed(5), REACH = { over: 200, under: 110 };
const KEYS = new Set(['name', 'ref', 'alt_name', 'old_name', 'official_name', 'loc_name', 'name_1', 'name_2', 'old_ref', 'unsigned_ref', 'bridge', 'bridge:name', 'tunnel', 'covered', 'layer', 'oneway', 'junction', 'access', 'service', 'surface', 'lanes', 'tiger:name_base', 'tiger:name_type', 'tiger:name_base_1', 'maxheight', 'maxweight', 'start_date', 'nhd:gnis_name']);
async function ask(q, tries) {
  for (let i = 0; ; i++) {
    try { const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'bridge-list-check/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(120000) }); if (!r.ok) throw Error('http ' + r.status); const j = await r.json(); if (j.remark) throw Error(j.remark.slice(0, 100)); await wait(11000); return j.elements; }
    catch (e) { if (i >= tries) throw Error('The map server refused: ' + e.message); await wait(Math.min(900000, 300000 * (i + 1))); }
  }
}
const NOROAD = /^(footway|path|cycleway|steps|proposed|bridleway|corridor|pedestrian|platform|crossing|bus_stop|street_lamp|elevator)$/, way = l => /way\/(\d+)>\t"?([hwr])"?\t"([^"]*)"/.exec(l);
/** f(the 40 places, [{id, k, h, t, g}]) for each answer. */
async function places(set, todo, tries, f) {
  const m = REACH[set]; todo = todo.map(p => [p, ...p.split(',').map(Number)]).sort((a, b) => Math.floor(a[1]) - Math.floor(b[1]) || a[2] - b[2]).map(x => x[0]);
  for (let i = 0; i < todo.length; i += 40) {
    const some = todo.slice(i, i + 40), els = await ask('[out:json][timeout:90];(' + some.map(p => { const [la, ln] = p.split(',').map(Number), dy = m / KY, dx = m / kx(la), box = '(' + [la - dy, ln - dx, la + dy, ln + dx].map(x => x.toFixed(5)).join(',') + ')'; return 'way[highway]["highway"!~"' + NOROAD.source + '"]' + box + ';way[railway]' + box + ';way[waterway]' + box + ';'; }).join('') + ');out tags geom qt;', tries);
    f(some, els.filter(w => w.geometry).map(w => ({ id: w.id, k: w.tags.highway ? 'h' : w.tags.railway ? 'r' : 'w', h: w.tags.highway || w.tags.railway || w.tags.waterway, t: Object.fromEntries(Object.entries(w.tags).filter(([k]) => KEYS.has(k))), g: w.geometry.map(g => [g.lat, g.lon]) })), i + some.length, todo.length);
  }
}
const close = (p, w, m) => { const [la, ln] = p.split(',').map(Number); return nearest(w.g, la, ln)[0] <= m; };
async function download(dir, want) {
  const file = n => path.join(dir, n), done = fs.existsSync(file('done-ov.json')) ? JSON.parse(fs.readFileSync(file('done-ov.json'), 'utf8')) : { over: [], under: [] }, tagged = new Set(Object.keys(tagsIn(dir)));
  for (const set of ['over', 'under']) { const have = new Set(done[set]), todo = [...new Set(want[set].map(point))].filter(p => !have.has(p)); console.log(set, 'new places', todo.length);
    await places(set, todo, 20, (some, ways, n, all) => {
      const fresh = ways.filter(w => !tagged.has(String(w.id))); fresh.forEach(w => tagged.add(String(w.id))); if (fresh.length) fs.appendFileSync(file('tags-ov.jsonl'), fresh.map(w => JSON.stringify([w.id, w.t])).join('\n') + '\n');
      const o = []; some.forEach(p => ways.forEach(w => { if (close(p, w, REACH[set])) o.push('POINT(' + p.split(',').reverse().join(' ') + ')\t<https://www.openstreetmap.org/way/' + w.id + '>\t"' + w.k + '"\t"' + w.h + '"\t"LINESTRING(' + w.g.map(q => q[1] + ' ' + q[0]).join(',') + ')"'); })); fs.appendFileSync(file('ways-' + set + '-ov.tsv'), o.join('\n') + '\n');
      done[set].push(...some); fs.writeFileSync(file('done-ov.json'), JSON.stringify(done)); console.log(set, n, '/', all);
    }); }
}
function tagsIn(dir) { const o = {}, a = path.join(dir, 'tags.json'), b = path.join(dir, 'tags-ov.jsonl'); if (fs.existsSync(a)) Object.assign(o, JSON.parse(fs.readFileSync(a, 'utf8'))); if (fs.existsSync(b)) fs.readFileSync(b, 'utf8').split('\n').filter(Boolean).forEach(l => { const [i, x] = JSON.parse(l); o[i] = x; }); return o; }
/** One line of bridge-map.json. The map's names only where the listed one doesn't fit them. */
const entry = (b, m) => m.v === 'none' ? [key(b), 'n', m.why] : [key(b), m.v === 'sure' ? 's' : 'd', m.lat, m.lng, m.brg, m.fits ? null : m.names.slice(0, 4).map(n => n.replace(/[|~;]/g, ' ')), m.id, m.why];
/** For the road-data job: bridges of a list that bridge-map.json doesn't know, looked up now. file keeps the answers. At most 400; without an answer they have no match, which is how they were checked before there were any. */
async function missing(name, d, file) {
  const have = read(), got = fs.existsSync(file) ? new Map(JSON.parse(fs.readFileSync(file, 'utf8')).map(x => [x[0], x])) : new Map(), all = name === 'low' ? rows(d.across, 6, 7).map((b, i) => ({ ...b, lenM: +d.across.split('~')[i].split('|')[4] || 0, across: true })) : name === 'weights' || name === 'closed' ? [d.text, d.rated].filter(Boolean).flatMap(x => { const n = x.split('~'); return rows(x, 3, 4).map((b, i) => ({ ...b, lenM: +n[i].split('|')[2] || 0 })); }) : [];
  const todo = all.filter(b => !have.has(key(b)) && !got.has(key(b))).slice(0, 400); if (todo.length) await places('over', [...new Set(todo.map(point))], 2, (some, ways) => { some.forEach(p => { const near = ways.filter(w => close(p, w, REACH.over)); todo.filter(b => point(b) === p).forEach(b => got.set(key(b), entry(b, match(b, near)))); }); fs.writeFileSync(file, JSON.stringify([...got.values()])); });
  return todo.length;
}
/** f(place, ways) for every place of a set, one downloaded part at a time. */
function around(dir, set, f) {
  const tags = tagsIn(dir);
  fs.readdirSync(dir).filter(n => n.startsWith('ways-' + set + '-')).forEach(n => {
    const by = new Map(), G = new Map(); fs.readFileSync(path.join(dir, n), 'utf8').split('\n').forEach(l => { const m = way(l), p = /POINT\(([-\d.]+) ([-\d.]+)\)/.exec(l); if (!m || !p || NOROAD.test(m[3])) return; const id = +m[1]; if (!tags[id]) return;      // taken off the map since
      const g = G.get(id) || line(l.slice(l.lastIndexOf('\t'))); if (!g) return; G.set(id, g); const k = (+p[2]).toFixed(5) + ',' + (+p[1]).toFixed(5); (by.get(k) || by.set(k, new Map()).get(k)).set(id, { id, k: m[2], h: m[3], t: tags[id] || {}, g }); });
    by.forEach((w, k) => f(k, [...w.values()]));
  });
}
function line(s) { const m = /(?:LINESTRING|POLYGON|MULTIPOLYGON)\s*\(+([^)]*)\)/.exec(s); return m && m[1].split(',').map(p => { const [x, y] = p.trim().split(' ').map(Number); return [y, x]; }); }

module.exports = { attach, entry, missing, read, under, listed, download, around, overlay, rows, key, FILE, match, beneath, nearest, crossings, chains, names, shown, plain, length, turn };

async function main() {
  const one = process.argv.find(a => a.startsWith('--missing=')); if (one) { const [name, file] = one.slice(10).split(',', 2), L = { low: 'lowbridges', weights: 'bridgeweights', closed: 'closedbridges' }[name]; console.log('LOOKED UP ' + await missing(name, require(web + L + '-data.js'), file)); return; }
  const dir = process.argv.slice(2).find(a => !a.startsWith('--')); if (!dir) throw Error('Give a folder for the downloads'); const want = listed(), before = read(true), out = new Map(), count = {};
  if (process.argv.includes('--fetch')) await download(dir, want);
  const at = {}; for (const set of ['over']) { const by = new Map(); want[set].forEach(b => { const p = point(b); (by.get(p) || by.set(p, []).get(p)).push(b); }); at[set] = by; }
  const seen = new Set(); around(dir, 'over', (p, ways) => { seen.add(p); (at.over.get(p) || []).forEach(b => take(b, match(b, ways))); });
  // a place without any road, water or railroad has no line in the answer; one never asked about keeps what it had
  const asked = new Set(JSON.parse(fs.readFileSync(path.join(dir, 'done-ov.json'), 'utf8')).over); want.over.forEach(b => { if (out.has(key(b))) return; if (asked.has(point(b))) take(b, { v: 'none', why: 'nothing on the map there' }); else if (before.has(key(b))) out.set(key(b), before.get(key(b))); });
  function take(b, m) {
    const c = count[b.list] = count[b.list] || { sure: 0, doubt: 0, none: 0 }, had = out.get(key(b)); c[m.v]++; if (had && had[1] !== 'n') return;
    out.set(key(b), entry(b, m));
  }
  fs.writeFileSync(FILE, '{"about":"Made by tools/gen-bridge-map.js; docs/BRIDGE_MAP.md. © OpenStreetMap contributors, Open Database License 1.0. One line a bridge: listed latitude|longitude|road|crossed, s sure d doubtful n not found, latitude, longitude, bearing, the map’s names where the listed one doesn’t fit, way number, why. To undo one, delete its line and run the list generators.",\n"date":' + JSON.stringify(process.argv.includes('--fetch') ? new Date().toISOString().slice(0, 10) : fs.statSync(path.join(dir, 'done-ov.json')).mtime.toISOString().slice(0, 10)) + ',\n"bridges":[\n' + [...out.values()].map(x => JSON.stringify(x)).join(',\n') + '\n]}\n');
  console.table(count);
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
