// Range and fuel stops while towing (T5): every trip model goes through one function, nothing is counted twice, low
// confidence only shortens the range, and a missing item stops the plan instead of falling back to the empty mileage.
const assert = require('node:assert/strict'), T = require('../assets/web/trip.js'), LF = require('../assets/web/loadfuel.js'), Traffic = require('../assets/web/traffic.js'),
  Tow = require('../assets/web/towrange.js'), V = require('../assets/web/vehiclecompare.js'), P = require('../assets/web/plannedtrip.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, (what || '') + ': ' + a + ' is not within ' + tol + ' of ' + b), MI = 1609.344;
const RIG = { towing: true, hwyMpg: 10, hwyMph: 65, cityMpg: 8, mpgWeightLb: null, weightLb: 14000, emptyLb: 7000, shape: 'camper', heightIn: 132, widthIn: 102, vehicleClass: 'pickup', missing: [] };
const CAR = { city: 15, hwy: 20, comb: 17, adjustPct: 100 };
const rig = o => Object.assign({}, RIG, o), car = r => Object.assign({}, CAR, { load: Tow.load({ fuel: 'diesel', model: CAR, known: true, rig: r }) });
/** legs: [[miles, mph], ...] */
const road = legs => { const n = legs.reduce((a, x) => a + x[0], 0), pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: -92 + n / 56.6 }], sec = x => x[0] / x[1] * 3600; return { distanceMeters: n * MI, duration: legs.reduce((a, x) => a + sec(x), 0) + 's', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: n * MI, duration: '1s', steps: legs.map(x => ({ distanceMeters: x[0] * MI, staticDuration: sec(x) + 's' })) }] }; };
const mpg = m => m.totalMi / m.galTo(m.totalMi), raw = road([[200, 65]]);

// not towing: exactly as before, and nothing extra on the model
const plain = T.buildRoute(raw, CAR); near(mpg(plain), 20, 1e-6, 'car alone'); assert.equal(plain.load, undefined); assert.equal(plain.plain, undefined);
assert.equal(Tow.load({ fuel: 'gas', model: CAR, known: true, rig: rig({ towing: false }) }), null, 'no trailer, no change');
assert.equal(Tow.load({ fuel: 'ev', model: CAR, known: true, rig: RIG }), null, 'electric and hydrogen aren’t covered');

// no double counting: at the speed and weight the driver measured, the expected mileage IS the driver's number
const own = T.buildRoute(raw, car(RIG));
near(own.totalMi / own.load.midGal, 10, 0.001, 'the driver’s own towing mpg comes back unchanged');
['trailer', 'weight', 'speed', 'wind', 'hills'].forEach(k => near(own.load.parts[k], 0, 1e-6, k + ' adds nothing at the reference'));
// a taller trailer or another vehicle mileage can't change it either
near(T.buildRoute(raw, car(rig({ heightIn: 162 }))).load.midGal, own.load.midGal, 0.01, 'size isn’t added to a measured mileage');
near(T.buildRoute(raw, Object.assign({}, CAR, { city: 30, hwy: 40, comb: 34, load: Tow.load({ fuel: 'diesel', model: { city: 30, hwy: 40, comb: 34 }, known: true, rig: RIG }) })).load.midGal, own.load.midGal, 0.01, 'nor is the vehicle’s own mileage');
// only the difference from the reference: heavier or faster than measured
const heavy = T.buildRoute(raw, car(rig({ mpgWeightLb: 11000 }))), fast = T.buildRoute(road([[200, 72]]), car(RIG));
assert.ok(heavy.load.midGal > own.load.midGal * 1.02 && heavy.load.midGal < own.load.midGal * 1.25, 'heavier than when measured'); near(heavy.load.parts.weight, heavy.load.midGal - own.load.midGal, 0.05, 'and all of it is weight');
assert.ok(fast.load.midGal > own.load.midGal * 1.05 && fast.load.parts.speed > 0, 'faster than measured');

// range uses the high figure: 10% own, 15% without its speed, 25% estimate, and 5% more because wind and hills aren't read
near(own.galTo(200) / own.load.midGal, 1.15, 0.001, 'own'); near(T.buildRoute(raw, car(rig({ hwyMph: null }))).load.highGal / T.buildRoute(raw, car(rig({ hwyMph: null }))).load.midGal, 1.20, 0.001, 'speed unknown');
const est = T.buildRoute(raw, car(rig({ hwyMpg: null, hwyMph: null, cityMpg: null }))); near(est.load.highGal / est.load.midGal, 1.30, 0.001, 'estimate');
assert.ok(mpg(est) < mpg(plain) * 0.75, 'an estimate is far below the empty mileage: ' + mpg(est));
for (const m of [own, est, heavy, fast]) assert.ok(m.galTo(200) >= m.load.midGal && m.combGpm > plain.combGpm, 'low confidence never lengthens the range');

// after the traffic overlay, never before it, and never twice
const jam = { rows: [{ from: 0, to: 100, seconds: 100 / 65 * 3600, baseSeconds: 1, freeMph: 65 }, { from: 100, to: 200, seconds: 100 / 30 * 3600, baseSeconds: 1, freeMph: 65 }] }, t1 = Traffic.overlay(own, jam), t2 = Traffic.overlay(t1, jam);
near(t1.galTo(200), LF.high(LF.apply(Traffic.overlay(plain, jam), own.rig)).galTo(200), 1e-6, 'overlay, then the trailer'); near(t2.galTo(200), t1.galTo(200), 1e-6, 'a second overlay starts from the plain road');
near(t1.galTo(100), own.galTo(100), 1e-6, 'free-flowing half unchanged'); assert.ok(t1.traffic && t1.durationSec > own.durationSec);
const cut = Traffic.slice(own, 50, 150); near(cut.galTo(100), own.galTo(100), 1e-6, 'a slice'); near(cut.load.midGal, own.load.midGal / 2, 1e-6, 'and its own totals'); near(Traffic.overlay(cut, { rows: [{ from: 0, to: 100, seconds: 100 / 65 * 3600, baseSeconds: 1, freeMph: 65 }] }).galTo(100), cut.galTo(100), 1e-6, 'overlay of a slice');
assert.equal(JSON.stringify(own.segs.map(s => [s.from, s.to, s.t0, s.t1])), JSON.stringify(plain.segs.map(s => [s.from, s.to, s.t0, s.t1])), 'same roads and times, so forecasts are shared');
const lim = T.buildRoute(raw, car(RIG)); lim._lim = { x: 1 }; assert.deepEqual(Traffic.overlay(lim, jam)._lim, { x: 1 });

// driving over the limit costs more with a trailer than without
const f = v => 20 - (v - 65) * 0.3, tow = Tow.speedFn(own.rig, f); near(1 / tow(65), own.galTo(200) / 200, 1e-6, 'at the reference speed'); assert.ok(1 / tow(75) - 1 / tow(65) > 1 / f(75) - 1 / f(65));

// the plan: more stops, and no stretch longer than the tank really goes
const cands = [60, 120, 180, 240, 300, 360].map((d, i) => ({ id: 's' + i, d, price: 3, detourMi: 0, detourMin: 0, station: { id: 's' + i, name: 'S' + i } })), long = road([[400, 65]]);
const opts = m => ({ model: m, cands, startGal: 20, capGal: 20, bufferGal: 30 * m.combGpm, arriveGal: 30 * m.combGpm, step: 0.1, stopPenalty: 1, detourPenalty: 1, maxDetourMin: 10, fillUp: true, timeValue: 0, fuelKind: 'gas', stopMinutes: 3 });
const a = T.plan(opts(T.buildRoute(long, CAR))), mt = T.buildRoute(long, car(RIG)), b = T.plan(opts(mt)); assert.ok(a.ok && b.ok); assert.ok(b.stops.length > a.stops.length, 'towing needs more stops: ' + b.stops.length + ' and ' + a.stops.length);
let at = 0, gas = 20; b.stops.forEach(s => { gas -= mt.galTo(s.c.d) - mt.galTo(at); assert.ok(gas >= 30 * mt.combGpm - 0.21, 'buffer kept'); gas += s.buyGal; at = s.c.d; });

// cost and shown fuel use the expected figure; what you buy is what the plan says
const legs = [{ stops: T.purchases(b), arriveGal: b.arriveGal }], hi = T.account(20, 3, legs).legs[0], mid = T.account(20, 3, T.likely(legs, 20, mt.load)).legs[0];
near(mid.burnGal, hi.burnGal * mt.load.midGal / mt.load.highGal, 0.02, 'expected fuel'); near(mid.spend, hi.spend, 1e-9, 'same purchases'); assert.ok(mid.cost < hi.cost);
near(T.legSummaries(mt, b, 20, 3, null, 'gas').reduce((n, r) => n + r.burnGal, 0), mid.burnGal, 0.02, 'per leg agrees'); assert.equal(T.likely(legs, 20, null), legs, 'not towing: untouched');

// missing: named, and never a plan on the empty mileage. An unknown height is fine with your own mpg, not without it
const need = r => (Tow.load({ fuel: 'gas', model: CAR, known: true, rig: r }) || {}).missing;
assert.deepEqual(need(rig({ weightLb: null })), ['weight']); assert.deepEqual(need(rig({ shape: null })), ['shape']); assert.equal(need(rig({ heightIn: null, widthIn: null })), undefined);
assert.deepEqual(need(rig({ hwyMpg: null, heightIn: null })), ['height']); assert.deepEqual(need(rig({ hwyMpg: null, emptyLb: null })), ['emptyWeight']);
assert.deepEqual(Tow.load({ fuel: 'gas', model: CAR, known: false, rig: rig({ hwyMpg: null }) }).missing, ['hwyMpg'], 'Gasket’s fill-in mileage for an unknown car isn’t a mileage');
assert.match(Tow.needText(['weight', 'shape']), /total loaded weight and the trailer’s shape/); assert.match(Tow.needText(['hwyMpg']), /highway mpg while towing/); assert.ok(!/NaN|undefined/.test(Tow.needText(['vehicleClass', 'emptyWeight', 'height'])));

// a saved plan: smaller than two models, same figures back; plans made before this are worked out again
const data = P.modelData(own); assert.ok(!data.plain && !data.rig && data.load); near(P.model(JSON.parse(JSON.stringify(data))).galTo(200), own.galTo(200), 1e-9);
const saved = { id: 'c', kind: 'gas', tires: { towMode: true, trailers: [{ id: 't', hooked: true }] } }, off = JSON.parse(JSON.stringify(saved)); off.tires.trailers[0].hooked = false;
assert.match(V.profile(saved), /"towFuel"/); assert.ok(!/towFuel/.test(V.profile(off))); assert.ok(!/towFuel/.test(V.profile(Object.assign({}, saved, { power: 'ev' }))));
assert.equal(V.profile(Object.assign({}, off, { def: { levelPct: 40 } })), V.profile(off), 'a DEF level isn’t another vehicle');

// every path: the page builds models only from carModel() (which carries the trailer) and plans only through planAsync
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../assets/web/tripui.js'), 'utf8');
for (const m of src.matchAll(/T\.buildRoute\(([^;]*?)\)[;,.)]/g)) assert.match(m[1], /carModel\(|,(?:car|cm)\)?$/, 'built from carModel(): ' + m[0].slice(0, 90));
assert.ok(!/T\.buildRoute\([^;]{0,60}Garage\.carModel/.test(src) && !/\bT\.plan\(/.test(src)); const from = src.indexOf('async function planAsync('), to = src.indexOf('var finding = null', from); assert.ok(from > 0 && to > from);
assert.equal((src.match(/Planner\.run\(/g) || []).length, (src.slice(from, to).match(/Planner\.run\(/g) || []).length, 'nothing plans around planAsync'); assert.ok(src.indexOf('towNeed()', from) < src.indexOf('Planner.run(', from) && src.indexOf('towStale(', from) < src.indexOf('Planner.run(', from));

// DEF: expected gallons, refills by the cautious figure, no price
const Dt = require('../assets/web/deftrip.js'), def = { uses: true, usePct: 3, tankGal: 5, levelPct: 25 }, at5 = [{ mi: 60, name: 'Exxon', detourMi: 0 }, { mi: 100, name: 'Pilot Travel Center', chain: 'pilot', detourMi: 0 }], loves = mi => ({ mi, name: "Love's Travel Stop", chain: 'loves', detourMi: 1 });
const d1 = Dt.plan({ settings: def, dieselMpg: 17, model: mt, stops: at5 }); near(d1.gal, mt.load.midGal * 0.03, 0.001, 'expected'); assert.match(d1.lines.join(' '), /^Fill DEF at Stop 2, Pilot Travel Center \(mile 100\)\. It gets low by mile 21\d\. Probably has DEF at the truck pumps; check first\. It’s the only likely one before mile 21\d, so call ahead or carry a jug\.$/);
const say = (stops, nearby) => Dt.plan({ settings: def, dieselMpg: 17, model: mt, stops, nearby }).lines.join(' ');
assert.match(say(at5, [loves(180)]), /Next one to try: Love's Travel Stop \(mile 180\)\.$/); assert.match(say(at5.slice(0, 1), [loves(180)]), /^Fill DEF at Love's Travel Stop \(mile 180\)[^]*This is an extra stop/);
assert.match(say(at5.slice(0, 1)), /^DEF gets low by mile 21\d, and no likely place[^]*Call ahead to a truck stop or carry a jug\.$/); assert.match(say([Object.assign({ def: { pump: true } }, at5[0])]), /Exxon \(mile 60\)[^]*Listed as having DEF at the pump\.$/);
assert.match(say([Object.assign({ def: { pump: false } }, at5[1])]), /no likely place/);
assert.match(Dt.plan({ settings: Object.assign({}, def, { levelPct: 100 }), dieselMpg: 17, model: mt, stops: at5 }).lines[0], /Enough for the trip/); assert.match(Dt.plan({ settings: Object.assign({}, def, { levelPct: 5 }), dieselMpg: 17, model: mt, stops: [] }).lines[0], /already low/);
assert.equal(Dt.plan({ settings: { uses: false }, dieselMpg: 17, model: mt, stops: [] }), null); assert.ok(Dt.plan({ settings: null, dieselMpg: 17, model: mt, stops: [] }).need); assert.ok(!/\$|price/i.test(Dt.html({ settings: def, dieselMpg: 17, model: mt, stops: at5 }, String)));

// plain words
const w = Tow.words(own.load, own, { name: 'Camper', ownMpg: 10, ownMph: 65, alone: 17 }), e = Tow.words(est.load, est, { name: 'Camper', alone: 17 });
assert.match(w.why.join(' '), /your 10 mpg at 65 mph/i); assert.match(w.range, /15% more fuel/); assert.match(e.why.join(' '), /estimate/i); assert.match(e.range, /30% more fuel/); assert.ok(e.effects.some(x => /^Trailer/.test(x)), e.effects.join());
assert.equal(w.mpg, '10'); assert.equal(w.rangeMpg, '8.7');
console.log('towing-range: ok');
