'use strict';
// Truck routes through the companion: token first, only three requests, Valhalla's JSON unchanged; and the phone's side.
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http');
const up = { hits: [], status: 200, body: '{"trip":{"summary":{"length":137.10}}}', hold: false };
const upstream = http.createServer((q, r) => { let b = ''; q.on('data', (d) => b += d); q.on('end', () => { up.hits.push([q.method, q.url, b, q.headers.authorization]); if (up.hold) return; r.writeHead(up.status); r.end(up.body); }); });
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
const TOKEN = 't'.repeat(32), body = '{"costing":"truck", "locations":[]}';
(async () => {
  process.env.GASKET_VALHALLA_URL = 'http://127.0.0.1:' + await listen(upstream);
  const S = require('../umbrel-store/gasket-companion/server.js'), V = require('../umbrel-store/gasket-companion/valhalla.js'), C = require('../assets/web/companion.js');
  const server = S.createServer(TOKEN), base = 'http://127.0.0.1:' + await listen(server);
  const ask = (m, p, b, token) => fetch(base + p, { method: m, body: b, headers: token === null ? {} : { Authorization: 'Bearer ' + (token || TOKEN) } }).then(async (r) => ({ status: r.status, text: await r.text(), cors: r.headers.get('access-control-allow-origin') }));
  // token
  for (const t of [null, 'x'.repeat(32), '']) for (const [m, p] of [['POST', 'route'], ['POST', 'trace_attributes'], ['GET', 'status']]) { const r = await ask(m, '/v1/valhalla/' + p, m === 'POST' ? body : undefined, t === '' ? ' ' : t); assert.equal(r.status, 401, p); assert.equal(JSON.parse(r.text).code, 'auth'); }
  assert.equal(up.hits.length, 0, 'nothing reaches Valhalla without the token');
  // unchanged both ways
  let r = await ask('POST', '/v1/valhalla/route', body); assert.deepEqual([r.status, r.text, r.cors], [200, up.body, '*']);
  assert.deepEqual(up.hits[0], ['POST', '/route', body, undefined], 'the same body, and the token is not passed on');
  up.status = 400; up.body = '{"error_code":171,"error":"No suitable edges near location","status_code":400}'; r = await ask('POST', '/v1/valhalla/trace_attributes', body); assert.deepEqual([r.status, r.text], [400, up.body]);
  up.status = 200; up.body = '{"state":"ready"}'; assert.equal((await ask('GET', '/v1/valhalla/status')).text, up.body); assert.equal(up.hits[2][1], '/status');
  // only those
  const n = up.hits.length;
  for (const [m, p] of [['GET', 'route'], ['POST', 'route?json={}'], ['POST', 'tile'], ['POST', 'status'], ['GET', ''], ['POST', 'route/x'], ['POST', 'route%2f..%2ftile'], ['GET', 'local/status']]) assert.equal((await ask(m, '/v1/valhalla/' + p, m === 'POST' ? body : undefined)).status, 404, m + ' ' + p);
  assert.equal((await ask('POST', '/v1/valhalla/route', '[]')).status, 400);
  r = await ask('POST', '/v1/valhalla/route', JSON.stringify({ x: 'a'.repeat(V.MAX_REQUEST) })).catch((e) => ({ status: 413, text: '{"code":"too_large"}', closed: e })); assert.equal(r.status, 413);
  assert.equal((await fetch(base + '/v1/valhalla/route', { method: 'OPTIONS' })).status, 204);
  assert.equal(up.hits.length, n);
  assert.equal(S.matchRoute('/v1/read', 'POST'), 'read'); assert.equal(S.matchRoute('/v1/status', 'GET'), 'v1-status');
  // compressed only for a phone that asks, and the same JSON once unpacked
  const zlib = require('node:zlib'), raw = (enc) => new Promise((ok, no) => { const q = http.request(base + '/v1/valhalla/trace_attributes', { method: 'POST', headers: Object.assign({ Authorization: 'Bearer ' + TOKEN }, enc ? { 'Accept-Encoding': enc } : {}) }, (x) => { const c = []; x.on('data', (d) => c.push(d)); x.on('end', () => ok({ h: x.headers, b: Buffer.concat(c) })); }); q.on('error', no); q.end(body); });
  up.body = JSON.stringify({ edges: Array.from({ length: 4000 }, (_, i) => ({ length: i / 100, names: ['I 40 – Ñ'], use: 'road' })) }); const full = Buffer.byteLength(up.body);
  for (const e of ['gzip', 'gzip, deflate, br', 'br;q=1.0, gzip;q=0.8']) { const z = await raw(e); assert.equal(z.h['content-encoding'], 'gzip', e); assert.equal(+z.h['content-length'], z.b.length); assert(z.b.length < full / 8, z.b.length + ' of ' + full); assert.equal(zlib.gunzipSync(z.b).toString('utf8'), up.body); }
  for (const e of [null, 'identity', 'gzip;q=0', 'br', 'xgzip']) { const z = await raw(e); assert.equal(z.h['content-encoding'], undefined, String(e)); assert.equal(z.b.toString('utf8'), up.body); }
  up.body = '{"trip":{}}'; assert.equal((await raw('gzip')).h['content-encoding'], undefined, 'a short answer stays as it is');
  // too large, too slow, starting, not installed
  const code = (x) => [x.status, JSON.parse(x.body).code], req = Buffer.from(body);
  up.body = 'x'.repeat(8100000); assert.deepEqual(code(await V.call('route', req)), [502, 'answer_too_large']); up.body = '{}';
  up.hold = true; assert.deepEqual(code(await V.call('route', req, { timeoutMs: 100 })), [504, 'valhalla_timeout']); up.hold = false;
  assert.deepEqual(code(await V.call('route', req, { target: 'http://gasket-valhalla-web-1.invalid:8002' })), [503, 'valhalla_not_installed']);
  let st = await V.call('status', null, { target: 'http://gasket-valhalla-web-1.invalid:8002' }); assert.equal(st.status, 200); assert.equal(JSON.parse(st.body).state, 'not_installed');
  const spare = http.createServer(), closed = await listen(spare); await new Promise((x) => spare.close(x));
  assert.deepEqual(code(await V.call('route', req, { target: 'http://127.0.0.1:' + closed })), [503, 'valhalla_starting']);
  // Umbrel files
  const compose = fs.readFileSync('umbrel-store/gasket-companion/docker-compose.yml', 'utf8'), white = /PROXY_AUTH_WHITELIST: "([^"]+)"/.exec(compose)[1].split(',');
  assert.deepEqual(white, ['/v1/read', '/v1/status', '/v1/keys', '/v1/valhalla/route', '/v1/valhalla/trace_attributes', '/v1/valhalla/status'], 'exact paths past the login, no wildcard');
  assert.match(fs.readFileSync('umbrel-store/gasket-companion/Dockerfile', 'utf8'), /server\.js valhalla\.js/);
  assert(compose.includes('gasket-companion:' + /^version: "([^"]+)"/m.exec(fs.readFileSync('umbrel-store/gasket-companion/umbrel-app.yml', 'utf8'))[1]));

  // the phone: Companion.valhalla
  const cfg = { companionUrl: 'https://umbrel.example/', companionToken: TOKEN }, real = global.fetch; let sent = null, reply = null;
  const answer = (status, text) => { reply = () => Promise.resolve({ status, ok: status < 300, json: async () => JSON.parse(text) }); };
  global.fetch = (u, o) => { sent = [u, o]; return reply(o); };
  answer(200, '{"trip":{}}'); let p = await C.valhalla(cfg, 'route', { costing: 'truck' }); assert.deepEqual(p, { ok: true, status: 200, data: { trip: {} } });
  assert.equal(sent[0], 'https://umbrel.example/v1/valhalla/route'); assert.equal(sent[1].method, 'POST'); assert.equal(sent[1].headers.Authorization, 'Bearer ' + TOKEN); assert.equal(sent[1].body, '{"costing":"truck"}');
  answer(400, '{"error_code":442,"error":"No path"}'); p = await C.valhalla(cfg, 'route', {}); assert.deepEqual([p.ok, p.code, p.data.error_code], [false, 'valhalla_error', 442]);
  answer(503, '{"error":"Building","code":"valhalla_building","progress":{"percent":4}}'); p = await C.valhalla(cfg, 'route', {}); assert.deepEqual([p.code, p.data.progress.percent], ['valhalla_building', 4]);
  answer(404, 'Not found'); assert.equal((await C.valhalla(cfg, 'status')).code, 'old_companion'); assert.equal(sent[1].method, 'GET');
  reply = () => Promise.reject(new TypeError('x')); assert.equal((await C.valhalla(cfg, 'status')).code, 'network');
  reply = (o) => new Promise((_r, no) => o.signal.addEventListener('abort', () => no(Object.assign(new Error('a'), { name: 'AbortError' })))); const c = new AbortController(), w = C.valhalla(cfg, 'route', {}, c.signal); c.abort(); assert.equal((await w).code, 'cancelled');
  assert.equal((await C.valhalla({}, 'route', {})).code, 'setup'); assert.equal((await C.valhalla(cfg, 'tile', {})).code, 'bad_request');
  global.fetch = () => assert.fail('no WebView request for a Tailscale IP');
  global.Native = { companionHttp(id, m, u) { sent = [m, u]; setTimeout(() => global.onCompanionHttp(id, { code: 'novpn', error: 'x' }), 1); }, companionHttpCancel() {} };
  assert.equal((await C.valhalla({ companionUrl: 'http://100.101.102.103:8421', companionToken: TOKEN }, 'route', {})).code, 'novpn'); assert.deepEqual(sent, ['POST', 'http://100.101.102.103:8421/v1/valhalla/route']);
  global.fetch = real;
  console.log('Truck routes through the companion passed');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
