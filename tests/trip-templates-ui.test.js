// Several trip templates: Settings → Trip defaults adds, edits, renames, deletes and picks the default; with more than
// one, Basic / Advanced ask which template the trip starts from (a dropdown, the default first); a trip's settings can be
// saved into any template or a new one. Waits on state, never on animations or toasts; each stage names itself.
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright');
const UI = require('./settings-ui');
const stage = async (where, name, fn) => { try { return await fn(); } catch (e) { const m = String(e && e.message), tag = '[' + where + '] ' + name + ': '; if (e && typeof e === 'object') { e.message = tag + m; if (e.stack) e.stack = String(e.stack).replace(m, tag + m); throw e; } throw new Error(tag + m); } };
const names = p => p.locator('#tplCard [data-tpl-edit] b').evaluateAll(es => es.map(e => e.childNodes[0].textContent.trim()));
const closeTrip = async p => { await p.click('#tClose'); await p.waitForFunction(() => !document.body.classList.contains('trip-on') || document.querySelector('#cfm.on')); if (await p.locator('#cfm.on').count()) await p.click('#cfmYes'); await p.waitForFunction(() => !document.body.classList.contains('trip-on')); };
// Trip → a planning mode; returns the template popup's options, or null when the trip started without asking
const startTrip = async (p, mode) => {
  await p.click('#btnTrip'); await p.waitForSelector('#tripPick');
  await p.click(mode === 'basic' ? '#tripModeBasic' : '#tripPick [data-trip-advanced]');
  await p.waitForFunction(() => document.querySelector('#tplAsk.on') || document.body.classList.contains('trip-on'));
  return await p.locator('#tplAsk.on').count() ? p.locator('#tplAskSel option').evaluateAll(es => es.map(e => e.textContent)) : null;
};
const answer = async (p, yes) => { await p.click(yes ? '#tplAskYes' : '#tplAskNo'); await p.waitForSelector('#tplAsk', { state: 'detached' }); };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) {
      const p = await browser.newPage({ viewport: { width, height: 800 } }), errors = [], at = width + 'px';
      p.setDefaultTimeout(20000);
      p.on('pageerror', e => errors.push(e.message));
      await stage(at, 'start with one template', async () => {
        await p.route(/^https?:\/\//, r => r.abort());
        await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
        await require('./onboarding-ui')(p);
        await p.evaluate(() => { const S = __app.S; Garage.installDemo(); S.trip.bufferMi = 33; S.tripDefaults = TripPrefs.read(S); delete S.tripTemplates; __app.save(); });
        assert.equal(await startTrip(p, 'advanced'), null, 'one template: no popup');
        assert.equal(await p.evaluate(() => __app.S.trip.bufferMi), 33);
        await closeTrip(p);
        await UI(p, 'trip');
        assert.deepEqual(await names(p), ['Edit trip template'], 'your one template, as before');
        assert.equal(await p.locator('#tplCard .tpl-acts').count(), 0);
      });
      await stage(at, 'add a template', async () => {
        await p.click('#tplAdd'); await p.waitForSelector('#tplAsk.on');
        await p.click('#tplAskYes'); assert.equal(await p.locator('#tplAsk.on').count(), 1, 'a name is needed');
        await p.fill('#tplAskName', 'Road trip'); await answer(p, true);
        await p.waitForFunction(() => __trip.template.on());
        assert.match(await p.innerText('.tpl-banner'), /Trip template: Road trip/);
        // 0.0.650 CI: the (?) pass (app.js qify, the next frame) moved #tBuffer between fill's focus and its typing, so 90
        // was lost. That frame now always lands there: frames wait until #tBuffer has focus.
        await p.evaluate(() => { const raf = requestAnimationFrame.bind(window); let held = [];
          window.requestAnimationFrame = cb => { held.push(cb); return 0; };
          document.addEventListener('focusin', function go(e) { if (e.target.id !== 'tBuffer') return; document.removeEventListener('focusin', go, true); window.requestAnimationFrame = raf; const q = held; held = []; setTimeout(() => q.forEach(cb => cb(performance.now())), 0); }, true); });
        await p.click('#tpSteps [data-step][title="Parameters"]'); await p.waitForSelector('#tpSteps .on[title="Parameters"]');
        assert.equal(await p.inputValue('#tBuffer'), '33', 'a copy of your default');
        await p.fill('#tBuffer', '90');
        assert.equal(await p.evaluate(() => document.activeElement.id + ' ' + __app.S.trip.bufferMi), 'tBuffer 90', 'typing survives the (?) pass');
        await UI.saveTemplate(p);
        assert.deepEqual(await names(p), ['My template', 'Road trip']);
        assert.equal(await p.locator('#tplCard [data-tpl-edit] .tpl-def').count(), 1);
        assert.deepEqual(await p.evaluate(() => { const S = __app.S; return [S.tripDefaults.trip.bufferMi, TripPrefs.prefsOf(S, S.tripTemplates[1].id).trip.bufferMi, S.trip.bufferMi]; }), [33, 90, 33], 'your default stays (defaults, Road trip, S.trip): ' + JSON.stringify(await p.evaluate(() => { const S = __app.S; return { got: [S.tripDefaults.trip.bufferMi, (TripPrefs.prefsOf(S, (S.tripTemplates[1] || {}).id).trip || {}).bufferMi, S.trip.bufferMi], templates: S.tripTemplates.map(t => t.name), held: !!window.__tripPrefsHeld, log: (window.FLog && FLog.entries ? FLog.entries().slice(-6).map(e => e.m || '') : []) }; })));
        assert.ok(!await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'no sideways scroll');
      });
      await stage(at, 'pick a template for a trip', async () => {
        await p.click('#sDone');
        assert.deepEqual(await startTrip(p, 'advanced'), ['My template (default)', 'Road trip']);
        assert.equal(await p.inputValue('#tplAskSel'), 'default', 'the default is picked');
        await p.selectOption('#tplAskSel', { label: 'Road trip' }); await answer(p, true);
        await p.waitForFunction(() => document.body.classList.contains('trip-on'));
        assert.deepEqual(await p.evaluate(() => [__app.S.trip.bufferMi, __app.S.trip.plannerMode]), [90, 'advanced']);
        await closeTrip(p);
        assert.equal(await p.evaluate(() => __app.S.trip.bufferMi), 33, 'closing puts your default back');
        assert.deepEqual(await startTrip(p, 'basic'), ['My template (default)', 'Road trip'], 'Basic asks too');
        await answer(p, false);
        assert.ok(await p.locator('#tripPick').isVisible(), 'Cancel: back to Plan a trip, nothing started');
        assert.ok(!await p.evaluate(() => document.body.classList.contains('trip-on')));
        await p.click('#tripModeBasic'); await p.waitForSelector('#tplAsk.on'); await answer(p, true);
        await p.waitForFunction(() => document.body.classList.contains('trip-on'));
        assert.deepEqual(await p.evaluate(() => [__app.S.trip.bufferMi, __app.S.trip.plannerMode]), [33, 'basic'], 'the default when you just press Start');
      });
      await stage(at, 'save a trip as a new template', async () => {
        await closeTrip(p);
        // a saved trip (Parameters needs a route)
        await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
        await p.evaluate(() => {
          const S = __app.S, A = __app, alts = __mocks.route({ origin: { placeId: 'P-start' }, destination: { placeId: 'P-end' }, computeAlternativeRoutes: true }).routes.map(a => Object.assign(a, { websiteApproximate: true }));
          const m = Trip.buildRoute(alts[0], Garage.carModel()), pt = i => ({ lat: m.pts[i].lat, lng: m.pts[i].lng });
          const t = { route: { stops: [Object.assign({ label: 'Start', address: '100 Main St' }, pt(0)), Object.assign({ label: 'End', address: '200 Main St' }, pt(m.pts.length - 1))] },
            alts, altSel: 0, trip: { fuel: { mode: 'miles', miles: '180' }, milesLeft: '180', avoid: {} }, prefs: JSON.parse(JSON.stringify(S.tripDefaults)), stations: { official: [], google: [{ k: 0, list: [] }] }, savedT: Date.now() };
          A.KV.put('trips', 'trip|sv', t); A.KV.put('trips', 'index', [{ id: 'sv', title: 'Start → End', t: t.savedT, mi: 318, via: 'Test route', n: 0 }]);
        });
        await p.click('#btnTrip'); await p.waitForSelector('[data-hist="sv"]:visible'); await p.click('[data-hist="sv"]');
        await p.waitForFunction(() => document.body.classList.contains('trip-on') && __trip.state().model);
        await p.evaluate(() => __trip.step(4)); await p.waitForSelector('#tSaveTemplate');
        await p.fill('#tBuffer', '61');
        await p.click('#tSaveTemplate'); await p.waitForSelector('#tplAsk.on');
        assert.deepEqual(await p.locator('#tplAskSel option').evaluateAll(es => es.map(e => e.textContent)), ['My template (default)', 'Road trip', 'New template\u2026']);
        assert.ok(await p.locator('#tplAskNameF.hidden').count(), 'no name field for an existing template');
        await p.selectOption('#tplAskSel', ''); assert.ok(await p.locator('#tplAskName').isVisible());
        await p.fill('#tplAskName', 'Commute'); await answer(p, true);
        await p.waitForFunction(() => (__app.S.tripTemplates || []).length === 3);
        assert.deepEqual(await p.evaluate(() => { const S = __app.S, t = S.tripTemplates[2]; return [t.name, t.prefs.trip.bufferMi, S.tripDefaults.trip.bufferMi]; }), ['Commute', 61, 33]);
        await closeTrip(p);
      });
      await stage(at, 'make default, rename, delete', async () => {
        await UI(p, 'trip');
        await p.click('#tplCard .tpl-row:nth-child(4) [data-tpl-default]');   // Road trip (rows follow the h3 and lead text)
        await p.waitForFunction(() => __app.S.tripTemplates.find(t => t.id === __app.S.tripTemplateId).name === 'Road trip');
        assert.deepEqual(await p.evaluate(() => [__app.S.tripDefaults.trip.bufferMi, __app.S.trip.bufferMi]), [90, 90], 'its settings are your defaults now');
        assert.deepEqual(await names(p), ['Road trip', 'My template', 'Commute'], 'the default first');
        await p.click('#tplCard [data-tpl-rename]'); await p.waitForSelector('#tplAsk.on');
        assert.equal(await p.inputValue('#tplAskName'), 'Road trip');
        await p.fill('#tplAskName', 'Long haul'); await answer(p, true);
        await p.waitForFunction(() => __app.S.tripTemplates.some(t => t.name === 'Long haul'));
        const del = p.locator('#tplCard .tpl-row', { hasText: 'Commute' }).locator('[data-tpl-del]');
        await del.click(); await p.waitForSelector('#cfm.on'); await p.click('#cfmYes');
        await p.waitForFunction(() => __app.S.tripTemplates.length === 2);
        assert.deepEqual(await names(p), ['Long haul', 'My template']);
        assert.equal(await p.locator('#tplCard .tpl-row').first().locator('[data-tpl-del]').count(), 0, 'the default can\'t be deleted');
        await p.click('#sDone');
        assert.deepEqual(await startTrip(p, 'advanced'), ['Long haul (default)', 'My template']);
        await answer(p, true); await p.waitForFunction(() => document.body.classList.contains('trip-on'));
        assert.equal(await p.evaluate(() => __app.S.trip.bufferMi), 90);
        await closeTrip(p);
      });
      await stage(at, 'templates last', async () => {
        // the desktop stand-in keeps settings across a reload this way (as onboarding-preferences does); the phone saves them
        await p.evaluate(() => sessionStorage.setItem('standinRestored', JSON.stringify({ s: __app.N.loadSettings() })));
        await p.reload(); await p.waitForFunction(() => window.__app && window.TripPrefs && __app.S.tripTemplates);
        assert.deepEqual(await p.evaluate(() => [__app.S.tripTemplates.map(t => t.name), __app.S.tripDefaults.trip.bufferMi]), [['My template', 'Long haul'], 90], 'kept (in the order you made them; the card shows the default first)');
        assert.deepEqual(errors, []);
      });
      await p.close();
    }
    console.log('trip-templates-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
