// A bus in the trip planner: bus routes from the router's bus mode, in a bus's words, on Route, Hazards and Departure. The same
// car with a trailer hooked up gets truck routes. The planner is the real one; Valhalla and Google are made up.
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright'), SHOTS = process.env.TRUCK_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 320, height: 900 } }), errors = []; p.on('pageerror', e => errors.push(e.stack));
    const shot = async (n, q) => { await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), q); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#tRoadsKind *, [data-truck-haz] *, #truckPage *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, 'bus-' + n + '.png') }); } };
    await require('./truck-roads-setup')(p, false);
    await p.evaluate(() => {      // a bus saved by 0.0.671: nothing about bus mode is stored with it
      const c = Garage.car(); Object.assign(c, { use: 'commercial', useType: 'gas', useKind: 'bus', largeVehicle: 'straight' }); c.tires.towMode = false; c.tires.trailers[0].hooked = false; __app.save();
      Object.assign(__rig, { heightIn: 144, lengthFt: null, weightLb: null }); __v.status = { ok: true, data: { state: 'ready' } }; window.__logs = []; const i = FLog.info; FLog.info = function (a, b, d) { __logs.push([a, b, d]); return i.apply(this, arguments); };
    });
    await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
    const text = q => p.innerText(q), ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy), bodies = () => p.evaluate(() => __v.bodies);

    // Route
    await p.evaluate(() => __trip.step(3)); await p.waitForSelector('#tRoadsKind'); assert.match(await text('#tRoadsKind'), /Bus routes[\s\S]*Get bus routes/); await p.evaluate(() => { __v.bodies = []; }); await p.click('[data-truck-retry]'); await ready();
    const b = await bodies(); assert.ok(b.length && b.every(x => x.costing === 'bus' && x.costing_options.bus.length === 13.72 && x.costing_options.bus.weight === 24.49), JSON.stringify(b.map(x => x.costing_options)));
    let t = await text('#tRoadsKind'); assert.match(t, /Gasket keeps a bus off parkways and freeways/); assert.ok(!/truck route/i.test(t), t); await shot('route', '#tRoadsKind');
    assert.ok(await p.evaluate(() => __trip.state().alts.every(a => a.truck.bus))); assert.deepEqual(await p.evaluate(() => { const l = __logs.find(x => x[0] === 'truck' && x[1] === 'Bus roads found'); return l && l[2].bus; }), { bus: b.length, truck: 0, why: {} }, 'the log says how it was routed');

    // Hazards: truck hours don't bind a bus, so they aren't asked about
    await p.evaluate(() => { __app.S.trip.departNow = true; __v.bodies = []; __trip.step(5); }); await p.waitForSelector('[data-bus-hours]'); assert.equal((await bodies()).length, 0); t = await text('[data-truck-haz]'); assert.ok(!/truck route|truck ban/i.test(t), t); await shot('hazards', '[data-truck-haz]');

    // the page that makes the links
    await p.evaluate(() => __trip.step(7)); await p.evaluate(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && !__trip.state().busy); assert.ok(await p.evaluate(() => __trip.state().result.plan.ok), JSON.stringify(await p.evaluate(() => { const q = __trip.state().result.plan; return [q.reason, q.propulsionReason, q.stops.length]; }))); await p.evaluate(() => __trip.step(9)); await p.waitForSelector('[data-truck-open]'); assert.match(await text('[data-truck-tile]'), /Bus route[\s\S]*Make the bus links/);
    await p.click('[data-truck-open]'); await p.waitForSelector('[data-truck-go]'); t = await text('#truckPage'); assert.match(t, /45 ft \(assumed\)[\s\S]*54,000 lb \(assumed\)[\s\S]*full-size coach/i); assert.match(t, /Find bus route/); assert.ok(!/truck route/i.test(t.replace(/Gasket Truck Routes/g, '')), t); await shot('page', '#truckPage');
    await p.evaluate(() => window.__subClose && __subClose(true));

    // the same bus towing: truck routes, and the bus routes it had aren't used
    await p.evaluate(() => { const c = Garage.car(); c.tires.towMode = true; c.tires.trailers[0].hooked = true; __app.save(); __v.bodies = []; __trip.step(3); dispatchEvent(new Event('garagechange')); }); await p.waitForFunction(() => !__trip.state().model); await p.evaluate(() => __trip.step(3)); await p.waitForFunction(() => __v.bodies.length && !__trip.state().busy);
    assert.ok((await bodies()).every(x => x.costing === 'truck' && x.costing_options.truck.length === 21.34)); await p.evaluate(() => __trip.step(3)); assert.match(await text('#tRoadsKind'), /Truck routes/);
    assert.deepEqual(errors, []); console.log('ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
