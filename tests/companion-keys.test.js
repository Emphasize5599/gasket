'use strict';
// Keys kept on the Umbrel (GET /v1/keys, the companion's Keys page). All values here are made up.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gasket-keys-'));
process.env.GASKET_DATA = dir;
const S = require('../umbrel-store/gasket-companion/server.js'), K = require('../umbrel-store/gasket-companion/keys.js');
const token = 'made-up-token-for-this-test', file = path.join(dir, 'keys.json');
const A = 'made-up-nrel-value-0001', B = 'made-up-texas-value-0002', C = 'someone:made up pass';

// nothing under a path the Umbrel lets through without its login leads to the page, its requests or the sign-in browser
for (const p of ['/v1/read', '/v1/status', '/v1/keys', '/v1/valhalla/route', '/v1/valhalla/status', '/V1/READ', '/x/v1/read'])
  for (const t of ['/local/status', '/local/keys', '/local/rotate-token', '/local/sign-out', '/browser/vnc.html', '/browser/websockify', '/keys', '/../local/status', '/../browser/vnc.html', '/x', '%2flocal/status'])
    for (const m of ['GET', 'POST']) assert.equal(S.matchRoute(p + t, m), null, m + ' ' + p + t);
assert.equal(S.matchRoute('/v1/keys', 'GET'), 'v1-keys');
for (const m of ['POST', 'OPTIONS', 'PUT', 'DELETE']) assert.equal(S.matchRoute('/v1/keys', m), null, m);
assert.equal(S.matchRoute('/keys', 'GET'), 'keys-ui');
assert.equal(S.matchRoute('/v1', 'GET'), null);

// the pasted lines: ids and values only, a bad line by its number
const p = K.parseLines('# mine\n\nnrelKey=' + A + '\r\n txdot = "' + B + '" \nnysdot=' + C + '\nnope=' + A + '\njust text\nohgo=two words');
assert.deepEqual(p.set, { nrelKey: A, txdot: B, nysdot: C });
assert.deepEqual(p.bad, [6, 7, 8]);
assert(K.problem('nysdot', 'nocolon') && !K.problem('nysdot', C) && K.problem('ohgo', 'line\nbreak') && K.problem('ohgo', 'x'.repeat(600)) && K.problem('__proto__', A));
for (const id of ['ohgo', 'nysdot']) assert(!K.problem(id, 'bad value\n').includes('bad value'), 'a refusal never repeats the value');
const ids = K.KNOWN.map(k => k.id);
for (const id of 'txdot cotrip ohgo vdot odot-or ncdot nysdot idot iltollway paturnpike mdot massdot wydot mtc511 nps apiKey nrelKey ocmKey fuelKey hereKey evgoApiKey chargewayApiKey chargewayApiToken plugshareBasic'.split(' ')) assert(ids.includes(id), id);
assert.equal(new Set(ids).size, ids.length);

const ask = (port, method, url, headers, body) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, method, path: url, headers: Object.assign({}, headers) }, a => { let t = ''; a.on('data', d => t += d); a.on('end', () => ok({ status: a.statusCode, headers: a.headers, text: t, json: () => JSON.parse(t) })); });
  r.on('error', no); r.end(body ? JSON.stringify(body) : undefined);
});
(async () => {
  const logged = [], was = {}; for (const k of ['log', 'warn', 'error']) { was[k] = console[k]; console[k] = (...a) => logged.push(a.join(' ')); }
  const server = S.createServer(token), port = await new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));
  const page = { 'X-Gasket': '1', 'Sec-Fetch-Site': 'same-origin' }, bearer = { Authorization: 'Bearer ' + token };
  try {
    let r = await ask(port, 'GET', '/v1/keys', bearer);
    assert.deepEqual([r.status, r.json()], [200, { version: 1, keys: {} }]);
    assert.equal((await ask(port, 'GET', '/keys')).status, 200);

    // changes only from the companion's own page
    for (const h of [{}, { 'X-Gasket': '1', 'Sec-Fetch-Site': 'cross-site' }, { 'X-Gasket': '1', 'Sec-Fetch-Site': 'same-site' }, { 'Sec-Fetch-Site': 'same-origin' }])
      for (const u of ['/local/keys', '/local/rotate-token', '/local/sign-out']) assert.equal((await ask(port, 'POST', u, h, { id: 'nrelKey', value: A })).status, 403, u);
    assert(!fs.existsSync(file) && !fs.existsSync(path.join(dir, 'token')), 'nothing was changed');
    for (const site of ['cross-site', 'same-site']) assert.equal((await ask(port, 'GET', '/local/status', { 'Sec-Fetch-Site': site })).status, 403);
    assert.equal((await ask(port, 'GET', '/', { 'Sec-Fetch-Site': 'same-site', 'Sec-Fetch-Mode': 'navigate' })).status, 200, 'Umbrel’s own link still opens it');

    r = await ask(port, 'POST', '/local/keys', page, { id: 'nrelKey', value: ' ' + A + ' ' });
    assert.equal(r.status, 200); assert(!r.text.includes(A), 'a saved key is not sent back');
    r = await ask(port, 'POST', '/local/keys', page, { lines: 'txdot=' + B + '\nnysdot=' + C + '\nwrong=' + A });
    assert.deepEqual([r.json().count, r.json().bad], [2, [3]]);
    r = await ask(port, 'GET', '/local/keys', { 'Sec-Fetch-Site': 'same-origin' });
    for (const v of [A, B, C, 'made up pass']) assert(!r.text.includes(v), 'the page never gets a value');
    const row = id => r.json().keys.find(k => k.id === id);
    assert.equal(row('nrelKey').end, '0001'); assert(Math.abs(row('nrelKey').saved - Date.now()) < 60000);
    assert.equal(row('nysdot').end, '', 'no part of a password'); assert.equal(row('ohgo').saved, null);
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

    // the phone
    r = await ask(port, 'GET', '/v1/keys', bearer);
    assert.deepEqual(r.json(), { version: 1, keys: { nrelKey: A, txdot: B, nysdot: C } });
    assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.headers['access-control-allow-origin'], undefined);
    for (const [h, status] of [[{}, 401], [{ Authorization: 'Bearer wrong-token-000000000000' }, 401], [Object.assign({ Origin: 'null' }, bearer), 403], [Object.assign({ Origin: 'https://example.com' }, bearer), 403], [Object.assign({ 'Sec-Fetch-Site': 'same-origin' }, bearer), 403]]) {
      r = await ask(port, 'GET', '/v1/keys', h); assert.equal(r.status, status); assert(!r.text.includes(A) && r.headers['access-control-allow-origin'] === undefined);
    }
    assert.equal((await ask(port, 'OPTIONS', '/v1/keys', { Origin: 'https://example.com' })).status, 404);
    for (const u of ['/', '/keys', '/local/status']) assert(!(await ask(port, 'GET', u)).text.includes(A), u);

    // a refusal says what is wrong, never what was pasted
    r = await ask(port, 'POST', '/local/keys', page, { id: 'ohgo', value: 'secret words here' }); assert.equal(r.status, 400); assert(!/secret|words/.test(r.text));
    r = await ask(port, 'POST', '/local/keys', page, { id: 'secretname', value: A }); assert.equal(r.status, 400); assert(!r.text.includes('secretname'));
    r = await ask(port, 'POST', '/local/keys', page, { lines: 'x'.repeat(40000) }).catch(() => ({ status: 413 })); assert.equal(r.status, 413);

    r = await ask(port, 'POST', '/local/keys', page, { remove: 'txdot' }); assert.equal(r.status, 200);
    assert.deepEqual(Object.keys((await ask(port, 'GET', '/v1/keys', bearer)).json().keys).sort(), ['nrelKey', 'nysdot']);

    // a damaged file is an error, not "no keys": the phone would drop its own copies
    fs.writeFileSync(file, '{"keys":{"nrelKey":{"v":"' + A);
    r = await ask(port, 'GET', '/v1/keys', bearer); assert.equal(r.status, 500); assert(!r.text.includes(A));
    const broken = fs.readFileSync(file, 'utf8');
    r = await ask(port, 'POST', '/local/keys', page, { id: 'ohgo', value: B }); assert.equal(r.status, 500); assert.equal(fs.readFileSync(file, 'utf8'), broken, 'nor is it overwritten');

    // a caller inside the container (the sign-in browser) gets nothing
    const self = S.createServer(token, { refuseSelf: true }), sp = await new Promise(q => self.listen(0, '127.0.0.1', () => q(self.address().port)));
    for (const u of ['/', '/local/status', '/v1/keys', '/v1/status']) assert.equal((await ask(sp, 'GET', u, bearer)).status, 403, u);
    self.close();
  } finally { server.close(); Object.assign(console, was); }
  assert(!logged.join('\n').match(/made-up|someone/), 'nothing logged');
  const src = fs.readFileSync(path.join(__dirname, '../umbrel-store/gasket-companion/server.js'), 'utf8');
  assert(/createServer\(token, \{ refuseSelf: true \}\)/.test(src), 'the real app refuses its own container');
  const compose = fs.readFileSync(path.join(__dirname, '../umbrel-store/gasket-companion/docker-compose.yml'), 'utf8');
  assert(/PROXY_AUTH_WHITELIST: "[^"*]*\/v1\/keys[,"]/.test(compose) && !/WHITELIST: "[^"]*local/.test(compose));
  assert(/keys\.js/.test(fs.readFileSync(path.join(__dirname, '../umbrel-store/gasket-companion/Dockerfile'), 'utf8')));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Companion keys passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
