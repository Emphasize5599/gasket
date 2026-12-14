// Companion bandwidth watch (0.1.13): slow or timed-out command pages lower how many reads run at once; the cause is
// called "bandwidth" when downloads are near the best rate seen, otherwise "slow answers"; fast pages with reads
// waiting raise it again, one per 2 s, up to the tab cap.
process.env.GASKET_MAX_TABS = '24';
const assert = require('node:assert/strict');
const S = require('../umbrel-store/gasket-companion/server.js');
const MB = 1024 * 1024;

// Steady 12 MB/s (~100 Mbit/s) of downloads over the last 10 s.
function feed(w, perSecond, from, to) { for (let t = from; t < to; t += 1000) w.noteBytes(perSecond, t); }

{
  const w = S.createNetWatch(24);
  feed(w, 12 * MB, 0, 10000);
  assert.equal(w.notePage(2000, false, 24, 0, 10000), null, 'a normal 2 s page sets the reference');
  assert.equal(w.notePage(2500, false, 24, 0, 11000), null);
  feed(w, 12 * MB, 10000, 12000);
  // A page timed out with the line at its best rate: bandwidth.
  assert.equal(w.notePage(NaN, true, 24, 0, 12000), 'cut');
  assert.equal(w.limit, 18, 'three quarters of the 24 running');
  assert.equal(w.last.reason, 'bandwidth');
  assert(w.last.downMbps > 90 && w.last.downMbps < 110, 'reports ~100 Mbit/s: ' + w.last.downMbps);
  // No second cut within 8 s.
  assert.equal(w.notePage(NaN, true, 18, 4, 15000), null);
  assert.equal(w.limit, 18);
  // A slow page (over 2× the fastest and over 6 s) counts like a timeout, after 8 s.
  feed(w, 12 * MB, 10000, 21000);
  assert.equal(w.notePage(9000, false, 18, 4, 21000), 'cut');
  assert.equal(w.limit, 13);
  assert.equal(w.slowdowns, 2);
  // A 5 s page is under 6 s: not slow.
  assert.equal(w.notePage(5000, false, 13, 0, 30000), null);
  assert.equal(w.limit, 13);
  // Fast pages with reads waiting: one more per 2 s, none without waiting reads, never above the cap.
  assert.equal(w.notePage(2100, false, 13, 3, 30000), 'grow');
  assert.equal(w.notePage(2100, false, 14, 3, 31000), null, 'not twice within 2 s');
  assert.equal(w.notePage(2100, false, 14, 3, 32000), 'grow');
  assert.equal(w.notePage(2100, false, 15, 0, 35000), null, 'no waiting reads, no growth');
  assert.equal(w.limit, 15);
  for (let t = 40000; t < 80000; t += 2000) w.notePage(2000, false, w.limit, 5, t);
  assert.equal(w.limit, 24, 'back up to the cap, not past it');
  // Never below 2.
  const low = S.createNetWatch(24);
  low.notePage(2000, false, 2, 0, 0);
  low.notePage(NaN, true, 2, 0, 10000);
  assert.equal(low.limit, 2);
}

{
  // Pages slow while downloads are far below the best seen: the line isn't full, so "slow answers".
  const w = S.createNetWatch(24);
  feed(w, 12 * MB, 0, 10000);
  w.notePage(2000, false, 24, 0, 10000);
  feed(w, 0.5 * MB, 30000, 40000);
  assert.equal(w.notePage(NaN, true, 12, 0, 40000), 'cut');
  assert.equal(w.last.reason, 'slow answers');
  assert.equal(w.limit, 9);
  // Under 1 MB/s is never called bandwidth, even at its own best.
  const quiet = S.createNetWatch(24);
  feed(quiet, 0.5 * MB, 0, 10000);
  quiet.notePage(NaN, true, 8, 0, 10000);
  assert.equal(quiet.last.reason, 'slow answers');
  // Pages under 400 ms (HTTP cache) never become the reference.
  const cache = S.createNetWatch(24);
  cache.notePage(5, false, 4, 0, 0);
  assert.equal(cache.base, null);
}

(async () => {
  // The slot queue follows the limit: with a limit of 1 only one read runs; growing lets a waiting read start.
  const { state, runRead, netWatch, slots } = S._test;
  let inside = 0, peak = 0, made = 0, timed = false;
  state.browser = { connected: true, cookies: async () => [], newPage: async () => ({
    id: ++made, isClosed: () => false, close: async () => {}, bringToFront: async () => {}, goto: async () => {},
    evaluate: async (fn, args) => { if (args === undefined) return; inside += 1; peak = Math.max(peak, inside); await new Promise((r) => setTimeout(r, 15)); inside -= 1;
      return JSON.stringify({ stores: [], error: null, detail: timed ? { commandReusable: true, bulkPages: 2, bulkMs: 3000, bulkSlowestMs: 1600 } : { commandReusable: true } }); }
  }) };
  netWatch.limit = 1;
  const u = (i) => ({ url: 'https://www.google.com/maps/search/gas+stations/@3' + i + '.00000,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular' });
  let results = await Promise.all([0, 1, 2].map((i) => runRead(i ? 'gasweb' + (i + 1) : 'gasweb', u(i))));
  assert.equal(peak, 1, 'a limit of 1 runs one read at a time');
  assert.equal(slots.active, 0);
  assert.equal(results[0].detail.companionNet.readLimit, 1, 'each read reports the limit');
  // Fast command pages while reads wait: the limit grows and a waiting read starts at once.
  timed = true; peak = 0;
  results = await Promise.all([3, 4, 5].map((i) => runRead('gasweb' + (i + 1), u(i))));
  assert.equal(netWatch.base, 1600, 'command page timing reaches the watch (slowest page of the read)');
  assert.equal(netWatch.limit, 2, 'one fast page with reads waiting allows one more');
  assert.equal(peak, 2, 'the waiting read started when the limit grew');
  console.log('Companion bandwidth watch: cut on slow/timed-out pages, bandwidth vs slow answers, regrow, slot limit');
})().catch((e) => { console.error(e); process.exitCode = 1; });
