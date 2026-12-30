// Settings > Help > Demo vehicles: sets added and removed without touching trips, templates or your own car; every demo opens in
// the garage and its editor; an older version's untouched demos are updated at the next start.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
const url = pathToFileURL(path.resolve('assets/web/index.html')).href, shots = process.env.SHOTS;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) {
      const p = require('./editor_guard')(await b.newPage({ viewport: { width, height: 900 } })), errors = []; p.on('pageerror', e => errors.push(e.message));
      const shot = async n => { if (shots) await p.screenshot({ path: path.join(shots, 'demo-' + width + '-' + n + '.png') }); };
      const wide = () => p.evaluate(() => [document.documentElement].concat([...document.querySelectorAll('.sub-body, .page')]).some(e => e.scrollWidth > e.clientWidth + 1));
      await p.goto(url); await require('./onboarding-ui')(p);
      const before = await p.evaluate(() => {
        const S = __app.S; S.cars = [{ id: 'mine', year: 2020, make: 'Testmake', model: 'Testcar', trim: 'Base', name: 'Mine', type: 'car', power: 'gas', grade: 'regular', tank: 12, obs: { city: 30, hwy: 40 }, entries: [], info: {} }]; S.carId = 'mine';
        S.trip.bufferMi = 33; S.trip.minSave = 2.5; S.trip.maxDetourMin = 12; S.tripDefaults = TripPrefs.read(S); __app.save(); TripPrefs.templates(S); window.keep = () => JSON.stringify([S.trip, S.tripDefaults, S.tripTemplates, S.cars.filter(c => c.id === 'mine').map(c => Object.assign({}, c, { recalls: 0, pic: 0 })), S.tripTemplateId]); return keep();
      });
      await p.click('#btnSettings'); await require('./settings-ui')(p, 'help'); await p.click('#sDemo'); await p.waitForSelector('.demo-set');
      assert.equal(await p.locator('.demo-set').count(), 4); assert.equal(await p.isDisabled('#demoRemoveAll'), true); assert.equal(await wide(), false); await shot('sets');
      const rest = () => p.evaluate(() => { const o = Object.assign({}, __app.S); delete o.cars; return JSON.stringify(o); }), restBefore = await rest();
      for (const id of ['everyday', 'towing', 'trucks', 'buses']) await p.click('[data-demo-add="' + id + '"]');
      assert.equal(await p.evaluate(() => __app.S.cars.length), 16); assert.equal(await p.evaluate(() => __app.S.carId), 'mine', 'your car stays selected');
      assert.equal(await p.evaluate(() => keep()), before, 'trip settings, defaults, templates and your car: unchanged'); assert.equal(await rest(), restBefore, 'no other setting either'); await shot('added');
      await p.click('[data-demo-remove="buses"]'); await p.click('#cfmYes'); await p.waitForFunction(() => __app.S.cars.length === 12); assert.equal(await p.locator('[data-demo-add="buses"]').count(), 1);
      await p.click('[data-demo-add="buses"]'); await p.click('.sub-page .sub-back'); await p.click('#sDone');

      await require('./onboarding-ui').openTrip(p); await p.evaluate(() => { Tires.airDue = () => false; Climate.ackDue = () => false; });
      for (const id of await p.evaluate(() => __app.S.cars.filter(Garage.isDemo).map(c => c.id))) {
        await p.evaluate(id => { __trip.step(1); __app.S.carId = id; Garage.redraw(); }, id);
        await p.waitForFunction(() => document.querySelector('#tGarage').innerText.includes(Garage.shortName(Garage.car())) && /\(demo\)$/.test(Garage.shortName(Garage.car())), null, { timeout: 8000 }).catch(() => assert.fail(id + ' is named as a demo')); assert.equal(await p.evaluate(() => Garage.ok()), true, id + ' is ready to plan with');
        if (['demo-semi', 'demo-artic'].includes(id)) { await p.evaluate(() => { document.querySelector('#gInfo').open = true; }); await shot(id); }
        await p.click('#gEdit'); await p.waitForFunction(() => { const s = document.querySelector('.car-edit #gSave'); return s && !s.disabled; }, null, { timeout: 8000 }).catch(() => assert.fail(id + ' can be saved as it is')); assert.equal(await wide(), false, id);
        if (['demo-semi', 'demo-coach'].includes(id)) { await p.evaluate(() => { const g = document.querySelector('#gSize'); if (g) { g.open = true; g.scrollIntoView(); } }); await shot(id + '-edit'); }
        await p.click('#gDiscard'); await p.click('#cfmYes'); await p.waitForFunction(() => !document.querySelector('.car-edit') && !document.querySelector('#cfm'));
        // choosing it for a trip changes the fuel in the tank, nothing you set
        await p.evaluate(() => __trip.step(4)); await p.waitForSelector('#tMaxMin', { state: 'attached' });
        assert.deepEqual(await p.evaluate(() => [__app.S.trip.bufferMi, __app.S.trip.minSave, __app.S.trip.maxDetourMin]), [33, 2.5, 12], id + ' leaves the trip settings alone');
      }
      // what the demos fill in is on the page: the log and its averages, the hours rules
      await p.evaluate(() => { __trip.step(1); __app.S.carId = 'demo-prime'; Garage.redraw(); document.querySelector('#gObs').open = true; });
      assert.match(await p.innerText('#gObs'), /56\.4 city \(1\)/); assert.match(await p.innerText('#gObs'), /highway \(3\)/); assert.equal(await p.locator('#oLog tbody tr').count(), 5); assert.equal(await wide(), false);
      // a demo turned into another vehicle keeps none of its example answers
      await p.evaluate(() => { __app.S.carId = 'demo-f650'; Garage.redraw(); }); await p.click('#gEdit'); await p.waitForSelector('.car-edit #gHoursRules'); assert.equal(await p.inputValue('#gHoursRules'), 'none');
      await p.click('#gDiscard'); await p.click('#cfmYes'); await p.waitForFunction(() => !document.querySelector('.car-edit') && !document.querySelector('#cfm'));
      await p.evaluate(() => { __app.S.carId = 'demo-ram3500'; const c = Garage.car(); c.hoursRules = 'none'; c.propulsion = { heatPump: true }; Garage.redraw(); }); await p.click('#gEdit'); await p.waitForSelector('#gCustomModel', { state: 'attached' });
      await p.evaluate(() => { const e = document.querySelector('#gCustomModel'); e.value = 'Othermodel'; e.onchange(); });
      assert.deepEqual(await p.evaluate(() => { const c = Garage.car(); return [c.model, c.hoursRules, c.propulsion, c.demoFeatures, c.demoMpg].map(x => x === undefined ? null : x); }), ['Othermodel', null, null, null, null]);
      await p.click('#gDiscard'); await p.click('#cfmYes'); await p.waitForFunction(() => !document.querySelector('.car-edit') && !document.querySelector('#cfm'));
      await p.evaluate(() => { __trip.close(); window.old = JSON.stringify(__app.S.cars.find(c => c.id === 'mine')); });
      await p.click('#btnSettings'); await require('./settings-ui')(p, 'help'); await p.click('#sDemo'); await p.click('#demoRemoveAll'); await p.click('#cfmYes');
      await p.waitForFunction(() => __app.S.cars.length === 1); assert.equal(await p.evaluate(() => JSON.stringify(__app.S.cars[0]) === old && __app.S.carId === 'mine'), true, 'only your car is left, as it was');
      assert.deepEqual(errors, []); await p.close();
    }
    // demos saved by 0.0.673: one edited, three not
    const p = await b.newPage(), cars = JSON.parse(fs.readFileSync('tests/fixtures/demo-set-2.json', 'utf8')); cars[3].tank = 5;
    await p.addInitScript(s => sessionStorage.setItem('standinRestored', JSON.stringify({ s })), JSON.stringify({ setupDone: true, cars, carId: 'demo-ram3500' }));
    await p.goto(url + '#restored');
    assert.deepEqual(await p.evaluate(() => __app.S.cars.map(c => [c.id, c.demoSet])), [['demo-prime', 6], ['demo-ram3500', 6], ['demo-tesla', 6], ['demo-mirai', 2]]);
    assert.deepEqual(await p.evaluate(() => [__app.S.cars[3].tank, __app.S.carId, __app.S.cars[1].climate.presets.length > 5, JSON.parse(__app.N.loadSettings()).cars[1].demoSet]), [5, 'demo-ram3500', true, 6], 'the edit, the selection and the climate presets are there, and it is saved');
    console.log('320/448px: demo sets add and remove cleanly, all 15 open and edit, no trip setting changes, old demos update');
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
