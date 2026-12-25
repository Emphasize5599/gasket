// Truck drivers' hours (drivinghours.js): the clocks of 49 CFR 395.3, where 10-hour stops, breaks and backups go, which places
// a truck may use, and the calendar's version. A minute a mile unless a test says otherwise. The pages: driving-hours-ui.
const assert = require('node:assert/strict'), H = require('../assets/web/drivinghours.js'), RP = require('../assets/web/restplaces.js');
const T0 = Date.parse('2027-03-01T12:00:00Z'), MIN = 60000, near = (a, b, e = 0.01, m) => assert.ok(Math.abs(a - b) <= e, (m || '') + ' ' + a + ' is not ' + b);
const stop = (d, more) => Object.assign({ id: 'p' + d, name: 'Stop ' + d, d, detourMin: 0, known: true, long: true, unknown: [] }, more), every = (step, end, more) => Array.from({ length: Math.floor(end / step) }, (_, i) => stop((i + 1) * step, more));
const trip = (end, more) => Object.assign({ state: H.full(0), depart: T0, end, drive: (a, b) => b - a, margin: 15, check: 15, events: [], places: every(10, end) }, more), fuel = (d, minutes, more) => Object.assign({ id: 'f' + d, d, kind: 'fuel', minutes, name: 'Fuel ' + d }, more);
/** Nobody drives past a limit, whatever the plan looks like. */
const legal = (o, p) => { const w = H.walk(o, p.stops.map(s => s.event), p.holds); assert.equal(w.over, null, JSON.stringify(w.over)); return p; };

// ---- what is left
assert.deepEqual(H.full(15), { drive: 660, shift: 825, brk: 480 }); assert.deepEqual(H.start({ fresh: true }, 15), H.full(15)); assert.deepEqual(H.start({ drive: '300', shift: 0, brk: 480 }, 15), { drive: 300, shift: 0, brk: 480 }, 'typed hours are what is left at departure');
for (const bad of [null, {}, { drive: 300 }, { drive: 661, shift: 100, brk: 100 }, { drive: '', shift: 1, brk: 1 }, { drive: -1, shift: 1, brk: 1 }]) assert.equal(H.start(bad, 0), null);
{ const s = H.full(0); H.driven(s, 400); H.stopped(s, 29, true, 0); assert.deepEqual(s, { drive: 260, shift: 411, brk: 80 }, 'a short stop: the shift goes on, no break'); H.stopped(s, 30, false, 0); assert.deepEqual(s, { drive: 260, shift: 381, brk: 480 }, 'half an hour of work counts as the break');
  H.stopped(s, 599, true, 0); assert.equal(s.drive, 260); H.stopped(s, 600, false, 0); assert.equal(s.drive, 260, 'ten hours of work is not time off'); H.stopped(s, 600, true, 15); assert.deepEqual(s, H.full(15)); }
// ---- who the rules are for
const pick = (tr, lb, more) => Object.assign({ type: 'truck', tires: { towMode: true, trailers: [{ id: 't', hooked: tr }], rigs: { t: lb ? { weightLb: lb } : {} } } }, more);
for (const [car, want] of [[null, 'none'], [{}, 'none'], [{ largeVehicle: 'semi' }, 'freight'], [{ largeVehicle: 'semi', hoursRules: 'none' }, 'none'], [{ largeVehicle: 'straight' }, 'ask'], [{ largeVehicle: 'straight', useKind: 'bus' }, 'none'], [{ largeVehicle: 'motorhome' }, 'none'],
  [{ use: 'commercial', useKind: 'light' }, 'ask'], [pick(false), 'none'], [pick(true), 'ask'], [pick(true, 9000), 'none'], [pick(true, 14000), 'ask'], [pick(true, 9000, { hoursRules: 'freight' }), 'freight'], [Object.assign(pick(true), { type: 'car' }), 'none'], [Object.assign(pick(true), { type: 'suv', info: { drw: 'yes' } }), 'ask']]) assert.equal(H.rule(car), want, JSON.stringify(car));
assert.deepEqual(H.settings({}), { margin: 15, check: 15 }); assert.deepEqual(H.settings({ hoursMargin: 0, hoursCheck: 30 }), { margin: 0, check: 30 }); assert.deepEqual(H.settings({ hoursMargin: 'x', hoursCheck: 999 }), { margin: 15, check: 15 });

// ---- short enough: nothing to add
{ const p = H.propose(trip(480)); assert.deepEqual([p.ok, p.stops.length, p.missing, p.tight], [true, 0, null, { limit: 'break', left: 0 }], 'exactly 8 h of driving needs no break'); }
// ---- the 30-minute break
{ const p = legal(trip(600), H.propose(trip(600))); assert.deepEqual(p.stops.map(s => [s.kind, s.place.d, s.spare]), [['break', 460, 20]]); assert.equal(p.end.before.drive, 60); assert.equal(p.end.arrive, T0 + 630 * MIN); }
{ // inside a fuel stop: made 30 minutes long, no other stop
  const o = trip(600, { events: [fuel(100, 20), fuel(400, 22)] }), p = legal(o, H.propose(o)); assert.deepEqual([p.stops.length, p.holds], [0, { f400: 30 }]); assert.equal(p.rows[1].minutes, 30); assert.equal(p.end.arrive, T0 + 650 * MIN);
  const long = trip(600, { events: [fuel(400, 35)] }); assert.deepEqual([H.propose(long).stops.length, H.propose(long).holds], [0, {}], 'a stop that long already counts');
  const load = trip(600, { events: [{ id: 'l', d: 300, kind: 'load', minutes: 45 }] }); assert.equal(H.propose(load).stops.length, 0, 'so does loading');
  const early = trip(640, { events: [fuel(60, 20)] }), e = legal(early, H.propose(early)); assert.deepEqual([e.holds, e.stops.map(s => s.kind)], [{}, ['break']], 'a fuel stop too early to help is left alone');
  const half = trip(600, { events: [fuel(400, 22, { detour: 10 })] }), h = H.propose(half); assert.deepEqual([h.holds, h.rows[0].minutes], [{ f400: 30 }, 30], 'driving to the pump is not part of the break'); near(h.end.before.drive, 50); }

// ---- the 10-hour stop: the last place with 15 minutes to spare
{ const o = trip(1000, { events: [fuel(400, 30)] }), p = legal(o, H.propose(o)), m = p.stops[0]; assert.deepEqual([p.stops.length, m.kind, m.place.d, m.spare, m.limit, m.why], [1, 'off', 640, 20, 'drive', null]);
  assert.equal(m.event.minutes, 615, '10 hours off, then the checks'); assert.deepEqual(m.row.after, H.full(15)); assert.equal(p.end.arrive, T0 + (1000 + 30 + 615) * MIN);
  assert.ok(m.backup.gap >= 30 && m.backup.gap <= 60); }
{ // the shift runs out first: loading does not pause it
  const o = trip(700, { events: [{ id: 'l', d: 100, kind: 'load', minutes: 300 }] }), p = legal(o, H.propose(o)); assert.deepEqual([p.stops[0].kind, p.stops[0].limit, p.stops[0].place.d], ['off', 'shift', 520]); assert.equal(p.stops[0].spare, 20); }
{ // the detour to the stop counts
  const o = trip(1000, { events: [fuel(400, 30)], places: every(10, 1000, { detourMin: 20 }) }), p = legal(o, H.propose(o)); assert.deepEqual([p.stops[0].place.d, p.stops[0].spare], [630, 20]); }
{ // days on end
  const o = trip(3000), p = legal(o, H.propose(o)); assert.equal(p.ok, true); assert.equal(p.stops.filter(s => s.kind === 'off').length, 4); p.stops.filter(s => s.kind === 'off').forEach(s => assert.ok(s.spare >= 15 && s.backup)); }
{ // few hours left at the start
  const o = trip(300, { state: H.start({ drive: 90, shift: 70, brk: 400 }, 15) }), p = legal(o, H.propose(o)); assert.deepEqual([p.stops[0].place.d, p.stops[0].limit, p.stops[0].spare, p.stops[0].backup.place.d], [50, 'shift', 20, 10]);
  const none = H.propose(trip(300, { state: H.start({ drive: 0, shift: 200, brk: 400 }, 0) })); assert.deepEqual([none.ok, none.missing.kind, none.missing.limit, none.missing.start], [false, 'off', 'drive', true]); near(none.missing.d, 0);
  const brk = trip(300, { state: H.start({ drive: 400, shift: 500, brk: 45 }, 0) }), b = legal(brk, H.propose(brk)); assert.deepEqual(b.stops.map(s => [s.kind, s.place.d]), [['break', 30]]); }
{ // a break that would only buy a few minutes: straight to the 10 hours
  const o = trip(900, { state: { drive: 500, shift: 515, brk: 470 } }), p = legal(o, H.propose(o)); assert.equal(p.stops[0].kind, 'off'); assert.ok(p.stops[0].spare >= 15); }
{ // a place known to take trucks beats a later unknown one reached at nearly the same time, not one much later
  const at = (u, k) => { const o = trip(900, { events: [fuel(400, 30)], places: [stop(k), stop(u, { known: false, unknown: ['truck parking'] })] }), p = legal(o, H.propose(o)); return p.stops[0]; };
  assert.equal(at(640, 625).place.d, 625); assert.equal(at(640, 600).place.d, 640); assert.equal(at(640, 600).backup.place.d, 600); assert.equal(at(640, 638).backup, null, 'next door is no backup'); }
{ // nowhere with 15 minutes to spare: the latest legal one, with the reason; none at all: said, and never past the limit
  const o = trip(900, { events: [fuel(400, 30)], places: [stop(650)] }), p = legal(o, H.propose(o)); assert.deepEqual([p.stops[0].place.d, p.stops[0].spare, p.stops[0].why, p.stops[0].backup], [650, 10, 'margin', null]);
  const q = H.propose(trip(900, { events: [fuel(400, 30)], places: [stop(700)] })); assert.deepEqual([q.ok, q.stops.length, q.missing.kind, q.missing.limit, q.missing.start], [false, 0, 'off', 'drive', true]); near(q.missing.d, 660, 0.1);
  const r = H.propose(trip(900, { events: [fuel(400, 30)], places: [stop(600, { long: false }), stop(300)] })); assert.equal(r.stops[0].place.d, 300, 'a two-hour limit rules a place out for the night'); }
{ // little to spare at the end, and a delivery that can't be made in time
  const o = trip(650, { events: [fuel(400, 30)], deadlines: [{ id: 'end', d: 650, end: T0 + 600 * MIN, name: 'Dock' }] }), p = H.propose(o); assert.deepEqual([p.ok, p.tight.limit, p.tight.left], [true, 'drive', 10]); assert.deepEqual(p.late.map(x => [x.name, x.minutes]), [['Dock', 80]]); }
{ // rests the trip already has: a real 10 hours starts over, and its backup is worked out again
  const off = { id: 'r', d: 630, kind: 'rest', off: true, minutes: 615 }, o = trip(1000, { events: [fuel(400, 30), off] }), p = H.propose(o); assert.deepEqual([p.stops.length, p.ok], [0, true]);
  const c = H.chosen(o, p.rows[1]); assert.deepEqual([c.spare, c.limit], [30, 'drive']); assert.ok(c.backup.gap >= 30 && c.backup.gap <= 60);
  const short = trip(1000, { events: [fuel(400, 30), Object.assign({}, off, { minutes: 480 })] }), s = H.propose(short); assert.ok(s.stops.length || s.missing, 'eight hours of sleep resets nothing'); }

// ---- traffic uses up the margin: placed again, at most ROUNDS times
(async () => {
  const o = trip(1000, { events: [fuel(400, 30)] }), slow = k => (a, b) => (b - a) * k; let n = 0;
  const p = await H.settle(o, async () => { n++; return slow(1.1); }); assert.deepEqual([p.settled, p.stops[0].place.d, n], [true, 580, 2]); legal(Object.assign({}, o, { drive: slow(1.1) }), p);
  let k = 0; const never = await H.settle(o, async () => slow(++k % 2 ? 1.2 : 1)); assert.deepEqual([never.settled, k], [false, H.ROUNDS], 'gives up instead of going round and round');
  assert.equal((await H.settle(o, async () => null)).settled, true);

  // ---- where a truck may stay
  const suits = p => { const s = H.suits(RP.classify(Object.assign({ lat: 35, lng: -92, kind: 'services' }, p)), RP.vehicleCheck); return s && [s.known, s.long, s.unknown.join()]; };
  assert.deepEqual(suits({ name: 'Pilot Travel Center' }), [true, true, 'stay limit']); assert.deepEqual(suits({ name: 'Joe’s Truck Stop', stayMinutes: 720 }), [true, true, '']); assert.deepEqual(suits({ name: 'Corner Gas' }), [false, true, 'truck parking,stay limit']);
  assert.deepEqual(suits({ name: 'I-40 Rest Area', kind: 'rest_area', truckSpaces: 20 }), [true, true, 'stay limit']); assert.deepEqual(suits({ name: 'I-40 Rest Area', kind: 'rest_area' }), [false, true, 'truck parking,stay limit']); assert.deepEqual(suits({ name: 'Rest Area', kind: 'rest_area', truckSpaces: 9, stayMinutes: 120 }), [true, false, '']);
  for (const no of [{ name: 'Lakeside', kind: 'campground' }, { name: 'KOA Travel Center', kind: 'campground' }, { name: 'Walmart', kind: 'private' }, { name: 'Rest Area', kind: 'rest_area', truckSpaces: 0 }, { name: 'Pilot', hgvAccess: false }, { name: 'Pilot', closed: true }, { name: 'Pilot', access: 'private' }, { name: 'Rest Area', kind: 'rest_area', stayMinutes: 15 }, { name: 'Weigh Station', kind: 'weigh_station' }]) assert.equal(suits(no), null, JSON.stringify(no));
  assert.deepEqual([['N', 1, 0], ['S', 1, 0], ['E', 1, 0.2], ['W', 0.2, 1], [null, 1, 0]].map(([d, lat, lng]) => H.thisSide(d, { lat, lng })), [true, false, true, false, true]);
  const site = (id, name, more) => ({ site: Object.assign({ id, name, lat: 35, lng: -92, kind: 'services' }, more), d: 100, offset: 1 }), list = H.places([site('a', 'Pilot'), site('b', 'Rest Area SB', { kind: 'rest_area', direction: 'S', lat: 35.1 }), Object.assign(site('c', 'Love’s'), { offset: 9 }), Object.assign(site('d', 'Truck Plaza', { lat: 35.2 }), { d: 50 })], [{ id: 's', name: 'Pilot', lat: 35.001, lng: -92, d: 100.2, detourMin: 4 }], RP.vehicleCheck, () => ({ lat: 1, lng: 0 }));
  assert.deepEqual(list.map(x => [x.id, x.d, x.known]), [['d', 50, true], ['s', 100.2, true]], 'one entry for a place in both lists; the other side and far away are out'); near(list[0].detourMin, 7.6); assert.equal(list[0].about, true);

  // ---- the calendar
  const parts = (h, list) => H.insert(list, h).map(p => [p.kind, Math.round(p.minutes), p.hours].filter(x => x !== undefined)), h = { state: H.full(0), margin: 15, check: 15 };
  assert.deepEqual(parts(h, [{ kind: 'drive', minutes: 700 }]), [['drive', 465], ['rest', 30, 'break'], ['drive', 180], ['rest', 615, 'off'], ['drive', 55]]); assert.deepEqual(h.state, { drive: 605, shift: 770, brk: 425 }, 'the next leg goes on from here');
  assert.deepEqual(parts({ state: H.full(0), margin: 15, check: 0 }, [{ kind: 'drive', minutes: 400 }, { kind: 'fuel', minutes: 30 }, { kind: 'drive', minutes: 260 }]), [['drive', 400], ['fuel', 30], ['drive', 260]]);
  // two legs of a window plan: the clocks go on from one to the next, the wait at the stop uses the shift, and no nightly rest is added
  globalThis.DrivingHours = H; globalThis.Trip = require('../assets/web/trip.js'); const WS = require('../assets/web/windowschedule.js'), hours = { state: H.full(0), margin: 15, check: 0 }, nightly = { arrive: '22:00' }, model = { totalMi: 800, legEnds: [300, 800], timeTo: d => d * 60 };
  const rows = WS.plannedTimeline({ model, rewardDepartAt: T0, legDepartures: [null, T0 + 330 * MIN] }, { stops: [] }, [{ hours, nightly, zone: 'UTC' }, { hours, nightly, zone: 'UTC' }]); assert.deepEqual(rows.map(r => r.restParts.map(p => [p.kind, Math.round(p.minutes)])), [[['drive', 300]], [['drive', 345], ['rest', 600], ['drive', 155]]], 'half an hour at the stop was the break');
  console.log('driving-hours: ok');
})().catch(e => { console.error(e); process.exit(1); });
