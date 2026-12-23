// Truck roads from the Route step to the links (tripui.js, truckroads.js), at 320 and 448 px: a trip planned on car roads
// before; every reason there are no truck routes, and never a car route in its place unless chosen; bridges and hours on
// Hazards; fuel stops and links on the planned roads; another rig. The planner is the real one; Valhalla and Google are made up.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const SHOTS = process.env.TRUCK_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const [width, dark] of [[320, false], [448, true]].filter(x => !process.env.TRUCK_WIDTH || +process.env.TRUCK_WIDTH === x[0])) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [];
      const shot = async (n, at) => { if (at) await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), at); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#tRoadsKind *, [data-truck-haz] *, #truckPage *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, 'roads-' + n + '-' + width + '.png') }); } };
      const idle = () => p.waitForFunction(() => !__trip.state().busy), st = f => p.evaluate(f), kind = () => p.innerText('#tRoadsKind');
      p.setDefaultTimeout(+process.env.TRUCK_WAIT || 20000); p.on('pageerror', e => errors.push(e.stack)); await p.route(/^https?:\/\//, r => r.abort());
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p); await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await p.evaluate(dark => {
        const A = __app, T = Trip, R = TruckRoute, MI = 1609.344, lng = mi => -92 + mi / 56.6; window.__opened = []; A.N.openUrl = u => __opened.push(u); if (dark) document.documentElement.dataset.theme = 'dark';
        // one straight road, or with `bend` (degrees north) a way around between 30% and 70%
        const line = (a, b, bend) => { const n = Math.max(2, Math.ceil(Math.abs(b.lon - a.lon) * 56.6 * 4)), o = []; for (let i = 0; i <= n; i++) { const f = i / n; o.push([a.lat + (b.lat - a.lat) * f + (bend || 0) * Math.max(0, Math.min(1, (f - 0.3) * 20, (0.7 - f) * 20)), a.lon + (b.lon - a.lon) * f]); } return o; }, miles = pts => R.measure(pts).length / MI;
        window.__v = { status: { ok: false, code: 'setup' }, bodies: [], mode: 'ok', ban: false };
        const trip = (L, bend) => { const legs = L.slice(1).map((x, i) => ({ shape: R.encode(line(L[i], x, bend)), summary: {}, maneuvers: [{ begin_shape_index: 0 }] })), m = legs.reduce((n, l) => n + miles(R.decode(l.shape)), 0); return { status: 0, units: 'miles', summary: { length: m, time: m * 60, has_toll: false }, legs }; };
        Companion.valhalla = async (s, what, body) => {
          if (what === 'status') return __v.status;
          if (what === 'route') {
            __v.bodies.push(body); if (__v.mode === 'outside') return { ok: false, code: 'valhalla_area', error: 'Off the map' }; if (__v.mode === 'down') return { ok: false, code: 'network', error: 'No answer' };
            if (__v.mode === 'none' || __v.ban && body.date_time) return { ok: false, code: 'valhalla_error', error: 'No path', data: { error_code: 442, error: 'No path' } };
            const d = { trip: trip(body.locations) }; if (body.alternates) d.alternates = [{ trip: trip(body.locations, 0.12) }]; return { ok: true, data: d };
          }
          const pts = R.decode(body.encoded_polyline); return { ok: true, data: { units: 'miles', edges: [{ length: miles(pts), use: 'road', names: [pts.some(q => q[0] > 35.05) ? 'US 64' : 'US 70'], speed_limit: 55, toll: false, road_class: 'primary', traversability: 'both', end_node: { intersecting_edges: [] } }] } };
        };
        Object.defineProperty(window, '__gmapsAnswer', { get() { const q = new URL(__gmapsUrl).searchParams, x = s => { const [a, b] = s.split(',').map(Number); return { lat: a, lon: b }; }; if (!q.get('origin')) return { routes: [{ via: 'I-40', pts: line({ lat: 35, lon: -92 }, { lat: 35, lon: lng(300) }), miles: 300, minutes: 280, tolls: false }] }; const P = [q.get('origin'), ...(q.get('waypoints') || '').split('|').filter(Boolean), q.get('destination')].map(x), pts = [].concat(...P.slice(1).map((b, i) => line(P[i], b))); return { routes: [{ via: 'I-40', pts, miles: miles(pts), minutes: 60, tolls: false }] }; } });
        A.S.companionUrl = 'https://umbrel.test:8421'; A.S.companionToken = 't';
        Object.assign(A.S.trip, { fuel: { mode: 'miles', miles: '150' }, milesLeft: '150', bufferMi: 15, bufferFloor: 15, maxDetourMin: 10, altCompare: false, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true, arrivals: {}, restroomPrefer: false });
        A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S);
        const c = Garage.car(); c.obs = { city: 33, hwy: 33 }; c.tires = Object.assign({}, c.tires, { towMode: true, rigs: { tr1: { weightLb: 9000, towMpg: 38, towMph: 65, towCityMpg: 29 } }, trailers: [{ id: 'tr1', name: 'Camper', shape: 'open', hooked: true, axles: 2, per: 2 }] });
        window.__rig = { heightIn: 162, widthIn: 102, lengthFt: 50, weightLb: 20000, hazmat: false, propane: false, missing: [], estimated: [] }; window.Rig = Object.assign({}, window.Rig, { of: () => __rig });
        const bs = [[35, 200, 380, 'CEDAR CREEK RD', 'COUNTY LINE RD']], open = LowBridges.open; LowBridges.open = () => { let la = 0; return open({ date: '2025-08-11', maxCm: 460, text: bs.map(b => { const l = Math.round(b[0] * 1e5), s = [(l - la).toString(36), Math.round(lng(b[1]) * 1e5).toString(36), b[2], 20, b[3], b[4]].join('|'); la = l; return s; }).join('~') }); };
        const pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(300) }], now = Date.now(), raw = { description: 'Highway', distanceMeters: 300 * MI, duration: '16600s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 300 * MI, duration: '16600s', steps: [] }] };
        const s = (id, mi, price, name, brand) => ({ id, name, address: 'Exit ' + mi + ', Somewhere, AR', brand, lat: 35.004, lng: lng(mi), prices: { regular: { price, updated: now } } });
        A.KV.put('trips', 'trip|old', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: false }, stations: { kind: 'gas', official: [s('m100', 100, 2.9, 'Corner Exxon', 'exxon'), s('m110', 110, 3.1, 'Hilltop Shell', 'shell')], google: [{ k: 0, list: [] }] }, savedT: now });
        A.KV.put('trips', 'index', [{ id: 'old', title: 'Old fixture', t: now, mi: 300 }]); A.save();
      }, dark);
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
      await route(); await p.evaluate(() => { __v.mode = 'ok'; __v.bodies = []; }); await p.click('#tRoadsKind [data-roads="truck"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); assert.ok(await st(() => __trip.state().model.truckRoads)); assert.ok(await st(() => __v.bodies.every(b => !b.date_time)), 'found without a time'); assert.match(await kind(), /From your Umbrel/); await shot('route', '#tRoadsKind');
      const alts = await st(() => __trip.state().alts.map(a => [a.description, !!a.truck])); assert.deepEqual(alts, [['US-70', true], ['US-64', true]]);

      // Hazards: bridges and hours for the route picked, one check each
      await p.evaluate(() => __trip.step(5)); await p.waitForSelector('[data-truck-haz]'); assert.match(await p.innerText('[data-truck-haz]'), /once you set when you leave/); await p.evaluate(() => { __app.S.trip.departNow = true; __trip.step(5); }); assert.match(await p.innerText('#tHz'), /COUNTY LINE RD over CEDAR CREEK RD, listed 12 ft 5 in/); await p.waitForSelector('[data-truck-open-then="open"]'); assert.match(await p.innerText('[data-truck-haz]'), /doesn’t have every bridge/); assert.ok(!/\bsafe\b|is clear|all clear/i.test(await p.innerText('[data-truck-haz]')));
      const timed = () => st(() => __v.bodies.filter(b => b.date_time).length); const n = await timed(); assert.equal(n, 1); await p.evaluate(() => __trip.step(5)); await p.waitForSelector('[data-truck-open-then="open"]'); assert.equal(await timed(), n, 'the same hour isn’t asked again'); await shot('hazards', '[data-truck-haz]');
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
