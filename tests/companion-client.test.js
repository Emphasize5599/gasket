const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const C = require('../assets/web/companion.js');
const K = require('../assets/web/keylessgas.js');

const token = 'a'.repeat(24);
const settings = { companionUrl: 'https://gasket.home.example/', companionToken: token };
const good = 'https://www.google.com/maps/search/gas+stations/@34.10000,-92.20000,13z?hl=en';

assert.equal(C.configured(settings), true);
assert.equal(C.configured({ companionUrl: 'http://gasket.home.example', companionToken: token }), false);
assert.equal(C.configured({ companionUrl: 'https://user:pw@gasket.home.example', companionToken: token }), false);
assert.equal(C.configured({ companionUrl: 'https://gasket.home.example', companionToken: 'short' }), false);
assert.equal(C.configured(null), false);
['gasweb', 'gasweb2', 'gasweb9', 'gasweb10', 'gasweb49', 'gasweb50'].forEach((key) => assert.equal(C.gasKey(key), true, key));
['gasweb1', 'gasweb51', 'walmart', 'murphy', ''].forEach((key) => assert.equal(C.gasKey(key), false, key));
assert.equal(C.allowedGasUrl(good), true);
assert.equal(C.allowedGasUrl('http://www.google.com/maps/search/gas+stations/@34.10000,-92.20000,13z'), false);
assert.equal(C.allowedGasUrl('https://maps.google.com/maps/search/gas+stations/@34.10000,-92.20000,13z'), false);
assert.equal(C.allowedGasUrl(good + '&q=diesel'), false);
assert.equal(C.allowedGasUrl('https://www.google.com/maps/search/gas+stations/@90.00000,0.00000,13z'), false);

const retryable = K.retryable;
assert.equal(retryable({ error: 'Home companion refused the token', code: 'auth' }), false);
assert.equal(retryable({ error: 'Home companion timed out', code: 'timeout' }), true);
assert.equal(retryable({ error: 'Home companion could not be reached', code: 'network' }), true);
assert.equal(retryable({ blocked: true, error: 'unusual traffic', code: 'blocked', stores: [] }), false);

async function withFetch(fetchImpl, fn) {
  const prev = global.fetch;
  global.fetch = fetchImpl;
  try { return await fn(); } finally { global.fetch = prev; }
}

(async () => {
  const calls = [];
  const ok = await withFetch(async (url, opts) => {
    calls.push({ url, opts });
    return { status: 200, json: async () => ({ stores: [{ id: 's' }], code: 'limited' }) };
  }, () => C.read(settings, 'gasweb', { url: good, grade: 'diesel' }));
  assert.equal(ok.code, 'limited');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://gasket.home.example/v1/read');
  assert.equal(calls[0].opts.credentials, 'omit');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer ' + token);
  assert.deepEqual(JSON.parse(calls[0].opts.body), { key: 'gasweb', args: { url: good, grade: 'diesel' } });

  const denied = await withFetch(async () => ({ status: 401, json: async () => ({}) }), () => C.read(settings, 'gasweb2', { url: good }));
  assert.equal(denied.code, 'auth');
  assert.equal(retryable(denied), false);

  const unread = await withFetch(async () => ({ status: 200, json: async () => { throw new Error('not json'); } }), () => C.read(settings, 'gasweb', { url: good }));
  assert.equal(unread.code, 'reader');

  const down = await withFetch(async () => { throw new Error('offline'); }, () => C.read(settings, 'gasweb', { url: good }));
  assert.equal(down.code, 'network');
  assert.equal(retryable(down), true);

  const early = new AbortController();
  early.abort();
  let fetched = 0;
  const cancelled = await withFetch(async () => { fetched++; return { status: 200, json: async () => ({}) }; }, () => C.read(settings, 'gasweb', { url: good }, early.signal));
  assert.deepEqual(cancelled, { cancelled: true });
  assert.equal(fetched, 0);

  const flying = new AbortController();
  const stopped = await withFetch((url, opts) => new Promise((_resolve, reject) => {
    opts.signal.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    });
  }), () => {
    const pending = C.read(settings, 'gasweb', { url: good }, flying.signal);
    flying.abort();
    return pending;
  });
  assert.deepEqual(stopped, { cancelled: true });

  const prevTimeout = global.setTimeout;
  global.setTimeout = (fn) => { fn(); return 0; };
  try {
    const timed = await withFetch((url, opts) => {
      if (opts.signal.aborted) {
        const error = new Error('aborted');
        error.name = 'AbortError';
        return Promise.reject(error);
      }
      return new Promise(() => {});
    }, () => C.read(settings, 'gasweb', { url: good }));
    assert.equal(timed.code, 'timeout');
    assert.equal(retryable(timed), true);
  } finally {
    global.setTimeout = prevTimeout;
  }

  const refused = await C.read(settings, 'walmart', { url: 'https://www.walmart.com/store-finder' });
  assert.equal(refused.code, 'network');
  const badUrl = await C.read(settings, 'gasweb', { url: 'https://example.com' });
  assert.equal(badUrl.code, 'reader');

  const checks = [];
  let active = 0;
  let peak = 0;
  const seen = [];
  // 0.0.608: a scan first asks the companion whether it is ready (address + /v1/status); answer those apart from reads
  const ready = (url) => !/\/v1\/read$/.test(String(url)) ? Promise.resolve({ ok: true, status: 200, json: async () => ({ needsCheck: false, signedIn: true }) }) : null;
  global.fetch = (url, opts) => {
    if (ready(url)) return ready(url);
    active += 1;
    peak = Math.max(peak, active);
    seen.push(JSON.parse(opts.body).key);
    return new Promise((resolve) => setTimeout(() => {
      active -= 1;
      resolve({ status: 200, json: async () => ({ stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } }) });
    }, 40));
  };
  const areas = [0, 1, 2, 3].map((i) => K.area(34 + i, -92, 8));
  const window = {
    document: {},
    Companion: C,
    __app: {
      P: require('../assets/web/pricing.js'),
      S: { keylessWorkers: 8, companionUrl: settings.companionUrl, companionToken: settings.companionToken, staleHours: 24 },
      siteOn: () => false,
      showSiteCheck: (key, label, home, why) => checks.push({ key, home, why }),
      N: { cancelSiteRead() {}, releaseGasReaders() {}, memoryInfo: () => '{}' },
      KV: { get: () => null, put: () => true }
    },
    __trip: { call() { throw new Error('phone reader should stay idle'); } }
  };
  vm.runInNewContext(fs.readFileSync('assets/web/keylessgas.js', 'utf8'), { window, Date, setInterval, clearInterval, setTimeout, clearTimeout, Map, Set, Promise, URL });
  const found = await window.KeylessGas.discover(areas, null, 'diesel', true);
  assert.equal(found.blocked, false);
  assert.equal(peak, 4, 'the phone\'s reader count (8) over four areas: four warm companion tabs at once');
  assert.equal(new Set(seen).size, 4, 'one reader key per lane');
  assert(seen.every((k) => C.gasKey(k)));
  assert.equal(window.KeylessGas.estimate([{ lat: 34, lng: -92, brand: 'exxon', id: 's' }], 'diesel').readers, 8);

  // 0.0.590: regular prices don't need the Google account (signed out, Maps shows regular), so regular discovery stays
  // on the phone's own readers even with a companion set up; nothing is sent to the companion.
  const bodies = [], phone = [];
  global.fetch = async (url, opts) => { bodies.push(JSON.parse(opts.body)); throw new Error('regular reads must not go to the companion'); };
  window.__trip.call = async (name, key, json) => {
    phone.push({ name, key, args: JSON.parse(json) });
    return { stores: [], code: 'limited', error: null, detail: { exhausted: true, stopReason: 'command_end', bulkPages: 1 } };
  };
  const regularAreas = [0, 1, 2, 3, 4].map((i) => K.area(40 + i, -95, 8));
  const regular = await window.KeylessGas.discover(regularAreas, null, 'regular', true);
  assert.equal(regular.blocked, false);
  assert.equal(bodies.length, 0, 'no companion request for regular');
  assert.equal(phone.filter((c) => c.name === 'siteRead' && c.args.grade === 'regular').length, 5, 'every area read once on the phone');
  assert.equal(checks.length, 0);

  // 0.0.604: the phone's reader on Google's limited view: one notification a day saying prices will be incomplete,
  // pointing at the companion option when a companion is set up.
  const notices = [], store = {};
  window.__app.N.priceNotice = (t, x) => notices.push([t, x]);
  window.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  window.__trip.call = async () => ({ stores: [], code: 'limited', error: null, detail: { exhausted: true, stopReason: 'command_end', bulkPages: 1, limitedView: true } });
  await window.KeylessGas.discover([K.area(45, -97, 8), K.area(46, -97, 8)], null, 'regular', true);
  assert.equal(notices.length, 1, 'limited view notified once, not per read');
  assert.match(notices[0][0], /incomplete/); assert.match(notices[0][1], /Use it for regular prices too/);
  await window.KeylessGas.discover([K.area(47, -97, 8)], null, 'regular', true);
  assert.equal(notices.length, 1, 'not again the same day');

  // 0.0.604: Settings → Home companion → Use it for regular prices too: regular reads go to the companion
  const regBodies = [];
  window.__app.S.companionRegular = true;
  window.__trip.call = async () => { throw new Error('regular reads go to the companion when asked'); };
  global.fetch = async (url, opts) => { if (ready(url)) return ready(url); regBodies.push(JSON.parse(opts.body)); return { status: 200, json: async () => ({ stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1, limitedView: true } }) }; };
  const viaHome = await window.KeylessGas.discover([K.area(48, -97, 8), K.area(49, -97, 8)], null, 'regular', true);
  assert.equal(viaHome.blocked, false);
  assert.equal(regBodies.length, 2, 'both regular areas read by the companion');
  assert(regBodies.every((b) => b.args && b.args.grade === 'regular'));
  delete store['gasket.limitedViewNotice'];
  assert.equal(notices.length, 1, 'a companion read never raises the phone\'s limited-view notice');
  window.__app.S.companionRegular = false;

  // A Google check on the phone's own reader shows the phone's check, not the companion page.
  let phoneBlocked = true;
  window.__trip.call = async () => (phoneBlocked ? { blocked: true, stores: [], error: 'Google asked for a check', code: 'blocked' } : { stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } });
  const phonePaused = window.KeylessGas.discover([K.area(36, -90, 8)], null, 'regular', true);
  for (let i = 0; i < 50 && !checks.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(checks.length, 1, 'the phone check is asked for');
  assert.equal(checks[0].home, false, 'a phone read\'s check is the phone\'s own');
  phoneBlocked = false;
  assert.equal(window.KeylessGas.onVerified(checks[0].key), true, 'Done resumes');
  assert.equal((await phonePaused).blocked, false);
  assert.equal(bodies.length, 0);
  checks.length = 0;
  window.__trip.call = () => { throw new Error('phone reader should stay idle'); };

  // 0.0.586: a check on the companion pauses the scan and asks for it (the banner sends the owner to the companion's
  // page); Done resumes the unfinished area, which then reads normally. Before, the scan just stopped as restricted.
  let blockedNow = true, reads = 0;
  global.fetch = async (url) => { if (ready(url)) return ready(url); reads += 1; return { status: 200, json: async () => (blockedNow ? { blocked: true, stores: [], error: 'Google asked for a check', code: 'blocked' } : { stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } }) }; };
  const paused = window.KeylessGas.discover([K.area(35, -90, 8)], null, 'diesel', true);
  for (let i = 0; i < 50 && !checks.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(checks.length, 1, 'the companion check is asked for');
  assert(C.gasKey(checks[0].key));
  assert.equal(checks[0].home, true, 'a diesel read ran on the companion: its check is on the companion page');
  assert.equal(window.KeylessGas.isPaused(), true, 'the scan waits for it');
  const readsWhilePaused = reads; await new Promise((r) => setTimeout(r, 60));
  assert.equal(reads, readsWhilePaused, 'nothing is read while Google wants the check');
  blockedNow = false;
  assert.equal(window.KeylessGas.onVerified(checks[0].key), true, 'Done resumes');
  const resumed = await paused;
  assert.equal(resumed.blocked, false);
  assert.equal(resumed.cancelled, false);
  assert.equal(C.pageUrl(settings), new URL(settings.companionUrl).origin + '/', 'Open goes to the companion page');
  checks.length = 0;

  // 0.0.608: before a scan sends reads, the companion is asked whether it is ready. Its browser still on Google's check
  // (status needsCheck) = the scan asks for the check first and sends no read; Done is trusted (the companion keeps
  // needsCheck until its next good read). An unreachable companion sends regular reads back to the phone.
  let statusAsks = 0; reads = 0;
  global.fetch = async (url) => {
    if (/\/v1\/status$/.test(String(url))) { statusAsks += 1; return { ok: true, status: 200, json: async () => ({ needsCheck: true, signedIn: true }) }; }
    if (!/\/v1\/read$/.test(String(url))) return { ok: true, status: 200 };
    reads += 1; return { status: 200, json: async () => ({ stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } }) };
  };
  const waiting = window.KeylessGas.discover([K.area(36, -90, 8)], null, 'diesel', true);
  for (let i = 0; i < 50 && !checks.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(checks.length, 1, 'a companion still on its check is asked about before reading');
  assert.equal(checks[0].home, true);
  assert.equal(reads, 0, 'no read sent to a companion sitting on a check');
  assert.equal(window.KeylessGas.onVerified(checks[0].key), true);
  const afterCheck = await waiting;
  assert.equal(afterCheck.blocked, false);
  assert.equal(reads, 1, 'after Done the area is read once');
  assert.equal(statusAsks, 1, 'Done is trusted, not asked again');
  checks.length = 0;

  // 0.0.649 (owner): a companion signed out of Google asks the owner to sign in before the scan reads anything, like a
  // check; Done asks the companion again (still signed out = asked again); signed in again = the area is read.
  let signedIn = false; statusAsks = 0; reads = 0;
  global.fetch = async (url) => {
    if (/\/v1\/status$/.test(String(url))) { statusAsks += 1; return { ok: true, status: 200, json: async () => ({ needsCheck: false, signedIn, signInReason: signedIn ? null : 'expired', browser: true }) }; }
    if (!/\/v1\/read$/.test(String(url))) return { ok: true, status: 200 };
    reads += 1; return { status: 200, json: async () => ({ stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } }) };
  };
  const waitSignin = window.KeylessGas.discover([K.area(38, -90, 8)], null, 'diesel', true);
  for (let i = 0; i < 50 && !checks.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(checks.length, 1, 'a signed-out companion asks for a sign-in before reading');
  assert.deepEqual([checks[0].home, checks[0].why], [true, 'signin']);
  assert.equal(reads, 0, 'nothing is sent to a signed-out companion');
  assert.equal(window.KeylessGas.onVerified(checks[0].key), true, 'Done without signing in');
  for (let i = 0; i < 50 && checks.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(checks.length, 2, 'still signed out: asked again');
  assert.equal(checks[1].why, 'signin'); assert.equal(reads, 0); assert.equal(statusAsks, 2, 'Done asks the companion again');
  signedIn = true;
  assert.equal(window.KeylessGas.onVerified(checks[1].key), true);
  const afterSignin = await waitSignin;
  assert.equal(afterSignin.cancelled, false);
  assert.equal(reads, 1, 'signed in again: the area is read once');
  checks.length = 0;

  // signed out found during a read (Maps showed Sign in): the read doesn't count, sign in, then it's read again
  let outOnce = true; reads = 0;
  global.fetch = async (url) => {
    if (/\/v1\/status$/.test(String(url))) return { ok: true, status: 200, json: async () => ({ needsCheck: false, signedIn: true, browser: true }) };
    if (!/\/v1\/read$/.test(String(url))) return { ok: true, status: 200 };
    reads += 1;
    if (outOnce) return { status: 200, json: async () => ({ stores: [{ id: 'wrong', name: 'x' }], signedOut: true, code: 'signed_out', error: 'The home companion is signed out of Google' }) };
    return { status: 200, json: async () => ({ stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } }) };
  };
  const midRead = window.KeylessGas.discover([K.area(39, -90, 8)], null, 'premium', true);
  for (let i = 0; i < 50 && !checks.length; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(checks.length, 1); assert.equal(checks[0].why, 'signin');
  outOnce = false;
  window.KeylessGas.onVerified(checks[0].key);
  const midDone = await midRead;
  assert.equal(reads, 2, 'the signed-out read is read again after Done');
  assert.ok(!(midDone.stations || []).some((s) => s.id === 'wrong'), 'nothing from the signed-out read is kept');
  checks.length = 0;


  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  let phoneReads = 0;
  window.__app.S.companionRegular = true;
  window.__trip.call = (name, key, args) => { phoneReads += 1; return JSON.stringify({ stores: [], detail: { exhausted: true, stopReason: 'end', scrolls: 1 } }); };
  await window.KeylessGas.discover([K.area(37, -90, 8)], null, 'regular', true);
  assert.equal(phoneReads, 1, 'an unreachable companion: regular reads run on the phone');
  window.__app.S.companionRegular = false;

  console.log('Companion client, auth retry, phone reader count, batch reads, and home checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
