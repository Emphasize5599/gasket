// Companion tabs between tasks (0.1.12): once no read has run for the quiet time, every reader tab goes to
// about:blank and stays open; the next task reuses those tabs and opens new ones only when it needs more.
process.env.GASKET_MAX_TABS = '4';
process.env.GASKET_TASK_QUIET_MS = '60';
const assert = require('node:assert/strict');
const S = require('../umbrel-store/gasket-companion/server.js');
const { state, runRead, readers, spare, tabStats, MAX_TABS, TASK_QUIET_MS } = S._test;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const url = (lat) => 'https://www.google.com/maps/search/gas+stations/@' + lat.toFixed(5) + ',-92.29000,13z?hl=en';
let made = 0;
const all = [], cdp = [];
function fakePage() {
  const p = {
    id: ++made, closed: false, at: 'about:blank', gotos: [],
    isClosed: () => p.closed,
    url: () => p.at,
    createCDPSession: async () => ({ send: async (m) => { cdp.push(m); }, detach: async () => {} }),
    close: async () => { p.closed = true; },
    bringToFront: async () => {},
    goto: async (u) => { p.at = u; p.gotos.push(u); },
    evaluate: async (fn, args) => {
      if (args === undefined) return;
      await sleep(15);
      return JSON.stringify({ stores: [], error: null, detail: { commandReusable: args.grade === 'regular' } });
    }
  };
  all.push(p);
  return p;
}
state.browser = { connected: true, newPage: async () => fakePage(), cookies: async () => [] };
const disc = (lat) => ({ url: url(lat), mode: 'discover', grade: 'regular' });
const bound = () => Array.from(readers.values()).filter((r) => r.page).map((r) => r.page);
const open = () => all.filter((p) => !p.closed);

(async () => {
  assert.equal(MAX_TABS, 4);
  assert.equal(TASK_QUIET_MS, 60);

  // Task 1: three readers, two reads each.
  await Promise.all(['gasweb', 'gasweb2', 'gasweb3'].map(async (k, i) => { await runRead(k, disc(34 + i)); await runRead(k, disc(34.5 + i)); }));
  assert.equal(made, 3, 'one tab per reader');
  assert.equal(bound().length, 3);
  assert(bound().every((p) => p.at.startsWith('https://www.google.com/maps/')), 'warm while the task runs');

  // Reads spaced closer than the quiet time keep the tabs warm (no reset mid-task).
  await sleep(35); await runRead('gasweb', disc(35)); await sleep(35);
  assert.equal(tabStats.resets, 0, 'no reset while reads keep coming');
  assert.equal(bound().length, 3);

  // Task over: every tab blank, still open, none bound to a reader.
  await sleep(TASK_QUIET_MS + 60);
  assert.equal(tabStats.resets, 1);
  assert.equal(bound().length, 0);
  assert.equal(spare.length, 3);
  assert.equal(open().length, 3, 'tabs stay open');
  assert(open().every((p) => p.at === 'about:blank'), 'every tab reset to about:blank');
  assert(Array.from(readers.values()).every((r) => !r.commandReady && !r.ready), 'no reader treats a blank tab as warm');
  // 0.1.17 (owner): every reader tab blank = the HTTP cache is emptied once (cookies stay), so no old answer serves the next task
  assert.deepEqual(cdp, ['Network.clearBrowserCache'], 'the cache is cleared once when the tabs go blank');
  assert.equal(tabStats.cacheClears, 1);

  // Task 2 uses other reader keys: all three come from the blank tabs, no new tab.
  const before = made;
  await Promise.all(['gasweb10', 'gasweb11', 'gasweb12'].map((k, i) => runRead(k, disc(36 + i))));
  assert.equal(made, before, 'reused the blank tabs');
  assert.equal(tabStats.reused, 3);
  assert.equal(spare.length, 0);
  const r = await runRead('gasweb10', disc(36.2));
  assert.equal(r.detail.companionCommandReused, true, 'a reused tab warms up and is reused within the task as before');

  await sleep(TASK_QUIET_MS + 60);
  assert.equal(spare.length, 3);

  // Task 3 needs five readers with three blank tabs and a cap of four: three reused, new tabs only for the rest,
  // never more than the cap open once reads finish.
  const opened = tabStats.opened;
  await Promise.all(['gasweb20', 'gasweb21', 'gasweb22', 'gasweb23', 'gasweb24'].map((k, i) => runRead(k, disc(37 + i))));
  assert.equal(tabStats.reused, 6);
  assert.equal(tabStats.opened - opened, 2, 'opened only what the blank tabs could not cover');
  await sleep(10);
  assert(open().length <= MAX_TABS, 'no more than the cap open: ' + open().length);

  // Status reports the pool.
  await sleep(TASK_QUIET_MS + 60);
  const st = await new Promise((resolve) => {
    const srv = S.createServer('t0ken-for-test-only').listen(0, '127.0.0.1', () => {
      const http = require('http');
      http.get({ host: '127.0.0.1', port: srv.address().port, path: '/v1/status', headers: { Authorization: 'Bearer t0ken-for-test-only' } }, (res) => {
        let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => { srv.close(); resolve(JSON.parse(b)); });
      });
    });
  });
  assert.equal(st.blankTabs, spare.length);
  assert.equal(st.openTabs, open().length);
  assert.equal(st.tabsReused, tabStats.reused);
  console.log('Companion tabs between tasks: reset to about:blank, reused, opened only when short, capped');
})().catch((e) => { console.error(e); process.exitCode = 1; });
