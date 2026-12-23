// Were roads closed to trucks checked? On Route, Hazards and the truck page on Departure (tripui.js, truckrouteui.js), at 320 and
// 448 px, for each thing the truck map can say: checked, adding, not_checked, or nothing. The router and Google are made up.
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright'), SHOTS = process.env.TRUCK_SHOTS;
const SAYS = { checked: /OpenStreetMap marks\. Some aren’t marked.*Follow the signs/, adding: /weren’t checked\s*They’re being added to your truck map now/, not_checked: /weren’t checked\s*They couldn’t be added.*Restart Gasket Truck Routes on your Umbrel/, missing: /weren’t checked\s*Your truck map doesn’t say.*Update Gasket Truck Routes on your Umbrel/ };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    await Promise.all([[320, false], [448, true]].map(async ([width, dark]) => {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [], st = (f, a) => p.evaluate(f, a); p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p, dark); await st(() => { __v.status = { ok: true, data: { state: 'ready' } }; __app.S.trip.departNow = true; });
      const shot = async (n, at) => { await st(q => document.querySelector(q).scrollIntoView({ block: 'center' }), at); assert.deepEqual(await st(() => [...document.querySelectorAll('#tRoadsKind *, #tHz *, #truckPage *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, 'bans-' + n + '-' + width + '.png') }); } };
      const ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy), step = async (n, q) => { await st(n => __trip.step(n), n); await p.waitForSelector(q); }, box = s => '[data-truck-bans="' + s + '"]';
      const text = async (q, s) => { const t = (await p.innerText(q + ' ' + box(s))).replace(/\s+/g, ' '); assert.match(t, SAYS[s]); assert.ok(!/\b(is|are) (clear|safe)\b|no (truck )?bans/i.test(t)); if (s !== 'checked') assert.match(t, /get the routes again|tap Find it again/i); return t; };
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await ready(); await step(3, '#tRoadsKind'); await p.click('[data-truck-retry]'); await ready();
      for (const s of ['missing', 'adding', 'not_checked', 'checked']) {
        await st(s => { __v.bans = s === 'missing' ? null : s; __v.bodies = []; }, s); await step(3, '#tRoadsKind'); const again = p.locator('#tRoadsKind [data-truck-refresh]');
        await (await again.count() ? again : p.locator('#tRefreshRoutes')).click(); await p.waitForFunction(() => __v.bodies.length); await ready(); await text('#tRoadsKind', s); await shot('route-' + s, '#tRoadsKind ' + box(s));
        await step(5, '#tHz ' + box(s)); await text('#tHz', s); if (s !== 'checked') assert.match(await p.innerText('#tHz'), /possible low bridge|roads closed to trucks not checked/); await shot('hazards-' + s, '#tHz ' + box(s));
        await st(() => __trip.step(7)); await st(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy);
        await step(9, '[data-truck-tile]'); await p.click('[data-truck-open]'); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]'); const t = await text('#truckPage', s); assert.equal(await p.locator('[data-truck-routes]').count(), s === 'checked' ? 0 : 1, 'the plan’s own roads: new links don’t help'); await shot('links-' + s, '#truckPage ' + box(s));
        await p.evaluate(() => window.__subClose()); await p.waitForSelector('[data-truck-tile]'); assert.equal(await p.locator('[data-truck-bans-tile]').count(), s === 'checked' ? 0 : 1);
      }
      // the plan is checked, the new stretches at the fuel stop aren't: the worse one, and new links are enough
      await st(() => { __v.bans = 'adding'; }); await p.click('[data-truck-open]'); await p.click('[data-truck-go]'); await p.waitForSelector('#truckPage ' + box('adding')); assert.match(await text('#truckPage', 'adding'), /tap Find it again/); assert.equal(await p.locator('[data-truck-routes]').count(), 0);
      await st(() => { __v.bans = 'checked'; }); await p.click('[data-truck-go]'); await p.waitForSelector('#truckPage ' + box('checked')); await st(() => window.__subClose());

      // saved as not checked: said when it's opened again, and one tap from Hazards or the truck page gets new ones
      await st(() => { __trip.state().alts.forEach(a => { delete a.truck.bans; }); }); await step(5, '#tHz ' + box('old')); await p.click('#tHz [data-truck-refresh]'); await p.waitForFunction(() => __trip.state().step === 3); await ready(); await text('#tRoadsKind', 'checked');
      await st(() => { __trip.state().alts.forEach(a => { a.truck.bans = { state: 'adding' }; }); __trip.step(7); }); await st(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy); await step(9, '[data-truck-tile]'); await p.click('[data-truck-open]'); if (!await p.locator('[data-truck-routes]').count()) { await p.click('[data-truck-go]'); } await p.click('[data-truck-routes]'); await p.waitForFunction(() => __trip.state().step === 3); await ready(); assert.equal(await st(() => __trip.state().alts.every(a => a.truck.bans.state === 'checked')), true, 'not the saved ones');
      assert.deepEqual(errors, []); await p.close();
    }));

    // beside a rest stop the roads are asked for again too; a time window says it as well
    const p = await browser.newPage({ viewport: { width: 360, height: 900 } }), st = f => p.evaluate(f), ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy); await require('./truck-roads-setup')(p); await st(() => { __v.status = { ok: true, data: { state: 'ready' } }; __v.bans = 'adding'; __app.S.trip.departNow = true; });
    await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="three"]'); await ready(); await st(() => __trip.step(3)); await p.click('[data-truck-retry]'); await ready();
    await st(() => { const x = -92 + 60 / 56.6; return __trip.addRest({ id: 'r1', name: 'Rest Area', lat: 35, lng: x, vehicles: {} }, 0, 60, { minimumRest: 30, maximumStay: 0 }, { outPts: [[35, x], [35.0001, x]], outSeconds: 30, outMeters: 11, backPts: [[35.0001, x], [35, x]], backSeconds: 30, backMeters: 11 }).then(() => 0); });
    const states = () => st(() => __trip.state().route.legs.map(l => l.alts[l.sel || 0].truck.bans.state).join()); assert.equal(await states(), 'adding,adding,adding'); await st(() => { __v.bans = 'checked'; __trip.step(3); }); await p.click('#tRoadsKind [data-truck-refresh]'); await p.waitForTimeout(50); await ready(); assert.equal(await states(), 'checked,checked,checked');
    await st(() => { const at = h => { const d = new Date(Date.now() + h * 3600000); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }; __trip.state().route.legs[0].alts.forEach(a => { a.truck.bans = { state: 'missing' }; }); __app.S.trip.departNow = false; __app.S.trip.windowPlan = { enabled: true, start: at(20), end: at(44) }; __trip.step(5); }); await p.waitForSelector('#twReviewResume'); await p.waitForSelector('#tHz [data-truck-bans="missing"]'); await p.waitForSelector('.hazard-timeline-page'); await st(() => window.__subClose()); await p.waitForSelector('.hazard-timeline-page', { state: 'detached' }); await p.click('#tHz [data-truck-refresh]'); await p.waitForFunction(() => __trip.state().step === 3);
    console.log('truck-bans-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
