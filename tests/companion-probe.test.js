'use strict';
// 0.0.578: "Home companion could not be reached" hid the cause; probe() tells the cases apart.
const assert = require('assert');
const C = require('../assets/web/companion.js');
const cfg = { companionUrl: 'https://gasket.home.example/', companionToken: 'x'.repeat(32) };
function run(plain, status) {
  global.fetch = (url, opts) => {
    if (opts.mode === 'no-cors') return plain ? Promise.resolve({ ok: false, status: 0 }) : Promise.reject(new TypeError('Failed to fetch'));
    assert.equal(url, 'https://gasket.home.example/v1/status');
    assert.equal(opts.headers.Authorization, 'Bearer ' + cfg.companionToken);
    if (status === 'blocked') return Promise.reject(new TypeError('Failed to fetch'));
    return Promise.resolve({ ok: status === 200, status, json: () => status === 200 ? Promise.resolve({ signedIn: true }) : Promise.reject(new Error('html')) });
  };
  return C.probe(cfg);
}
const tok = 'x'.repeat(32);
assert.equal(C.configured({ companionUrl: 'http://umbrel.tail1234.ts.net:8421', companionToken: tok }), true);
assert.equal(C.configured({ companionUrl: 'http://100.101.102.103:8421', companionToken: tok }), true);
assert.equal(C.configured({ companionUrl: 'http://evil.ts.net.example.com', companionToken: tok }), false);
assert.equal(C.configured({ companionUrl: 'http://umbrel.local:8421', companionToken: tok }), false);
assert.equal(C.tailnetIp('100.101.102.103'), true);
assert.equal(C.tailnetIp('100.20.1.1'), false);
(async () => {
  const ip = await C.probe({ companionUrl: 'http://192.168.1.20:8421', companionToken: tok });
  assert.equal(ip.step, 'setup'); assert.match(ip.message, /ts\.net/); assert.match(ip.message, /tailscale-ip/);
  assert.equal((await C.probe({ companionUrl: 'http://x', companionToken: 'x'.repeat(32) })).step, 'setup');
  let p = await run(false); assert.equal(p.step, 'unreachable'); assert.match(p.message, /gasket\.home\.example/);
  assert.equal((await run(true, 'blocked')).step, 'blocked');
  assert.equal((await run(true, 401)).step, 'auth');
  p = await run(true, 302); assert.equal(p.step, 'proxy'); assert.equal(p.httpStatus, 302);
  p = await run(true, 200); assert.equal(p.ok, true);
  console.log('Companion connection probe passed');
})().catch(e => { console.error(e); process.exit(1); });
