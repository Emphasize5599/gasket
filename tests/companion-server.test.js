const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('http');
const path = require('path');
const S = require('../umbrel-store/gasket-companion/server.js');

const token = 'server-token-0123456789';
const good = 'https://www.google.com/maps/search/gas+stations/@34.10000,-92.20000,13z?hl=en';

['gasweb', 'gasweb50'].forEach((key) => assert.equal(S.gasKey(key), true));
assert.equal(S.gasKey('gasweb51'), false);
assert.equal(S.allowedGasUrl(good), true);
assert.equal(S.allowedGasUrl('https://user@www.google.com/maps/search/gas+stations/@34.10000,-92.20000,13z'), false);
assert.equal(S.tokenEquals(token, token), true);
assert.equal(S.tokenEquals(token, token + 'x'), false);
assert.equal(S.tokenEquals('short', 'other'), false);
assert.equal(S.browserRest('/gasket-companion/browser/vnc.html'), '/vnc.html');
assert.equal(S.matchRoute('/v1/read', 'POST'), 'read');
assert.equal(S.matchRoute('/v1/status', 'GET'), 'v1-status');
assert.equal(S.matchRoute('/v1/read', 'OPTIONS'), 'preflight');
assert.equal(S.matchRoute('/local/status', 'GET'), 'local-status');
assert.equal(S.matchRoute('/browser/vnc.html', 'GET'), 'browser');
assert.equal(S.matchRoute('/', 'GET'), 'ui');
assert.equal(S.matchRoute('/v1/read', 'PUT'), null);

const cleaned = S.cleanArgs({
  url: good,
  grade: 'diesel',
  mode: 'discover',
  searchMethod: 'commands100',
  area: { lat: 34.1, lng: -92.2, radius: 8 },
  targets: [{ id: 'x', featureId: 'f', brand: 'exxon', lat: 34.1, lng: -92.2, address: '1 Road', extra: 'no' }],
  reuseCommands: true
});
assert.equal(cleaned.args.grade, 'diesel');
assert.equal(cleaned.args.mode, 'discover');
assert.equal(cleaned.args.targets[0].extra, undefined);
assert.equal(cleaned.args.reuseCommands, undefined);
assert.ok(S.cleanArgs({ url: 'https://example.com', grade: 'diesel' }).error);
assert.ok(S.cleanArgs({ url: good, grade: 'e85' }).error);
assert.ok(S.cleanArgs({ url: good, mode: 'prices' }).error);
// 0.1.18: batches carry any grade
const dieselBatch = S.cleanArgs({ url: good, grade: 'diesel', mode: 'discover', areas: [{ url: good, area: { lat: 34.7, lng: -92.3, radius: 8 } }] });
assert(!dieselBatch.error && dieselBatch.args.grade === 'diesel' && dieselBatch.args.areas.length === 1, 'a diesel batch is accepted');
const diag = S.cleanArgs({ url: good, grade: 'premium', mode: 'diagnose', clicks: 5, raw: true });
assert.deepEqual([diag.args.mode, diag.args.clicks, diag.args.raw], ['diagnose', 5, true]);
assert.equal(S.cleanArgs({ url: good, mode: 'diagnose', clicks: 99 }).args.clicks, 3);
assert.equal(S.cleanArgs({ url: good, mode: 'diagnose', raw: 'yes' }).args.raw, false);
assert.equal(S.cleanArgs({ url: good, clicks: 5 }).args.clicks, undefined);
assert.equal(S.diagInteresting('https://www.google.com/search?tbm=map&q=gas+stations&pb=!1m4'), 'search');
assert.equal(S.diagInteresting('https://www.google.com/maps/preview/place?pb=!1m1'), 'preview');
assert.equal(S.diagInteresting('https://maps.gstatic.com/x.js'), null);
assert.equal(S.redact('a me@example.com b'), 'a <email> b');
const sum = S.diagSummary('search', 'https://www.google.com/search?tbm=map&q=gas+stations&pb=!1m4', 200, 'application/json', ")]}'\n[[\"Premium\",\"$3.49\"],\"x@y.co\"]");
assert.equal(sum.prices.length, 1);
assert.equal(sum.grades.length, 1);
assert.equal(sum.head.includes('x@y.co'), false);
assert.deepEqual(sum.params, ['tbm', 'q', 'pb']);

for (const [src, copy] of [
  ['assets/gasweb_worker.js', 'umbrel-store/gasket-companion/readers/gasweb_worker.js'],
  ['assets/web/pricing.js', 'umbrel-store/gasket-companion/readers/pricing.js'],
  ['assets/web/keylessgas.js', 'umbrel-store/gasket-companion/readers/keylessgas.js'],
  ['assets/gasbatch_worker.js', 'umbrel-store/gasket-companion/readers/gasbatch_worker.js']
]) {
  assert.equal(fs.readFileSync(src, 'utf8'), fs.readFileSync(copy, 'utf8'), copy);
}

for (const mode of ['discover', undefined]) {
  const source = S.readerSource(mode);
  assert.match(source, /^var module = undefined;/);
  new Function('args', source);
}
const batchSource = S.readerSource('discover', true);
assert.match(batchSource, /Several search areas on ONE Google Maps page/);
assert.doesNotMatch(batchSource, /GASKET_ONE_AREA_READER\*\//, 'the single-area reader is composed in');
new Function('args', batchSource);
assert.doesNotMatch(S.readerSource('discover', false), /Several search areas/);
const batchArgs = S.cleanArgs({ url: good, mode: 'discover', grade: 'regular', concurrency: 12, maxRate: 7.4, budgetMs: 120000, areas: [{ url: good, area: { lat: 34.1, lng: -92.2, radius: 8 } }] });
assert.equal(batchArgs.args.areas.length, 1);
assert.deepEqual([batchArgs.args.concurrency, batchArgs.args.maxRate, batchArgs.args.budgetMs], [12, 7.4, 120000]);
assert.ok(S.cleanArgs({ url: good, mode: 'refresh', grade: 'diesel', areas: [{ url: good, area: { lat: 34.1, lng: -92.2, radius: 8 } }] }).error, 'batch is discovery only');
assert.ok(S.cleanArgs({ url: good, mode: 'discover', areas: [{ url: 'https://example.com', area: { lat: 34.1, lng: -92.2, radius: 8 } }] }).error);
assert.equal(S.cleanArgs({ url: good, concurrency: 99, maxRate: 0 }).args.concurrency, undefined);
const GB = 1024 * 1024 * 1024;
assert.equal(S.maxTabs(undefined, 4 * GB), 7, '4 GB free: 7 warm tabs');
assert.equal(S.maxTabs(undefined, 40 * GB), 50, 'capped at the phone\'s 50 readers');
assert.equal(S.maxTabs(undefined, 0.2 * GB), 2);
assert.equal(S.maxTabs('12', 4 * GB), 12, 'GASKET_MAX_TABS wins');
assert.ok(S.chromeArgs().includes('--disable-background-timer-throttling'));
const refreshSource = S.readerSource(undefined);
assert.match(refreshSource, /\)\(window\);/);
assert.doesNotMatch(refreshSource, /\)\(this\);/);
assert.equal(fs.statSync('umbrel-store/gasket-companion/start.sh').mode & 0o111, 0o111);

function ask(port, method, reqPath, { bearer, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : Buffer.from(body);
    const headers = {};
    if (bearer) headers.authorization = 'Bearer ' + bearer;
    if (payload) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = payload.length;
    }
    const req = http.request({ hostname: '127.0.0.1', port, method, path: reqPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

(async () => {
  const server = S.createServer(token);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const page = await ask(port, 'GET', '/');
    assert.equal(page.status, 200);
    assert.match(page.body, /Gasket Companion/);
    assert.equal(page.body.includes(token), false);

    const local = JSON.parse((await ask(port, 'GET', '/local/status')).body);
    assert.equal(local.token, token);
    assert.equal(local.signedIn, false);

    const open = await ask(port, 'GET', '/v1/status');
    assert.equal(open.status, 401);
    assert.equal(JSON.parse(open.body).code, 'auth');

    const status = await ask(port, 'GET', '/v1/status', { bearer: token });
    assert.equal(status.status, 200);
    assert.equal(status.headers['access-control-allow-origin'], '*');
    assert.equal(JSON.parse(status.body).token, undefined);

    const preflight = await ask(port, 'OPTIONS', '/v1/read');
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers['access-control-allow-headers'], /Authorization/);

    const wrong = await ask(port, 'POST', '/v1/read', { bearer: token, body: JSON.stringify({ key: 'walmart', args: { url: good } }) });
    assert.equal(wrong.status, 400);
    assert.equal(JSON.parse(wrong.body).code, 'reader');

    const bad = await ask(port, 'POST', '/v1/read', { bearer: token, body: JSON.stringify({ key: 'gasweb', args: { url: 'https://example.com' } }) });
    assert.equal(bad.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  console.log('Companion server routes, token, and reader copies passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
