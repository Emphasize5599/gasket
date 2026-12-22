// Truck drive times from posted limits, and hills cleaned of impossible grades (truckdrive.js).
const assert = require('assert'), path = require('path'), D = require(path.join(__dirname, '../assets/web/truckdrive.js')), MI = 1609.344, near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b);
const p = (from, to, o) => ({ from: from * MI, to: to * MI, limit: null, cls: 'primary', use: 'road', density: 0, delay: 0, ...o });
let t = D.time([p(0, 60, { limit: 75, cls: 'motorway' })]); near(t.minutes, 60 * 60 / 65, 0.01, 'the rig’s own top speed'); assert.equal(D.time([p(0, 60, { limit: 75 })], { topMph: 75 }).minutes, 48);
near(D.time([p(0, 45, { limit: 45 })]).minutes, 60, 0.01, 'a 45 mph highway takes 45 mph, not the router’s 60'); near(D.time([p(0, 45, { limit: 45, delay: 120 })]).minutes, 62, 0.01, 'turn delay');
assert.ok(D.time([p(0, 3, { limit: 30, density: 12 })]).minutes > 6.5, 'town streets are slower than their limit');
t = D.time([p(0, 10, { limit: 55 }), p(10, 20)], { stateAt: () => 'AR' }); near(t.knownMi, 10, 1e-6); near(t.estimatedMi, 10, 1e-6); assert.deepEqual(t.segs.map(s => [s.mph, s.known]), [[55, true], [50, false]]);
assert.equal(D.usual(p(0, 1, { cls: 'motorway' }), 'AR'), 70); assert.equal(D.usual(p(0, 1, { cls: 'motorway' }), 'PA'), 65); assert.ok(D.usual(p(0, 1, { density: 14 }), 'AR') < D.usual(p(0, 1), 'AR')); assert.ok(D.usual(p(0, 1), 'ON') > 0, 'outside the list'); assert.ok(D.usual(p(0, 1, { cls: 'service_other' }), null) > 0); assert.equal(D.time(null), null);
// hills: heights in meters every 50 m
const H = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i * 50)), pc = cls => [{ from: 0, to: 1e6, cls, use: 'road' }];
let h = D.hills(H(200, d => 100 + d * 0.05), 50, 10000, pc('trunk')); near(h.maxUp, 5, 0.1, 'a real 5% hill stays'); near(h.climbFt, 500 / 0.3048, 20); assert.equal(h.fixedMi, 0); assert.equal(h.dropFt, 0);
h = D.hills(H(200, d => 100 + (d >= 5000 && d < 5200 ? 40 : 0)), 50, 10000, pc('trunk')); assert.ok(h.rawMax > 50); assert.ok(h.maxUp <= 9.1 && h.maxDown <= 9.1, h.maxUp + '/' + h.maxDown); assert.ok(h.fixedMi > 0);
h = D.hills(H(200, d => 100 + (d > 4800 && d < 5200 ? -60 : 0)), 50, 10000, [{ from: 0, to: 4750, cls: 'motorway', use: 'road' }, { from: 4750, to: 5250, cls: 'motorway', use: 'road', bridge: true }, { from: 5250, to: 1e5, cls: 'motorway', use: 'road' }]); assert.ok(h.maxUp < 0.5 && h.climbFt < 10, 'a bridge crosses the valley level');
h = D.hills(H(400, d => 100 + 2 * Math.sin(d * 1.7)), 50, 20000, pc('trunk')); assert.ok(h.climbFt < 150, 'noise isn’t climbing: ' + h.climbFt);
for (const cls of ['motorway', 'primary', 'residential']) { let s = 7, z = 300; const r = () => (s = s * 16807 % 2147483647) / 2147483647; h = D.hills(H(600, () => (z += (r() - 0.5) * 30)), 50, 30000, pc(cls)); assert.ok(Math.max(h.maxUp, h.maxDown) <= { motorway: 7, primary: 11, residential: 18 }[cls] + 0.6, cls + ' ' + h.maxUp + ' ' + h.maxDown); }
near(D.hills(H(200, d => (100 + d * 0.05) / 0.3048), 50, 10000, pc('trunk'), true).maxUp, 5, 0.1, 'in feet'); assert.equal(D.hills(null, 50, 100), null);
h = D.hills(H(100, d => d === 2000 ? null : 100), 50, 5000); assert.equal(h.maxUp, 0); assert.ok(h.points.every((q, i) => !i || q.mi > h.points[i - 1].mi));
console.log('truck-drive: ok');
