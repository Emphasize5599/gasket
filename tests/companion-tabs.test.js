// Companion warm tabs (0.0.570): one tab per reader key, kept between reads like the phone's WebViews; a tab that
// captured Maps' search command answers the next regular discovery without reloading; other reads clear it; keys
// run side by side up to the tab cap; one key's reads run in order.
process.env.GASKET_MAX_TABS = '2';
const assert = require('node:assert/strict');
const S = require('../umbrel-store/gasket-companion/server.js');
const { state, runRead, readers, slots, MAX_TABS } = S._test;
const url = (lat) => 'https://www.google.com/maps/search/gas+stations/@' + lat.toFixed(5) + ',-92.29000,13z?hl=en';

const log = [];
let pages = 0, inside = 0, peak = 0;
const script = []; // answers in order; default: a reusable regular answer
function fakePage(id) {
  let closed = false, at = 'about:blank';
  return {
    id,
    isClosed: () => closed,
    close: async () => { closed = true; log.push(['close', id]); },
    bringToFront: async () => {},
    goto: async (u) => { at = u; log.push(['goto', id, u]); },
    evaluate: async (fn, args) => {
      if (args === undefined) { log.push(['clear', id]); return; }
      inside += 1; peak = Math.max(peak, inside);
      log.push(['read', id, args.reuseCommands === true, args.grade]);
      await new Promise((r) => setTimeout(r, 20));
      inside -= 1;
      const next = script.shift() || { stores: [], error: null, detail: { commandReusable: args.grade === 'regular' } };
      return JSON.stringify(next);
    },
    url: () => at
  };
}
state.browser = { connected: true, newPage: async () => fakePage(++pages), cookies: async () => [] };

(async () => {
  assert.equal(MAX_TABS, 2);
  const disc = (lat, extra) => Object.assign({ url: url(lat), mode: 'discover', grade: 'regular' }, extra);

  // First regular discovery loads the page; the second reuses it without loading.
  let r = await runRead('gasweb', disc(34.7));
  assert.equal(r.detail.companionCommandReused, false);
  r = await runRead('gasweb', disc(34.8));
  assert.equal(r.detail.companionCommandReused, true);
  assert.deepEqual(log.filter((e) => e[0] === 'goto').length, 1, 'no second page load');
  assert.deepEqual(log.filter((e) => e[0] === 'read').map((e) => e[2]), [false, true], 'the reader is told to reuse the command');
  assert.equal(pages, 1, 'one warm tab');

  // A reused command that lost its session reloads that read's own page once, under the same read.
  log.length = 0;
  script.push({ stores: [], code: 'command_reload', error: 'Command reader needs a fresh page' });
  r = await runRead('gasweb', disc(34.9));
  assert.equal(r.error, null);
  assert.deepEqual(log.filter((e) => e[0] === 'goto').map((e) => e[2]), [url(34.9)]);

  // A diesel read on the same key loads its own page and leaves the tab cleared (about:blank), still open.
  log.length = 0;
  r = await runRead('gasweb', { url: url(35), grade: 'diesel' });
  assert.deepEqual(log.filter((e) => e[0] === 'goto').map((e) => e[2]), [url(35), 'about:blank']);
  assert.equal(readers.get('gasweb').commandReady, false);
  assert.equal(pages, 1, 'the same tab, not a new one');
  r = await runRead('gasweb', disc(35.1));
  assert.equal(r.detail.companionCommandReused, false, 'after a cleared tab the next discovery loads its page');

  // A premium discovery reuses the warm command tab too (signed-in command pages carry every grade), and keeps it.
  log.length = 0;
  script.push({ stores: [], error: null, detail: { commandReusable: true } });
  r = await runRead('gasweb', disc(35.15, { grade: 'premium' }));
  assert.equal(r.detail.companionCommandReused, true, 'premium discovery reuses the command');
  assert.deepEqual(log.filter((e) => e[0] === 'goto').length, 0, 'no page load');
  assert.equal(readers.get('gasweb').commandReady, true, 'still ready for the next read');

  // Recycled every 16 reads like the phone: count reads since then.
  log.length = 0;
  const rr = readers.get('gasweb');
  rr.completed = 15;
  await runRead('gasweb', disc(35.2));
  assert.equal(log.filter((e) => e[0] === 'goto' && e[2] === 'about:blank').length, 1, 'the 16th read clears the tab');

  // Keys side by side, capped at MAX_TABS; one key in order.
  peak = 0; log.length = 0;
  await Promise.all([runRead('gasweb2', disc(36)), runRead('gasweb3', disc(36.1)), runRead('gasweb4', disc(36.2)), runRead('gasweb2', disc(36.3))]);
  assert.equal(peak, 2, 'never more than the tab cap at once');
  assert.equal(slots.active, 0);
  assert(Array.from(readers.values()).filter((x) => x.page).length <= MAX_TABS, 'idle tabs over the cap are closed');

  // A check leaves that page up and marks it; the next read closes it and uses a fresh tab.
  script.push({ stores: [], blocked: true, code: 'blocked', error: 'Google needs a visible security or consent check' });
  r = await runRead('gasweb5', disc(37));
  assert.equal(r.blocked, true);
  assert.equal(state.needsCheck, true);
  assert(state.checkPage);
  const before = pages;
  r = await runRead('gasweb5', disc(37.1));
  assert.equal(state.checkPage, null);
  assert.equal(pages, before + 1, 'a new tab after the check page');
  assert.equal(state.needsCheck, false);
  console.log('Companion warm tabs: reuse, reload, recycle, cap, check page');
})().catch((e) => { console.error(e); process.exitCode = 1; });
