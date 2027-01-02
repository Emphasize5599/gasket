// Makes assets/web/lengthlimits-data.js: roads where a state limits how long a truck, its trailer or its kingpin distance may be.
// Sources, their terms, assumptions and what is left out: docs/TURNING_ROOM.md.
// Run: node tools/gen-length-limits.js [cacheFolder]   (the answers are kept there; without it everything is asked again)
const fs = require('fs'), path = require('path'), T = require('../assets/web/truckroute.js'), LIMITS = require('../assets/web/lengthlimits.js');
const SOURCES = {
  CA: { name: 'Caltrans QuickMap, California Truck Network', url: 'https://quickmap.dot.ca.gov/data/v2_truck_ctn.kml', kml: true },
  OR: { name: 'ODOT Route Map 7', url: 'https://gis.odot.state.or.us/arcgis1006/rest/services/agol/CCD_Routemaps/MapServer/8', where: "COLOR NOT IN ('Green','Brown')" },
  OR1: { name: 'ODOT Group Map 1', url: 'https://gis.odot.state.or.us/arcgis1006/rest/services/agol/CCD_Routemaps/MapServer/0', where: '1=1' },
  VA: { name: 'VDOT Designated Truck Routes and Restrictions', url: 'https://vdotgisportal.vdot.virginia.gov/env/rest/services/AGOL/Designated_Truck_Routes_and_Restrictions/FeatureServer/1', where: 'TRUCKZONE_TYPE_CD IN (12,15,16,17,18,19,20,21,22,23,24,32,33,34,63)' },
  NC: { name: 'NCDOT North Carolina Truck Network', url: 'https://services.arcgis.com/NuWFvHYDMVmmxMeM/arcgis/rest/services/NCTN/FeatureServer/0', where: "Color='Black'" }
};
const t = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
/* A rule. who: semi (a tractor with its trailer), truck (that or a straight truck), rig (that or anything towing), any.
 * ok: the rig may use the road when it meets one of these; an empty list = none may. through: only trucks that don't stop there.
 * adv: the state advises against it, it isn't forbidden. */
const semi = (ok, say, more) => ({ who: 'semi', ok, say, ...more }), R = {
  caLegal: semi([{ len: 65, kpra: 40 }], 'semis may be 65 ft long in all, with 40 ft from kingpin to rear axle'),
  orPurple: semi([{ trailer: 48 }, { trailer: 53, len: 65 }], 'semis with a trailer over 48 ft may be 65 ft long in all'),
  orBlack: semi([{ len: 65 }], 'semis may be 65 ft long in all'), orBlue: semi([{ len: 60 }], 'semis may be 60 ft long in all'),
  orRed1: semi([{ trailer: 53, len: 60 }], 'semis may be 60 ft long in all'), orRed2: semi([{ trailer: 40, len: 60 }], 'semis may be 60 ft long in all, with a trailer of 40 ft')
};
const kpra = (ft, adv) => semi([{ kpra: ft }], adv ? 'the state advises against trailers with more than ' + ft + ' ft from kingpin to rear axle' : 'no trailers with more than ' + ft + ' ft from kingpin to rear axle', adv ? { adv: true } : {});

/** One line of Caltrans' live truck map (QuickMap), with the map's color (ta and nn: open to 53 ft trailers; cl, kpra: California Legal and Advisory;
 * sr: a special restriction, in words). Until 2026 the 2020 layer Truck_Network was used; it has the same fields and lacks the routes 58 to 88. */
function california(p) {
  const rt = t(p.RT).replace(/^0+/, '').replace(/[A-Z]$/, ''), k = t(p.KPRA), note = t(p.COMMENT), out = []; let d = t(p.DESIG); if (!/^\d+$/.test(rt)) return null;
  if (!p.FROM && !p.TO) return d === 'cl' || d === 'kpra' ? { left: 'line without a place' } : null;      // about 30 miles of bare lines that contradict the full ones beside them
  if (/^temporary/i.test(note)) return { left: 'temporary' };
  const any = /^No vehicles over (\d+) feet/i.exec(note), combo = /^Trucks\/combinations over (\d+) feet/i.exec(note), king = /KPRA\) over (\d+) feet prohibited/i.exec(note), other = /otherwise,? (?:route is )?(California Legal|Advisory (\d+)|Terminal Access|National Network)/i.exec(note);
  if (any) out.push({ who: 'any', ok: [{ len: +any[1] }], say: 'nothing longer than ' + any[1] + ' ft' }); if (combo) out.push({ who: 'rig', ok: [{ len: +combo[1] }], say: 'no truck or combination longer than ' + combo[1] + ' ft' });
  if (king) out.push(kpra(+king[1])); if (/no tractor-trailers/i.test(note)) out.push(semi([], 'no tractor-trailers on the ferry'));
  if (/No Trucks over 4 axles/i.test(note)) out.push(semi([], 'no trucks with more than 4 axles, and a semi usually has 5'));
  let advice = k === '' ? 30 : /^\d+$/.test(k) ? +k : null;      // an empty one is the old layer's "<30", on 6,331 of 6,337 miles that both have
  if (d === 'sr') { d = other ? other[2] ? 'kpra' : /Legal/i.test(other[1]) ? 'cl' : 'ta' : /yellow \((\d+)' KPRA advisory\)/.test(note) ? 'kpra' : /^38 for single/.test(k) ? 'cl' : ''; if (other && other[2]) advice = +other[2]; }
  if (d === 'cl' || d === 'kpra') out.push(R.caLegal);
  if (d === 'kpra') { if (!(advice >= 30 && advice <= 40)) throw Error('California KPRA ' + k); out.push(kpra(advice, true)); }
  return out.length ? { roads: [{ road: 'CA-' + rt, num: 'S' + rt }], rules: out } : p.DESIG === 'sr' && !d ? { left: 'only a truck, weight or hazmat ban' } : null;      // a US route keeps its number: numbers() is given both below
}
/** The KML's lines as rows with the fields above. */
function quickmap(text) {
  const f = (x, k) => t((new RegExp('<strong>' + k + ':</strong>([^<]*)').exec(x) || [])[1]);
  return text.split('<Placemark>').slice(1).map(x => ({ properties: { DESIG: (/#truck_(\w+)/.exec(x) || [])[1], RT: f(x, 'Route'), FROM: f(x, 'Begin Location'), TO: f(x, 'End Location'), KPRA: f(x, 'KPRA'), COMMENT: f(x, 'Comment').replace(/^None$/, '') }, geometry: { type: 'MultiLineString', coordinates: [...x.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/g)].map(m => m[1].trim().split(/\s+/).map(p => p.split(',').slice(0, 2).map(Number))).filter(l => l.length > 1) } }));
}
const VA = { 12: [semi([], 'no through tractor-trailers', { through: true })], 15: [{ who: 'truck', ok: [{ len: 35 }], through: true, say: 'no through trucks longer than 35 ft' }], 16: [semi([{ len: 65 }], 'semis may be 65 ft long in all')], 17: [{ who: 'truck', ok: [{ len: 40 }], through: true, say: 'no through trucks longer than 40 ft' }],
  18: [semi([{ len: 28 }], 'no tractor-trailers longer than 28 ft')], 19: [{ who: 'truck', ok: [{ len: 30 }], say: 'no trucks longer than 30 ft' }], 20: [{ who: 'truck', ok: [{ len: 45 }], say: 'no trucks longer than 45 ft' }], 21: [{ who: 'any', ok: [{ len: 25 }], say: 'nothing longer than 25 ft' }], 22: [{ who: 'any', ok: [{ len: 30 }], say: 'nothing longer than 30 ft' }],
  23: [{ who: 'any', ok: [{ len: 35 }], say: 'nothing longer than 35 ft' }], 24: [{ who: 'any', ok: [{ len: 40 }], through: true, say: 'no through vehicles longer than 40 ft' }], 63: [{ who: 'any', ok: [{ len: 40 }], say: 'nothing longer than 40 ft' }],
  32: [semi([], 'the state advises against tractor-trailers', { adv: true })], 33: [{ who: 'any', ok: [{ len: 30 }], adv: true, say: 'the state advises against anything longer than 30 ft' }], 34: [{ who: 'any', ok: [{ len: 35 }], adv: true, say: 'the state advises against anything longer than 35 ft' }] };
const VA_SAYS = { 12: /no through tractor trailers/i, 15: /35/, 16: /65/, 17: /40/, 18: /28/, 19: /30/, 20: /45/, 21: /25/, 22: /30/, 23: /35/, 24: /40/, 32: /tractor trailers not recommended/i, 33: /30/, 34: /35/, 63: /40/ };
function virginia(p) {
  const c = p.TRUCKZONE_TYPE_CD; if (p.TERMINATION_DT && p.TERMINATION_DT < Date.now()) return null; if (!VA_SAYS[c].test(p.TRUCKZONE_TYPE_DSC)) throw Error('Virginia changed type ' + c + ': ' + p.TRUCKZONE_TYPE_DSC);
  const n = t(p.RTE_COMMON_NM), m = /^(IS|I|US|VA|SR|SC|FR)-?0*(\d+)/.exec(n), local = (/^([A-Z][A-Za-z.' ]{2,40}?(?:Road|Rd|Street|St|Avenue|Ave|Drive|Dr|Lane|Ln|Highway|Hwy|Pike|Parkway|Pkwy|Blvd|Boulevard))\b/.exec(t(p.COMMENT_TXT)) || [])[1] || '';
  const num = m && m[1] !== 'FR' ? (m[1][0] === 'I' ? 'I' : m[1] === 'US' ? 'US' : 'S') + +m[2] : '', road = num ? num.replace(/^(I|US|S)/, x => x === 'S' ? 'VA-' : x + '-') : '', name = local || (m ? '' : n.replace(/\(.*/, '').replace(/^[A-Z]{1,2}-\d+\S*/, '').trim());
  return road || name ? { roads: [{ road: road || name, num, name }], rules: VA[c] } : null;
}
/** 30000194 = NC 194, 20000064 = US 64, 21000064 and other second digits = its alternate or business road, 4000… = a state (secondary) road. */
function ncRoad(code) { const s = String(code || '').replace(/\D/g, ''), m = /^([1-4])(\d)\d(\d{5})/.exec(s.padEnd(8)); if (!m) return null; const n = +m[3], k = +m[1]; return n ? { road: ['', 'I-', 'US-', 'NC-', 'SR '][k] + n, num: ['', 'I', 'US', 'S', 'S'][k] + n } : null; }
function carolina(p) {
  const d = t(p.DESCRIPTIO).replace(/trailors/g, 'trailers'), out = []; if (/to be in effect only while/i.test(d)) return null;
  const re = /no (through )?(truck tractors?|trucks?) with (?:a )?(?:semi)?trailers?(?: longer tha[nt] (\d+) feet)?/gi; let m;
  while ((m = re.exec(d))) { const ft = m[3] ? +m[3] : 0, thr = !!m[1]; out.push(semi(ft ? [{ trailer: ft }] : [], 'no ' + (thr ? 'through ' : '') + 'semis' + (ft ? ' with a trailer longer than ' + ft + ' ft' : ''), thr ? { through: true } : {})); }
  const all = out.find(r => !r.through), keep = out.filter(r => !(all && r.through && (!all.ok.length || r.ok.length && r.ok[0].trailer >= all.ok[0].trailer)));      // the same limit for everyone says it already
  const road = ncRoad(p.ROUTE || p.RouteID || p.Route); return keep.length && road ? { roads: [road], rules: keep } : null;
}
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 110574, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
/** Oregon: a red road's limit depends on its group, which is on another map: the nearest line of that map decides. */
function oregon(groups) {
  const cells = new Map(), key = p => Math.floor(p[0] * 50) + ',' + Math.floor(p[1] * 50);
  groups.forEach(g => lines(g.geometry).forEach(l => l.forEach(p => (cells.get(key(p)) || cells.set(key(p), []).get(key(p))).push([p, t(g.properties.LEGEND)]))));
  function group(ls) { const by = {}; ls.forEach(l => l.filter((p, i) => i % Math.ceil(l.length / 12) === 0).forEach(p => { let b = [150, '']; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [q, g] of cells.get(key([p[0] + i / 50, p[1] + j / 50])) || []) { const d = dist(p, q); if (d < b[0]) b = [d, g]; } by[b[1]] = (by[b[1]] || 0) + 1; })); return Object.keys(by).sort((a, b) => by[b] - by[a])[0] || ''; }
  return (p, geo) => {
    const c = t(p.COLOR), name = t(p.ALL_RTE); if (c === '??') return { left: 'not decided by ODOT yet' }; if (!/\d/.test(name)) return { left: 'ramp or connection without a number' }; const rule = { Purple: R.orPurple, Black: R.orBlack, Blue: R.orBlue, Red: 1 }[c]; if (!rule) throw Error('Oregon color ' + c);
    const g = c === 'Red' ? group(lines(geo)) : '', r = c !== 'Red' ? rule : g === 'Group 1' ? R.orRed1 : /Group [23]/.test(g) ? R.orRed2 : null; if (!r) return { left: 'no group' };
    // OR-42S is another road than OR-42, and its B is the map's "OR 18 Business"
    const roads = [...name.matchAll(/\b(I|US|OR)[- ]?0*(\d+)([A-Z]?)\b/g)].map(m => m[3] ? { road: m[1] + '-' + m[2] + m[3], num: '', name: m[1] + ' ' + m[2] + (m[3] === 'B' ? ' Business' : m[3]) } : { road: m[1] + '-' + m[2], num: (m[1] === 'OR' ? 'S' : m[1]) + m[2] });
    return roads.length ? { roads, rules: [r] } : { left: 'number not read: ' + name };
  };
}
function lines(g) { return !g ? [] : (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []).map(l => l.map(c => [c[1], c[0]])).filter(l => l.length > 1); }
/** Douglas-Peucker: no point is farther than m meters from the line that stays. */
function simple(p, m) {
  if (p.length < 3) return p; const keep = new Uint8Array(p.length), todo = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1;
  while (todo.length) { const [a, b] = todo.pop(), kx = 111320 * Math.cos(p[a][0] * Math.PI / 180), dx = (p[b][1] - p[a][1]) * kx, dy = (p[b][0] - p[a][0]) * 110574, L = dx * dx + dy * dy; let far = m, at = 0;
    for (let i = a + 1; i < b; i++) { const x = (p[i][1] - p[a][1]) * kx, y = (p[i][0] - p[a][0]) * 110574, s = L ? Math.max(0, Math.min(1, (x * dx + y * dy) / L)) : 0, d = Math.hypot(x - dx * s, y - dy * s); if (d > far) { far = d; at = i; } } if (at) { keep[at] = 1; todo.push([a, at], [at, b]); } }
  return p.filter((_, i) => keep[i]);
}
/** Pieces that touch become one line. A line sent twice counts once: Caltrans sends undivided roads once per direction. */
function join(ls) {
  const seen = new Set(), left = ls.filter(l => { const a = JSON.stringify(l), b = JSON.stringify(l.slice().reverse()); return !seen.has(a) && !seen.has(b) && seen.add(a); }), out = []; while (left.length) { let l = left.shift().slice(), more = true; while (more) { more = false; for (let i = 0; i < left.length; i++) { const q = left[i], a = l[0], z = l[l.length - 1];
    const x = dist(z, q[0]) < 15 ? l.concat(q) : dist(z, q[q.length - 1]) < 15 ? l.concat(q.slice().reverse()) : dist(a, q[q.length - 1]) < 15 ? q.concat(l) : dist(a, q[0]) < 15 ? q.slice().reverse().concat(l) : null; if (x) { l = x; left.splice(i, 1); more = true; break; } } } out.push(l); } return out;
}
/** rows: [{st, roads, rules, geometry}] -> {rules, roads: [state, road, number, name, [rule numbers], [lines]]} */
function build(rows, tolerance = 10) {
  const rules = [], at = new Map(), by = new Map(), rule = r => { const k = JSON.stringify(r); if (!at.has(k)) { at.set(k, rules.length); rules.push(r); } return at.get(k); };
  rows.forEach(r => { const k = JSON.stringify([r.st, r.roads.map(x => x.road).join('/'), r.roads.map(x => x.num).filter(Boolean).join(' '), r.roads[0].name || '', r.rules.map(rule)]); (by.get(k) || by.set(k, []).get(k)).push(...lines(r.geometry)); });
  return { rules, roads: [...by].map(([k, l]) => [...JSON.parse(k), join(l).map(p => T.encode(simple(p, tolerance), 5))]).filter(r => r[5].length).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1].localeCompare(b[1], 'en', { numeric: true })) };
}
async function all(key, dir) {
  const S = SOURCES[key], file = dir && path.join(dir, key + (S.kml ? '-live' : '') + '.json'); if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const get = async q => { for (let n = 0; ; n++) try { const r = await fetch(S.url + '/query?' + new URLSearchParams(q), { signal: AbortSignal.timeout(60000) }), j = await r.json(); if (j.error) throw Error(JSON.stringify(j.error)); return j; } catch (e) { if (n > 1) throw e; } };
  if (S.kml) {
    const r = await fetch(S.url, { signal: AbortSignal.timeout(120000) }), rows = quickmap(await r.text()), n = {}; rows.forEach(x => { n[x.properties.DESIG] = (n[x.properties.DESIG] || 0) + 1; });
    if (!r.ok || rows.length < 6000 || !['nn', 'ta', 'cl', 'kpra', 'sr'].every(k => n[k] > 50) || Object.keys(n).length !== 5 || rows.some(x => !x.properties.RT)) throw Error(key + ': the live map looks different: ' + r.status + ' ' + rows.length + ' ' + JSON.stringify(n)); if (file) fs.writeFileSync(file, JSON.stringify(rows)); return rows;
  }
  const ids = (await get({ where: S.where, returnIdsOnly: 'true', f: 'json' })), list = ids.objectIds.sort((a, b) => a - b), out = [];
  for (let i = 0; i < list.length; i += 200) { const j = await get({ objectIds: list.slice(i, i + 200).join(','), outFields: '*', outSR: '4326', geometryPrecision: '6', f: 'json' }); out.push(...j.features.map(f => ({ properties: f.attributes, geometry: f.geometry && f.geometry.paths ? { type: 'MultiLineString', coordinates: f.geometry.paths } : null }))); }
  if (out.length !== list.length) throw Error(key + ': ' + out.length + ' of ' + list.length + ' rows'); if (file) fs.writeFileSync(file, JSON.stringify(out)); return out;
}
/** California's layer names a US route by its number alone; the map calls US 395 and CA 395 apart. */
const CA_US = new Set(['6', '50', '95', '97', '101', '199', '395']);
/** Every state route, from Caltrans' postmiles: the truck map lacks one (187, on 2027-01-01), and a road that
 * isn't in it must not pass as one without a limit. */
const CA_ROUTES = 'https://caltrans-gis.dot.ca.gov/arcgis/rest/services/CHhighway/SHN_Postmiles_Tenth/MapServer/0', CA_INTERSTATE = new Set(['5', '8', '10', '15', '40', '80', '105', '110', '205', '210', '215', '238', '280', '380', '405', '505', '580', '605', '680', '710', '780', '805', '880', '980']);
async function caRoutes(dir) {
  const file = dir && path.join(dir, 'CA-routes.json'); if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const j = await (await fetch(CA_ROUTES + '/query?' + new URLSearchParams({ where: '1=1', groupByFieldsForStatistics: 'Route', outStatistics: JSON.stringify([{ statisticType: 'count', onStatisticField: 'Route', outStatisticFieldName: 'n' }]), returnGeometry: 'false', f: 'json' }), { signal: AbortSignal.timeout(60000) })).json(), out = (j.features || []).map(f => t(f.attributes.Route));
  if (out.length < 200) throw Error('California routes: ' + out.length + ' ' + JSON.stringify(j.error || '')); if (file) fs.writeFileSync(file, JSON.stringify(out)); return out;
}
const bare = r => t(r).replace(/^0+/, '').replace(/[A-Z]$/, '');
/** State routes (not interstates or US routes) without a single row in the truck layer. */
function missing(every, rows) { const have = new Set(rows.map(f => bare(f.properties.RT))); return [...new Set(every.map(bare))].filter(r => /^\d+$/.test(r) && !have.has(r) && !CA_INTERSTATE.has(r) && !CA_US.has(r)).sort((a, b) => a - b); }
/** Roads the map marks as open to long trucks (hgv:national_network = yes or terminal_access) that have no number a state's list could name:
 * city and county truck routes. One question for all four states. Valhalla's own truck_route can't be used: it is also set for
 * "no", and for California Legal roads (65 ft). */
const MARKS = 'https://overpass-api.de/api/interpreter', MARKED = '[out:csv(::id,"hgv:national_network",highway,ref,name;true;"|")][timeout:90];area["ISO3166-2"~"^US-(CA|NC|OR|VA)$"]->.a;way(area.a)["hgv:national_network"~"^(yes|terminal_access)$"][highway][highway!~"^(motorway|trunk)|_link$"];out;';
function marks(text) {
  const row = text.trim().split(/\r?\n/), ids = []; if (row.shift() !== '@id|hgv:national_network|highway|ref|name') throw Error('Marked roads: ' + text.slice(0, 200));
  row.forEach(l => { const [id, mark, , ref, ...name] = l.split('|'); if (!/^(yes|terminal_access)$/.test(mark) || !(+id > 0)) throw Error('Marked roads: ' + l); if (!LIMITS.numbered({ names: ref.split(';').concat(name.join('|')) })) ids.push(+id); });
  let at = 0; return [...new Set(ids)].sort((a, b) => a - b).map(i => { const s = (i - at).toString(36); at = i; return s; }).join(' ');
}
async function marked(dir) {
  const file = dir && path.join(dir, 'marked.csv'); if (file && fs.existsSync(file)) return marks(fs.readFileSync(file, 'utf8'));
  const r = await fetch(MARKS, { method: 'POST', body: new URLSearchParams({ data: MARKED }), headers: { 'User-Agent': 'truck-road-list/1.0' }, signal: AbortSignal.timeout(120000) }), text = await r.text(), out = marks(text);
  if (out.split(' ').length < 3000) throw Error('Marked roads: only ' + out.split(' ').length); if (file) fs.writeFileSync(file, text); return out;
}
/** Cities where a long semi may use only some roads: tools/length-zones.json, by hand from the official rules; outlines from the city's own borough boundaries. */
function zones() { return JSON.parse(fs.readFileSync(path.join(__dirname, 'length-zones.json'), 'utf8')).map(z => ({ state: z.state, name: z.name, rules: z.rules, free: z.free.map(x => x.box), rings: z.rings })); }
async function main() {
  const dir = process.argv[2]; if (dir) fs.mkdirSync(dir, { recursive: true }); const keys = Object.keys(SOURCES), [every, open, ...list] = await Promise.all([caRoutes(dir), marked(dir), ...keys.map(async k => [k, await all(k, dir)])]), got = Object.fromEntries(list), rows = [], left = {};
  const read = { CA: california, VA: virginia, NC: carolina, OR: oregon(got.OR1) };
  for (const k of Object.keys(read)) for (const f of got[k]) { const x = read[k](f.properties, f.geometry); if (!x || x.left) { const w = k + ' ' + (x ? x.left : 'no length limit'); left[w] = (left[w] || 0) + 1; continue; } if (k === 'CA' && CA_US.has(x.roads[0].num.slice(1))) x.roads = [{ road: 'US-' + x.roads[0].num.slice(1), num: 'US' + x.roads[0].num.slice(1) }]; rows.push({ st: k, ...x, geometry: f.geometry }); }
  const d = { date: new Date().toISOString().slice(0, 10), ...build(rows), marked: open, zones: zones() }, miles = {}, lost = missing(every, got.CA); if (lost.length) { let i = d.rules.findIndex(r => JSON.stringify(r) === JSON.stringify(R.caLegal)); d.gaps = [['CA', lost.join(' '), i]]; console.log('California routes without a row:', lost.join(' ')); } d.roads.forEach(r => { miles[r[0]] = (miles[r[0]] || 0) + r[5].reduce((n, l) => n + T.measure(T.decode(l, 5)).length, 0) / 1609.344; });
  const text = JSON.stringify(d); fs.writeFileSync(path.join(__dirname, '../assets/web/lengthlimits-data.js'), '/* Made by tools/gen-length-limits.js; see docs/TURNING_ROOM.md. Roads where a state limits the length of a truck, its trailer or its kingpin distance,\n * read on ' + d.date + ' from ' + [...new Set(keys.map(k => SOURCES[k].name))].join(', ') + ', and the rules of New York City. Simplified for Gasket; not a legal document.\n * roads: [state, road, number, name, rules, lines (encoded, 5 digits)]; gaps: [state, its highways the list leaves out, the rule most such roads have];\n * zones: cities where a long semi may use only some roads (tools/length-zones.json); marked: ways without a number that OpenStreetMap marks as open to long trucks, by id, each as the step from the one before in base 36\n * (data \u00a9 OpenStreetMap contributors, Open Database License) */\n(function(r){var d=' + text + ";if(typeof module!=='undefined'&&module.exports)module.exports=d;else r.LENGTH_LIMITS=d;})(typeof window==='undefined'?globalThis:window);\n");
  console.log('marked ways without a number', open.split(' ').length); console.log('roads', d.roads.length, 'rules', d.rules.length, 'miles', JSON.stringify(miles), 'left out', JSON.stringify(left), 'bytes', text.length, 'zipped', require('zlib').gzipSync(text).length); d.rules.forEach((r, i) => console.log(i, JSON.stringify(r), d.roads.filter(x => x[4].includes(i)).length));
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); }); else module.exports = { marks, california, quickmap, virginia, carolina, oregon, ncRoad, missing, build, simple, join, lines };
