// Plug-in hybrid trips (TODO 3, 0.0.647). The owner's rules: battery first down to its floor, then hybrid at csMpg;
// fuel stops on the gas tank alone, as if the battery were empty; range derated for highway speed, weather (the EV
// heater model) and blended cars; only destination / overnight charging (full after charge240h, else in proportion);
// gas + electricity + saved vs. gas only; a Hold-mode tip that never touches the plan.
const assert = require('assert/strict'), fs = require('fs');
const P = require('../assets/web/phevtrip.js'), T = require('../assets/web/trip.js'), AUX = require('../assets/web/auxload.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= (e || 1e-6), (m || '') + ' ' + a + ' vs ' + b);

// ---- the Garage contract, with fallbacks
assert.equal(P.cfg({ city: 30 }), null, 'no car.phev: a gas car, as before');
assert.equal(P.cfg({ phev: { evRangeMi: null, usableKwh: null, kwhPer100mi: 30 } }), null, 'no battery size at all: nothing to split');
let c = P.cfg({ phev: { evRangeMi: 42, kwhPer100mi: 35, usableKwh: null, blended: null, csMpg: 38, charge240h: null } });
near(c.usableKwh, 14.7, 1e-9, 'usable from range × kWh/mi'); near(c.charge240h, 14.7 / P.L2_KW, 1e-9, '240 V time from a typical plug'); assert.equal(c.assumed.charge240h, true);
c = P.cfg({ phev: { evRangeMi: 40, usableKwh: 16 } }); near(c.kwhPerMi, .4, 1e-9, 'kWh/mi from usable ÷ range');
c = P.cfg({ phev: { usableKwh: 16.5 } }); near(c.kwhPerMi, P.KWH_PER_MI, 1e-9); near(c.evRangeMi, 50, 1e-9);
assert.equal(P.startShare({}), 1, 'charged overnight by default'); assert.equal(P.startShare({ phevStart: 'empty' }), 0);
assert.equal(P.startShare({ phevStart: 'part', phevStartPct: 30 }), .3); assert.equal(P.startShare({ phevStart: 'part', phevStartPct: 130 }), 1);

// ---- derating
const car = { phev: { evRangeMi: 40, kwhPer100mi: 33, usableKwh: 13.2, csMpg: 40, charge240h: 2.5 } }, C = P.cfg(car);
near(P.range(C, 55, 20), 40, 1e-9, 'the label at 55 mph in mild weather');
assert.ok(P.range(C, 75, 20) < 32 && P.range(C, 75, 20) > 25, '75 mph: about 30 mi, not 40 (' + P.range(C, 75, 20) + ')');
assert.ok(P.range(C, 30, 20) > 40, 'city: more than the label');
const cold = P.range(C, 65, -10), mild = P.range(C, 65, 20);
assert.ok(cold < mild * .93 && P.range(C, 30, -10) < P.range(C, 30, 20) * .8, 'cold weather costs range (heater; more at city speeds): ' + cold + ' vs ' + mild);
near(P.auxPerMi(-10, 65, {}), (AUX.settled(-10, {}, 'mid') - AUX.settled(20, {}, 'mid')) / 65, 1e-12, 'the heater is AuxLoad, the EV model');
assert.ok(P.auxPerMi(-10, 65, { heatPump: true }) < P.auxPerMi(-10, 65, {}), 'a heat pump needs less');
assert.equal(P.auxPerMi(null, 65, {}), 0, 'no weather: no heater term');
near(P.range(P.cfg({ phev: Object.assign({}, car.phev, { blended: true }) }), 55, 20), 40 * P.BLENDED, 1e-9, 'blended: less battery-only range');
const wx = [{ mi: 0, hours: [[0, 5], [3600000, 9]] }, { mi: 100, hours: [[0, -3]] }];
assert.equal(P.tempAt(wx, 10, 3500000), 9); assert.equal(P.tempAt(wx, 90, 0), -3); assert.equal(P.tempAt([], 10, 0), null);
assert.equal(P.tempAt(wx, 10, 30 * 3600000), null, 'no forecast near that hour');

// ---- the split: battery first, then hybrid; refills only where you can plug in
const seg = (from, to, mph, mpg) => ({ from, to, mph, gpm: 1 / mpg });
let sp = P.split(C, { segs: [seg(0, 100, 55, 40)], stops: [], start: 1 });
near(sp.evMi, 40, 1e-9, 'battery first'); near(sp.gasMi, 60, 1e-9); near(sp.kwh, 13.2, 1e-9); near(sp.gasGal, 1.5, 1e-9, 'then hybrid at csMpg'); near(sp.onlyGal, 2.5, 1e-9);
sp = P.split(C, { segs: [seg(0, 100, 55, 40)], stops: [], start: 0 }); assert.equal(sp.evMi, 0); near(sp.gasGal, 2.5, 1e-9, 'empty: all hybrid');
sp = P.split(C, { segs: [seg(0, 100, 55, 40)], stops: [], start: .5 }); near(sp.evMi, 20, 1e-9);
// two days: 60 mi, a night at a destination, 60 mi
const two = (plug, stayH) => P.split(C, { segs: [seg(0, 60, 55, 40), seg(60, 120, 55, 40)], stops: [{ mi: 60, plug, stayH, label: 'Aunt' }], start: 1 });
sp = two(false, 10); near(sp.evMi, 40, 1e-9, 'no plug: the battery stays empty after day one'); assert.equal(sp.refills.length, 0);
sp = two(true, 10); near(sp.evMi, 80, 1e-9, 'a plug overnight: a full battery again'); near(sp.refills[0].kwh, 13.2, 1e-9); assert.equal(sp.refills[0].share, 1);
sp = two(true, 1); near(sp.refills[0].share, .4, 1e-9, 'a 1 h stay of 2.5 h: 40%'); near(sp.evMi, 40 + 16, 1e-9);
sp = two(true, null); assert.equal(sp.refills[0].assumed, true, 'unknown stay: counted as overnight'); near(sp.evMi, 80, 1e-9);
sp = P.split(C, { segs: [seg(0, 30, 55, 40), seg(30, 120, 55, 40)], stops: [{ mi: 30, plug: true, stayH: 10 }], start: 1 });
near(sp.refills[0].kwh, 13.2 * .75, 1e-9, 'a refill tops up only what was used'); near(sp.evMi, 70, 1e-9);
const chilly = P.split(C, { segs: [seg(0, 100, 65, 40)], stops: [], start: 1, temp: () => -10 });
assert.ok(chilly.evMi < 40 * .85 * .93, 'the trip\u2019s weather shortens the battery miles: ' + chilly.evMi);

// ---- cost split
sp = P.split(C, { segs: [seg(0, 100, 55, 40)], stops: [], start: 1 });
let cost = P.cost(sp, 3.2, .15);
near(cost.gas, 4.8, 1e-9); near(cost.electricity, 1.98, 1e-9); near(cost.gasOnly, 8, 1e-9); near(cost.saved, 8 - 4.8 - 1.98, 1e-9); near(cost.total, 6.78, 1e-9);
cost = P.cost(sp, 3.2, null); near(cost.electricity, 13.2 * .18, 1e-9, 'no rate at all: Garage\u2019s default 0.18');
// phev-savings (owner, RAV4 Prime trip: "saved vs. gas only" −$0.60): what the battery miles replaced, per mile, and
// the rate where electricity pays; the charge you leave with is billed at the home rate and said so
near(sp.startKwh, 13.2, 1e-9, 'the charge you leave with'); near(P.split(C, { segs: [seg(0, 100, 55, 40)], stops: [], start: .5 }).startKwh, 6.6, 1e-9);
cost = P.cost(sp, 3.2, .15);
near(cost.displaced, 3.2, 1e-9, '40 battery miles at 40 mpg: a gallon'); near(cost.elecPerMi, 1.98 / 40, 1e-9); near(cost.gasPerMi, 3.2 / 40, 1e-9); near(cost.breakEven, 3.2 / 13.2, 1e-9);
cost = P.cost(sp, 3.2, .3); near(cost.saved, 3.2 - 3.96, 1e-9, 'a dear rate: the battery costs more than the gas it saves'); assert.ok(cost.elecPerMi > cost.gasPerMi && cost.breakEven < .3);
assert.equal(P.cost(P.split(C, { segs: [seg(0, 100, 55, 40)], stops: [], start: 0 }), 3.2, .15).breakEven, null, 'no battery miles: no break-even');
// the owner's car: EPA 42 mi × 36 kWh/100 mi = 15.12 kWh, 38 mpg; a December highway day at $2.48/gal and $0.18/kWh
const rav = P.cfg({ phev: { evRangeMi: 42, kwhPer100mi: 36, usableKwh: null, blended: false, csMpg: 38, charge240h: null } });
const ravSp = P.split(rav, { segs: [seg(0, 362, 72, 35), seg(362, 724, 72, 35)], stops: [], start: 1, temp: () => -2 }), rc = P.cost(ravSp, 2.48, .18);
near(ravSp.kwh, 15.12, 1e-9, 'the whole charge is spent'); assert.ok(ravSp.evMi > 25 && ravSp.evMi < 36, 'about 30 battery miles: ' + ravSp.evMi);
near(rc.electricity, 2.72, .01, 'the owner\u2019s $2.72'); assert.ok(rc.saved < 0 && rc.breakEven > .12 && rc.breakEven < .16, JSON.stringify(rc));
// Garage stores usableKwh only when you type it: the battery comes from the EPA's range × kWh/100 mi
c = P.cfg({ phev: { evRangeMi: 42, kwhPer100mi: 35, usableKwh: null, blended: false, csMpg: 52, charge240h: 4.5 }, phevEpa: { usableKwh: 99 }, phevUser: { usableKwh: 99 } });
near(c.usableKwh, 14.7, 1e-9, 'derived, and only car.phev is read'); near(c.evRangeMi, 42, 1e-9); assert.equal(c.charge240h, 4.5);

// ---- Hold tip: highway battery miles, then city miles on gas at the end of the leg
// a car whose hybrid mode is thirstier in town (30 city / 38 highway): holding the battery for the city pays
const city = P.split(C, { segs: [seg(0, 80, 70, 38), seg(80, 100, 25, 30)], stops: [], start: 1 });
assert.equal(Math.round(city.legs[0].cityMi), 20); near(city.legs[0].cityGasMi, 20, 1e-9, 'the battery ran out on the highway');
let tips = P.holdTips(city, 4, .12);
assert.equal(tips.length, 1); near(tips[0].miles, 20, 1e-9);
const L = city.legs[0], expect = 20 * ((1 / 30 * 4 - L.cityKpm * .12) - (1 / 38 * 4 - L.hwyKpm * .12));
near(tips[0].save, expect, 1e-9, 'saving = swapped miles × (city gas − city electric) − (highway gas − highway electric)'); assert.ok(tips[0].save > .5);
assert.equal(P.holdTips(P.split(C, { segs: [seg(0, 80, 70, 36), seg(80, 100, 25, 45)], stops: [], start: 1 }), 4, .12).length, 0, 'a strong hybrid (45 city / 36 highway) does better on the battery on the highway: no tip');
assert.equal(P.holdTips(P.split(C, { segs: [seg(0, 100, 70, 36)], stops: [], start: 1 }), 4, .12).length, 0, 'no city stretch: no tip');
assert.equal(P.holdTips(P.split(C, { segs: [seg(0, 20, 70, 36), seg(20, 30, 25, 30)], stops: [], start: 1 }), 4, .12).length, 0, 'battery lasts into the city: no tip');
assert.equal(P.holdTips(P.split(C, { segs: [seg(0, 80, 70, 38), seg(80, 100, 25, 30)], stops: [], start: 0 }), 4, .12).length, 0, 'empty battery: nothing to hold');

// ---- fuel stops on the gas tank alone: the planner gets csMpg, and the battery never reaches it
const gm = P.gasModel({ city: 52, hwy: 48, comb: 50, adjustPct: 100 }, P.cfg({ phev: { usableKwh: 13, csMpg: 40 } }));
near(gm.comb, 40, 1e-9); near(gm.city / gm.hwy, 52 / 48, 1e-9, 'city/highway shape kept');
assert.equal(P.gasModel({ city: 52, hwy: 48, comb: 50 }, P.cfg({ phev: { usableKwh: 13 } })).comb, 50, 'no csMpg: unchanged');
const line = [], steps = [], miles = 600; for (let i = 0; i <= 200; i++) line.push({ lat: 35, lng: -100 + 8 * i / 200 });
for (let k = 0; k < 10; k++) steps.push({ distanceMeters: miles / 10 * 1609.344, staticDuration: Math.round(miles / 10 / 65 * 3600) + 's' });
const raw = { distanceMeters: miles * 1609.344, duration: Math.round(miles / 65 * 3600) + 's', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] };
const m = T.buildRoute(raw, gm); near(m.combGpm, 1 / 40, 1e-9, 'the route model burns gas at csMpg');
const cands = []; for (let d = 20; d < miles; d += 20) cands.push({ d, price: 3 + (d % 60 ? .2 : 0), detourMin: 1, station: { id: 's' + d, name: 'S' + d } });
const cap = 10, plan = T.plan({ model: m, cands, startGal: cap, capGal: cap, bufferGal: 20 * m.combGpm, arriveGal: 20 * m.combGpm, fillUp: false, stopPenalty: .5, detourPenalty: .5, timeValue: 0, stopMinutes: 3 });
assert.ok(plan.ok, 'plans'); let at = 0;
plan.stops.map((s) => s.c.d).concat([miles]).forEach((d) => { assert.ok((d - at) * m.combGpm <= cap - 20 * m.combGpm + 1e-6, 'every gap fits the gas tank alone: ' + at + '→' + d); at = d; });
const src = fs.readFileSync('assets/web/tripui.js', 'utf8'), mbo = src.slice(src.indexOf('function makeBaseOpts('), src.indexOf('async function waitRestLimits'));
assert.ok(mbo.length > 500 && !/phev|PHEV|PhevTrip/i.test(mbo), 'the fuel plan never sees the battery');
assert.match(src, /function carModel\(\) \{ var m=Garage\.carModel\(\);var pc=phevCfg\(\);if\(pc\)m=PhevTrip\.gasModel\(m,pc\);/);
assert.match(src, /'more than gas only'/, 'no bare negative saving on the card'); assert.match(src, /Electricity pays below /); assert.match(src, /kWh you leave with, charged at home before the trip/);
assert.match(src, /'costs ' \+ money2\(-phs\.c\.saved\) \+ ' more than gas only at '/, 'the share text says so too (it showed saves $0.00)');
assert.match(src, /phevCardHtml\(t\)/); assert.match(src, /'hereTraffic','homeKwhPrice'\]\.map/, 'a rate change refreshes the plan'); assert.match(src, /costEst\(\) \+ phevHtml\(ph\)/);
assert.match(fs.readFileSync('assets/web/tripprefs.js', 'utf8'), /'phevStart', 'phevStartPct', 'phevPlugs'/, 'saved per trip and in templates');
assert.match(fs.readFileSync('assets/web/index.html', 'utf8'), /auxload\.js"><\/script><script src="phevtrip\.js">/);
console.log('phev-trip: ok');
