// The truck route page (truckrouteui.js), at 320 and 448 px, light and dark: only a towed rig gets it; every reason it can't
// start; no height; progress and Cancel; the finished route with its links in order; no route; Google not matching; kept
// after leaving, asked again after a change. The planner is the real one; Valhalla and Google are one straight made-up road.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const SHOTS = process.env.TRUCK_SHOTS;
const fits = async (p, what) => assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#truckPage *, [data-truck-tile] *')].filter(e => !e.closest('.truck-map, .truck-bar') && e.getBoundingClientRect().right > innerWidth + 1).map(e => e.outerHTML.slice(0, 90))), [], what + ' fits');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const [width, dark] of [[320, false], [448, true]].filter(x => !process.env.TRUCK_WIDTH || +process.env.TRUCK_WIDTH === x[0])) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' }), errors = [];
      const shot = async n => { await fits(p, n); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, n + '-' + width + '.png') }); };
      const text = () => p.innerText('#truckPage'), open = async () => { await p.click('[data-truck-open]'); await p.waitForSelector('#truckPage'); }, back = async () => { await p.evaluate(() => window.__subClose()); await p.waitForSelector('#truckPage', { state: 'detached' }); };
      p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await p.route(/^https?:\/\//, r => r.abort());
      // The clock starts at the next 16:00 UTC: the traffic mock's empty road is 3:00, and a trip that got somewhere at 3:00 rightly showed no delay there (failed on CI at 10:23 PM).
      await p.addInitScript(() => { const D = Date, day = 86400000, by = (16 * 3600000 - D.now() % day + day) % day; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + by); } static now() { return D.now() + by; } }; });
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
      await require('./onboarding-ui')(p); await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await p.evaluate(dark => {
        const A = __app, T = Trip, R = TruckRoute, MI = 1609.344; window.__opened = []; A.N.openUrl = u => __opened.push(u); A.N.navigate = (lat, lng, id, name) => __opened.push('navigate ' + name);
        if (dark) document.documentElement.dataset.theme = 'dark';
        // one straight road along 35° north
        const line = (a, b, off) => { const n = Math.max(2, Math.ceil(Math.abs(b - a) * 56.6 * 4)), o = []; for (let i = 0; i <= n; i++) o.push([35 + (off || 0), a + (b - a) * i / n]); return o; }, miles = pts => R.measure(pts).length / MI;
        window.__v = { status: { ok: true, data: { state: 'ready', area: { id: 'x', name: 'US South' }, mapDate: '2026-11-01T12:00:00Z' } }, asked: 0, mode: 'ok', hold: null };
        Companion.valhalla = async (s, what, body, signal) => {
          if (what === 'status') return __v.status; __v.asked++; if (__v.hold) await __v.hold;
          if (signal && signal.aborted) return { ok: false, code: 'cancelled', error: 'Cancelled' };
          if (__v.mode === 'none') return { ok: false, code: 'valhalla_error', error: 'No path could be found for input', data: { error_code: 442, error: 'No path could be found for input' } };
          if (__v.mode === 'outside') return { ok: false, code: 'valhalla_area', error: 'Off the map', data: { outside: [1] } };
          if (what === 'route' && __v.noWay && (body.exclude_locations || []).length) return { ok: false, code: 'valhalla_error', error: 'No path', data: { error_code: 442, error: 'No path' } };
          if (what === 'route') { const L = body.locations, legs = L.slice(1).map((x, i) => ({ shape: R.encode(line(L[i].lon, x.lon)), summary: {}, maneuvers: [{ begin_shape_index: 0 }] })), m = miles(line(L[0].lon, L[L.length - 1].lon)); return { ok: true, data: { trip: { status: 0, units: 'miles', summary: { length: m, time: m * 60, has_toll: false }, legs } } }; }
          const pts = R.decode(body.encoded_polyline); return { ok: true, data: { units: 'miles', edges: [{ length: miles(pts), use: 'road', names: ['US 70'], speed_limit: 55, toll: false, road_class: 'primary', traversability: 'both', end_node: { intersecting_edges: [] }, begin_shape_index: 0, end_shape_index: pts.length - 1 }], shape: body.encoded_polyline } };
        };
        Object.defineProperty(window, '__gmapsAnswer', { get() { const q = new URL(__gmapsUrl).searchParams, x = s => +s.split(',')[1], pts = line(x(q.get('origin')), x(q.get('destination')), __v.mode === 'google' ? 0.02 : 0); return { routes: [{ pts, miles: miles(pts), minutes: 60, tolls: false }] }; } });
        A.S.companionUrl = 'https://umbrel.test:8421'; A.S.companionToken = 't';
        Object.assign(A.S.trip, { fuel: { mode: 'miles', miles: '150' }, milesLeft: '150', bufferMi: 15, bufferFloor: 15, maxDetourMin: 10, altCompare: false, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true, arrivals: {}, restroomPrefer: false });
        A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S);
        const lng = mi => -92 + mi / 56.6, pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(300) }], now = Date.now();
        const raw = { description: 'Highway', distanceMeters: 300 * MI, duration: '16600s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 300 * MI, duration: '16600s', steps: [] }] };
        const st = (id, mi, price, name, brand) => ({ id, name, address: 'Exit ' + mi + ', Somewhere, AR', brand, lat: 35, lng: lng(mi), prices: { regular: { price, updated: now } } });
        A.KV.put('trips', 'trip|truck', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { truckRoads: 'car', from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: false },
          stations: { kind: 'gas', official: [st('m100', 100, 2.9, 'Corner Exxon', 'exxon'), st('m110', 110, 3.1, 'Hilltop Shell', 'shell')], google: [{ k: 0, list: [] }] }, savedT: now });
        A.KV.put('trips', 'index', [{ id: 'truck', title: 'Truck fixture', t: now, mi: 300 }]); A.save();
      }, dark);
      await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="truck"]');
      await p.waitForFunction(() => __trip.state().model && !__trip.state().busy);
      await p.evaluate(() => __trip.step(7)); await p.evaluate(() => __trip.find && __trip.find());
      await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy);

      // an ordinary car trip: nothing new
      await p.evaluate(() => __trip.step(9)); await p.waitForSelector('#tShare'); assert.equal(await p.locator('[data-truck-tile]').count(), 0, 'no trailer, no truck route');
      assert.equal(await p.evaluate(() => !!window.LOW_BRIDGES), false, 'the bridge list isn’t loaded at startup');

      // the controls that open car directions, each with what it opens
      const stopNav = async which => { await p.evaluate(which => { const r = __trip.state().result; r.stopsShut = false; r.openStops = { 0: true }; if (which === 'top') { __app.S.trip.fullEnd = true; const c = r.cands.find(c => c.station.id === 'm110'); r.top = { c, buyGal: 5, cost: 15, toDestMi: 190, endMi: 200, extraPerGal: 0 }; r.tops = [r.top]; r.topSel = 0; } __trip.step(which === 'top' ? 6 : 7); __trip.relogo(); }, which); await p.waitForSelector('[data-nav="' + which + '"]', { state: 'attached' }); await p.evaluate(w => document.querySelector('[data-nav="' + w + '"]').click(), which); };
      const dropTop = () => p.evaluate(() => { const r = __trip.state().result; r.top = null; r.tops = []; __app.S.trip.fullEnd = false; r.topSel = -1; __trip.step(9); });
      const CONTROLS = [
        ['the big button', async () => { await dropTop(); await p.waitForSelector('#tOpen:not([disabled])'); await p.click('#tOpen'); }, async () => /^https:\/\/www\.google\.com\/maps\/dir\/\?/.test((await took())[0])],
        ['the leg list', async () => { await dropTop(); await p.click('#tChooseDirections'); }, async () => { await p.waitForSelector('#tLegs.on'); const none = (await took()).length === 0; await p.waitForTimeout(300); await p.click('[data-legurl="0"]'); const leg = await took(); await p.locator('#tLegs summary').first().click(); await p.click('[data-stopurl="0:0"]'); const stop = await took(), asked = await p.locator('#cfm').count(); await p.evaluate(() => window.__tripBack()); await p.waitForSelector('#tLegs', { state: 'detached' }); return none && leg.length === 1 && stop.length === 1 && !asked; }],
        ['a fuel stop’s Navigate', () => stopNav('0'), async () => (await took()).join() === 'navigate Corner Exxon'],
        ['the top-up’s Navigate', () => stopNav('top'), async () => (await took()).join() === 'navigate Hilltop Shell']];
      const took = () => p.evaluate(() => __opened.splice(0)), quiet = () => p.waitForSelector('#cfm', { state: 'detached' });
      for (const [what, tap, opens] of CONTROLS) { await tap(); assert.equal(await p.locator('#cfm').count(), 0, 'no trailer, no question: ' + what); assert.ok(await opens(), 'no trailer: ' + what); }
      await dropTop(); assert.ok(!/for a car/.test((await p.evaluate(() => __trip.tripSummary())).join('\n')), 'no trailer, no line in the shared text');
      /** Every control asks, every time; main opens the Truck route page. */
      const asks = async (main, n) => {
        for (const [what, tap, opens] of CONTROLS) {
          await tap(); await p.waitForSelector('#cfm.on'); const q = await p.innerText('#cfm');
          assert.match(q, /for a car[\s\S]*Camper[\s\S]*rig’s height, low bridges or truck bans/, what); assert.equal(await p.innerText('#cfmYes'), /top-up/.test(what) ? 'Plan a truck route' : main, 'a top-up is another trip than the one saved'); assert.ok(await p.locator('#cfmYes.primary').count()); assert.equal(await p.innerText('#cfmNo'), 'Use car directions'); assert.ok(!/again/i.test(q));
          if (what === 'the big button') { await p.waitForTimeout(250); await shot(n); }
          await p.evaluate(() => window.onBack()); await quiet(); assert.deepEqual(await took(), [], 'Back: ' + what); assert.equal(await p.locator('#truckPage, #tLegs').count(), 0);
          await tap(); await p.waitForSelector('#cfm.on'); await p.mouse.click(4, 4); await quiet(); assert.deepEqual(await took(), [], 'a tap outside: ' + what); assert.equal(await p.locator('#truckPage, #tLegs').count(), 0);
          await tap(); await p.waitForSelector('#cfm.on'); await p.click('#cfmYes'); await p.waitForSelector('#truckPage'); await quiet(); assert.deepEqual(await took(), [], 'the truck route opens no Maps link: ' + what); await back();
          for (let k = 0; k < 2; k++) { await tap(); await p.waitForSelector('#cfm.on'); await p.click('#cfmNo'); await quiet(); assert.ok(await opens(), 'car directions as before: ' + what); }
        }
        await dropTop(); await p.waitForSelector('[data-truck-tile]');
        const s = (await p.evaluate(() => __trip.tripSummary())).join('\n'); assert.match(s, /Towing: the Google Maps directions here are for a car[^\n]*\n+Open in Google Maps: https/);
      };

      // a trailer without a height: asks for it, never plans
      await p.evaluate(() => { const c = Garage.car(); c.obs = { city: 33, hwy: 33 }; c.tires = Object.assign({}, c.tires, { towMode: true, rigs: { tr1: { weightLb: 9000, towMpg: 38, towMph: 65, towCityMpg: 29 } }, trailers: [{ id: 'tr1', name: 'Camper', shape: 'open', hooked: true, axles: 2, per: 2 }] }); window.__rig = { heightIn: null, widthIn: null, lengthFt: null, weightLb: null, hazmat: null, propane: null, missing: ['height'], estimated: [] }; window.Rig = Object.assign({}, window.Rig, { of: () => __rig }); __app.save(); window.dispatchEvent(new Event('garagechange')); __trip.step(7); });
      await p.evaluate(() => __trip.find && __trip.find()); await p.waitForFunction(() => __trip.state().result && __trip.state().result.plan.ok && !__trip.state().busy); await p.evaluate(() => __trip.step(9));
      await p.waitForSelector('[data-truck-tile]'); assert.match(await p.innerText('[data-truck-tile]'), /Camper[\s\S]*for a car[\s\S]*Plan a truck route/); await p.locator('[data-truck-tile]').scrollIntoViewIfNeeded(); await shot('tile'); await asks('Plan a truck route', 'car-ask');
      await open(); assert.match(await text(), /Add your rig’s height first[\s\S]*won’t guess/); assert.equal(await p.locator('[data-truck-go]').count(), 0); await shot('no-height');
      await p.evaluate(() => { __rig.missing = ['vehicleHeight']; }); await back(); await open(); assert.match(await text(), /towing vehicle taller/); await back();

      // every reason it can't start, in words
      await p.evaluate(() => { __rig = { heightIn: 162, widthIn: 102, lengthFt: null, weightLb: null, hazmat: null, propane: true, missing: ['length', 'weight', 'hazmat'], estimated: [] }; });
      for (const [st, words] of [[{ ok: false, code: 'setup' }, /Set up your home companion/], [{ ok: false, code: 'valhalla_not_installed' }, /Install Gasket Truck Routes/], [{ ok: false, code: 'valhalla_no_map' }, /Pick a map area/], [{ ok: true, data: { state: 'building', progress: { step: 'Building roads', percent: 40 } } }, /still being built[\s\S]*Building roads · 40%/], [{ ok: true, data: { state: 'not_installed' } }, /Install Gasket Truck Routes/], [{ ok: false, code: 'timeout' }, /didn’t answer/], [{ ok: false, code: 'old_companion' }, /Update your home companion/]]) {
        await p.evaluate(s => { __v.status = s; }, st); await open(); await p.waitForSelector('[data-truck-why]'); assert.match(await text(), words); assert.equal(await p.locator('[data-truck-go]').count(), 0);
        await shot('why-' + (st.code || st.data.state)); if (st.code !== 'old_companion') await back();
      }
      await p.evaluate(() => { __v.status = { ok: true, data: { state: 'ready', area: { id: 'x', name: 'US South' }, mapDate: '2026-11-01T12:00:00Z', warning: 'Install this map again.' } }; });
      await p.click('[data-truck-again]'); await p.waitForSelector('[data-truck-old-map]'); assert.match(await text(), /Install this map again/); assert(await p.locator('[data-truck-go]').isVisible(), 'an old map warns and still works');
      await p.evaluate(() => { __v.status.data.warning = null; });
      await back(); await open(); await p.waitForSelector('[data-truck-go]'); assert.match(await text(), /13 ft 6 in[\s\S]*70 ft \(assumed\)[\s\S]*didn’t enter length or weight[\s\S]*US South/); assert.equal(await p.evaluate(() => __v.asked), 0, 'nothing asked before the tap'); await shot('ready');

      // progress, leaving the page, Cancel
      await p.evaluate(() => { __v.hold = new Promise(r => { window.__go = r; }); }); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-busy]'); await p.waitForFunction(() => /Leg 1 of 2/.test(document.querySelector('#truckNow').textContent)); await shot('busy');
      await back(); assert.match(await p.innerText('[data-truck-tile]'), /Leg 1 of 2[\s\S]*See progress/); await open();
      await p.click('[data-truck-cancel]'); await p.waitForSelector('[data-truck-go]'); await p.evaluate(() => { __go(); __v.hold = null; }); await p.waitForTimeout(200); assert.equal(await p.locator('[data-truck-ok]').count(), 0, 'a cancelled search shows nothing');

      // the route
      await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]'); let t = await text();
      assert.equal(await p.locator('[data-truck-low], [data-truck-low-leg]').count(), 0, 'no likely bridge, no alert');
      assert.match(t, /300 mi/); assert.match(t, /TOLLS|Tolls/i); assert.match(t, /None/); assert.match(t, /Watch for[\s\S]*Google Maps may reroute[\s\S]*Range counts your trailer[\s\S]*propane/); assert.match(t, /1\. To Corner Exxon[\s\S]*fuel stop[\s\S]*2\. To Away/);
      assert.ok(!/\bsafe\b|is clear|guarantee/i.test(await p.locator('#truckPage').textContent()));
      await p.waitForSelector('#truckMap.leaflet-container path', { state: 'attached' }); await shot('route');
      await p.locator('.truck-more summary').first().click(); assert.match(await text(), /railroad bridges and doesn’t cover Canada/); await p.locator('[data-truck-leg="0"]').scrollIntoViewIfNeeded(); await shot('leg');
      await p.click('[data-truck-link="0:0"]'); assert.equal(await p.locator('#cfm').count(), 0, 'no question without a likely bridge'); assert.match(await p.evaluate(() => __opened.pop()), /google\.com\/maps\/dir\/\?api=1/); assert.ok(await p.locator('[data-truck-link="0:0"].done').count());
      await back(); assert.match(await p.innerText('[data-truck-tile]'), /300 mi[\s\S]*2 Google Maps links/); assert.equal(await p.locator('[data-truck-low-tile]').count(), 0);
      const asked = await p.evaluate(() => __v.asked); await open(); await p.waitForSelector('[data-truck-ok]'); assert.equal(await p.evaluate(() => __v.asked), asked, 'kept');

      // a slower top speed is another answer
      const h0 = await p.innerText('.truck-sum'); await p.fill('#truckTop', '50'); await p.locator('#truckTop').blur(); await p.waitForSelector('[data-truck-go]'); assert.equal(await p.locator('[data-truck-ok]').count(), 0); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]'); assert.notEqual(await p.innerText('.truck-sum'), h0);

      // a low bridge it probably goes under, on leg 2, and one that is only near: there is no way around
      await p.evaluate(() => {
        const open = LowBridges.open, bs = [[35, 200, 380, 'CEDAR CREEK RD', 'COUNTY LINE RD'], [35.0004, 220, 390, 'MILL RD', 'OAK LN']]; let la = 0; window.__open = open;
        LowBridges.open = () => open({ date: '2025-08-11', maxCm: 460, text: bs.map(b => { const l = Math.round(b[0] * 1e5), s = [(l - la).toString(36), Math.round((-92 + b[1] / 56.6) * 1e5).toString(36), b[2], 20, b[3], b[4]].join('|'); la = l; return s; }).join('~') });
        __v.noWay = true; __rig = Object.assign({}, __rig, { heightIn: 163 });
      });
      await back(); await open(); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]');
      const alarm = async when => {
        const a = p.locator('[data-truck-low]'); assert.equal(await a.count(), 1, when); assert.equal(await a.getAttribute('role'), 'alert');
        assert.match(await a.innerText(), /probably goes under a low bridge[\s\S]*Leg 2: COUNTY LINE RD over CEDAR CREEK RD: listed at 12 ft 5 in\. Your rig is 13 ft 7 in\.[\s\S]*Check its height/);
        const b = await a.boundingBox(), c = await p.locator('.truck-sum').boundingBox(); assert.ok(b.y >= 0 && b.y + b.height <= 900 && b.y + b.height <= c.y, when + ': on screen, above the distance ' + JSON.stringify([b, c]));
        assert.ok(await a.evaluate(e => { const x = document.createElement('i'); x.style.color = 'var(--danger)'; e.append(x); const ok = getComputedStyle(x).color === getComputedStyle(e).borderTopColor; x.remove(); return ok; }), 'error color');
        assert.equal(await p.locator('[data-truck-low-leg]').count(), 1); assert.ok(await p.evaluate(() => document.querySelector('[data-truck-low-leg="1:0"]').nextElementSibling.matches('[data-truck-link="1:0"]')), 'right above its link');
      };
      await alarm('found'); await shot('low-bridge'); assert.match(await p.locator('.truck-watch li').first().innerText(), /^A listed low bridge is near this route/); assert.ok(!/probably goes under/.test(await p.innerText('.truck-watch')));
      await p.click('[data-truck-link="0:0"]'); assert.equal(await p.locator('#cfm').count(), 0, 'the other leg isn’t asked about'); assert.equal(await p.evaluate(() => __opened.splice(0).length), 1);
      const ask = async () => { await p.click('[data-truck-link="1:0"]'); await p.waitForSelector('#cfm.on'); }, gone = () => p.waitForSelector('#cfm', { state: 'detached' }), opened = () => p.evaluate(() => __opened.length);
      await ask(); assert.match(await p.innerText('#cfm'), /COUNTY LINE RD over CEDAR CREEK RD[\s\S]*12 ft 5 in[\s\S]*13 ft 7 in/); assert.ok(await p.locator('#cfmYes.primary', { hasText: 'Go back' }).count()); await p.waitForTimeout(250); await shot('low-bridge-ask');
      await p.click('#cfmYes'); await gone(); assert.equal(await opened(), 0, 'Go back opens nothing'); assert.equal(await p.locator('[data-truck-link="1:0"].done').count(), 0);
      await ask(); await p.evaluate(() => window.__cfmClose()); await gone(); assert.equal(await opened(), 0, 'neither does the phone’s Back'); await ask(); await p.mouse.click(5, 5); await gone(); assert.equal(await opened(), 0, 'nor a tap outside');
      await p.locator('[data-truck-low-leg]').scrollIntoViewIfNeeded(); await shot('low-bridge-leg');
      await back(); assert.match(await p.innerText('[data-truck-low-tile]'), /Possible low bridge/); await p.locator('[data-truck-tile]').scrollIntoViewIfNeeded(); await shot('low-bridge-tile');
      await asks('Open truck route', 'car-ask-saved'); await p.click('#tOpen'); await p.click('#cfmYes'); await p.waitForSelector('[data-truck-low]'); await alarm('from the question'); await ask(); await p.click('#cfmYes'); await gone(); assert.equal(await opened(), 0, 'the bridge question still applies'); await back();
      // reopened from what was saved, not from memory
      await p.evaluate(() => { __v.none = __v.asked; const U = TruckRouteUI.create(__app, { trip: () => __trip.truckTrip(), tolls: () => __trip.truckTolls(), google: () => { throw Error('asked'); }, map: () => null, editRig() { } }); const host = document.createElement('div'); host.id = 'savedHost'; document.body.append(host); U.mount(host); U.open(); });
      await p.waitForSelector('[data-truck-ok]'); await alarm('saved'); assert.match(await p.innerText('#savedHost [data-truck-low-tile]'), /Possible low bridge/); await ask(); await p.click('#cfmYes'); await gone(); assert.equal(await opened(), 0); assert.equal(await p.evaluate(() => __v.asked - __v.none), 0);
      await p.evaluate(() => document.querySelector('#savedHost').remove()); await back(); await open(); await alarm('reopened');
      await ask(); await p.click('#cfmNo'); await gone(); assert.equal(await opened(), 1, 'Open anyway'); await p.click('[data-truck-link="1:0"]'); assert.equal(await p.locator('#cfm').count(), 0, 'asked once'); assert.equal(await p.evaluate(() => __opened.splice(0).length), 2);
      // a bridge it drives across: said that way in the alert, at the link and in the question
      await p.evaluate(() => { LowBridges.open = () => __open({ date: '2025-08-11', maxCm: 460, text: '1|1|1|1||', across: [(35e5).toString(36), Math.round((-92 + 200 / 56.6) * 1e5).toString(36), 351, '', 20, '', 'SNAKE RIVER', 'US 70'].join('|') }); __rig = Object.assign({}, __rig, { heightIn: 163.5 }); });
      await back(); await open(); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]');
      assert.match(await p.innerText('[data-truck-low]'), /probably drives across a bridge with low framing[\s\S]*Leg 2: US 70 over SNAKE RIVER, which you drive across: listed at 11 ft 6 in above its deck\./); assert.match(await p.innerText('[data-truck-low-leg="1:0"]'), /^Probably drives across a bridge with low framing/); assert.ok(!/probably drives across/.test(await p.innerText('.truck-watch')), 'said once');
      await p.locator('[data-truck-low]').scrollIntoViewIfNeeded(); await shot('across'); await ask(); assert.match(await p.innerText('#cfm'), /which you drive across/); await p.click('#cfmYes'); await gone();
      // a bridge it is probably too heavy for (from a list that only warns), and one that may be posted
      await p.evaluate(() => {
        LowBridges.open = __open; window.__limits = BridgeWeights.open; const at = m => Math.round((-92 + m / 56.6) * 1e5).toString(36), first = (35e5).toString(36);
        BridgeWeights.open = () => __limits({ date: '2025-08-11', sources: [{ name: 'Test DOT', read: '2026-12-23' }], text: [first, at(200), 20, 'SNAKE RIVER', 'US 70', 0, 12, 14, 18, 'w'].join('|'), rated: [first, at(230), 20, 'BEAR CREEK', 'US 70', 8].join('|') });
        window.__light = __rig; __rig = Object.assign({}, __rig, { heightIn: 163.25, weightLb: 40001, towing: true });
      });
      await back(); await open(); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]'); assert.equal(await p.locator('[data-truck-low]').count(), 0);
      assert.match(await p.innerText('[data-truck-heavy]'), /Your rig is probably too heavy for a bridge on this route[\s\S]*Leg 2: US 70 bridge over SNAKE RIVER, which you drive across: limit 18 tons \(36,000 lb\) for a truck with a trailer \(Test DOT\)\. Your rig is 40,001 lb\.[\s\S]*Check the sign before you cross/);
      assert.match(await p.innerText('[data-truck-heavy-leg="1:0"]'), /^Probably too heavy for a bridge/); assert.match(await p.innerText('.truck-watch'), /A bridge on this route may have a posted weight limit; the tons aren’t known: US 70 bridge over BEAR CREEK/); assert.ok(!/SNAKE RIVER/.test(await p.innerText('.truck-watch')), 'said once');
      await p.locator('[data-truck-heavy]').scrollIntoViewIfNeeded(); await shot('weight-limit'); await ask(); assert.match(await p.innerText('#cfm'), /Possible weight limit[\s\S]*18 tons[\s\S]*40,001 lb[\s\S]*Google Maps won’t warn you about it/); await p.waitForTimeout(250); await shot('weight-limit-ask'); await p.click('#cfmYes'); await gone();
      await back(); assert.match(await p.innerText('[data-truck-heavy-tile]'), /probably too heavy for a bridge/); await open(); await p.waitForSelector('[data-truck-heavy]');
      // a bridge listed as closed, with no way around
      await p.evaluate(() => { BridgeWeights.open = __limits; window.__shut = ClosedBridges.open; ClosedBridges.open = () => __shut({ date: '2026-10-05', text: [(35e5).toString(36), Math.round((-92 + 200 / 56.6) * 1e5).toString(36), 20, 'SNAKE RIVER', 'US 70', 'c', (124 * 12 + 9).toString(36)].join('|') }); __rig = Object.assign({}, __light, { heightIn: 163 }); });
      await back(); await open(); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]');
      assert.match(await p.innerText('[data-truck-closed]'), /This route crosses a bridge listed as closed[\s\S]*Leg 2: US 70 bridge over SNAKE RIVER: listed as closed in the national bridge list, status of October 2024\.[\s\S]*It may have reopened\. Check before you drive\./);
      assert.match(await p.innerText('[data-truck-closed-leg="1:0"]'), /^Crosses a bridge listed as closed/); assert.ok(!/SNAKE RIVER/.test(await p.innerText('.truck-watch')), 'said once'); await p.locator('[data-truck-closed]').scrollIntoViewIfNeeded(); await shot('closed-bridge');
      await back(); assert.match(await p.innerText('[data-truck-closed-tile]'), /crosses a bridge listed as closed/); await open(); await p.waitForSelector('[data-truck-closed]');
      await p.evaluate(() => { ClosedBridges.open = __shut; });
      // a road the rig is too long for, with no way around
      await p.evaluate(() => { const at = x => [35, -92 + x / 56.6]; window.__long = LengthLimits.open; LengthLimits.open = () => __long({ date: '2027-01-02', rules: [{ who: 'any', ok: [{ len: 30 }], say: 'nothing longer than 30 ft' }], roads: [['CA', 'US-70', 'US70', '', [0], [TruckRoute.encode([at(195), at(200), at(205)], 5)]]] }); __rig = Object.assign({}, __light, { lengthFt: 50 }); });
      await back(); await open(); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-ok]');
      assert.match(await p.innerText('[data-truck-long]'), /Your rig is too long for a road on this route[\s\S]*Leg 2: US-70: nothing longer than 30 ft[\s\S]*Gasket found no good way around/); assert.match(await p.innerText('[data-truck-long-leg="1:0"]'), /^Your rig is too long for a road/); assert.ok(!/nothing longer/.test(await p.innerText('.truck-watch')), 'said once'); await p.locator('[data-truck-long]').scrollIntoViewIfNeeded(); await shot('too-long');
      await back(); assert.match(await p.innerText('[data-truck-long-tile]'), /too long for a road/); await open(); await p.waitForSelector('[data-truck-long]');
      await p.evaluate(() => { LengthLimits.open = __long; __rig = __light; __v.noWay = false; });

      // departure time and traffic: off, on, unreadable, and a trip that now leaves at another time
      const again = async () => { await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-busy]', { state: 'detached' }); await p.waitForSelector('[data-truck-ok]'); }, note = () => p.innerText('[data-truck-traffic]'), reopen = async () => { await back(); await open(); await p.waitForSelector('[data-truck-ok]'); };
      await p.evaluate(() => { __rig = Object.assign({}, __rig, { heightIn: 164 }); const v = Companion.valhalla; __v.times = []; Companion.valhalla = (s, w, b, g) => { if (w === 'route') __v.times.push(b.date_time); return v(s, w, b, g); };
        __app.N.fetchGoogleTraffic = (id, pb) => { __v.reads = (__v.reads || 0) + 1; if (__v.noTraffic) return setTimeout(() => onNativeResult(id, { error: 'Google traffic HTTP 500' }), 0); const v2 = [...pb.matchAll(/!3m2!3d(-?[\d.]+)!4d(-?[\d.]+)/g)].map(m => ({ lat: +m[1], lng: +m[2] })), [a, b] = v2, m = Trip.hav(a, b) * 1609.344, clock = +/!3j(\d+)/.exec(pb)[1], s = m / 1609.344 * (clock % 86400 === 10800 ? 50 : 62), r = [], root = []; r[0] = []; r[0][1] = 'Road'; r[0][2] = [m]; r[0][10] = [[s], null, 3, null, [s, s]]; r[3] = [[[0, 0], [m, s]]]; root[1] = [r]; root[7] = [[[Math.round(a.lat * 1e7), Math.round((b.lat - a.lat) * 1e7)], [Math.round(a.lng * 1e7), Math.round((b.lng - a.lng) * 1e7)]]]; root[11] = '!8j' + clock + '!3e0'; setTimeout(() => onNativeResult(id, { body: JSON.stringify([root]) }), 0); }; });
      await back(); await open(); await again(); assert.match(await note(), /leaves out traffic and stops\. To add traffic, turn on Forecast traffic in the Timing step/); assert.equal(await p.evaluate(() => __v.reads || 0), 0, 'off: no forecast is read');
      assert.ok(await p.evaluate(() => __v.times.length && __v.times.every(x => x && x.type === 3 && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x.value))), 'the router gets the hour'); const plain = await p.innerText('.truck-sum dl'); assert.equal(await p.locator('[data-truck-old]').count(), 0);
      await p.evaluate(() => { __app.S.trip.trafficForecast = true; }); await reopen(); assert.match(await p.innerText('[data-truck-old]'), /Forecast traffic was turned on after this route was found\. Tap Find it again/);
      await again(); assert.match(await note(), /Includes about (59 min|1 h) of traffic, leaving [A-Z][a-z]{2}, [A-Z][a-z]{2} \d+.*Stops aren’t counted/); assert.notEqual(await p.innerText('.truck-sum dl'), plain); assert.match(await p.innerText('[data-truck-leg="0"]'), /of it traffic/); assert.equal(await p.locator('[data-truck-old]').count(), 0); assert.ok(await p.evaluate(() => __v.reads > 1)); await p.locator('[data-truck-ok]').scrollIntoViewIfNeeded(); await shot('traffic');
      await p.locator('.truck-more summary').first().click(); assert.match(await text(), /truck bans by time of day for[\s\S]*when this leg starts[\s\S]*plus the delay Google or HERE expects/);
      await p.evaluate(() => { const now = Date.now; window.__now = now; Date.now = () => now() + 2 * 3600000; }); await reopen(); assert.match(await p.innerText('[data-truck-old]'), /worked out for leaving .* Your trip is set to leave now\./); await shot('traffic-old'); await back(); assert.match(await p.innerText('[data-truck-old-tile]'), /worked out for leaving/); await p.evaluate(() => { Date.now = __now; }); await open();
      await p.evaluate(() => { __app.KV.clear('traffic'); window.dispatchEvent(new Event('cacheclear')); __v.noTraffic = true; __rig = Object.assign({}, __rig, { heightIn: 165 }); }); await back(); await open(); await again(); assert.match(await note(), /Traffic isn’t included: no forecast could be read/); assert.equal(await p.innerText('.truck-sum dl'), plain, 'today’s time'); await shot('traffic-none');
      await p.evaluate(() => { __app.S.trip.trafficForecast = false; });

      // Garage says who needs a truck route: a motorhome without a trailer does, a car doesn't
      await back(); const tires = await p.evaluate(() => { const c = Garage.car(), t = c.tires; c.tires = Object.assign({}, t, { trailers: [] }); window.__needs = Rig.needsTruckRoute; Rig.needsTruckRoute = () => true; __trip.step(6); __trip.step(9); return JSON.stringify(t); });
      await p.waitForSelector('[data-truck-tile]'); assert.match((await p.evaluate(() => __trip.tripSummary())).join('\n'), /Large vehicle: the Google Maps directions here are for a car/);
      await p.evaluate(() => { window.__keep = __rig; __rig = Object.assign({}, __rig, { heightIn: null, missing: ['vehicleHeight'] }); }); await open(); assert.match(await text(), /Add your rig’s height first/); assert.ok(!/trailer\?|towing/i.test(await text()), await text()); await shot('motorhome'); await back();
      await p.evaluate(() => { __rig = Object.assign({}, __keep, { heightIn: 170 }); }); await p.click('#tOpen'); await p.waitForSelector('#cfm.on'); assert.match(await p.innerText('#cfm'), /You’re driving /); await p.evaluate(() => window.onBack()); await p.waitForSelector('#cfm', { state: 'detached' });
      await p.evaluate(() => { Rig.needsTruckRoute = () => false; __trip.step(6); __trip.step(9); }); await p.waitForSelector('#tShare'); assert.equal(await p.locator('[data-truck-tile]').count(), 0);
      await p.evaluate(t => { Garage.car().tires = JSON.parse(t); if (__needs) Rig.needsTruckRoute = __needs; else delete Rig.needsTruckRoute; __rig = __keep; __trip.step(6); __trip.step(9); }, tires); await p.waitForSelector('[data-truck-tile]'); await open();

      // no route, outside the map, Google elsewhere: never shown as a route
      for (const [mode, words] of [['none', /Leg 1: No truck route found for this rig/], ['outside', /Leg 1: Part of this trip is outside your truck map/], ['google', /Leg 1: Couldn’t match the truck route in Google Maps/]]) {
        await p.evaluate(m => { __v.mode = m; __rig = Object.assign({}, __rig, { heightIn: __rig.heightIn + 1 }); }, mode); await back(); await open(); await p.click('[data-truck-go]'); await p.waitForSelector('[data-truck-fail]'); t = await text(); assert.match(t, words, mode + ': ' + t); assert.equal(await p.locator('[data-truck-link], [data-truck-ok]').count(), 0); if (process.env.TRUCK_SHOW) console.log(mode, '|', (await p.innerText('[data-truck-fail]')).replace(/\n/g, ' / ')); await shot('fail-' + mode);
      }
      await p.click('[data-truck-rig]'); await p.waitForSelector('#truckPage', { state: 'detached' }); assert.equal(await p.evaluate(() => __trip.state().step), 1, 'Change in Garage opens the trip’s Garage step');
      assert.deepEqual(errors, []); await p.close();
    }
    console.log('truck-route-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
