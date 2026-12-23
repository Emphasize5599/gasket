// The Stations step (stationscoutui.js), at 320 and 448 px: a hooked trailer adds it after Stops; ruling a station out
// replans from the saved stations and names what changed; the new station needs its own review; when nothing works the
// driver puts one back; answers and the plan survive a restart; the vehicle alone has its own answers.
// Fixture: 300 mi on 150 mi of fuel. Miles 100 (cheapest), 110, 120 (Love's, dearest). Waits on state, not animations.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const mocks = async p => {
  await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
  await p.evaluate(png => {
    const A = __app; window.__opened = []; A.N.openUrl = u => __opened.push(u); window.__searches = 0;
    // station and route lookups only: the spare-tire question to Brave is a siteRead too, and can start late
    ['searchNearby', 'searchText', 'computeRoute', 'routeSearch', 'siteRead', 'siteSearch'].forEach(k => { const f = A.N[k]; if (f) A.N[k] = function (a, b) { if (k !== 'siteRead' || /^(gasweb|xom|traffic)/.test(b)) __searches++; return f.apply(this, arguments); }; });
    A.N.restImagery = (id, kind, lat, lng) => setTimeout(() => onNativeResult(id, kind === 'aerial' ? { available: true, thumbnail: png } : { body: [[0], [[1], [2, 'fixture_panorama_123'], null, null, null, [[null, [[null, null, lat, lng]]]]]] }), 0);
  }, PNG);
};
const settled = p => p.waitForFunction(() => __trip.state().result && !__trip.state().busy && !document.querySelector('[data-scout-busy]') && !Tasks.list().some(t => t.id === 'trip-replan'));
const stops = p => p.evaluate(() => { const r = __trip.state().result; return r.plan.ok ? r.plan.stops.map(s => s.c.station.id) : null; });
const row = (p, name) => p.locator('[data-scout-row]').filter({ hasText: name });
const fits = async (p, what) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#tsScout *')].some(e => e.getBoundingClientRect().right > innerWidth + 1)), false, what + ' fits');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) {
      const p = await browser.newPage({ viewport: { width, height: 900 } }), errors = [];
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await p.route(/^https?:\/\//, r => r.abort());
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
      await require('./onboarding-ui')(p); await mocks(p);
      await p.evaluate(() => {
        const A = __app, T = Trip;
        Object.assign(A.S.trip, { fuel: { mode: 'miles', miles: '150' }, milesLeft: '150', bufferMi: 15, bufferFloor: 15, maxDetourMin: 10, altCompare: false, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true, arrivals: {}, restroomPrefer: false });
        A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S);
        const c = Garage.car(); c.obs = { city: 33, hwy: 33 }; c.tires = Object.assign({}, c.tires, { towMode: true, rigs: { tr1: { weightLb: 9000, towMpg: 38, towMph: 65, towCityMpg: 29 } }, trailers: [{ id: 'tr1', name: 'Camper', shape: 'open', hooked: true, axles: 2, per: 2 }] }); A.save();
        const lng = mi => -92 + mi / 56.6, pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(300) }], now = Date.now();
        const raw = { description: 'Highway', distanceMeters: 300 * 1609.344, duration: '16600s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 300 * 1609.344, duration: '16600s', steps: [] }] };
        const st = (id, mi, price, name, brand) => ({ id, name, address: 'Exit ' + mi + ', Somewhere, AR', brand, lat: 35, lng: lng(mi), prices: { regular: { price, updated: now } } });
        A.KV.put('trips', 'trip|scout', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { truckRoads: 'car', from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: false },
          stations: { kind: 'gas', official: [st('m100', 100, 2.9, 'Corner Exxon', 'exxon'), st('m110', 110, 3.1, 'Hilltop Shell', 'shell'), st('m120', 120, 3.6, "Love's Travel Stop", 'loves')], google: [{ k: 0, list: [] }] }, savedT: now });
        A.KV.put('trips', 'index', [{ id: 'scout', title: 'Scout fixture', t: now, mi: 300 }]);
      });
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="scout"]');
      await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
      await p.evaluate(() => __trip.step(7)); await p.evaluate(() => __trip.find && __trip.find()); await settled(p);
      assert.deepEqual(await stops(p), ['m100'], 'prices are scouted as usual');

      // the step sits between Stops and Departure
      assert.deepEqual(await p.locator('#tpSteps [data-step]').evaluateAll(b => b.slice(-3).map(x => +x.dataset.step)), [7, 11, 9]);
      assert.match(await p.locator('#tsResults').innerText(), /Layout not reviewed|1 fuel stop/);
      const searches = await p.evaluate(() => __searches);
      await p.evaluate(() => __trip.step(11));
      assert.match(await p.innerText('[data-scout-tow]'), /Range counts your trailer: these stops are planned at about \d/, 'range counts the trailer');
      assert.match(await row(p, 'Corner Exxon').innerText(), /Not reviewed[\s\S]*Route mile\s*100[\s\S]*\$2\.\d\d[\s\S]*On route/);
      await p.waitForSelector('[data-scout-row="0"] .rest-preview img'); await p.waitForSelector('[data-scout-row="0"] .rest-street');
      await fits(p, 'the step');
      await p.click('[data-scout-row="0"] .rest-street'); assert.match(await p.evaluate(() => __opened.pop()), /map_action=pano.*fixture_panorama_123/);
      await p.click('[data-scout-row="0"] .rest-maps-pin'); assert.match(await p.evaluate(() => __opened.pop()), /maps\/search.*Corner%20Exxon/);
      await p.click('[data-scout-row="0"] .rest-preview'); await p.waitForSelector('[data-scout-row="0"] .rest-sat-map.leaflet-container');
      await p.click('[data-sat-done]'); await p.waitForSelector('[data-scout-row="0"] .rest-preview');

      // Next asks about stations nobody has looked at, and lets you stay
      await p.click('#tNext'); await p.waitForSelector('#cfm'); assert.match(await p.innerText('#cfm'), /isn.t reviewed[\s\S]*Corner Exxon/);
      await p.click('#cfmNo'); await p.waitForSelector('#cfm', { state: 'detached' }); assert.equal(await p.evaluate(() => __trip.state().step), 11);

      await p.click('#tNext'); await p.waitForSelector('#cfm.on'); await p.click('#cfmYes'); await p.waitForFunction(() => __trip.state().step === 9);
      assert.match(await p.locator('#tItinerary').textContent(), /Corner Exxon[^]*Layout not reviewed/, 'going on keeps it labeled'); assert.match((await p.evaluate(() => __trip.tripSummary())).join('\n'), /Corner Exxon.*station layout not reviewed/);
      await p.click('#tBack'); assert.equal(await p.evaluate(() => __trip.state().step), 11);

      // rule it out: the next cheapest replaces it, needs review itself, and the change is shown
      await row(p, 'Corner Exxon').locator('[data-scout-mark="bad"]').click(); await settled(p);
      assert.deepEqual(await stops(p), ['m110']);
      assert.match(await p.innerText('.scout-change'), /New: Hilltop Shell[\s\S]*Instead of Corner Exxon[\s\S]*\$\d+\.\d\d more/);
      assert.match(await row(p, 'Hilltop Shell').innerText(), /Not reviewed/); await fits(p, 'the change');
      await p.click('[data-scout-undo]'); await settled(p); assert.deepEqual(await stops(p), ['m100'], 'Undo');
      assert.equal(await p.locator('.scout-rejected').count(), 0);
      await row(p, 'Corner Exxon').locator('[data-scout-mark="bad"]').click(); await settled(p);

      // a truck-stop brand is assumed good, and says that nobody checked it
      await row(p, 'Hilltop Shell').locator('[data-scout-mark="bad"]').click(); await settled(p);
      assert.deepEqual(await stops(p), ['m120']); assert.match(await row(p, "Love's").innerText(), /Truck stop brand, assumed good/);
      if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-' + width + '.png' });

      // nothing left: no plan, and only the driver puts a station back
      await row(p, "Love's").locator('[data-scout-mark="bad"]').click(); await settled(p);
      assert.equal(await stops(p), null); assert.match(await p.innerText('.scout-fail'), /No plan works without the stations you ruled out/);
      assert.equal(await p.locator('.scout-fail [data-scout-restore]').count(), 3); await fits(p, 'the no-plan card');
      await p.click('#tNext'); assert.equal(await p.evaluate(() => __trip.state().step), 11, 'no way on without a plan');
      await p.locator('.scout-out li').filter({ hasText: 'Hilltop Shell' }).locator('button').click(); await settled(p);
      assert.deepEqual(await stops(p), ['m110']);
      assert.equal(await p.evaluate(() => __searches), searches, 'no station search or route lookup for any of it');

      // later replans keep it out: a new detour limit, a changed buffer, and the whole search over the saved stations
      await p.evaluate(() => { __app.S.trip.bufferMi = 20; __trip.step(7); }); await p.evaluate(() => __trip.find && __trip.find()); await settled(p);
      assert.deepEqual(await stops(p), ['m110'], 'after replanning with another buffer');
      await p.evaluate(() => __trip.step(11)); await row(p, 'Hilltop Shell').locator('[data-scout-mark="good"]').click();
      assert.match(await row(p, 'Hilltop Shell').innerText(), /You marked it good/); assert.match(await p.innerText('.scout-count'), /All 1 marked good/); await fits(p, 'a marked station');
      await p.click('#tNext'); await p.waitForFunction(() => __trip.state().step === 9); assert.equal(await p.locator('#cfm.on').count(), 0, 'reviewed: no question');
      assert.ok(!/not reviewed/.test(await p.locator('#tItinerary').textContent()));

      // ruled out while a new buffer is still being planned: both count
      await p.evaluate(() => __trip.step(6)); await p.waitForFunction(() => __trip.state().result.sweep && document.querySelector('#tsBuf') && !Tasks.list().some(t => /sweep|plan/.test(t.id)));
      const buf = await p.evaluate(() => { const run = Planner.run; Planner.run = function () { const a = arguments, me = this; Planner.run = run; return new Promise(ok => setTimeout(ok, 400)).then(() => run.apply(me, a)); }; const was = __trip.state().result.bufMi, i = document.querySelector('#tsBuf'); i.value = 15; i.oninput(); const to = +i.value; i.onchange(); __trip.step(11); return { was, to }; });
      assert.notEqual(buf.to, buf.was);
      await row(p, 'Hilltop Shell').locator('[data-scout-mark="bad"]').click(); await settled(p); assert.deepEqual([await stops(p), await p.evaluate(() => __trip.state().result.bufMi)], [null, buf.to], 'the third of three stations, with the new buffer');
      await p.click('[data-scout-undo]'); await settled(p); assert.match(await row(p, 'Hilltop Shell').innerText(), /You marked it good/, 'Undo brings the earlier answer back');

      // restart and reopen: the answers and the plan are still there
      await p.evaluate(() => { __trip.close(); __app.save(); sessionStorage.setItem('standinRestored', JSON.stringify({ s: __app.N.loadSettings(), c: __app.N.loadCache() })); });
      const kv = await p.evaluate(() => window.__kv); await p.addInitScript(v => { window.__kv = v; }, kv); await p.reload();
      if (await p.locator('#onboarding').count()) await require('./onboarding-ui')(p);
      await mocks(p); await p.evaluate(() => { __app.S.limitLookup = false; Garage.speedFn = () => null; });
      await require('./onboarding-ui').openTrip(p); await p.locator('[data-hist]').first().click(); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
      await p.evaluate(() => __trip.step(7)); await p.evaluate(() => __trip.state().result || __trip.find()); await settled(p);
      assert.deepEqual(await stops(p), ['m110']); await p.evaluate(() => __trip.step(11));
      assert.match(await row(p, 'Hilltop Shell').innerText(), /You marked it good/); assert.match(await p.locator('.scout-rejected > summary').innerText(), /\(2\)/);

      // another rig: unhooked, the step is gone and nothing is ruled out; the trip's own switch brings it back, unreviewed
      await p.evaluate(() => { Garage.car().tires.towMode = false; window.dispatchEvent(new Event('garagechange')); __trip.step(4); });
      assert.equal(await p.locator('#tpSteps [data-step="11"]').count(), 0);
      await p.locator('#tScout').evaluate(e => e.click()); assert.equal(await p.evaluate(() => __app.S.trip.stationScout), true);
      assert.equal(await p.locator('#tpSteps [data-step="11"]').count(), 1);
      await p.evaluate(() => __trip.step(7)); await p.evaluate(() => __trip.find()); await settled(p); assert.deepEqual(await stops(p), ['m100'], 'the vehicle alone has its own answers');
      await p.evaluate(() => __trip.step(11)); assert.equal(await p.locator('[data-scout-tow]').count(), 0); assert.match(await row(p, 'Corner Exxon').innerText(), /Not reviewed/);
      // hooking the camper back up: the plan on screen has a station ruled out for it, so it's planned again
      await p.evaluate(() => { Garage.car().tires.towMode = true; window.dispatchEvent(new Event('garagechange')); __trip.step(7); }); await p.waitForFunction(() => { const r = __trip.state().result; return r && r.plan.ok && r.plan.stops[0].c.station.id === 'm110'; });
      // looking for more is a search, on Stops, and only when asked for
      await p.evaluate(() => __trip.step(11)); await row(p, 'Hilltop Shell').locator('[data-scout-mark="bad"]').click(); await settled(p);
      const before = await p.evaluate(() => FLog.entries().filter(e => e.m === 'Find the best stops pressed').length);
      await p.click('[data-scout-search]'); await p.waitForFunction(n => __trip.state().step === 7 && FLog.entries().filter(e => e.m === 'Find the best stops pressed').length > n, before);
      assert.deepEqual(errors, []); await p.close();
    }
    console.log('station-scout-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
