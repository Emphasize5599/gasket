// 0.0.609 (owner): "no matter what I do, short of erasing all app data, I can't get Gasket to forget the stations".
// Settings → Your data → Delete selected data → Station locations and prices clears every place a station or price
// lives (saved trips included: PriceHistory.seed re-imported their station lists at the next start), so nothing comes back.
// (0.0.610, owner: no separate Forget all button; the existing delete option does the whole job.)
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await b.newPage(); p.setDefaultTimeout(8000); await p.route(/^https?:\/\//, (r) => r.abort());
    await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p);
    const NS = ['stationstore', 'pricehistory', 'trips', 'tripqueue', 'gasweb', 'gasmeta', 'wmprice', 'murphy', 'afdc'];
    await p.evaluate(() => {
      const A = __app, now = Date.now();
      const st = { id: 'g1', brand: 'other', name: 'Test Fuel', lat: 35.1, lng: -92.4, address: '1 Main St', prices: { regular: { price: 2.99, observedAt: now } }, source: 'Google' };
      StationStore.observe([st], 'gas');
      PriceHistory.observe([st]);
      A.KV.put('trips', 'index', [{ id: 't1', t: now }]);
      A.KV.put('trips', 'trip|t1', { savedT: now, stations: { official: [Object.assign({}, st, { id: 'g2', lat: 35.2 })], google: [{ list: [Object.assign({}, st, { id: 'g3', lat: 35.3 })] }] } });
      A.KV.put('tripqueue', 'q', { x: 1 });
      A.KV.put('gasweb', 'discover-v1|regular|35.10000|-92.40000|8', { stores: [st] });
      A.KV.put('gasmeta', 'price-check-v1|regular|x', { checkedAt: now });
      A.KV.put('wmprice', 'k', { v: 1 }); A.KV.put('murphy', 'k', { v: 1 }); A.KV.put('afdc', 'k', { v: 1 });
      window.__eraseNoReload = true;
    });
    const before = await p.evaluate(() => StationStore.query ? PriceHistory.stations().length : 0);
    assert(before > 0, 'seeded history');
    await require('./settings-ui')(p, 'data');
    assert.equal(await p.locator('#forgetStations').count(), 0, 'no separate Forget all button');
    await p.click('#portableDelete > summary');
    await p.check('#portableDelete [data-portable-type][value="stations"]');
    await p.click('#blDelAll');
    assert.match(await p.textContent('.cfm'), /saved trips/i, 'the prompt says saved trips go too');
    await p.click('#cfmYes');
    await p.waitForFunction(() => Array.isArray(window.__deleted) && window.__deleted.includes('stations'));
    const left = await p.evaluate((list) => list.filter((ns) => Object.keys(window.__kv || {}).some((k) => k.indexOf(ns + '|') === 0)), NS);
    assert.deepEqual(left, [], 'every station namespace is empty');
    // What the next start runs: nothing comes back from saved trips or the old history.
    const after = await p.evaluate(async () => {
      StationStore.reset(); PriceHistory.reset();
      await PriceHistory.seed(); if (StationStore.seedHistory) await StationStore.seedHistory();
      return { history: PriceHistory.stations().length, map: __app.stations().length, trips: (__app.KV.get('trips', 'index') || {}).v || [] };
    });
    assert.equal(after.history, 0, 'no station comes back into price history');
    assert.equal(after.map, 0, 'the map has nothing');
    assert.deepEqual(after.trips, [], 'saved trips are gone');
    console.log('Forget stations: every station, price and saved trip is gone and nothing is re-imported');
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
