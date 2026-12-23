// Hills and wind on a towing trip, on the page (T8, T10), at 320 and 448 px: read once, counted in the plan, said in plain words,
// another departure gets its own hour, past the forecast and offline are said, and nothing is read without a trailer.
// Fixture: 500 mi east at 65 mph, a pickup with a camper; the height tiles and the forecast are made up.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const SHOTS = process.env.TOW_SHOTS;
/** A height tile whose ground is up(longitude) meters, level to the north and south. */
function tile(x, up) {
  const S = 256, raw = Buffer.alloc(S * (S * 3 + 1)); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const v = Math.round((up((x * S + i + 0.5) / (4096 * S) * 360 - 180) + 32768) * 256); raw.set([v >> 16 & 255, v >> 8 & 255, v & 255], j * (S * 3 + 1) + 1 + i * 3); }
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(S, 0); head.writeUInt32BE(S, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    await Promise.all([[320, false], [448, true]].filter(x => !process.env.TOW_WIDTH || +process.env.TOW_WIDTH === x[0]).map(async ([width, dark]) => {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [], tiles = []; let online = true;
      const shot = async (sel, n) => { await p.waitForTimeout(250); await p.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); assert.deepEqual(await p.evaluate(s => [...document.querySelectorAll(s + ', ' + s + ' *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90)), sel), [], n + ' fits'); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'hills-wind-' + n + '-' + width + '.png') }); };
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      // the road climbs 3% for 15 miles in the middle, and stays up
      const mile = lng => (lng + 92) * 56.6, up = lng => { const d = mile(lng); return Math.max(0, Math.min(15, d - 235)) * 1609.344 * 0.03; };
      await p.route(/^https?:\/\//, r => { const m = /^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\/12\/(\d+)\/\d+\.png$/.exec(r.request().url()); if (!m || !online) { if (m) tiles.push('x'); return r.abort(); } tiles.push(m[1]); return r.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: tile(+m[1], up) }); });
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p); await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await p.evaluate(dark => {
        const A = __app, T = Trip, MI = 1609.344; if (dark) document.documentElement.dataset.theme = 'dark';
        // from the east (against you) for 24 hours, then from the west
        window.__wx = []; window.__wxOff = false; const old = (window.__mocks = window.__mocks || {}).wx; window.__mocks.wx = u => { const q = new URL(u).searchParams; if (!/wind_direction_10m/.test(q.get('hourly') || '')) return old ? old(u) : { __error: 'offline' }; if (__wxOff) return { __error: 'offline' }; window.__wx.push(+q.get('forecast_days')); const n = q.get('latitude').split(',').length, d = +q.get('forecast_days'), t0 = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00Z'), h = Array.from({ length: d * 24 }, (_, i) => t0 + i * 36e5), one = { hourly: { time: h.map(t => new Date(t).toISOString().slice(0, 16)), wind_speed_10m: h.map(() => 20), wind_direction_10m: h.map(t => t < Date.now() + 24 * 36e5 ? 90 : 270), temperature_2m: h.map(() => 59) } }; return n > 1 ? Array(n).fill(one) : one; };
        Object.assign(A.S.trip, { fuel: { mode: 'pct', pct: '100' }, bufferMi: 30, bufferFloor: 15, maxDetourMin: 10, altCompare: false, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true, arrivals: {}, restroomPrefer: false });
        A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S);
        const c = Garage.car(); Object.assign(c, { power: 'diesel', grade: 'diesel', type: 'truck', year: 2022, tank: 36, obs: {}, epa: { city: 16, hwy: 20, comb: 18, fuel: 'Diesel' }, info: { body: 'Pickup' } });
        c.tires = Object.assign({}, c.tires, { towMode: false, trailers: [{ id: 'tr1', name: 'Camper', hooked: true, axles: 2, per: 2, shape: 'camper' }], rigs: { tr1: { weightLb: 14000, towMpg: 10, towMph: 65 } } });
        const lng = mi => -92 + mi / 56.6, pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(500) }], now = Date.now(), raw = { description: 'Highway', distanceMeters: 500 * MI, duration: '27692s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 500 * MI, duration: '27692s', steps: [] }] };
        const st = (mi, i) => ({ id: 'm' + mi, name: 'Station ' + mi, address: 'Exit ' + mi + ', Somewhere, AR', brand: 'exxon', lat: 35, lng: lng(mi), prices: { diesel: { price: 3 + i / 100, updated: now } } });
        A.KV.put('trips', 'trip|tow', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { truckRoads: 'car', from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: false }, stations: { kind: 'gas', official: Array.from({ length: 19 }, (_, i) => (i + 1) * 25).map(st), google: [{ k: 0, list: [] }] }, savedT: now });
        A.KV.put('trips', 'index', [{ id: 'tow', title: 'Tow fixture', t: now, mi: 500 }]); A.save();
      }, dark);
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="tow"]'); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
      const settled = () => p.waitForFunction(() => __trip.state().result && !__trip.state().busy), find = async () => { await p.evaluate(() => { __trip.step(7); }); await p.evaluate(() => __trip.find && __trip.find()); await settled(); assert.equal(await p.evaluate(() => __trip.state().result.plan.ok), true); };
      const load = () => p.evaluate(() => { const l = __trip.state().result.opts.model.load; return { road: l.road, wind: l.parts.wind, hills: l.parts.hills, share: l.highGal / l.midGal, mid: l.midGal, stops: __trip.state().result.plan.stops.length, lost: l.unknownMi }; }), card = async (at = '') => { await p.waitForSelector(at + '[data-tow-trip]'); await p.evaluate(() => document.querySelectorAll('[data-tow-trip]').forEach(d => { d.open = true; })); return (await p.innerText(at + '[data-tow-trip]')).replace(/\s+/g, ' '); };
      const leave = h => p.evaluate(h => { const d = new Date(Date.now() + h * 36e5); __app.S.trip.departNow = false; __app.S.trip.depart = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }, h);

      // no trailer: nothing read, nothing said
      await find(); assert.equal(tiles.length, 0); assert.equal(await p.evaluate(() => __wx.length), 0); assert.equal(await p.locator('[data-tow-trip]').count(), 0);
      await p.evaluate(() => { Garage.car().tires.towMode = true; __app.save(); window.dispatchEvent(new Event('garagechange')); __trip.step(4); }); await p.waitForSelector('[data-tow-card]'); assert.match((await p.innerText('[data-tow-card]')).replace(/\s+/g, ' '), /Gasket reads the hills on your route and the wind forecast/); await shot('[data-tow-road]', 'fuel-step');

      // against the wind
      await find(); const a = await load(); assert.ok(a.wind > 5, JSON.stringify(a)); assert.ok(a.hills > 0.5); assert.ok(Math.abs(a.share - 1.10) < 0.001, 'everything read: 10%, not 15%'); assert.ok(tiles.length > 50); assert.equal(await p.evaluate(() => __wx.length), 1);
      let t = await card(); assert.match(t, /Estimated: hills \+\d+\.\d gal, wind \+\d+\.\d gal/); assert.match(t, /Hills add about \d+\.\d gal\. The road climbs 2,\d00 ft and drops 0 ft/); assert.match(t, /Wind adds about \d+\.\d gal\. It comes from the forecast/); await shot('[data-tow-trip]', 'headwind');
      const n = tiles.length;

      // a later departure: that hour's wind, the same hills, nothing read twice
      await leave(30); await find(); const b = await load(); assert.ok(b.wind < -1, 'now it pushes: ' + b.wind); assert.ok(Math.abs(b.hills - a.hills) < a.hills * 0.5 + 0.5); assert.ok(b.mid < a.mid - 5); assert.ok(b.stops <= a.stops); assert.equal(tiles.length, n); assert.match(await card(), /Wind saves about/); await shot('[data-tow-trip]', 'tailwind');
      // opened again from history: what the wind did is still said, and before it's planned again it gets them for its own hours
      await p.evaluate(() => __trip.close()); await require('./onboarding-ui').openTrip(p); await p.locator('[data-hist]').first().click(); await settled(); const back = await load(); assert.ok(Math.abs(back.wind - b.wind) < 0.01, 'saved with the plan'); assert.equal(await p.evaluate(() => !!__trip.state().result.opts.model.rig), false);
      const again = await p.evaluate(async () => { const o = Object.assign({}, __trip.state().result.opts, { lite: true }); await __trip.roadFuel(o, null); const l = o.model.load; return { rig: !!o.model.rig, wind: l.parts.wind, share: l.highGal / l.midGal, at: l.road.depart === o.rewardDepartAt }; }); assert.ok(again.rig && again.at && Math.abs(again.wind - b.wind) < 0.5 && Math.abs(again.share - 1.10) < 0.001, JSON.stringify(again)); assert.equal(tiles.length, n);
      // past the forecast
      await leave(24 * 20); await find(); const c = await load(); assert.equal(Math.round(c.road.windFarMi), 500); assert.equal(c.wind, 0); assert.ok(Math.abs(c.share - 1.15) < 0.001); assert.match(await card(), /No wind forecast that far ahead[\s\S]*Wind isn’t counted on this trip: the forecast doesn’t reach that far ahead/); await shot('[data-tow-trip]', 'too-far');
      // on Departure too
      await p.evaluate(() => __trip.step(9)); await p.waitForSelector('#tShare'); assert.match(await card('#tpS9 '), /that far ahead/); await shot('#tpS9 [data-tow-trip]', 'departure');

      // a time window: every departure compared gets its own hour's wind, from one more read at most, and no more heights
      if (width === 448) {
        const w0 = await p.evaluate(() => { window.PointZone = { resolve: () => 'UTC' }; window.__skipHazardRulesStep = true; const at = h => { const d = new Date(Math.ceil((Date.now() + h * 36e5) / 36e5) * 36e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }; __app.S.trip.windowPlan = { enabled: true, mode: 'depart', start: at(20), end: at(40), waitMinutes: 0, priority: 'cost' };
          window.__plans = []; const run = Planner.run; Planner.run = function (o, c) { const l = o.model.load; if (l && o.legDepartures) __plans.push({ at: o.rewardDepartAt, road: l.road && l.road.depart, wind: l.parts.wind, share: l.highGal / l.midGal }); return run.call(this, o, c); }; __trip.step(5); return __wx.length; });
        await p.waitForSelector('#twYes'); const more = p.locator('[data-tw-all]:not(:disabled)'); for (let i = 0; i < 4 && await p.locator('#twYes').count(); i++) { for (const b of await more.all()) await b.click().catch(() => {}); await p.click('#twYes'); await p.waitForTimeout(300); }
        await p.waitForSelector('#tCompare'); await p.click('#tNext'); await p.waitForFunction(() => __trip.state().result && __trip.state().result.schedule && !__trip.state().busy, null, { timeout: 60000 });
        const plans = await p.evaluate(() => __plans); if (process.env.TOW_DEBUG) console.log(plans.length, [...new Set(plans.map(x => Math.round((x.at - plans[0].at) / 36e5) + 'h ' + x.wind.toFixed(1) + ' ' + x.share.toFixed(2)))].join(' | '));
        assert.ok(new Set(plans.map(x => x.at)).size > 1, 'several departures'); assert.ok(plans.every(x => x.road === x.at), 'each with its own hour'); assert.ok(plans.every(x => Math.abs(x.share - 1.10) < 0.001)); assert.ok(Math.max(...plans.map(x => x.wind)) - Math.min(...plans.map(x => x.wind)) > 1);
        const s = await load(); assert.equal(s.road.depart, await p.evaluate(() => __trip.state().result.schedule[0].depart)); assert.ok(await p.evaluate(() => __wx.length) - w0 <= 1); assert.equal(tiles.length, n);
        await p.evaluate(() => { __app.S.trip.windowPlan = null; __app.S.trip.legDepartures = null; });
      }

      // offline, nothing kept: the plan still comes, with the 5%, and says so
      online = false; await p.evaluate(() => { __wxOff = true; Object.keys(window.__kv || {}).filter(k => /^wx\|/.test(k)).forEach(k => { delete __kv[k]; }); window.dispatchEvent(new Event('cacheclear')); }); await leave(2); await find(); const d = await load(); assert.equal(Math.round(d.lost), 500); assert.ok(Math.abs(d.share - 1.15) < 0.001); assert.match(await card(), /Hills and wind weren’t read[\s\S]*Wind couldn’t be read for this trip[\s\S]*Hills couldn’t be read for this trip/); await shot('[data-tow-trip]', 'offline');
      assert.deepEqual(errors, []); await p.close();
    }));
    console.log('trip-conditions-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
