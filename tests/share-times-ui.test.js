// A shared .gasket file carries the trip's times and opening it restores them (owner on 0.0.642: "include times and also
// have the past times option for choosing exact times"). Times are absolute in trip.json, so the same moments come back.
// Times that have passed are never applied silently: the import asks Keep past times (Allow dates and times in the past,
// which exact times now have too) or Choose new times. Waits on state; each stage names itself.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const stage = async (where, name, fn) => { try { return await fn(); } catch (e) { const m = String(e && e.message), tag = '[' + where + '] ' + name + ': '; if (e && typeof e === 'object') { e.message = tag + m; if (e.stack) e.stack = String(e.stack).replace(m, tag + m); throw e; } throw new Error(tag + m); } };
const DAY = 86400000;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    // the phone's zone pinned per page (CI runs in UTC): shared times are absolute, so they read back as the same moments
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
          const legs = [{ sel: 0, alts: [raw(false)] }, { sel: 0, alts: [raw(true)] }], joined = Object.assign(Trip.joinRoutes(legs.map(l => l.alts[0])), { _sel: [0, 0] });
          const saved = { route: { stops: [{ ...points[0], label: 'Home', address: 'Home' }, { ...points[1], label: 'Lake house', address: 'Lake house' }, { ...points[0], label: 'Home', address: 'Home', ret: true }], legs }, alts: [joined], altSel: 0, altSure: true,
            trip: { returnTrip: true, backAuto: false, departNow: false, fuel: { mode: 'miles', miles: '120' }, milesLeft: '120', bufferMi: 20, minSave: 0, tankPrice: 4, altCompare: false, maxDetourMin: 10, trafficForecast: false }, stations: { official: [], google: [{ k: 0, list: [] }], kind: 'gas' }, savedT: Date.now() };
          A.KV.put('trips', 'trip|share-times', saved); A.KV.put('trips', 'index', [{ id: 'share-times', t: saved.savedT, mi: 2 * mi, n: 3 }]);
          const local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
          window.__local = local; window.__depart = Math.ceil((Date.now() + DAY) / 3600000) * 3600000; window.__back = __depart + 2 * DAY + 3 * 3600000;
          // a shared file opened by Android (MainActivity.readSharedFile): skip the native hand-off, keep the page's own steps
          window.__openFile = async (trip) => { const b = await TripFile.make(trip, 'x', { app: 't', title: 't' }); window.onSharedFile('t.gasket', TripFile.toBase64(b)); };
        }, DAY);
        await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="share-times"]');
        await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
        // Timing as the user sets it: leave tomorrow, head back two days later, planned departures and a rest stop's leave time
        await p.evaluate(() => { Object.assign(__app.S.trip, { departNow: false, depart: __local(__depart), backAuto: false, backAt: __local(__back), legDepartures: [__depart, __back] }); __app.save(); });
      });
      const exported = await stage(at, 'export carries the times', async () => {
        const f = await p.evaluate(async () => { const j = __trip.tripData(); j.stops[1].rest = { leaveAt: __depart + 3 * 3600000 }; const r = await TripFile.read(await TripFile.make(j, 'x', { app: 't', title: 't' })); return { trip: r.trip, depart: __depart, back: __back }; });
        const t = f.trip.times;
        assert.ok(t, 'trip.json has times');
        assert.equal(Date.parse(t.depart), f.depart, 'leaving, as an absolute time');
        assert.equal(t.returnTrip, true); assert.equal(t.backAuto, false);
        assert.equal(Date.parse(t.backAt), f.back, 'head back, as an absolute time');
        assert.deepEqual(t.legDepartures, [f.depart, f.back], 'planned departures');
        assert.equal(f.trip.stops[1].rest.leaveAt, f.depart + 3 * 3600000, 'a rest stop keeps its leave time');
        const summary = await p.evaluate(() => { try { return __trip.tripSummary ? __trip.tripSummary().join('\n') : null; } catch (e) { return null; } });
        if (summary != null) assert.match(summary, /Leaving .*heading back/, 'summary.txt says when');
        return f.trip;
      });
      await stage(at, 'import restores them', async () => {
        await p.evaluate(trip => { const t = __app.S.trip; t.depart = ''; t.backAt = ''; t.legDepartures = null; t.returnTrip = false; window.__openFile(trip); }, exported);
        await p.waitForSelector('#cfmYes'); await p.click('#cfmYes');   // Open this shared trip?
        await p.waitForFunction(() => __app.S.trip.depart && __app.S.trip.returnTrip);
        // no second question (times that haven't passed): the Open trip dialog goes and nothing replaces it
        await p.waitForFunction(() => !document.querySelector('#cfmYes'), null, { timeout: 5000 }).catch(() => { throw Error('a question stayed open: ' + 'see #cfmYes'); });
        const s = await p.evaluate(() => { const t = __app.S.trip; return { depart: Date.parse(t.depart), back: Date.parse(t.backAt), backAuto: t.backAuto, returnTrip: t.returnTrip, legs: t.legDepartures, allowPast: t.allowPast, want: [__depart, __back], asked: document.querySelector('#cfmYes') ? (document.querySelector('#cfmYes').closest('.cfm, [role=dialog], .sheet, div') || {}).innerText || 'dialog' : false }; });
        assert.equal(s.depart, s.want[0], 'leaving restored'); assert.equal(s.back, s.want[1], 'head back restored');
        assert.equal(s.returnTrip, true); assert.equal(s.backAuto, false); assert.deepEqual(s.legs, s.want);
        assert.equal(s.allowPast, undefined); assert.equal(s.asked, false, 'future times open without a question: ' + s.asked);
      });
      const past = { ...exported, times: { ...exported.times, depart: new Date(Date.now() - 3 * DAY).toISOString(), backAt: new Date(Date.now() - DAY).toISOString(), legDepartures: null } };
      await stage(at, 'past times: keep them', async () => {
        await p.evaluate(trip => window.__openFile(trip), past);
        await p.waitForSelector('#cfmYes'); await p.click('#cfmYes');
        await p.waitForFunction(() => document.querySelector('.cfm-btns #cfmNo') && /have passed/.test(document.body.innerText));
        assert.match(await p.innerText('#cfmYes'), /Keep past times/); assert.match(await p.innerText('#cfmNo'), /Choose new times/);
        await p.click('#cfmYes');
        await p.waitForFunction(() => __app.S.trip.allowPast === true);
        assert.equal(await p.evaluate(() => Date.parse(__app.S.trip.depart)), Date.parse(past.times.depart) - Date.parse(past.times.depart) % 60000);
      });
      await stage(at, 'Timing shows the past switch for exact times', async () => {
        await p.waitForFunction(() => !__trip.state().busy && __trip.state().route);
        await p.evaluate(() => __trip.step(__trip.steps.TIMING)); await p.waitForSelector('#tExactPast');
        assert.equal(await p.isChecked('#tExactPast'), true, 'on for the kept past times');
        assert.equal(await p.inputValue('#tDepart'), await p.evaluate(() => __app.S.trip.depart), 'the past leaving time shows');
        assert.equal(await p.evaluate(() => __trip.timesNeed ? __trip.timesNeed() : null), null, 'past times are accepted');
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        // off: a past time is no longer a time you can leave at
        await p.click('#tExactPast');
        assert.equal(await p.evaluate(() => __app.S.trip.allowPast), undefined);
        assert.equal(await p.inputValue('#tDepart'), '', 'off: the past time is not offered');
        await p.click('#tExactPast');
        assert.equal(await p.inputValue('#tDepart'), await p.evaluate(() => __app.S.trip.depart), 'on again: back');
        await p.fill('#tDepart', await p.evaluate(() => __local(Date.now() - 7 * 86400000))); await p.dispatchEvent('#tDepart', 'change');
        assert.notEqual(await p.inputValue('#tDepart'), '', 'a past time you type stays while the switch is on');
      });
      await stage(at, 'past times: choose new ones', async () => {
        await p.evaluate(trip => window.__openFile(trip), past);
        await p.waitForSelector('#cfmYes'); await p.click('#cfmYes');
        await p.waitForFunction(() => document.querySelector('.cfm-btns #cfmNo') && /have passed/.test(document.body.innerText));
        await p.click('#cfmNo');
        await p.waitForFunction(() => !document.querySelector('#cfmYes'));
        const s = await p.evaluate(() => ({ depart: __app.S.trip.depart, backAt: __app.S.trip.backAt, allowPast: __app.S.trip.allowPast }));
        assert.deepEqual(s, { depart: '', backAt: '', allowPast: undefined }, 'nothing past is kept; Timing asks for new times');
        assert.deepEqual(errors, []);
      });
      await p.close();
    }
    console.log('share-times-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
