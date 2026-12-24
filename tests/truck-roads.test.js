// Truck roads for the whole trip (truckroads.js, and tripRoads/guide/hours in truckroute.js), on a made-up road network.
const assert = require('assert'), path = require('path'), W0 = path.join(__dirname, '../assets/web');
const F = require(path.join(W0, 'truckroute.js')), R = require(path.join(W0, 'truckroads.js')), T = require(path.join(W0, 'trip.js')), Traffic = require(path.join(W0, 'traffic.js')), Tolls = require(path.join(W0, 'tolls.js')), Low = require(path.join(W0, 'lowbridges.js'));
const { world, io } = require('./truck-world'), MI = 1609.344, near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b);
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000, hazmat: false }, CAR = { city: 8, hwy: 10 };

(async () => {
  // a direct road the rig can't use, one way around in the north and a longer one in the south; fuel off the northern road
  const net = more => world({ A: [0, 0], B: [40, 0], C: [60, 0], D: [100, 0], N1: [40, 10], N2: [60, 10], S1: [40, -16], S2: [60, -16], M: [50, 10], P: [50, 11] },
    [['A', 'B', 60, { name: 'I 40', cls: 'motorway' }], ['B', 'C', 60, { low: 3.6, name: 'I 40' }], ['C', 'D', 60, { name: 'I 40', cls: 'motorway' }], ['B', 'N1', 50, { name: 'US 67' }], ['N1', 'M', 50, { name: 'US 67', ...more }], ['M', 'N2', 50, { name: 'US 67', ...more }], ['N2', 'C', 50, { name: 'US 67' }], ['B', 'S1', 45, { name: 'AR 9' }], ['S1', 'S2', 45, { name: 'AR 9' }], ['S2', 'C', 45, { name: 'AR 9' }], ['M', 'P', 30, { name: 'Pump Rd' }]]);
  let W = net(), from = W.at(0, 0), to = W.at(100, 0);
  let f = await F.tripRoads({ stops: [from, to], rig: RIG }, io(W)); assert.ok(f.ok, JSON.stringify(f)); assert.ok(f.routes.length >= 2 && f.routes.length <= 3); assert.equal(W.asked.length, 0, 'the Route step asks Google nothing'); assert.ok(W.bodies.every(b => !b.date_time));
  near(f.routes[0].miles, 120, 1, 'around the low road'); assert.ok(f.routes.every((r, i) => f.routes.every((q, k) => i === k || !F.compare(r.pts, q.pts).ok)), 'no route twice');

  // ---- the shape the planner takes ----
  const sig = R.sig(RIG, {}), raw = R.toRaw(f.routes[0], { sig, found: f }), m = T.buildRoute(raw, CAR);
  near(m.totalMi, 120, 1); near(m.durationSec / 60, f.routes[0].minutes, 0.1); near(m.segs.reduce((n, s) => n + s.t1 - s.t0, 0), m.durationSec, 2, 'the steps’ times add up'); assert.equal(raw.description, 'I-40 and US-67'); assert.ok(m.segs.some(s => /I-40/.test(s.instr)));
  assert.ok(m.segs.length < 12, 'joined, not one per block'); assert.equal(m.truckRoads, true); assert.ok(!T.buildRoute({ ...raw, truck: undefined }, CAR).truckRoads, 'a car route has no mark');
  assert.ok(F.compare(F.decode(raw.truck.shape, 6), f.routes[0].pts).ok); assert.deepEqual(JSON.parse(JSON.stringify(raw)), raw, 'saves and reopens as it is');

  // ---- whose route is it ----
  const want = { sig }; assert.ok(R.fits(raw, want)); assert.ok(!R.fits(raw, null), 'a truck route isn’t for a car'); const car = { distanceMeters: 1, duration: '1s', polyline: { encodedPolyline: '' } }; assert.ok(R.fits(car, null)); assert.ok(!R.fits(car, want), 'a car route never passes for a truck route'); assert.ok(!R.fits(null, want));
  for (const x of [{ heightIn: 150 }, { widthIn: 96 }, { lengthFt: 40 }, { weightLb: 20000 }, { hazmat: true }]) assert.notEqual(R.sig({ ...RIG, ...x }, {}), sig, JSON.stringify(x));
  assert.notEqual(R.sig(RIG, { avoid: true }), sig, 'toll choice'); const lim = max => ({ priority: 'time', policy: { allowPaid: true, limited: true, scope: 'trip', max } }); assert.notEqual(R.sig(RIG, lim(5)), R.sig(RIG, lim(9)));
  assert.equal(R.sig({ ...RIG, name: 'x', propane: true }, {}), sig, 'a name changes no road');
  const j = T.joinRoutes([raw, raw]); assert.ok(R.fits(j, want)); assert.ok(!R.fits(T.joinRoutes([raw, car]), want), 'one car leg spoils it'); assert.ok(!R.fits(T.joinRoutes([raw, car]), null)); assert.ok(R.fits(T.joinRoutes([car, car]), null));
  assert.ok(!R.fits(T.joinRoutes([raw, { ...raw, truck: { ...raw.truck, sig: 'other' } }]), want));

  // ---- failures say which ----
  assert.equal((await F.tripRoads({ stops: [from, to], rig: { widthIn: 96 } }, io(W))).status, 'missing-height');
  assert.equal((await F.tripRoads({ stops: [from, to], rig: RIG }, io(W, { route: async () => { const e = Error('off'); e.code = 'valhalla_area'; throw e; } }))).code, 'valhalla_area');
  assert.equal((await F.tripRoads({ stops: [from, to], rig: RIG }, io(W, { route: async () => ({ error_code: 442 }) }))).status, 'no-truck-route');

  // ---- tolls: never a car's price, never $0, refused under a limit ----
  let X = world({ A: [0, 0], B: [50, 0], N: [25, 12] }, [['A', 'B', 70, { toll: true, name: 'I 90' }], ['A', 'N', 40], ['N', 'B', 40]]); const paid = { priority: 'time', policy: { allowPaid: true } }, xs = [X.at(0, 0), X.at(50, 0)];
  let t = await F.tripRoads({ stops: xs, rig: RIG, tolls: paid }, io(X)); let tr = R.toRaw(t.routes.find(r => r.hasToll), { sig, found: t }); assert.deepEqual(Tolls.ofRoute(tr), { has: true, cost: null, src: 'truck' }); assert.match(Tolls.text(Tolls.ofRoute(tr)), /truck toll not known/i);
  assert.deepEqual(Tolls.ofRoute({ ...tr, hereTolls: { ok: true, cost: 4 }, travelAdvisory: { tollInfo: { estimatedPrice: [{ units: 4 }] } } }), { has: true, cost: null, src: 'truck' }, 'a car price is never used'); assert.equal(Tolls.ofRoute(tr, { [Tolls.sig(tr)]: 31 }).cost, 31, 'your own amount is');
  t = await F.tripRoads({ stops: xs, rig: RIG, tolls: lim(50) }, io(X)); assert.ok(t.ok && t.routes.every(r => !r.hasToll), 'with a limit an unknown price is refused'); assert.equal(Tolls.ofRoute(R.toRaw(t.routes[0], { sig, found: t })).has, false);
  X = world({ A: [0, 0], B: [50, 0] }, [['A', 'B', 70, { toll: true }]]); t = await F.tripRoads({ stops: xs, rig: RIG, tolls: lim(50) }, io(X)); assert.equal(t.status, 'toll-limit'); t = await F.tripRoads({ stops: xs, rig: RIG, tolls: { avoid: true } }, io(X)); assert.equal(t.status, 'no-toll-free');

  // ---- bridges from the list: kept off, or named ----
  W = net(); const db = { date: '2026-12', maxCm: 500 }, spot = W.at(45, 10), b = { id: 'b1', lat: spot.lat, lng: spot.lng, cm: 380, over: 'Rail', under: 'US 67', lenM: 10 };
  const listed = { ...db, grid: { get: () => [b] } };
  f = await F.tripRoads({ stops: [from, to], rig: RIG }, io(W, { bridges: listed })); assert.ok(f.ok, JSON.stringify(f)); assert.ok(f.routes.every(r => !r.pts.some(p => F.hav(p, [b.lat, b.lng]) < 100)), 'no route goes under it'); const low = R.bridges(R.toRaw(f.routes[0], { sig, found: f })); assert.match(low.avoided.join(), /Rail over US 67, listed 12 ft 5 in/); assert.ok(low.checked);
  // the road lookup fails once: asked again, and still kept off. Fails for good: not called checked
  let fails = 1; W = net(); f = await F.tripRoads({ stops: [from, to], rig: RIG }, io(W, { bridges: listed, trace: b => fails-- > 0 ? Promise.reject(Error('busy')) : W.trace(b) })); assert.ok(f.ok && f.routes.every(r => !r.pts.some(p => F.hav(p, [b.lat, b.lng]) < 100)), 'one failed lookup changes nothing');
  W = net(); f = await F.tripRoads({ stops: [from, to], rig: RIG }, io(W, { bridges: listed, trace: async () => { throw Error('busy'); } })); assert.ok(f.ok); assert.ok(f.routes.map(r => R.bridges(R.toRaw(r, { sig, found: f }))).every(x => !x.checked), 'never called checked');

  // ---- fuel legs run on the planned roads; only the ends are asked for ----
  W = net(); f = await F.tripRoads({ stops: [from, to], rig: RIG }, io(W)); const south = f.routes.find(r => r.pts.some(p => p[0] < from.lat - 0.1)), north = f.routes[0]; assert.ok(south, 'the southern way is an alternative');
  for (const [r, name] of [[south, 'south'], [north, 'north']]) {
    const g = R.guide([R.toRaw(r, { sig, found: f })], r.miles); W.bodies.length = 0;
    const l = await F.planLeg({ from: { ...from, d: 0 }, fuel: [{ ...to, d: r.miles }], guide: g, rig: RIG, rangeMi: 400 }, io(W)); assert.ok(l.ok, JSON.stringify(l.tried)); assert.deepEqual(l.plan, { followed: true, why: null }, name); near(l.miles, r.miles, 0.3); assert.equal(W.bodies.length, 0, 'the whole plan again: nothing to ask the router');
  }
  let g = R.guide([R.toRaw(north, { sig, found: f })], north.miles); const pump = W.at(50, 11, { label: 'Pump', d: 60 }); W.bodies.length = 0;
  let l = await F.planLeg({ from: { ...from, d: 0 }, fuel: [pump], guide: g, rig: RIG, rangeMi: 400 }, io(W)); assert.ok(l.ok, JSON.stringify(l.tried)); assert.ok(l.plan.followed); assert.equal(W.bodies.length, 1, 'only the way in'); assert.ok(F.hav([W.bodies[0].locations[0].lat, W.bodies[0].locations[0].lon], [pump.lat, pump.lng]) < 5 * MI, 'and that is a short one'); assert.ok(l.miles > 60.2 && l.miles < 63);
  let l2 = await F.planLeg({ from: pump, fuel: [{ ...to, d: north.miles }], guide: g, rig: RIG, rangeMi: 400 }, io(W)); assert.ok(l2.plan.followed); near(l2.miles + l.miles, north.miles + 2.5, 2.5);
  assert.ok((await F.planLeg({ from: { ...from, d: 0 }, fuel: [pump], guide: g, rig: RIG, rangeMi: 60 }, io(W))).ok === false, 'the way in counts against the range');

  // ---- the planned road is shut at that hour: another one, and it says so ----
  W = net({ shut: h => h >= 7 && h < 9 }); f = await F.tripRoads({ stops: [from, to], rig: RIG }, io(W)); g = R.guide([R.toRaw(f.routes[0], { sig, found: f })], f.routes[0].miles); const at = h => ({ from: { ...from, d: 0 }, fuel: [{ ...to, d: f.routes[0].miles }], guide: g, rig: RIG, rangeMi: 400, local: '2027-01-13T' + h + ':00' });
  l = await F.planLeg(at('12'), io(W)); assert.ok(l.ok && l.plan.followed, 'open at noon'); W.bodies.length = 0; l = await F.planLeg(at('08'), io(W)); assert.ok(l.ok, JSON.stringify(l.tried)); assert.deepEqual(l.plan, { followed: false, why: 'closed-now' }); assert.ok(l.links[0].pts.some(p => p[0] < from.lat - 0.1), 'the southern way');
  const H = h => F.hours({ route: f.routes[0], stops: [from, to], rig: RIG, local: '2027-01-13T' + h + ':00' }, io(W)); W.bodies.length = 0; assert.equal((await H('12')).open, true); assert.equal(W.bodies.length, 1, 'one question when nothing is shut'); assert.equal((await H('08')).open, false);
  const alt = f.routes.find(r => r.pts.some(p => p[0] < from.lat - 0.1)); assert.equal((await F.hours({ route: alt, stops: [from, to], rig: RIG, local: '2027-01-13T08:00' }, io(W))).open, true, 'another route isn’t shut by it'); assert.equal((await F.hours({ route: alt, stops: [from, to], rig: RIG, local: '2027-01-13T08:00' }, io(W, { route: async () => { throw Error('off'); } }))).open, null, 'no answer isn’t an all-clear');

  // ---- many legs at once: three questions at a time, and a busy or restarting router is waited out, not taken for an answer ----
  { let now = 0, most = 0, waited = 0, busy = 4; W = net();
    const call = async (kind, body) => { now++; most = Math.max(most, now); await new Promise(r => setTimeout(r, 2)); now--; if (busy > 0) { busy--; return { ok: false, code: busy % 2 ? 'valhalla_busy' : 'valhalla_starting' }; } return { ok: true, data: await (kind === 'route' ? W.route(body) : W.trace(body)) }; };
    const got = await Promise.all(Array.from({ length: 12 }, () => F.tripRoads({ stops: [from, to], rig: RIG }, { ...F.companionIo(call, async s => { waited += s; }), bridges: listed })));
    assert.ok(got.every(g => g.ok && g.routes.every(r => r.pieces)), 'every leg found, every road read'); assert.equal(most, 3); assert.ok(waited >= 4);
    let asked = 0; const never = F.companionIo(async () => { asked++; return { ok: false, code: 'valhalla_busy', error: 'Busy' }; }, async () => {}); await assert.rejects(never.route({}), e => e.code === 'valhalla_busy'); assert.equal(asked, 7, 'gives up');
    asked = 0; const off = F.companionIo(async () => { asked++; return { ok: false, code: 'network' }; }, async () => {}); await assert.rejects(off.route({}), e => e.code === 'network'); assert.equal(asked, 1, 'any other failure is said at once');
    const boom = F.companionIo(async () => { throw Error('x'); }); for (let i = 0; i < 5; i++) await assert.rejects(boom.route({})); assert.ok((await F.companionIo(call).route(W.bodies[0])).trip, 'a failure gives its place back'); }

  // ---- traffic: a truck is never quicker than its own empty-road time ----
  const slow = Traffic.overlay(m, { rows: [{ from: 0, to: m.totalMi, seconds: m.durationSec * 0.8 }] }), jam = Traffic.overlay(m, { rows: [{ from: 0, to: m.totalMi, seconds: m.durationSec * 1.5 }] }); near(slow.durationSec, m.durationSec, 2); near(jam.durationSec, m.durationSec * 1.5, 2); assert.ok(slow.truckRoads);
  const cm = T.buildRoute({ ...raw, truck: undefined }, CAR); near(Traffic.overlay(cm, { rows: [{ from: 0, to: cm.totalMi, seconds: cm.durationSec * 0.8 }] }).durationSec, cm.durationSec * 0.8, 2, 'a car’s forecast is used as it is');

  // ---- links against the plan ----
  assert.equal(R.against({ miles: 101 }, { mi: 100 }).matters, false); assert.equal(R.against({ miles: 103 }, { mi: 100 }).matters, true); assert.equal(R.against({ miles: 10.6 }, { mi: 10 }).matters, true); assert.equal(R.against({ miles: 5.3 }, { mi: 5 }).matters, false); assert.equal(R.against({ miles: 96 }, { mi: 100 }).matters, true);
  assert.deepEqual(R.detours([{ miles: 103, roadMi: 100, from: null, to: 'p' }, { miles: 51.5, roadMi: 50, from: 'p', to: null }]), { p: 4.5 }); assert.deepEqual(R.detours([{ miles: 102, roadMi: 100, from: null, to: 'p' }, { miles: 104, roadMi: 100, from: 'p', to: 'q' }, { miles: 101, roadMi: 100, from: 'q', to: null }]), { p: 4, q: 3 }, 'shared between two stops'); assert.deepEqual(R.detours([{ miles: 9, roadMi: 10, from: null, to: 'p' }]), { p: 0 }); assert.deepEqual(R.detours([{ miles: 12, roadMi: 10, from: null, to: null }]), {});
  // a clearly quicker route goes first; a little quicker, or quicker for a higher or unknown toll, doesn't
  { const { quickFirst } = require('../assets/web/truckroute.js'), r = (minutes, cost, hasToll) => ({ minutes, tolls: { cost }, hasToll: !!hasToll }), at = (l, t) => { const o = quickFirst(l, t); assert.deepEqual([...o].sort((a, b) => a.minutes - b.minutes), [...l].sort((a, b) => a.minutes - b.minutes)); return o.map(x => x.minutes); };
    assert.deepEqual(at([r(339, 0), r(296, 0), r(330, 0)]), [296, 339, 330]); assert.deepEqual(at([r(339, 0), r(331, 0)]), [339, 331]); assert.deepEqual(at([r(20, 0), r(16, 0)]), [20, 16]);
    assert.deepEqual(at([r(100, 0), r(80, 12, true)]), [100, 80]); assert.deepEqual(at([r(100, 0), r(80, 12, true)], true), [80, 100]); assert.deepEqual(at([r(100, 0), r(80, null, true)]), [100, 80]); assert.deepEqual(at([r(100, 12, true), r(80, 0)]), [80, 100]); assert.deepEqual(quickFirst([]), []);
    const doubt = { low: { unsure: [{ likely: true }] } }, note = { low: { unsure: [{ likely: false }] } }, heavy = { load: { likely: [{}] } }, rail = { rail: { unknown: [{}] } };
    for (const d of [doubt, heavy, rail]) { assert.deepEqual(at([r(10, 0), { ...r(4, 0), ...d }], true), [10, 4]); assert.deepEqual(at([{ ...r(10, 0), ...d }, { ...r(4, 0), ...d }], true), [4, 10]); } assert.deepEqual(at([r(10, 0), { ...r(4, 0), ...note }]), [4, 10]); }
  // back roads: after a main road unless they save enough; never ahead of more doubtful bridges' alternatives or for higher tolls
  { const F = require('../assets/web/truckroute.js'), K = require('../assets/web/truckroads.js'), r = (minutes, back, o) => ({ minutes, tolls: { cost: 0 }, pieces: [{ from: 0, to: back * 1609.344, cls: 'tertiary', use: 'road' }, { from: back * 1609.344, to: 80000, cls: 'trunk', use: 'road' }], ...o }), at = (l, save, t) => F.mainFirst(l, t, save).map(x => x.minutes + (x.back.over ? '*' : ''));
    assert.deepEqual(at([r(48, 19.2), r(51.9, 0)]), ["51.9", "48*"], 'Hopland Grade'); assert.deepEqual(at([r(48, 19), r(52, 0)], 0), ['48', '52']); assert.deepEqual(at([r(33, 12), r(52, 0)], 10), ['33', '52']); assert.deepEqual(at([r(33, 12), r(52, 0)], 20), ['52', '33*']); assert.deepEqual(at([r(33, 12), r(152, 0)], 'never'), ['152', '33*']);
    assert.deepEqual(at([r(42, 12), r(52, 0)], 10), ['42', '52'], '10 minutes saved is enough'); assert.deepEqual(at([r(48, 2.9), r(52, 0)]), ['48', '52'], 'a mile or two at the ends'); assert.deepEqual(at([r(48, 19)]), ['48'], 'the only route'); assert.deepEqual(at([]), []);
    assert.deepEqual(at([r(48, 19), r(120, 0), r(51, 0)]), ['51', '120', '48*'], 'the quicker of the main roads first');
    assert.deepEqual(at([r(48, 19), r(52, 0, { low: { unsure: [{ likely: true }] } })]), ['48', '52']); assert.deepEqual(at([r(48, 19), r(52, 0, { tolls: { cost: 9 }, hasToll: true })]), ['48', '52']); assert.deepEqual(at([r(48, 19), r(52, 0, { tolls: { cost: 9 }, hasToll: true })], 10, true), ['52', '48*']);
    assert.deepEqual(at([r(48, 19, { pieces: null }), r(52, 0)]), ['48', '52'], 'roads not read'); assert.deepEqual(at([r(48, 0, { pieces: [{ from: 0, to: 9000, cls: 'secondary', use: 'road', unpaved: true }] }), r(52, 0)]), ['52', '48*'], 'not paved');
    assert.deepEqual([undefined, null, '', 'x', -1, 0, 5, 'never', Infinity].map(F.backMin), [10, 10, 10, 10, 10, 0, 5, Infinity, Infinity]); assert.equal(K.backs([{ truck: { back: { mi: 9, over: true } } }, { truck: { back: null } }, {}, null]), 1); }
  console.log('truck-roads: ok');
})().catch(e => { console.error(e); process.exit(1); });
