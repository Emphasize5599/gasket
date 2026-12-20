// Daytime rests in the Timing dropdown (0.0.646, TODO 75; owner chose: keep Hours I won't leave, under Advanced).
// Timing → Daytime rests → the windows page has the daytime rest settings and a collapsed Advanced tile with your
// Hours I won't leave (kept, still saved) → the itinerary, plan and Stops count the rests; Stops lists them with the times
// your windows allow and looks for places only when you ask. Then the combined mode and back. The phone's zone is pinned
// per page (UTC, America/Denver); the route's places are in UTC. Waits on state; each stage names itself.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const stage = async (where, name, fn) => { try { return await fn(); } catch (e) { const m = String(e && e.message), tag = '[' + where + '] ' + name + ': '; if (e && typeof e === 'object') { e.message = tag + m; if (e.stack) e.stack = String(e.stack).replace(m, tag + m); throw e; } throw new Error(tag + m); } };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const [width, timezoneId] of [[320, 'UTC'], [448, 'America/Denver']]) {
      const p = await browser.newPage({ viewport: { width, height: 950 }, timezoneId }), errors = [], at = width + 'px ' + timezoneId;
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await stage(at, 'fixture', async () => {
        await p.route(/^https?:\/\//, r => r.abort()); await p.addInitScript(() => { window.__skipHazardRulesStep = true; });
        await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p);
        await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
        await p.evaluate(() => {
          const A = __app, S = A.S, H = 3600000, M = 60000, iso = t => new Date(t).toISOString(), start = Math.ceil((Date.now() + 2 * 86400000) / 86400000) * 86400000 + 12 * H;
          S.limitLookup = false; S.googleTraffic = false; S.hereTraffic = false; S.speed.rule = { on: false }; S.apiKey = 'TEST'; S.walmartPlus = false; S.cars.forEach(c => c.tires = { aired: Date.now(), spare: { kind: 'none' } }); A.siteOn = () => false;
          window.PointZone = { resolve: () => 'UTC' }; const fetch = A.N.fetchJson; A.N.fetchJson = (id, u) => { if (u.includes('timezone=auto')) { const n = new URL(u).searchParams.get('latitude').split(',').length; onNativeResult(id, { body: JSON.stringify(n === 1 ? { timezone: 'UTC' } : Array.from({ length: n }, () => ({ timezone: 'UTC' }))) }); } else fetch(id, u); };
          // a slow 30-mile road (10 h): rests depend on driving time only, never on fuel
          const pts = [{ lat: 34, lng: -92 }, { lat: 34.5, lng: -92 }], raw = { description: 'Leg 1', tollsAsked: true, distanceMeters: 30 * 1609.344, duration: 10 * 3600 + 's', polyline: { encodedPolyline: Trip.encodePolyline(pts) }, legs: [{ distanceMeters: 30 * 1609.344, duration: 10 * 3600 + 's', steps: [] }] };
          const route = { stops: pts.map((q, i) => ({ ...q, label: ['Start', 'Lake'][i], timeZone: 'UTC' })), legs: [{ sel: 0, alts: [raw] }] }, joined = Object.assign(Trip.joinRoutes([raw]), { _sel: [0] });
          const cfg = { enabled: false, clockVersion: 2, planningMode: 'windows', priority: 'cost', confirmedPriority: 'cost', noLeave: [{ from: '01:00', to: '05:00', night: '' }], destinations: [{}],
            windowTimes: { zones: ['UTC', 'UTC'], depart: { start: iso(start - 5 * M), end: iso(start + 30 * M) }, arrival: { start: iso(start), end: iso(start + 14 * H) } } };
          const trip = { windowPlan: cfg, depart: iso(start), departNow: false, returnTrip: false, fuel: { mode: 'pct', pct: '100' }, milesLeft: '500', bufferMi: 20, bufferFloor: 20, minSave: 0, tankPrice: 4, trafficForecast: false, altCompare: false };
          A.KV.put('trips', 'trip|day-rests', { route, alts: [joined], altSel: 0, altSure: true, trip, stations: { official: [], google: [{ k: 0, list: [] }], kind: 'gas' }, savedT: Date.now() }); A.KV.put('trips', 'index', [{ id: 'day-rests', t: Date.now(), mi: 30, n: 2 }]);
          window.__day = { start };
          window.__restAutoSearch = false;   // onboarding-ui turns it on for every UI test; here the app's own rule: search only when asked
          RouteWx.forRoute = async () => ({ hazards: [], stats: { points: 1, weather: 1, errors: 0 }, temperatures: [] });
        });
        await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="day-rests"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
      });
      await stage(at, 'Timing dropdown', async () => {
        await p.evaluate(() => __trip.step(__trip.steps.TIMING)); await p.waitForSelector('#twPlanningMode');
        assert.deepEqual(await p.locator('#twPlanningMode option').allTextContents(), ['Use exact times', 'Choose within time windows', 'Daytime rests', 'Overnight rests', 'Overnight + daytime rests']);
        await p.selectOption('#twPlanningMode', 'daytime');   // priority confirmed + a route: the windows page opens
        await p.waitForSelector('#twDaytime');
        const plan = await p.evaluate(() => __app.S.trip.windowPlan);
        assert.equal(plan.enabled, true); assert.equal(plan.planningMode, 'windows', 'not overnight planning'); assert.equal(plan.daytime.on, true);
      });
      await stage(at, 'windows page', async () => {
        assert.equal(await p.inputValue('#twDayEvery'), '4'); assert.equal(await p.inputValue('#twDayMin'), '45');
        assert.equal(await p.evaluate(() => document.querySelector('#twAdvanced').open), false, 'Advanced starts collapsed');
        assert.match(await p.innerText('#twAdvanced summary'), /Hours I won.t leave · 1 rule/, 'the collapsed tile says your rule is there');
        await p.click('#twAdvanced summary'); assert.equal(await p.locator('#twNoLeave [data-tw-nl]').count(), 1);
        assert.equal(await p.locator('#onSettings').count(), 0, 'no nightly rest settings in daytime mode');
        await p.fill('#twDayEvery', '3'); await p.dispatchEvent('#twDayEvery', 'input'); await p.dispatchEvent('#twDayEvery', 'change');
        await p.waitForFunction(() => document.querySelectorAll('#twSchedule .ws-rest').length >= 3, null, { timeout: 8000 }).catch(() => { throw Error('the itinerary shows the three rests (3 h, 6 h, 9 h of a 10 h drive)'); });
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
        assert(await p.isEnabled('#twSave'), await p.innerText('#twError').catch(() => ''));
        await p.click('#twSave'); await p.waitForFunction(() => __app.S.trip.windowPlan.daytime && __app.S.trip.windowPlan.daytime.every === 180);
        const plan = await p.evaluate(() => __app.S.trip.windowPlan);
        assert.deepEqual(plan.daytime, { on: true, every: 180, minutes: 45 }); assert.equal(plan.noLeave.length, 1, 'Hours I won\u2019t leave kept');
      });
      await stage(at, 'plan counts the rests', async () => {
        await p.evaluate(() => __trip.step(5)); await p.waitForSelector('[data-tw-slot]');
        await p.click('#twYes');   // approve the reviewed hours; one leg, so Compare follows
        await p.waitForSelector('#tCompare, #twYes'); if (!await p.locator('#tCompare').count()) { await p.click('#twYes'); await p.waitForSelector('#tCompare'); }
        await p.click('#tNext');
        await p.waitForFunction(() => __trip.state().result?.schedule && !__trip.state().busy, null, { timeout: 45000 });
        const s = await p.evaluate(() => __trip.state().result.schedule[0]);
        assert.ok(Math.abs((s.arrive - s.depart) / 60000 - (600 + 3 * 45)) <= 6, 'ten hours of driving and three 45-minute rests: ' + (s.arrive - s.depart) / 60000);
      });
      await stage(at, 'Stops lists them; places only when asked', async () => {
        await p.evaluate(() => __trip.step(7)); await p.waitForSelector('#tDaytimeRests');
        assert.equal(await p.locator('#tDaytimeRests [data-day-rest]').count(), 3);
        const text = await p.innerText('#tDaytimeRests');
        assert.match(text, /About mile \d+ · 45 min/); assert.match(text, /Arrive about .* your windows allow .* to /, 'arrival estimate with its range');
        assert.equal(await p.locator('[data-rest-tile] [data-rest-find]').count(), 1, 'no rest search has run by itself');
        await p.click('#tDayFind'); assert.equal(await p.isDisabled('#tDayFind'), true);
        await p.waitForFunction(() => !document.querySelector('[data-rest-tile] [data-rest-find]'), null, { timeout: 8000 }).catch(() => { throw Error('asking starts the rest finder'); });
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      });
      await stage(at, 'combined mode and back', async () => {
        await p.evaluate(() => __trip.step(__trip.steps.TIMING)); await p.waitForSelector('#twPlanningMode');
        assert.equal(await p.inputValue('#twPlanningMode'), 'daytime');
        await p.evaluate(() => { const s = document.querySelector('#twPlanningMode'); s.value = 'both'; s.dispatchEvent(new Event('change')); });
        await p.waitForFunction(() => __app.S.trip.windowPlan.planningMode === 'overnight' && __app.S.trip.windowPlan.daytime.on === true);
        await p.waitForSelector('#onSettings'); assert.equal(await p.locator('#twDaytime').count(), 1, 'both rest kinds on one page');
        await p.click('.sub-page .sub-back'); await p.evaluate(() => __trip.step(__trip.steps.TIMING)); await p.waitForSelector('#twPlanningMode');
        await p.evaluate(() => { const s = document.querySelector('#twPlanningMode'); s.value = 'windows'; s.dispatchEvent(new Event('change')); });
        await p.waitForFunction(() => __app.S.trip.windowPlan.planningMode === 'windows' && __app.S.trip.windowPlan.daytime.on === false);
        assert.equal(await p.evaluate(() => __app.S.trip.windowPlan.daytime.every), 180, 'your rest settings stay for next time');
        assert.deepEqual(errors, []);
      });
      await p.close();
    }
    console.log('daytime-rests-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
