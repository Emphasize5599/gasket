// Time windows belong to one trip and to the legs it really has (owner's 12-25 log: "arriving 52 hours early").
const assert = require('node:assert/strict'), { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 360, height: 900 } }), errors = [], noon = await p.clock.install({ time: new Date('2027-01-02T12:20:00Z') }) /* near midnight the arrival window leaves no room to sleep, and the app rightly says so */, ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
    p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p); await p.evaluate(() => { __v.status = { ok: true, data: { state: 'ready' } }; window.PointZone = { resolve: () => 'UTC' }; });
    await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="three"]'); await ready(); await p.evaluate(() => __trip.step(3)); await p.click('[data-truck-retry]'); await ready();
    const plan = () => p.evaluate(() => { const at = h => new Date(Date.now() + h * 3600000).toISOString(); __app.S.trip.windowPlan = { enabled: true, mode: 'depart', planningMode: 'overnight', overnight: { preferred: 540, minimum: 480, overrides: [{ night: '2026-12-25' }] }, clockVersion: 2, windowTimes: { depart: { start: '', end: at(20) }, arrival: { start: at(90), end: at(96) }, zones: ['UTC', 'UTC', 'UTC'] }, destinations: [{}, {}], visualStarts: [1, 2], driveThroughNights: { a: ['2026-12-12'] }, noLeave: [{ from: '22:00', to: '05:00', night: '' }, { from: '22:00', to: '05:00', night: '2026-12-26' }] }; });

    // every stop has its road: the windows page opens
    await plan(); await p.evaluate(() => __trip.step(10)); await p.click('#twConfigure'); await p.waitForSelector('#twSchedule .ws-day'); assert.equal(await p.locator('#twSchedule .ws-problems').count(), 0); await p.evaluate(() => document.querySelector('.sub-page .sub-back').click()); await p.waitForSelector('#twSchedule', { state: 'detached' });

    // one road for two stops: no page with an empty second leg, the routes are asked for again, each stop gets its own
    await p.evaluate(() => { __trip.state().route.legs = null; __trip.step(10); }); await p.click('#twConfigure'); await p.waitForFunction(() => { const s = __trip.state(); return s.step === 3 && s.model && !s.busy && s.route.legs && s.route.legs.length === 2; }); assert.equal(await p.locator('#twSchedule').count(), 0);

    // a new trip: how you plan stays, the other trip's dates don't
    await plan(); await p.evaluate(() => { __app.S.trip.legDepartures = [1, 2]; __trip.startNew(); });
    const c = await p.evaluate(() => ({ w: __app.S.trip.windowPlan, l: __app.S.trip.legDepartures })); assert.equal(c.l, null); assert.equal(c.w.enabled, true); assert.equal(c.w.planningMode, 'overnight'); assert.equal(c.w.overnight.preferred, 540); assert.deepEqual(c.w.overnight.overrides, []);
    assert.deepEqual(c.w.noLeave, [{ from: '22:00', to: '05:00', night: '' }]); for (const k of ['windowTimes', 'clockVersion', 'visualStarts', 'driveThroughNights', 'start', 'end', 'otherStart', 'otherEnd']) assert.equal(c.w[k], undefined, k); assert.deepEqual(c.w.destinations, []);
    assert.deepEqual(errors, []); console.log('window-stale-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
