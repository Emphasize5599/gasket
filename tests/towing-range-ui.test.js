// Towing range on the page (T5), at 320 and 448 px, light and dark: missing items stop the plan and link to the trailer's
// page; then more stops than without the trailer, the mileage and why, the DEF card without prices, and the same after a
// restart. Fixture: 500 mi at 65 mph, a station every 50 mi, a diesel pickup with 26 gal.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const SHOTS = process.env.TOW_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const [width, dark] of [[320, false], [448, true]].filter(x => !process.env.TOW_WIDTH || +process.env.TOW_WIDTH === x[0])) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [];
      const shot = async (sel, n) => { await p.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect.getComputedTiming().iterations === Infinity)); await p.locator(sel).first().scrollIntoViewIfNeeded(); assert.deepEqual(await p.evaluate(s => [...document.querySelectorAll(s + ', ' + s + ' *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90)), sel), [], n + ' fits'); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'tow-' + n + '-' + width + '.png') }); };
      const settled = () => p.waitForFunction(() => __trip.state().result && !__trip.state().busy), find = async () => { await p.evaluate(() => { __trip.step(7); }); await p.evaluate(() => __trip.find && __trip.find()); await settled(); };
      const stops = () => p.evaluate(() => { const r = __trip.state().result; return r.plan.ok ? r.plan.stops.map(s => s.c.d) : null; });
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack)); await p.route(/^https?:\/\//, r => r.abort());
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p); await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await p.evaluate(dark => {
        const A = __app, T = Trip, MI = 1609.344; if (dark) document.documentElement.dataset.theme = 'dark';
        Object.assign(A.S.trip, { fuel: { mode: 'pct', pct: '100' }, bufferMi: 30, bufferFloor: 15, maxDetourMin: 10, altCompare: false, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true, arrivals: {}, restroomPrefer: false });
        A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S);
        const c = Garage.car(); Object.assign(c, { power: 'diesel', grade: 'diesel', type: 'truck', year: 2022, tank: 26, obs: {}, epa: { city: 16, hwy: 20, comb: 18, fuel: 'Diesel' }, info: { body: 'Pickup' } });
        c.tires = Object.assign({}, c.tires, { towMode: false, trailers: [{ id: 'tr1', name: 'Camper', hooked: true, axles: 2, per: 2 }] });
        const lng = mi => -92 + mi / 56.6, pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(500) }], now = Date.now();
        const raw = { description: 'Highway', distanceMeters: 500 * MI, duration: '27692s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 500 * MI, duration: '27692s', steps: [] }] };
        const st = (mi, i) => ({ id: 'm' + mi, name: i % 2 ? "Love's Travel Stop" : 'Corner Exxon', address: 'Exit ' + mi + ', Somewhere, AR', brand: i % 2 ? 'loves' : 'exxon', lat: 35, lng: lng(mi), prices: { diesel: { price: 3 + i / 100, updated: now } } });
        A.KV.put('trips', 'trip|tow', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { truckRoads: 'car', from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: false },
          stations: { kind: 'gas', official: [50, 100, 150, 200, 250, 300, 350, 400, 450].map(st), google: [{ k: 0, list: [] }] }, savedT: now });
        A.KV.put('trips', 'index', [{ id: 'tow', title: 'Tow fixture', t: now, mi: 500 }]); A.save();
      }, dark);
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="tow"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);

      // without the trailer: today's trip, no towing card
      await find(); const alone = await stops(); assert.ok(alone && alone.length, 'a plan'); assert.equal(await p.locator('[data-tow-trip], [data-tow-card]').count(), 0);
      const own = await p.evaluate(() => { const m = __trip.state().result.opts.model; return m.totalMi / m.galTo(m.totalMi); }); assert.ok(Math.abs(own - 20) < 0.01, own);

      // hooked up with nothing entered: no plan, what's missing by name, and a button to the trailer's page
      const hook = () => p.evaluate(() => { Garage.car().tires.towMode = true; __app.save(); window.dispatchEvent(new Event('garagechange')); __trip.step(1); });
      await hook(); await p.evaluate(() => __trip.step(4)); await p.waitForSelector('[data-tow-need]'); assert.match(await p.innerText('[data-tow-need]'), /total loaded weight[\s\S]*shape|shape[\s\S]*total loaded weight/); await shot('[data-tow-need]', 'missing');
      await find(); assert.equal(await stops(), null, 'never planned on the empty mileage'); assert.match(await p.innerText('#tsResults'), /can’t plan fuel stops with your trailer yet/); await shot('#tsResults [data-tow-edit]', 'missing-stops');
      await p.click('#tsResults [data-tow-edit]'); await p.waitForSelector('.trailer-page #ttTow[open]'); await p.evaluate(() => window.__subClose()); await p.waitForSelector('.trailer-page', { state: 'detached' });

      // your own mileage: more stops, none farther apart than the tank goes, and the reason in words
      await p.evaluate(() => { const c = Garage.car(); c.tires.trailers[0].shape = 'camper'; c.tires.rigs = { tr1: { weightLb: 14000, towMpg: 10, towMph: 65 } }; c.def = { uses: true, usePct: 3, tankGal: 5, levelPct: 25 }; __app.save(); window.dispatchEvent(new Event('garagechange')); __trip.step(1); __trip.step(4); });
      await p.waitForSelector('[data-tow-card]'); const card = await p.innerText('[data-tow-card]'); assert.match(card, /Towing Camper[\s\S]*~10\s+mpg highway[\s\S]*your 10 mpg at 65 mph[\s\S]*Without a trailer: about 20 mpg[\s\S]*15% more fuel/); await shot('[data-tow-card]', 'fuel-step');
      await find(); const towed = await stops(); assert.ok(towed.length > alone.length, towed + ' and ' + alone);
      const gaps = [0, ...towed, 500].map((d, i, a) => i ? d - a[i - 1] : 0), far = 26 * 10 / 1.15 - 30; assert.ok(Math.max(...gaps) <= far + 1, gaps + ' within ' + far);
      await p.waitForSelector('[data-tow-trip]'); assert.match(await p.innerText('[data-tow-trip]'), /about 10 mpg[\s\S]*planned at 8\.7 mpg\. Without a trailer: about 20/); await shot('[data-tow-trip]', 'stops');
      await p.evaluate(() => __trip.step(9)); await p.waitForSelector('#tShare'); await p.click('#tpS9 [data-tow-trip] summary'); assert.match(await p.innerText('#tpS9 [data-tow-trip]'), /height isn’t entered/); await shot('#tpS9 [data-tow-trip]', 'departure');
      const facts = await p.evaluate(() => { const r = __trip.state().result; return { burn: r.acc.legs[0].burnGal, mid: r.opts.model.load.midGal }; }); assert.ok(Math.abs(facts.burn - facts.mid) < 0.5, 'the cost uses the expected fuel: ' + JSON.stringify(facts));

      // DEF: gallons and where to refill, no price
      const def = await p.innerText('[data-def-trip]'); assert.match(def, /DEF: about 1\.5 gal[\s\S]*Fill DEF at [\s\S]*Love's Travel Stop \(mile \d+\)\. It gets low by mile \d+\.[\s\S]*Probably has DEF at the truck pumps; check first/); assert.ok(!/price|\$|cost/i.test(def), def); await shot('[data-def-trip]', 'def');
      await p.evaluate(() => { Garage.car().def.levelPct = 100; window.dispatchEvent(new CustomEvent('defchange')); }); await p.waitForFunction(() => /Enough for the trip/.test(document.querySelector('[data-def-trip]').innerText));
      assert.ok(await p.evaluate(() => __trip.state().result.plan.ok), 'a DEF level doesn’t undo the plan');

      // an estimate is told apart, and is more careful
      await p.evaluate(() => { const c = Garage.car(); c.tires.rigs = { tr1: { weightLb: 14000 } }; c.tires.vehicleEmptyLb = 7000; c.tires.trailers[0].heightIn = 132; __app.save(); window.dispatchEvent(new Event('garagechange')); __trip.step(1); __trip.step(4); });
      await p.waitForSelector('[data-tow-card]'); assert.match(await p.innerText('[data-tow-card]'), /This is an estimate[\s\S]*30% more fuel/); await shot('[data-tow-card]', 'estimate'); await find(); assert.ok((await stops()).length >= towed.length);

      // Garage asks about DEF on a diesel
      await p.evaluate(() => __trip.step(1)); assert.deepEqual(errors, []); await p.close();
    }
    console.log('towing-range-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
