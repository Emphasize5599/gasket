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
let sorryNext = false, sorryDuring = false, sorryOnReload = false; // the next load lands on Google's /sorry/ check; the next read navigates there
function fakePage(id) {
  let closed = false, at = 'about:blank';
  return {
    id,
    isClosed: () => closed,
    close: async () => { closed = true; log.push(['close', id]); },
    bringToFront: async () => {},
    reload: async () => { log.push(['reload', id]); if (sorryOnReload) { sorryOnReload = false; at = 'https://www.google.com/sorry/index'; } },
    goto: async (u) => { at = sorryNext && u !== 'about:blank' ? (sorryNext = false, 'https://www.google.com/sorry/index?continue=' + encodeURIComponent(u)) : u; log.push(['goto', id, u]); },
    evaluate: async (fn, args) => {
      if (args === undefined) { log.push(['clear', id]); return; }
      if (sorryDuring) { sorryDuring = false; at = 'https://www.google.com/sorry/index'; throw new Error('Execution context was destroyed, most likely because of a navigation.'); }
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
  // 0.1.16 (owner): Google's /sorry/ bot check. A load that lands there is a check (no reader runs on it), and so is a
  // read the check interrupted by navigating (before: "Page reader failed", the tab closed and the next read hit it again).
  log.length = 0; sorryNext = true;
  r = await runRead('gasweb6', disc(38));
  assert.equal(r.blocked, true, '/sorry/ after the load is a check');
  assert.equal(r.code, 'blocked');
  assert.equal(r.detail.companionCheckPage, '/sorry/index');
  assert.equal(state.needsCheck, true);
  assert(state.checkPage && /\/sorry\//.test(state.checkPage.url()), 'the check tab stays up for the owner');
  assert.equal(log.filter((e) => e[0] === 'read').length, 0, 'no reader ran on the check page');
  r = await runRead('gasweb6', disc(38.1));
  assert.notEqual(r.blocked, true); assert.equal(state.needsCheck, false);
  sorryDuring = true;
  r = await runRead('gasweb7', disc(38.2));
  assert.equal(r.blocked, true, 'a read interrupted by /sorry/ is a check, not a reader failure');
  assert.equal(state.needsCheck, true);
  assert(state.checkPage);
  r = await runRead('gasweb7', disc(38.3));
  assert.notEqual(r.blocked, true);
  // 0.1.19: blocked by an answer while the tab still shows Maps: the tab is reloaded so Google shows its check.
  log.length = 0; sorryOnReload = true;
  script.push({ stores: [], blocked: true, code: 'blocked', error: 'Google wants a check' });
  r = await runRead('gasweb8', disc(38.5));
  assert.equal(r.blocked, true);
  assert.equal(log.filter((e) => e[0] === 'reload').length, 1, 'the blocked tab is reloaded once');
  assert(/\/sorry\//.test(state.checkPage.url()), 'the check is now on screen');
  assert.equal(r.detail.companionCheckPage, '/sorry/index');
  log.length = 0; sorryNext = true;
  r = await runRead('gasweb9', disc(38.6));
  assert.equal(log.filter((e) => e[0] === 'reload').length, 0, 'a tab already on the check is not reloaded');
  r = await runRead('gasweb7', disc(38.35));
  // a warm tab that left Maps isn't reused for commands
  const w = readers.get('gasweb7'); log.length = 0;
  await w.page.goto('https://www.google.com/search?q=x');
  r = await runRead('gasweb7', disc(38.4));
  assert.equal(r.detail.companionCommandReused, false, 'a tab off Google Maps reloads its area');
  console.log('Companion warm tabs: reuse, reload, recycle, cap, check page, /sorry/');
})().catch((e) => { console.error(e); process.exitCode = 1; });
