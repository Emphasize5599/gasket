// Makes assets/web/railbridges-data.js: US railroad bridges over roads. Sources, licences and limits: docs/RAIL_BRIDGES.md.
// Run: node tools/gen-rail-bridges.js cacheDir     (every download is kept there; delete a file to fetch it again)
// --map: OpenStreetMap's part must come from tools/rail-from-map.js, run into the same folder before. Without it, the query server is asked.
//   osm    OpenStreetMap through QLever (ODbL): every railway bridge way that crosses a road way, and the road's maxheight
//   state  Illinois (CC BY-SA 2.0), Washington, Missouri, Indiana, Colorado and Kansas DOT clearances, National Bridge Inventory, and FOUND
//          below: heights only, for bridges in osm
//   fra    FRA crossing inventory (public domain): railroad-over-road crossings with no osm bridge within 150 m
// The three stay in separate parts of the file because their licences differ; railbridges.js joins them when it opens.
const fs = require('fs'), path = require('path'), dir = process.argv[2] || '';
globalThis.window = globalThis.window || {}; require('../assets/web/states.js'); const LIM = require('../assets/web/limits.js');
// the outlines are coarse: 1.5 km of slack keeps bridges on the shore and at the border (and a few just across it)
const stateAt = (la, ln) => LIM.stateAt(la, ln) || [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => LIM.stateAt(la + a * 0.0135, ln + b * 0.0175)).find(Boolean) || null;
const UA = { 'User-Agent': 'gasket-research/1.0' }, wait = ms => new Promise(r => setTimeout(r, ms)), file = f => path.join(dir, f), partly = process.argv.includes('--partly'), read = f => partly && /^st-/.test(f) && !fs.existsSync(file(f)) ? [] : JSON.parse(fs.readFileSync(file(f), 'utf8'));
// --partly (tools/road-data.js): a state that is down is left out and named; its last good heights are put back there
const kept = async (f, get) => { if (!fs.existsSync(file(f))) { let x; try { x = await get(); } catch (e) { if (!partly || !/^st-/.test(f)) throw e; console.log('NOT READ', f, String(e.message).slice(0, 150)); return; } fs.writeFileSync(file(f), typeof x === 'string' ? x : JSON.stringify(x)); console.log('saved', f); } };
const json = async (u, q) => { for (let i = 0; ; i++) try { const r = await fetch(u + '?' + new URLSearchParams(q), { headers: UA, signal: AbortSignal.timeout(60000) }), j = await r.json(); if (j.error) throw Error(new URL(u).host + ' ' + JSON.stringify(j.error)); return j; } catch (e) { if (i > 3) throw e; await wait(5000 * (i + 1)); } };
async function arc(u, where, fields, geometry) { const out = []; for (let at = 0; ;) { const j = await json(u + '/query', { f: 'json', where, outFields: fields, returnGeometry: !!geometry, outSR: 4326, orderByFields: fields.split(',')[0], resultOffset: at, resultRecordCount: 1000 }); out.push(...j.features.map(f => geometry ? { ...f.attributes, _g: f.geometry } : f.attributes)); at += j.features.length; if (!j.features.length || !j.exceededTransferLimit && j.features.length < 1000) return out; } }

// QLever allows 600 s of query time an hour per address (its own words, 2026-12-31), and says how long to wait once that is used up.
// That account ("auto-...") was the same for a PC and for GitHub, and fuller than our own questions make it, so others share it.
// So: count our own time and stop at 480 s an hour, wait as long as it says, and give up after two hours of waiting in all.
const PRE = 'PREFIX geo: <http://www.opengis.net/ont/geosparql#>\nPREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>\nPREFIX geof: <http://www.opengis.net/def/function/geosparql/>\nPREFIX s: <https://qlever.cs.uni-freiburg.de/spatialSearch/>\n';
const used = []; let waited = 0;
/** ms to wait before the next question: used = [when it ended, how long it took], both ms. */
function pause(used, now, most = 480000, hour = 3600000) { let sum = used.reduce((s, [at, ms]) => s + (now - at < hour ? ms : 0), 0), until = now; for (const [at, ms] of used) { if (sum < most) break; if (now - at < hour) { sum -= ms; until = at + hour; } } return until - now; }
/** What a 429 asks for, in ms, or null: "Please retry in 258s". */
const retryIn = (text, header) => { const m = /retry in (\d+(?:\.\d+)?) ?s/i.exec(text), s = m ? +m[1] : /^\d+$/.test(header || '') ? +header : null; return s == null ? null : (s + 5) * 1000; };
async function ask(q) {
  const rest = async (ms, why) => { waited += ms; if (waited > 7200000) throw Error('OpenStreetMap query server: two hours of waiting are used up (' + why + ')'); if (ms > 30000) console.log('waiting', Math.round(ms / 1000), 's:', why); await wait(ms); };
  for (let i = 0, lost = 0; ; i++) {
    const p = pause(used, Date.now()); if (p > 0) await rest(p, 'our own share of the hour is used');
    const from = Date.now(); let r, t; try { r = await fetch('https://qlever.dev/api/osm-planet', { method: 'POST', headers: { ...UA, 'Content-Type': 'application/sparql-query', Accept: 'text/tab-separated-values' }, body: PRE + q, signal: AbortSignal.timeout(170000) }); t = await r.text(); } catch (e) { used.push([Date.now(), Date.now() - from]); if (++lost > 2) throw e; await rest(60000, 'no answer, ' + e.message); continue; }
    if (r.status === 429) { if (i > 20) throw Error(r.status + ' ' + t.slice(0, 300)); await rest(retryIn(t, r.headers.get('retry-after')) || 65000, 'the server asks for it'); continue; }
    used.push([Date.now(), Date.now() - from]); console.log('query', Math.round((Date.now() - from) / 1000), 's'); if (r.ok) return t; throw Error(r.status + ' ' + t.slice(0, 300));
  }
}
const box = (w, e, s, n) => `BIND(geof:centroid(?g) AS ?c) FILTER(geof:longitude(?c)>${w} && geof:longitude(?c)<${e} && geof:latitude(?c)>${s} && geof:latitude(?c)<${n})`, BOX = box(-141, -52, 24, 70);
const RAIL = 'VALUES ?k { "rail" "light_rail" "subway" "narrow_gauge" "tram" "disused" "abandoned" "preserved" "construction" "monorail" }', ROAD = 'VALUES ?hw { "motorway" "motorway_link" "trunk" "trunk_link" "primary" "primary_link" "secondary" "secondary_link" "tertiary" "tertiary_link" "unclassified" "residential" "living_street" "service" "road" "track" }';
const way = u => +(/way\/(\d+)/.exec(u || '') || [])[1] || 0, text = s => s.replace(/^"/, '').replace(/"(@[\w-]+|\^\^.*)?$/, ''), tsv = f => fs.readFileSync(file(f), 'utf8').split('\n').slice(1).filter(Boolean).map(l => l.split('\t'));
const one = (s, v) => s.replace(/\{.*\}/, '{ ' + v.map(x => '"' + x + '"').join(' ') + ' }'), less = (s, v) => s.replace(' "' + v + '"', '');
const RAILS = RAIL.match(/"[^"]+"/g).map(x => x.slice(1, -1)), ROADS = ROAD.match(/"[^"]+"/g).map(x => x.slice(1, -1)), KEYS = ['ref', 'name', 'bridge', 'layer', 'tunnel', 'maxheight', 'maxheight:signed', 'access', 'hgv'];
// what the query server is asked, in parts it can answer within its time. A map file gives all of it in pairs.tsv
const PAIRS = [['pairs.tsv', less(RAIL, 'monorail'), less(ROAD, 'track'), BOX], ['pairs-alaska.tsv', RAIL, ROAD, box(-180, -141, 50, 72)], ['pairs-islands.tsv', RAIL, ROAD, box(-162, -64, 17, 24)], ['pairs-monorail.tsv', one(RAIL, ['monorail']), ROAD, BOX], ['pairs-track.tsv', less(RAIL, 'monorail'), one(ROAD, ['track']), BOX],
  ['pairs-beside.tsv', one(RAIL, ['subway', 'light_rail', 'monorail']), one(ROAD, ['trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service']), BOX, 6]];      // 6 m: streets lengthwise beneath a line, which never cross it
const pairs = () => PAIRS.filter(([f]) => fs.existsSync(file(f))).flatMap(([f]) => tsv(f));

/**
 * All numbers of a road, interstates first, then US highways, then the rest. The server gives a road with two numbers ("I 30;US 67") as two answers in any order,
 * so the order is made here: otherwise the name, and whether it is an interstate, would change by chance from one run to the next.
 */
function refs(s) { const rank = r => /^I[ -]?\d/.test(r) ? 0 : /^US\b/.test(r) ? 1 : 2; return [...new Set(String(s || '').split(';').map(r => r.trim()).filter(Boolean))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true })); }
async function download() {
  if (process.argv.includes('--map') && !['pairs.tsv', 'heights.tsv', 'tags.json', 'level.tsv'].every(f => fs.existsSync(file(f)))) throw Error('nothing from a map here: tools/rail-from-map.js comes first');      // the scheduled job never asks the query server: it refused GitHub on 2027-01-01
  const join = (near, left, right, more) => `SERVICE s: { _:c s:algorithm s:libspatialjoin ; ${near ? 's:joinType s:within-dist ; s:maxDistance ' + near : 's:joinType s:intersects'} ; s:left ${left} ; s:right ${right} ; s:payload ${more}`, rails = (k, b) => `{ SELECT ?r ?k ?g WHERE { ${k} ?r osmkey:railway ?k ; osmkey:bridge ?b ; geo:hasGeometry/geo:asWKT ?g . FILTER(?b != "no") ${b} } }`;
  if (!process.argv.includes('--map')) {
    for (const [f, k, h, b, m] of PAIRS) await kept(f, () => ask(`SELECT ?r ?k ?w ?hw ?g ?wg WHERE { ${rails(k, b)} ${join(m, '?g', '?wg', '?w, ?hw')} . { ${h} ?w osmkey:highway ?hw ; geo:hasGeometry/geo:asWKT ?wg . } } }`));
    await kept('level.tsv', () => ask(`SELECT ?n ?wg WHERE { ${rails(RAIL, box(-180, -52, 17, 72))} ${join(0, '?g', '?wg', '?n')} . { VALUES ?l { "level_crossing" "tram_level_crossing" "crossing" } ?n osmkey:railway ?l ; geo:hasGeometry/geo:asWKT ?wg . } } }`));
  }
  await kept('heights.tsv', () => ask(`SELECT ?r ?hw ?m ?g WHERE { ?r osmkey:highway ?hw ; osmkey:maxheight ?m ; geo:hasGeometry/geo:asWKT ?g . ${BOX} }`));
  const tags = fs.existsSync(file('tags.json')) ? read('tags.json') : {}, ids = [...new Set(pairs().flatMap(r => [way(r[0]), way(r[2])]).filter(i => i && !tags[i]))];
  for (let i = 0; i < ids.length; i += 6000) {
    const some = ids.slice(i, i + 6000), t = await ask('SELECT ?w ?p ?o WHERE { VALUES ?w {' + some.map(x => '<https://www.openstreetmap.org/way/' + x + '>').join(' ') + '} VALUES ?p {' + KEYS.map(k => '<https://www.openstreetmap.org/wiki/Key:' + k + '>').join(' ') + '} ?w ?p ?o }');
    some.forEach(w => tags[w] = {}); t.split('\n').slice(1).forEach(l => { const c = l.split('\t'); if (c.length > 2) { const g = tags[way(c[0])], k = /Key:(.*)>/.exec(c[1])[1], v = text(c[2]); g[k] = k === 'ref' && g[k] ? g[k] + ';' + v : v; } }); fs.writeFileSync(file('tags.json'), JSON.stringify(tags)); console.log('road tags', i + some.length, '/', ids.length); await wait(20000);
  }
  await kept('fra.json', async () => { const out = []; for (let o = 0; ; o += 10000) { const r = await json('https://data.transportation.gov/resource/m2f8-22s6.json', { $where: "crossingposition in('RR Over','RR Under') AND latitude IS NOT NULL", $select: 'crossingid,crossingposition,crossingclosed,crossingtype,crossingpurpose,statename,cityname,street,highwayname,latitude,longitude,latlongsource,revisiondate', $order: 'crossingid', $limit: 10000, $offset: o }); out.push(...r); if (r.length < 10000) return out; } });
  await kept('st-IL.json', () => arc('https://gis1.dot.illinois.gov/arcgis/rest/services/Permits/TruckPermitRoutes/MapServer/15', '1=1', 'OBJECTID,Description,FT_Height,TF_Height', true));
  await kept('st-WA.json', () => arc('https://data.wsdot.wa.gov/arcgis/rest/services/Vertical_Clearance/Vertical_Clearance/FeatureServer/0', '1=1', 'ObjectID,Title,Minimum_Vertical_Clearance_Inches', true));
  await kept('st-MO.json', () => arc('https://mapping.modot.mo.gov/arcgis/rest/services/BaseMap/StateBridges/MapServer/3', '1=1', 'ESRI_OID,MYDESCRIPTION,QUERY_INCHES,UPDATE_DATE', true));
  await kept('st-IN.json', () => arc('https://gis.indot.in.gov/ro/rest/services/DOT/INDOT_RH_BRIDGE_CLEARANCE/MapServer/0', '1=1', 'OBJECTID,BRIDGE_ID,NBI_NUMBER,DIRECTION,MIN_VERT_C,INDOT_MEAS,POSTED_HT', true));
  await kept('st-CO.json', () => arc('https://services.arcgis.com/yzB9WM8W0BO3Ql7d/arcgis/rest/services/Bridges_Vertical_Clearance/FeatureServer/0', '1=1', 'OBJECTID,Highway_Type_and_Number,Feature_intersected,Minimum_Clearance__inches_,Latitude,Longitude', false));
  await kept('st-KS.json', async () => (await Promise.all([0, 1, 2].map(i => arc('https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Vertical_Clearances/MapServer/' + i, '1=1', 'OBJECTID,ROUTE1,VERT_CLEAR1,VERT_CLEAR2,VERT_CLEAR3,VERT_CLEAR4,VERT_CLEAR5,VERT_CLEAR6,UNDER_OVER,FUNC_DESCR,FTCR_DESCR,LATITUDE,LONGITUDE', false)))).flat());
  await kept('nbi-rail.json', () => arc('https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0', "SERVICE_ON_042A IN ('2','4') AND VERT_CLR_UND_REF_054A='H'", 'OBJECTID,SERVICE_UND_042B,FEATURES_DESC_006A,FACILITY_CARRIED_007,VERT_CLR_UND_054B,LATDD,LONGDD'));
}

/** Heights found one at a time, each with its source in docs/RAIL_BRIDGES.md. The place is the listed bridge's own. */
const FOUND = [
  { lat: 36.0664, lng: -102.52211, ft: 15, in: 3, road: 'US 87' },       // Dalhart TX, Union Pacific: the road was lowered, finished March 2018 (13 ft 7 in before)
  // Montana puts height signs on bridges of 15 ft or less over roads that aren't interstates. These four have none (street pictures of 2024-2026): 15 ft at least.
  { lat: 48.23922, lng: -113.56921, ft: 15, in: 0, road: 'US 2', unsigned: true },      // Nimrod, near Essex
  { lat: 46.06578, lng: -108.85716, ft: 15, in: 0, road: 'MT 3', unsigned: true },      // Broadview
  { lat: 46.30044, lng: -109.06643, ft: 15, in: 0, road: 'US 12', unsigned: true },     // west of Lavina
  { lat: 47.4641, lng: -111.13008, ft: 15, in: 0, road: 'US 89', unsigned: true },      // southeast of Great Falls
  // height signs read in Google Street View on 2026-12-24, with the picture's date
  { lat: 33.38467, lng: -86.41194, ft: 14, in: 3, road: 'US 231', sign: '2024-11' },      // Vincent AL, the same sign both ways
  { lat: 35.38943, lng: -101.83275, ft: 15, in: 10, road: 'US 87', reach: 10, sign: '2025-10' },      // US 87/287 north of Amarillo TX, northbound only
  { lat: 35.22543, lng: -80.85558, ft: 14, in: 7, road: 'US 29', sign: '2026-04' },      // Charlotte NC, sign on the southbound side; one undivided road through one opening
  // the same, read on 2027-01-01 (docs/BRIDGE_LOOKUPS.md, the costliest detours)
  { lat: 36.9721, lng: -82.99876, ft: 15, in: 0, road: 'US 119', sign: '2019-07' },      // Harlan County KY, westbound
  { lat: 35.94023, lng: -100.36971, ft: 18, in: 3, road: 'US 83', sign: '2026-07' },      // Canadian TX, both ways
  { lat: 38.83928, lng: -82.13069, ft: 14, in: 7, road: 'WV 62', sign: '2026-11' },      // Point Pleasant WV, both ways
  { lat: 39.54378, lng: -78.45907, ft: 13, in: 7, road: 'MD 51', sign: '2026-06' },      // Oldtown MD, eastbound, on a post 180 m before the bridge
  // batch 2, read on 2027-01-01 (docs/BRIDGE_LOOKUPS.md)
  { lat: 40.17459, lng: -121.04222, ft: 14, in: 1, road: 'CA 89', sign: '2024-10' },      // Wolf Creek Underpass, Greenville CA, both ways
  { lat: 39.78296, lng: -120.62106, ft: 15, in: 3, road: 'CA 89', sign: '2024-10' },      // Blairsden CA, both ways
  { lat: 36.9012, lng: -121.59868, ft: 14, in: 6, road: 'CA 129', sign: '2025-03' },      // east of Watsonville CA, both ways
  { lat: 37.02941, lng: -88.75466, ft: 14, in: 7, road: 'US 62', sign: '2024-09' },      // west of Paducah KY, southwestbound, on a post 280 m before the bridge, the only one over the road there
  { lat: 36.78574, lng: -104.46432, ft: 16, in: 10, road: 'US 64', sign: '2024-12' },      // southwest of Raton NM, both ways
  // The owner's rule of 2026-12-24 (docs/RAIL_BRIDGES.md): looked at by the owner in Street View, no sign seen. A sign is required
  // when a bridge has less than 1 ft over the state's truck height, so the height is that much: 14 ft 6 in, in Oregon 15 ft.
  ...[[35.24952, -81.33576, 'US 74'], [35.30456, -81.77698, 'US 74'], [35.30456, -81.77698, ''], [35.30938, -81.79083, 'US 74'], [35.3155, -81.85659, 'US 74'],      // Kings Mountain, Ellenboro (and its ramps), west of it, Forest City NC
    [33.84240, -84.3613, 'GA 400'], [33.83722, -84.35965, 'GA 400'], [33.80091, -84.3877, 'GA 13'], [33.80134, -84.38756, '', 10], [33.74894, -84.38281, '', 10],      // Atlanta, with the ramps to GA 13 and I-75/85
    [39.30272, -82.91568, 'US 35'], [39.35335, -82.96534, 'US 23', 10], [39.30113, -82.91594, 'US 50'],      // Chillicothe OH
    [44.00188, -121.32829, 'US 97'], [32.1068, -90.0523, 'US 49'], [31.39484, -85.58661, 'US 231'], [31.80638, -85.98845, 'US 231'],      // Bend OR, Florence MS, Ozark and Troy AL
    [37.2742, -78.2949, 'US 460'], [37.39781, -79.15026, 'US 501 BUS'], [32.8453, -83.5935, 'US 80'], [35.27211, -81.15897, '', 10]      // Rice and Lynchburg VA, Macon GA, ramp at Gastonia NC
  ].map(([lat, lng, road, reach]) => ({ lat, lng, road, reach, ft: road === 'US 97' ? 15 : 14, in: road === 'US 97' ? 0 : 6, noSign: true })),
];

/** Heights from official lists, each row checked by hand: {sources, rows}. */
const OFFICIAL = require('./rail-heights.json');

/** Bridges the map still has but that are gone, seen in Google Street View (docs/BRIDGE_LOOKUPS.md): left out of the list. To undo one, delete its line. */
const GONE = [
  { lat: 42.84641, lng: -73.62273, road: 'NY 40', seen: '2026-07' },      // Melrose NY, old railroad: only the stone walls beside the road are left
];

/** A posted height in cm, or null: 13'6", 13 ft 6 in, 4.1 (meters). "default", "none" and the like are not heights. */
function cm(s) {
  s = String(s).replace(/[’′]/g, "'").replace(/[”″]|''/g, '"').trim(); let m;
  if ((m = /^(\d{1,2})\s*(?:'|ft|feet|-)\s*-?(\d{1,2}(?:\.\d+)?)?\s*(?:"|in|')?$/.exec(s))) return +(m[2] || 0) < 12 && +m[1] >= 5 ? (+m[1] * 12 + +(m[2] || 0)) * 2.54 : null;
  if ((m = /^(\d{1,2}(?:\.\d+)?)\s*(ft|feet|')$/.exec(s))) return +m[1] >= 5 ? m[1] * 30.48 : null;
  if ((m = /^(\d{1,2}(?:\.\d+)?)\s*m?$/.exec(s))) return +m[1] >= 1.5 && +m[1] <= 7.5 ? m[1] * 100 : null;
  return null;
}
const RAD = Math.PI / 180, line = s => { const m = /LINESTRING\(([^)]*)\)/.exec(s); return m && m[1].split(',').map(p => p.split(' ').map(Number)); };
function crossings(A, B) {
  const out = []; for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) {
    const [x1, y1] = A[i - 1], [x2, y2] = A[i], [x3, y3] = B[j - 1], [x4, y4] = B[j], d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3); if (!d) continue;
    const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d, u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push({ lat: y1 + t * (y2 - y1), lng: x1 + t * (x2 - x1), brg: Math.atan2((x4 - x3) * Math.cos(y1 * RAD), y4 - y3) });
  } return out;
}
/** How much of a road B runs lengthwise beneath a railroad A, sampled every 10 m: [{lat, lng, on}]; on = within 6 m and at most 25 degrees apart. */
const STEP = 10, flat = (p, la) => [p[0] * 111320 * Math.cos(la * RAD), p[1] * 110574];
function beneath(A, B) {
  const la = B[0][1], a = A.map(p => flat(p, la)), b = B.map(p => flat(p, la)), out = [];
  for (let j = 1; j < b.length; j++) {
    const dx = b[j][0] - b[j - 1][0], dy = b[j][1] - b[j - 1][1], L = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(L / STEP)); if (!L) continue;
    for (let i = j === 1 ? 0 : 1; i <= n; i++) {
      const t = i / n, x = b[j - 1][0] + dx * t, y = b[j - 1][1] + dy * t; let on = false;
      for (let k = 1; k < a.length && !on; k++) { const ex = a[k][0] - a[k - 1][0], ey = a[k][1] - a[k - 1][1], M = ex * ex + ey * ey, u = M ? Math.max(0, Math.min(1, ((x - a[k - 1][0]) * ex + (y - a[k - 1][1]) * ey) / M)) : 0; on = M > 0 && Math.hypot(x - a[k - 1][0] - ex * u, y - a[k - 1][1] - ey * u) <= 6 && Math.abs(dx * ey - dy * ex) / L / Math.sqrt(M) <= Math.sin(25 * RAD); }
      out.push({ lat: B[j - 1][1] + (B[j][1] - B[j - 1][1]) * t, lng: B[j - 1][0] + (B[j][0] - B[j - 1][0]) * t, on });
    }
  }
  return out;
}
const apart = (a, b) => Math.hypot((a.lat - b.lat) * 110574, (a.lng - b.lng) * 111320 * Math.cos(a.lat * RAD)), long = l => l.reduce((s, p, i) => s + (i ? apart(l[i - 1], p) : 0), 0);
/** The covered parts of all roads, [{key, samples, ...}] -> one entry per street and stretch: {..., pts}, 60 m or longer, a point every 50 m. Gaps up to 40 m (a junction) are bridged. */
function stretches(roads) {
  const by = new Map(), out = []; roads.forEach(r => { let run = null; r.samples.forEach(p => { if (p.on) { if (!run) { run = []; if (!by.has(r.key)) by.set(r.key, []); by.get(r.key).push({ ...r, pts: run }); } run.push({ lat: p.lat, lng: p.lng }); } else run = null; }); });
  by.forEach(l => { for (let i = 0; i < l.length; i++) for (let k = i + 1; k < l.length; k++) { const a = l[i].pts, b = l[k].pts, e = a[a.length - 1], z = b[b.length - 1];
    const d = [apart(e, b[0]), apart(e, z), apart(a[0], z), apart(a[0], b[0])], m = Math.min(...d); if (m > 40) continue; const w = d.indexOf(m), s = w === 0 ? a.concat(b) : w === 1 ? a.concat(b.slice().reverse()) : w === 2 ? b.concat(a) : b.slice().reverse().concat(a);
    if (long(s) < (long(a) + long(b)) * 0.9) continue; l[i].pts = s; l.splice(k, 1); k = i; }
    l.filter(x => long(x.pts) >= 60).forEach(x => { const n = [x.pts[0]], e = x.pts[x.pts.length - 1]; x.pts.forEach(p => { if (apart(n[n.length - 1], p) >= 45) n.push(p); }); if (n.length > 1 && apart(n[n.length - 1], e) < 20) n.pop(); if (n[n.length - 1] !== e) n.push(e); out.push({ ...x, samples: undefined, len: Math.round(long(x.pts)), pts: n }); }); });
  return out;
}
/** A short stretch is only a bridge at a flat angle when the same road has an entry for the crossing there, perhaps with a height (GA 400, Atlanta): that one counts. */
const slanted = (s, grid) => s.len < 150 && s.pts.some(p => grid.at(p.lat, p.lng, 60).some(([, b]) => (b.name || '') === (s.name || '')));
const near = (list, size) => { const g = new Map(), k = (a, b) => Math.floor(a / size) + ',' + Math.floor(b / size), add = b => { const q = k(b.lat, b.lng); (g.get(q) || g.set(q, []).get(q)).push(b); }; list.forEach(add); return { add, at: (la, ln, m) => { const o = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const b of g.get(k(la + i * size, ln + j * size)) || []) { const d = Math.hypot((b.lat - la) * 110574, (b.lng - ln) * 111320 * Math.cos(la * RAD)); if (d <= m) o.push([d, b]); } return o.sort((a, b) => a[0] - b[0]); } }; };

/**
 * A list gives each height to one bridge of ours, but one railroad bridge mostly crosses both halves of a divided road. The other half gets the same height only where it is
 * clearly the same bridge: the same road, the same piece of railroad and nothing else above it, the other direction (within 20 degrees), at most 60 m away and no farther than
 * the bridge is long, a bridge of 200 m at most (a long viaduct has many spans), exactly one row in the lists for the first half, none for the other half or beside it, and no
 * lower height known for the first half. And only from lists that say their number is the lowest of the bridge (WHOLE), or give both directions (Illinois, Minnesota where it has
 * two numbers). Otherwise it stays unknown.
 */
const WHOLE = ['IL', 'IN', 'CT', 'OH', 'WA2', 'OK', 'NBI', 'TX'];
function otherHalf(us, states, listed) {
  const over = new Map(), known = new Map(), rows = new Map(), put = (m, k, v) => (m.get(k) || m.set(k, []).get(k)).push(v), out = [];
  us.forEach(b => b.rails.forEach((len, r) => put(over, r, b))); states.forEach(s => put(known, s.b, s.cm)); listed.forEach(x => put(rows, x.b, x));
  const beside = near(listed, 0.02), nums = b => (b.refs.join(' ').match(/\d+/g) || []).map(Number);
  for (const b of us) {
    if (b.cm || known.has(b) || rows.has(b) || !b.name || b.mono || [...b.rails.values()].some(len => len > 200)) continue;
    const reach = Math.min(60, ...b.rails.values()), [half] = [...new Set([...b.rails.keys()].flatMap(r => over.get(r)))].filter(x => x !== b && x.name === b.name && x.hw === b.hw && x.kind === b.kind && apart(x, b) <= reach
      && Math.abs(Math.abs(x.brg - b.brg) / RAD - 180) <= 20 && [...b.rails.keys()].every(r => x.rails.has(r))).sort((x, y) => apart(x, b) - apart(y, b));
    const l = half && rows.get(half); if (!l || l.length !== 1 || !(WHOLE.includes(l[0].src) || l[0].both) || Math.min(half.cm || Infinity, ...known.get(half) || []) < l[0].cm) continue;
    if (beside.at(b.lat, b.lng, 60).some(([, x]) => x !== l[0] && (x.road.some(n => nums(b).includes(n)) || apart(x, b) <= 40))) continue;
    out.push({ src: l[0].src, lat: b.lat, lng: b.lng, cm: l[0].cm, b, half });
  }
  return out;
}

function build() {
  const T = read('tags.json'), H = new Map(tsv('heights.tsv').map(c => [way(c[0]), text(c[2])])), all = [], drop = {}, under = new Map(), spot = p => p[1].toFixed(6) + ',' + p[0].toFixed(6), seen = new Set();
  const level = new Set((fs.existsSync(file('level.tsv')) ? tsv('level.tsv') : []).map(c => /POINT\(([^)]*)\)/.exec(c[1])).filter(Boolean).map(m => spot(m[1].split(' ').map(Number))));
  for (const c of pairs()) {
    const no = w => { drop[w] = (drop[w] || 0) + 1; }, r = way(c[0]), w = way(c[2]); if (!r || !w || r === w) { no('not two ways'); continue; }
    if (seen.has(r + ' ' + w)) continue; seen.add(r + ' ' + w);
    const A = line(c[4]), B = line(c[5]); if (!A || !B) { no('not lines'); continue; }
    const R = T[r] || {}, W = T[w] || {}, top = R.layer != null ? +R.layer : 1, low = W.layer != null ? +W.layer : W.bridge && W.bridge !== 'no' ? 1 : W.tunnel && W.tunnel !== 'no' ? -1 : 0;
    if (!(low < top)) { no('road not below the railroad'); continue; }
    // They share a point: mostly a level crossing beside the bridge. But in the middle of the bridge, without a level crossing marked there, or with the road in a tunnel, the
    // map only joins the two, and the road does go beneath (East Pike St, Horsfield Rd; 2027-01-01). Not for abandoned railroads, where nobody marks level crossings any more
    const ends = new Set(B.map(String)), met = A.filter(p => ends.has(String(p)));
    if (met.length && !(low < 0) && (/^(abandoned|disused)$/.test(text(c[1])) || met.some(p => level.has(spot(p)) || String(p) === String(A[0]) || String(p) === String(A[A.length - 1])))) { no('they meet at a shared point'); continue; }
    if (/^(private|no)$/.test(W.access || '') || W.hgv === 'no') { no('road closed to the public or to trucks'); continue; }
    const kind = text(c[1]), hw = text(c[3]); let raw = H.get(w) || W.maxheight || W['maxheight:signed'];
    // Chicago's freeways are tagged 13'6" from end to end: the state's legal height, not a bridge's (Illinois DOT measures 14 to 31 ft)
    if (raw && /^motorway/.test(hw) && Math.abs(cm(raw) - 411.48) < 0.01 && stateAt(B[0][1], B[0][0]) === 'IL') { no('legal limit, not a height (road kept)'); raw = ''; }
    const nums = refs(W.ref), samples = beneath(A, B);
    if (samples.some(s => s.on)) { const o = under.get(w); if (o) samples.forEach((s, i) => { o.samples[i].on = o.samples[i].on || s.on; }); else { const name = nums[0] || (W.name || '').split(';')[0].trim(), h = raw ? cm(raw) : null; under.set(w, { key: (name || w) + '|' + h, name, hw, cm: h, kind: /^(subway|light_rail|tram|monorail)$/.test(kind) ? 't' : kind === 'abandoned' ? 'a' : '', inter: hw === 'motorway' && nums.some(r => /^I[ -]?\d/.test(r)), samples }); } }
    crossings(A, B).forEach(p => all.push({ ...p, w, r, top: Math.round(long(A.map(q => ({ lat: q[1], lng: q[0] })))), name: nums[0] || (W.name || '').split(';')[0].trim(), refs: nums, hw, kind: /^(subway|light_rail|tram|monorail)$/.test(kind) ? 't' : kind === 'abandoned' ? 'a' : '', mono: kind === 'monorail', cm: raw ? cm(raw) : null, inter: hw === 'motorway' && nums.some(r => /^I[ -]?\d/.test(r)) }));
  }
  // the tracks of one bridge: same road name, along the same lane line (6 m), within 60 m
  const groups = [], grid = near([], 0.002);
  for (const x of all.sort((a, b) => a.lat - b.lat || a.lng - b.lng)) {
    const key = (x.name || x.w) + (x.mono ? ' (monorail)' : ''), hit = grid.at(x.lat, x.lng, 60).find(([, q]) => q.key === key && Math.abs((x.lng - q.lng) * 111320 * Math.cos(q.lat * RAD) * Math.cos(q.brg) - (x.lat - q.lat) * 110574 * Math.sin(q.brg)) < 6);
    const g = hit ? hit[1].g : { p: [] }; if (!hit) groups.push(g); g.p.push(x); grid.add({ lat: x.lat, lng: x.lng, brg: x.brg, key, g });
  }
  const osm = groups.map(({ p }) => { const a = p[0], b = p[p.length - 1], h = p.filter(q => q.cm).map(q => q.cm), k = p.map(q => q.kind); return { rails: new Map(p.map(q => [q.r, q.top])), lat: (a.lat + b.lat) / 2, lng: p.reduce((s, q) => s + q.lng, 0) / p.length, len: Math.max(...p.map(q => Math.hypot((q.lat - a.lat) * 110574, (q.lng - a.lng) * 111320 * Math.cos(a.lat * RAD)))), brg: a.brg, name: a.name, refs: a.refs, hw: a.hw, cm: h.length ? Math.min(...h) : 0, inter: p.every(q => q.inter), mono: !!a.mono, kind: k.includes('') ? '' : k.includes('t') ? 't' : 'a' }; }), out = GONE.map(x => { const b = osm.find(b => Math.hypot((b.lat - x.lat) * 110574, (b.lng - x.lng) * 111320 * Math.cos(x.lat * RAD)) < 30 && (b.name === x.road || b.refs.includes(x.road))); if (!b && !partly) throw Error('the bridge that is gone over ' + x.road + ' isn’t in OpenStreetMap any more: delete its line in GONE'); return b; }), us = osm.filter(b => stateAt(b.lat, b.lng) && !out.includes(b));

  const num = s => (String(s).match(/\d+/g) || []).map(Number), G = near(us.filter(b => !b.mono), 0.02), states = [], listed = [];      // no list of heights says that it means a monorail: DFW's would take those of the railroad beside it
  // up to 30 m: some trestles are that high (WA 261 has 49 ft 9 in beneath it). 99.9 ft and the like mean "no limit", not a height
  const height = (src, lat, lng, h, road, reach, gap, both) => { if (!(h > 200 && h < 3000)) return; const n = num(road), l = G.at(lat, lng, reach || 120), m = l.find(([, b]) => num(b.refs.length ? b.refs.join(' ') : /[A-Z]/.test(b.name.slice(0, 2)) ? b.name : '').some(q => n.includes(q))) || l.find(([d]) => d <= 40); if (m) listed.push({ src, lat, lng, cm: h, both: !!both, road: n, b: m[1] }); if (m && gap && (m[1].cm || states.some(s => s.b === m[1] && s.src !== src))) return; if (m) states.push({ src, lat: m[1].lat, lng: m[1].lng, cm: h, b: m[1] }); };
  read('st-IL.json').forEach(x => { const d = x.Description || '', h = Math.min(x.FT_Height, x.TF_Height); if (/\bR\.?R\.?\b|RAILROAD|BNSF|METRA|AMTRAK/i.test(d) && !/PED|CROSSING|BIKE/i.test(d) && x._g) height('IL', x._g.y, x._g.x, h * 2.54, d.split(/[:@]/)[0]); });
  read('st-WA.json').forEach(x => { const m = /^(.*?) UNDER (.*)$/.exec(x.Title || ''); if (m && /\bRR\b|RAILROAD|BNSF|\bUP\b/i.test(m[2]) && x._g) height('WA', x._g.y, x._g.x, x.Minimum_Vertical_Clearance_Inches * 2.54, m[1]); });
  const RR = /\bR\.?R\.?\b|RAILROAD|RAILWAY|\bRLWY\b|BNSF|AMTRAK|\bUPRR\b/i;
  read('st-MO.json').forEach(x => { const m = /^\d+ \d+ (.*?) Under (.*)$/i.exec((x.MYDESCRIPTION || '').trim()); if (m && RR.test(m[2]) && x._g) { const g = x._g.points ? { x: x._g.points[0][0], y: x._g.points[0][1] } : x._g; height('MO', g.y, g.x, x.QUERY_INCHES * 2.54, m[1]); } });
  // Indiana doesn't say what is above. Within 15 m of a listed bridge it is that bridge.
  read('st-IN.json').forEach(x => { if (x._g) height('IN', x._g.y, x._g.x, Math.floor(x.MIN_VERT_C * 12) * 2.54, '', 15); });
  read('st-CO.json').forEach(x => { if (/^\W*(.*\s)?(RR|RAILROAD)\b.*\bOVER\b/i.test(x.Feature_intersected || '')) height('CO', x.Latitude, x.Longitude, x.Minimum_Clearance__inches_ * 2.54, x.Highway_Type_and_Number); });
  read('st-KS.json').forEach(x => { const h = [1, 2, 3, 4, 5, 6].map(i => cm(x['VERT_CLEAR' + i] || '')).filter(Boolean); if (h.length && RR.test(x.FUNC_DESCR || '') && !RR.test(x.FTCR_DESCR || '')) height('KS', x.LATITUDE, x.LONGITUDE, Math.min(...h), String(+(/^[A-Z](\d{5})/.exec(x.ROUTE1 || '') || [])[1] || '')); });
  FOUND.forEach(x => { const l = G.at(x.lat, x.lng, x.reach || 60).filter(([, b]) => b.name === x.road || b.refs.includes(x.road)); if (!l.length) { const say = 'the height found by hand for ' + x.road + ' at ' + x.lat + ', ' + x.lng + ': no such bridge in OpenStreetMap any more'; if (!partly) throw Error(say); console.log('NOT USED', say); } l.forEach(([, b]) => states.push({ src: x.unsigned ? 'UNSIGNED' : x.noSign ? 'NOSIGN' : x.sign ? 'SIGN' : 'FOUND', lat: b.lat, lng: b.lng, cm: (x.ft * 12 + x.in) * 2.54, b })); });
  // official lists matched to our bridges one by one. Within 15 m: a second track's entry has its own line
  OFFICIAL.rows.forEach(([src, lat, lng, inches, road]) => { const m = G.at(lat, lng, 15).find(([, b]) => b.name === road || b.refs.includes(road)); if (m) { states.push({ src, lat: m[1].lat, lng: m[1].lng, cm: inches * 2.54, b: m[1] }); return; } const say = 'the listed height for ' + road + ' at ' + lat + ', ' + lng + ' (' + src + '): no such bridge in OpenStreetMap any more'; if (!partly) throw Error(say); console.log('NOT USED', say); });
  // newer state lists (docs/BRIDGE_UPDATES.md)
  const more = require('./bridge-updates.json').rail; more.filter(x => x[0] !== 'T').forEach(([src, la, ln, h, road, , both]) => height({ C: 'CT', O: 'OH', M: 'MN', D: 'DC', W: 'WA2', K: 'OK' }[src], la, ln, h, road, 0, false, both));
  read('nbi-rail.json').forEach(x => { if (x.SERVICE_UND_042B !== '2') height('NBI', x.LATDD, x.LONGDD, x.VERT_CLR_UND_054B * 100, x.FEATURES_DESC_006A); });
  more.filter(x => x[0] === 'T').forEach(([, la, ln, h, road]) => height('TX', la, ln, h, road, 0, true));      // TxDOT's layer: only for bridges without any height

  otherHalf(us, states, listed).forEach(s => states.push(s));

  const F = near(osm, 0.02), fra = read('fra.json').filter(x => x.crossingposition === 'RR Over' && x.crossingclosed !== 'Yes' && x.crossingpurpose === 'Highway' && x.crossingtype === 'Public' && x.latlongsource === 'Actual').map(x => ({ lat: +x.latitude, lng: +x.longitude, name: x.street || x.highwayname || '', alt: x.highwayname || '' })).map(x => ({ ...x, alt: /^(NA|N\/A|NONE|PVT.*|PRIVATE.*)$/i.test(x.alt.trim()) ? '' : x.alt })).filter(x => x.lat > 17 && x.lat < 72 && x.lng < -60 && x.lng > -180 && /[A-Z0-9]{2}/i.test(x.name) && !F.at(x.lat, x.lng, 150).length);
  const crossed = near(us, 0.02);
  return { osm, us, states, fra, drop, crossings: all.length, along: stretches([...under.values()]).filter(s => stateAt(s.pts[0].lat, s.pts[0].lng) && !slanted(s, crossed)).sort((a, b) => a.pts[0].lat - b.pts[0].lat || a.pts[0].lng - b.pts[0].lng) };
}

const clean = (s, n) => String(s || '').replace(/[|~\\'"\s]+/g, ' ').trim().slice(0, n), MAX = 460;
const tenths = v => Math.floor(v / 0.254 + 1e-6).toString(36);      // tenths of an inch, so posted feet and inches stay exact
/** name | flags | height | points, each as steps from the one before. */
function packAlong(l) { return l.map(s => { let a = 0, o = 0; return [clean(s.name, 28), (s.inter ? 'i' : '') + s.kind, s.cm ? tenths(s.cm) : '', s.pts.map(p => { const y = Math.round(p.lat * 1e5), x = Math.round(p.lng * 1e5), t = (y - a).toString(36) + ',' + (x - o).toString(36); a = y; o = x; return t; }).join(',')].join('|'); }).join('~'); }
function pack(list, row) { let la = 0; return list.map(b => ({ ...b, a: Math.round(b.lat * 1e5), o: Math.round(b.lng * 1e5) })).sort((a, b) => a.a - b.a || a.o - b.o).map(b => { const s = [(b.a - la).toString(36), b.o.toString(36), ...row(b)].join('|'); la = b.a; return s; }).join('~'); }
module.exports = { cm, crossings, beneath, stretches, slanted, near, otherHalf, packAlong, build, read, refs, pause, retryIn, RAILS, ROADS, KEYS };
if (require.main === module) (async () => {
  if (!dir) throw Error('Give a directory for the downloads'); fs.mkdirSync(dir, { recursive: true });
  await download(); const { osm, us, states, fra, drop, crossings, along } = build(), date = fs.statSync(file('pairs.tsv')).mtime.toISOString().slice(0, 10), has = new Set(states.map(s => s.b));
  // a bridge posted at 4.6 m or more never stops a rig this list is meant for, so it isn't shipped (unless a state lists it lower)
  const ship = us.filter(b => !b.cm || b.cm < MAX || states.some(s => s.b === b && s.cm < MAX)), part = {
    osm: pack(ship, b => [b.cm ? tenths(b.cm) : '', (b.inter ? 'i' : '') + (b.hw === 'motorway' ? 'm' : '') + (/_link$/.test(b.hw) ? 'r' : '') + (/^(service|track)$/.test(b.hw) ? 's' : '') + b.kind, (Math.round(((b.brg / RAD + 360) % 180) / 5) % 36).toString(36), Math.round(b.len).toString(36), clean(b.name, 28)]),
    state: pack(states.filter(s => ship.includes(s.b)), s => [tenths(s.cm), { IL: 'i', WA: 'w', MO: 'm', IN: 'd', CO: 'c', KS: 'k', FOUND: 'f', UNSIGNED: 'u', NOSIGN: 'y', SIGN: 'g', NBI: 'n', CT: 't', OH: 'o', MN: 'e', DC: 'b', WA2: 'w', OK: 'h', TX: 'x' }[s.src] || s.src]), along: packAlong(along.filter(s => !s.cm || s.cm < MAX)), fra: pack(fra, b => [clean(b.name, 24), clean(b.alt, 24) === clean(b.name, 24) ? '' : clean(b.alt, 24)]) };
  const unknown = ship.filter(b => !b.cm && !has.has(b)), n = { osm: ship.length, posted: us.filter(b => b.cm).length, all: us.length, fra: fra.length };
  fs.writeFileSync(path.join(__dirname, '../assets/web/railbridges-data.js'), '/* Made by tools/gen-rail-bridges.js; see docs/RAIL_BRIDGES.md. US railroad bridges over roads.\n * osm: (c) OpenStreetMap contributors, ODbL 1.0, read ' + date + '. state: Illinois DOT (CC BY-SA 2.0), Washington State, Missouri, Indiana (INDOT; as is, no warranty), Colorado, Kansas, Connecticut, Ohio, Minnesota, Oklahoma, Texas, Idaho, Nevada, Oregon, Delaware, New Hampshire, Maine, Pennsylvania, Massachusetts, Utah, New Mexico and Wyoming DOTs, Lancaster County NE, Caltrans, City of San Francisco, District of Columbia (CC BY 4.0), National Bridge Inventory, public notices.\n * fra: Federal Railroad Administration crossing inventory (public domain); places only, no heights. */\n(function(r){var d={date:\'' + date + "',maxCm:" + MAX + ',count:' + JSON.stringify(n) + ",osm:'" + part.osm + "',along:'" + part.along + "',state:'" + part.state + "',fra:'" + part.fra + "'};if(typeof module!=='undefined'&&module.exports)module.exports=d;else r.RAIL_BRIDGES=d;})(typeof window==='undefined'?globalThis:window);\n");
  const c = (l, f) => l.filter(f).length, z = require('zlib').gzipSync(fs.readFileSync(path.join(__dirname, '../assets/web/railbridges-data.js'))).length;
  console.log({ crossings, drop, northAmerica: osm.length, us: us.length, notUs: osm.length - us.length, notUsPosted: c(osm, b => b.cm && !us.includes(b)), usPosted: n.posted, stateHeights: states.length, bySource: states.reduce((o, x) => { o[x.src] = (o[x.src] || 0) + 1; return o; }, {}), newBySource: states.reduce((o, x) => { if (!x.b.cm) o[x.src] = (o[x.src] || 0) + 1; return o; }, {}), bridgesGivenAHeightByAState: c(us, b => !b.cm && has.has(b)), unknown: unknown.length, unknownOnInterstate: c(unknown, b => b.inter), shipped: ship.length, fraOnly: fra.length, streetsBeneath: along.length, streetsBeneathKm: Math.round(along.reduce((s, x) => s + x.len, 0) / 1000), gzip: z }, Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v.length])));
  for (const [k, f] of [['railroad', b => !b.kind], ['transit', b => b.kind === 't'], ['abandoned', b => b.kind === 'a'], ['motorway', b => b.hw === 'motorway' && b.kind !== 't'], ['ramps', b => /_link/.test(b.hw) && b.kind !== 't'], ['trunk', b => b.hw === 'trunk' && b.kind !== 't'], ['primary', b => b.hw === 'primary' && b.kind !== 't'], ['secondary', b => b.hw === 'secondary' && b.kind !== 't'], ['tertiary', b => b.hw === 'tertiary' && b.kind !== 't'], ['local', b => /^(unclassified|residential|living_street|road)$/.test(b.hw) && b.kind !== 't'], ['service', b => b.hw === 'service' && b.kind !== 't']]) { const l = us.filter(f); console.log(k, l.length, 'height', c(l, b => b.cm || has.has(b)), 'unknown, not interstate', c(l, b => !b.cm && !has.has(b) && !b.inter), 'unknown, interstate', c(l, b => !b.cm && !has.has(b) && b.inter)); }
})().catch(e => { console.error(e); process.exit(1); });
