// Leaving from a destination part-way, on the real pages: the question, the "Create a new trip?" popup (keep, delete, cancel),
// a route or a save that fails, a round trip back to the ORIGINAL start, and a trip with settings per destination. The old
// saved record must be byte for byte the same unless its deletion was chosen and the new one was saved. (Rules: leave-trip.)
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const SHOTS = process.env.LEAVE_SHOTS;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) {
      const p = await browser.newPage({ viewport: { width, height: 800 }, timezoneId: 'America/Chicago' }), errors = []; p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.stack));
      await p.route(/^https?:\/\//, r => r.abort()); await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p);
      const ev = (f, a) => p.evaluate(f, a), shot = async n => { if (SHOTS) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(SHOTS, n + '-' + width + '.png') }); } };
      await ev(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
      await ev(() => {
        const A = __app, S = A.S, N = A.N, H = 3600000; window.__noLeaveAsk = false; S.apiKey = 'TEST'; S.keylessRegular = false; S.hereTraffic = S.googleTraffic = false; S.limitLookup = false; S.walmartPlus = false; Garage.speedFn = () => null;
        RouteWx.forRoute = async () => ({ hazards: [], stats: { points: 2, weather: 2, errors: 0 }, temperatures: [], temps: [] });
        window.__asked = 0; window.__fail = null;
        const line = (a, b, name) => { const mi = Trip.hav(a, b), sec = Math.round(mi / 60 * 3600) + 's'; return { description: name || 'Road', distanceMeters: mi * 1609.344, duration: sec, polyline: { encodedPolyline: Trip.encodePolyline([a, b]) }, legs: [{ distanceMeters: mi * 1609.344, duration: sec, steps: [{ distanceMeters: mi * 1609.344, staticDuration: sec }] }] }; };
        N.computeRoute = (id, key, body) => { __asked++; const b = JSON.parse(body), pt = x => ({ lat: x.location.latLng.latitude, lng: x.location.latLng.longitude });
          setTimeout(() => onNativeResult(id, __fail ? { error: __fail } : { body: JSON.stringify({ routes: [line(pt(b.origin), pt(b.destination), 'New road')] }) }), 5); };
        const at = (label, lat, more) => Object.assign({ label, short: label, address: label + ', 1 Main St, Conway, AR 72032, USA', lat, lng: -92, fromLink: true, placeId: 'P-' + label, timeZone: 'America/Chicago' }, more);
        window.__stops = { round: [at('Home', 34), at('Lake', 34.9), at('Town', 35.6), at('Home', 34, { ret: true })], way: [at('Home', 34), at('Lake', 34.9), at('Town', 35.6), at('Farm', 36.4)] };
        const iso = h => new Date(Math.ceil(Date.now() / H) * H + h * H).toISOString(), local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        window.__put = (id, stops, trip) => { const legs = stops.slice(1).map((b, i) => ({ sel: 0, alts: [line(stops[i], b, 'Old road')] })), joined = Object.assign(Trip.joinRoutes(legs.map(l => l.alts[0])), { _sel: legs.map(() => 0) }), m = Trip.buildRoute(joined, Garage.carModel());
          const list = [20, 90, 140, 200].filter(d => d < m.totalMi).map(d => Object.assign({ id: 'oldstation:' + d, name: 'Exxon', brand: 'exxon', detourExact: true, detourMi: .1, prices: { regular: { price: 3.2, updated: Date.now(), observedAt: Date.now() } } }, m.pointAt(d)));
          const saved = { ownerVehicle: S.carId, route: { stops, legs, restRecords: null }, alts: [joined], altSel: 0, altSure: true, stations: { official: list, google: [{ k: 0, list }], kind: 'gas' }, savedT: Date.now(), prefs: (x => { x.trip.bufferMi = 33; return x; })(TripPrefs.read(S)),
            trip: Object.assign({ link: 'https://maps.app.goo.gl/OLDLINK', fuel: { mode: 'miles', miles: '300' }, milesLeft: '300', bufferMi: 33, minSave: 0, tankPrice: 4, maxDetourMin: 10, avoid: {}, routeChoices: { '0|OLDANSWER': { yes: true } }, hazardExclusions: ['OLDEXCLUSION'], legDepartures: [1, 2, 3], truckDetours: { road: 'OLDDETOUR', by: {} }, leaveFrom: { key: 'lake' } }, trip) };
          A.KV.put('trips', 'trip|' + id, saved); A.KV.put('trips', 'index', [{ id, t: saved.savedT, title: 'old', mi: 1, n: stops.length }].concat((A.KV.get('trips', 'index') || { v: [] }).v.filter(x => x.id !== id))); };
        __put('round', __stops.round, { returnTrip: true, backAuto: false, backAt: local(Date.now() + 50 * H), arrivals: { 'town, 1 main st, conway, ar 72032, usa': { mode: 'extra', extraMi: 44 }, 'lake, 1 main st, conway, ar 72032, usa': { mode: 'fill' }, end: { mode: 'fill' } } });
        __put('way', __stops.way, { arrivals: { 'town, 1 main st, conway, ar 72032, usa': { mode: 'extra', extraMi: 27 } }, windowPlan: { enabled: true, clockVersion: 2, mode: 'depart', planningMode: 'daytime', daytime: { on: true, every: 180, minutes: 20 }, priority: 'cost', windowTimes: { depart: { start: iso(-5), end: iso(-4) }, arrival: { start: '', end: iso(60) }, zones: ['America/Chicago', 'America/Chicago', 'America/Chicago', 'America/Chicago'] },
          destinations: [{ wait: 0, leaveOn: true, leaveStart: iso(-1), leaveEnd: iso(6) }, { wait: 75, arriveOn: true, arriveStart: iso(5), arriveEnd: iso(12), leaveOn: true, leaveStart: iso(20), leaveEnd: iso(24) }, { wait: 0 }] } });
        A.save();
      });
      const rec = id => ev(id => { const o = __app.KV.get('trips', 'trip|' + id); return o && o.v ? JSON.stringify(o.v) : null; }, id), ids = () => ev(() => __app.KV.get('trips', 'index').v.map(x => x.id));
      const open = async id => { if (await ev(() => document.body.classList.contains('trip-on'))) { await ev(() => __trip.close()); await p.waitForFunction(() => !document.body.classList.contains('trip-on')); } await p.click('#btnTrip'); await p.click('[data-hist="' + id + '"]'); await p.waitForSelector('#cfm.on #leaveFuelBox', { state: 'attached' }); };
      const pick = async (name, miles) => { old = await rec(await ev(() => __trip.state().route.histId));   // (closing a trip saves its settings, so the record is read just before choosing)
        await p.click('#cfm .leave-opt:has-text("' + name + '")'); if (miles) { await p.click('#leaveFuel [data-fm="miles"], #leaveFuel button:has-text("Miles")'); await p.fill('#leaveFuel input:visible', String(miles)); await p.locator('#leaveFuel input:visible').blur(); } await p.click('#cfmYes'); };
      const idle = () => p.waitForFunction(() => !__trip.state().busy && !document.querySelector('#leaveNew.on')), title = () => p.innerText('#cfm.on .cfm-t');
      const state = () => ev(() => { const s = __trip.state(), t = __app.S.trip; return { id: s.route.histId, names: s.route.stops.map(x => x.label), step: s.step, ret: s.route.stops.map(x => !!x.ret), miles: s.model && Math.round(s.model.totalMi), trip: JSON.parse(JSON.stringify(t)) }; });

      // the start, Not now and Cancel change nothing; an old "leaving from" is ignored
      let old; const n0 = await ev(() => __asked);
      await open('round'); assert.equal(await ev(() => 'leaveFrom' in __app.S.trip), false); assert.equal(await p.locator('#cfm input[name=leaveFrom]:checked').inputValue(), '', 'asked again, from the start'); assert.deepEqual(await p.locator('#cfm .leave-opt > span').evaluateAll(a => a.map(x => x.firstChild.textContent)), ['Home', 'Lake', 'Town']);
      await p.click('#cfmYes'); await p.waitForSelector('#cfm', { state: 'detached' }); assert.equal(await p.locator('#leaveNew').count(), 0, 'the start needs no new trip');
      await open('round'); const before = await state(); await pick('Lake', 120); await p.waitForSelector('#leaveNew.on');
      const text = await p.innerText('#leaveNew'); assert.match(text, /create a new trip from Lake with the gas you have now: about 120 mi \(\d+%\)/); assert.match(text, /delete the old trip\?/);
      assert.equal(await ev(() => document.activeElement.dataset.leave), 'keep', 'keeping is the default'); assert.ok(await ev(() => [...document.querySelectorAll('#leaveNew .btn, #leaveNew .cfm')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && b.scrollWidth <= b.clientWidth + 1; }))); await shot('popup');
      await p.click('#leaveNew [data-leave=""]'); await p.waitForSelector('#leaveNew', { state: 'detached' }); assert.deepEqual(await state(), before, 'Cancel changes nothing');
      assert.equal(await rec('round'), old); assert.deepEqual(await ids(), ['way', 'round']); assert.equal(await ev(() => __asked), n0, 'no route was asked for');

      // a route that fails, though deleting was chosen
      await ev(() => { __fail = 'You are offline.'; }); await open('round'); await pick('Lake', 120); await p.click('#leaveNew [data-leave="delete"]'); await p.waitForFunction(() => /wasn.t created/.test((document.querySelector('#cfm.on') || {}).textContent || ''));
      assert.match(await p.innerText('#cfm.on'), /You are offline\.[\s\S]*old trip is unchanged/); await shot('failed'); await p.click('#cfmYes'); await p.waitForSelector('#cfm', { state: 'detached' });
      assert.equal(await rec('round'), old, 'the old trip is whole'); assert.deepEqual(await ids(), ['way', 'round']); assert.deepEqual(await state(), before, 'and back on screen');
      // the route comes, but the phone can't store the trip
      await ev(() => { __fail = null; const put = __app.KV.put; window.__realPut = put; __app.KV.put = function (a, k, v) { return a === 'trips' && /^trip\|t/.test(k) && v ? false : put.apply(this, arguments); }; });
      await open('round'); await pick('Lake', 120); await p.click('#leaveNew [data-leave="delete"]'); await p.waitForFunction(() => /wasn.t created/.test((document.querySelector('#cfm.on') || {}).textContent || '')); await p.click('#cfmYes'); await p.waitForSelector('#cfm', { state: 'detached' });
      await ev(() => { __app.KV.put = __realPut; }); assert.equal(await rec('round'), old); assert.deepEqual(await ids(), ['way', 'round']); assert.deepEqual(await state(), before);

      // keep: a round trip from the lake goes on to town, then to the original start
      await open('round'); await pick('Lake', 120); await p.click('#leaveNew [data-leave="keep"]'); await idle(); await p.waitForFunction(() => __trip.state().route.histId && __trip.state().route.histId !== 'round');
      let s = await state(); assert.deepEqual([s.names, s.ret], [['Lake', 'Town', 'Home'], [false, false, true]]); assert.equal(s.step, await ev(() => __trip.steps.ROUTE)); assert.equal(await rec('round'), old, 'the old trip is kept as it was');
      assert.deepEqual([s.trip.returnTrip, s.trip.returnTo.lat, s.trip.fuel.mode, +s.trip.milesLeft, s.trip.departNow, s.trip.bufferMi], [true, 34, 'miles', 120, true, 33]); assert.equal(s.trip.arrivals.end.mode, 'fill');
      assert.equal(s.trip.arrivals['town, 1 main st, conway, ar 72032, usa'].extraMi, 44); assert.equal(Object.keys(s.trip.arrivals).length, 2); assert.match(await p.innerText('#tpBody'), /Round trip back to Home/);
      assert.equal(await ev(() => document.documentElement.scrollWidth > innerWidth), false); await shot('new-trip');
      const made = await rec(s.id); for (const x of ['OLD', 'Old road', 'oldstation', '"planned":{', 'legSlots', 'leaveFrom']) assert.ok(!made.includes(x), 'nothing of the old plan: ' + x); assert.ok(made.includes('New road')); assert.deepEqual(await ids(), [s.id, 'way', 'round']);
      // Round trip off and on, or a stop retyped, still ends at the original start
      assert.deepEqual(await ev(() => { const st = __trip.state(); document.getElementById('tRound').click(); const off = __trip.state().route.stops.map(x => x.label); document.getElementById('tRound').click(); return [off, st.route.stops.map(x => x.label)]; }), [['Lake', 'Town'], ['Lake', 'Town', 'Home']]);

      // the saved new trip reopens before any station search, then plans from the lake with the level given
      await open(s.id); assert.deepEqual(await p.locator('#cfm .leave-opt').count(), 2); await p.click('#cfmNo'); await p.waitForSelector('#cfm', { state: 'detached' }); s = await state(); assert.deepEqual(s.names, ['Lake', 'Town', 'Home']); assert.equal(s.trip.returnTo.lat, 34);
      await ev(() => { const m = __trip.state().model; __app.S.trip.backAuto = true; window.__list = [30, 100].map(d => Object.assign({ id: 'new:' + d, name: 'Exxon', brand: 'exxon', detourExact: true, detourMi: .1, prices: { regular: { price: 3.1, updated: Date.now(), observedAt: Date.now() } } }, m.pointAt(d))); StationStore.observe(__list, 'gas'); });
      assert.equal(await ev(() => __trip.state().replay || null), null, 'no saved station list yet, so it will search');

      // delete, with the list of saved trips full: only the old one goes
      await ev(() => { const l = __app.KV.get('trips', 'index').v.filter(x => x.id !== 'round'); for (let i = 0; l.length < 24; i++) { l.push({ id: 'f' + i, t: 1, title: 'f', mi: 1, n: 2 }); __app.KV.put('trips', 'trip|f' + i, { f: i }); } l.push({ id: 'round', t: 2, title: 'old', mi: 1, n: 4 }); __app.KV.put('trips', 'index', l); });
      const full = await ids(); await open('round'); await pick('Town', 90); await p.click('#leaveNew [data-leave="delete"]'); await idle(); await p.waitForFunction(() => !__app.KV.get('trips', 'index').v.some(x => x.id === 'round'));
      s = await state(); assert.deepEqual([s.names, s.ret, s.trip.returnTrip, s.trip.returnTo], [['Town', 'Home'], [false, false], false, undefined], 'the last stop before the way back: a plain drive home'); assert.ok(s.miles > 100 && s.miles < 125);
      assert.equal(await rec('round'), null); assert.deepEqual(await ids(), [s.id].concat(full.filter(x => x !== 'round')), 'no other trip was pushed out');
      // keep, with the list full: the oldest other trip makes room, not the one you kept
      await ev(() => { const l = __app.KV.get('trips', 'index').v, w = l.find(x => x.id === 'way'); __app.KV.put('trips', 'index', l.filter(x => x !== w).concat(w)); }); const full2 = await ids(); assert.equal(full2.length, 25);

      // settings per destination and time windows
      await open('way'); await pick('Lake', 150); await p.waitForSelector('#leaveNew.on'); assert.match(await p.innerText('#leaveNew'), /can.t tell how long you.ve already driven today/); await shot('popup-rests'); assert.ok(await ev(() => document.querySelector('#leaveNew .cfm').getBoundingClientRect().bottom <= innerHeight));
      const old2 = old; await p.keyboard.press('Enter'); await idle(); await p.waitForFunction(() => __trip.state().route.histId !== 'way'); s = await state(); const w = s.trip.windowPlan, o2 = JSON.parse(old2).trip.windowPlan;
      assert.deepEqual(s.names, ['Lake', 'Town', 'Farm']); assert.equal(w.windowTimes.depart.end, o2.destinations[0].leaveEnd, 'leaving the lake is now the departure'); assert.equal(w.windowTimes.arrival.end, o2.windowTimes.arrival.end); assert.equal(w.destinations.length, 2);
      assert.deepEqual([w.destinations[0].wait, w.destinations[0].arriveEnd, w.destinations[0].leaveStart], [75, o2.destinations[1].arriveEnd, o2.destinations[1].leaveStart]); assert.equal(s.trip.arrivals['town, 1 main st, conway, ar 72032, usa'].extraMi, 27); assert.equal(await ev(() => __trip.timesNeed()), null, 'the windows are valid as they are');
      assert.equal(await rec('way'), old2); const now = await ids(); assert.equal(now.length, 25); assert.ok(now.includes('way') && !now.includes(full2[23])); assert.ok(!(await rec(s.id)).includes('OLD'));
      // a hotel chosen for later comes along; when to leave it is worked out again
      await ev(() => { const h = Date.now() + 30 * 3600000, st = __stops.way.slice(); st.splice(2, 0, Object.assign({}, st[1], { label: 'Hotel', short: 'Hotel', lat: 35.2, placeId: undefined, stopRole: 'rest', restId: 'rest|h', rest: { site: { id: 'h', name: 'Hotel', lat: 35.2, lng: -92, kind: 'lodging', source: 'Test', amenities: {}, timeZone: 'America/Chicago' }, minimumRest: 60, maximumStay: 1440, overlap: true, leaveAt: h, pendingTiming: false, samples: [] } })); __put('hotel', st, {}); });
      await open('hotel'); await pick('Lake', 150); await p.click('#leaveNew [data-leave="keep"]'); await idle(); await p.waitForFunction(() => __trip.state().route.histId !== 'hotel');
      s = await state(); assert.deepEqual(s.names, ['Lake', 'Hotel', 'Town', 'Farm']); assert.equal(await rec('hotel'), old); assert.deepEqual(await ev(() => { const r = __trip.state().route.stops[1].rest; return [r.site.id, r.leaveAt, r.pendingTiming]; }), ['h', null, true]);
      assert.deepEqual(errors, []); await p.close();
    }
    console.log('leave-trip-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 2500)); process.exit(1); });
