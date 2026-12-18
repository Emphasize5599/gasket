// Owner (0.0.625): near the start or a destination the cheapest station wins even with the good-restroom preference
// on (you just used a restroom there, or soon will), within 20 mi by default; the top-up near the destination looks
// 20 mi out by default, and every older trip moves to 20 once.
const assert = require('assert'), fs = require('fs');
const R = require('../assets/web/restrooms.js');
const T = require('../assets/web/trip.js');

// ---- settings → planner options ----
assert.equal(R.NEAR_MI, 20);
assert.equal(R.nearMi({}), 20, 'default 20 mi');
assert.equal(R.nearMi({ restroomNearMi: 0 }), 0, '0 turns it off');
assert.equal(R.nearMi({ restroomNearMi: 7.5 }), 7.5);
let o = R.prefer({ restroomPrefer: true }, [0, 50, 283.5]);
assert.deepEqual(o.preferFreeAt, [0, 50, 283.5]); assert.equal(o.preferFreeMi, 20);
assert.equal(R.prefer({ restroomPrefer: true, restroomNearMi: 0 }, [0, 50]).preferFreeAt, undefined, 'off: no free zone');
assert.deepEqual(R.prefer({ restroomPrefer: false }, [0, 50]), {}, 'nothing without the preference');

// 0.0.626: a switch (restroomNear, on unless false) with the miles under it; 0.0.625's 0 reads as off
assert.equal(R.nearOn({}), true, 'on for existing users');
assert.equal(R.nearMi({ restroomNear: false, restroomNearMi: 30 }), 0, 'switch off');
assert.equal(R.nearField({ restroomNear: false, restroomNearMi: 30 }), 30, 'miles kept while off');
assert.equal(R.nearOn({ restroomNearMi: 0 }), false); assert.equal(R.nearField({ restroomNearMi: 0 }), 20);
{ const h = R.html({ restroomPrefer: true }, x => x, 'p'), at = k => h.indexOf(k);
  assert.ok(at('id="pPrefer"') < at('id="pChains"') && at('id="pChains"') < at('id="pNearOn"') && at('id="pNearOn"') < at('id="pNear"'), 'toggle, Brands, near switch, miles');
  assert.match(h, /Use the cheapest station near your start or destination/);
  assert.ok(!/id="pNearSwBox"[^>]*hidden|class="field rr-near-sw hidden"/.test(h), 'near switch shown with the preference on');
  const off = R.html({}, x => x, 'p');
  assert.match(off, /class="field rr-near-sw hidden"/, 'near switch hidden with the preference off');
  assert.match(R.html({ restroomPrefer: true, restroomNear: false }, x => x, 'p'), /class="nf rr-near hidden"/, 'miles hidden with the near switch off'); }
assert.match(fs.readFileSync('assets/web/plannedtrip.js', 'utf8'), /t\.restroomPrefer&&t\.restroomNear===false\?\['restroomNear'\]:\[\]/, 'turning it off replans a saved plan');

// ---- the planner ----
const line = []; for (let i = 0; i <= 500; i++) line.push({ lat: 35, lng: -92 + 5 * i / 500 });
const totalMi = 283.5, steps = [];
for (let k = 0; k < 10; k++) steps.push({ distanceMeters: totalMi / 10 * 1609.344, staticDuration: Math.round(totalMi / 10 / 65 * 3600) + 's' });
const m = T.buildRoute({ distanceMeters: totalMi * 1609.344, duration: '15700s', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] }, { city: 25, hwy: 35, comb: 29 });
const at = (mi, price, id, chain) => { const p = m.pointAt(mi); return { id, d: mi, detourMi: 0.1, detourMin: 0.2, price, lat: p.lat, lng: p.lng, chain: chain || '' }; };
const base = { model: m, capGal: 12, bufferGal: 30 / 29, arriveGal: 30 / 29, fillUp: false, stopPenalty: 1, timeValue: 0, stopMinutes: 8, startGal: 100 / 29 };
const plan = (trip, ends, cands, extra) => T.plan(Object.assign({}, base, R.prefer(trip, ends), { cands }, extra || {}));
const on = { restroomPrefer: true };

// just after leaving the start: the cheaper station 12 mi out beats Buc-ee's 18 mi out
const nearStart = [at(12, 3.10, 'cheap'), at(18, 3.40, 'bucees', 'bucees')];
assert.equal(plan(on, null, nearStart).stops[0].c.id, 'bucees', 'without the ends the brand wins (as before)');
assert.equal(plan(on, [0, totalMi], nearStart).stops[0].c.id, 'cheap', 'near where you left: cheapest');
assert.equal(plan({ restroomPrefer: true, restroomNearMi: 0 }, [0, totalMi], nearStart).stops[0].c.id, 'bucees', '0 mi: brand wins');
assert.equal(plan(on, [0, totalMi], nearStart, { objective: 'time' }).stops[0].c.id, 'cheap', 'time planning too');
// about to arrive at a destination at mile 50: stops at 40 / 45 are within 20 mi before it
const nearDest = [at(40, 3.10, 'cheap'), at(45, 3.40, 'bucees', 'bucees')];
assert.equal(plan(on, [0, totalMi], nearDest).stops[0].c.id, 'bucees', 'far from any end: brand wins');
assert.equal(plan(on, [0, 50, totalMi], nearDest).stops[0].c.id, 'cheap', 'about to arrive: cheapest');
// the edge: 21 mi out isn't near
assert.ok(T.preferFree({ preferFreeAt: [0], preferFreeMi: 20 }, { d: 20 }) && !T.preferFree({ preferFreeAt: [0], preferFreeMi: 20 }, { d: 21 }));

// ---- wiring (tripui / plannedtrip by source) ----
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8'), pt = fs.readFileSync('assets/web/plannedtrip.js', 'utf8'), rr = fs.readFileSync('assets/web/restrooms.js', 'utf8');
assert.match(ui, /Restrooms\.prefer\(S\.trip,restroomEnds\(opts\)\)/, 'plans pass the start and destination miles');
assert.match(ui, /function restroomEnds\(o\)\{[^\n]*Arrivals\.list/, 'ends are destinations (rests left out)');
assert.match(ui, /T\.preferFree\(result\.opts,c\)/, 'the stop card says why it picked by price');
assert.match(pt, /t\.restroomPrefer\?\['restroomNearMi'\]:\[\]/, 'changing the distance replans a saved plan (only with the preference on)');
assert.match(rr, /id="' \+ p \+ 'Near"/, 'the setting is in Parameters and Trip defaults');

// ---- the top-up distance: 20 by default, older trips move to 20 once ----
assert.match(ui, /topUpMi: 20, returnTrip/, 'new default');
const fn = ui.slice(ui.indexOf('function topUpDefault('), ui.indexOf('\n', ui.indexOf('function topUpDefault(')));
const topUpDefault = new Function(fn + ';return topUpDefault;')();
let t = { topUpMi: 1 }; assert.equal(topUpDefault(t), true); assert.equal(t.topUpMi, 20, 'an old trip at 1 mi moves to 20');
t = { topUpMi: 5 }; topUpDefault(t); assert.equal(t.topUpMi, 20, 'whatever it had');
t.topUpMi = 3; assert.equal(topUpDefault(t), false); assert.equal(t.topUpMi, 3, 'a distance you set afterwards stays');
assert.match(ui, /topUpDefault\(S\.trip\);/, 'settings migrate at start');
assert.match(ui, /result=restoredPlan&&restoredPlan\.result\|\|null;if\(topUpDefault\(S\.trip\)/, 'saved trips migrate when opened');
console.log('cheap near ends: restroom preference steps aside near the start and destinations; top-up 20 mi');
