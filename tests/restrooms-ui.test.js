// Settings → Trip defaults (your trip template, 0.0.639): "Prefer stations known for good restrooms" and its brand list, at 320 and 448 px.
const assert = require('assert/strict'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    for (const width of [320, 448]) {
      const p = await browser.newPage({ viewport: { width, height: 800 } }), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      await p.route(/^https?:\/\//, r => r.abort());
      await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
      await require('./settings-ui').template(p, 'Parameters');
      const sw = p.locator('#tRrPrefer');
      assert.equal(await sw.isChecked(), false, 'off by default');
      assert.ok(await p.locator('#tRrChains').evaluate(e => e.classList.contains('hidden')), 'brand list hidden while off');
      await sw.locator('xpath=..').click();
      assert.equal(await p.evaluate(() => __app.S.trip.restroomPrefer), true);
      await p.click('#tRrChains > summary');
      const boxes = p.locator('#tRrChains input[data-rr]');
      assert.equal(await boxes.count(), 9);
      assert.equal(await p.locator('#tRrChains input[data-rr]:checked').count(), 9, 'every brand starts ticked, truck stops too');
      await p.locator('#tRrChains input[data-rr="pilot"]').click();
      assert.deepEqual(await p.evaluate(() => __app.S.trip.restroomChains), { pilot: false });
      assert.match(await p.locator('#tRrChains > summary small').innerText(), /8 of 9/);
      // the last ticked brand can't be unticked
      for (const k of ['bucees', 'quiktrip', 'wawa', 'sheetz', 'kwiktrip', 'maverik', 'loves', 'ta']) await p.locator('#tRrChains input[data-rr="' + k + '"]').click();
      assert.equal(await p.locator('#tRrChains input[data-rr]:checked').count(), 1, 'one brand stays ticked');
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(wide <= 0, 'no sideways scroll at ' + width);
      await require('./settings-ui').saveTemplate(p);
      assert.deepEqual(await p.evaluate(() => [__app.S.tripDefaults.trip.restroomPrefer, Object.keys(__app.S.tripDefaults.trip.restroomChains).length]), [true, 8], 'saved in your template');
      assert.deepEqual(errors, []);
      await p.close();
    }
    console.log('restrooms-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
