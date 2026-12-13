// Good-restroom brand preference (restrooms.js): chain matching and the planner's preference.
const assert = require('assert');
const R = require('../assets/web/restrooms.js');
const T = require('../assets/web/trip.js');

// ---- chain names as Google Maps lists them ----
const named = {
  "Buc-ee's": 'bucees', 'Buc-ees': 'bucees', 'QuikTrip': 'quiktrip', 'QT 1234': 'quiktrip', 'Wawa': 'wawa', 'Sheetz': 'sheetz',
  'Kwik Trip #789': 'kwiktrip', 'Kwik Star': 'kwiktrip', 'Maverik': 'maverik', "Love's Travel Stop": 'loves', 'Loves': 'loves',
  "Love’s Travel Stop": 'loves', 'Pilot Travel Center': 'pilot', 'Pilot': 'pilot', 'Flying J Travel Center': 'pilot',
  'TA Travel Center': 'ta', 'TA Express': 'ta', 'Petro Stopping Center': 'ta'
};
Object.keys(named).forEach(n => assert.equal(R.chainOf(n), named[n], n));
// town names and other brands are not chains
['Exxon', 'Shell', 'Loves Park Shell', 'Pilot Point Mobil', 'Petro Mart', 'Taco Express Fuel', 'Wawasee Marathon', ''].forEach(n => assert.equal(R.chainOf(n), '', n));
// an independently named station with the chain's website
assert.equal(R.chainOf('Travel Center #12', 'https://www.loves.com/locations/12'), 'loves');
assert.equal(R.chainOf('Gas', 'https://example.com'), '');

// ---- trip settings → planner options ----
assert.deepEqual(R.prefer({}), {}, 'off by default');
let opts = R.prefer({ restroomPrefer: true });
assert.equal(Object.keys(opts.preferChains).length, R.CHAINS.length, 'every chain on by default (truck stops included)');
assert.ok(opts.preferChains.loves && opts.preferChains.pilot && opts.preferChains.ta);
opts = R.prefer({ restroomPrefer: true, restroomChains: { pilot: false } });
assert.ok(!opts.preferChains.pilot && opts.preferChains.bucees, 'unticked chains are left out');
const none = {}; R.CHAINS.forEach(c => { none[c.k] = false; });
assert.deepEqual(R.prefer({ restroomPrefer: true, restroomChains: none }), {}, 'nothing ticked = no preference');

// ---- the planner prefers a chain station, else takes the cheapest ----
const line = []; for (let i = 0; i <= 500; i++) line.push({ lat: 35, lng: -92 + 5 * i / 500 });
const totalMi = 283.5, steps = [];
for (let k = 0; k < 10; k++) steps.push({ distanceMeters: totalMi / 10 * 1609.344, staticDuration: Math.round(totalMi / 10 / 65 * 3600) + 's' });
const m = T.buildRoute({ distanceMeters: totalMi * 1609.344, duration: '15700s', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] }, { city: 25, hwy: 35, comb: 29 });
const at = (mi, price, id, chain) => { const p = m.pointAt(mi); return { id, d: mi, detourMi: 0.1, detourMin: 0.2, price, lat: p.lat, lng: p.lng, chain: chain || '' }; };
const base = { model: m, capGal: 12, bufferGal: 30 / 29, arriveGal: 30 / 29, fillUp: false, stopPenalty: 1, timeValue: 0, stopMinutes: 8, startGal: 100 / 29 };
const cands = [at(40, 3.10, 'cheap'), at(50, 3.40, 'bucees', 'bucees')];
assert.equal(T.plan(Object.assign({}, base, { cands })).stops[0].c.id, 'cheap', 'no preference: cheapest');
const pref = R.prefer({ restroomPrefer: true });
let p = T.plan(Object.assign({}, base, pref, { cands }));
assert.ok(p.ok); assert.equal(p.stops.length, 1); assert.equal(p.stops[0].c.id, 'bucees', 'preferred chain wins');
assert.ok(Math.abs(p.stops[0].c.price - 3.40) < 1e-9, 'the real price is kept, not the penalty');
// the chain station is out of reach: the cheapest one in reach is used
p = T.plan(Object.assign({}, base, pref, { cands: [at(40, 3.10, 'cheap'), at(60, 3.50, 'other'), at(200, 3.00, 'far', 'bucees')] }));
assert.ok(p.ok); assert.equal(p.stops[0].c.id, 'cheap', 'falls back to the cheapest');
// unticked chain counts as any other station
p = T.plan(Object.assign({}, base, R.prefer({ restroomPrefer: true, restroomChains: { bucees: false } }), { cands }));
assert.equal(p.stops[0].c.id, 'cheap');
// time objective prefers it too
p = T.plan(Object.assign({}, base, pref, { cands, objective: 'time' }));
assert.equal(p.stops[0].c.id, 'bucees', 'time planning prefers the chain');

console.log('restrooms: ok');
