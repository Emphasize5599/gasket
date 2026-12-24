// Railroad bridges on the Route, Hazards and Departure steps (tripui.js, truckrouteui.js), at 320 and 448 px: gone around when
// there is a way, named in red when there isn't, and never fine when they couldn't be checked. Valhalla and Google are made up.
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright'), SHOTS = process.env.TRUCK_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    await Promise.all([[320, false], [448, true]].map(async ([width, dark]) => {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [], st = f => p.evaluate(f); p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p, dark); await require('./tap-notes')(p);
      const shot = async (n, at) => { await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), at); assert.deepEqual(await st(() => [...document.querySelectorAll('#tRoadsKind *, #tHz *, #truckPage *, #cfm.on *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, 'rail-' + n + '-' + width + '.png') }); } };
      const ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy), step = async (n, q) => { await p.evaluate(n => __trip.step(n), n); await p.waitForSelector(q); };
      await st(() => { __v.status = { ok: true, data: { state: 'ready' } }; __app.S.trip.departNow = true;
        // the made-up router goes another way (US 64) when a spot on US 70 is left out, unless there is none
        const v = Companion.valhalla; __v.excluded = []; Companion.valhalla = async (s, w, b, g) => { const r = await v(s, w, b, g); if (w === 'route' && __v.stuck && r.data) delete r.data.alternates; if (w !== 'route' || !b.exclude_locations) return r; __v.excluded.push(b.exclude_locations.length); if (__v.stuck) return { ok: false, code: 'valhalla_error', data: { error_code: 442, error: 'No path' } }; if (b.alternates || !r.data.alternates) { const w2 = await v(s, w, Object.assign({}, b, { alternates: 1 }), g); r.data = { gasket: w2.data.gasket, trip: w2.data.alternates[0].trip }; } return r; };
        const low = LowBridges.open; LowBridges.open = () => { const d = low(); d.grid = new Map(); return d; };      // no road bridges in this one
        __rail([[200, 0, 'US 70']]); });
      const find = async () => { await step(3, '#tRoadsKind'); await p.locator('#tRefreshRoutes, [data-truck-retry]').first().click(); await p.waitForTimeout(50); await ready(); };
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await ready(); await find();

      // another way: that one, and only that one
      assert.deepEqual(await st(() => __trip.state().alts.map(a => a.description)), ['US-64'], width + ' px, ways left out: ' + await st(() => JSON.stringify(__v.excluded)) + ', taps: ' + await require('./tap-notes').last(p)); assert.equal(await p.locator('[data-truck-rail]').count(), 0); await step(5, '[data-truck-haz]'); assert.match(await p.innerText('[data-truck-haz]'), /Kept off these railroad bridges:\s*Railroad bridge over US 70, height not known/); assert.match(await p.innerText('[data-truck-haz]'), /most railroad bridges in them have no height/); await shot('around', '[data-truck-haz]');

      // no other way: the road, with the bridge named on every step
      await st(() => { __v.stuck = true; }); await find(); const say = /Goes under a railroad bridge with no known height\s*Railroad bridge over US 70, height not known\s*No way around was found\. Check the height before you drive/;
      assert.match(await p.innerText('#tRoadsKind [data-truck-rail]'), say); await shot('route', '[data-truck-rail]'); await step(5, '#tHz [data-truck-rail]'); assert.match(await p.innerText('#tHz [data-truck-rail]'), say); assert.match(await p.innerText('#tHz'), /railroad bridge, height not known/); await shot('hazards', '#tHz [data-truck-rail]');
      await st(() => __trip.step(7)); await st(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy);
      await step(9, '[data-truck-tile]'); await p.click('[data-truck-open]'); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]'); assert.equal(await p.getAttribute('[data-truck-plan]', 'data-truck-plan'), 'same', 'settled on the Route step: the plan’s roads stay'); assert.match(await p.innerText('#truckPage [data-truck-rail]'), /goes under a railroad bridge with no known height\s*Leg 2: Railroad bridge over US 70: height not known\. Your rig is 13 ft 6 in/); await shot('links', '#truckPage [data-truck-rail]');
      assert.equal(await p.locator('[data-truck-rail-leg]').count(), 1); await p.click('[data-truck-link="0:0"]'); assert.equal(await st(() => __opened.length), 1, 'nothing on the first link'); await p.click('[data-truck-link="1:0"]'); await p.waitForSelector('#cfm.on'); assert.match(await p.innerText('#cfm'), /height not known/); await shot('ask', '#cfm.on'); await p.keyboard.press('Escape'); assert.equal(await st(() => __opened.length), 1); await p.evaluate(() => { if (document.querySelector('#cfm.on')) document.querySelector('#cfmNo').click(); });
      await p.waitForTimeout(100); await p.evaluate(() => window.__subClose()); await step(9, '[data-truck-low-tile]');

      // an interstate one is allowed, and counted; never "clear"
      await st(() => { __v.stuck = false; __rail([[200, 0, 'I 40', 'mi']]); }); await find(); await step(5, '[data-truck-haz]'); assert.match(await p.innerText('[data-truck-haz]'), /1 railroad bridge over an interstate on this route has no known height/);

      // not checked: a route from before, a list that can't be read, roads that can't be read
      await st(() => { __trip.state().alts.forEach(a => { delete a.truck.rail; }); }); await step(5, '#tHz [data-truck-rail-unchecked]'); await shot('unchecked', '#tHz [data-truck-rail-unchecked]'); assert.match(await p.innerText('#tHz'), /railroad bridges not checked/);
      await st(() => { const v = Companion.valhalla; Companion.valhalla = (s, w, b, g) => w === 'trace_attributes' ? Promise.resolve({ ok: false, code: 'valhalla_error', error: 'x' }) : v(s, w, b, g); __rail([[200, 0, 'US 70']]); }); await find(); await step(5, '#tHz [data-truck-unchecked]'); const all = await p.innerText('#tHz [data-truck-unchecked]'); assert.match(all, /Railroad bridges weren’t either/); assert.match(all, /Railroad bridge over US 70, height not known/);
      assert.ok(!/\b(is|are) (clear|safe)\b|no railroad bridge/i.test(await p.innerText('#tHz'))); assert.deepEqual(errors, []); await p.close();
    }));
    // the list itself can't be read
    const p = await browser.newPage({ viewport: { width: 360, height: 900 } }); await require('./truck-roads-setup')(p); await p.evaluate(() => { window.__noRail = true; __v.status = { ok: true, data: { state: 'ready' } }; }); await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); await p.evaluate(() => __trip.step(3)); await p.click('[data-truck-retry]'); await p.waitForSelector('#tRoadsKind [data-truck-rail-unchecked]');
    console.log('truck-rail-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
