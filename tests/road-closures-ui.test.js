// Published road closures on the Route, Hazards and Departure steps (tripui.js, truckrouteui.js, roadclosuresui.js), at 320 and 448 px:
// gone around, named in red when there is no way or it isn't certain, read again when old, and which states had no list.
const assert = require('node:assert/strict'), { chromium } = require('playwright'), SHOTS = process.env.TRUCK_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    await Promise.all([[320, false], [448, true]].map(async ([width, dark]) => {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [], st = f => p.evaluate(f); p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p, dark);
      const shot = async (n, at) => { await p.evaluate(q => document.querySelector(q).scrollIntoView({ block: 'center' }), at); assert.deepEqual(await st(() => [...document.querySelectorAll('#tRoadsKind *, #tHz *, #truckPage *, #cfm.on *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], n + ' fits'); if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: SHOTS + '/live-' + n + '-' + width + '.png' }); } };
      const ready = () => p.waitForFunction(() => __trip.state().model && !__trip.state().busy), step = async (n, q) => { await p.evaluate(n => __trip.step(n), n); await p.waitForSelector(q); };
      await st(() => {
        __v.status = { ok: true, data: { state: 'ready' } }; __app.S.trip.departNow = true;
        const v = Companion.valhalla; Companion.valhalla = async (s, w, b, g) => { const r = await v(s, w, b, g); if (w === 'route' && __v.stuck && r.data) delete r.data.alternates; if (w !== 'route' || !b.exclude_locations) return r; if (__v.stuck) return { ok: false, code: 'valhalla_error', data: { error_code: 442, error: 'No path' } }; if (b.alternates || r.data.alternates) { r.data.trip = r.data.alternates[0].trip; delete r.data.alternates; return r; } const x = await v(s, w, Object.assign({}, b, { alternates: 2 }), g); x.data.trip = x.data.alternates[0].trip; delete x.data.alternates; return x; };
        const low = LowBridges.open; LowBridges.open = () => { const d = low(); d.grid = new Map(); return d; };
        // the whole road is in Mississippi, which has a list, but for its first stretch in Arkansas, which has none
        Limits.stateAt = (la, ln) => ln < -91.5 ? 'AR' : 'MS'; __v.events = [{ from: 200, to: 206 }]; __v.reads = [];
        const at = mi => -92 + mi / 56.6, iso = h => new Date(Date.now() + h * 3600000).toISOString();
        __app.N.roadList = (id, url, header, key) => { __v.reads.push([url, header, key]); setTimeout(() => onNativeResult(id, __v.feedDown ? { error: 'HTTP 503', status: 503 } : { body: JSON.stringify({ feed_info: { update_date: iso(0) }, features: __v.events.map((e, i) => ({ id: 'e' + i + e.from, geometry: e.point ? { type: 'Point', coordinates: [at(e.from), 35] } : { type: 'LineString', coordinates: [[at(e.from), 35], [at(e.to), 35]] }, properties: { core_details: { event_type: 'work-zone', road_names: ['US 70'], direction: 'eastbound', description: 'Road closed for bridge work' }, start_date: iso(-50), end_date: iso(300), vehicle_impact: 'all-lanes-closed' } })) }) }), 10); };
      });
      const find = async () => { await step(3, '#tRoadsKind'); await p.locator('#tRefreshRoutes, [data-truck-retry]').first().click(); await p.waitForTimeout(50); await ready(); };
      const later = ms => p.evaluate(ms => { const n = Date.now; Date.now = () => n() + ms; }, ms);
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="old"]'); await ready(); await find();
      // gone around
      assert.deepEqual(await st(() => __trip.state().alts.map(a => a.description)), ['US-64']); await step(5, '[data-truck-haz]'); let t = await p.innerText('#tHz');
      assert.match(t, /Went around these closed roads:\s*US 70 eastbound, reported closed until about/); assert.match(t, /Looked for closed roads in the lists of Mississippi\./); assert.match(t, /no list of closed roads for Arkansas/); assert.match(t, /Last read: /); assert.equal(await p.locator('#tHz [data-truck-live]').count(), 0); await shot('around', '[data-truck-live-states]');
      // not certain: a warning, the same road
      await st(() => { __v.events = [{ from: 200, point: true }]; }); await later(11 * 60000); await find(); await p.waitForSelector('#tRoadsKind [data-truck-live="maybe"]'); assert.match(await p.innerText('#tRoadsKind [data-truck-live]'), /A road on this route may be closed\s*US 70 eastbound[\s\S]*how much of the road is closed isn’t given\s*Check before you drive/);
      // no way around
      await st(() => { __v.stuck = true; __v.events = [{ from: 200, to: 206 }]; }); await later(11 * 60000); await find(); await p.waitForSelector('#tRoadsKind [data-truck-live="closed"]'); assert.match(await p.innerText('#tRoadsKind [data-truck-live]'), /Part of this route is reported closed[\s\S]*No way around was found/); await shot('route', '#tRoadsKind [data-truck-live]');
      // Departure: on the page, on its link, and asked before the link opens
      await st(() => __trip.step(7)); await st(() => __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy); await step(9, '[data-truck-tile]'); await p.click('[data-truck-open]'); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]');
      assert.match(await p.innerText('#truckPage [data-truck-live]'), /reported closed\s*Leg 2: US 70/); assert.equal(await p.locator('[data-truck-live-leg]').count(), 1); await shot('departure', '#truckPage [data-truck-live]'); await p.click('[data-truck-link="0:0"]'); assert.equal(await st(() => __opened.length), 1); await p.click('[data-truck-link="1:0"]'); await p.waitForSelector('#cfm.on'); assert.match(await p.innerText('#cfm'), /Road reported closed/); await shot('ask', '#cfm.on'); await p.click('#cfmYes'); await p.waitForSelector('#cfm', { state: 'detached' }); assert.equal(await st(() => __opened.length), 1);
      // the links opened again much later: the lists are read again, and a new closure on the first leg is asked about too
      await st(() => { __v.events = [{ from: 30, to: 40 }]; }); await later(40 * 60000); await p.click('[data-truck-link="0:0"]'); await p.waitForSelector('#cfm.on'); assert.match(await p.innerText('#cfm'), /Road reported closed/); await p.click('#cfmYes'); await p.waitForSelector('#cfm', { state: 'detached' }); assert.equal(await st(() => __opened.length), 1);
      await p.waitForTimeout(100); await p.evaluate(() => window.__subClose());
      // Hazards opened later: read again; what is new is red with a button; what can't be read keeps its time and says so
      await st(() => { __v.events = [{ from: 100, to: 106 }]; }); await later(40 * 60000); await step(5, '#tHz [data-truck-refresh]'); assert.match(await p.innerText('#tHz [data-truck-live]'), /reported closed[\s\S]*Get the routes again/); await shot('again', '#tHz [data-truck-live]');
      await st(() => { __v.feedDown = true; }); await later(40 * 60000); await step(3, '#tRoadsKind'); await step(5, '#tHz'); await p.waitForFunction(() => /couldn’t be read again just now/.test(document.querySelector('#tHz').innerText));
      // no list could be read when planning: the route is there, and it says so
      await later(40 * 60000); await find(); await step(5, '[data-truck-haz]'); t = await p.innerText('#tHz'); assert.match(t, /list of closed roads for Mississippi couldn’t be read/); assert.ok(!/no closures|\b(is|are) (clear|open)\b/i.test(t));
      // a bridge list that changed after the route was found (roaddata.js): the date on the card, an alert when the change is on this road, nothing when it isn't
      assert.match(t, /Newest change in the bridge lists: \w+ \d+, 20\d\d\./); assert.equal(await p.locator('#tHz [data-truck-lists]').count(), 0);
      const newer = async (v, mi) => { await p.evaluate(([v, mi]) => { const d = window.__low = window.__low || window.LOW_BRIDGES, body = JSON.stringify(d), from = ROAD_DATA_BASE.low.v; __app.N.roadData = (id, file) => setTimeout(() => onNativeResult(id, { body: file !== 'manifest.json' ? body : JSON.stringify({ format: 1, lists: { low: { v: from + v, format: 1, file: 'low-' + (from + v) + '.json', sha256: '0'.repeat(64), bytes: body.length, rows: RoadData.count(d, RoadData.LISTS.low), date: '2030-01-05' } }, changes: { low: [{ v: from + v, from, spots: [[3500000, Math.round((-92 + mi / 56.6) * 1e5)]] }] } }) }), 5); }, [v, mi]); assert.equal(await st(() => RoadData.one.check(true)), true); await step(3, '#tRoadsKind'); await step(5, '#tHz [data-truck-lists-date]'); };
      await newer(1, 9000); assert.equal(await p.locator('#tHz [data-truck-lists]').count(), 0); assert.match(await p.innerText('#tHz'), /Newest change in the bridge lists: Jan 5, 2030\. Last looked for changes:/);
      await newer(2, 100); assert.match(await p.innerText('#tHz [data-truck-lists]'), /A bridge limit on or near this route is new or stricter[\s\S]*Get routes again/); await shot('lists', '#tHz [data-truck-lists]');
      await find(); await step(5, '#tHz [data-truck-lists-date]'); assert.equal(await p.locator('#tHz [data-truck-lists]').count(), 0, 'gone once the routes are new');
      assert.ok((await st(() => __v.reads)).every(r => r[1] === '' && r[2] === ''), 'no key was asked for'); assert.deepEqual(errors, []); await p.close();
    }));
    console.log('road-closures-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
