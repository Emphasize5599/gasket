// Your trip template (0.0.639): Settings → Trip defaults → Edit trip template walks the trip planner's own steps with
// no route (Garage, Route options, Parameters, Timing), saves S.tripDefaults; new trips start from it, saved trips keep
// theirs, old defaults carry over, Cancel keeps them, Reset brings back Gasket's own. Waits on state, not animations.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright');
const UI = require('./settings-ui');
// ✕ on a trip, answering its "keep / discard" question if one comes up
const closeTrip = async p => { await p.click('#tClose'); await p.waitForFunction(() => !document.body.classList.contains('trip-on') || document.querySelector('#cfm.on')); if (await p.locator('#cfm.on').count()) await p.click('#cfmYes'); await p.waitForFunction(() => !document.body.classList.contains('trip-on')); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) {
      const p = await browser.newPage({ viewport: { width, height: 800 } }), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.route(/^https?:\/\//, r => r.abort());
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
      await require('./onboarding-ui')(p);
      // Trip defaults as set before 0.0.639 (the Settings form): the template must start from them
      await p.evaluate(() => { const S = __app.S; Garage.installDemo(); S.trip.bufferMi = 33; S.trip.minSave = 2.5; S.trip.fullEnd = true; S.trafficEnergy = false; S.tripDefaults = TripPrefs.read(S); __app.save(); });

      // ---- the template: the trip's own steps, minus the route ----
      await UI.template(p);
      const old = await p.evaluate(() => JSON.stringify(__app.S.tripDefaults));   // (Settings' Done has synced its own fields)
      assert.deepEqual(await p.locator('#tpSteps [data-step]').evaluateAll(es => es.map(e => e.title)), ['Garage', 'Route', 'Parameters', 'Timing']);
      assert.equal(await p.locator('#tpNav').innerText().then(t => t.replace(/\s+/g, ' ').trim()), 'Cancel Next');
      assert.ok(await p.locator('#tpS1 .tpl-banner').isVisible(), 'a Template banner');
      await p.click('#tNext'); await p.waitForSelector('#tpSteps .on[title="Route"]');
      for (const id of ['tSrc', 'tSrcLink', 'tSrcTyped', 'tRouteGo']) assert.equal(await p.locator('#' + id + ':visible').count(), 0, id + ' hidden');
      assert.equal(await p.locator('#tRound:visible').count(), 0, 'no round trip');
      assert.ok(await p.locator('#tAvoid').isVisible(), 'avoid tolls / highways / ferries stay');
      assert.ok(await p.locator('#tAltCmp').count(), 'other routes stay');
      await p.click('#tNext'); await p.waitForSelector('#tpSteps .on[title="Parameters"]');
      assert.equal(await p.inputValue('#tBuffer'), '33', 'the template starts from your old Trip defaults');
      assert.equal(await p.inputValue('#tMinSave'), '2.5');
      assert.equal(await p.locator('#tFuel:visible').count(), 0, 'fuel level is the trip\'s own');
      assert.equal(await p.locator('#tpS4 .spd-off-note').count(), 0, 'speed settings open without a route');
      assert.deepEqual(await p.locator('#tFullBox .arr-name').allInnerTexts(), ['Destinations along the way', 'Final destination']);
      assert.equal(await p.locator('#tFullBox [data-arr="end"] [data-am="fill"].on').count(), 1, 'old "fill up at the end" shows');
      assert.equal(await p.locator('#tSaveTemplate').count(), 0);
      await p.fill('#tBuffer', '44');
      await p.locator('#tMode [data-m="fill"]').click();
      await p.locator('#tFullBox [data-arr="leg"] [data-am="extra"]').click();
      await p.fill('#tFullBox [data-arr="leg"] [data-arr-mi]', '30');
      await p.click('#tNext'); await p.waitForSelector('#tpSteps .on[title="Timing"]');
      assert.equal(await p.locator('#tNext').innerText(), 'Save template');
      assert.ok(await p.locator('#tAutoTrip').isVisible(), 'planning priority');
      await p.locator('#tTplEnergy').evaluate(e => e.click());
      assert.ok(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'no sideways scroll at ' + width);
      assert.equal(await p.evaluate(() => JSON.stringify(__app.S.tripDefaults)), old, 'nothing saved before Save template');
      await p.click('#tNext');
      await p.waitForFunction(() => !__trip.template.on() && !document.body.classList.contains('trip-template'));
      await p.waitForSelector('#tplCard');
      const d = await p.evaluate(() => __app.S.tripDefaults);
      assert.equal(d.trip.bufferMi, 44); assert.equal(d.trip.fillUp, true); assert.equal(d.trip.minSave, 2.5);
      assert.deepEqual(d.trip.arrivalDefaults, { leg: { mode: 'extra', extraMi: 30 }, end: { mode: 'fill', extraMi: 20 } });
      assert.equal(d.top.trafficEnergy, true);
      assert.match(await p.innerText('#tplSummary'), /44 mi reserve · fill up at each stop/);

      // ---- Cancel keeps your template ----
      const saved = JSON.stringify(d);
      await UI.template(p, 'Parameters'); await p.fill('#tBuffer', '12');
      await p.click('#tClose'); await p.waitForFunction(() => !__trip.template.on());
      assert.equal(await p.evaluate(() => JSON.stringify(__app.S.tripDefaults)), saved, 'closing saves nothing');

      // ---- a new trip starts from it; a saved trip keeps its own ----
      await p.click('#sDone');
      await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await p.evaluate(() => {
        const S = __app.S, A = __app, prefs = JSON.parse(JSON.stringify(S.tripDefaults)); prefs.trip.bufferMi = 77; prefs.trip.fillUp = false; delete prefs.trip.arrivalDefaults;
        const alts = __mocks.route({ origin: { placeId: 'P-start' }, destination: { placeId: 'P-end' }, computeAlternativeRoutes: true }).routes.map(a => Object.assign(a, { websiteApproximate: true }));
        const m = Trip.buildRoute(alts[0], Garage.carModel()), pt = i => ({ lat: m.pts[i].lat, lng: m.pts[i].lng });
        const t = { route: { stops: [Object.assign({ label: 'Start', address: '100 Main St' }, pt(0)), Object.assign({ label: 'Mid', address: '150 Main St' }, pt(50)), Object.assign({ label: 'End', address: '200 Main St' }, pt(m.pts.length - 1))] },
          alts, altSel: 0, trip: { fuel: { mode: 'miles', miles: '180' }, milesLeft: '180', bufferMi: 77, avoid: {} }, prefs, stations: { official: [], google: [{ k: 0, list: [] }] }, savedT: Date.now() };
        A.KV.put('trips', 'trip|sv', t); A.KV.put('trips', 'index', [{ id: 'sv', title: 'Start → End', t: t.savedT, mi: 318, via: 'Test route', n: 0 }]);
      });
      await p.click('#btnTrip');   // a saved trip exists, so the Basic / Advanced chooser comes first
      await p.waitForSelector('#tpNew:visible'); await p.click('#tpNew:visible');
      await p.waitForFunction(() => document.body.classList.contains('trip-on'));
      assert.deepEqual(await p.evaluate(() => [__app.S.trip.bufferMi, __app.S.trip.fillUp, __app.S.trip.arrivalDefaults.leg.mode, document.body.classList.contains('trip-template')]), [44, true, 'extra', false]);
      await closeTrip(p);
      await p.click('#btnTrip'); await p.waitForSelector('[data-hist="sv"]:visible'); await p.click('[data-hist="sv"]');
      await p.waitForFunction(() => document.body.classList.contains('trip-on') && __trip.state().model);
      assert.deepEqual(await p.evaluate(() => [__app.S.trip.bufferMi, __app.S.trip.fillUp, __app.S.trip.arrivalDefaults]), [77, false, undefined], 'the saved trip keeps its own');
      // ---- "Save these settings as my template" from a trip ----
      await p.evaluate(() => __trip.step(4)); await p.waitForSelector('#tSaveTemplate');
      await p.click('#tSaveTemplate'); await p.waitForSelector('#cfm.on'); await p.click('#cfmYes');
      await p.waitForFunction(() => __app.S.tripDefaults.trip.bufferMi === 77);
      await closeTrip(p);

      // ---- Reset to Gasket's defaults ----
      await UI(p, 'trip');
      await p.click('#tplReset'); await p.waitForSelector('#cfm.on'); await p.click('#cfmYes');
      await p.waitForFunction(() => __app.S.tripDefaults.trip.bufferMi === 40);
      assert.deepEqual(await p.evaluate(() => { const d = __app.S.tripDefaults; return [d.trip.fillUp, d.trip.minSave, d.top.trafficEnergy, d.carId === __app.S.carId]; }), [false, 1, true, true]);
      assert.match(await p.innerText('#tplSummary'), /40 mi reserve · cheapest overall · up to 10 min/);
      assert.deepEqual(errors, []);
      await p.close();
    }
    console.log('trip-template-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
