// "Use back roads" in the trip template (tripui.js drawBackRoads): shown for a rig that gets truck routes, saved with the
// template, and not there for a car. In a trip: tests/truck-roads-ui.test.js. The order itself: tests/truck-roads.test.js.
const assert = require('node:assert/strict'), { chromium } = require('playwright'), UI = require('./settings-ui');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 320, height: 900 } }), errors = []; p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p, false);
    const save = async () => { for (let i = 0; i < 6 && await p.evaluate(() => __trip.template.on()); i++) { await p.click('#tNext'); await p.waitForTimeout(150); } await p.waitForFunction(() => !__trip.template.on()); };
    await UI.template(p); await p.evaluate(() => __trip.step(3)); await p.waitForSelector('#tBackMin', { state: 'visible' }); assert.equal(await p.inputValue('#tBackMin'), '10', 'ten minutes unless you choose');
    await p.selectOption('#tBackMin', '20'); await save(); assert.equal(await p.evaluate(() => __app.S.tripDefaults.trip.backRoadMin), 20);
    await p.evaluate(() => { Garage.car().tires.trailers[0].hooked = false; Garage.car().tires.towMode = false; window.dispatchEvent(new Event('garagechange')); });
    await UI.template(p); await p.evaluate(() => __trip.step(3)); await p.waitForSelector('#tAvoid', { state: 'visible' }); assert.equal(await p.locator('#tBackMin').count(), 0, 'a car has no truck routes');
    assert.deepEqual(errors, []); console.log('back-roads-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
