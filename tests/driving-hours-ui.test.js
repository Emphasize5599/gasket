// Truck drivers' hours on the pages (drivinghoursui.js), 320 and 448 px: the Garage choice, the hours-left form, the stops
// proposed and added to the trip, a slower road read as traffic, hours that don't carry over, a pickup that is asked, and rules
// off. Then a time-window plan. The clocks themselves: driving-hours. HOURS_SHOTS=<folder> saves screenshots.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined }), shots = process.env.HOURS_SHOTS;
  try {
    for (const width of [320, 448]) {
      const p = await browser.newPage({ viewport: { width, height: shots ? 1900 : 900 } }), errors = [], st = (f, a) => p.evaluate(f, a), ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
      const fits = async what => assert.equal(await st(() => document.documentElement.scrollWidth > innerWidth), false, what + ' fits ' + width + ' px'), shot = async (name, sel) => { if (!shots) return; const e = p.locator(sel).first(); await e.scrollIntoViewIfNeeded(); await p.waitForTimeout(350); await e.screenshot({ path: path.join(shots, name + '-' + width + '.png') }); };
      const planned = async () => { await st(() => __trip.step(7)); await st(() => __trip.find()); await p.waitForFunction(() => __trip.result() && !__trip.state().busy); await p.waitForSelector('#tsHours'); };
      p.on('pageerror', e => errors.push(e.stack));
      // traffic answered here: __slow = how many times longer every road takes
      await p.addInitScript(() => { let real; Object.defineProperty(window, 'TrafficFlow', { configurable: true, get: () => real, set(v) { const init = v.init; v.init = function () { const t = init.apply(this, arguments), on = t.enabled; window.__reads = []; t.enabled = () => !!window.__slow || on.call(t); const prep = t.prepare, ask = t.forecast, row = (m, o) => { __reads.push(o && o.phase); return { rows: [{ from: 0, to: m.totalMi, seconds: m.durationSec * __slow, freeMph: 60 }], seconds: m.durationSec * __slow, baseSeconds: m.durationSec, coverage: 1, at: Date.now() }; }; t.prepare = async function (raw, base, depart, o) { return window.__slow ? Traffic.overlay(base, row(base, o)) : prep.apply(t, arguments); }; t.forecast = async function (m, d, o) { return window.__slow ? row(m, o) : ask.apply(t, arguments); }; return t; }; real = v; } }); });
      await require('./driving-hours-setup')(p, width === 448);

      // Garage: a semi follows the freight rules unless you say otherwise
      const garage = await st(() => { const c = Garage.car(), box = document.createElement('div'); box.innerHTML = DrivingHoursUI.garageHtml(c); document.body.append(box); const s = box.querySelector('#gHoursRules'), out = [s.value, [...s.options].map(o => o.textContent)]; let n = 0; DrivingHoursUI.garageBind(c, () => n++); s.value = 'none'; s.onchange(); out.push(c.hoursRules, n, DrivingHours.rule(c)); delete c.hoursRules; box.remove(); return out; });
      assert.deepEqual(garage, ['freight', ['US freight', 'None'], 'none', 1, 'none']); assert.equal(await st(() => DrivingHoursUI.garageHtml({ type: 'car' })), '', 'a car is never asked');

      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="long"]'); await ready(); await st(() => __trip.step(1)); await p.click('#gEdit'); await p.waitForSelector('.car-edit #gHoursRules'); assert.equal(await p.inputValue('#gHoursRules'), 'freight'); await fits('the editor'); await shot('garage', '.car-edit label:has(#gHoursRules)'); if (shots) await p.screenshot({ path: path.join(shots, 'garage-page-' + width + '.png') });
      await p.selectOption('#gHoursRules', 'none'); assert.equal(await p.inputValue('#gHoursRules'), 'none'); await p.selectOption('#gHoursRules', 'freight'); await p.click('.car-edit #gSave'); await p.waitForSelector('.car-edit', { state: 'detached' }); assert.equal(await st(() => Garage.car().hoursRules), 'freight'); await st(() => { delete Garage.car().hoursRules; });
      await st(() => __trip.step(3)); await p.click('[data-truck-retry]'); await ready();
      // rules off: the plan has no hours in it at all
      await st(() => { __app.S.trip.departNow = false; const d = new Date(Date.now() + 86400000); d.setHours(6, 0, 0, 0); __app.S.trip.depart = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); Garage.car().hoursRules = 'none'; __trip.step(10); }); assert.equal(await p.locator('#tHours,#tHoursAsk').count(), 0);
      const plan = () => st(() => { const r = __trip.result(); return { stops: r.plan.stops.map(s => [s.c.station.id, Math.round(s.buyGal * 10)]), cost: Math.round(r.plan.totals.net * 100), holds: r.opts.holds || null, min: Math.round((Trip.scheduleTimeline(r.opts, r.plan)[0].arrive - r.opts.rewardDepartAt) / 60000) }; });
      await st(() => __trip.step(7)); await st(() => __trip.find()); await p.waitForFunction(() => __trip.result() && !__trip.state().busy); assert.equal(await p.locator('#tsHours').count(), 0); assert.equal(await p.innerText('#tNext'), 'Next'); const off = await plan(); assert.equal(off.holds, null);

      // Timing asks, and won't go on without an answer
      await st(() => { delete Garage.car().hoursRules; __trip.step(3); __trip.step(10); const s = document.querySelector('#tHours'); if (!s) { document.querySelectorAll('[id^=tpS]').forEach(e => e.remove()); } }); await p.waitForSelector('#tHours');
      assert.equal(await st(() => __trip.timesNeed().id), 'tHours'); assert.match(await p.innerText('#tHours'), /60 hours in 7 days or 70 hours in 8 days[\s\S]*This is a plan, not a log/); assert.equal(await p.locator('#tHours .on').count(), 0, 'nothing assumed');
      await p.click('[data-hours-pick="typed"]'); for (const [k, v] of [['driveH', 9], ['shiftH', 12], ['shiftM', 30]]) await p.fill('[data-hours-f="' + k + '"]', String(v)); assert.equal(await st(() => __trip.timesNeed().id), 'tHours', 'the break is still missing');
      await p.fill('[data-hours-f="brkH"]', '12'); assert.equal(await st(() => !!__trip.timesNeed()), true, 'more than the rules allow'); await p.fill('[data-hours-f="brkH"]', '7'); assert.equal(await st(() => __trip.timesNeed()), null); await fits('the form'); await shot('timing-typed', '#tHours');
      await p.click('[data-hours-pick="fresh"]'); assert.match(await p.innerText('#tHours'), /driving 11 h · shift 13 h 45 min · break due in 8 h/); await shot('timing-fresh', '#tHours');

      // Stops: the fuel stop is held for the break, and the 10-hour stop has a backup and a decision point
      await planned(); await p.waitForFunction(() => /Suggested/.test(document.querySelector('#tsHours').innerText) && !/Looking for/.test(document.querySelector('#tsHours').innerText)); let text = await p.innerText('#tsHours'); const on = await plan();
      assert.deepEqual(on.stops, off.stops, 'the same fuel stops at the same prices'); assert.equal(on.cost, off.cost); assert.deepEqual(on.holds, { m420: 30 }); assert.ok(on.min > off.min && on.min - off.min < 30);
      assert.match(text, /Stay 30 min in one go here: it counts as your break/); assert.match(text, /10-hour stop · Ridge Truck Stop Exxon/); assert.match(text, /Backup: Prairie Rest Area[^\n]*about (4|5)\d min earlier/); assert.match(text, /Decide before that exit, about .* As planned you.d reach Ridge Truck Stop Exxon with \d+ min to spare/); assert.match(text, /can.t know whether a lot is full/); assert.match(text, /60 hours in 7 days/); assert.match(text, /This is a plan, not a log/); assert.doesNotMatch(text, /Car Park/);
      await fits('the proposal'); await shot('stops-proposed', '#tsHours'); assert.equal(await p.innerText('#tNext'), 'Add driving-hours stops');

      // added, on a road that turns out slower: the stop moves to where the hours still reach
      const slow = width === 448; if (slow) await st(() => { __slow = 1.08; }); await p.click('#tNext'); await p.waitForFunction(() => !__trip.hours.busy() && document.querySelector('#tsHours'), null, { timeout: 60000 });
      const rests = await st(() => __trip.state().route.stops.filter(s => s.rest).map(s => ({ name: s.rest.site.name, kind: s.rest.hours.kind, backup: s.rest.hours.backup && s.rest.hours.backup.name, pending: !!s.rest.pendingTiming }))), h = await st(() => { const h = __trip.hours.get(__trip.result()); return { ok: h.plan.ok, more: h.plan.stops.length, spare: h.plan.rows.filter(r => r.event.rest).map(r => [DrivingHours.first(r.before).left, r.minutes]) }; });
      const offs = rests.filter(r => r.kind === 'off'); assert.deepEqual([h.ok, h.more, offs.length, rests.some(r => r.pending)], [true, 0, 1, false], JSON.stringify([rests, h])); h.spare.forEach(([left, stay], i) => { if (rests[i].kind === 'off') { assert.ok(left >= 15, 'at least the margin: ' + left); assert.ok(stay >= 615 && stay <= 625, 'ten hours and the checks: ' + stay); } });
      if (slow) { assert.ok(await st(() => __reads.includes('driving-hours')), 'read for these stops'); assert.equal(offs[0].name, 'Prairie Rest Area'); } else assert.deepEqual([offs[0].name, offs[0].backup], ['Ridge Truck Stop Exxon', 'Prairie Rest Area']);
      text = await p.innerText('#tsHours'); assert.match(text, /This trip fits your hours/); assert.equal(await p.innerText('#tNext'), 'Next'); await fits('the added stops'); await shot('stops-added', '#tsHours');

      // Departure says it too
      await st(() => { __slow = 0; __trip.step(9); }); await p.waitForSelector('#tdHours'); assert.match(await p.innerText('#tdHours'), /10-hour stop[\s\S]*60 hours in 7 days[\s\S]*This is a plan, not a log/); assert.equal(await p.locator('#tdHours [data-hours-add]').count(), 0); await fits('Departure'); await shot('depart', '#tdHours');

      // hours are for this trip, truck and day only
      assert.equal(await st(() => { const t = __app.S.trip, d = t.depart; t.depart = new Date(Date.parse(d) + 3 * 86400000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16); const n = __trip.timesNeed(); t.depart = d; return n && n.id; }), 'tHours'); assert.equal(await st(() => __trip.timesNeed()), null); assert.ok(await st(() => LeaveTrip.DROP.includes('hoursLeft')));
      await st(() => { __trip.close(); __trip.startNew(); }); assert.equal(await st(() => __app.S.trip.hoursLeft), undefined);
      assert.deepEqual(errors, []); await p.close();
    }

    { // a pickup towing for work is asked in Timing; then a time-window plan leaves room for the 10 hours
      const p = await browser.newPage({ viewport: { width: 320, height: shots ? 1900 : 950 }, timezoneId: 'UTC' }), errors = [], st = (f, a) => p.evaluate(f, a); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await p.route(/^https?:\/\//, r => r.abort()); await p.addInitScript(() => { window.__skipHazardRulesStep = true; }); await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p); await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await st(() => {
        const A = __app, S = A.S, H = 3600000, iso = t => new Date(t).toISOString(), start = Math.ceil((Date.now() + 2 * 86400000) / 86400000) * 86400000 + 12 * H;
        S.limitLookup = false; S.googleTraffic = false; S.hereTraffic = false; S.speed.rule = { on: false }; S.apiKey = 'TEST'; S.walmartPlus = false; S.cars.forEach(c => c.tires = { aired: Date.now(), spare: { kind: 'none' } }); A.siteOn = () => false; window.PointZone = { resolve: () => 'UTC' };
        const fetch = A.N.fetchJson; A.N.fetchJson = (id, u) => { if (u.includes('timezone=auto')) { const n = new URL(u).searchParams.get('latitude').split(',').length; onNativeResult(id, { body: JSON.stringify(n === 1 ? { timezone: 'UTC' } : Array.from({ length: n }, () => ({ timezone: 'UTC' }))) }); } else fetch(id, u); };
        const pts = [{ lat: 34, lng: -92 }, { lat: 34.5, lng: -92 }], raw = { description: 'Leg 1', tollsAsked: true, distanceMeters: 30 * 1609.344, duration: 36000 + 's', polyline: { encodedPolyline: Trip.encodePolyline(pts) }, legs: [{ distanceMeters: 30 * 1609.344, duration: 36000 + 's', steps: [] }] }, route = { stops: pts.map((q, i) => ({ ...q, label: ['Start', 'Lake'][i], timeZone: 'UTC' })), legs: [{ sel: 0, alts: [raw] }] }, joined = Object.assign(Trip.joinRoutes([raw]), { _sel: [0] });
        const cfg = { enabled: true, clockVersion: 2, planningMode: 'overnight', priority: 'cost', confirmedPriority: 'cost', noLeave: [], destinations: [{}], windowTimes: { zones: ['UTC', 'UTC'], depart: { start: iso(start - 5 * 60000), end: iso(start + 30 * 60000) }, arrival: { start: iso(start), end: iso(start + 30 * H) } } };
        const trip = { windowPlan: cfg, truckRoads: 'car', depart: iso(start), departNow: false, returnTrip: false, fuel: { mode: 'pct', pct: '100' }, milesLeft: '500', bufferMi: 20, bufferFloor: 20, minSave: 0, tankPrice: 4, trafficForecast: false, altCompare: false };
        A.KV.put('trips', 'trip|win', { route, alts: [joined], altSel: 0, altSure: true, trip, stations: { official: [], google: [{ k: 0, list: [] }], kind: 'gas' }, savedT: Date.now() }); A.KV.put('trips', 'index', [{ id: 'win', t: Date.now(), mi: 30, n: 2 }]); window.__restAutoSearch = window.__hoursAutoSearch = false; RouteWx.forRoute = async () => ({ hazards: [], stats: { points: 1, weather: 1, errors: 0 }, temperatures: [] });
        const c = Garage.car(); c.use = 'commercial'; c.useKind = 'light';
      });
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="win"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); await st(() => __trip.step(__trip.steps.TIMING)); await p.waitForSelector('#tHoursAsk'); assert.equal(await st(() => __trip.timesNeed()), null, 'asked, not required'); if (shots) await p.locator('#tHoursAsk').screenshot({ path: path.join(shots, 'timing-ask-320.png') });
      await p.click('[data-hours-rule="freight"]'); await p.waitForSelector('#tHours'); assert.equal(await st(() => Garage.car().hoursRules), 'freight'); await p.click('[data-hours-pick="typed"]'); for (const [k, v] of [['driveH', 5], ['shiftH', 10], ['brkH', 8]]) await p.fill('[data-hours-f="' + k + '"]', String(v)); assert.equal(await st(() => __trip.timesNeed()), null);
      await st(() => __trip.step(5)); await p.waitForSelector('[data-tw-slot]'); await p.click('#twYes'); await p.waitForSelector('#tCompare, #twYes'); if (!await p.locator('#tCompare').count()) { await p.click('#twYes'); await p.waitForSelector('#tCompare'); }
      await p.click('#tNext'); await p.waitForFunction(() => __trip.state().result?.schedule && !__trip.state().busy, null, { timeout: 45000 }); const s = await st(() => { const x = __trip.state().result.schedule[0]; return { min: (x.arrive - x.depart) / 60000, rests: (x.restParts || []).filter(q => q.kind === 'rest').map(q => [q.hours, q.minutes]) }; });
      assert.deepEqual(s.rests, [['off', 615]], 'the 10 hours, not a nightly rest as well'); assert.ok(Math.abs(s.min - 1215) <= 6, '10 h of driving and one 10-hour stop: ' + s.min); assert.deepEqual(errors, []); await p.close();
    }
    console.log('driving-hours-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
