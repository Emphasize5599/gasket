// Companion 0.1.20 (owner): the companion knows when it is signed out of Google, says so in /v1/status, and a read
// that finds Maps signed out (or lands on Google's sign-in page) returns signedOut instead of signed-out prices.
process.env.GASKET_MAX_TABS = '2';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const S = require('../umbrel-store/gasket-companion/server.js');
const { state, runRead, accountFromCookies, publicStatus } = S._test;
const url = (lat) => 'https://www.google.com/maps/search/gas+stations/@' + lat.toFixed(5) + ',-92.29000,13z?hl=en';
const now = Date.UTC(2026, 11, 21);
const sid = (value, expires) => ({ name: 'SID', value, expires });

// cookies: none, only expired, live
accountFromCookies([], now);
assert.deepEqual([state.signedIn, state.signInReason], [false, 'no-session']);
accountFromCookies([sid('old', now / 1000 - 60), { name: 'NID', value: 'x', expires: -1 }], now);
assert.deepEqual([state.signedIn, state.signInReason], [false, 'expired']);
accountFromCookies([sid('a1', now / 1000 + 86400)], now);
assert.deepEqual([state.signedIn, state.signInReason], [true, null]);
accountFromCookies([sid('a1', -1)], now);
assert.equal(state.signedIn, true, 'a session cookie (no expiry) counts');

// pages: Maps signed out (Sign in link), signed in (account button), or Google's sign-in page
let mode = 'in', landOn = null;
function fakePage(id) {
  let at = 'about:blank';
  return {
    id, isClosed: () => false, close: async () => {}, bringToFront: async () => {}, reload: async () => {},
    goto: async (u) => { at = landOn && u !== 'about:blank' ? landOn : u; },
    evaluate: async (fn, args) => args === undefined ? undefined : JSON.stringify({ stores: [{ id: 's1', name: 'Station' }], error: null, detail: { commandReusable: true } }),
    $: async (sel) => (mode === 'out' && /ServiceLogin/.test(sel)) || (mode === 'in' && /Google Account/.test(sel)) ? {} : null,
    url: () => at
  };
}
let pages = 0;
state.browser = { connected: true, newPage: async () => fakePage(++pages), cookies: async () => [sid('a1', now / 1000 + 86400)] };

(async () => {
  let r = await runRead('gasweb', { url: url(34.7), mode: 'discover', grade: 'diesel' });
  assert.equal(r.signedOut, undefined); assert.equal(r.stores.length, 1);

  mode = 'out';
  r = await runRead('gasweb', { url: url(34.8), mode: 'discover', grade: 'diesel' });
  assert.equal(r.signedOut, true, 'Maps shows Sign in: signed out');
  assert.equal(r.code, 'signed_out'); assert.deepEqual(r.stores, [], 'nothing read signed out is sent');
  assert.equal(state.signedIn, false);
  let st = publicStatus();
  assert.deepEqual([st.signedIn, st.signInReason], [false, 'signed-out']);
  // the same (stale) cookies don't make it signed in again
  accountFromCookies([sid('a1', now / 1000 + 86400)], now);
  assert.deepEqual([state.signedIn, state.signInReason], [false, 'signed-out']);
  // a new sign-in (the cookie changed) does
  accountFromCookies([sid('b2', now / 1000 + 86400)], now);
  assert.deepEqual([state.signedIn, state.signInReason], [true, null]);
  assert.equal(JSON.stringify(publicStatus()).includes('b2'), false, 'the cookie is never in the status');

  // a read that lands on Google's sign-in page
  mode = 'in'; landOn = 'https://accounts.google.com/v3/signin/identifier?continue=https%3A%2F%2Fwww.google.com%2Fmaps';
  r = await runRead('gasweb2', { url: url(34.9), grade: 'premium' });
  assert.equal(r.signedOut, true); assert.equal(r.detail.companionSignIn, 'sign-in-page');
  assert.equal(publicStatus().signInReason, 'sign-in-page');
  // Maps with the account button again clears it
  landOn = null;
  r = await runRead('gasweb2', { url: url(35), grade: 'premium' });
  assert.equal(r.signedOut, undefined); assert.equal(state.signedIn, true);

  // /v1/status reads the sign-in fresh, not the 15 s poll
  const src = fs.readFileSync('umbrel-store/gasket-companion/server.js', 'utf8');
  assert.match(src, /route === 'v1-status'\) \{\s*\n?\s*await Promise\.race\(\[refreshAccount\(\)/);
  // the phone: the check banner and notification say it's a sign-in; Done hides the banner (clears the notification)
  const app = fs.readFileSync('assets/web/app.js', 'utf8'), tn = fs.readFileSync('assets/web/tripnotifications.js', 'utf8');
  assert.match(app, /function showSiteCheck\(key,label,home,why\)/);
  assert.match(app, /Your home companion is signed out of Google/);
  assert.match(app, /title:'Home companion signed out'/);
  assert.match(tn, /title:d\.title\|\|'Website check needed',text:d\.text\|\|/);
  console.log('Companion signed-out detection passed');
})().catch((e) => { console.error(e); process.exit(1); });
