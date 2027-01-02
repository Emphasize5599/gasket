// Bridges listed as closed (closedbridges.js, tools/gen-closed-bridges.js): what is gone around, what is only told, and the list
// Gasket ships. docs/CLOSED_BRIDGES.md.
const assert = require('assert'), fs = require('fs'), path = require('path'), web = path.join(__dirname, '../assets/web');
const T = require(path.join(web, 'truckroute.js')), C = require(path.join(web, 'closedbridges.js')), Roads = require(path.join(web, 'truckroads.js')), data = require(path.join(web, 'closedbridges-data.js'));
const G = require('../tools/gen-closed-bridges.js'), { world, io } = require('./truck-world');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b);

// US 9 crosses SNAKE RIVER at mile 5; Oak goes around it: 12 miles instead of 10, or far more
const river = (y = 1) => world({ A: [0, 0], B: [4, 0], b: [4.98, 0], c: [5.01, 0], C: [6, 0], D: [10, 0], n: [4, y], m: [6, y] }, [['A', 'B', 50, { name: 'US 9' }], ['B', 'b', 50, { name: 'US 9' }], ['b', 'c', 50, { name: 'US 9', deck: true }], ['c', 'C', 50, { name: 'US 9' }], ['C', 'D', 50, { name: 'US 9' }], ['B', 'n', 40, { name: 'Side' }], ['n', 'm', 40, { name: 'Oak' }], ['m', 'C', 40, { name: 'Side' }]]);
const list = (V, kind, more) => { const p = V.at(4.995, 0); return C.open({ date: '2026-10-05', text: G.pack([{ lat: p.lat, lng: p.lng, len: 40, under: 'SNAKE RIVER', over: 'US 9', kind, since: '202410', ...more }]) }); };
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000, hazmat: false, semi: true }, options = { alternates: 0 };
const leg = (V, closed) => T.planLeg({ from: V.at(0, 0), fuel: [V.at(10, 0)], rig: RIG, rangeMi: 200, options }, io(V, { closed }));
const trip = (V, closed, more) => T.tripRoads({ stops: [V.at(0, 0), V.at(10, 0)], rig: RIG, options: { ...options, ...more } }, io(V, { closed }));
const words = r => { const s = JSON.stringify(T.describe(r)); assert.ok(!/is closed|are closed\b/.test(s), 'only ever listed as closed: ' + s); return s; };
const LABEL = 'US 9 bridge over SNAKE RIVER, listed as closed (status of October 2024)';
(async () => {
  let V, r;
  for (const kind of ['c', 'a']) {      // both are gone around when it costs little
    V = river(); r = await leg(V, list(V, kind)); assert.ok(r.ok, r.status); near(r.miles, 12, .2, kind); assert.deepEqual([r.closed.on.length, r.closed.avoided.length, r.links[0].closed.length], [0, 1, 0]);
    assert.ok(words(r).includes('Went around 1 bridge listed as closed: ' + LABEL + '.')); }
  // 40 miles around: only for one a second source calls closed too
  V = river(20); r = await leg(V, list(V, 'c')); near(r.miles, 50, .5); V = river(20); r = await leg(V, list(V, 'a')); near(r.miles, 10, .1); assert.deepEqual([r.closed.on.length, r.closed.avoided.length, r.links[0].closed.length], [1, 0, 1]);
  assert.ok(words(r).includes('This route crosses a bridge listed as closed: ' + LABEL + '. It may have reopened. Check before you drive.'));
  // the rest is told, never a detour; a local road only when the route surely crosses it
  for (const kind of ['', 'l']) { V = river(); r = await leg(V, list(V, kind)); near(r.miles, 10, .1, kind); assert.equal(r.closed.on.length, 1, kind); }
  V = river(); r = await leg(V, list(V, '', { over: 'MILL RD' })); assert.equal(r.closed.on.length, 1, 'another name, the same bridge by its place'); V = river(); r = await leg(V, list(V, 'l', { over: 'MILL RD' })); near(r.miles, 10, .1); assert.equal(r.closed.on.length, 0, 'a local road of another name');
  V = river(); r = await leg(V, list(V, 'a', { over: 'MILL RD' })); near(r.miles, 10, .1, 'not certainly this one: no detour');
  V = river(); r = await leg(V, list(V, 'c', { over: 'MILL RD' })); near(r.miles, 12, .2, 'confirmed closed and right on the route: its place is enough');
  // a local one whose place on the map is in doubt (65 of the test's list, 2027-01-01): told when the route passes within 8 m of the listed point, along the match, on that same road
  { const K = 110574, at = (north, east) => [40 + north / K, -90 + east / (111320 * Math.cos(40 * Math.PI / 180))], db = (map, kind = 'l', under = 'MILL CREEK') => { const b = { id: 'c0', lat: 40, lng: -90, lenM: 12, under, over: 'TR 239', kind, map: { lat: 40, lng: -90, brg: 90, sure: false, ...map } }; return { list: [b], grid: new Map([[Math.floor(40 / .05) + ',' + Math.floor(-90 / .05), [b]]]) }; };
    const go = (d, { north = 0, names = ['County Road 330'], along = true, ...more } = {}) => { const pts = [], cum = []; for (let i = -10; i <= 10; i++) { pts.push(along ? at(north, i * 50) : at(i * 50, north)); cum.push((i + 10) * 50); } const on = C.check(d, { pts, cum, length: 1000 }, [{ from: 0, to: 1000, names, cls: 'unclassified', ...more }]).on; assert.ok(on.every(h => !h.avoid), 'never a detour'); return on.length; };
    const M = { names: ['County Road 330'] }; assert.equal(go(db(M)), 1, 'on it'); assert.equal(go(db(M), { north: 7 }), 1); assert.equal(go(db(M), { north: 10 }), 0, '10 m off'); assert.equal(go(db(M), { along: false }), 0, 'across it'); assert.equal(go(db(M), { names: ['Elm Street'] }), 0, 'another road'); assert.equal(go(db(M), { cls: 'motorway' }), 0, 'a freeway'); assert.equal(go(db(M, 'l', 'COUNTY ROAD 330')), 0, 'the road beneath');
    assert.equal(go(db({ names: ['Departee Creek Lane'] }, 'l', 'DEPARTEE CREEK'), { names: ['Departee Creek Lane'] }), 1, 'a road named after the creek isn’t beneath');
    assert.equal(go(db({ names: [] }), { names: [] }), 1, 'neither has a name'); assert.equal(go(db({ names: [] })), 0, 'the map has no name there, the route has'); assert.equal(go(db({ names: null }), { names: ['TR 239'] }), 1, 'the listed name'); }
  // the way around is already among the router's answers (LA 454, SR 225 IN, 2026-12-30): it goes first; a confirmed one isn't offered beside it
  for (const kind of ['c', 'a']) { V = river(); const real = V.route; V.route = async b => { const x = await real(b); if (!b.exclude_locations && x.trip) { const o = await real({ ...b, exclude_locations: [V.at(4.98, 0), V.at(5.0, 0)].map(p => ({ lat: p.lat, lon: p.lng })) }); if (o.trip) x.alternates = [{ trip: o.trip }]; } return x; };
    r = await trip(V, list(V, kind), { alternates: 2 }); assert.deepEqual(r.routes.map(x => Math.round(x.miles)), kind === 'c' ? [12] : [12, 10], kind + ': an alternate is the way around'); }
  // no way around: the route stays, with a warning, on the leg and on the Route step
  const stuck = () => { const V = river(); V.route = (q => async b => { const x = await q({ ...b, exclude_locations: undefined }); return b.exclude_locations && x.trip ? { error_code: 442, error: 'No path' } : x; })(V.route); return V; };
  for (const kind of ['c', 'a']) { V = stuck(); r = await leg(V, list(V, kind)); assert.ok(r.ok, kind + r.status); near(r.miles, 10, .1); assert.deepEqual([r.closed.on.length, r.closed.avoided.length], [1, 0]);
    V = stuck(); r = await trip(V, list(V, kind)); assert.ok(r.ok); assert.equal(r.routes[0].shutSaid.on.length, 1); }
  // the Route step: the road over it isn't offered beside the way around, and what was found is kept; older routes count as not checked
  V = river(); r = await trip(V, list(V, 'c')); assert.deepEqual(r.routes.map(x => Math.round(x.miles)), [12]); const raw = JSON.parse(JSON.stringify(Roads.toRaw(r.routes[0], { sig: 's', found: r }))); assert.deepEqual(Roads.bridges(raw).closed, { checked: true, on: [], avoided: [LABEL] });
  V = river(); r = await trip(V, list(V, 'a')); assert.deepEqual(r.routes.map(x => Math.round(x.miles)), [12, 10], 'not certain: both, the way around first');
  delete raw.truck.closed; assert.equal(Roads.bridges(raw).closed.checked, false); V = river(); r = await leg(V, null); assert.equal(r.closed, undefined); assert.ok(words(r).includes('Bridges listed as closed weren’t looked for.'));

  // ---- the generator ----
  const b = (id, more) => ({ s: 1, id, la: 33, ln: -86, yb: 1950, len: 100, ps: ['20240601', 'C'], f: [['H01', 'C', 'CO RD 9', '5', 99.9, 99.9], ['W01', 'B', 'OLD CREEK', '', null, null]], ...more }), road = (cls, name) => [['H01', 'C', name || 'CO RD 9', cls, 99.9, 99.9]];
  const go = (l, old = ['A'], hand = []) => { const x = G.build(l, new Map(old.map(i => ['1|' + i, true])), hand); return x.out.map(o => o.id + ':' + o.kind).join() || JSON.stringify(x.left); };
  assert.equal(go([b('A')]), 'A:a'); assert.equal(go([b('A')], []), 'A:', 'only in the newer list'); assert.equal(go([b('A', { f: road('2') })]), 'A:', 'a freeway: only a warning'); for (const f of [road('1'), road('3', 'IH 35 NB')]) assert.match(go([b('A', { f })]), /"freeway":1/, 'an interstate is left out'); assert.match(go([b('A', { f: road('2') }), b('B', { la: 33.0002, ps: ['', 'PO'] })]), /"freeway":1/, 'one side of a freeway'); assert.equal(go([b('A', { f: road('1', 'I 75 OFF RAMP') })]), 'A:', 'its ramps stay'); for (const c of ['7', '']) assert.equal(go([b('A', { f: road(c) })]), 'A:l');
  assert.equal(go([b('A'), b('B', { la: 33.0009, ps: ['', 'PO'] })]), 'A:', 'another bridge 100 m on: which one the road takes isn’t certain'); assert.equal(go([b('A', { ps: ['20240601', 'PO'] })]).includes('noRoad'), true, 'open');
  assert.match(go([b('A'), b('B', { yb: 2025, pv: 'A', ps: ['', 'PO'] })]), /"replaced":1/); assert.match(go([b('A'), b('B', { yb: 2024, la: 33.001, ps: ['', 'PO'] })]), /"replaced":1/, 'a new one beside it on the same road'); assert.equal(go([b('A'), b('B', { yb: 2024, la: 33.0015, ps: ['', 'PO'], f: road('5', 'ELM ST') })]), 'A:a');
  const said = says => [{ state: '01', id: ['00A'], says }]; assert.equal(go([b('A')], [], said('closed')), 'A:c'); assert.equal(go([b('A')], ['A'], said('doubt')), 'A:'); assert.match(go([b('A')], ['A'], said('open')), /"reopened":1/);
  assert.deepEqual(['1 | BEAR ST | BEAR ST', 'US74BYP.WB(CLOSED)', 'WESTBOUND BYP(CLD)', '0', null].map(s => G.clean(s, 30)), ['BEAR ST', 'US74BYP.WB', 'WESTBOUND BYP', '', '']);
  assert.deepEqual(['20241018', '-10590', '20270101', '', undefined].map(d => G.month(d, '202612')), ['202410', '', '', '', '']);

  // ---- the list that ships ----
  const L = C.open(data).list, count = k => L.filter(x => x.kind === k).length; assert.ok(L.length > 3300 && L.length < 3800 && count('c') >= 30 && count('a') > 150 && count('l') > 2500, [L.length, count('c'), count('a'), count('l')].join());
  assert.ok(L.every(x => x.lat > 17 && x.lat < 72 && x.lng < -64 && x.lng > -180 && 'cal'.includes(x.kind) && !/CLOSED/.test(x.over))); assert.ok(data.text.length < 175000, 'size ' + data.text.length);
  assert.ok(!L.some(x => /EDGEWATER CREEK/.test(x.under) && /MUKILTEO/.test(x.over)), 'opened again on 2026-04-28'); assert.ok(!L.some(x => /^I[HRS]?[ -]?\d/.test(x.over) && !/RA?MP/i.test(x.over)), 'no interstates'); assert.ok(L.some(x => /SR 225/.test(x.over) && x.kind === 'c'));
  const hand = require('../tools/closed-bridges.json').bridges; assert.ok(hand.every(x => /^\d\d$/.test(x.state) && /^(closed|open|doubt)$/.test(x.says) && /20\d\d/.test(x.source)));
  const index = fs.readFileSync(path.join(web, 'index.html'), 'utf8'); assert.ok(index.indexOf('"lowbridges.js"') < index.indexOf('"closedbridges.js"') && index.indexOf('"closedbridges.js"') < index.indexOf('"truckroute.js"')); assert.ok(!index.includes('closedbridges-data'), 'loaded on demand');
  console.log('closed-bridges: ok');
})().catch(e => { console.error(e); process.exit(1); });
