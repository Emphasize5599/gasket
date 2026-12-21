// A plug-in hybrid trip end to end (TODO 3, 0.0.647). Parameters → Plug-in hybrid: battery when you leave (Full by
// default), Can plug in here at the lake house → the fuel plan is the gas tank alone at the car's charge-sustaining
// mpg and never changes with the battery → the plan shows gas + electricity + saved vs. gas only, with the overnight
// refill at the lake house; unplugging there drops the second day's battery miles. Round trip, two nights at the lake
// house (Head back time). The phone's zone is pinned per page (UTC 320 px, America/Denver 448 px). Waits on state.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const stage = async (where, name, fn) => { try { return await fn(); } catch (e) { const m = String(e && e.message), tag = '[' + where + '] ' + name + ': '; if (e && typeof e === 'object') { e.message = tag + m; if (e.stack) e.stack = String(e.stack).replace(m, tag + m); throw e; } throw new Error(tag + m); } };
const DAY = 86400000;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const [width, timezoneId] of [[320, 'UTC'], [448, 'America/Denver']]) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, timezoneId }), errors = [], at = width + 'px ' + timezoneId;
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await stage(at, 'fixture', async () => {
        await p.route(/^https?:\/\//, r => r.abort());
        await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
        await require('./onboarding-ui')(p);
        await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
        await p.evaluate(DAY => {
          const A = __app, S = A.S; S.hereTraffic = false; S.googleTraffic = false; S.limitLookup = false; S.walmartPlus = false; Garage.speedFn = () => null;
          // set up the way Garage does (phev.js): the EPA's numbers in phevEpa, car.phev = effective(EPA, your overrides).
          // No battery size typed, so usableKwh is null: trips use 40 mi × 33 kWh/100 mi = 13.2 kWh.
          const epa = { evRangeMi: 40, kwhPer100mi: 33, usableKwh: null, blended: false, csMpg: 40, charge240h: 2.5 }, c = Garage.car();
          Object.assign(c, { power: 'phev', phevEpa: epa }); delete c.phevUser; c.phev = PHEV.effective(epa, null); S.homeKwhPrice = .15;
          if (c.phev.usableKwh !== null) throw Error('fixture: usableKwh should be null');
          RouteWx.forRoute = async () => ({ hazards: [], stats: { points: 2, weather: 2, errors: 0 }, temperatures: [] });
          const points = [{ lat: 34, lng: -92 }, { lat: 35.4, lng: -92 }], mi = Trip.hav(...points);
          const raw = reverse => ({ description: reverse ? 'Return' : 'Outward', distanceMeters: mi * 1609.344, duration: Math.round(mi / 60 * 3600) + 's', polyline: { encodedPolyline: Trip.encodePolyline(reverse ? points.slice().reverse() : points) }, legs: [{ duration: Math.round(mi / 60 * 3600) + 's', distanceMeters: mi * 1609.344, steps: [] }] });
          const legs = [{ sel: 0, alts: [raw(false)] }, { sel: 0, alts: [raw(true)] }], joined = Object.assign(Trip.joinRoutes(legs.map(l => l.alts[0])), { _sel: [0, 0] }), model = Trip.buildRoute(joined, Garage.carModel());
          const stations = [30, 70, 125, 160].map((d, i) => ({ id: 'ph:' + i, name: 'Exxon', brand: 'exxon', ...model.pointAt(d), prices: { regular: { price: 3.2, updated: Date.now(), observedAt: Date.now() } }, detourExact: true, detourMi: .1 }));
          const local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16), depart = Math.ceil((Date.now() + DAY) / 3600000) * 3600000;
          window.__back = depart + 2 * DAY;
          const zone = 'America/Chicago', saved = { route: { stops: [{ ...points[0], label: 'Home', timeZone: zone }, { ...points[1], label: 'Lake house', timeZone: zone }, { ...points[0], label: 'Home', ret: true, timeZone: zone }], legs }, alts: [joined], altSel: 0, altSure: true,
            trip: { returnTrip: true, backAuto: false, backAt: local(__back), departNow: false, depart: local(depart), fuel: { mode: 'miles', miles: '150' }, milesLeft: '150', bufferMi: 20, minSave: 0, tankPrice: 3.2, altCompare: false, maxDetourMin: 10, trafficForecast: false },
            stations: { official: stations, google: [{ k: 0, list: stations }], kind: 'gas' }, savedT: Date.now() };
          A.KV.put('trips', 'trip|phev', saved); A.KV.put('trips', 'index', [{ id: 'phev', t: saved.savedT, mi: 2 * mi, n: 3 }]);
          window.__mi = mi; window.__timing = { depart: local(depart), backAt: local(__back) };
        }, DAY);
        await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="phev"]');
        await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
        // Timing: leave tomorrow, head back two days later (what the Timing step's fields write; as head-back-ui)
        await p.evaluate(() => { Object.assign(__app.S.trip, { departNow: false, depart: __timing.depart, backAuto: false, backAt: __timing.backAt }); __app.save(); });
      });
      await stage(at, 'Parameters', async () => {
        await p.evaluate(() => __trip.step(__trip.steps.PARAMS)); await p.waitForSelector('#tPhev');
        assert.deepEqual(await p.locator('#tPhevStart [data-ps]').allTextContents(), ['Full', 'Part', 'Empty']);
        assert.equal(await p.locator('#tPhevStart [data-ps="full"].on').count(), 1, 'charged overnight by default');
        const note = await p.evaluate(() => { return document.querySelector('#tPhevStartNote').textContent; });
        assert.match(note, /Charged overnight\. About 35 mi on the battery at 65 mph .*EPA 40 mi/);
        assert.equal(await p.locator('#tPhevStart .qi').count(), 0, 'nothing folded into the battery choices');
        assert.equal(await p.locator('#tPhev [data-plug]').count(), 1, 'one place to stay: the lake house (not home)');
        assert.match(await p.innerText('#tPhev [data-plug-row]'), /Lake house/);
        await p.click('#tPhevStart [data-ps="part"]'); assert.equal(await p.isVisible('#tPhevPct'), true);
        await p.fill('#tPhevPct', '25'); await p.dispatchEvent('#tPhevPct', 'input');
        await p.click('#tPhevStart [data-ps="full"]'); assert.equal(await p.isVisible('#tPhevPct'), false);
        await p.locator('#tPhev [data-plug]').check();
        const t = await p.evaluate(() => ({ start: __app.S.trip.phevStart, pct: __app.S.trip.phevStartPct, plugs: __app.S.trip.phevPlugs, prefs: TripPrefs.read(__app.S).trip }));
        assert.equal(t.start, 'full'); assert.equal(t.pct, 25); assert.deepEqual(t.plugs, { 'lake house': true });
        assert.deepEqual([t.prefs.phevStart, t.prefs.phevPlugs], ['full', { 'lake house': true }], 'kept with the trip\u2019s settings (saved trips and templates)');
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      });
      const planned = async () => { await p.evaluate(() => __trip.find()); await p.waitForFunction(() => __trip.state().result?.plan.ok && !__trip.state().busy); return p.evaluate(() => { const r = __trip.state().result; return { gpm: r.opts.model.combGpm, stops: r.plan.stops.map(s => [s.c.d, s.buyGal]) }; }); };
      let full;
      await stage(at, 'gas-only fuel plan', async () => {
        full = await planned();
        assert.ok(Math.abs(full.gpm - 1 / 40) < 1e-9, 'the planner burns gas at 40 mpg everywhere');
        await p.evaluate(() => { __app.S.trip.phevStart = 'empty'; });
        assert.deepEqual(await planned(), full, 'the same stops with an empty battery: battery miles never stretch the gap');
        await p.evaluate(() => { __app.S.trip.phevStart = 'full'; });
      });
      const costs = async () => {
        await p.evaluate(() => __trip.step(__trip.steps.DEPART)); await p.waitForSelector('#tPhevCost');
        return p.evaluate(() => { const box = document.querySelector('#tPhevCost'), b = [...box.querySelectorAll('.kpis b')].map(x => x.textContent); return { b, text: box.innerText, trip: document.querySelector('.kpis.four b').textContent }; });
      };
      await stage(at, 'cost split', async () => {
        const c = await costs();
        assert.match(c.text, /gas[\s\S]*electricity[\s\S]*saved vs\. gas only/);
        const [gas, elec, saved] = c.b.map(x => +x.replace(/[^0-9.]/g, ''));
        assert.ok(elec > 0 && gas > 0 && saved > 0, JSON.stringify(c.b));
        assert.equal(c.trip, '$' + (gas + elec).toFixed(2), 'trip cost = gas + electricity');
        assert.match(c.text, /(\d+) mi on the battery \(26\.4 kWh\)/, 'two full batteries: leaving and after the lake house');
        assert.match(c.text, /Lake house: \+13\.2 kWh \(full\)/, 'two nights plugged in: a full refill'); assert.doesNotMatch(c.text, /stay length unknown/, 'the stay comes from your Head back time');
        const kwh = 26.4; assert.ok(Math.abs(elec - kwh * .15) < .011, 'electricity at your home rate');
        assert.equal(await p.locator('#tPhevCost [data-phev-hold]').count(), 0, 'all highway: no Hold tip');
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      });
      // phev-savings (owner, RAV4 Prime: "saved vs. gas only" −$0.60): a rate where the battery costs more than the gas
      // it saves says so, per mile and with the break-even rate, instead of a bare negative saving
      await stage(at, 'electricity dearer than gas', async () => {
        let c = await costs();
        assert.match(c.text, /Electricity counts the 13\.2 kWh you leave with, charged at home before the trip\./);
        assert.equal(await p.locator('#tPhevDear').count(), 0, 'cheap electricity: nothing to explain');
        await p.evaluate(() => { __app.S.homeKwhPrice = .6; }); c = await costs();
        assert.match(c.text, /more than gas only/); assert.doesNotMatch(c.text, /saved vs\. gas only/); assert.doesNotMatch(c.b.join(' '), /\u2212/, 'no minus sign');
        const [gas, elec, more] = c.b.map(x => +x.replace(/[^0-9.]/g, ''));
        assert.equal(c.trip, '$' + (gas + elec).toFixed(2), 'trip cost = gas + electricity');
        const m = c.text.match(/At your home rate \(\$0\.60\/kWh\) the battery costs more per mile than gas on this trip: ([\d.]+)\u00a2 a mile on electricity, ([\d.]+)\u00a2 on gas\. Electricity pays below \$(0\.\d\d)\/kWh\. Hold mode the whole way would cost \$([\d.]+) less and keep the charge\./);
        assert.ok(m, c.text); assert.ok(+m[1] > +m[2] && +m[3] < .6, JSON.stringify(m.slice(1)));
        assert.equal(m[4], more.toFixed(2), 'Hold the whole way saves what the battery lost');
        assert.ok(Math.abs(elec - 26.4 * .6) < .011, 'every kWh at your rate, the starting charge too');
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        await p.evaluate(() => { __app.S.homeKwhPrice = .15; });
      });
      await stage(at, 'unplugged at the lake house', async () => {
        await p.evaluate(() => __trip.step(__trip.steps.PARAMS)); await p.waitForSelector('#tPhev [data-plug]');
        await p.locator('#tPhev [data-plug]').uncheck(); assert.deepEqual(await p.evaluate(() => __app.S.trip.phevPlugs), {});
        const c = await costs();
        assert.match(c.text, /mi on the battery \(13\.2 kWh\)/, 'only the first day on the battery');
        assert.doesNotMatch(c.text, /Lake house: \+/);
        assert.deepEqual(errors, []);
      });
      await p.close();
    }
    console.log('phev-trip-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
