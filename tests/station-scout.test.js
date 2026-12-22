// Station scouting (stationscout.js): does a fuel station's layout suit the rig? Truck-stop brands start as "assumed good",
// nothing else does; answers belong to a station and a rig; ruling a station out makes every plan leave it out and, when
// nothing else works, gives no plan at all rather than quietly using it.
const assert = require('node:assert/strict'), fs = require('node:fs');
const Scout = require('../assets/web/stationscout.js'), T = require('../assets/web/trip.js'), Prefs = require('../assets/web/tripprefs.js');
const mi2lng = mi => -92 + mi / 56.6;
const st = (id, mi, name, brand) => ({ id, name: name || 'Station ' + id, brand: brand || 'exxon', address: 'Exit ' + mi, lat: 35, lng: mi2lng(mi) });
const trailer = (id, name, hooked) => ({ id, name, hooked, axles: 2, per: 2 });
const car = (id, towMode, trailers) => ({ id, tires: { towMode, trailers } });

// the rig: the hooked trailers, or the vehicle alone. Trailer ids repeat between vehicles, so the vehicle is part of it.
const camper = car('truck', true, [trailer('tr1', 'Camper', true), trailer('tr2', 'Boat', false)]), alone = car('truck', false, camper.tires.trailers);
assert.deepEqual(Scout.rig(camper), { key: 'truck|tr1', towing: true, name: 'Camper' });
assert.equal(Scout.rig(alone).towing, false, 'tow mode off: a hooked trailer does not count');
assert.notEqual(Scout.rig(alone).key, Scout.rig(camper).key);
assert.notEqual(Scout.rig(car('suv', true, [trailer('tr1', 'Utility', true)])).key, Scout.rig(camper).key);
const both = [trailer('tr2', 'Boat', true), trailer('tr1', 'Camper', true)];
assert.equal(Scout.rig(car('truck', true, both)).key, Scout.rig(car('truck', true, both.slice().reverse())).key, 'order does not matter');
assert.equal(Scout.rig(null).towing, false);

// when the step is part of the trip
assert.equal(Scout.on('gas', camper, {}), true, 'a hooked trailer turns it on');
assert.equal(Scout.on('gas', alone, {}), false, 'no trailer, no switch: planning is as before');
assert.equal(Scout.on('gas', alone, { stationScout: true }), true);
assert.equal(Scout.on('ev', camper, { stationScout: true }), false, 'charging stops are not covered');
assert.ok(Prefs.TRIP_KEYS.includes('stationScout'), 'the switch is saved with the trip');

// defaults
const S = {}, key = Scout.rig(camper).key, rig = Scout.rig(camper);
for (const name of ["Love's Travel Stop #412", 'Pilot Travel Center', 'Flying J', 'TA Travel Center', 'Petro Stopping Center'])
  assert.deepEqual([Scout.status(S, key, st('b', 1, name)).v, Scout.status(S, key, st('b', 1, name)).why], ['good', 'brand'], name);
for (const name of ["Buc-ee's", 'QuikTrip', 'Exxon', 'Kwik Trip']) assert.equal(Scout.status(S, key, st('n', 1, name)).v, 'none', name + ' is not a truck stop');

// answers: the driver's beats the brand; another rig never sees it; taking it back restores the default
const loves = st('loves', 100, "Love's Travel Stop"), exxon = st('ex', 150);
Scout.set(S, rig, loves, 'bad', 5); Scout.set(S, rig, exxon, 'good', 6);
assert.deepEqual(Scout.status(S, key, loves), { v: 'bad', why: 'you' });
assert.equal(Scout.status(S, Scout.rig(alone).key, loves).why, 'brand'); assert.equal(Scout.status(S, Scout.rig(alone).key, exxon).v, 'none');
Scout.set(S, rig, exxon, 'bad', 7);
assert.equal(S.stationLayout[key].list.filter(e => e.id === 'ex').length, 1, 'a new answer replaces the old one');
const reopened = JSON.parse(JSON.stringify(S));
assert.equal(Scout.answer(reopened, key, exxon), 'bad', 'kept in settings, so it survives a restart and a backup');
Scout.set(S, rig, loves, null); assert.equal(Scout.status(S, key, loves).why, 'brand');
Scout.set(S, rig, exxon, null); assert.deepEqual(S.stationLayout, {});

// the same station under another source's id; unbranded neighbors stay apart
assert.ok(Scout.same(st('a', 10, 'Exxon', 'exxon'), Object.assign(st('b', 10, 'Exxon Mart', 'exxon'), { lat: 35.0003 })));
assert.ok(!Scout.same(st('a', 10, 'Corner Gas', 'other'), st('b', 10, 'Farm Fuel', 'other')));
assert.ok(!Scout.same(st('a', 10), st('b', 11)));

// a data export: answers already here win, malformed rows are left out
const X = {}; Scout.set(X, rig, loves, 'good', 1);
assert.equal(Scout.merge(X, { [key]: { name: 'Camper', list: [Object.assign({ v: 'bad' }, loves), Object.assign({ v: 'bad' }, exxon), { id: 'x', v: 'bad' }, Object.assign({ v: 'maybe' }, st('m', 1))] }, junk: 4 }), 1);
assert.equal(Scout.answer(X, key, loves), 'good'); assert.equal(Scout.answer(X, key, exxon), 'bad');
assert.equal(Scout.merge(X, null), 0);

// planning: 300 miles on 150 miles of fuel, a 200-mile tank and a 20-mile buffer
const pts = Array.from({ length: 61 }, (_, i) => ({ lat: 35, lng: mi2lng(i * 5) }));
const route = { distanceMeters: 300 * 1609.344, duration: '18000s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 300 * 1609.344, duration: '18000s', steps: [] }] };
const model = T.buildRoute(route, { city: 20, hwy: 20, comb: 20 });
const cand = (s, d, price) => ({ id: s.id, d, detourMi: 0, detourMin: 0, price, station: s, calc: { steps: [] } });
const cheap = cand(st('cheap', 120), 120, 2.5), near = cand(st('near', 125), 125, 3), late = cand(st('late', 200), 200, 3.2);
const opts = (cands, layout) => ({ model, cands, startGal: 7.5, capGal: 10, bufferGal: 1, arriveGal: 1, stopPenalty: 1, detourPenalty: 1, maxDetourMin: 10, step: 0.1, fillUp: true, timeValue: 0, skipStations: Scout.skip(layout, key, cands) });
const ids = p => p.stops.map(s => s.c.station.id), L = {};
const first = T.plan(opts([cheap, near, late], L));
assert.ok(first.ok && ids(first).includes('cheap'), 'cheapest as usual: ' + ids(first));
Scout.set(L, rig, cheap.station, 'bad');
const o2 = opts([cheap, near, late], L), second = T.plan(o2);
assert.ok(second.ok && ids(second).includes('near') && !ids(second).includes('cheap'), 'replaced from the stations already found: ' + ids(second));
assert.ok(!second.cands.some(c => c.station.id === 'cheap'), 'not offered as a top-up or an alternative either');
assert.equal(o2.cands.length, 3, 'the station list stays whole, so it can be put back'); assert.ok(o2.refPrice > 0);
assert.ok(!T.previewCandidates(o2).some(c => c.station.id === 'cheap'), 'nor in quick previews');
Scout.set(L, rig, near.station, 'bad');
const none = T.plan(opts([cheap, near, late], L));
assert.equal(none.ok, false, 'no plan, rather than one with a ruled-out station or an empty tank'); assert.ok(none.reachMi < 200);
assert.equal(T.reachable(opts([cheap, near, late], L)), false);
Scout.set(L, rig, near.station, null); assert.ok(T.plan(opts([cheap, near, late], L)).ok, 'putting one back works again');
assert.deepEqual(Scout.skip(L, Scout.rig(alone).key, [cheap, near, late]), [], 'another rig plans with all of them');

// what changed
const snap = p => ({ stops: p.stops.map(s => s.c), totals: p.totals, minutes: 10 + p.stops.length });
const ch = Scout.change(snap(first), snap(second));
assert.deepEqual([ch.out.map(s => s.id).includes('cheap'), ch.in.map(s => s.id).includes('near')], [true, true]); assert.ok(ch.cost > 0);
assert.equal(Scout.change(null, snap(second)), null);

// every plan goes through planAsync, which works the list out again each time
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8'), pa = ui.slice(ui.indexOf('async function planAsync('), ui.indexOf('var finding = null;'));
assert.match(pa, /opts\.skipStations=scoutSkip\(opts\.cands\)/); assert.equal(ui.split('Planner.run(').length - 1, pa.split('Planner.run(').length - 1, 'nothing plans around it');
const app = fs.readFileSync('assets/web/app.js', 'utf8');
assert.match(app, /layout:S\.stationLayout/); assert.match(app, /StationScout\.merge\(S,incoming\.layout\)/); assert.match(app, /S\.ignoredStations=\[\];S\.stationLayout=\{\}/);
console.log('station-scout: ok');
