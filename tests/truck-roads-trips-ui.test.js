// Truck roads on longer trips (tripui.js): several stops, a rest stop added and taken out, another vehicle compared, a new
// trip and a time window. Each vehicle only ever gets routes made for it.
const assert = require('node:assert/strict'), { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 360, height: 900 } }), errors = [], st = f => p.evaluate(f), ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
    p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p); await p.evaluate(() => { __v.status = { ok: true, data: { state: 'ready' } }; });
    const picks = () => st(() => __trip.state().route.legs.map(l => l.alts.map(a => !!a.truck)));
    await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="three"]'); await ready(); await p.evaluate(() => __trip.step(3)); await p.click('[data-truck-retry]'); await ready();

    // several stops: truck routes for each leg, joined
    assert.deepEqual(await picks(), [[true, true], [true, true]]); assert.ok(await st(() => __trip.state().model.truckRoads)); assert.equal(await st(() => __trip.state().model.legEnds.length), 2);
    await p.evaluate(() => { __app.S.trip.departNow = true; __trip.step(7); }); await p.evaluate(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy);
    const t = await p.evaluate(() => { const t = __trip.truckTrip(), l = t.leg(1, t.legs[0].to); return { miles: t.guide.miles, long: t.guide.line.length / 1609.344, via: l.via.map(v => [v.label, Math.round(v.d)]), plan: t.legs.map(x => x.planMi) }; }); assert.ok(Math.abs(t.long - t.miles) < 1.5); assert.deepEqual(t.via, [['Middle', 150]]); assert.ok(Math.abs(t.plan.reduce((a, b) => a + b, 0) - 300) < 2);

    // compared with a car: it never gets the truck's roads, and the trailer keeps its own
    await p.evaluate(() => { const c = __app.S.cars.find(c => c.id === __app.S.carId), k = JSON.parse(JSON.stringify(c)); k.id = 'plain'; k.name = 'Plain car'; k.tires.trailers = []; k.tires.towMode = false; __app.S.cars.push(k); window.__first = c.id; __trip.comparison(); });
    await p.evaluate(() => __trip.switchTo('plain')); assert.equal(await st(() => __app.S.carId), 'plain'); assert.ok(!(await st(() => __trip.state().model && __trip.state().model.truckRoads)), 'a car isn’t planned on truck roads'); assert.equal(await st(() => !!__trip.state().result), false);
    await p.evaluate(() => __trip.switchTo(__first)); assert.ok(await st(() => __trip.state().model && __trip.state().model.truckRoads), 'the trailer’s own routes are still there'); assert.deepEqual(await picks(), [[true, true], [true, true]]);

    // a rest stop: its two stretches are truck routes too, and taking it out leaves truck routes
    await p.evaluate(() => __trip.addRest({ id: 'r1', name: 'Rest Area', lat: 35, lng: -92 + 60 / 56.6, vehicles: {} }, 0, 60, { minimumRest: 30, maximumStay: 0 }, { outPts: [[35, -92 + 60 / 56.6], [35.0001, -92 + 60 / 56.6]], outSeconds: 30, outMeters: 11, backPts: [[35.0001, -92 + 60 / 56.6], [35, -92 + 60 / 56.6]], backSeconds: 30, backMeters: 11 }).then(() => 0));
    let legs = await picks(); assert.equal(legs.length, 3); assert.ok(legs.every(l => l.every(Boolean)), JSON.stringify(legs)); assert.ok(await st(() => __trip.state().model.truckRoads));
    await p.evaluate(() => __trip.removeRest(1).then(() => 0)); legs = await picks(); assert.equal(legs.length, 2); assert.ok(legs.every(l => l.every(Boolean))); assert.ok(await st(() => __trip.state().model.truckRoads));

    // a time window: bridges are shown, and no question is asked for its hours
    await p.evaluate(() => { const at = h => { const d = new Date(Date.now() + h * 3600000); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }; __v.bodies = []; __app.S.trip.departNow = false; __app.S.trip.windowPlan = { enabled: true, start: at(20), end: at(44) }; __trip.step(5); }); await p.waitForSelector('#twReviewResume'); await p.waitForSelector('[data-truck-haz]');
    assert.match(await p.innerText('#tHz'), /COUNTY LINE RD over CEDAR CREEK RD, listed 12 ft 5 in[\s\S]*checked for each fuel leg on Departure/); await p.waitForTimeout(400); assert.equal(await st(() => __v.bodies.length), 0, 'no question for the hours of a window');

    // "Car routes" is for that trip only
    await p.evaluate(() => { __app.S.trip.truckRoads = 'car'; __trip.close(); }); await p.evaluate(() => __trip.startNew()); assert.equal(await st(() => __app.S.trip.truckRoads), undefined, 'a new trip starts on truck roads'); assert.ok(!(await st(() => JSON.stringify(TripPrefs.read(__app.S)))).includes('truckRoads'), 'and no template has it');
    assert.deepEqual(errors, []); console.log('truck-roads-trips-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
