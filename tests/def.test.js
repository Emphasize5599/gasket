// DEF used on a trip, what it costs, and by which mile a truck stop is needed (assets/web/def.js; docs/DEF.md).
const assert = require('node:assert/strict'), Def = require('../assets/web/def.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= (e || 1e-6), (m || '') + ' got ' + a + ', want ' + b);
// 20 mpg truck, 1000 mi = 50 gal of diesel; 3% = 1.5 gal of DEF; 5 gal tank
const base = { uses: true, useMode: 'pct', usePct: 3, tankGal: 5, levelPct: 100 };
const S = (x) => Object.assign({}, base, x), flat = (mpg) => (mi) => mi / mpg;
const run = (x) => Def.trip(Object.assign({ settings: base, totalMi: 1000, dieselTo: flat(20), stops: [], now: 1e12 }, x));
const pump = (mi, price, x) => Object.assign({ mi, name: 's' + mi, def: { pump: true, price: price == null ? null : price, at: 1e12 } }, x);

// nothing is assumed: every missing answer is named
assert.deepEqual(Def.trip({ settings: null }).missing, ['uses']);
assert.equal(Def.trip({ settings: { uses: false } }).reason, 'notUsed');
assert.deepEqual(run({ settings: { uses: true } }).missing, ['use', 'tankGal', 'levelPct']);
assert.deepEqual(run({ settings: S({ usePct: '' }) }).missing, ['use']);
assert.deepEqual(run({ settings: S({ usePct: 40 }) }).missing, ['use'], 'out of range is not an answer');
assert.deepEqual(run({ settings: S({ useMode: 'mpg', useMpg: 800 }) }).missing, ['dieselMpg']);
assert.equal(run({ totalMi: 0 }).reason, 'route');
assert.ok(run({ settings: S({ levelPct: 0 }) }).ok, 'an empty tank is an answer');

// used, and enough for the trip
{ const r = run({}); near(r.usedGal, 1.5); near(r.endGal, 3.5); near(r.endPct, 70); assert.equal(r.runsLow, false); assert.equal(r.low, null); assert.deepEqual(r.fills, []); assert.equal(r.needsTruckStop, false); assert.equal(r.cost, null); }

// towing: more diesel, more DEF, with either way of entering it
near(run({ dieselTo: flat(10) }).usedGal, 3);
{ const s = S({ useMode: 'mpg', useMpg: 20 / 0.03 }); near(run({ settings: s, dieselMpg: 20 }).usedGal, 1.5); near(run({ settings: s, dieselMpg: 20, dieselTo: flat(10) }).usedGal, 3, 1e-6, 'mpg of DEF follows the diesel too'); }

// runs low: 30% of 5 gal = 1.5, down to 10% (0.5) after 1.0 gal = 666.7 mi; empty at exactly the end
{ const r = run({ settings: S({ levelPct: 30 }), stops: [pump(200, 4), { mi: 400, def: { pump: false, jug: true, price: 3 } }, pump(600, 4.8), { mi: 650 }, pump(900, 3)] });
  assert.equal(r.runsLow, true); near(r.low.mi, 666.667, 0.01); assert.equal(r.low.emptyMi, null);
  assert.equal(r.fills.length, 1); const f = r.fills[0];
  assert.equal(f.stop, 2, 'the last planned pump before it gets low'); assert.deepEqual(f.sellers, [0, 2]); assert.deepEqual(f.unknown, [3], 'not known is not "no"');
  near(f.buyGal, 5 - (1.5 - 0.9)); near(f.cost, f.buyGal * 4.8); assert.equal(r.needsTruckStop, false);
  near(r.cost.total, 1.5 * 4.8); assert.equal(r.cost.basis, 'fills'); }

// no planned stop sells it: by which mile the planner has to add one. A jug isn't a pump.
{ const r = run({ settings: S({ levelPct: 30 }), stops: [{ mi: 300, def: { pump: false, jug: true, price: 3 } }, { mi: 500, def: { pump: null } }, pump(900, 4)] });
  assert.equal(r.needsTruckStop, true); assert.equal(r.fills[0].stop, null); assert.deepEqual(r.fills[0].unknown, [1]); near(r.fills[0].byMi, 666.667, 0.01); assert.equal(r.fills[0].fromMi, 0); assert.equal(r.cost, null, 'no price is made up for it'); }

// already below the refill level: before leaving
{ const r = run({ settings: S({ levelPct: 5 }) }); assert.equal(r.low.mi, 0); assert.equal(r.fills[0].byMi, 0); near(r.low.emptyMi, 166.667, 0.01); assert.equal(r.needsTruckStop, true); }
// ... or right at the start when the first stop is there
assert.equal(run({ settings: S({ levelPct: 10 }), stops: [pump(0, 4)] }).fills[0].stop, 0);

// long trip on a small tank: several fills, each reachable from the one before
{ const at = [500, 1000, 1500, 2000, 2500, 3000, 3500], r = run({ settings: S({ tankGal: 2.5 }), totalMi: 4000, dieselTo: flat(20), stops: at.map((m) => pump(m, 4)) });
  assert.ok(r.fills.length >= 2); let last = 0; r.fills.forEach((f) => { assert.ok(f.stop != null); assert.ok(at[f.stop] > last || !last); assert.ok((at[f.stop] - last) * 0.0015 <= 2.5 * 0.9 + 1e-6); last = at[f.stop]; });
  assert.ok((4000 - last) * 0.0015 <= 2.25 + 1e-6, 'ends above the refill level'); }
// one of the later fills has no planned pump
{ const r = run({ settings: S({ tankGal: 2.5 }), totalMi: 4000, stops: [pump(1400, 4)] }); assert.equal(r.fills[0].stop, 0); assert.equal(r.fills[1].stop, null); near(r.fills[1].byMi, 2900, 0.01); assert.equal(r.fills[1].fromMi, 1400); assert.equal(r.cost, null); }

// detours burn diesel, so DEF: half of a stop's detour before it, all of it after
{ const r = run({ stops: [pump(500, 4, { detourGal: 10 })] }); near(r.usedGal, 1.8); near(r.dieselGal, 60); }
// a pump whose detour can't be reached above the refill level isn't one of the choices
assert.equal(run({ settings: S({ levelPct: 30 }), stops: [pump(660, 4, { detourGal: 4 })] }).fills[0].stop, null);

// prices: only a published pump price, and not one older than allowed
{ const day = 864e5, old = { pump: true, price: 4, at: 1e12 - 2 * day };
  assert.equal(Def.pumpPrice(old, 1e12, day), null); assert.equal(Def.pumpPrice(old, 1e12, 3 * day), 4); assert.equal(Def.pumpPrice({ pump: true, price: 4 }, 1e12, day), null, 'no date = not recent');
  assert.equal(Def.pumpPrice({ pump: null, price: 4 }, 1e12), null); assert.equal(Def.pumpPrice({ pump: true, price: 0 }, 1e12), null); assert.equal(Def.pumpPrice({ pump: false, jug: true, price: 4 }, 1e12), null); }
{ const r = run({ stops: [pump(300, 4.9), pump(600, 4.5), pump(700)] }); near(r.cost.total, 1.5 * 4.5); assert.equal(r.cost.basis, 'planned'); }

// OpenStreetMap: pump and jugs are different tags; silence is not a no
assert.deepEqual(Def.fromOsm({ 'fuel:adblue': 'yes' }), { pump: true, jug: null });
assert.deepEqual(Def.fromOsm({ 'fuel:adblue:canister': 'yes', 'fuel:adblue': 'no' }), { pump: false, jug: true });
assert.deepEqual(Def.fromOsm(null), { pump: null, jug: null });
// likely: a big chain AND a truck sign; the brand alone, small stores and other brands aren't
for (const [name, chain, want, truck] of [['Pilot Travel Center', 'pilot', true], ["Love's Travel Stop", 'loves', true], ['Petro Stopping Center', 'ta', true], ['Flying J Travel Plaza', 'pilot', true], ['Pilot', 'pilot', false], ["Love's", 'loves', false], ['Pilot', 'pilot', true, true],
  ["Love's Country Store", 'loves', false], ['TA Express Travel Center', 'ta', false], ['TA Express', 'ta', true, true], ["Joe's Truck Stop", '', false], ["Joe's Truck Stop", '', false, true], ["Buc-ee's Travel Center", 'bucees', false]]) assert.equal(Def.likely({ name, chain, truck }), want, name + ' ' + !!truck);
{ const low = S({ levelPct: 30 }), L = (mi, x) => Object.assign({ mi, name: 'l' + mi, def: { pump: null, likely: true } }, x), first = (stops, nearby) => run({ settings: low, stops, nearby }).fills[0];   // gets low at mile 667
  let f = first([L(200), L(400), L(600)]); assert.equal(f.stop, 1, 'one with another likely one after it'); assert.deepEqual(f.spare, { stop: 2 }); assert.equal(f.likely, true);
  f = first([L(200), L(600)], [L(640)]); assert.equal(f.stop, 1); assert.deepEqual(f.spare, { near: 0 }, 'a truck stop on the way is something to fall back on');
  f = first([L(600), L(800)]); assert.equal(f.stop, 0); assert.equal(f.spare, null, 'the next one is after it gets low');
  f = first([L(600)], [L(600.3)]); assert.equal(f.spare, null, 'the same place listed twice is no spare');
  f = first([pump(100), L(400), L(600)]); assert.equal(f.stop, 0, 'a listed pump goes first, though it is earlier'); assert.equal(f.likely, false);
  f = first([L(600)], [pump(300)]); assert.equal(f.stop, null); assert.equal(f.near, 0, 'and before a likely one on its own');
  f = first([L(400, { def: { pump: false, likely: true } }), { mi: 500 }]); assert.equal(f.stop, null, 'tagged no, and unknown elsewhere, never count'); assert.equal(f.near, null);
  const r = run({ settings: low, stops: [{ mi: 500 }], nearby: [L(300), L(450), L(900)] }); assert.equal(r.fills[0].near, 0); assert.deepEqual(r.fills[0].spare, { near: 1 }); assert.equal(r.needsTruckStop, false); near(r.usedGal, 1.5); assert.equal(r.cost, null); }
console.log('def: ok');
