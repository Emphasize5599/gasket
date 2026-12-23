// Hills and wind on a towing trip (T8, T10): tripconditions.js reads them, Trip.loaded counts them. Each mile gets what was read
// for it, at the hour you're there; a mile that wasn't read keeps the flat 5%. The network is a stand-in.
const assert = require('node:assert/strict'), W = f => require('../assets/web/' + f), T = W('trip.js'), Traffic = W('traffic.js'), Tow = W('towrange.js'), LF = W('loadfuel.js'), RC = W('roadconditions.js'), TC = W('tripconditions.js'), P = W('plannedtrip.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, (what || '') + ': ' + a + ' is not within ' + tol + ' of ' + b), MI = 1609.344, HOUR = 3600e3, T0 = Date.UTC(2026, 11, 22);
const RIG = { towing: true, hwyMpg: 10, hwyMph: 65, cityMpg: 8, mpgWeightLb: null, weightLb: 14000, emptyLb: 7000, shape: 'camper', heightIn: 132, widthIn: 102, vehicleClass: 'pickup', missing: [] }, CAR = { city: 15, hwy: 20, comb: 17, adjustPct: 100 }, TOW = Object.assign({}, CAR, { load: Tow.load({ fuel: 'diesel', model: CAR, known: true, rig: RIG }) });
/** An eastbound road. heights: meters by mile, as a truck route carries them. */
const road = (n, heights, at) => { const from = (at || 0) / 56.6, pts = [{ lat: 35, lng: -92 + from }, { lat: 35, lng: -92 + from + n / 56.6 }], r = { distanceMeters: n * MI, duration: n / 65 * 3600 + 's', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: n * MI, duration: n / 65 * 3600 + 's', steps: [{ distanceMeters: n * MI, staticDuration: n / 65 * 3600 + 's' }] }] };
  if (heights) { const every = 100, k = Math.round(n * MI / every); r.truck = { v: 1, sig: 's', heights: { every: n * MI / k, list: Array.from({ length: k + 1 }, (_, i) => heights(i / k * n)) } }; } return r; };
const flat = () => 0, up = d => d * MI * 0.03, down = d => 40 * MI * 0.03 - d * MI * 0.03;
/** wind(hour) -> [mph, from degrees] */
const net = (wind, o) => { const log = { wx: 0, days: [], tiles: 0 }; o = o || {}; return { log, now: () => o.now ? o.now() : T0, bytes: async () => { log.tiles++; throw Error('offline'); }, weather: async u => { log.wx++; if (!wind) return { error: 'offline' }; const q = new URL(u).searchParams, n = q.get('latitude').split(',').length, d = +q.get('forecast_days'), h = Array.from({ length: d * 24 }, (_, i) => i); log.days.push(d);
  const one = { hourly: { time: h.map(i => new Date(T0 + i * HOUR).toISOString().slice(0, 16)), wind_speed_10m: h.map(i => wind(i)[0]), wind_direction_10m: h.map(i => wind(i)[1]), temperature_2m: h.map(() => 59) } }; return { body: n > 1 ? Array(n).fill(one) : one }; } }; };
const rows = (m, depart) => { let at = 0; return m.legEnds.map(to => { const r = { from: at, to, depart: depart + m.timeTo(at) * 1000 }; at = to; return r; }); };
const run = async (raw, io, depart, o) => { const m = T.buildRoute(raw, TOW), c = o && o.with || TC.create(io); return c.apply(m, Object.assign({ raw, timeline: rows(m, depart == null ? T0 : depart), stops: [] }, o)); };
const calm = () => [0, 0], E = h => [20, 90], WEST = h => [20, 270], N = h => [20, 0], gal = m => m.load.midGal, share = m => m.load.highGal / m.load.midGal;
(async () => {
  const none = T.buildRoute(road(100), TOW), still = await run(road(100, flat), net(calm));
  near(share(none), 1.15, 1e-6, 'nothing read: the 5% stays'); near(share(still), 1.10, 1e-6, 'read everywhere: the 5% is gone'); near(gal(still), gal(none), 0.05, 'flat and calm is the driver’s own mpg');
  near(still.galTo(100), still.load.highGal, 1e-6, 'range counts on it'); assert.ok(still.galTo(100) < none.galTo(100));

  // wind
  const head = await run(road(100, flat), net(E)), tail = await run(road(100, flat), net(WEST)), side = await run(road(100, flat), net(N));
  assert.ok(gal(head) > gal(still) * 1.12, 'headwind ' + gal(head) / gal(still)); assert.ok(gal(tail) < gal(still) * 0.95, 'tailwind ' + gal(tail) / gal(still)); assert.ok(gal(side) > gal(still) * 1.02 && gal(side) < gal(head), 'crosswind ' + gal(side) / gal(still));
  assert.ok(head.load.parts.wind > 1 && tail.load.parts.wind < -0.3 && side.load.parts.wind > 0.1); near(still.load.parts.wind, 0, 1e-9);
  // hills
  const climb = await run(road(40, up), net(calm)), drop = await run(road(40, down), net(calm)), level = await run(road(40, flat), net(calm));
  assert.ok(gal(climb) > gal(level) * 1.5, 'climb'); assert.ok(gal(drop) < gal(level) * 0.8 && gal(drop) > 0, 'descent'); near(climb.load.road.climbFt, 40 * 5280 * 0.03, 150); assert.equal(climb.load.road.dropFt, 0); assert.ok(climb.load.parts.hills > 1 && drop.load.parts.hills < 0);
  const both = await run(road(80, d => d < 40 ? up(d) : up(80 - d)), net(calm)); assert.ok(both.galTo(40) > (both.galTo(80) - both.galTo(40)) * 2, 'the climb is used up where it is, so a stop can come before it');

  // missing data: each mile on its own
  const noWind = await run(road(100, flat), net(null)); near(share(noWind), 1.15, 1e-6, 'hills without wind: the 5% stays'); assert.deepEqual([noWind.load.road.windMi, Math.round(noWind.load.road.windLostMi), noWind.load.road.windFarMi], [0, 100, 0]);
  const noHills = await run(road(100), net(E)); near(share(noHills), 1.15, 1e-6); assert.equal(noHills.load.road.hillsMi, 0); assert.ok(gal(noHills) > gal(none) * 1.12, 'but the wind that was read counts');
  const far = net(E), late = await run(road(100, flat), far, T0 + 20 * 24 * HOUR); near(late.load.road.windFarMi, 100, 1e-6, 'past the forecast'); assert.equal(far.log.wx, 0, 'and nothing is asked'); near(share(late), 1.15, 1e-6); near(gal(late), gal(none), 0.05, 'never another day’s wind');
  const edge = await run(road(650, flat), net(E), T0 + 16 * 24 * HOUR - 5 * HOUR); near(edge.load.road.windFarMi, 325, 25, 'the forecast ends on the way'); assert.ok(share(edge) > 1.11 && share(edge) < 1.14); const s = edge.segs; near(s[0].gpmHigh / (s[0].gpmHigh / 1.10), 1.10, 1e-9);

  // several departures: one read, each its own hour
  const turn = net(h => h < 12 ? [25, 90] : [25, 270]), C = TC.create(turn), raw = road(100, flat), a = await run(raw, turn, T0, { with: C }), n = turn.log.wx, b = await run(raw, turn, T0 + 14 * HOUR, { with: C }), a2 = await run(raw, turn, T0, { with: C });
  assert.ok(gal(a) > gal(b) * 1.2, 'into the wind, then with it'); near(gal(a2), gal(a), 1e-9); assert.deepEqual([n, turn.log.wx], [1, 1], 'read once');
  const again = await C.apply(a, { raw, timeline: rows(a, T0 + 14 * HOUR), stops: [] }); near(gal(again), gal(b), 1e-9, 'the first hour’s wind is taken out, not added to'); near(again.load.road.depart, T0 + 14 * HOUR, 0);
  // a long stop moves you into other wind
  const m0 = T.buildRoute(raw, TOW), rest = await C.apply(m0, { raw, timeline: rows(m0, T0 + 10.9 * HOUR), stops: [{ d: 50, minutes: 300 }] }), go = await C.apply(m0, { raw, timeline: rows(m0, T0 + 10.9 * HOUR), stops: [] }); assert.ok(gal(rest) < gal(go) - 0.05, gal(rest) + ' ' + gal(go));
  // a later departure than was asked for reads more days, once
  await run(raw, turn, T0 + 9 * 24 * HOUR, { with: C }); await run(raw, turn, T0 + 9.5 * 24 * HOUR, { with: C }); assert.deepEqual([turn.log.wx, turn.log.days], [2, [3, 16]]);
  // trip legs are shared between combinations of them
  const A = road(60, flat), B = road(60, up, 60), B2 = road(60, flat, 60), t2 = net(calm), D = TC.create(t2), j1 = T.joinRoutes([A, B]), j2 = T.joinRoutes([A, B2]), x = await run(j1, t2, T0, { with: D }); await run(j2, t2, T0, { with: D }); assert.equal(t2.log.wx, 2, 'two different legs asked for; B2 is the same road as B'); assert.equal(t2.log.tiles, 0, 'a truck route’s own heights'); assert.ok(x.galTo(120) - x.galTo(60) > x.galTo(60) * 1.5); assert.equal(Object.keys(j1).indexOf('parts'), -1, 'not saved with the route');

  // what changes the road afterwards: hills go along, the hour's wind doesn't
  const gone = await run(road(100, d => d < 50 ? 0 : (d - 50) * MI * 0.03), net(E)), jam = { rows: [{ from: 0, to: 100, seconds: 100 / 65 * 3600, baseSeconds: 1, freeMph: 65 }] }, over = Traffic.overlay(gone, jam);
  near(over.load.parts.wind, 0, 1e-9, 'new times, so no old wind'); near(over.load.parts.hills, (await run(road(100, d => d < 50 ? 0 : (d - 50) * MI * 0.03), net(calm))).load.parts.hills, 0.3); near(share(over), 1.15, 1e-6);
  const cut = Traffic.slice(gone, 50, 100); near(cut.galTo(50), gone.galTo(100) - gone.galTo(50), 0.05, 'a slice keeps its own miles'); near(cut.load.unknownMi, 0, 1e-6);
  assert.equal(P.modelData(gone).cond, undefined, 'the rows aren’t saved with a plan'); assert.ok(P.modelData(gone).load.road, 'what they came to is');

  // no trailer: the same object, and nothing asked
  const quiet = net(E), solo = T.buildRoute(road(100, up), CAR), same = await TC.create(quiet).apply(solo, { raw: road(100, up), timeline: rows(solo, T0), stops: [] }); assert.equal(same, solo); assert.deepEqual([quiet.log.wx, quiet.log.tiles], [0, 0]);
  // slow: the plan doesn't wait for ever
  const slow = net(E); slow.weather = () => new Promise(() => {}); const t = Date.now(), w = await run(road(100, flat), slow, T0, { wait: 60 }); assert.ok(Date.now() - t < 2000); near(w.load.road.windLostMi, 100, 1e-6); near(w.load.road.hillsMi, 100, 1e-6, 'what did come in counts');
  // a failed read isn't asked for again by every plan of a search, but is after a few minutes
  let clock = T0; const bad = net(null, { now: () => clock }), F = TC.create(bad); await run(raw, bad, T0, { with: F }); const k = bad.log.wx; await run(raw, bad, T0, { with: F }); assert.equal(bad.log.wx, k); clock += 6 * 60e3; await run(raw, bad, T0, { with: F }); assert.ok(bad.log.wx > k);

  // the words
  const say = (m, o) => Tow.words(m.load, m, Object.assign({ name: 'Camper', ownMpg: 10, ownMph: 65 }, o)), W1 = say(head), W2 = say(late), W3 = say(noWind), W4 = say(climb), all = x => JSON.stringify(x);
  assert.match(all(W1.road), /Wind adds about \d\.\d gal/); assert.match(all(W1.road), /forecast/); assert.match(W1.range, /10% more/); assert.ok(!/aren’t counted/.test(W1.range)); assert.match(all(W4.road), /Hills add about \d+\.\d gal[\s\S]*climbs 6,\d00 ft/); assert.match(all(say(tail).road), /Wind saves about/);
  assert.match(all(W2.road), /forecast doesn’t reach that far ahead/); assert.match(W2.range, /15% more/); assert.match(all(W3.road), /couldn’t be read/); assert.deepEqual(say(none).road, []); assert.match(say(none).range, /aren’t counted/);
  console.log('trip-conditions: ok');
})().catch(e => { console.error(e); process.exit(1); });
