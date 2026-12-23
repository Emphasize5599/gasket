// A trip template changes only when you change it (owner: "my templates are updating without me pressing the update button").
// Every way of using one is tried on the real pages, and each must leave the stored templates exactly as they were; then the
// ways that should change one, and which vehicle a new trip starts with. All the uses are tried before the test fails.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright'), UI = require('./settings-ui');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 320, height: 800 } }), errors = [], changed = []; p.setDefaultTimeout(+process.env.TEMPLATE_WAIT || 20000); p.on('pageerror', e => errors.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort()); await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p);
    const ev = (f, a) => p.evaluate(f, a), inTrip = () => p.waitForFunction(() => document.body.classList.contains('trip-on'));
    const stored = () => ev(() => { const s = JSON.parse(__app.N.loadSettings()); return JSON.stringify([s.tripDefaults, s.tripTemplates, s.tripTemplateId]); });
    const reload = async () => { await ev(() => sessionStorage.setItem('standinRestored', JSON.stringify({ s: __app.N.loadSettings() }))); await p.reload(); await p.waitForFunction(() => window.__app && window.__trip && window.TripPrefs); };
    const start = async name => { await p.click('#btnTrip'); await p.click('#tripPick [data-trip-advanced]'); await p.waitForFunction(() => document.querySelector('#tplAsk.on') || document.body.classList.contains('trip-on')); if (await p.locator('#tplAsk.on').count()) { if (name) await p.selectOption('#tplAskSel', { label: name }); await p.click('#tplAskYes'); } await inTrip(); };
    const close = async () => { await ev(() => { __trip.close(); __app.save(); }); await p.waitForFunction(() => !document.body.classList.contains('trip-on')); };
    // what a driver changes for one trip: reserve, minutes, a Settings-type choice, the vehicle
    const edit = n => ev(n => { const S = __app.S; S.trip.bufferMi = n; S.trip.maxDetourMin = 3; S.trafficEnergy = !S.trafficEnergy; S.restSources = { ridb: { on: false, n } }; S.speed = Object.assign({}, S.speed, { max: 60 }); S.carId = S.cars[2].id; __app.save(); }, n);

    // two templates of the owner's own: the default with the first car, "Road" with the second
    await ev(() => { Garage.installDemo(); const S = __app.S; S.carId = S.cars[0].id; __app.save(); });
    await UI.template(p, 'Parameters'); await p.fill('#tBuffer', '33'); await UI.saveTemplate(p); await p.click('#sDone');
    await ev(() => { const S = __app.S, prefs = JSON.parse(JSON.stringify(S.tripDefaults)); prefs.trip.bufferMi = 90; prefs.carId = S.cars[1].id; TripPrefs.add(S, 'Road', prefs); __app.save(); });
    const tripSaved = async () => { await ev(fs.readFileSync('tests/trip_mocks.js', 'utf8')); await ev(() => { const S = __app.S, A = __app, prefs = JSON.parse(JSON.stringify(S.tripDefaults)); prefs.trip.bufferMi = 77; prefs.carId = S.cars[2].id;
      const alts = __mocks.route({ origin: { placeId: 'P-start' }, destination: { placeId: 'P-end' }, computeAlternativeRoutes: true }).routes.map(a => Object.assign(a, { websiteApproximate: true })), m = Trip.buildRoute(alts[0], Garage.carModel()), pt = i => ({ lat: m.pts[i].lat, lng: m.pts[i].lng });
      const t = { route: { stops: [Object.assign({ label: 'Start', address: '100 Main St' }, pt(0)), Object.assign({ label: 'End', address: '200 Main St' }, pt(m.pts.length - 1))] }, alts, altSel: 0, trip: { fuel: { mode: 'miles', miles: '180' }, milesLeft: '180', avoid: {} }, prefs, stations: { official: [], google: [{ k: 0, list: [] }] }, savedT: Date.now() };
      A.KV.put('trips', 'trip|sv', t); A.KV.put('trips', 'index', [{ id: 'sv', title: 'Start → End', t: t.savedT, mi: 318, via: 'Test route', n: 0 }]); }); };   // (the stand-in for the phone's storage forgets trips on a reload)
    const mine = await stored(); assert.equal(JSON.parse(mine)[0].trip.bufferMi, 33);
    const same = async (what, fn) => { await fn(); const now = await stored(); if (now === mine) return; const a = JSON.parse(mine), b = JSON.parse(now), d = []; (function diff(x, y, at) { if (x && y && typeof x === 'object' && typeof y === 'object') return new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => diff(x[k], y[k], at + '.' + k)); if (x !== y) d.push(at.slice(1) + ': ' + JSON.stringify(x) + ' -> ' + JSON.stringify(y)); })(a, b, '');
      changed.push(what + ' (' + d.slice(0, 6).join(', ') + ')'); await ev(m => { const S = __app.S; [S.tripDefaults, S.tripTemplates, S.tripTemplateId] = JSON.parse(m); if (!window.__tripPrefsHeld) TripPrefs.apply(S, S.tripDefaults); __app.save(); }, mine); };
    const open = async () => { await p.click('#btnTrip'); await p.click('[data-hist="sv"]:visible'); await inTrip(); await p.waitForFunction(() => __trip.state().model && !__trip.state().busy); };

    // ---- using them ----
    await same('a trip from the default template, changed and closed', async () => { await start(); await edit(55); await close(); });
    await same('another vehicle picked in a trip, then the app restarted', async () => { await start(); await ev(() => { __app.S.carId = __app.S.cars[2].id; }); await close(); await reload(); await ev(() => __app.save()); });
    await tripSaved(); await same('a trip from another template, changed and closed', async () => { await start('Road'); assert.equal(await ev(() => __app.S.trip.bufferMi), 90); await edit(56); await close(); });
    await same('a saved trip opened, changed and closed', async () => { await open(); assert.equal(await ev(() => __app.S.trip.bufferMi), 77); await edit(57); await close(); });
    await same('that trip continued', async () => { await ev(() => __trip.open()); await inTrip(); await edit(58); await close(); });
    assert.equal(await ev(() => __app.KV.get('trips', 'trip|sv').v.prefs.trip.bufferMi), 58, 'the saved trip kept what was changed in it');
    await same('the app stopped in the middle of a trip', async () => { await start(); await edit(59); await reload(); await ev(() => __app.save()); await start(); await close(); });
    await same('demo vehicles added', async () => { await ev(() => { const S = __app.S; S.cars.pop(); Garage.installDemo(); __app.save(); }); await start(); await close(); });
    await same('a trip’s settings left in S outside a trip', async () => { await edit(60); await start(); await close(); });
    await same('Settings opened and closed', async () => { await UI(p, 'trip'); await p.click('#sDone'); });
    await same('the template editor cancelled', async () => { await UI.template(p, 'Parameters'); await p.fill('#tBuffer', '12'); await p.click('#tClose'); await p.waitForFunction(() => !__trip.template.on()); await p.click('#sDone'); });
    assert.deepEqual(changed, [], 'these changed a template:\n  ' + changed.join('\n  ') + '\n');

    // ---- the vehicle: your template's own, whatever you drove last ----
    const cars = await ev(() => __app.S.cars.map(c => c.id)), car = () => ev(() => __app.S.carId);
    await ev(() => { __app.S.carId = __app.S.cars[2].id; __app.save(); }); await start(); assert.equal(await car(), cars[0], 'the default template’s'); await ev(() => { __app.S.carId = __app.S.cars[2].id; }); await close(); assert.equal(await car(), cars[2], 'outside a trip, the one you picked last');
    await reload(); assert.equal(await car(), cars[2], 'after a restart too'); await start('Road'); assert.equal(await car(), cars[1], 'Road’s'); await close();
    await ev(() => { __app.S.carId = __app.S.cars[2].id; __app.save(); }); await UI.template(p, 'Parameters'); assert.equal(await car(), cars[0]); await p.click('#tClose'); await p.waitForFunction(() => !__trip.template.on()); await p.click('#sDone'); assert.equal(await car(), cars[2], 'cancelling the editor leaves your vehicle alone');

    // ---- Settings’ own switches: they change the default template, say so, and last ----
    await UI(p, 'trip'); assert.match(await p.innerText('#tplCard'), /part of your default template/);
    const before = JSON.parse(await stored()); await ev(() => { const c = document.querySelector('.settings-group:not(.hidden) [data-k="limitLookup"]'); c.click(); }); await p.fill('#earlyDepartMin', '35'); await p.click('#settingsBack'); await p.click('[data-settings-group="rest"]'); assert.match(await p.innerText('.settings-group:not(.hidden)'), /part of your default trip template/);
    await ev(() => { const r = document.querySelector('.settings-group:not(.hidden) [data-rest-limit]'); r.value = 45; r.dispatchEvent(new Event('change', { bubbles: true })); }); await p.click('#sDone');
    let now = JSON.parse(await stored()); assert.deepEqual([now[0].top.limitLookup, now[0].top.earlyDepartMin, now[0].top.restDetourMin], [false, 35, 45]); assert.deepEqual(now[0].trip, before[0].trip); assert.equal(now[0].carId, before[0].carId, 'not the vehicle'); assert.deepEqual(now[1], before[1], 'not the other template');
    await start(); assert.deepEqual(await ev(() => [__app.S.limitLookup, __app.S.earlyDepartMin, __app.S.restDetourMin]), [false, 35, 45]); await close(); await reload(); assert.deepEqual(await ev(() => [__app.S.limitLookup, __app.S.earlyDepartMin, __app.S.restDetourMin]), [false, 35, 45], 'after a restart');

    // ---- someone who never made one: the vehicle picked last ----
    await UI(p, 'trip'); await p.click('#tplReset'); await p.click('#cfmYes'); await p.waitForFunction(() => __app.S.tripDefaults.trip.bufferMi === 40); await p.click('#sDone');
    await ev(() => { __app.S.carId = __app.S.cars[1].id; __app.save(); }); await start(); assert.equal(await car(), cars[1], 'Gasket’s own settings, your last vehicle'); await close();
    assert.deepEqual(errors, []); console.log('template-fixed-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
