// "Fill up near the end" in the automatic trip (owner on 0.0.641: the stops looked right, then the plan "reverted to
// just 2 fuel stops"): shortest-time automatic planning applied a plan whose last stop filled up far from home. Fixture:
// a 300 mi trip on 250 mi of fuel, stations at miles 100, 150 and 290 (290 is within the 20 mi top-up distance). The
// fastest plan is one stop at 100 or 150; with the final destination set to fill up near the end, the applied trip's
// last stop is the one at 290. Waits on state, never on animations; each stage names itself.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const stage = async (where, name, fn) => { try { return await fn(); } catch (e) { const m = String(e && e.message), tag = '[' + where + '] ' + name + ': '; if (e && typeof e === 'object') { e.message = tag + m; if (e.stack) e.stack = String(e.stack).replace(m, tag + m); throw e; } throw new Error(tag + m); } };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) for (const end of ['fill', 'keep']) {
      const p = await browser.newPage({ viewport: { width, height: 900 } }), errors = [], at = width + 'px ' + end;
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await stage(at, 'fixture', async () => {
        await p.route(/^https?:\/\//, r => r.abort());
        await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
        await require('./onboarding-ui')(p);
        await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
        await p.evaluate(end => {
          const A = __app, T = Trip;
          Object.assign(A.S.trip, { fuel: { mode: 'miles', miles: '250' }, milesLeft: '250', bufferMi: 15, bufferFloor: 15, maxDetourMin: 10, altCompare: true, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true,
            arrivals: {}, fullEnd: end === 'fill', arrivalDefaults: { leg: { mode: 'keep', extraMi: 20 }, end: { mode: end, extraMi: 20 } }, restroomPrefer: false });
          A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S); A.save();
          // ~300 mi east along 35°N: 1° of longitude there is ~56.6 mi
          const mi2lng = mi => -92 + mi / 56.6, pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: mi2lng(300) }];
          const raw = (mi, seconds, name) => ({ description: name, distanceMeters: mi * 1609.344, duration: seconds + 's', tollsAsked: true, polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: mi * 1609.344, duration: seconds + 's', steps: [] }] });
          const alts = [raw(300, 16600, 'Highway'), raw(300, 21600, 'Back road')], now = Date.now();   // two routes: the automatic flow compares
          const st = (id, mi, price) => ({ id, name: 'Station ' + id, brand: 'exxon', lat: 35, lng: mi2lng(mi), prices: { regular: { price, updated: now } } });
          A.KV.put('trips', 'trip|endfill', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts, altSel: 0, altSure: true, trip: { from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: true },
            stations: { kind: 'gas', official: [st('m100', 100, 3.00), st('m150', 150, 3.05), st('m290', 290, 3.10)], google: alts.map((a, k) => ({ k, list: [] })) }, savedT: now });
          A.KV.put('trips', 'index', [{ id: 'endfill', title: 'End fill fixture', t: now, mi: 300 }]);
        }, end);
      });
      await stage(at, 'automatic shortest time', async () => {
        await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="endfill"]');
        await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
        await p.evaluate(() => { __app.S.trip.departNow = true; __trip.step(10); });
        await p.check('#tAutoTripEnabled'); await p.selectOption('#tAutoTripPriority', 'time');
        await p.evaluate(() => __trip.step(5)); await p.waitForSelector('[data-hzk]'); await p.click('#tNext'); await p.waitForSelector('#tReviewBack'); await p.click('#tNext');
        await p.waitForSelector('#tCompare'); await p.click('#tNext');
        await p.waitForFunction(() => __trip.state().step === 7 && !!document.querySelector('#tsIdeal') && !Tasks.list().some(t => t.id === 'auto-trip'), null, { timeout: 30000 });
      });
      await stage(at, 'the applied plan', async () => {
        const s = await p.evaluate(() => { const r = __trip.state().result; return { mi: r.opts.model.totalMi, near: r.opts.fillNearMi, last: r.opts.lastFull, notes: r.notes, stops: r.plan.stops.map(x => Math.round(x.c.d)), objective: r.opts.objective, auto: r.notes.some(n => /Automatically prioritized/.test(n)) }; });
        assert.ok(s.auto && s.objective === 'time', 'automatic shortest-time plan: ' + JSON.stringify(s));
        if (end === 'fill') {
          assert.ok(s.stops.length && s.mi - s.stops[s.stops.length - 1] <= 20, 'last stop fills up near the end: ' + JSON.stringify(s.stops));
          assert.equal(s.last, true); assert.equal(s.near, 20, 'the trip\'s top-up distance');
          assert.ok(!s.notes.some(n => /close enough to fill up near the end/.test(n)));
        } else {
          assert.equal(s.near, 0); assert.deepEqual(s.stops.length, 1, 'keep what I have: one stop is fastest: ' + JSON.stringify(s.stops));
        }
        assert.deepEqual(errors, []); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      });
      await p.close();
    }
    console.log('end-fill-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
