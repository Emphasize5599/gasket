// Truck roads from the Route step to the links (tripui.js, truckroads.js), at 320 and 448 px: a trip planned on car roads
// before; every reason there are no truck routes, and never a car route in its place unless chosen; bridges and hours on
// Hazards; fuel stops and links on the planned roads; another rig. The planner is the real one; Valhalla and Google are made up.
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright');
const SHOTS = process.env.TRUCK_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const [width, dark] of [[320, false], [448, true]].filter(x => !process.env.TRUCK_WIDTH || +process.env.TRUCK_WIDTH === x[0])) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [];
      const shot = async (n, at) => { if (at) await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), at); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#tRoadsKind *, [data-truck-haz] *, #truckPage *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, 'roads-' + n + '-' + width + '.png') }); } };
      const idle = () => p.waitForFunction(() => !__trip.state().busy), st = f => p.evaluate(f), kind = () => p.innerText('#tRoadsKind');
      p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p, dark);
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);

      // a trip planned on car roads before: it opens, says so, and isn't planned again on them
      const route = async () => { await p.evaluate(() => __trip.step(3)); await p.waitForSelector('#tRoadsKind'); }; await route(); assert.match(await kind(), /planned on car roads[\s\S]*Get truck routes/); await shot('old-trip', '#tRoadsKind');
      await p.evaluate(() => __trip.find()); await idle(); assert.ok(!(await st(() => __trip.state().result && __trip.state().result.plan.ok)), 'no plan for a rig on unchecked roads');

      // why there are none, in words; nothing in their place
      for (const [status, mode, words, code] of [[{ ok: false, code: 'setup' }, 'ok', /Set up your home companion/, 'setup'], [{ ok: false, code: 'valhalla_no_map' }, 'ok', /Pick a map area/, 'no_map'], [{ ok: false, code: 'timeout' }, 'ok', /didn’t answer/, 'network'], [{ ok: true, data: { state: 'ready' } }, 'outside', /doesn’t cover this trip/, 'area'], [{ ok: true, data: { state: 'ready' } }, 'none', /No truck route/, 'no-truck-route'], [{ ok: true, data: { state: 'ready' } }, 'down', /didn’t answer/, 'network']]) {
        await p.evaluate(([s, m]) => { __v.status = s; __v.mode = m; }, [status, mode]); await p.click('[data-truck-retry]'); await p.waitForSelector('[data-truck-fail="' + code + '"]'); await idle(); assert.match(await kind(), words); assert.ok(await p.locator('[data-truck-fail] ~ .truck-acts [data-roads="car"]').isVisible()); assert.equal(await st(() => !!__trip.state().model), false, 'no route in its place: ' + code); if (code === 'area' || code === 'setup') await shot('fail-' + code, '#tRoadsKind');
      }
      await p.evaluate(() => { __rig.heightIn = null; __rig.missing = ['height']; }); await p.click('[data-truck-retry]'); await p.waitForSelector('[data-truck-fail="missing-height"]'); assert.match(await kind(), /height first[\s\S]*Open Garage/); await p.evaluate(() => { __rig.heightIn = 162; __rig.missing = []; });

      // car routes only when chosen, and marked everywhere
      await p.click('.truck-acts [data-roads="car"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); assert.match(await kind(), /aren’t checked for your rig/); assert.ok(!(await st(() => __trip.state().model.truckRoads))); await shot('car', '#tRoadsKind');
      await p.evaluate(() => __trip.step(5)); await p.waitForSelector('#tHz [data-truck-car]');

      // truck routes, with a real alternative
      await route(); await p.evaluate(() => { __v.mode = 'ok'; __v.bodies = []; }); await p.click('#tRoadsKind [data-roads="truck"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); assert.ok(await st(() => __trip.state().model.truckRoads)); assert.ok(await st(() => __v.bodies.every(b => !b.date_time)), 'found without a time'); assert.match(await kind(), /From your Umbrel/); assert.equal(await p.locator('.rt-saved').count(), 0, 'new roads aren’t called saved'); await shot('route', '#tRoadsKind');
      const alts = await st(() => __trip.state().alts.map(a => [a.description, !!a.truck])); assert.deepEqual(alts, [['US-70', true], ['US-64', true]]);

      // back roads: the setting beside "Avoid", and which route comes first
      assert.equal(await p.inputValue('#tBackMin'), '10'); await shot('back-roads', '#tBackRoads'); assert.ok(await p.evaluate(() => document.querySelector('#tBackRoads').getBoundingClientRect().right <= innerWidth && document.querySelector('#tBackMin').scrollWidth <= innerWidth));
      const again = async v => { await p.selectOption('#tBackMin', v); assert.equal(await st(() => !!__trip.state().model), false, 'routes are asked again'); await p.click('#tGetRoutes'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); return st(() => __trip.state().alts.map(a => a.description + (a.truck.back.over ? '*' : ''))); };
      await p.evaluate(() => { __v.small = true; }); assert.deepEqual(await again('never'), ['US-64', 'US-70*']); assert.equal(await st(() => __app.S.trip.backRoadMin), 'never'); assert.deepEqual(await again('0'), ['US-70', 'US-64']); await p.evaluate(() => { __v.small = false; }); assert.deepEqual(await again('10'), ['US-70', 'US-64']);

      // Hazards: bridges and hours for the route picked, one check each
      await p.evaluate(() => __trip.step(5)); await p.waitForSelector('[data-truck-haz]'); assert.match(await p.innerText('[data-truck-haz]'), /once you set when you leave/); await p.evaluate(() => { __app.S.trip.departNow = true; __trip.step(5); }); assert.match(await p.innerText('#tHz'), /COUNTY LINE RD over CEDAR CREEK RD, listed 12 ft 5 in/); await p.waitForSelector('[data-truck-open-then="open"]'); assert.match(await p.innerText('[data-truck-haz]'), /don’t have every bridge/); assert.ok(!/\bsafe\b|is clear|all clear/i.test(await p.innerText('[data-truck-haz]')));
      const timed = () => st(() => __v.bodies.filter(b => b.date_time).length); const n = await timed(); assert.equal(n, 1); await p.evaluate(() => __trip.step(5)); await p.waitForSelector('[data-truck-open-then="open"]'); assert.equal(await timed(), n, 'the same hour isn’t asked again'); await shot('hazards', '[data-truck-haz]');
      await p.evaluate(() => { const t = __trip.state().alts[0].truck; window.__was = [t.checked, t.likely, t.unsure]; t.checked = false; t.unsure = t.likely; t.likely = []; __trip.step(5); }); assert.match(await p.innerText('[data-truck-unchecked]'), /weren’t checked on this route[\s\S]*couldn’t tell whether[\s\S]*COUNTY LINE RD/); assert.ok(!/may not go under/.test(await p.innerText('#tHz'))); await shot('unchecked', '[data-truck-unchecked]'); await p.evaluate(() => { const t = __trip.state().alts[0].truck; [t.checked, t.likely, t.unsure] = __was; });
      // a bridge it drives across, and a route saved before those were looked at
      assert.equal(await p.locator('[data-truck-across-unchecked]').count(), 0); await p.evaluate(() => { const t = __trip.state().alts[0].truck; t.likely = [{ id: 9, across: true, laneCm: null, over: 'MILL ROAD', under: 'SNAKE RIVER', cm: 351, lat: 35, lng: -92 }]; __trip.step(5); }); assert.match(await p.innerText('[data-truck-likely]'), /Probably drives across a bridge with low framing\s+MILL ROAD bridge over SNAKE RIVER, which you drive across, listed 11 ft 6 in above its deck/); await shot('across', '[data-truck-likely]');
      await p.evaluate(() => { const t = __trip.state().alts[0].truck; t.across = undefined; t.likely = __was[1]; __trip.step(5); }); assert.match(await p.innerText('[data-truck-across-unchecked]'), /weren’t checked for low framing\. To check, refresh the routes/); await p.evaluate(() => { __trip.state().alts[0].truck.across = true; __trip.step(5); });
      await p.evaluate(() => { __v.ban = true; __app.S.trip.departNow = false; const d = new Date(Date.now() + 27 * 3600000); __app.S.trip.depart = new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); __trip.step(5); }); await p.waitForSelector('[data-truck-ban]'); assert.match(await p.innerText('[data-truck-ban]'), /banned from part of this route/); await shot('ban', '[data-truck-ban]');
      await p.click('[data-truck-then]'); await p.waitForSelector('[data-truck-fail="closed-now"]'); assert.match(await kind(), /Closed to trucks at that hour/); await p.evaluate(() => { __v.ban = false; __app.S.trip.departNow = true; }); await p.click('[data-truck-retry]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);

      // fuel stops and links on those roads
      await p.evaluate(() => __trip.step(7)); await p.evaluate(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy); const planned = await st(() => __trip.truckTrip()); assert.ok(planned.guide, 'the links start from the plan'); assert.ok(Math.abs(planned.guide.miles - 300) < 1);
      await p.evaluate(() => __trip.step(9)); await p.waitForSelector('[data-truck-tile]'); assert.equal(await p.locator('#trip [data-truck-car]').count(), 0); assert.match(await p.innerText('[data-truck-tile]'), /links for the truck roads in your plan/); await shot('departure', '[data-truck-tile]');
      await p.evaluate(() => { __v.bodies = []; }); await p.click('[data-truck-open]'); await p.waitForSelector('[data-truck-go]'); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]'); await p.waitForSelector('[data-truck-plan]'); assert.equal(await p.getAttribute('[data-truck-plan]', 'data-truck-plan'), 'same', await p.innerText('#truckPage'));
      assert.ok(await st(() => __v.bodies.filter(b => !b.locations.some(l => l.type === 'through')).every(b => Math.abs(b.locations[0].lon - b.locations[b.locations.length - 1].lon) * 56.6 < 4)), 'only the ends near the pump are routed'); await shot('links', '[data-truck-plan]'); await p.evaluate(() => window.__subClose());

      // the links' miles differ: said, and the plan takes them
      await p.evaluate(() => { __trip.state().result.plan.stops[0].c.detourMi = 9; }); await p.evaluate(() => __trip.step(9)); await p.waitForSelector('[data-truck-tile]'); await p.click('[data-truck-open]'); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-plan="apart"]'); assert.match(await p.innerText('[data-truck-plan]'), /don’t match your plan’s miles[\s\S]*Update plan/i); await shot('apart', '[data-truck-plan]');
      await p.click('[data-truck-update]'); await p.waitForFunction(() => { const r = __trip.state().result; return r && r.plan.ok && r.plan.stops[0].c.detourMi < 3; }); assert.ok(await st(() => Object.keys(__app.S.trip.truckDetours.by).length === 1));

      // saved and reopened: the same roads, nothing asked; for a taller rig they are let go
      await p.evaluate(() => { __v.bodies = []; }); const id = await st(() => __app.KV.get('trips', 'index').v[0].id); await p.evaluate(() => __trip.close()); await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="' + id + '"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); assert.ok(await st(() => __trip.state().model.truckRoads)); assert.equal(await st(() => __v.bodies.length), 0);
      await p.evaluate(() => { __rig.heightIn = 170; window.dispatchEvent(new Event('garagechange')); }); assert.equal(await st(() => !!__trip.state().model), false, 'another height, other roads'); assert.equal(await st(() => !!__trip.state().result), false);
      await route(); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); assert.ok(await st(() => __trip.state().model.truckRoads));
      await p.evaluate(() => { Garage.car().tires.trailers[0].hooked = false; Garage.car().tires.towMode = false; window.dispatchEvent(new Event('garagechange')); }); assert.equal(await st(() => !!__trip.state().model), false, 'unhooked: truck roads aren’t a car’s'); await route0();
      async function route0() { await p.evaluate(() => __trip.step(3)); await p.waitForSelector('#tRouteGo'); assert.equal(await p.locator('#tRoadsKind').count(), 0, 'no trailer, no choice of roads'); if (!(await st(() => __trip.state().model || __trip.state().busy))) await p.click('#tGetRoutes'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); assert.ok(!(await st(() => __trip.state().model.truckRoads))); assert.equal(await p.locator('[data-truck-car]').count(), 0); }
      assert.deepEqual(errors, []); await p.close();
    }
    console.log('truck-roads-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
