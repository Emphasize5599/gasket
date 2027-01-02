// Railroad bridges over roads (railbridges.js): the owner's rule, which road the route is on, and the list Gasket ships.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const R = require(path.join(web, 'railbridges.js')), T = require(path.join(web, 'truckroute.js')), data = require(path.join(web, 'railbridges-data.js')), G = require('../tools/gen-rail-bridges.js');
const db = R.open(data), map = db.list.filter(b => !b.approx), fra = db.list.filter(b => b.approx);
assert.equal(map.length, data.count.osm); assert.equal(fra.length, data.count.fra); assert.ok(map.length > 20000 && fra.length > 1500); assert.match(data.date, /^20\d\d-/);
assert.ok(db.list.every(b => b.lat > 17 && b.lat < 72 && b.lng < -60 && b.lng > -180 && (b.cm == null || b.cm >= 150 && b.cm < 3000)));
assert.equal(new Set(db.list.map(b => b.id)).size, db.list.length); assert.ok(fra.every(b => b.cm == null), 'the federal crossing list has no heights');
assert.ok(map.filter(b => b.cm != null).length > 5000); assert.ok(map.some(b => b.source === 'Illinois DOT') && map.some(b => b.source === 'Washington State DOT'));
const durham = map.filter(b => Math.hypot(b.lat - 35.99902, b.lng + 78.91008) < 0.002); assert.ok(durham.some(b => Math.abs(b.cm / 2.54 - 148) <= 1), 'the Durham NC "11 foot 8" bridge, 12 ft 4 in today: ' + JSON.stringify(durham));

// a road with several numbers comes in any order: the same name and the same interstate every time
{ // from a map file: osmium's lines -> the files the generator reads
  const M = require('../tools/rail-from-map.js'), w = (id, c, p) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: c }, properties: { '@id': id, ...p } }), us = M.join(), ca = M.join(), rail = w(1, [[-90, 40], [-90, 40.05]], { railway: 'rail', bridge: 'yes', layer: '1', operator: 'X' });
  for (const j of [us, ca]) j.rail(rail); us.rail(w(2, [[-90.001, 40], [-90.001, 40.05]], { railway: 'rail', bridge: 'no' })); us.rail(w(3, [[-90.002, 40], [-90.002, 40.05]], { railway: 'platform', bridge: 'yes' })); us.rail(w(4, [[-150, 61], [-150, 61.05]], { railway: 'rail', bridge: 'yes' }));
  const road = w(10, [[-90.3, 40.02], [-89.7, 40.02]], { highway: 'primary', ref: 'US 67;I 30', maxheight: "13'6\"", lanes: '2' }); us.road(road); ca.road(road); us.road(w(11, [[-90.01, 40.06], [-89.99, 40.06]], { highway: 'primary' })); us.road(w(12, [[-90.01, 40.03], [-89.99, 40.03]], { highway: 'footway' })); us.road(w(13, [[-90.01, 40.04], [-89.99, 40.04]], { highway: 'residential', name: 'A\tB' })); us.road(w(14, [[-150.1, 61.02], [-149.9, 61.02]], { highway: 'primary' }));
  { const j = M.join(); j.rail(rail); j.road(w(20, [[-90.01, 40.01], [-89.99, 40.01], [-89.99, 40.02], [-90.01, 40.02], [-90.01, 40.01]], { highway: 'residential' })); assert.equal(j.done().pairs.length, 1, 'a road that is a closed loop counts'); }
  const d = us.done(), f = M.files([d, ca.done()]); assert.deepEqual(d.pairs.map(p => [p[0], p[2]]), [[1, 10], [1, 13]], 'a long road through many cells; not one that ends short, a footway, or outside the box'); assert.equal(f['pairs.tsv'].trim().split('\n').length, 3, 'in two maps, once'); assert.deepEqual(JSON.parse(f['tags.json']), { 1: { bridge: 'yes', layer: '1' }, 10: { ref: 'US 67;I 30' }, 13: { name: 'A\tB' } });
  assert.equal(f['pairs.tsv'].split('\n')[1], '<https://www.openstreetmap.org/way/1>\t"rail"\t<https://www.openstreetmap.org/way/10>\t"primary"\t"LINESTRING(-90 40,-90 40.05)"\t"LINESTRING(-90.3 40.02,-89.7 40.02)"'); assert.equal(f['heights.tsv'].split('\n')[1], '<https://www.openstreetmap.org/way/10>\t"primary"\t"13\'6""'); }
{ // the query server's budget: 600 s an hour, and its own words when it is used up (GitHub, 2026-12-31)
  const { pause, retryIn } = require('../tools/gen-rail-bridges.js'), M = 60000; assert.equal(pause([], 0), 0); assert.equal(pause([[0, 479000]], M), 0); assert.equal(pause([[0, 480000]], M), 59 * M); assert.equal(pause([[0, 200000], [10 * M, 300000]], 20 * M), 40 * M, 'until enough of it is an hour old'); assert.equal(pause([[0, 480000]], 60 * M), 0);
  assert.equal(retryIn('{"exception": "... used up their budget of 600s of query time per 3600s (...). Please retry in 258s", "query": "x"}'), 263000); assert.equal(retryIn('', '30'), 35000); assert.equal(retryIn('busy', null), null); }
for (const s of ['US 67;I 30', 'I 30;US 67', 'I 30; US 67;I 30']) assert.deepEqual(require('../tools/gen-rail-bridges.js').refs(s), ['I 30', 'US 67']); assert.deepEqual(require('../tools/gen-rail-bridges.js').refs('MT 200;US 89;US 9'), ['US 9', 'US 89', 'MT 200']); assert.deepEqual(require('../tools/gen-rail-bridges.js').refs(), []);
// heights looked up one at a time, and the states added on 2026-12-23 (docs/RAIL_BRIDGES.md)
const spot = (lat, lng) => map.filter(b => Math.abs(b.lat - lat) < 0.0003 && Math.abs(b.lng - lng) < 0.0004), ft = b => b.cm / 30.48;
const dalhart = spot(36.0664, -102.52211).filter(b => b.under === 'US 87'); assert.ok(dalhart.length && dalhart.every(b => Math.abs(ft(b) - 15.25) < 0.01), 'Dalhart after the road was lowered: ' + JSON.stringify(dalhart));
for (const [lat, lng] of [[48.23922, -113.56921], [46.06578, -108.85716], [46.30044, -109.06643], [47.4641, -111.13008]]) assert.ok(spot(lat, lng).some(b => Math.abs(ft(b) - 15) < 0.01 && /^No height sign/.test(b.source)), 'Montana ' + lat);
// the owner looked and saw no sign: 14 ft 6 in, in Oregon 15 ft; a height a state measured stays
for (const [lat, lng, road, h] of [[35.24952, -81.33576, 'US 74', 14.5], [35.24972, -81.33547, 'US 74', 14.5], [35.30475, -81.777, 'US 74', 14.5], [35.30938, -81.79083, 'US 74', 14.5], [35.31568, -81.8566, 'US 74', 14.5], [33.84258, -84.36121, 'GA 400', 14.5], [33.83722, -84.35965, 'GA 400', 14.5], [33.80098, -84.38768, 'GA 13', 14.5], [39.30272, -82.91568, 'US 35', 14.5], [39.35335, -82.96534, 'US 23', 14.5], [39.30113, -82.91594, 'US 50', 14.5], [44.00193, -121.32813, 'US 97', 15], [32.1069, -90.05227, 'US 49', 14.5], [31.39491, -85.58657, 'US 231', 14.5], [31.80637, -85.98857, 'US 231', 14.5], [37.27432, -78.29494, 'US 460', 14.5], [37.39783, -79.15021, 'US 501 BUS', 14.5], [32.84534, -83.59342, 'US 80', 14.5]]) { const l = spot(lat, lng).filter(b => b.under === road && Math.abs(b.lat - lat) < 1e-6); assert.ok(l.length && l.every(b => Math.abs(ft(b) - h) < 0.01 && /^No height sign seen/.test(b.source)), road + ' ' + lat); }
for (const [lat, lng, road, h] of [[33.38467, -86.41194, 'US 231', 14.25], [35.38943, -101.83275, 'US 87', 15 + 10 / 12], [35.22543, -80.85558, 'US 29', 14 + 7 / 12]]) assert.ok(spot(lat, lng).some(b => b.under === road && Math.abs(ft(b) - h) < 0.01 && /^Height sign/.test(b.source)), road + ' sign');
// the costliest detours, looked at on 2027-01-01 (docs/BRIDGE_LOOKUPS.md)
for (const [lat, lng, road] of [[34.8906, -112.46738, 'AZ 89'], [36.77893, -83.0381, 'US 421'], [31.55553, -91.41633, 'US 84'], [36.60441, -83.68713, 'US 25E'], [47.31693, -114.86853, 'MT 135'], [36.79564, -82.99658, 'SR 606'], [36.6336, -82.55367, 'US 58'], [36.64107, -82.73805, 'US 58'], [43.65309, -122.21714, 'OR 58'], [38.79659, -78.36017, 'US 340']]) { const l = spot(lat, lng).filter(b => b.under === road); assert.ok(l.length && l.every(b => b.cm === null), road + ': no sign found by Claude changes nothing until the owner has looked'); }
assert.ok(spot(46.59865, -118.22377).some(b => b.source === 'Washington State DOT' && Math.abs(ft(b) - 49.75) < 0.01), 'a measured height above 10 m counts');
for (const [lat, lng, h] of [[36.9721, -82.99876, 15], [35.94023, -100.36971, 18.25], [38.83928, -82.13069, 14 + 7 / 12], [39.54378, -78.45907, 13 + 7 / 12]]) assert.ok(spot(lat, lng).some(b => Math.abs(ft(b) - h) < 0.01 && /^Height sign/.test(b.source)), lat + ' sign');
assert.ok(spot(39.35349, -82.96567).some(b => b.source === 'Ohio DOT' && ft(b) > 15));
for (const who of ['Missouri DOT', 'Indiana DOT', 'Colorado DOT', 'Kansas DOT', 'Texas DOT']) assert.ok(map.some(b => b.source === who), who);
assert.ok(map.every(b => !b.interstate || b.freeway) && map.some(b => b.freeway && !b.interstate) && map.some(b => b.ramp));

// the rule
const V = (cm, interstate) => R.verdict({ cm, interstate }, 420);
assert.equal(V(430, false), 'fits'); assert.equal(V(420, false), 'fits'); assert.equal(V(419, false), 'low'); assert.equal(V(419, true), 'low', 'too low on an interstate is still too low');
assert.equal(V(null, false), 'unknown'); assert.equal(V(null, true), 'allowed'); assert.equal(R.verdict({ cm: null, interstate: false }, 420, true), 'allowed', 'the route says it is an interstate');

// one bridge in the middle of a 1 km road running east
const O = [35, -92], p = (x, y) => [O[0] + y / 110574, O[1] + x / (111320 * Math.cos(O[0] * Math.PI / 180))], b36 = n => Math.round(n).toString(36), h36 = n => b36(n / 0.254), place = b36(O[0] * 1e5) + '|' + b36(O[1] * 1e5);
const one = (cm, flags = '', name = 'US 64', state = '') => R.open({ date: '2026-01-01', maxCm: 460, osm: [place, cm ? h36(cm) : '', flags, b36(18), '0', name].join('|'), state: state && place + '|' + state, fra: '' });
const road = (y, a = -500, b = 500) => T.measure([p(a, y), p(0, y), p(b, y)]), pc = (names, more) => [{ from: 0, to: 480, names }, { from: 480, to: 520, names, ...more }, { from: 520, to: 1000, names }];
const kind = (d, l, q, need = 420) => { const r = R.check(d, l, q, need); return Object.keys(r).filter(k => r[k].length).map(k => k + ':' + r[k].map(h => h.why)).join(); };
assert.equal(kind(one(0), road(0), pc(['US 64'])), 'avoid:unknown'); assert.equal(kind(one(400), road(0), pc(['US 64'])), 'avoid:low'); assert.equal(kind(one(430), road(0), pc(['US 64'])), '');
assert.equal(kind(one(0, 'i', 'I 40'), road(0), pc(['I 40'])), 'allowed:allowed'); assert.equal(kind(one(400, 'i', 'I 40'), road(0), pc(['I 40'])), 'avoid:low');
assert.equal(kind(one(0, 'r', ''), road(0), pc(['I 40'], { use: 'ramp' })), 'avoid:unknown', 'a ramp is not the interstate');
assert.equal(kind(one(0), road(0), null), 'avoid:unknown', 'on the spot and along the road, even without names'); assert.equal(kind(one(0), road(20), null), 'unsure:unknown');
assert.equal(kind(one(0), road(20), pc(['US 64'])), 'avoid:unknown'); assert.equal(kind(one(0), road(20), pc(['Frontage Road'])), '', 'the road beside it'); assert.equal(kind(one(0), road(50), pc(['US 64'])), '');
assert.notEqual(kind(one(0), road(0), pc(['US 64'], { bridge: true })), 'avoid:unknown', 'the route itself is on a bridge there');
// the road bends right at the bridge: 50 degrees off on one side, but the same road for 20 m before and after (East Clearfield Street, Philadelphia, r10564)
{ const bend = T.measure([p(-320, -380), p(0.3, 0.3), p(500, 0)]), L = bend.cum[1], q = (a, b, from = L - 200, to = L + 200) => [{ from: 0, to: from, names: ['Reach Street'] }, { from, to: L, names: [a] }, { from: L, to, names: [b] }, { from: to, to: bend.length, names: [b] }];
  assert.equal(kind(one(0, '', 'East Clearfield Street'), bend, q('East Clearfield Street', 'East Clearfield Street')), 'avoid:unknown'); assert.equal(kind(one(430, '', 'East Clearfield Street'), bend, q('East Clearfield Street', 'East Clearfield Street')), '', 'high enough');
  const corner = T.measure([p(0, -500), p(0, 0), p(500, 0)]), c = [{ from: 0, to: 500, names: ['West Lake Street'] }, { from: 500, to: 1000, names: ['North Keeler Avenue'] }]; assert.match(kind(one(0, '', 'West Lake Street'), corner, c), /^(unsure:unknown)?$/, 'never avoided for turning the corner');
  const past = T.measure([p(-500, 0), p(-11, 0), p(-11, 500)]); assert.equal(kind(one(0, '', 'US 13'), past, [{ from: 0, to: 489, names: ['US 13'] }, { from: 489, to: past.length, names: ['US 13'] }]).replace('unsure:unknown', ''), '', 'US 13 turns 11 m before the bridge: not avoided'); }
// the nearest spot is the corner itself, 6.5 m before the bridge (r555, Texas): the same answer whichever way the route is driven
{ const pts = [p(-6.5, -500), p(-6.5, 0), p(-500, 0)], a = T.measure(pts), b = T.measure(pts.slice().reverse()); for (const l of [a, b]) { assert.equal(kind(one(244, '', ''), l, [{ from: 0, to: l.length, names: [] }]), 'unsure:low'); assert.equal(kind(one(244, '', 'Elm Street'), l, [{ from: 0, to: l.length, names: ['Oak Street'] }]), '', 'another street'); }
  const curve = T.measure([p(-500, 200), p(0, 6), p(500, 6)]); assert.equal(kind(one(244, '', 'US 64'), curve, [{ from: 0, to: curve.length, names: ['US 64'] }]), 'avoid:low', 'a curve isn’t a corner'); }
// the federal crossing list: the place is rough and nothing of it is ever avoided
{ const fra = name => R.open({ date: '2026-01-01', maxCm: 460, osm: [b36(1e6), b36(1e6), '', '', b36(0), '0', 'X'].join('|'), state: '', fra: [place, name].join('|') }), said = (name, l, q) => kind(fra(name), l, q), none = [{ from: 0, to: 1000, names: [] }];
  assert.equal(said('GUADALUPE ROAD', road(2), none), 'unsure:unknown', 'the map has no name for the road'); assert.equal(said('CTY 39', road(8.5), none), 'unsure:unknown'); assert.equal(said('GUADALUPE ROAD', road(14), none), '', 'too far off for a road without a name');
  assert.equal(said('US HWY 96', road(2), none), '', 'the map would have a highway’s number'); assert.equal(said('AR 51', road(2), none), ''); assert.equal(said('PublicPath', road(2), none), ''); assert.equal(said('GUADALUPE ROAD', road(2), pc(['Elm Street'])), '', 'another road');
  assert.equal(said('GUADALUPE ROAD', road(2), [{ from: 0, to: 480, names: ['Guadalupe Road'] }, { from: 480, to: 1000, names: [] }]), '', 'that road is right beside it'); assert.equal(said('GUADALUPE ROAD', road(2), [{ from: 0, to: 1000, names: [], use: 'ramp' }]), '');
  for (const [list, map] of [['SR 173 ST 173', 'NJ 173'], ['NY ROUTE 174 ST-174', 'NY 174'], ['SR 28 ST-28', 'NY 28'], ['RT 59 ST-59', 'NY 59'], ['SR 202 ST 202', 'SR 202']]) assert.equal(said(list, road(3), pc([map])), 'unsure:unknown', list + ': ST after a number isn’t 173rd'); assert.equal(said('E 1ST ST', road(3), pc(['East 1st Street'])), 'unsure:unknown'); assert.equal(said('E 1ST ST', road(3), pc(['IL 1'])), ''); }
const across = T.measure([p(0, -500), p(0, 0), p(0, 500)]); assert.equal(kind(one(0), across, pc(['Main Street'])), '', 'a road crossing the one under the bridge');
assert.equal(R.near(one(0), T.measure([p(-500, 0), p(900, 0), p(-500, 1)])).length, 2, 'out and back passes it twice');
// a state height fills a gap, and the lower of two counts
const cmOf = d => Math.round(d.list[0].cm); assert.equal(cmOf(one(0, '', 'US 64', h36(410) + '|w')), 410); assert.equal(cmOf(one(430, '', 'US 64', h36(410) + '|i')), 410); assert.equal(one(400, '', 'US 64', h36(410) + '|i').list[0].source, 'OpenStreetMap');
assert.match(R.label(one(411.48).list[0]), /listed 13 ft 6 in$/, 'no inch lost');
// Chicago's freeways are tagged with the legal height from end to end; that is not a bridge height
assert.ok(!map.some(b => b.source === 'OpenStreetMap' && b.interstate && b.lng > -88.5 && b.lng < -87.4 && b.lat > 41.6 && b.lat < 42.2 && Math.abs(b.cm - 411.48) < 0.1));
// known only from the federal list: something to look at, never a reason to avoid
const rough = R.open({ date: '', osm: b36(4e6) + '|' + b36(-9e6) + '||||0|', state: '', fra: place + '|ELM ST|CR 12' }), say = q => kind(rough, road(30), q);
assert.equal(say(pc(['Elm Street'])), 'unsure:unknown'); assert.equal(say(pc(['County Road 12'])), 'unsure:unknown'); assert.equal(say(pc(['Oak Street'])), ''); assert.equal(say(null), '');
const hit = R.check(one(0), road(0), null, 420).avoid[0], two = R.spots(road(0), hit, (l, d) => d); assert.ok(Math.abs(two[0] - 480) < 2 && Math.abs(two[1] - 520) < 2, two);
assert.equal(R.label(one(0).list[0]), 'Railroad bridge over US 64, height not known'); assert.equal(R.label(one(375.92, 't', 'Lake Street').list[0]), 'Train line bridge over Lake Street, listed 12 ft 4 in');
assert.equal(R.open(null), null);

// reading posted heights
for (const [s, want] of [["13'6\"", 411], ["12'", 365], ['13 ft 6 in', 411], ["11'-8\"", 355], ['14’2”', 431], ['4.1', 410], ['4.1 m', 410], ['13.5 ft', 411], ['default', null], ['none', null], ['no_sign', null], ['below_default', null], ["17'12\"", null], ['90', null], ['8', null], ['', null], ['3.5;4.2', null]]) assert.equal(G.cm(s) == null ? null : Math.floor(G.cm(s) + 1e-6), want, s);
// where two lines cross
const x = G.crossings([[-92, 34.9], [-92, 35.1]], [[-92.1, 35], [-91.9, 35]]); assert.equal(x.length, 1); assert.ok(Math.abs(x[0].lat - 35) < 1e-9 && Math.abs(x[0].lng + 92) < 1e-9 && Math.abs(x[0].brg - Math.PI / 2) < 1e-9); assert.equal(G.crossings([[0, 0], [1, 0]], [[0, 1], [1, 1]]).length, 0);
console.log('rail-bridges: ok');
