// Going around a length limit (offLength in truckroute.js, lengthlimits.js): roads on no list aren't known to be open, a legal way is
// looked for more than once, no long detour for a partial gain, and why a route is long. docs/TURNING_ROOM.md, assumptions 1, 9 and 10.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const T = require(path.join(web, 'truckroute.js')), L = require(path.join(web, 'lengthlimits.js')), Roads = require(path.join(web, 'truckroads.js')), G = require('../tools/gen-length-limits.js'), { world, io } = require('./truck-world');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b), plain = x => JSON.parse(JSON.stringify(x));
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 72, weightLb: 80000, hazmat: false, semi: true, truck: true, trailerAxles: [2], trailerFt: 53, kpraFt: 40 };
const LAW = { who: 'semi', ok: [{ len: 65, kpra: 40 }], say: 'no semis over 65 ft' }, KING = { who: 'semi', ok: [{ kpra: 38 }], say: 'no trailers with more than 38 ft from kingpin to rear axle' };
/** limited: [[number, [x, y], [x, y], rule]] */
const list = (V, limited) => L.open(plain({ date: '2027-01-02', ...G.build(limited.map(([n, a, b, rule]) => { const p = [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b].map(q => V.at(...q)); return { st: 'CA', roads: [{ road: 'US-' + n, num: 'US' + n, name: '' }], rules: [rule || LAW], geometry: { type: 'LineString', coordinates: p.map(q => [q.lng, q.lat]) } }; })) }));
const trip = (V, limited, rig) => T.tripRoads({ stops: [V.at(0, 0), V.at(20, 0)], rig: { ...RIG, ...rig }, options: { alternates: 0 } }, io(V, { lengths: list(V, limited) })), over = r => r.longSaid.on.filter(b => b.no).length;
// US 9 straight from 0 to 20; ways around its middle (8 to 12), each at its own distance north
const town = (...ways) => world(Object.assign({ A: [0, 0], B: [8, 0], C: [12, 0], D: [20, 0] }, ...ways.map(([y], i) => ({ ['n' + i]: [8 - i * .5, y], ['m' + i]: [12 + i * .5, y], ['b' + i]: [8 - i * .5, 0], ['c' + i]: [12 + i * .5, 0] }))),
  (() => { const xs = [[0, 'A'], [20, 'D'], ...ways.flatMap((_, i) => [[8 - i * .5, 'b' + i], [12 + i * .5, 'c' + i]])].sort((a, b) => a[0] - b[0]), o = []; for (let i = 1; i < xs.length; i++) o.push([xs[i - 1][1], xs[i][1], 50, { name: 'US 9' }]); ways.forEach(([, name, cls], i) => o.push(['b' + i, 'n' + i, 45, { name, cls }], ['n' + i, 'm' + i, 45, { name, cls }], ['m' + i, 'c' + i, 45, { name, cls }])); return o; })());
(async () => {
  let V, r; const MID = ['9', [8, 0], [12, 0]];
  // ---- a road on no list isn't known to be open: the county road is left out too, and the numbered way further off is found ----
  V = town([1, 'Orr Springs Road', 'secondary'], [10, 'US 8']); r = await trip(V, [MID]); near(r.routes[0].miles, 40, .5, 'not over the county road'); assert.equal(over(r.routes[0]), 0);
  V = town([1, 'Orr Springs Road', 'secondary']); r = await trip(V, [MID]); near(r.routes[0].miles, 20, .2, 'the county road alone is no way around'); assert.equal(over(r.routes[0]), 1); assert.equal(r.routes[0].longSaid.none, true);
  V = town([1, 'SR 1234', 'secondary'], [10, 'US 8']); r = await trip(V, [MID]); near(r.routes[0].miles, 40, .5, 'a secondary road with a state number of four digits is no state highway');
  // ---- the first way around has a limit of its own: ask again without that one too ----
  V = town([2, 'US 7'], [4, 'US 6'], [9, 'US 5']); r = await trip(V, [MID, ['7', [8, 2], [12, 2]], ['6', [7.5, 4], [12.5, 4]]]); near(r.routes[0].miles, 38, .5, 'the third way is legal'); assert.equal(over(r.routes[0]), 0);
  // ---- why it is long ----
  { const d = r.routes[0].longSaid.detour; near(d.miles, 18, .5); assert.ok(d.minutes > 10); assert.equal(d.legal, true); assert.deepEqual(d.why.map(b => b.road), ['US-9']); assert.ok(r.routes.every(x => !over(x)), 'the quicker way isn’t offered');
    const raw = plain(Roads.toRaw(r.routes[0], { sig: 's', found: r })), b = Roads.bridges(raw).long; near(b.detour.miles, 18, .5); assert.equal(b.none, false); }
  // ---- every way in breaks the limit near the end: no long detour for less of it ----
  const END = ['9', [14, 0], [20, 0]]; V = town([10, 'US 8']); r = await trip(V, [MID, END]); near(r.routes[0].miles, 20, .2, 'nothing gained'); assert.deepEqual([over(r.routes[0]) > 0, r.routes[0].longSaid.none, r.routes[0].longSaid.detour], [true, true, null]);
  V = town([2, 'US 8']); r = await trip(V, [MID, END]); near(r.routes[0].miles, 24, .3, 'a little further is fine for fewer miles over it'); assert.equal(r.routes[0].longSaid.detour.legal, false);
  // but a road the rig can't get round is stayed off, however far
  V = town([10, 'US 8']); r = await trip(V, [[...MID, KING], END]); near(r.routes[0].miles, 40, .5, 'off the kingpin limit'); assert.equal(r.routes[0].longSaid.none, true);
  // ---- a legal way wins however short the stretch over a limit is (owner: legal routes only); only a touch at a junction is no reason to go around ----
  V = town([10, 'US 8']); r = await trip(V, [['9', [10, 0], [10.45, 0]]]); near(r.routes[0].miles, 40, .5); assert.equal(over(r.routes[0]), 0); assert.ok(r.routes.every(x => !over(x)), 'nothing over a limit beside a legal one');
  V = town([10, 'US 8']); r = await trip(V, [['9', [10, 0], [10.1, 0]]]); near(r.routes[0].miles, 20, .2, 'a touch'); assert.deepEqual([over(r.routes[0]), r.routes[0].longSaid.none], [1, false]);
  // ---- a state highway missing from the state's list never passes as checked ----
  { const line = T.measure([[38.4, -120.66], [38.5, -120.4], [38.6, -120.2]]), db = L.open({ date: 'x', roads: [], rules: [LAW], gaps: [['CA', '58 88', 0]] }), said = (name, f, l) => L.check(db, l || line, [{ from: 0, to: (l || line).length, name, names: [name], use: 'road', cls: 'primary' }], { semi: true, rig: true, truck: true, trailers: 1, lengthFt: 72, trailerFt: 53, kpraFt: 40, ...f }).gaps.map(g => g.road);
    assert.deepEqual(said('CA 88'), ['CA-88']); assert.deepEqual(said('State Highway 88'), ['CA-88']); assert.deepEqual(said('CA 49'), []); assert.deepEqual(said('US 50'), []); assert.deepEqual(said('CA 88', { lengthFt: 60, kpraFt: 38 }), [], 'within the limit anyway'); assert.deepEqual(said('SR 88', {}, T.measure([[38.9, -119.7], [39, -119.6]])), [], 'Nevada’s'); }
  { const d = require(path.join(web, 'lengthlimits-data.js')); assert.deepEqual(d.gaps.map(g => g.slice(0, 2)), [['CA', '187']], 'the live map has the rest'); assert.ok(d.roads.some(r => r[1] === 'CA-88' && r[4].includes(d.gaps[0][2])), 'CA-88 over Carson Pass is limited to 65 ft'); assert.deepEqual(d.rules[d.gaps[0][2]].ok, [{ len: 65, kpra: 40 }]); }
  console.log('length-detours: ok');
})().catch(e => { console.error(e); process.exit(1); });
