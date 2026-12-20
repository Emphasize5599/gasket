// A round trip's Head back time is when the way back starts, in the plan and the itinerary (owner on 0.0.641: "looking at
// the itinerary, it also looks like it did not consider my specified times for heading back"). The time reached only the
// traffic forecast (trafficWait); plan clocks and the itinerary (Trip.scheduleTimeline) read opts.waits, which held
// rest-stop times only, so the way back left the minute you arrived. Also: a shared .gasket kept the stops but not which
// one is the way back, so the trip opened from it wasn't a round trip. Waits on state; each stage names itself.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const stage = async (where, name, fn) => { try { return await fn(); } catch (e) { const m = String(e && e.message), tag = '[' + where + '] ' + name + ': '; if (e && typeof e === 'object') { e.message = tag + m; if (e.stack) e.stack = String(e.stack).replace(m, tag + m); throw e; } throw new Error(tag + m); } };
const DAY = 86400000;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    // 0.0.643: CI runs in UTC. The itinerary shows each leg in its place's zone (the route is in Central time), so the phone's
    // zone is pinned per page and never the route's: the same moment must read the same there whatever the phone's zone.
    for (const [width, timezoneId] of [[320, 'UTC'], [448, 'America/Denver']]) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, timezoneId }), errors = [], at = width + 'px ' + timezoneId;
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await stage(at, 'round-trip fixture', async () => {
        await p.route(/^https?:\/\//, r => r.abort());
        await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
        await require('./onboarding-ui')(p);
        await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
        await p.evaluate(DAY => {
          const A = __app, S = A.S; S.hereTraffic = false; S.googleTraffic = false; S.limitLookup = false; S.walmartPlus = false; Garage.speedFn = () => null;
          RouteWx.forRoute = async () => ({ hazards: [], stats: { points: 2, weather: 2, errors: 0 }, temperatures: [] });
          const points = [{ lat: 34, lng: -92 }, { lat: 35.4, lng: -92 }], mi = Trip.hav(...points);
          const raw = reverse => ({ description: reverse ? 'Return' : 'Outward', distanceMeters: mi * 1609.344, duration: Math.round(mi / 60 * 3600) + 's', polyline: { encodedPolyline: Trip.encodePolyline(reverse ? points.slice().reverse() : points) }, legs: [{ duration: Math.round(mi / 60 * 3600) + 's', distanceMeters: mi * 1609.344, steps: [] }] });
          const legs = [{ sel: 0, alts: [raw(false)] }, { sel: 0, alts: [raw(true)] }], joined = Object.assign(Trip.joinRoutes(legs.map(l => l.alts[0])), { _sel: [0, 0] }), model = Trip.buildRoute(joined, Garage.carModel());
          const stations = [30, 70, 160].map((d, i) => ({ id: 'hb:' + i, name: 'Exxon', brand: 'exxon', ...model.pointAt(d), prices: { regular: { price: 3.2, updated: Date.now(), observedAt: Date.now() } }, detourExact: true, detourMi: .1 }));
          const local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16), depart = Math.ceil((Date.now() + DAY) / 3600000) * 3600000;
          window.__back = depart + 2 * DAY + 3 * 3600000;   // two days at the destination, then 3 hours more
          window.__timing = { depart: local(depart), backAt: local(__back) };
          const zone = 'America/Chicago', saved = { route: { stops: [{ ...points[0], label: 'Home', timeZone: zone }, { ...points[1], label: 'Lake house', timeZone: zone }, { ...points[0], label: 'Home', ret: true, timeZone: zone }], legs }, alts: [joined], altSel: 0, altSure: true,
            trip: { returnTrip: true, backAuto: false, backAt: local(__back), departNow: false, depart: local(depart), fuel: { mode: 'miles', miles: '120' }, milesLeft: '120', bufferMi: 20, minSave: 0, tankPrice: 4, altCompare: false, maxDetourMin: 10, trafficForecast: false },
            stations: { official: stations, google: [{ k: 0, list: stations }], kind: 'gas' }, savedT: Date.now() };
          A.KV.put('trips', 'trip|head-back', saved); A.KV.put('trips', 'index', [{ id: 'head-back', t: saved.savedT, mi: 2 * mi, n: 3 }]);
        }, DAY);
        await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="head-back"]');
        await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
        // Timing: leave tomorrow, Head back two days later (what the Timing step's fields write)
        await p.evaluate(() => { Object.assign(__app.S.trip, { departNow: false, depart: __timing.depart, backAuto: false, backAt: __timing.backAt }); __app.save(); });
        assert.equal(await p.evaluate(() => __app.S.trip.returnTrip && !__app.S.trip.backAuto && !!__app.S.trip.backAt), true, 'a round trip with a Head back time');
      });
      const check = async label => {
        const s = await p.evaluate(() => { const r = __trip.state().result, rows = r.schedule && r.schedule.length ? r.schedule : Trip.scheduleTimeline(r.opts, r.plan), ends = r.opts.model.legEnds;
          return { ok: r.plan.ok, waits: r.opts.waits, returnD: ends[0], rows: rows.map(x => ({ depart: x.depart, arrive: x.arrive })), back: __back }; });
        assert.ok(s.ok, label + ': plans');
        assert.ok(s.waits.some(w => Math.abs(w.d - s.returnD) < .001 && w.at === s.back), label + ': the plan waits for your Head back time: ' + JSON.stringify(s.waits));
        assert.ok(s.rows[0].arrive < s.back, label + ': you get there first');
        assert.equal(s.rows[1].depart, s.back, label + ': the way back leaves at your time, not when you arrive (' + new Date(s.rows[1].depart).toISOString() + ')');
      };
      await stage(at, 'plan and itinerary', async () => {
        await p.evaluate(() => __trip.find()); await p.waitForFunction(() => __trip.state().result?.plan.ok && !__trip.state().busy);
        await check('first plan');
        await p.evaluate(() => __trip.step(__trip.steps.DEPART)); await p.waitForSelector('#tItinerary');
        await p.click('#tItinerary summary');
        const leave = await p.evaluate(() => { const z = { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone: 'America/Chicago' }; return new Date(__back).toLocaleString([], z); });
        const leg2 = await p.innerText('#tItinerary [data-schedule-leg="1"]');
        assert.ok(leg2.includes('Leave ' + leave), 'the itinerary shows the way back leaving at your time: ' + JSON.stringify(leg2.slice(0, 300)) + ' expected Leave ' + leave);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      });
      await stage(at, 'replans keep it', async () => {
        // a replan from the same settings (as the traffic pass, a refresh or the automatic trip do: makeBaseOpts)
        await p.evaluate(() => __trip.find()); await p.waitForFunction(() => __trip.state().result?.plan.ok && !__trip.state().busy);
        await check('replanned');
      });
      await stage(at, 'shared file keeps the way back', async () => {
        const shared = await p.evaluate(async () => { const f = await TripFile.read(await TripFile.make(__trip.tripData(), 'x', { app: 't', title: 't' })); return f.trip.stops.map(s => !!s.ret); });
        assert.deepEqual(shared, [false, false, true], 'the way back is marked in trip.json');
        assert.deepEqual(errors, []);
      });
      await p.close();
    }
    console.log('head-back-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
