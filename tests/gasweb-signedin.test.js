// Signed-in Maps (2026-12, companion diagnostics): the page's first gas search carries `sig` and answers in a
// binary format; the same search without `sig` answers in JSON with every grade per station
// ([["$2.80",3,ts,"gallon",0,"USD",2.8,"Regular"],["$3.60",5,…,"Premium"]]). The reader retries without `sig`
// and never fails a whole read on a binary answer.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const worker = fs.readFileSync(require.resolve('../assets/gasweb_worker.js'), 'utf8');

const FEATURE = '0x87d2bcf40825f315:0x7cfb03e0afd3cee5';
const signed = 'https://www.google.com/search?tbm=map&authuser=0&hl=en&gl=us&q=gas+stations&pb=' + encodeURIComponent('!1sgas stations!7i20') + '&sig=AbCd123';
const BINARY = '\u0001Ñ@(eèjðUx\u0081\u0090\u001e';
const JSON_ANSWER = ")]}'\n" + JSON.stringify([['gas stations'], [[FEATURE, 'Exxon', [[
  ['$2.80', 3, 1797244311, 'gallon', 0, 'USD', 2.8, 'Regular'],
  ['$3.20', 4, 1797244311, 'gallon', 0, 'USD', 3.2, 'Midgrade'],
  ['$3.60', 5, 1797244311, 'gallon', 0, 'USD', 3.6, 'Premium'],
  ['$4.70', 1, 1797244311, 'gallon', 0, 'USD', 4.7, 'Diesel']
], 3], '$2.80/Regular']]]);

function page(answer) {
  const urls = []; let reply;
  const card = { innerText: 'Exxon\n$2.80/Regular\nGas station · 101 N Van Buren St', querySelector: () => null };
  const link = {
    href: 'https://www.google.com/maps/place/Exxon/data=!4m7!3m6!1s' + FEATURE + '!8m2!3d34.75!4d-92.3!16s',
    getAttribute: (k) => (k === 'aria-label' ? 'Exxon' : null),
    closest: () => card
  };
  const feed = {
    innerText: "You've reached the end of the list.", scrollTop: 0, scrollHeight: 100, clientHeight: 100,
    querySelectorAll: (s) => (/maps\/place/.test(s) ? [link] : /article/.test(s) ? [card] : []),
    querySelector: () => null, getAttribute: () => null, dispatchEvent: () => {}
  };
  const document = { body: { innerText: 'Gas stations' }, querySelector: (s) => (s === '[role="feed"]' ? feed : null), querySelectorAll: () => [] };
  const ctx = {
    window: {}, document, location: { href: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en' },
    performance: { getEntriesByType: () => [{ name: signed }] },
    GasketSite: { result: (_id, s) => { reply = JSON.parse(s); } },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout, clearTimeout, AbortController, URL, Event: class {},
    fetch: async (u) => { urls.push(u); return { status: 200, ok: true, url: u, text: async () => answer(u) }; }
  };
  ctx.window.location = ctx.location;
  return { ctx, urls, get reply() { return reply; } };
}

async function run(answer, args) {
  const p = page(answer);
  const fn = vm.runInNewContext('(' + worker + ')', p.ctx);
  await fn(1, Object.assign({ url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en' }, args));
  return p;
}

(async () => {
  // Binary with sig -> the same search without sig -> every grade.
  let p = await run((u) => (new URL(u).searchParams.has('sig') ? BINARY : JSON_ANSWER),
    { grade: 'premium', targets: [{ id: 'web:' + FEATURE, featureId: FEATURE }] });
  let r = p.reply;
  assert.equal(r.error, null, 'no reader error: ' + r.error);
  assert.equal(p.urls.length, 2, 'one retry');
  assert.equal(new URL(p.urls[1]).searchParams.has('sig'), false, 'the retry drops sig');
  assert.equal(new URL(p.urls[1]).searchParams.get('pb'), new URL(signed).searchParams.get('pb'), 'same search otherwise');
  assert.equal(r.detail.binaryRetries, 1);
  const prices = r.stores[0].prices;
  assert.deepEqual([prices.regular.price, prices.midgrade.price, prices.premium.price, prices.diesel.price], [2.8, 3.2, 3.6, 4.7]);
  assert.equal(r.detail.stopReason, 'targets');

  // Binary even without sig: skipped, the read still returns the visible cards (regular), never "Unexpected envelope".
  p = await run(() => BINARY, { grade: 'diesel' });
  r = p.reply;
  assert.notEqual(r.code, 'reader', 'a binary answer is not a failed read');
  assert.equal(r.stores.length, 1);
  assert.equal(r.stores[0].prices.regular.price, 2.8, 'the card price still reads');
  assert.equal(r.stores[0].prices.diesel, undefined);
  assert.equal(r.code, 'no_prices');
  assert.equal(r.detail.binarySkipped, 1);
  assert.equal(r.detail.binaryRetries, 1);

  // Signed out (no sig, JSON): unchanged, one request.
  p = await run(() => JSON_ANSWER, { grade: 'diesel', targets: [{ id: 'web:' + FEATURE, featureId: FEATURE }] });
  assert.equal(p.urls.length, 1);
  assert.equal(p.reply.stores[0].prices.diesel.price, 4.7);
  // Signed-in command pages: the page's search carries sig; a changed pb with sig is refused (400). The command
  // reader drops sig and pages through Maps' JSON answers.
  const pbHead = '!1sgas stations!4m8!1m3!1d1000!2d-92.29!3d34.745!3m2!1i1024!2i768!4f13.1!7i20!10b1';
  const cmd = 'https://www.google.com/search?tbm=map&authuser=0&hl=en&gl=us&q=gas+stations&pb=' + encodeURIComponent(pbHead + '!12m1!1b1') + '&sig=AbCd123';
  const record = (id, name) => { const r = []; r[9] = [null, null, 34.75, -92.3]; r[10] = id; r[11] = name; return [null, r]; };
  const page0 = []; page0[0] = ['gas stations']; page0[64] = [record(FEATURE, 'Exxon')];
  const end = []; end[0] = ['gas stations']; end[64] = [];
  const pc = page(() => ''); pc.ctx.performance.getEntriesByType = () => [{ name: cmd }];
  pc.ctx.fetch = async (u) => {
    pc.urls.push(u);
    const q = new URL(u);
    if (q.searchParams.has('sig') && q.searchParams.get('pb').includes('!8i')) return { status: 400, ok: false, url: u, text: async () => '' };
    const offset = +((/!8i(\d+)/.exec(q.searchParams.get('pb')) || [])[1] || 0);
    return { status: 200, ok: true, url: u, text: async () => ")]}'\n" + JSON.stringify(offset ? end : page0) };
  };
  await vm.runInNewContext('(' + worker + ')', pc.ctx)(1, { url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular', searchMethod: 'commands100' });
  r = pc.reply;
  assert.equal(r.detail.bulkFallback, '', 'no fallback: ' + r.detail.bulkFallback);
  assert.equal(r.detail.bulkPages, 2);
  assert.equal(r.detail.stopReason, 'command_end');
  assert.equal(r.detail.commandReusable, true);
  assert(pc.urls.every((u) => !new URL(u).searchParams.has('sig')), 'no command page keeps sig');

  // Signed in, a full command page of 100 has 101 entries: read it, don't fall back. More than 4 extra still falls back.
  const full = (n, base) => { const t = []; t[0] = ['gas stations']; t[64] = Array.from({ length: n }, (_, i) => record('0x87d2bc' + (base + i).toString(16).padStart(10, '0') + ':0x' + (base + i).toString(16), 'Station ' + (base + i))); return t; };
  const runPages = async (first, extra) => {
    const p = page(() => ''); p.ctx.performance.getEntriesByType = () => [{ name: cmd }];
    p.ctx.fetch = async (u) => { p.urls.push(u); const off = +((/!8i(\d+)/.exec(new URL(u).searchParams.get('pb')) || [])[1] || 0); return { status: 200, ok: true, url: u, text: async () => ")]}'\n" + JSON.stringify(off === 0 ? (extra ? Object.assign(full(first, 1), { 64: full(first, 1)[64].concat([extra]) }) : full(first, 1)) : off === 100 ? full(20, 101) : end) }; };
    await vm.runInNewContext('(' + worker + ')', p.ctx)(1, { url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular', searchMethod: 'commands100' });
    return p.reply;
  };
  r = await runPages(101);
  assert.equal(r.detail.bulkFallback, '', 'a 101-entry page is read: ' + r.detail.bulkFallback);
  assert.equal(r.detail.bulkOversize, 1);
  assert.equal(r.detail.stopReason, 'command_end');
  assert.equal(r.detail.bulkPages, 3);
  // The live 101st entry is not a station: skipped (one per entry over the page size) and described.
  r = await runPages(100, [null, null, ['Sponsored', [1, 2]]]);
  assert.equal(r.detail.bulkFallback, '', 'a non-station 101st entry is skipped: ' + r.detail.bulkFallback);
  assert.equal(r.detail.bulkExtraSkipped, 1);
  assert.equal(r.detail.bulkExtraSample.index, 100);
  assert.match(r.detail.bulkExtraSample.start, /Sponsored/);
  assert.equal(r.detail.stopReason, 'command_end');
  // A page of 100 with a non-station entry is still a schema change.
  r = await runPages(99, [null, null, ['Sponsored']]);
  assert.equal(r.detail.bulkFallback, 'Bulk station identity schema changed');
  // Live at full limits: a later page of exactly 100 carried a sponsored entry. The ad's own shape is skipped on any page;
  // an unknown non-station entry on such a page still falls back, and says which page and entry it was.
  const ad = [null, null, null, null, null, ['Count on high-quality diesel <b>stations near</b> you', null, 'Visit Site', 'exxonmobil']];
  const runLayout = async (pages) => {
    const p = page(() => ''); p.ctx.performance.getEntriesByType = () => [{ name: cmd }];
    p.ctx.fetch = async (u) => { p.urls.push(u); const off = +((/!8i(\d+)/.exec(new URL(u).searchParams.get('pb')) || [])[1] || 0); return { status: 200, ok: true, url: u, text: async () => ")]}'\n" + JSON.stringify(pages[off] || end) }; };
    await vm.runInNewContext('(' + worker + ')', p.ctx)(1, { url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular', searchMethod: 'commands100' });
    return p.reply;
  };
  const withEntry = (tree, entry, at) => { tree[64].splice(at, 0, entry); return tree; };
  r = await runLayout({ 0: full(100, 1), 100: withEntry(full(99, 101), ad, 0), 200: full(20, 300) });
  assert.equal(r.detail.bulkFallback, '', 'an ad on a full-size later page is skipped: ' + r.detail.bulkFallback);
  assert.equal(r.detail.bulkExtraSkipped, 1);
  assert.deepEqual([r.detail.bulkExtraSample.offset, r.detail.bulkExtraSample.index], [100, 0]);
  assert.equal(r.detail.stopReason, 'command_end');
  r = await runLayout({ 0: full(100, 1), 100: withEntry(full(99, 101), [null, ['not a station']], 40), 200: full(20, 300) });
  assert.equal(r.detail.bulkFallback, 'Bulk station identity schema changed');
  assert.deepEqual([r.detail.bulkSample.offset, r.detail.bulkSample.index], [100, 40]);
  assert.match(r.detail.bulkSample.start, /not a station/);
  // "Visit Site" alone is not enough: the entry must also have no station record.
  r = await runLayout({ 0: withEntry(full(99, 1), [null, 'x', null, null, null, ['Visit Site']], 3) });
  assert.equal(r.detail.bulkFallback, 'Bulk station identity schema changed');

  // A command page's timeout counts only quiet time (500 ms ticks with no bytes for this answer and, on the companion,
  // none for any tab); a page that still times out is fetched once more before falling back. Timers scaled 1/50.
  const slow = async (hangs, o = {}) => {
    const p = page(() => ''); p.ctx.performance.getEntriesByType = () => [{ name: cmd }];
    p.ctx.setTimeout = (f, ms, ...a) => setTimeout(f, ms / 50, ...a);
    p.ctx.TextDecoder = TextDecoder;
    if (o.quietMs) p.ctx.window.__gasketNetQuietMs = async () => o.quietMs();
    let n = 0;
    const answer = (u, off) => {
      const text = ")]}'\n" + JSON.stringify(off === 0 ? page0 : end);
      if (off !== 0 || !o.trickle) return { status: 200, ok: true, url: u, text: async () => text };
      const parts = [0, 1, 2, 3].map((i) => Buffer.from(text.slice(i * Math.ceil(text.length / 4), (i + 1) * Math.ceil(text.length / 4))));
      let k = 0;
      return { status: 200, ok: true, url: u, text: async () => { throw new Error('streamed'); },
        body: { getReader: () => ({ read: () => new Promise((res) => setTimeout(() => res(k < parts.length ? { done: false, value: parts[k++] } : { done: true }), o.trickle)) }) } };
    };
    p.ctx.fetch = (u, opts) => { p.urls.push(u); const off = +((/!8i(\d+)/.exec(new URL(u).searchParams.get('pb')) || [])[1] || 0);
      if (off === 0 && n++ < hangs) return new Promise((res, rej) => {
        opts.signal.addEventListener('abort', () => rej(Object.assign(new Error('signal is aborted without reason'), { name: 'AbortError' })));
        if (o.answerAfter) setTimeout(() => res(answer(u, off)), o.answerAfter);
      });
      return Promise.resolve(answer(u, off)); };
    await vm.runInNewContext('(' + worker + ')', p.ctx)(1, { url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular', searchMethod: 'commands100' });
    return p.reply;
  };
  r = await slow(1);
  assert.equal(r.detail.bulkFallback, '', 'one slow page is retried, not scrolled: ' + r.detail.bulkFallback);
  assert.equal(r.detail.bulkTimeouts, 1);
  assert.equal(r.detail.stopReason, 'command_end');
  assert(r.detail.bulkSlowestMs >= 20, 'the slow page is timed across both tries');
  r = await slow(2);
  assert.match(r.detail.bulkFallback, /aborted/, 'two timeouts on one page still fall back');
  assert.equal(r.detail.bulkTimeouts, 1);
  // A page answering after 20 s (400 ms scaled) times out while nothing else is loading…
  r = await slow(1, { answerAfter: 400 });
  assert.equal(r.detail.bulkTimeouts, 1, 'quiet for 10 s = timeout');
  // …but not while other tabs are receiving data (the companion's hook): that time doesn't count.
  r = await slow(1, { answerAfter: 400, quietMs: () => 0 });
  assert.equal(r.detail.bulkTimeouts, 0, 'busy time is not counted: ' + r.detail.bulkFallback);
  assert.equal(r.detail.stopReason, 'command_end');
  // A body arriving slowly (5 s between chunks, 20 s in all) keeps the page alive.
  r = await slow(0, { trickle: 100 });
  assert.equal(r.detail.bulkTimeouts, 0, 'bytes arriving reset nothing but count as progress: ' + r.detail.bulkFallback);
  assert.equal(r.detail.stopReason, 'command_end');
  // Busy forever still ends: 60 s cap, then the 150 s cap on the retry, then fallback.
  r = await slow(2, { quietMs: () => 0 });
  assert.match(r.detail.bulkFallback, /aborted/, 'a page that never answers still gives up');

  // Midgrade, premium and diesel use command pages too when they carry other grades (signed in); with regular only
  // (signed out) they fall back to the page's grade menu and scrolling.
  const priced = (id, name, grades) => { const r = []; r[9] = [null, null, 34.75, -92.3]; r[10] = id; r[11] = name; r[86] = [grades, 3]; return [null, r]; };
  const ALL = [['$2.80', 3, 1797244311, 'gallon', 0, 'USD', 2.8, 'Regular'], ['$3.60', 5, 1797244311, 'gallon', 0, 'USD', 3.6, 'Premium'], ['$4.70', 1, 1797244311, 'gallon', 0, 'USD', 4.7, 'Diesel']];
  const gradeRead = async (grade, grades) => {
    const p = page(() => ''); p.ctx.performance.getEntriesByType = () => [{ name: cmd }];
    const first = []; first[0] = ['gas stations']; first[64] = [priced(FEATURE, 'Exxon', grades)];
    p.ctx.fetch = async (u) => { p.urls.push(u); const off = +((/!8i(\d+)/.exec(new URL(u).searchParams.get('pb')) || [])[1] || 0); return { status: 200, ok: true, url: u, text: async () => ")]}'\n" + JSON.stringify(off === 0 ? first : end) }; };
    await vm.runInNewContext('(' + worker + ')', p.ctx)(1, { url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en', mode: 'discover', grade, searchMethod: 'commands100' });
    return p;
  };
  for (const grade of ['premium', 'diesel', 'midgrade']) {
    const p = await gradeRead(grade, ALL);
    assert.equal(p.reply.detail.stopReason, 'command_end', grade + ' reads command pages: ' + p.reply.detail.bulkFallback);
    assert.equal(p.reply.detail.bulkPages, 2);
    const st = p.reply.stores.find((s) => s.featureId === FEATURE);
    assert.deepEqual([st.prices.regular.price, st.prices.premium.price, st.prices.diesel.price], [2.8, 3.6, 4.7], 'every grade comes back');
  }
  r = (await gradeRead('premium', ALL.slice(0, 1))).reply;
  assert.equal(r.detail.bulkFallback, 'Command pages carry no grades but regular', 'regular-only answers (signed out) fall back');
  assert.notEqual(r.detail.stopReason, 'command_end');
  r = await runPages(105);
  assert.equal(r.detail.bulkFallback, 'Bulk result schema unavailable');
  assert.equal(r.detail.bulkSample.slot64, 'array 105');

  // An answer the command reader can't use says what it looked like (offset, tree length, filled slots, start).
  const pd = page(() => ''); pd.ctx.performance.getEntriesByType = () => [{ name: cmd }];
  pd.ctx.fetch = async (u) => { pd.urls.push(u); const odd = []; odd[0] = ['gas stations']; odd[5] = 1; return { status: 200, ok: true, url: u, text: async () => ")]}'\n" + JSON.stringify(odd) }; };
  await vm.runInNewContext('(' + worker + ')', pd.ctx)(1, { url: 'https://www.google.com/maps/search/gas+stations/@34.74500,-92.29000,13z?hl=en', mode: 'discover', grade: 'regular', searchMethod: 'commands100' });
  r = pd.reply;
  assert.equal(r.detail.bulkFallback, 'Bulk result schema unavailable');
  assert.equal(r.detail.bulkSample.offset, 0);
  assert.equal(r.detail.bulkSample.tree, 6);
  assert.deepEqual(r.detail.bulkSample.filled, [0, 5]);
  assert.equal(r.detail.bulkSample.slot64, 'undefined');
  assert.match(r.detail.bulkSample.start, /^\)\]\}'/);
  assert.equal(typeof globalThis.cut, 'undefined', 'bulkUrl leaks no global');

  // Unknown text is still a loud reader error, not a quiet skip.
  p = await run(() => 'bad JSON', { grade: 'diesel' });
  assert.equal(p.reply.code, 'reader');
  assert.equal(p.urls.length, 1);
  // 0.0.609 (live 2026-12-16, Conway AR): a record's typed price ($2.73, what its details panel shows) disagreed with its
  // list snippet and card ($2.80). The disagreement used to drop the price; the typed price wins, with Google's time.
  const CONFLICT = ")]}'\n" + JSON.stringify([['gas stations'], [[FEATURE, 'Phillips 66', [[
    ['$2.73', 3, 1797412497, 'gallon', 0, 'USD', 2.73, 'Regular'],
    ['$4.67', 1, 1797226894, 'gallon', 1, 'USD', 4.67, 'Diesel']
  ], 3], '$2.80/Regular']]]);
  p = await run(() => CONFLICT, { grade: 'diesel', targets: [{ id: 'web:' + FEATURE, featureId: FEATURE }] });
  r = p.reply;
  assert.equal(r.stores[0].prices.regular.price, 2.73, 'the typed price wins over the snippet and the card');
  assert.equal(r.stores[0].prices.regular.updated, new Date(1797412497 * 1000).toISOString(), 'with Google\'s price time');
  assert.equal(r.stores[0].prices.diesel.price, 4.67);
  console.log('Signed-in binary search answers: retried without sig, never fatal; all grades read from JSON; typed prices win');
})().catch((e) => { console.error(e); process.exitCode = 1; });
