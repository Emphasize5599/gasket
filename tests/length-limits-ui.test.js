// A road the rig is too long for (docs/TURNING_ROOM.md) on the Route and Hazards steps: gone around, kept with a red warning when
// there is no other way, only told when a measurement is missing, and said when it wasn't checked.
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright'), SHOTS = process.env.SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    await Promise.all([[320, false], [448, true]].map(async ([width, dark]) => {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [], st = f => p.evaluate(f); p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p, dark);
      const shot = async (n, at) => { await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), at); assert.deepEqual(await st(() => [...document.querySelectorAll('#tRoadsKind *, #tHz *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, 'long-' + n + '-' + width + '.png') }); } };
      const ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy), step = async (n, q) => { await p.evaluate(n => __trip.step(n), n); await p.waitForSelector(q); };
      await st(() => { __v.status = { ok: true, data: { state: 'ready' } }; __app.S.trip.departNow = true;
        const v = Companion.valhalla; Companion.valhalla = async (s, w, b, g) => { const r = await v(s, w, b, g); if (w === 'route' && __v.stuck && r.data) delete r.data.alternates; if (w !== 'route' || !b.exclude_locations) return r; if (__v.stuck) return { ok: false, code: 'valhalla_error', data: { error_code: 442, error: 'No path' } }; if (b.alternates || !r.data.alternates) { const w2 = await v(s, w, Object.assign({}, b, { alternates: 1 }), g); r.data = { gasket: w2.data.gasket, trip: w2.data.alternates[0].trip }; } return r; };
        LowBridges.open = (o => () => { const d = o(); d.grid = new Map(); return d; })(LowBridges.open);
        const open = LengthLimits.open, at = mi => [35, -92 + mi / 56.6]; window.__king = (adv) => { LengthLimits.open = () => open({ date: '2027-01-02', rules: [Object.assign({ who: 'semi', ok: [{ kpra: 38 }], say: 'no trailers with more than 38 ft from kingpin to rear axle' }, adv ? { adv: true } : {})], roads: [['CA', 'US-70', 'US70', '', [0], [TruckRoute.encode([at(130), at(135), at(140)], 5)]]] }); }; __king();
        Object.assign(__rig, { semi: true, truck: true, trailerAxles: [2], axlesSure: true, trailerFt: 48, kpraFt: 40 }); });
      const find = async () => { await step(3, '#tRoadsKind'); await p.locator('#tRefreshRoutes, [data-truck-retry]').first().click(); await p.waitForTimeout(50); await ready(); }, haz = async q => { await step(5, q || '[data-truck-haz]'); return p.innerText('#tHz'); };
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await ready(); await find();

      assert.deepEqual(await st(() => __trip.state().alts.map(a => a.description)), ['US-64'], 'around'); let t = await haz(); assert.match(t, /Went around these roads with a length limit:\s*US-70: no trailers with more than 38 ft from kingpin to rear axle/); await shot('around', '[data-truck-haz]');
      await st(() => { __v.stuck = true; }); await find(); t = await haz('#tHz [data-truck-long]'); assert.match(t, /Your rig is too long for a road on this route\s*US-70: no trailers with more than 38 ft from kingpin to rear axle\s*Gasket found no good way around\. Check the state’s rules before you drive/); assert.match(t, /too long for a road/); await shot('stuck', '#tHz [data-truck-long]');
      await st(() => { __king(true); }); await find(); t = await haz('[data-truck-long-advised]'); assert.match(t, /Roads the state advises against for your rig:\s*US-70/); assert.equal(await p.locator('[data-truck-long]').count(), 0, 'advice isn’t an alarm');
      await st(() => { __king(); __v.stuck = false; delete __rig.kpraFt; }); await find(); assert.ok((await st(() => __trip.state().alts.map(a => a.description))).includes('US-70'), 'never a detour for a missing measurement'); t = await haz('[data-truck-long-maybe]'); assert.match(t, /Length limits Gasket couldn’t compare with your rig\. Add the missing size in Garage, or watch for the sign:\s*US-70: .*Gasket doesn’t know the distance from kingpin to rear axle/); await shot('maybe', '[data-truck-long-maybe]');
      await st(() => { __trip.state().alts.forEach(a => { delete a.truck.long; }); }); t = await haz('[data-truck-long-unchecked]'); assert.match(t, /Length limits weren’t checked/);
      assert.deepEqual(errors, []); await p.close();
    }));
    console.log('length-limits-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
