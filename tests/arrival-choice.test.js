// Per-destination "when you get there" (fill up near the end / extra to drive around there / keep what I have),
// the 0.0.616 switch migration, and leaving part-way through a saved trip (arrivals.js, trip.js, propulsion.js, tripui wiring).
const assert = require('node:assert/strict'), fs = require('node:fs');
const T = require('../assets/web/trip.js'), A = require('../assets/web/arrivals.js'), EP = require('../assets/web/propulsion.js');

// ---- destinations and keys: rests are skipped, the final destination is 'end', a place visited twice gets #2
const stops = [{ label: 'Home', address: 'Home' }, { label: 'Hotel', address: '1 Main St' }, { label: 'Rest', rest: { site: {} } }, { label: 'Lake', address: 'Lake Rd' }, { label: 'Hotel', address: '1 Main St' }, { label: 'Home', address: 'Home', ret: true }];
const items = A.list(stops);
assert.deepEqual(items.map(x => [x.key, x.leg, x.end]), [['1 main st', 0, false], ['lake rd', 2, false], ['1 main st#2', 3, false], ['end', 4, true]]);
assert.deepEqual(A.list([]).map(x => x.key), ['end'], 'no route yet: just the final destination');

// ---- migration: 0.0.616's switches (and older arrive 'full') are every destination's default until it has its own choice
assert.deepEqual(items.map(x => A.mode({}, x)), ['keep', 'keep', 'keep', 'keep']);
assert.deepEqual(items.map(x => A.mode({ fullLegs: true }, x)), ['fill', 'fill', 'fill', 'keep']);
assert.deepEqual(items.map(x => A.mode({ fullEnd: true }, x)), ['keep', 'keep', 'keep', 'fill']);
assert.deepEqual(items.map(x => A.mode({ arrive: 'full' }, x)), ['keep', 'keep', 'keep', 'fill'], 'before 0.0.616: the final destination');
{ const t = { fullLegs: true, arrivals: { 'lake rd': { mode: 'extra', extraMi: 35 }, end: { mode: 'keep' } }, fullEnd: true };
  assert.deepEqual(items.map(x => A.mode(t, x)), ['fill', 'extra', 'fill', 'keep'], 'a destination\'s own choice wins');
  assert.equal(A.extraMi(t, items[1]), 35); assert.equal(A.extraMi(t, items[0]), A.DEFAULT_EXTRA_MI);
  A.settle(t, stops); assert.deepEqual(Object.keys(t.arrivals).sort(), ['1 main st', '1 main st#2', 'end', 'lake rd']); assert.equal(t.arrivals['1 main st'].mode, 'fill'); }
assert.deepEqual(['fill', 'extra', 'keep'].map(m => A.label(m, 'gas')), ['Fill up near the end', 'Extra to drive around there', 'Keep what I have']);
assert.equal(A.label('fill', 'ev'), 'Charge up near the end');

// ---- planner options from the choices (legEnds per leg, rests included)
const legEnds = [100, 150, 200, 260, 300], gpm = 1 / 30;
{ const o = A.opts({ arrivals: { '1 main st': { mode: 'fill' }, 'lake rd': { mode: 'extra', extraMi: 30 }, end: { mode: 'extra', extraMi: 15 } } }, stops, legEnds, gpm);
  assert.deepEqual(o.fullLegsAt, [100]); assert.deepEqual(o.extraAt, [{ d: 200, gal: 1 }]); assert.equal(o.lastFull, false); assert.ok(Math.abs(o.extraEndGal - .5) < 1e-12); assert.equal(o.startMi, 0); assert.equal(o.anyFill, true); }
{ const o = A.opts({ fullEnd: true }, stops, legEnds, gpm); assert.equal(o.lastFull, true); assert.equal(o.fullLegsAt, null); assert.equal(o.anyFill, true); }
// leaving from the lake: destinations behind you are dropped, the plan starts at mile 200
{ const t = { fullLegs: true, leaveFrom: { key: 'lake rd' } }, o = A.opts(t, stops, legEnds, gpm);
  assert.equal(o.startMi, 200); assert.deepEqual(o.fullLegsAt, [260], 'only the hotel visit after the lake');
  assert.equal(A.leaving(t, stops, legEnds).item.key, 'lake rd');
  assert.equal(A.leaving({ leaveFrom: { key: 'gone' } }, stops, legEnds), null, 'a destination no longer on the route = from the start'); }

// ---- the planner on a synthetic ~283 mi highway (same as trip.test): 35 mpg, 12 gal tank
const line = []; for (let i = 0; i <= 500; i++) line.push({ lat: 35, lng: -92 + 5 * i / 500 });
const totalMi = 283.5, steps = [];
for (let k = 0; k < 10; k++) steps.push({ distanceMeters: totalMi / 10 * 1609.344, staticDuration: Math.round(totalMi / 10 / 65 * 3600) + 's' });
const m = T.buildRoute({ distanceMeters: totalMi * 1609.344, duration: '15700s', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] }, { city: 25, hwy: 35, comb: 29 });
const at = (mi, price, det, id) => { const p = m.pointAt(mi); return { id, d: mi, detourMi: det, detourMin: det * 2, price, lat: p.lat, lng: p.lng }; };
const base = { model: m, capGal: 12, bufferGal: 30 / 29, arriveGal: 30 / 29, fillUp: false, stopPenalty: 1, timeValue: 0, stopMinutes: 8 };
const cands = () => [at(100, 3.10, 0.2, 'early'), at(140, 3.30, 0.2, 'pre'), at(200, 3.40, 0.2, 'post'), at(270, 3.20, 0.2, 'late')];
const run = extra => T.plan(Object.assign({}, base, { startGal: 11, refPrice: 2.90, cands: cands() }, extra));
const gpmHwy = m.galTo(100) / 100;
assert.equal(run({}).stops.length, 0, 'keep what I have: 11 gal covers the trip, no stop');

// Walk the plan's fuel: each stop's arrival = last departure − driving − detours − any extra used up at a destination passed.
const walk = (q, from, gal, extras) => { let d = from, g = gal, det = 0;
  q.stops.forEach(s => { const used = m.galTo(s.c.d) - m.galTo(d) + (det + (s.c.detourMi || 0)) / 2 * m.cityGpm + extras.filter(x => x.d > d && x.d <= s.c.d).reduce((n, x) => n + x.gal, 0);
    assert.ok(Math.abs(s.arriveGal - (g - used)) < 0.21, s.c.id + ' arrives with ' + s.arriveGal + ', expected ' + (g - used)); d = s.c.d; g = s.departGal; det = s.c.detourMi || 0; }); };
// extra to drive around there: 3 gal at the 150 mi destination are used up there, so a stop is needed
let p = run({ extraAt: [{ d: 150, gal: 3 }] });
assert.ok(p.ok); assert.equal(p.fullLegsSkipped, false);
assert.ok(p.stops.length >= 1, 'a stop for the extra: ' + JSON.stringify(p.stops.map(s => s.c.id)));
walk(p, 0, 11, [{ d: 150, gal: 3 }]);
{ const last = p.stops[p.stops.length - 1], left = last.departGal - (m.galTo(totalMi) - m.galTo(last.c.d)) - (last.c.d < 150 ? 3 : 0) - 0.1 * m.cityGpm;
  assert.ok(Math.abs(left - p.arriveGal) < 0.21, 'arrival counts the extra: ' + left + ' vs ' + p.arriveGal); }
assert.ok(Math.abs(p.noStopGal - (11 - m.galTo(totalMi) - 3)) < 1e-9, 'without stops you\'d be short by the extra too');
// an extra bigger than what's left at the destination: the plan buys enough before it
p = run({ extraAt: [{ d: 150, gal: 8 }] });
assert.ok(p.ok);
{ const before = p.stops.filter(s => s.c.d < 150).pop(); assert.ok(before, 'a stop before the destination');
  const atDest = before.departGal - (m.galTo(150) - m.galTo(before.c.d)) - 0.2 * m.cityGpm / 2;
  assert.ok(atDest >= 8 + 30 / 29 - 0.11, 'arrives with buffer + extra: ' + atDest); }
// the Club CITGO planner honours it too
{ const club = c => Object.assign(c, { citgo: { bit: 1, cap: 30, ordinary: 0.03, extra: 0.1, price: c.price, period: '2026-12', kind: 'tuesday', normal: { steps: [] }, bonus: { steps: [] }, none: { steps: [] } } });
  p = T.plan(Object.assign({}, base, { startGal: 11, refPrice: 3.30, extraAt: [{ d: 150, gal: 8 }], cands: [club(at(100, 3.10, 0.2, 'early')), at(140, 3.30, 0.2, 'pre'), at(200, 3.00, 0.2, 'post')] }));
  assert.ok(p.ok && p.rewards !== false);
  const before = p.stops.filter(s => s.c.d < 150).pop(); assert.ok(before, 'rewards planner stops before: ' + JSON.stringify(p.stops.map(s => s.c.id)));
  assert.ok(before.departGal - (m.galTo(150) - m.galTo(before.c.d)) - 0.1 * m.cityGpm >= 8 + 30 / 29 - 0.11); }
// an impossible extra: planned without it, and the trip notes say so (fullLegsSkipped)
p = run({ extraAt: [{ d: 150, gal: 11.5 }] });
assert.ok(p.ok); assert.equal(p.fullLegsSkipped, true);
// extra at the final destination is just a higher arrival (makeBaseOpts adds it to arriveGal)
p = run({ arriveGal: 30 / 29 + 4 });
assert.ok(p.ok && p.arriveGal >= 30 / 29 + 4 - 1e-9 && p.stops.length === 1);

// ---- leaving from a destination part-way: nothing before it is planned, the tank is what you said
p = run({ startMi: 150, startGal: 2 });
assert.ok(p.ok, JSON.stringify(p));
assert.ok(p.stops.length && p.stops.every(s => s.c.d > 150), 'only stations after 150 mi: ' + JSON.stringify(p.stops.map(s => s.c.id)));
{ const s = p.stops[0], expect = 2 - (m.galTo(s.c.d) - m.galTo(150)) - 0.2 * m.cityGpm / 2;
  assert.ok(Math.abs(s.arriveGal - expect) < 0.11, 'fuel counted from the destination: ' + s.arriveGal + ' vs ' + expect); }
assert.ok(Math.abs(p.noStopGal - (2 - (m.galTo(totalMi) - m.galTo(150)))) < 1e-9);
assert.equal(run({ startMi: 150, startGal: 6 }).stops.length, 0, '6 gal covers the rest');
// a fill-up destination behind you asks for nothing; one ahead still fills
assert.equal(run({ startMi: 150, startGal: 6, fullLegsAt: [120] }).stops.length, 0);
{ const q = run({ startMi: 150, startGal: 6, fullLegsAt: [230] }), last = q.stops.filter(s => s.c.d < 230).pop();
  assert.ok(last && last.c.id === 'post' && Math.abs(last.departGal - 12) < 1e-9, 'fills before 230: ' + JSON.stringify(q.stops.map(s => [s.c.id, s.departGal]))); }
// the rewards planner starts there too
{ const club = c => Object.assign(c, { citgo: { bit: 1, cap: 30, ordinary: 0.03, extra: 0.1, price: c.price, period: '2026-12', kind: 'tuesday', normal: { steps: [] }, bonus: { steps: [] }, none: { steps: [] } } });
  const q = T.plan(Object.assign({}, base, { startMi: 150, startGal: 2, refPrice: 3.30, cands: [club(at(100, 2.10, 0.2, 'early')), club(at(200, 3.00, 0.2, 'post'))] }));
  assert.ok(q.ok && q.stops.length === 1 && q.stops[0].c.id === 'post', JSON.stringify(q.stops.map(s => s.c.id))); }
// top-ups and leg summaries count from there
{ const q = run({ startMi: 150, startGal: 6, lastFull: false }), tops = T.topUps(Object.assign({}, base, { startMi: 150, startGal: 6, cands: cands() }), q, 20);
  assert.ok(tops.every(x => x.c.d > 150));
  const legs = T.legSummaries(m, q, 6, 3, null, 'gas', 150);
  assert.ok(Math.abs(legs[0].burnGal - (6 - q.arriveGal)) < 1e-6, 'burn counted from mile 150, not the start: ' + legs[0].burnGal); }

// ---- energy estimates (EV / hydrogen): the projection resets the tank at the destination you leave from and burns the extra there
{ const spec = { kind: 'h2', capacity: 5.6, measured: false }, flat = Object.assign({}, m, { segs: m.segs.map(s => Object.assign({}, s)) });
  const plain = EP.project(flat, spec, { startGal: 5, reserve: 0 }, { stops: [] });
  const left = EP.project(flat, spec, { startGal: 0.1, reserve: 0, leave: { d: 150, gal: 4 } }, { stops: [] });
  assert.ok(left.ok, 'starting nearly empty does not matter before the destination you leave from: ' + left.reason);
  const burnAll = 5 - plain.arriveGal, share = (m.galTo(totalMi) - m.galTo(150)) / m.galTo(totalMi);
  assert.ok(Math.abs((4 - left.arriveGal) - burnAll * share) < 0.25 * burnAll, 'only the miles after it burn: ' + (4 - left.arriveGal) + ' vs ~' + burnAll * share);
  const burned = EP.project(flat, spec, { startGal: 5, reserve: 0, burns: [{ d: 150, gal: 1 }] }, { stops: [] });
  assert.ok(Math.abs((plain.arriveGal - burned.arriveGal) - 1) < 1e-9, 'the extra is used up at the destination'); }

// ---- wiring (tripui is a 700 KB page script: checked by source)
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8'), html = fs.readFileSync('assets/web/index.html', 'utf8');
assert.ok(html.indexOf('arrivals.js') > 0 && html.indexOf('arrivals.js') < html.indexOf('tripui.js'), 'arrivals.js loads before tripui.js');
assert.match(ui, /function askLeaving\(\)\{\s*if\(window\.__noLeaveAsk/);
assert.match(ui, /if \(route === mine\) askLeaving\(\);/, 'openSaved asks where you\'re leaving from');
assert.match(ui, /startMi: arr\.startMi > 0 \? arr\.startMi : 0/);
assert.match(ui, /arriveGal: tripBuf\(\) \* model\.combGpm \+ arr\.extraEndGal/);
assert.match(ui, /extraAt: arr\.extraAt/);
assert.doesNotMatch(ui, /tFullLegs|tFullEnd|midDestinations/, 'the 0.0.616 switches are gone');
assert.match(ui, /S\.trip\.arrivals=VehicleCompare\.clone\(v\.trip\.arrivals\)/, 'a saved trip brings its own choices');
assert.match(ui, /S\.trip\.arrivals = null; S\.trip\.leaveFrom = null;/, 'a new trip starts clean');
assert.match(fs.readFileSync('assets/web/plannedtrip.js', 'utf8'), /'arrivals','leaveFrom'/, 'saved plans are redone when the choices change');
assert.match(fs.readFileSync('tests/onboarding-ui.js', 'utf8'), /__noLeaveAsk=true/);
// 0.0.621 CI (window-ev-estimate-ui, autotrip-ui): arrivalOpts called arriveNow(), which sets an EV's unset arrive to
// 'destination'; makeBaseOpts then hit EVCharging.policies' "Select at least one destination that has a charger".
const body = name => { const i = ui.indexOf('function ' + name + '('); assert.ok(i > 0, name); return ui.slice(i, ui.indexOf('\n', i)); };
for (const name of ['arrivalOpts', 'fullEndOn']) assert.ok(!/arriveNow\(/.test(body(name)), name + ' reads destination charging without arriveNow() (no side effect while planning)');
assert.match(body('evDestCharging'), /S\.trip\.arrive==='destination'/, 'destination charging as EVCharging.policies sees it');
console.log('arrival choices: per destination, migration, extra miles, leaving part-way, energy estimates and wiring');
