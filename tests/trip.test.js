const T = require('../assets/web/trip.js');
const assert = require('assert');

// ---- link parsing (data= counts below are exact, as Google writes them) ----
// two stops, coordinates per stop, driving
let r = T.parseMapsUrl('https://www.google.com/maps/dir/North+Little+Rock,+AR/Memphis,+TN/@35.1,-91.0,8z/data=!3m1!4b1!4m14!4m13!1m5!1m1!1s0x87d3:0x1!2m2!1d-92.2671!2d34.7695!1m5!1m1!1s0x87d5:0x2!2m2!1d-90.0490!2d35.1495!3e0');
assert.equal(r.stops.length, 2); assert.equal(r.stops[0].address, 'North Little Rock, AR'); assert.equal(r.stops[0].lat, 34.7695); assert.equal(r.stops[1].lng, -90.049);
assert.equal(r.mode, 'drive'); assert.equal(r.avoidDetected, false); assert.equal(r.routeIndex, undefined);
// same street name in two towns: each stop keeps ITS OWN coordinates and full address
r = T.parseMapsUrl('https://www.google.com/maps/dir/100+Main+St,+North+Little+Rock,+AR+72114/100+Main+St,+Conway,+AR+72032/@34.9,-92.3,10z/data=!4m14!4m13!1m5!1m1!1s0xA:0xB!2m2!1d-92.2680!2d34.7699!1m5!1m1!1s0xC:0xD!2m2!1d-92.4421!2d35.0887!3e0');
assert.equal(r.stops[0].address, '100 Main St, North Little Rock, AR 72114'); assert.equal(r.stops[1].address, '100 Main St, Conway, AR 72032');
assert.equal(r.stops[0].lat, 34.7699); assert.equal(r.stops[1].lat, 35.0887);
assert.equal(r.stops[0].short, '100 Main St, North Little Rock'); assert.equal(r.stops[1].short, '100 Main St, Conway');
// your location -> place (empty block for the current location) with avoid tolls and the 2nd route picked (!5i1)
r = T.parseMapsUrl('https://www.google.com/maps/dir//Hot+Springs,+AR/data=!4m14!4m13!1m0!1m5!1m1!1s0x1!2m2!1d-93.05!2d34.50!2m3!1b0!2b1!3b0!3e0!5i1');
assert.equal(r.stops[0].current, true); assert.equal(r.stops[0].lat, undefined); assert.equal(r.stops[1].lat, 34.5);
assert.equal(r.avoid.tolls, true); assert.equal(r.avoid.highways, false); assert.equal(r.routeIndex, 1);
assert.equal(T.parseMapsUrl('https://www.google.com/maps/dir//Hot+Springs,+AR/data=!4m13!4m12!1m0!1m5!1m1!1s0x1!2m2!1d-93.05!2d34.50!2m3!1b0!2b1!3b0!3e0!5i2').routeIndex, 2, 'route number just outside the stops element');
// three stops where only some blocks carry coordinates: coordinates go to the right stops, by position
r = T.parseMapsUrl('https://www.google.com/maps/dir/34.7695,-92.2671/Little+Rock,+AR/Hot+Springs,+AR/data=!4m11!4m10!1m0!1m0!1m5!1m1!1s0x1!2m2!1d-93.05!2d34.50!3e0');
assert.equal(r.stops[0].lat, 34.7695); assert.equal(r.stops[1].lat, undefined, 'no coordinates for Little Rock -> not guessed'); assert.equal(r.stops[2].lat, 34.5);
// the real phone share link from Oct 5 (maps.app.goo.gl/ReAlTrIp42): street-only names, coordinates as !8m2!3d!4d
r = T.parseMapsUrl('https://www.google.com/maps/dir/500+Woodlane+St/210+Capitol+Ave/data=!4m14!4m13!1m5!1m4!1s0x5:0x6!8m2!3d34.7464809!4d-92.2895948!1m5!1m4!1s0x7:0x8!8m2!3d41.7640350!4d-72.6823870!3e0?utm_source=mstt_0&skid=test');
assert.equal(r.stops[0].address, '500 Woodlane St'); assert.equal(r.stops[0].lat, 34.7464809); assert.equal(r.stops[0].lng, -92.2895948);
assert.equal(r.stops[1].lat, 41.7640350); assert.equal(r.stops[1].lng, -72.6823870); assert.equal(r.mode, 'drive');
// exporting a street-only stop uses its exact spot, never the bare street name
assert.ok(/origin=34\.746481%2C-92\.289595/.test(T.exportUrl(r, [], { legEnds: [1300] }).url), T.exportUrl(r, [], { legEnds: [1300] }).url);
// garbage data: nothing is guessed
r = T.parseMapsUrl('https://www.google.com/maps/dir/A+St,+X/B+St,+Y/data=!zz!1d1!2d2');
assert.equal(r.stops[0].lat, undefined);
r = T.parseMapsUrl('https://www.google.com/maps/dir/?api=1&origin=North%20Little%20Rock%2C%20AR&destination=Dallas%2C%20TX&waypoints=Texarkana%2C%20TX&avoid=tolls');
assert.equal(r.stops.length, 3); assert.equal(r.avoid.tolls, true);
assert.equal(T.parseMapsUrl('https://www.google.com/maps/place/Walmart'), null);
assert.equal(T.extractUrl('Directions from North Little Rock to Memphis\nhttps://maps.app.goo.gl/AbC123xyz'), 'https://maps.app.goo.gl/AbC123xyz');
assert.ok(T.isShortLink('https://maps.app.goo.gl/AbC123xyz'));
// ---- polyline ----
const pts = [{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }, { lat: 43.252, lng: -126.453 }];
assert.equal(T.encodePolyline(pts), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
assert.deepEqual(T.decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), pts);

// ---- synthetic trip: due east along lat 35, ~283 road miles, all highway ----
const line = []; for (let i = 0; i <= 500; i++) line.push({ lat: 35, lng: -92 + 5 * i / 500 });
const totalMi = 283.5;
const steps = [];
for (let k = 0; k < 10; k++) steps.push({ distanceMeters: totalMi / 10 * 1609.344, staticDuration: Math.round(totalMi / 10 / 65 * 3600) + 's' });
const route = { distanceMeters: totalMi * 1609.344, duration: '15700s', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] };
const car = { city: 25, hwy: 35, comb: 29 };
const m = T.buildRoute(route, car);
assert.ok(Math.abs(m.totalMi - totalMi) < 0.01);
assert.ok(Math.abs(m.galTo(totalMi) - totalMi / 35) < 0.01, 'highway gpm used at 65 mph');
const pr = T.project(m, { lat: 35.02, lng: -91 });
assert.ok(Math.abs(pr.along - totalMi / 5) < 1 && Math.abs(pr.offset - 1.38) < 0.05, JSON.stringify(pr));
assert.equal(T.chunks(m, 100).length, 3);

const at = (mi, price, det, id) => { const p = m.pointAt(mi); return { id, d: mi, detourMi: det, detourMin: det * 2, price, lat: p.lat, lng: p.lng }; };
const base = { model: m, capGal: 12, bufferGal: 30 / 29, arriveGal: 30 / 29, fillUp: false, stopPenalty: 1, timeValue: 0, stopMinutes: 8 };

// 1) start with 100 mi of range: one stop is needed; the cheap one 2 mi off the road wins over the on-road pricey one
let o = Object.assign({}, base, { startGal: 100 / 29, cands: [at(40, 3.30, 0.1, 'onroad'), at(45, 2.90, 2, 'cheap'), at(150, 3.40, 0.1, 'late')] });
let p = T.plan(o);
assert.ok(p.ok); assert.equal(p.stops.length, 1); assert.equal(p.stops[0].c.id, 'cheap');
assert.ok(p.savings > 0, 'beats the convenient plan');
assert.equal(p.easy.stops[0].c.id, 'onroad');
assert.ok(p.arriveMi >= 30 - 0.5);

// 2) a big detour for a tiny saving is not worth it
o = Object.assign({}, base, { startGal: 100 / 29, cands: [at(40, 3.30, 0.1, 'onroad'), at(45, 3.28, 9, 'far')] });
p = T.plan(o);
assert.equal(p.stops[0].c.id, 'onroad');

// 3) enough gas to finish: no stop unless it pays for itself
o = Object.assign({}, base, { startGal: 11, cands: [at(100, 3.30, 0.2, 'meh')], refPrice: 3.30 });
p = T.plan(o);
assert.equal(p.stops.length, 0); assert.ok(p.noStopGal > base.arriveGal);

// 4) unreachable gap -> not ok, and says how far you get
o = Object.assign({}, base, { capGal: 5, startGal: 60 / 29, cands: [at(20, 3, 0.1, 'a')] }); // full 5 gal ~175 mi can't cover mile 20 -> 283
p = T.plan(o);
assert.equal(p.ok, false); assert.equal(p.reachMi, 20);

// 5) never arrives anywhere under the buffer, and buys no more than the tank holds
o = Object.assign({}, base, { startGal: 50 / 29, cands: [10, 60, 110, 160, 210, 260].map((mi, i) => at(mi, 3 + (i % 2) * 0.2, 0.3, 's' + i)) });
p = T.plan(o);
assert.ok(p.ok);
p.stops.forEach(s => { assert.ok(s.arriveGal >= base.bufferGal - 0.1, 'buffer kept'); assert.ok(s.departGal <= 12 + 1e-9); });
// fill-up mode always departs full
p = T.plan(Object.assign({}, o, { fillUp: true }));
p.stops.forEach(s => assert.ok(Math.abs(s.departGal - 12) < 1e-9));

// 6) already under the buffer at the start: still finds the nearest stop
o = Object.assign({}, base, { startGal: 15 / 29, cands: [at(8, 3.5, 0.2, 'near'), at(60, 2.9, 0.2, 'far')] });
p = T.plan(o);
assert.ok(p.ok); assert.equal(p.stops[0].c.id, 'near');

// 7) "arrive with the most gas": you must stop, and the last stop fills the tank; closeness to the end is rewarded
o = Object.assign({}, base, { startGal: 11, lastFull: true, refPrice: 3.30, cands: [at(100, 3.10, 0.2, 'early'), at(250, 3.20, 0.2, 'late'), at(275, 3.60, 0.1, 'pricey')] });
p = T.plan(o);
assert.ok(p.ok); const lastStop = p.stops[p.stops.length - 1];
assert.ok(Math.abs(lastStop.departGal - 12) < 1e-9, 'last stop fills up');
assert.equal(lastStop.c.id, 'late', 'cheap-ish and close to the end beats cheap-but-early and close-but-pricey');
assert.ok(p.arriveGal > 10.9, 'arrives nearly full: ' + p.arriveGal);
// without the option no stop is made
assert.equal(T.plan(Object.assign({}, o, { lastFull: false })).stops.length, 0);

// 7b) the final fill-up doesn't need to clear the "must save $X" bar: late & cheapest wins even when it's a thin call
o = Object.assign({}, base, { startGal: 6, lastFull: true, stopPenalty: 0.25, refPrice: 3.10, cands: [at(120, 2.93, 0.2, 'mid'), at(260, 2.92, 0.3, 'lateCheap')] });
p = T.plan(o);
assert.equal(p.stops[p.stops.length - 1].c.id, 'lateCheap');

// 7c) 0.0.616: most gas at each destination along the way (fullLegsAt): the last stop before a destination at 150 mi
// fills the tank, and no hop skips past that destination; the final destination needs nothing (lastFull off).
const legRun = (extra) => T.plan(Object.assign({}, base, { startGal: 11, refPrice: 2.90, cands: [at(100, 3.10, 0.2, 'early'), at(140, 3.30, 0.2, 'pre'), at(200, 3.40, 0.2, 'post'), at(270, 3.20, 0.2, 'late')] }, extra));
assert.equal(legRun({}).stops.length, 0, 'no stop needed without the option');
p = legRun({ fullLegsAt: [150] });
assert.ok(p.ok);
{ const before = p.stops.filter(s => s.c.d < 150), lastBefore = before[before.length - 1];
  assert.ok(lastBefore, 'a stop before the destination at 150 mi: ' + JSON.stringify(p.stops.map(s => s.c.id)));
  assert.ok(Math.abs(lastBefore.departGal - 12) < 1e-9, 'it fills the tank: ' + lastBefore.departGal);
  assert.ok(!p.stops.some(s => s.c.d > 150), 'nothing needed after it'); }
// both: each destination and the final one
p = legRun({ fullLegsAt: [150], lastFull: true });
assert.ok(Math.abs(p.stops.filter(s => s.c.d < 150).pop().departGal - 12) < 1e-9);
assert.ok(Math.abs(p.stops[p.stops.length - 1].departGal - 12) < 1e-9 && p.stops[p.stops.length - 1].c.d > 150, 'and the last stop of the trip fills up');
// a destination with no station before it (since the start) asks for no stop there
p = T.plan(Object.assign({}, base, { startGal: 11, refPrice: 2.90, fullLegsAt: [60], cands: [at(200, 3.00, 0.2, 'post')] }));
assert.ok(p.ok); assert.equal(p.stops.length, 0);
// the Club CITGO planner (optimizeRewards) honours it too
{ const club = (c) => Object.assign(c, { citgo: { bit: 1, cap: 30, ordinary: 0.03, extra: 0.1, price: c.price, period: '2026-12', kind: 'tuesday', normal: { steps: [] }, bonus: { steps: [] }, none: { steps: [] } } });
  p = T.plan(Object.assign({}, base, { startGal: 11, refPrice: 3.30, fullLegsAt: [150], cands: [club(at(100, 3.10, 0.2, 'early')), at(140, 3.30, 0.2, 'pre'), at(200, 3.00, 0.2, 'post')] }));
  assert.ok(p.ok);
  const lastBefore = p.stops.filter(s => s.c.d < 150).pop();
  assert.ok(lastBefore && Math.abs(lastBefore.departGal - 12) < 1e-9, 'rewards planner fills before the destination: ' + JSON.stringify(p.stops.map(s => [s.c.id, s.departGal]))); }

// 8) top-ups near the destination
o = Object.assign({}, base, { startGal: 11, lastFull: true, refPrice: 3.30, cands: [at(100, 3.10, 0.2, 'early'), at(250, 3.20, 0.2, 'late'), at(275, 3.60, 0.1, 'pricey')] });
p = T.plan(o);
const tops = T.topUps(o, p, 10);
assert.equal(tops.length, 1); assert.equal(tops[0].c.id, 'pricey');
assert.ok(Math.abs(tops[0].toDestMi - (283.5 - 275 + 0.05)) < 0.01);
assert.ok(tops[0].buyGal > 0.5 && tops[0].buyGal < 1, 'tops up what it burned since the last stop: ' + tops[0].buyGal);
assert.ok(Math.abs(tops[0].endGal - (12 - (8.5 / 35 + 0.05 * m.cityGpm))) < 0.01);
assert.ok(Math.abs(tops[0].extraPerGal - 0.40) < 1e-9);
assert.equal(T.topUps(o, p, 5).length, 0);
assert.equal(T.topUps(o, p, 8.6).length, 1);   // tenths matter

// 9) trip cost accounting (average cost of the gas you burn)
const acc = T.account(10, 3.00, [{ stops: [{ arriveGal: 4, buyGal: 8, price: 2.50 }], arriveGal: 6 }]);
assert.ok(Math.abs(acc.legs[0].cost - 34) < 1e-9, acc.legs[0].cost); assert.equal(acc.legs[0].spend, 20);
assert.ok(Math.abs(acc.endValue - 16) < 1e-9); assert.equal(acc.endGal, 6);
const acc2 = T.account(10, 3.00, [{ stops: [{ arriveGal: 4, buyGal: 8, price: 2.50 }], arriveGal: 6 }, { stops: [], arriveGal: 2 }]);
assert.ok(Math.abs(acc2.legs[1].cost - 4 * 32 / 12) < 1e-9);

// 10) the drive back on the same roads
const rm = T.reverseModel(m);
assert.ok(Math.abs(rm.galTo(rm.totalMi) - m.galTo(m.totalMi)) < 1e-9);
assert.ok(Math.abs(rm.galTo(50) - (m.galTo(m.totalMi) - m.galTo(m.totalMi - 50))) < 1e-9);
assert.ok(Math.abs(rm.pointAt(0).lng - m.pointAt(m.totalMi).lng) < 1e-9);
const back = T.mirror([at(40, 3, 0.1, 'x')], m.totalMi);
assert.ok(Math.abs(back[0].d - (283.5 - 40)) < 1e-9);

// 11) "save at least $X for up to Y extra minutes"
o = Object.assign({}, base, { startGal: 100 / 29, stopPenalty: 1, detourPenalty: 1,
  cands: [at(40, 3.30, 0.1, 'onroad'), Object.assign(at(42, 3.24, 1.2, 'offroad'), { detourMin: 3 })] });
assert.equal(T.plan(o).stops[0].c.id, 'onroad', '6c/gal on ~9 gal (~$0.55) does not clear $1');
assert.equal(T.plan(Object.assign({}, o, { stopPenalty: 0.25, detourPenalty: 0.25 })).stops[0].c.id, 'offroad', 'clears $0.25');
let far = T.plan(Object.assign({}, o, { stopPenalty: 0, detourPenalty: 0, maxDetourMin: 2 }));
assert.equal(far.stops[0].c.id, 'onroad'); assert.equal(far.tooFar, 1, 'over the minute limit -> not considered');

// 12) why the pricier station was picked
o = Object.assign({}, base, { startGal: 100 / 29, stopPenalty: 1, detourPenalty: 1,
  cands: [at(40, 3.30, 0.1, 'onroad'), Object.assign(at(42, 3.24, 1.2, 'offroad'), { detourMin: 3, station: { name: 'Murphy USA' } })] });
p = T.plan(o);
assert.equal(p.stops[0].c.id, 'onroad');
assert.ok(/Murphy USA \(2 mi later\) is 6¢\/gal cheaper, but it's 1\.2 mi off the route, and leaving the route has to save at least \$1\.00/.test(p.stops[0].why), p.stops[0].why);
// detour costs more than it saves
o = Object.assign({}, base, { startGal: 100 / 29, stopPenalty: 0, detourPenalty: 0,
  cands: [at(40, 3.30, 0.1, 'onroad'), Object.assign(at(41, 3.29, 6, 'far'), { detourMin: 15, station: { name: 'Exxon' } })] });
p = T.plan(o);
assert.ok(/burns about \$0\.\d\d of gas, more than the \$0\.\d\d it would save/.test(p.stops[0].why), p.stops[0].why);
// over the minute limit
p = T.plan(Object.assign({}, o, { maxDetourMin: 10 }));
assert.ok(/15 min out of the way — over your 10-minute limit/.test(p.stops[0].why), p.stops[0].why);
// can't reach the cheaper one above the buffer
o = Object.assign({}, base, { startGal: 50 / 29, stopPenalty: 1, cands: [at(12, 3.40, 0.1, 'near'), Object.assign(at(26, 3.35, 0.1, 'beyond'), { station: { name: 'CITGO' } })] });
p = T.plan(o);
assert.equal(p.stops[0].c.id, 'near');
assert.ok(/less than your 30-mile buffer/.test(p.stops[0].why), p.stops[0].why);
// a cheaper station far from the stop (not the same cluster) -> no explanation needed
o = Object.assign({}, base, { startGal: 100 / 29, stopPenalty: 1, detourPenalty: 1,
  cands: [at(40, 3.30, 0.1, 'onroad'), Object.assign(at(5, 2.90, 0.1, 'early'), { station: { name: 'CITGO' } }), Object.assign(at(42, 3.24, 1.2, 'offroad'), { detourMin: 3, station: { name: 'Murphy USA' } })] });
p = T.plan(o);
assert.ok(!/CITGO/.test(p.stops.map(s => s.why).join(' ')), 'station 35 mi away is not in the cluster: ' + p.stops.map(s => s.why).join(' | '));
// cheapest station chosen -> no explanation
o = Object.assign({}, base, { startGal: 100 / 29, cands: [at(40, 3.10, 0.1, 'best'), at(45, 3.30, 0.1, 'worse')] });
assert.equal(T.plan(o).stops[0].why, null);

// ---- buffer slider: re-plan at other buffers, mark where a lower buffer saves money ----
{
  const ob = Object.assign({}, base, { startGal: 60 / 29, stopPenalty: 0.5, detourPenalty: 0.5,
    cands: [at(20, 3.40, 0.1, 'early'), at(45, 2.90, 0.1, 'cheap'), at(80, 3.20, 0.1, 'late')] });
  const ref = T.plan(Object.assign({}, ob, { bufferGal: 30 / 29, arriveGal: 30 / 29 })).refPrice;
  const sw = T.bufferSweep(ob, [5, 10, 15, 20, 25, 30, 35, 40], ref);
  const row = (mi) => sw.find(x => x.mi === mi);
  // 60 combined-mpg miles is ~72 highway miles: the $2.90 station at mile 45 needs a buffer of 20 or less
  assert.equal(row(20).plan.stops[0].c.id, 'cheap', JSON.stringify(row(20).plan.stops.map(s => s.c.id)));
  assert.notEqual(row(30).plan.stops[0].c.id, 'cheap');
  assert.ok(row(20).mark && !row(25).mark && !row(15).mark, 'mark at 20 mi only: ' + sw.map(x => x.mi + ':' + (x.net && x.net.toFixed(2)) + (x.mark ? '*' : '')).join(' '));
  assert.ok(row(20).net < row(30).net - 0.4, 'lower buffer saves money');
  console.log('  buffer sweep:', sw.map(x => x.mi + ':' + (x.net == null ? '-' : x.net.toFixed(2)) + (x.mark ? '*' : '')).join(' '));
}

// ---- export: full addresses, place IDs when every stop has one ----
const rt = { stops: [{ current: true, label: 'Your location' }, { address: '100 Main St, Conway, AR 72032' }, { address: 'Dallas, TX', lat: 32.77, lng: -96.79 }] };
const fake = { legEnds: [50, 283] };
const stA = { d: 120, lat: 35.1, lng: -91.2, station: { id: 'ChIJexxon', address: '12 Hwy 67, Malvern, AR 72104, USA' } };
const stB = { d: 20, lat: 35.0, lng: -91.9, station: { id: 'mu-501', address: '96 Hwy 67, Malvern, AR 72104' } };
let ex = T.exportUrl(rt, [{ c: stA }, { c: stB }], fake);
assert.ok(!/origin=/.test(ex.url));
assert.ok(/waypoints=96%20Hwy%2067%2C%20Malvern%2C%20AR%2072104%7C100%20Main%20St%2C%20Conway%2C%20AR%2072032%7C12%20Hwy%2067/.test(ex.url), ex.url);
assert.ok(!/waypoint_place_ids/.test(ex.url), 'not every stop has a place id');
assert.ok(/destination=Dallas%2C%20TX/.test(ex.url));
const rt2 = { stops: [{ address: 'A full, AR', placeId: 'P0' }, { address: 'B full, TX', placeId: 'P9' }] };
ex = T.exportUrl(rt2, [{ c: stA }], fake);
assert.ok(/origin_place_id=P0/.test(ex.url) && /destination_place_id=P9/.test(ex.url) && /waypoint_place_ids=ChIJexxon/.test(ex.url), ex.url);

// ---- speed: 300 candidates over a 1,000-mile trip ----
const big = []; for (let i = 0; i <= 2000; i++) big.push({ lat: 35, lng: -100 + 17.6 * i / 2000 });
const m2 = T.buildRoute({ distanceMeters: 1000 * 1609.344, duration: '55000s', polyline: { encodedPolyline: T.encodePolyline(big) }, legs: [{ steps }] }, car);
const many = []; for (let i = 0; i < 300; i++) { const mi = 1 + i * 3.3; const pt = m2.pointAt(mi); many.push({ id: 'x' + i, d: mi, detourMi: (i % 5) * 0.4, detourMin: i % 5, price: 3 + ((i * 37) % 50) / 100, lat: pt.lat, lng: pt.lng }); }
const t0 = Date.now();
p = T.plan({ model: m2, capGal: 15, bufferGal: 1.2, arriveGal: 1.2, startGal: 5, cands: many, stopPenalty: 1, stopMinutes: 8 });
const ms = Date.now() - t0;
assert.ok(p.ok); assert.ok(ms < 3000, 'planner took ' + ms + 'ms');
// ---- ideal amount to start with: cheap gas at home ($2.60), only pricey gas on the way ($3.40) ----
{
  const oi = Object.assign({}, base, { startGal: 60 / 29, cands: [at(20, 3.40, 0.1, 'p1'), at(120, 3.45, 0.1, 'p2'), at(200, 3.40, 0.1, 'p3')] });
  const ref = T.plan(oi).refPrice;
  const id = T.idealStart(oi, 2.60, Math.min(ref, 2.60));
  // the trip burns ~283/35 = 8.1 gal + 30 mi buffer; best: leave with enough to never stop (no pricier gas at all)
  assert.ok(id.saves > 2, JSON.stringify({ g: id.gal, s: id.saves }));
  assert.equal(id.plan.stops.length, 0, 'no stops once you leave with enough');
  const need = m.galTo(totalMi) + 30 / 29;
  assert.ok(id.gal >= need - 0.01 && id.gal <= need + 1.01, 'just enough to arrive with the buffer: ' + id.gal.toFixed(2) + ' vs ' + need.toFixed(2));
  // gas on the way is cheaper than at home: leave with what you have
  const oc = Object.assign({}, oi, { cands: [at(20, 2.40, 0.1, 'c1'), at(150, 2.45, 0.1, 'c2')] });
  const ic = T.idealStart(oc, 2.90, Math.min(T.plan(oc).refPrice, 2.90));
  assert.equal(ic.addGal, 0, 'nothing to add: ' + ic.gal);
  // already a full tank: nothing to work out
  assert.equal(T.idealStart(Object.assign({}, oi, { startGal: 12 }), 2.6, ref), null);
  console.log('ideal start:', id.gal.toFixed(1), 'gal (add', id.addGal.toFixed(1) + ') saves $' + id.saves.toFixed(2), '| rows', id.rows.length);
}
// ---- trips with stops in between: each leg routed on its own, then joined ----
{
  const back = { distanceMeters: route.distanceMeters, duration: '15700s', polyline: { encodedPolyline: T.encodePolyline(line.slice().reverse()) }, legs: [{ steps: steps.slice() }] };
  const out = Object.assign({}, route, { description: 'I-40 E' }); back.description = 'I-40 W';
  const j = T.joinRoutes([out, back]);
  const mj = T.buildRoute(j, car);
  assert.ok(Math.abs(mj.totalMi - 2 * totalMi) < 0.05 && mj.legEnds.length === 2 && Math.abs(mj.legEnds[0] - totalMi) < 0.05, JSON.stringify(mj.legEnds));
  assert.equal(j.duration, '31400s'); assert.equal(j.description, 'I-40 E / I-40 W');
  assert.equal(T.decodePolyline(j.polyline.encodedPolyline).length, 2 * line.length - 1, 'shared end point kept once');
  // a station by the road is passed twice on an out-and-back trip
  const p40 = mj.pointAt(40);
  const pr2 = T.projectLegs(mj, { lat: p40.lat + 0.005, lng: p40.lng }, 3);
  assert.equal(pr2.length, 2); assert.ok(Math.abs(pr2[0].along - 40) < 1 && Math.abs(pr2[1].along - (2 * totalMi - 40)) < 1, JSON.stringify(pr2));
  assert.equal(T.projectLegs(m, { lat: p40.lat, lng: p40.lng }, 3).length, 1, 'one-leg trips: once');
  // the way back covers the same roads: its search pieces are skipped
  const chs = T.chunks(mj, 125);
  const skipped = chs.filter((c) => T.coveredBefore(mj, c)).length;
  assert.ok(skipped >= chs.length / 2 - 1 && skipped < chs.length, skipped + ' of ' + chs.length);
  // links: the whole trip, or one per leg with that leg's fuel stops
  const rt = { stops: [{ address: 'Little Rock, AR', lat: 35, lng: -92 }, { address: 'Memphis, TN', lat: 35, lng: -87 }, { address: 'Little Rock, AR', lat: 35, lng: -92 }] };
  const fs = [{ c: { d: 40, lat: 35, lng: -91.3, station: { id: 'gA', address: '1 A St, X, AR 72001' } } }, { c: { d: 400, lat: 35, lng: -89, station: { id: 'gB', address: '2 B St, Y, TN 38001' } } }];
  const one = T.exportUrl(rt, fs, mj), per = T.exportLegs(rt, fs, mj);
  assert.equal(one.waypoints, 3); assert.equal(per.length, 2);
  assert.ok(/origin=Little%20Rock/.test(per[0].url) && /destination=Memphis/.test(per[0].url) && /waypoints=1%20A%20St/.test(per[0].url) && !/2%20B%20St/.test(per[0].url), per[0].url);
  assert.ok(/origin=Memphis/.test(per[1].url) && /2%20B%20St/.test(per[1].url) && per[1].fuelStops === 1, per[1].url);
  console.log('legs: joined', Math.round(mj.totalMi), 'mi; way-back pieces skipped', skipped, 'of', chs.length);
}
// ---- cruising speed vs. gas in the tank ----
{
  const mpg = (v) => 40 * Math.pow(0.986, v - 55);                  // ~1.4% worse per mph
  const secs = [{ from: 0, to: 150, limit: 75 }, { from: 150, to: 283.5, limit: 65 }];
  // a plan with one stop at mile 140: arrive there with 0.6 gal, at the end with 1.0 gal
  const plan = { ok: true, stops: [{ c: { d: 140 }, arriveGal: 0.6 }], arriveGal: 1.0 };
  const at = (o) => T.fuelCheck(plan, T.speedRates(secs, o, mpg, 25, 90), 283.5);
  assert.ok(at([0, 0]).ok, 'at the limits: fine');
  const fast = at([10, 0]);
  assert.ok(!fast.ok && fast.bad.length === 1 && fast.bad[0].b === 140, JSON.stringify(fast));
  assert.ok(at([-5, 0]).ok, 'slower is always fine');
  // the most +N on the 75 road that still gets you to the stop
  let mx = 0; while (mx < 15 && at([mx + 1, 0]).ok) mx++;
  assert.ok(mx >= 1 && mx < 10, 'speed cap ' + mx);
  console.log('speed vs. tank: +' + mx + ' max on the 75 road with 0.6 gal to spare');
}
// ---- stops planned at your speeds: reachable() agrees with the planner ----
{
  const mpg = (v) => 40 * Math.pow(0.986, v - 55);
  const secs = [{ from: 0, to: totalMi, limit: 70 }];
  const cs = [40, 80, 120, 160, 200, 240].map((d, k) => at(d, 3.0 + k * 0.01, 0.2, 'r' + d));
  const o = Object.assign({}, base, { capGal: 2.6, startGal: 2.0, cands: cs, bufferGal: 30 / 29, arriveGal: 30 / 29 });
  const fast = T.speedRates(secs, [15], mpg, 25, 90), slow = T.speedRates(secs, [0], mpg, 25, 90);
  const pFast = T.plan(Object.assign({}, o, { model: T.withSpeeds(m, fast) }));
  assert.equal(T.reachable(o, slow), T.plan(o).ok, 'at the limit: same answer');
  assert.equal(T.reachable(o, fast), pFast.ok, 'at +15: same answer');
  assert.ok(T.withSpeeds(m, fast).galTo(100) > m.galTo(100), 'faster burns more');
  if (pFast.ok) pFast.stops.forEach((st) => assert.ok(st.arriveGal >= o.bufferGal - 0.11, 'every stop reached with the buffer, at +15'));
  console.log('planned at speeds: at the limit ok=' + T.plan(o).ok + ', +15 ok=' + pFast.ok);
}
// a round trip of website routes (no turn-by-turn steps): each leg ends where its own miles say, so stops split by leg
{
  const out = [], back = []; for (let i = 0; i <= 200; i++) { out.push({ lat: 36, lng: -86 + 4 * i / 200 }); back.push({ lat: 36, lng: -82 - 4 * i / 200 }); }
  const web = (p, mi) => ({ distanceMeters: mi * 1609.344, duration: Math.round(mi / 60 * 3600) + 's', polyline: { encodedPolyline: T.encodePolyline(p) }, legs: [] });
  const j = T.joinRoutes([web(out, 230), web(back, 230)]), m = T.buildRoute(j, { city: 20, hwy: 30, comb: 24 });
  assert.equal(m.legEnds.length, 2); assert.ok(Math.abs(m.legEnds[0] - 230) < 1, 'leg 1 ends at its 230 mi: ' + m.legEnds[0]);
  const st = (d) => ({ c: { d, lat: 36, lng: -84, station: { name: 'Exxon', id: 'x' + d } } });
  const legs = T.exportLegs({ stops: [{ label: 'Start', address: '100 Main St' }, { label: 'Turnaround', address: '200 Main St' }, { label: 'Start', address: '100 Main St' }] }, [st(100), st(200), st(300), st(420)], m);
  assert.deepEqual(legs.map((l) => l.fuelStops), [2, 2], 'two stops on each way');
  assert.ok(Math.abs(legs[0].toMi - 230) < 1 && Math.abs(legs[1].toMi - legs[1].fromMi - 230) < 1, 'each leg its own miles');
}
console.log('trip tests passed (1,000-mile / 300-station plan in ' + ms + ' ms, ' + p.stops.length + ' stops, saves $' + p.savings.toFixed(2) + ')');

// Navigation links count origin/destination, balance long legs, and never skip
// the drive between parts. Check every size around several split boundaries.
for(let count=2;count<=60;count++){
  const route={stops:[{address:'Start, Testville',placeId:'P-start'},{address:'End, Testville',placeId:'P-end'}]};
  const fuel=Array.from({length:count-2},(_,i)=>({c:{d:i+1,lat:35,lng:-92,station:{id:'P-'+i,address:(i+1)+' Main St, Testville'}}}));
  const model={totalMi:count,legEnds:[count]},one=T.exportUrl(route,fuel,model),links=T.exportLegs(route,fuel,model);
  assert.equal(one.tooMany,count>9);
  const sequences=links.map(x=>{const q=new URL(x.url).searchParams;return [q.get('origin'),...(q.get('waypoints')||'').split('|').filter(Boolean),q.get('destination')];});
  assert(sequences.every(s=>s.length<=9),'nine total points per link: '+count);
  assert(Math.max(...sequences.map(s=>s.length))-Math.min(...sequences.map(s=>s.length))<=1,'balanced parts');
  sequences.slice(1).forEach((s,i)=>assert.equal(s[0],sequences[i].at(-1),'shared handoff'));
  assert.deepEqual(sequences.flatMap((s,i)=>i?s.slice(1):s),['Start, Testville',...fuel.map(p=>p.c.station.address),'End, Testville']);
  assert.equal(links.reduce((n,x)=>n+x.fuelStops,0),fuel.length);
  assert(links.every((x,i)=>x.leg===0&&x.part===i&&x.parts===links.length&&!x.tooMany));
}
console.log('Balanced nine-point navigation, continuity, identifiers and 2–60 point boundaries passed');
{
 const stops=[{label:'Start',lat:34,lng:-92},{label:'Rest',lat:34.1,lng:-92,rest:{site:{name:'Sample Rest'}}},{label:'Middle',lat:34.2,lng:-92,placeId:'ChIJ-middle'},{label:'End',lat:34.3,lng:-92}],fuel=[5,15,25].map((d,i)=>({c:{d,lat:34+d/100,lng:-92,station:{id:'ChIJ-fuel'+i,name:'Sample Fuel '+i,address:'10 Main St, Sample City'}}})),model={legEnds:[10,20,30],totalMi:30};
 const legs=T.exportLegs({stops},fuel,model);assert.deepEqual(legs.map(x=>x.leg),[0,1]);assert.deepEqual(legs[0].destinations.map(x=>x.kind),['fuel','rest','fuel','destination']);assert.deepEqual(legs[1].destinations.map(x=>x.kind),['fuel','destination']);
 for(const target of legs.flatMap(x=>x.destinations)){const u=new URL(target.url);assert(!u.searchParams.has('origin'));assert(!u.searchParams.has('waypoints'));assert.equal(u.searchParams.has('dir_action'),false,'leave route selection to the user');assert(u.searchParams.get('destination'));}
 assert.equal(new URL(legs[0].destinations.at(-1).url).searchParams.get('destination_place_id'),'ChIJ-middle');assert.equal(new URL(legs[0].destinations[0].url).searchParams.get('destination_place_id'),'ChIJ-fuel0');assert.deepEqual(stops.map(s=>s.label),['Start','Rest','Middle','End'],'navigation does not alter original/rest roles');
 const many=Array.from({length:25},(_,i)=>({c:{d:i+1,lat:34+i/100,lng:-92,station:{name:'Fuel '+i}}})),parts=T.exportLegs({stops:[stops[0],stops.at(-1)]},many,{legEnds:[30],totalMi:30});assert.equal(parts.flatMap(x=>x.destinations).length,26,'part handoffs never duplicate targets');assert.equal(new Set(parts.flatMap(x=>x.destinations.map(p=>p.d))).size,26);console.log('Current-location targets preserve stop order, rest grouping, place identity and part handoffs');
}
{
  const route={stops:[{address:'Start, Testville'},{address:'Middle, Testville'},{address:'End, Testville'}]},fuel=Array.from({length:16},(_,i)=>({c:{d:i+1,lat:35,lng:-92,station:{id:(i%2?'ocm':'afdc')+i,address:(i+1)+' Main St, Testville'}}}));
  const links=T.exportLegs(route,fuel,{legEnds:[8,18],totalMi:18});
  assert.deepEqual(links.map(x=>x.leg),[0,0,1,1]);
  assert.equal(new URL(links[1].url).searchParams.get('destination'),'Middle, Testville');
  assert.equal(new URL(links[2].url).searchParams.get('origin'),'Middle, Testville');
  assert(links.every(x=>!x.url.includes('place_id')),'provider IDs are not Google place IDs');
}
