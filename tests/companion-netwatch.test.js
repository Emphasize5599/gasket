// Companion network watch (0.1.14): reports only, never runs fewer reads (0.1.13's slowdown cut reads to 2 and made a
// task 73 s instead of 27 s). Slow or timed-out command pages are counted and labelled "bandwidth" (downloads near the
// best rate seen) or "slow answers"; tabs can ask how long the whole browser has been quiet (the reader's timeout
// counts only quiet time).
process.env.GASKET_MAX_TABS = '24';
const assert = require('node:assert/strict');
const S = require('../umbrel-store/gasket-companion/server.js');
const MB = 1024 * 1024;

function feed(w, perSecond, from, to) { for (let t = from; t < to; t += 1000) w.noteBytes(perSecond, t); }

{
  const w = S.createNetWatch();
  feed(w, 12 * MB, 0, 12000);
  assert.equal(w.notePage(2000, false, 12000), null, 'a normal 2 s page sets the reference');
  assert.equal(w.notePage(NaN, true, 12000), 'bandwidth', 'timeout with the line at its best rate');
  assert(w.last.downMbps > 90 && w.last.downMbps < 110, 'reports ~100 Mbit/s: ' + w.last.downMbps);
  assert.equal(w.notePage(9000, false, 12500), 'bandwidth', 'over 2x the fastest and over 6 s is slow');
  assert.equal(w.notePage(5000, false, 13000), null, 'under 6 s is not slow');
  assert.deepEqual([w.slowPages, w.timeouts], [2, 1]);
  const s = w.summary(13000);
  assert.equal('readLimit' in s, false, 'no read limit any more');
  assert.equal(s.lastSlowPage.pageMs, 9000);
  // Downloads far below the best seen: slow answers, not the line.
  feed(w, 0.5 * MB, 30000, 40000);
  assert.equal(w.notePage(NaN, true, 40000), 'slow answers');
  // Under 1 MB/s is never called bandwidth.
  const quiet = S.createNetWatch();
  feed(quiet, 0.5 * MB, 0, 10000);
  assert.equal(quiet.notePage(NaN, true, 10000), 'slow answers');
  // Pages under 400 ms (HTTP cache) never become the reference.
  const cache = S.createNetWatch();
  cache.notePage(5, false, 0);
  assert.equal(cache.base, null);
  // Quiet time: since any tab last received data.
  assert(cache.quietMs(5000) > 1e6, 'nothing received yet = quiet');
  cache.noteActivity(5000);
  assert.equal(cache.quietMs(5600), 600);
}

(async () => {
  // Slow and timed-out pages never hold reads back: all 6 run at once.
  const { state, runRead, netWatch, slots } = S._test;
  let inside = 0, peak = 0, made = 0;
  state.browser = { connected: true, cookies: async () => [], newPage: async () => ({
    id: ++made, isClosed: () => false, close: async () => {}, bringToFront: async () => {}, goto: async () => {},
    evaluate: async (fn, args) => { if (args === undefined) return; inside += 1; peak = Math.max(peak, inside); await new Promise((r) => setTimeout(r, 30)); inside -= 1;
      return JSON.stringify({ stores: [], error: null, detail: { commandReusable: true, bulkPages: 2, bulkMs: 30000, bulkSlowestMs: 20000, bulkTimeouts: 1 } }); }
  }) };
  const u = (i) => ({ url: 'https://www.google.com/maps/search/gas+stations/@3' + i + '.00000,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular' });
  const results = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => runRead(i ? 'gasweb' + (i + 1) : 'gasweb', u(i))));
  assert.equal(peak, 6, 'timeouts reported by earlier reads do not limit later ones');
  assert.equal(slots.active, 0);
  assert.equal(netWatch.timeouts, 6, 'each read\'s timed-out page is counted');
  assert.equal(results[5].detail.companionNet.lastSlowPage.timedOut, true, 'each read reports the last slow page');
  // A second wave right after still runs all at once.
  peak = 0;
  await Promise.all([6, 7, 8, 9].map((i) => runRead('gasweb' + (i + 1), u(i))));
  assert.equal(peak, 4);
  console.log('Companion network watch: slow pages counted and labelled, quiet time, reads never held back');
})().catch((e) => { console.error(e); process.exitCode = 1; });
