'use strict';
// Settings with keys from the companion: never a value or a marker in a field, Refresh, a typed key first, saved settings clean.
const assert = require('assert'), path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright');
(async () => { const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }); try { for (const width of [320, 448]) {
  const p = await b.newPage({ viewport: { width, height: 900 } }), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.route(/^https?:\/\//, r => r.abort());
  await p.addInitScript(() => { window.__mocks = { serverKeysFetch: () => { __mocks.serverKeys = ['apiKey', 'hereKey', 'txdot']; return { ids: __mocks.serverKeys, at: Date.now() }; } }; });
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p);
  await p.evaluate(() => { __app.S.companionUrl = 'https://umbrel.example'; __app.S.companionToken = 'made-up-token-0000000'; __app.S.apiKey = ''; });
  await require('./settings-ui')(p, 'connections'); await require('./settings-ui').openTiles(p, ['keysRefresh', 'apiKey', 'hereKey']);
  assert.match(await p.locator('#keysState').innerText(), /None yet/);
  await p.click('#keysRefresh'); await p.waitForFunction(() => /Google Maps, HERE, Texas/.test(document.getElementById('keysState').textContent));
  assert.equal(await p.evaluate(() => __app.S.apiKey), '@server:apiKey'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await p.click('#sDone'); await p.waitForFunction(() => document.getElementById('settings').classList.contains('hidden'));
  assert.equal(await p.evaluate(() => JSON.stringify(__app.S).includes('@server')), false, 'the marker is not saved');
  await require('./settings-ui')(p, 'connections'); await require('./settings-ui').openTiles(p, ['apiKey', 'hereKey']);
  assert.deepEqual(await p.evaluate(() => ['apiKey', 'hereKey'].map(i => [document.getElementById(i).value, document.getElementById(i).placeholder])), [['', 'From your companion'], ['', 'From your companion']]);
  await p.fill('#apiKey', 'my-own-key'); await p.click('#sDone'); assert.equal(await p.evaluate(() => __app.S.apiKey), 'my-own-key', 'a typed key is used first');
  assert.deepEqual(errors, []); await p.close();
} console.log('Server keys in Settings passed'); } finally { await b.close(); } })().catch(e => { console.error(e); process.exit(1); });
