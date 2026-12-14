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
  global.fetch = (url, opts) => {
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
      showSiteCheck: (key) => checks.push(key),
      N: { cancelSiteRead() {}, releaseGasReaders() {}, memoryInfo: () => '{}' },
      KV: { get: () => null, put: () => true }
    },
    __trip: { call() { throw new Error('phone reader should stay idle'); } }
  };
  vm.runInNewContext(fs.readFileSync('assets/web/keylessgas.js', 'utf8'), { window, Date, setInterval, clearInterval, setTimeout, clearTimeout, Map, Set, Promise, URL });
  const found = await window.KeylessGas.discover(areas, null, 'diesel', true);
  assert.equal(found.blocked, false);
  assert.equal(peak, 1, 'one home browser, one lane');
  assert.deepEqual(seen, ['gasweb', 'gasweb', 'gasweb', 'gasweb']);
  assert.equal(window.KeylessGas.estimate([{ lat: 34, lng: -92, brand: 'exxon', id: 's' }], 'diesel').readers, 1);
  assert.equal(checks.length, 0);

  global.fetch = async () => ({ status: 200, json: async () => ({ blocked: true, stores: [], error: 'Google asked for a check', code: 'blocked' }) });
  const blocked = await window.KeylessGas.discover([K.area(35, -90, 8)], null, 'diesel', true);
  assert.equal(blocked.blocked, true);
  assert.equal(checks.length, 0, 'the check stays on the Umbrel browser');

  console.log('Companion client, auth retry, one lane, and home checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
