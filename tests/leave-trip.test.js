// Leaving from a destination part-way makes a new trip (leavetrip.js): what it keeps, what it drops, and that settings kept
// by a stop's place in the list move with their stop. The dialogs and saving are in leave-trip-ui.
const assert = require('node:assert/strict'), L = require('../assets/web/leavetrip.js'), A = require('../assets/web/arrivals.js'), S = require('../assets/web/tripstops.js'), C = require('../assets/web/windowclock.js'), P = require('../assets/web/plannedtrip.js');
const now = Date.parse('2026-12-23T18:00:00Z'), H = 3600000, iso = h => new Date(now + h * H).toISOString();
const at = (label, lat, more) => Object.assign({ label, address: label + ' Rd', lat, lng: -92, placeId: 'P-' + label, choices: [1], restoreLeg: { alts: [1] } }, more);
const rest = (label, lat, r) => at(label, lat, { stopRole: 'rest', rest: Object.assign({ site: { id: label, name: label }, minimumRest: 480, overnight: true, nightDate: '2026-12-24', leaveAt: now + 30 * H, nightEnd: now + 40 * H, samples: [1], pendingTiming: false }, r) });
// Home, a rest, Lake, a rest tomorrow night, Lake again, Town, and back Home
const stops = [at('Home', 34), rest('Behind', 34.5), at('Lake', 35), rest('Hotel', 35.5), at('Lake', 35), at('Town', 36), at('Home', 34, { ret: true })];
const sig = x => JSON.stringify(x.map(p => p.lat)), key = (list, from) => S.nightKey({ stops: list }, S.groups({ stops: list }).find(g => g.from === from));
const trip = () => ({ returnTrip: true, backAuto: false, backAt: iso(70), depart: iso(-9), departNow: false, bufferMi: 55, avoid: { tolls: true }, evChargers: { dc: true }, link: 'https://maps.app.goo.gl/x', tankPrice: 3.1,
  arrivals: { 'lake rd': { mode: 'fill' }, 'lake rd#2': { mode: 'extra', extraMi: 33 }, 'town rd': { mode: 'keep' }, end: { mode: 'extra', extraMi: 12 } },
  legDepartures: [1, 2, 3, 4, 5, 6], hazardExclusions: ['0|x|1'], trafficJourney: { key: 'k' }, truckDetours: {}, propulsionOffset: 3, batteryStart: {}, restScreen: {}, leaveFrom: { key: 'lake rd' },
  evDestinations: { signature: sig(stops), items: { 1: { enabled: true, pct: 80 }, 3: { enabled: true, pct: 91 }, 5: { enabled: true, pct: 99 } } },
  restTraffic: { mode: 'leg', minutes: 20, legs: { 0: 5, 1: 15, 3: 45 }, sig: 'old' }, phevPlugs: { 'lake rd': true, 'gone rd': true },
  windowPlan: { enabled: true, planningMode: 'overnight', clockVersion: 2, priority: 'cost', overnight: { preferred: 480 }, noLeave: [{ from: '22:00', to: '06:00', night: '' }],
    windowTimes: { depart: { start: iso(-9), end: iso(-8) }, arrival: { start: '', end: iso(90) }, zones: ['z0', 'z1', 'z2', 'z3', 'z4', 'z5', 'z6'] },
    destinations: [{ leaveOn: true }, { arriveOn: true, arriveStart: iso(-3), arriveEnd: iso(-1), leaveOn: true, leaveStart: iso(-1), leaveEnd: iso(4), wait: 5 }, { leaveOn: true, leaveStart: iso(30), leaveEnd: iso(30) }, { arriveOn: true, arriveStart: iso(31), arriveEnd: iso(40), wait: 25 }, { wait: 60, leaveOn: true, leaveStart: iso(50), leaveEnd: iso(60) }, { wait: 0 }],
    driveThroughNights: { [key(stops, 0)]: ['a'], [key(stops, 2)]: ['b'], [key(stops, 4)]: ['c'] }, overnightSelection: { depart: 1 }, visualStarts: [1], fixedTimes: {} } });
const build = (index, t = trip(), more) => L.build(Object.assign({ stops, index, trip: t, now, evSignature: sig }, more));

const t = trip(), frozen = JSON.stringify([stops, t]), b = build(2, t), w = b.set.windowPlan;
assert.equal(JSON.stringify([stops, t]), frozen, 'the old trip is not changed');
assert.deepEqual(b.stops.map(p => p.label), ['Lake', 'Hotel', 'Lake', 'Town', 'Home']);
assert.ok(b.stops.every(p => !p.choices && !p.restoreLeg), 'no old road or address choices');
// the way back ends at the ORIGINAL start
assert.equal(b.set.returnTrip, true); assert.equal(b.stops[4].ret, true); assert.equal(b.set.returnTo.lat, 34); assert.equal(b.set.returnTo.ret, undefined);
assert.deepEqual([b.set.from, b.set.via, b.set.to, b.set.link, b.set.src], ['Lake Rd', ['Lake Rd'], 'Town Rd', '', 'typed']);
assert.deepEqual([b.set.departNow, b.set.depart, b.set.backAuto, b.set.backAt], [true, '', false, iso(70)]);
// a place visited twice keeps the right one's choice
assert.deepEqual(b.set.arrivals, { 'lake rd': { mode: 'extra', extraMi: 33 }, 'town rd': { mode: 'keep' }, end: { mode: 'extra', extraMi: 12 } });
assert.equal(A.mode(Object.assign({}, t, b.set), A.list(b.stops)[0]), 'extra');
assert.deepEqual(b.set.evDestinations, { signature: sig(b.stops), items: { 1: { enabled: true, pct: 91 }, 3: { enabled: true, pct: 99 } } });
assert.deepEqual(b.set.restTraffic.legs, { 0: 15, 2: 45 });
// time windows: the stop's own leaving window becomes the departure (from now: it has begun)
assert.deepEqual(w.windowTimes, { depart: { start: '', end: iso(4) }, arrival: { start: '', end: iso(90) }, zones: ['z2', 'z3', 'z4', 'z5', 'z6'] });
assert.deepEqual(w.destinations.map(d => d.wait), [0, 25, 60, 0]); assert.equal(w.destinations[0].leaveOn, false, 'the hotel’s leaving time is chosen again');
assert.equal(w.destinations[1].arriveEnd, iso(40)); assert.equal(w.destinations[2].leaveStart, iso(50));
assert.deepEqual(w.driveThroughNights, { [key(b.stops, 0)]: ['b'], [key(b.stops, 2)]: ['c'] });
assert.deepEqual([w.overnight.preferred, w.noLeave.length, w.overnightSelection, w.visualStarts, w.fixedTimes], [480, 1, undefined, undefined, undefined]);
assert.equal(C.span(w, now).depart.start, now);
// the hotel stays, its time to leave doesn't
assert.deepEqual([b.stops[1].rest.site.id, b.stops[1].rest.nightDate, b.stops[1].rest.leaveAt, b.stops[1].rest.pendingTiming, b.stops[1].rest.samples.length], ['Hotel', '2026-12-24', null, true, 0]);
for (const k of ['legDepartures', 'hazardExclusions', 'trafficJourney', 'truckDetours', 'propulsionOffset', 'batteryStart', 'restScreen', 'tankPrice', 'leaveFrom']) assert.ok(b.drop.includes(k), k);
for (const k of ['bufferMi', 'avoid', 'evChargers']) assert.ok(!b.drop.includes(k) && !(k in b.set), k + ' stays');
assert.ok(!b.drop.includes('returnTo')); assert.deepEqual([b.restsPast, b.timesPast], [0, []]);

// the last stop before the way back: a plain drive to the original start
{ const x = build(5); assert.deepEqual(x.stops.map(p => p.label), ['Town', 'Home']); assert.equal(x.stops[1].ret, undefined); assert.equal(x.set.returnTrip, false); assert.ok(x.drop.includes('returnTo'));
  assert.deepEqual([x.set.to, x.set.backAt, x.set.windowPlan.destinations.length], ['Home Rd', '', 1]); assert.deepEqual(x.set.arrivals, { end: { mode: 'extra', extraMi: 12 } }); }
// times and rests already over are left out and named; a hypothetical trip in the past keeps them
{ const later = now + 45 * H, x = build(2, trip(), { now: later }); assert.equal(x.restsPast, 1); assert.deepEqual(x.stops.map(p => p.label), ['Lake', 'Lake', 'Town', 'Home']); assert.deepEqual(x.timesPast, ['arriving at Lake']);
  assert.equal(x.set.windowPlan.destinations[0].arriveOn, false); assert.deepEqual(x.set.windowPlan.windowTimes.zones, ['z2', 'z4', 'z5', 'z6']); assert.deepEqual(x.set.evDestinations.items, { 0: { enabled: true, pct: 91 }, 2: { enabled: true, pct: 99 } });
  const over = build(2, trip(), { now: now + 100 * H }); assert.ok(over.timesPast.includes('arriving at Home')); assert.throws(() => C.span(over.set.windowPlan, now + 100 * H), /latest arrival/, 'Timing asks for a new one');
  const past = trip(); past.windowPlan.allowPast = true; const y = build(2, past, { now: later }); assert.equal(y.restsPast, 0); assert.deepEqual(y.timesPast, []); assert.equal(y.set.windowPlan.windowTimes.depart.start, iso(-1)); }
// an exact head-back time that has passed is asked again
{ const e = trip(); e.windowPlan = null; const x = build(2, e, { now: now + 80 * H }); assert.deepEqual([x.set.backAuto, x.set.backAt, x.timesPast.includes('heading back')], [false, '', true]); }
// windows saved the old way (arrive by, no clockVersion)
{ const o = trip(); o.windowPlan = { enabled: true, mode: 'arrive', start: iso(80), end: iso(90), destinations: [] }; assert.deepEqual(build(2, o).set.windowPlan.windowTimes, { depart: { start: '', end: '' }, arrival: { start: iso(80), end: iso(90) } }); }
// plug-in hybrid: charged only if you plug in at that stop
assert.deepEqual([build(2, trip(), { phev: true }).set.phevStart, build(5, trip(), { phev: true }).set.phevStart, build(2, trip(), { phev: true }).set.phevPlugs], ['full', 'empty', { 'lake rd': true }]); assert.equal('phevStart' in b.set, false);
// charging settings for other stops are not used; nowhere to go; a rest; the start
{ const o = trip(); o.evDestinations.signature = 'other'; assert.equal(build(2, o).set.evDestinations, null); }
for (const i of [0, 1, 6]) assert.throws(() => build(i), /Choose a destination/);
// plans saved before leaveFrom went still match; one planned from a stop is planned again
{ const id = x => P.identity({ id: 'c', route: { stops: [] }, trip: x }, {}), a = JSON.parse(id({ topUpMi: 7 }))[8]; assert.equal(a[15], null); assert.equal(a[16], 7); assert.equal(id({ leaveFrom: null }), id({})); }
console.log('leave-trip: ok');
