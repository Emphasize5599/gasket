// Fuel for speed, wind, hills, weight and trailers (loadfuel.js) against the published figures in docs/MILEAGE_VARIABLES.md.
const assert = require('assert'), path = require('path'), W = f => require(path.join(__dirname, '../assets/web/' + f)), L = W('loadfuel.js'), T = W('trip.js');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b);
const semi = lb => L.profile({ fuel: 'diesel', rig: { towing: true, hwyMpg: 7, cityMpg: 5, hwyMph: 65, mpgWeightLb: 73200, weightLb: lb, emptyLb: 34000, shape: 'van', vehicleClass: 'semi' } });
const car = L.profile({ fuel: 'gas', cityMpg: 26, hwyMpg: 36, rig: { towing: false, vehicleClass: 'car' } }), full = semi(73200);
const rig = (cls, shape, now, empty, h, w, fuel) => ({ fuel: fuel || 'gas', cityMpg: 15, hwyMpg: 20, rig: { towing: true, vehicleClass: cls, shape, weightLb: now, emptyLb: empty, heightIn: h || null, widthIn: w || null } });
const kept = (o, mph) => { const alone = L.profile({ ...o, rig: { towing: false, vehicleClass: o.rig.vehicleClass, weightLb: o.rig.emptyLb, emptyLb: o.rig.emptyLb } }); return L.ratio(alone, { mph }) / L.ratio(L.profile(o), { mph }); };   // share of the empty mpg left

// 1 at the reference, whatever it was
assert.equal(L.ratio(car, { mph: 61 }), 1); assert.equal(L.ratio(full, { mph: 65 }), 1);
for (const mph of [40, 50, 55, 58, 72]) assert.equal(L.ratio(L.profile({ fuel: 'diesel', rig: { ...rig('dually', 'camper', 20000, 8200).rig, hwyMpg: 10, hwyMph: mph, mpgWeightLb: 20000 } }), { mph, tempF: 59, elevFt: 0 }), 1, 'reference ' + mph);

// published figures; the tolerance is how far off we accept, in the figure's own unit
[[34300, 1.20], [44900, 1.16], [55500, 1.09], [66600, 1.00]].forEach(([lb, m]) => near(1 / L.ratio(semi(lb), { mph: 65 }), m, 0.035, 'Class 8 mpg at ' + lb));
near(1 / L.ratio(full, { mph: 59 }), 1.10, 0.02, 'Class 8 at 59'); near(1 / L.ratio(full, { mph: 69 }), 0.97, 0.035, 'Class 8 at 69');
const head = L.ratio(full, { mph: 65, headMph: 5 }); assert.ok(head > 1.05 && head < 1.10, '5 mph headwind ' + head);
const loss = (a, b) => 100 * (1 - L.load(car.ref, L.calm(a)) / L.load(car.ref, L.calm(b))); near(loss(50, 60), 12.4, 5, 'car 50-60'); near(loss(60, 70), 14, 2, 'car 60-70'); near(loss(70, 80), 15.4, 2, 'car 70-80');
for (const side of [96, 102]) near(kept(rig('pickup', 'cargo', 8500, 5000, side, side), 80), 0.50, 0.07, 'SUV with an enclosed trailer at 80 (its size isn’t published), ' + side);
near(kept(rig('car', 'camper', 5456, 3593, 106, 86, 'diesel'), 56), 4.96 / 10.77, 0.04, 'Volvo V70 with a caravan at 56');
near(kept(rig('dually', 'open', 24200, 8200, 0, 0, 'diesel'), 55), 9.5 / 13.8, 0.08, 'Ram 3500 with 16,000 lb on a low trailer');
// hills
const at = (p, g, mph, o) => L.ratio(p, { mph, grade: g, ...o });
near(at(car, 5, 55) / at(car, 0, 55), 2.07, 0.35, '5% climb'); const down = at(car, -5, 55) / at(car, 0, 55); assert.ok(down > 0.1 && down < 0.6, '5% descent ' + down);
const hill = semi(69000); near(6.5 * 40 * at(hill, 0, 60) / (33 * at(hill, 0, 60) + 7 * at(hill, 2.2, 60)), 5.2, 0.3, 'Class 8 with a 7-mile climb');
for (const p of [car, full]) for (const g of [1, 2, 3, 5, 7]) assert.ok(at(p, g, 55) + at(p, -g, 55) >= 2 * at(p, 0, 55) * 0.9999, 'there and back over ' + g + '% costs no less than flat');
for (const p of [car, full]) assert.ok(at(p, 5, 55) + at(p, -5, 55) > 2.2 * at(p, 0, 55), 'a steep round trip costs clearly more');
// the floor, and wind
for (const p of [car, full]) for (const mph of [20, 55, 75]) for (const g of [-3, -8, -15]) for (const headMph of [0, -30, -90]) { const v = L.load(p.here, { mph, grade: g, headMph, crossMph: 0, rho: 1.225 }); assert.ok(v >= p.here.floor / (mph * 0.44704) - 1e-9 && v > 0); }
let last = 9; for (const h of [20, 0, -10, -30, -65, -100]) { const r = L.ratio(car, { mph: 65, headMph: h }); assert.ok(r > 0.25 && r <= last, 'tailwind ' + h + ' ' + r); last = r; }
assert.ok(L.ratio(full, { mph: 65, crossMph: 15 }) > L.ratio(full, { mph: 65 })); assert.equal(L.ratio(full, { mph: 65, crossMph: 15 }), L.ratio(full, { mph: 65, crossMph: -15 }));
assert.ok(L.ratio(car, { mph: 65, tempF: 10 }) > 1.03 && L.ratio(car, { mph: 65, elevFt: 8000 }) < 0.95, 'cold air drags more, thin air less');
// under 55 the city-highway blend has the speed in it already
assert.equal(L.ratio(car, { mph: 25 }), 1); assert.equal(L.ratio(car, { mph: 10 }), 1); { const v55 = L.ratio(car, { mph: 55 }); for (const m of [30, 40, 50]) near(L.ratio(car, { mph: m }), 1 + (m - 25) / 30 * (v55 - 1), 1e-9, 'only the highway share at ' + m); }

// a trip: 100 miles in 3 speeds
function trip(mpg) { const pts = Array.from({ length: 101 }, (_, i) => ({ lat: 35, lng: -92 + i * 0.01766 })), cum = pts.map((_, i) => i), c = 1 / 26, h = 1 / 36; let t = 0;
  const seg = (from, to, mph) => { const s = { from, to, mph, gpm: (1 - Math.min(1, (mph - 25) / 30)) * c + Math.min(1, (mph - 25) / 30) * h, t0: t }; t += (to - from) / mph * 3600; s.t1 = t; return s; }, segs = [seg(0, 10, 35), seg(10, 60, 65), seg(60, 100, 75)];
  return T.restoreModel({ pts, cum, totalMi: 100, durationSec: t, segs, legEnds: [100], cityGpm: c, hwyGpm: h, combGpm: 0.55 * c + 0.45 * h, engine: null }); }
const model = trip(), before = JSON.stringify(model), hills = [], wind = [];
for (let i = 0; i < 400; i++) hills.push({ from: i / 4, to: (i + 1) / 4, grade: 4 * Math.sin(i / 9), elevFt: 3000, known: true });
for (let i = 0; i < 80; i++) wind.push({ from: i, to: i + 1, headMph: 15, crossMph: 8, tempF: 40, known: true });
const check = (m, base) => { const l = m.load, s = L.EFFECTS.reduce((n, k) => n + l.parts[k], 0); near(s + l.otherGal + l.baseGal, l.midGal, 1e-9, 'parts, remainder and base make the total'); near(m.galTo(100), l.midGal, 1e-6, 'the model burns the total'); near(m.timeTo(100), model.timeTo(100), 1e-6); near(m.timeTo(37.3), model.timeTo(37.3), 1e-6, 'same clock'); m.segs.forEach((x, i) => { if (i) near(x.from, m.segs[i - 1].to, 1e-9); assert.ok(x.gpm > 0); }); if (base) near(l.baseGal, base, 1e-9); };
let m = L.apply(model, car, { hills, wind }); check(m, model.galTo(100)); assert.equal(JSON.stringify(model), before, 'the given model is left alone'); near(m.load.unknownMi, 20, 1e-6); assert.deepEqual([m.load.unknown.hills, Math.round(m.load.unknown.wind)], [0, 20]); assert.equal(m.load.midGal, m.load.highGal); assert.ok(m.load.parts.wind > 0 && m.load.parts.hills > 0 && m.load.parts.speed > 0); assert.equal(m.load.parts.trailer, 0); assert.equal(L.high(m), m);
near(L.apply(model, car, null).load.unknownMi, 100, 1e-6); assert.ok(L.apply(model, car, { hills: [{ from: 0, to: 100, grade: 9, known: false }] }).load.parts.hills === 0, 'an unknown hill isn’t used');
model._lim = { x: 1 }; assert.equal(L.apply(model, car, {})._lim, model._lim); delete model._lim;
const flat = [{ from: 0, to: 100, grade: 0, elevFt: 0, known: true }], calm = [{ from: 0, to: 100, headMph: 0, crossMph: 0, tempF: 59, known: true }];
// estimated from the empty mileage: trailer and weight show, high is 25% up; the driver's own: 10%, nothing charged to the trailer
const est = L.profile({ ...rig('pickup', 'camper', 12000, 5500, 130, 96), cityMpg: 26, hwyMpg: 36 }); m = L.apply(model, est, { hills: flat, wind: calm }); check(m); assert.ok(m.load.parts.trailer > 1 && m.load.parts.weight > 0); near(m.load.highGal / m.load.midGal, 1.25, 1e-9); near(m.load.lowGal / m.load.midGal, 0.75, 1e-9); near(L.high(m).galTo(100), m.load.highGal, 1e-6);
near(L.apply(model, est, { hills: flat }).load.highGal / m.load.midGal, 1.30, 1e-9, '5% more where the wind isn’t known');
const own = L.profile({ fuel: 'gas', rig: { ...est && rig('pickup', 'camper', 12000, 5500, 130, 96).rig, hwyMpg: 10, hwyMph: 65, mpgWeightLb: 12000 } }); m = L.apply(model, own, { hills: flat, wind: calm }); check(m); assert.equal(m.load.parts.trailer, 0); assert.equal(m.load.parts.weight, 0); near(m.load.highGal / m.load.midGal, 1.1, 1e-9);
{ const s = m.segs.find(x => x.from >= 10 && x.to <= 60.001); near(1 / s.gpm, 10, 1e-6, 'its own mpg at its own speed'); } assert.ok(own.notes.includes('cityEstimated'));
// nothing to do = the same model
for (const p of [L.profile({ off: true, fuel: 'gas', hwyMpg: 30 }), L.profile({ fuel: 'electric' }), L.profile({ fuel: 'hydrogen' }), L.profile({ fuel: 'gas' }), null]) assert.equal(L.apply(model, p, { hills, wind }), model); assert.equal(L.apply(null, car, {}), null);
assert.deepEqual(L.profile({ fuel: 'gas', hwyMpg: 20, rig: { towing: true } }).missing, ['vehicleClass', 'shape', 'weight', 'emptyWeight']); assert.deepEqual(L.profile({ fuel: 'gas' }).missing, ['hwyMpg']);
// Garage's own Rig.fuel, from a saved car
const Rig = W('rig.js'), saved = (combo, trailer, more) => { const t = { id: 'a', hooked: true, shape: 'camper', heightIn: 132, geometry: { leftFt: 4, symmetric: true, lengthFt: 28 }, ...trailer }; return { type: 'truck', info: { drw: 'yes', body: 'Pickup' }, tires: { towMode: true, trailers: [t], vehicleEmptyLb: 8200, rigs: { a: { weightLb: 20000, ...combo } }, ...more } }; };
const of = (c, o) => L.profile({ fuel: 'diesel', cityMpg: 14, hwyMpg: 18, rig: Rig.fuel(c), ...o });
let q = of(saved({ towMpg: 9.5, towMph: 65 })); assert.deepEqual([q.known, q.vehicleClass, q.shape, q.refMph, q.margin, q.here.lb, q.ref.lb], ['own', 'dually', 'camper', 65, 0.10, 20000, 20000], 'no weight at the time = the weight now'); assert.deepEqual(q.notes, ['cityEstimated']); check(L.apply(model, q, { hills, wind }));
q = of(saved({ towMpg: 9.5 })); assert.deepEqual([q.refMph, q.margin], [61, 0.15]); assert.ok(q.notes.includes('speedAssumed')); near(L.apply(model, q, { hills: flat, wind: calm }).load.highGal / L.apply(model, q, { hills: flat, wind: calm }).load.midGal, 1.15, 1e-9); assert.ok(L.ratio(q, { mph: 70 }) > L.ratio(of(saved({ towMpg: 9.5, towMph: 65 })), { mph: 70 }), 'no speed errs toward more fuel');
q = of(saved({ towMpg: 9.5, towMph: 65, towMpgWeightLb: 15000 })); assert.deepEqual([q.here.lb, q.ref.lb], [20000, 15000]); assert.ok(L.apply(model, q, { hills: flat, wind: calm }).load.parts.weight > 0);
q = of(saved({})); assert.deepEqual([q.known, q.margin, q.notes], ['estimate', 0.25, []]);
assert.deepEqual(of(saved({ weightLb: null, towMpg: 9.5, towMph: 65 })).missing, ['weight'], 'never the empty truck’s weight for a rig'); assert.deepEqual(of(saved({ towMpg: 9.5 }, { shape: null })).missing, ['shape']);
assert.deepEqual(of(saved({}, { heightIn: null }, { vehicleEmptyLb: null })).missing, ['emptyWeight', 'height']); assert.deepEqual(of(saved({}, { shape: 'open', heightIn: null })).notes, [], 'a low trailer needs no height');
assert.deepEqual(of(saved({ towMpg: 9.5, towMph: 65 }, { heightIn: null }, { vehicleEmptyLb: null })).notes, ['emptyWeightAssumed', 'heightAssumed', 'cityEstimated']); assert.deepEqual(of(saved({}, { geometry: null })).notes, ['widthAssumed']);
q = of({ type: 'car' }); assert.deepEqual([q.known, q.margin, q.vehicleClass, q.refMph], ['car', 0, 'car', 61]); assert.deepEqual(of({ largeVehicle: 'motorhome' }).missing, ['weight']); assert.equal(of({ largeVehicle: 'motorhome', tires: { rigs: { '': { weightLb: 22000 } } } }).here.lb, 22000);
for (const [k, c] of Object.entries(L.CONSTANTS)) assert.ok(c.v != null && c.grade && c.src && c.wrong, k + ' says where it comes from');
console.log('load-fuel: ok');
