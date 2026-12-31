'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const valhalla = require('./valhalla');
const keyStore = require('./keys');

const DATA = process.env.GASKET_DATA || '/data';
const PROFILE = path.join(DATA, 'profile');
const TOKEN_FILE = path.join(DATA, 'token');
const KEYS_FILE = path.join(DATA, 'keys.json');
const READERS = path.join(__dirname, 'readers');
const UI = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const KEYS_UI = fs.readFileSync(path.join(__dirname, 'public', 'keys.html'));
const PORT = Number(process.env.PORT || 3000);
const GRADES = new Set(['regular', 'midgrade', 'premium', 'diesel']);
const METHODS = new Set(['commands100', 'commands20', 'scroll']);

const state = {
  browserUp: false,
  signedIn: false,
  // why the account isn't usable (0.1.20): 'no-session' (no Google sign-in cookie), 'expired' (only expired ones),
  // 'signed-out' (Maps showed its Sign in button), 'sign-in-page' (a read landed on Google's sign-in page)
  signInReason: null,
  // set by reads; cleared when a read shows the account again or the sign-in cookie changes (a new sign-in)
  mapsSignedOut: null,
  sid: null,
  emails: [],
  needsCheck: false,
  waiting: 0,
  checkPage: null,
  chrome: null,
  browser: null,
  chromeHold: false
};

function allowedGasUrl(raw) {
  let u;
  try { u = new URL(String(raw || '')); } catch (e) { return false; }
  if (u.protocol !== 'https:' || u.hostname !== 'www.google.com' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const m = /^\/maps\/search\/gas\+stations\/@(-?\d{1,2}\.\d{1,8}),(-?\d{1,3}\.\d{1,8}),(\d{1,2})z$/.exec(u.pathname);
  if (!m) return false;
  const lat = +m[1], lng = +m[2], zoom = +m[3];
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180 || zoom < 1 || zoom > 21) return false;
  for (const key of u.searchParams.keys()) if (key !== 'hl') return false;
  const hl = u.searchParams.get('hl');
  return !hl || hl === 'en';
}

function clip(value, max) {
  const s = String(value == null ? '' : value);
  return s.length > max ? s.slice(0, max) : s;
}

function cleanArea(input) {
  if (!input || typeof input !== 'object') return null;
  const lat = Number(input.lat), lng = Number(input.lng), radius = Number(input.radius);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(radius) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180 && radius > 0 && radius <= 15) return { lat, lng, radius };
  return null;
}

function cleanArgs(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Missing read' };
  if (!allowedGasUrl(input.url)) return { error: 'That Maps search is not one Gasket reads' };
  const grade = input.grade == null || input.grade === '' ? 'regular' : String(input.grade);
  if (!GRADES.has(grade)) return { error: 'Unsupported fuel grade' };
  const mode = input.mode == null || input.mode === '' ? undefined : String(input.mode);
  if (mode && mode !== 'discover' && mode !== 'diagnose') return { error: 'Unsupported read' };
  const args = { url: String(input.url), grade };
  if (mode) args.mode = mode;
  if (mode === 'diagnose') {
    const clicks = Number(input.clicks);
    args.clicks = Number.isInteger(clicks) && clicks >= 0 && clicks <= 8 ? clicks : 3;
    args.raw = input.raw === true;
  }
  if (input.searchMethod != null && input.searchMethod !== '') {
    const method = String(input.searchMethod);
    if (!METHODS.has(method)) return { error: 'Unsupported search method' };
    args.searchMethod = method;
  }
  const area = cleanArea(input.area);
  if (area) args.area = area;
  // The phone's batch read: many discovery areas on one page (gasbatch_worker.js), any grade since 0.1.18.
  if (Array.isArray(input.areas)) {
    if (mode !== 'discover') return { error: 'Batch reads are discovery only' };
    const areas = input.areas.slice(0, 64).map((a) => (a && allowedGasUrl(a.url) && cleanArea(a.area) ? { url: String(a.url), area: cleanArea(a.area) } : null));
    if (!areas.length || areas.some((a) => !a)) return { error: 'That Maps search is not one Gasket reads' };
    args.areas = areas;
  }
  const concurrency = Number(input.concurrency);
  if (Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 16) args.concurrency = concurrency;
  const maxRate = Number(input.maxRate);
  if (Number.isFinite(maxRate) && maxRate > 0 && maxRate <= 20) args.maxRate = maxRate;
  const budgetMs = Number(input.budgetMs);
  if (Number.isFinite(budgetMs) && budgetMs >= 10000 && budgetMs <= 150000) args.budgetMs = budgetMs;
  if (Array.isArray(input.targets)) {
    args.targets = input.targets.slice(0, 1000).map((t) => {
      if (!t || typeof t !== 'object') return null;
      const row = {
        id: clip(t.id, 160),
        featureId: clip(t.featureId, 160),
        brand: clip(t.brand, 40),
        address: clip(t.address, 200)
      };
      const lat = Number(t.lat), lng = Number(t.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) { row.lat = lat; row.lng = lng; }
      return row;
    }).filter(Boolean);
  }
  return { args };
}

function gasKey(key) {
  return /^gasweb(?:[2-9]|[1-4][0-9]|50)?$/.test(String(key || ''));
}

function matchRoute(pathname, method) {
  const pathOnly = String(pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  // Umbrel 1.x lets the phone's paths past its login with everything below them (/v1/read/local/status, /v1/read/browser/…),
  // so nothing with /v1 in it may ever lead to the page, its own requests or the sign-in browser (0.1.23).
  const v1 = /\/v1(?:\/(.*))?$/i.exec(pathOnly);
  if (v1) {
    // truck routes (0.1.21): exact paths, never the page or anything else of Valhalla's
    if (/^\/v1\/valhalla(\/|$)/.test(pathOnly)) return method === 'OPTIONS' ? 'preflight' : valhalla.action(pathname, method) ? 'valhalla' : null;
    const what = v1[1];
    if (method === 'OPTIONS' && (what === 'read' || what === 'status')) return 'preflight';
    if (method === 'POST' && what === 'read') return 'read';
    if (method === 'GET' && what === 'status') return 'v1-status';
    if (method === 'GET' && what === 'keys') return 'v1-keys'; // no preflight: no web page may ask for keys
    return null;
  }
  if (pathOnly.includes('/browser/')) return 'browser';
  if (method === 'GET' && pathOnly.endsWith('/local/status')) return 'local-status';
  if (method === 'POST' && pathOnly.endsWith('/local/sign-out')) return 'sign-out';
  if (method === 'POST' && pathOnly.endsWith('/local/rotate-token')) return 'rotate';
  if (pathOnly.endsWith('/local/keys')) return method === 'GET' ? 'local-keys' : method === 'POST' ? 'save-keys' : null;
  if (method === 'GET' && pathOnly.endsWith('/favicon.ico')) return 'icon';
  if (method === 'GET' && pathOnly.endsWith('/keys')) return 'keys-ui';
  if (method === 'GET') return 'ui';
  return null;
}

function tokenEquals(presented, expected) {
  const a = Buffer.from(String(presented || ''));
  const b = Buffer.from(String(expected || ''));
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

function bearer(req, token) {
  const header = String(req.headers.authorization || '');
  const match = /^Bearer\s+(\S+)\s*$/.exec(header);
  return !!(match && tokenEquals(match[1], token));
}

function loadToken() {
  if (process.env.GASKET_TOKEN) return process.env.GASKET_TOKEN;
  try {
    const existing = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (existing.length >= 16) return existing;
  } catch (e) { /* first start */ }
  const created = crypto.randomBytes(32).toString('base64url');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(TOKEN_FILE, created + '\n', { mode: 0o600 });
  try { fs.chmodSync(TOKEN_FILE, 0o600); } catch (e) { /* volume may ignore chmod */ }
  return created;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request is too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function sendJson(res, status, body, cors) {
  const payload = Buffer.from(JSON.stringify(body));
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': payload.length,
    'Cache-Control': 'no-store'
  };
  if (cors) {
    headers['Access-Control-Allow-Origin'] = '*';
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
  }
  res.writeHead(status, headers);
  res.end(payload);
}

function browserRest(urlPath) {
  const i = urlPath.indexOf('/browser/');
  if (i < 0) return '/';
  const rest = urlPath.slice(i + '/browser'.length);
  return rest.startsWith('/') ? rest : '/' + rest;
}

function proxyHttp(req, res) {
  const u = new URL(req.url, 'http://companion.local');
  const upstreamPath = browserRest(u.pathname) + u.search;
  const headers = Object.assign({}, req.headers, { host: '127.0.0.1:6080' });
  const proxied = http.request({ host: '127.0.0.1', port: 6080, method: req.method, path: upstreamPath, headers }, (up) => {
    res.writeHead(up.statusCode || 502, up.headers);
    up.pipe(res);
  });
  proxied.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('The sign-in browser is not ready.');
  });
  req.pipe(proxied);
}

function proxyUpgrade(req, socket, head) {
  let pathname = '/';
  try { pathname = new URL(req.url, 'http://companion.local').pathname; } catch (e) { socket.destroy(); return; }
  if (matchRoute(req.url, 'GET') !== 'browser') { socket.destroy(); return; }
  const u = new URL(req.url, 'http://companion.local');
  const upstream = net.connect(6080, '127.0.0.1', () => {
    const lines = [`${req.method} ${browserRest(u.pathname)}${u.search} HTTP/1.1`];
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) value.forEach((item) => lines.push(`${name}: ${item}`));
      else if (value != null) lines.push(`${name}: ${value}`);
    }
    upstream.write(lines.join('\r\n') + '\r\n\r\n');
    if (head && head.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  const drop = () => { socket.destroy(); upstream.destroy(); };
  upstream.on('error', drop);
  socket.on('error', drop);
}

function readEmails() {
  try {
    const prefs = JSON.parse(fs.readFileSync(path.join(PROFILE, 'Default', 'Preferences'), 'utf8'));
    const accounts = Array.isArray(prefs.account_info) ? prefs.account_info : [];
    return accounts.map((a) => a && a.email).filter((email) => typeof email === 'string' && email.includes('@')).slice(0, 5);
  } catch (e) { return []; }
}

function chromeArgs() {
  return [
    '--user-data-dir=' + PROFILE,
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=9222',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-sandbox',
    // Readers work in background tabs side by side; keep their timers and rendering running like a visible tab.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--window-size=1280,900',
    'https://accounts.google.com/ServiceLogin?hl=en&continue=https%3A%2F%2Fwww.google.com%2Fmaps'
  ];
}

function startChrome() {
  if (state.chromeHold || state.chrome) return;
  fs.mkdirSync(PROFILE, { recursive: true });
  const child = spawn('chromium', chromeArgs(), { stdio: 'ignore', env: process.env });
  state.chrome = child;
  child.on('exit', () => {
    if (state.chrome === child) state.chrome = null;
    state.browserUp = false;
    state.browser = null;
    if (!state.chromeHold) setTimeout(startChrome, 1500);
  });
}

function stopChrome() {
  state.chromeHold = true;
  const child = state.chrome;
  if (state.browser) { state.browser.disconnect(); state.browser = null; }
  if (child) child.kill('SIGTERM');
  return new Promise((resolve) => {
    const done = () => resolve();
    if (!child || child.exitCode != null) { done(); return; }
    child.once('exit', done);
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} done(); }, 4000);
  });
}

async function connectBrowser() {
  if (state.browser && state.browser.connected) return state.browser;
  const puppeteer = require('puppeteer-core');
  state.browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222', defaultViewport: { width: 1280, height: 900 } });
  state.browserUp = true;
  return state.browser;
}

async function refreshAccount() {
  try {
    const browser = await connectBrowser();
    const cookies = await browser.cookies('https://www.google.com');
    accountFromCookies(cookies, Date.now());
    state.emails = state.signedIn ? readEmails() : [];
    state.browserUp = true;
  } catch (e) {
    state.browserUp = false;
    state.signedIn = false;
  }
}

// 0.1.20 (owner): the phone asks the owner to sign in again before a scan uses a signed-out companion. Signed in =
// an unexpired Google sign-in cookie, and no read has since seen Maps signed out. The cookie value stays in memory
// only, to notice a new sign-in; it is never logged or sent.
function accountFromCookies(cookies, now) {
  const auth = (cookies || []).filter((c) => c.name === 'SAPISID' || c.name === 'SID');
  const live = auth.filter((c) => !(c.expires > 0 && c.expires * 1000 <= now));
  const sid = live.length ? live.map((c) => c.name + '=' + c.value).sort().join(';') : null;
  if (sid !== state.sid) { state.sid = sid; state.mapsSignedOut = null; }
  state.signedIn = !!sid && !state.mapsSignedOut;
  state.signInReason = state.signedIn ? null : !auth.length ? 'no-session' : !live.length ? 'expired' : state.mapsSignedOut;
}
function markSignedOut(why) {
  state.mapsSignedOut = why;
  state.signedIn = false;
  state.signInReason = why;
}
function signedOutResult(why) {
  return { stores: [], cells: [], signedOut: true, code: 'signed_out', error: 'The home companion is signed out of Google', detail: { companionSignIn: why } };
}
const SIGNIN_URL = /^https:\/\/accounts\.google\.[^/]+\//;
function onSignInPage(page) {
  try { return !!page && !page.isClosed() && SIGNIN_URL.test(page.url()); } catch (e) { return false; }
}
// Maps' top bar: a Sign in link when signed out, the account button when signed in. Unknown (page not ready, no
// `$`) answers null and changes nothing.
async function mapsAccount(page) {
  if (!page || typeof page.$ !== 'function') return null;
  try {
    if (await page.$('a[aria-label^="Google Account"], button[aria-label^="Google Account"]')) return 'in';
    if (await page.$('a[href*="accounts.google.com/ServiceLogin"], a[href*="accounts.google.com/v3/signin"], a[href*="accounts.google.com/AccountChooser"]')) return 'out';
  } catch (e) {}
  return null;
}

function readerSource(mode, batch) {
  let gas = fs.readFileSync(path.join(READERS, 'gasweb_worker.js'), 'utf8');
  // Several areas on one page, exactly as the phone composes it (MainActivity siteRead).
  if (batch) gas = fs.readFileSync(path.join(READERS, 'gasbatch_worker.js'), 'utf8').replace('/*GASKET_ONE_AREA_READER*/', gas);
  const lines = [
    'var module = undefined;',
    'window.__gasketOut = null;',
    'window.GasketSite = { result: function (_id, json) { window.__gasketOut = json; }, progress: function () {} };',
    'window.__gasketLeanResources = false;'
  ];
  if (mode !== 'discover') {
    lines.push(fs.readFileSync(path.join(READERS, 'pricing.js'), 'utf8').replace(/\)\(this\);\s*$/, ')(window);'));
    lines.push(fs.readFileSync(path.join(READERS, 'keylessgas.js'), 'utf8'));
  }
  lines.push('return (' + gas + ')(1, args).then(function () { return window.__gasketOut; });');
  return lines.join('\n');
}

// Warm readers, like the phone's: one tab per reader key (gasweb … gasweb50), kept between reads.
// A tab that captured Maps' search command answers the next regular discovery without reloading;
// it is cleared every 16 reads (4 for batch pages) or after any other read, as the phone does.
function memAvailableBytes() {
  try {
    const m = /MemAvailable:\s+(\d+)\s+kB/.exec(fs.readFileSync('/proc/meminfo', 'utf8'));
    if (m) return Number(m[1]) * 1024;
  } catch (e) { /* not Linux */ }
  return os.freemem();
}

function maxTabs(env, available) {
  const fixed = Number(env);
  if (Number.isInteger(fixed) && fixed >= 1 && fixed <= 50) return fixed;
  // About 400 MB per Maps tab, three quarters of what is free when the app starts, 2 to 50 (the phone's cap).
  return Math.max(2, Math.min(50, Math.floor((available * 0.75) / (400 * 1024 * 1024))));
}

const MAX_TABS = maxTabs(process.env.GASKET_MAX_TABS, memAvailableBytes());
// A task (the phone's search) is over once no read has run for a minute (longer than the phone's 45 s wait when Google
// slows searches). Then every reader tab goes to about:blank and into `spare`, staying open; the next task takes tabs
// from there and opens new ones only when it needs more than are open.
const TASK_QUIET_MS = Math.max(10, Number(process.env.GASKET_TASK_QUIET_MS) || 60 * 1000);
const readers = new Map();
const slots = { active: 0, waiting: [] };
const spare = [];
const tabStats = { opened: 0, reused: 0, resets: 0 };
let resetTimer = null;

// Network watch (reports only; 0.1.13's automatic slowdown cut reads to 2 and cost far more than it saved). Every
// reader tab's downloads are counted (Chrome's own network events): download rate over the last 10 s, best rate seen,
// and when any tab last received data. Tabs ask that last one (window.__gasketNetQuietMs) so a command page's timeout
// counts only time when nothing was arriving. Slow command pages (over twice the fastest normal page and over 6 s) and
// timeouts are counted and labelled "bandwidth" when downloads were near the best rate (≥ 70%, ≥ 1 MB/s), else
// "slow answers" (Google or this machine, not the line).
function createNetWatch() {
  const w = { base: null, peak: 0, bytes: [], lastByteAt: -Infinity, slowPages: 0, timeouts: 0, last: null, lastPageMs: null };
  w.noteBytes = (n, now) => { if (n > 0) w.bytes.push([now, n]); };
  w.noteActivity = (now) => { w.lastByteAt = now; };
  w.quietMs = (now) => (Number.isFinite(w.lastByteAt) ? now - w.lastByteAt : 1e9);
  w.rate = (now) => {
    while (w.bytes.length && w.bytes[0][0] < now - 10000) w.bytes.shift();
    return w.bytes.reduce((sum, b) => sum + b[1], 0) / 10;
  };
  w.notePage = (pageMs, timedOut, now) => {
    const rate = w.rate(now);
    if (rate > w.peak) w.peak = rate;
    if (Number.isFinite(pageMs)) w.lastPageMs = Math.round(pageMs);
    if (!timedOut && pageMs >= 400) w.base = w.base == null ? pageMs : Math.min(pageMs, w.base * 1.01);
    const slow = timedOut || (w.base != null && pageMs > Math.max(w.base * 2, 6000));
    if (!slow) return null;
    const reason = rate >= 1024 * 1024 && rate >= 0.7 * w.peak ? 'bandwidth' : 'slow answers';
    w.slowPages += 1; if (timedOut) w.timeouts += 1;
    w.last = { reason, at: new Date(now).toISOString(), pageMs: Number.isFinite(pageMs) ? Math.round(pageMs) : null, timedOut, downMbps: mbps(rate), peakMbps: mbps(w.peak) };
    return reason;
  };
  w.summary = (now) => ({
    downMbps: mbps(w.rate(now)), peakMbps: mbps(w.peak), fastestPageMs: w.base == null ? null : Math.round(w.base),
    lastPageMs: w.lastPageMs, slowPages: w.slowPages, timeouts: w.timeouts, lastSlowPage: w.last
  });
  return w;
}
function mbps(bytesPerSecond) { return Math.round(bytesPerSecond * 8 / 1e5) / 10; }

const netWatch = createNetWatch();
const watched = new WeakSet();

async function watchBytes(page) {
  if (watched.has(page) || typeof page.createCDPSession !== 'function') return;
  watched.add(page);
  try { await page.exposeFunction('__gasketNetQuietMs', () => netWatch.quietMs(Date.now())); } catch (e) { /* best effort */ }
  try {
    const session = await page.createCDPSession();
    session.on('Network.dataReceived', () => netWatch.noteActivity(Date.now()));
    session.on('Network.loadingFinished', (e) => { netWatch.noteActivity(Date.now()); netWatch.noteBytes(Number(e.encodedDataLength) || 0, Date.now()); });
    await session.send('Network.enable');
  } catch (e) { /* counting is best effort */ }
}

// Command-page timings from a read (each cell of a batch), fed to the network watch.
function notePages(result) {
  const details = Array.isArray(result.cells) ? result.cells.map((c) => c && c.detail) : [result.detail];
  for (const d of details) {
    if (!d || typeof d !== 'object') continue;
    const timedOut = d.bulkTimeouts > 0 || /aborted/i.test(String(d.bulkFallback || ''));
    const pageMs = d.bulkPages > 0 ? Math.max(Number(d.bulkSlowestMs) || 0, (Number(d.bulkMs) || 0) / d.bulkPages) : NaN;
    if (!timedOut && !Number.isFinite(pageMs)) continue;
    netWatch.notePage(pageMs, timedOut, Date.now());
  }
}

function pump() {
  while (slots.waiting.length && slots.active < MAX_TABS) slots.waiting.shift()();
}

function takeSlot() {
  return new Promise((resolve) => {
    slots.waiting.push(() => { slots.active += 1; resolve(() => { slots.active -= 1; pump(); }); });
    pump();
  });
}

function readerFor(key) {
  let r = readers.get(key);
  if (!r) { r = { key, page: null, browser: null, ready: false, commandReady: false, completed: 0, chain: Promise.resolve(), lastUsed: 0, busy: false }; readers.set(key, r); }
  return r;
}

async function readerPage(r) {
  const browser = await connectBrowser();
  if (r.page && !r.page.isClosed() && r.browser === browser) return r.page;
  let page = null;
  while (spare.length && !page) {
    const s = spare.pop();
    if (s.browser === browser && !s.page.isClosed()) page = s.page;
  }
  if (page) tabStats.reused += 1;
  else { page = await browser.newPage(); tabStats.opened += 1; await watchBytes(page); }
  r.page = page;
  r.browser = browser;
  r.ready = false;
  r.commandReady = false;
  return r.page;
}

async function dropPage(r) {
  const page = r.page;
  r.page = null; r.ready = false; r.commandReady = false;
  if (page && page !== state.checkPage) await page.close().catch(() => {});
}

function openTabCount() {
  return Array.from(readers.values()).filter((r) => r.page).length + spare.length;
}

// Never more than MAX_TABS open: blank spares close first, then the longest-idle reader tabs.
async function trimTabs() {
  let count = openTabCount();
  while (count > MAX_TABS && spare.length) { await spare.shift().page.close().catch(() => {}); count -= 1; }
  const idle = Array.from(readers.values()).filter((r) => r.page && !r.busy).sort((a, b) => a.lastUsed - b.lastUsed);
  for (const r of idle) { if (count <= MAX_TABS) break; await dropPage(r); count -= 1; }
}

async function resetTabs() {
  if (slots.active > 0 || state.waiting > 0) return;
  // Unbind every tab first, so a read arriving meanwhile can't pick up a tab that is being cleared.
  const moving = [];
  for (const r of readers.values()) {
    if (!r.page || r.busy) continue;
    moving.push({ page: r.page, browser: r.browser });
    r.page = null; r.ready = false; r.commandReady = false; r.completed = 0;
  }
  for (const m of moving) {
    if (m.page.isClosed() || m.page === state.checkPage) continue;
    try { await m.page.goto('about:blank'); spare.push(m); } catch (e) { await m.page.close().catch(() => {}); }
  }
  tabStats.resets += 1;
  await trimTabs();
  // 0.1.17 (owner): with every reader tab blank, empty Chromium's HTTP cache, so the next task can't be answered with an
  // old Google answer. Only the cache: cookies (the Google sign-in) and the sign-in tab stay.
  if (slots.active === 0 && state.waiting === 0) await clearHttpCache(moving.length ? moving[0].page : null);
}

async function clearHttpCache(page) {
  let p = page && !page.isClosed() ? page : null;
  if (!p) { const s = spare.find((x) => !x.page.isClosed()); p = s ? s.page : null; }
  if (!p || typeof p.createCDPSession !== 'function') return false;
  try {
    const cdp = await p.createCDPSession();
    await cdp.send('Network.clearBrowserCache');
    await cdp.detach().catch(() => {});
    tabStats.cacheClears = (tabStats.cacheClears || 0) + 1;
    return true;
  } catch (e) { return false; }
}

function scheduleReset() {
  clearTimeout(resetTimer);
  resetTimer = setTimeout(() => { resetTimer = null; resetTabs().catch(() => {}); }, TASK_QUIET_MS);
  if (resetTimer.unref) resetTimer.unref();
}

function unreadable() {
  return { stores: [], error: 'Google gas results could not be read', code: 'unreadable' };
}

// 0.1.16: Google's bot check (/sorry/) or consent page. A page load or a read can end there; before, the batch reader
// answered "needs its first area" and the phone resent the same areas every ~2 s (owner's log, 2026-12-16).
const CHECK_URL = /^https:\/\/(?:www\.)?google\.[^/]+\/sorry\/|^https:\/\/consent\.google\./;
function onCheckPage(page) {
  try { return !!page && !page.isClosed() && CHECK_URL.test(page.url()); } catch (e) { return false; }
}
function checkResult(page) {
  let path = '';
  try { path = new URL(page.url()).pathname; } catch (e) {}
  return { stores: [], cells: [], blocked: true, code: 'blocked', error: 'Google needs a visible security or consent check', detail: { companionCheckPage: path } };
}
// 0.1.19 (owner): a read can be blocked while its tab still shows Maps (the reader saw the check in an answer, not a
// navigation), so the owner opening the sign-in browser saw nothing to do. Reload that tab: Google then shows its check.
async function revealCheck(page) {
  if (!page || onCheckPage(page)) return;
  try { await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }); } catch (e) {}
}
// A tab is ready for a reused command only while it is still on Google Maps.
function onMaps(page) {
  try { return !!page && !page.isClosed() && /^https:\/\/www\.google\.[^/]+\/maps\//.test(page.url()); } catch (e) { return false; }
}

async function attempt(r, args, navigate, deadline) {
  const page = await readerPage(r);
  if (navigate) {
    r.ready = false;
    await page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: Math.max(5000, Math.min(45000, deadline - Date.now())) });
    if (onCheckPage(page)) return checkResult(page);
    if (onSignInPage(page)) { markSignedOut('sign-in-page'); return signedOutResult('sign-in-page'); }
    r.ready = true;
  } else if (onCheckPage(page)) return checkResult(page);
  const runner = new Function('args', readerSource(args.mode, Array.isArray(args.areas)));
  let timer;
  try {
    const json = await Promise.race([
      page.evaluate(runner, args),
      new Promise((_resolve, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Site lookup timed out'), { code: 'timeout' })), Math.max(1000, deadline - Date.now())); })
    ]);
    let result;
    try { result = JSON.parse(json); } catch (e) { result = unreadable(); }
    if (!(result && typeof result === 'object')) result = unreadable();
    if (!result.blocked && onCheckPage(page)) return checkResult(page);
    if (!result.blocked && onSignInPage(page)) { markSignedOut('sign-in-page'); return signedOutResult('sign-in-page'); }
    if (!result.blocked) {
      const account = await mapsAccount(page);
      if (account === 'out') { markSignedOut('signed-out'); return signedOutResult('signed-out'); }
      if (account === 'in' && state.mapsSignedOut) { state.mapsSignedOut = null; state.signedIn = !!state.sid; state.signInReason = state.signedIn ? null : state.signInReason; }
    }
    return result;
  } catch (e) {
    // the read navigated to /sorry/ ("Execution context was destroyed"): that's the check, not a reader failure
    if (onCheckPage(page)) return checkResult(page);
    if (onSignInPage(page)) { markSignedOut('sign-in-page'); return signedOutResult('sign-in-page'); }
    throw e;
  } finally { clearTimeout(timer); }
}

async function readOn(r, args) {
  if (state.checkPage) {
    if (r.page === state.checkPage) r.page = null;
    await state.checkPage.close().catch(() => {});
    state.checkPage = null;
  }
  const discovery = args.mode === 'discover', batch = Array.isArray(args.areas);
  const deadline = Date.now() + (discovery ? 200000 : 45000);
  // Reuse for discovery by command (any grade since 0.1.15: signed-in command pages carry every grade; the reader
  // answers command_reload when they don't), on a tab that captured the command.
  const reuse = r.commandReady && r.ready && discovery && args.searchMethod !== 'scroll' && onMaps(r.page);
  const runArgs = reuse ? Object.assign({}, args, { reuseCommands: true }) : args;
  try {
    let result = await attempt(r, runArgs, !reuse, deadline);
    // A reused command lost its session, or a batch page is elsewhere: reload this read's own page once.
    if (!result.blocked && (reuse || batch) && result.code === 'command_reload') {
      r.commandReady = false;
      result = await attempt(r, runArgs, true, deadline);
    }
    if (!result.detail || typeof result.detail !== 'object') result.detail = {};
    if (result.signedOut) {
      r.commandReady = false; r.ready = false;
      await r.page.goto('about:blank').catch(() => {});
      return result;
    }
    notePages(result);
    result.detail.companionCommandReused = reuse;
    result.detail.companionTab = r.key;
    result.detail.companionNet = { downMbps: mbps(netWatch.rate(Date.now())), lastSlowPage: netWatch.last };
    if (result.blocked) {
      state.needsCheck = true;
      state.checkPage = r.page;
      r.page = null; r.ready = false; r.commandReady = false;
      await revealCheck(state.checkPage);
      if (state.checkPage && onCheckPage(state.checkPage) && result.detail) result.detail.companionCheckPage = checkResult(state.checkPage).detail.companionCheckPage;
      await state.checkPage.bringToFront().catch(() => {});
      return result;
    }
    state.needsCheck = false;
    r.completed += 1;
    const keep = !result.cancelled && result.error == null && !!result.detail.commandReusable;
    if (keep && r.completed % (batch ? 4 : 16) !== 0) {
      r.commandReady = true;
      await r.page.evaluate(() => performance.clearResourceTimings()).catch(() => {});
    } else {
      r.commandReady = false; r.ready = false;
      await r.page.goto('about:blank').catch(() => {});
    }
    return result;
  } catch (e) {
    if (onCheckPage(r.page)) {
      state.needsCheck = true; state.checkPage = r.page;
      r.page = null; r.ready = false; r.commandReady = false;
      await state.checkPage.bringToFront().catch(() => {});
      return checkResult(state.checkPage);
    }
    await dropPage(r);
    const blocked = !!(e && e.blocked);
    if (blocked) state.needsCheck = true;
    return { stores: [], blocked, error: e && e.message ? e.message : 'Page reader failed', code: blocked ? 'blocked' : (e && e.code) || 'reader' };
  }
}

// Reads on one reader key run in order (the phone also sends one at a time per key); keys run side by side up to MAX_TABS.
function runRead(key, args) {
  const r = readerFor(key);
  clearTimeout(resetTimer);
  resetTimer = null;
  state.waiting += 1;
  const job = async () => {
    const release = await takeSlot();
    r.busy = true;
    try { return await readOn(r, args); } finally {
      r.busy = false; r.lastUsed = Date.now(); release();
      trimTabs().catch(() => {});
      scheduleReset();
    }
  };
  const run = r.chain.then(job, job);
  r.chain = run.then(() => {}, () => {});
  return run.finally(() => { state.waiting = Math.max(0, state.waiting - 1); });
}

// Diagnostics: what Google's own Maps page received while it searched, and what a
// station's details panel shows. Read-only; it never retries past a check.
const DIAG_MAX_RESPONSES = 60;
const DIAG_RAW_MAX = 1500000;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

function redact(text) {
  return String(text == null ? '' : text).replace(EMAIL, '<email>');
}

function diagInteresting(raw) {
  let u;
  try { u = new URL(raw); } catch (e) { return null; }
  if (u.hostname !== 'www.google.com') return null;
  if (u.pathname === '/search' && u.searchParams.get('tbm') === 'map') return 'search';
  if (u.pathname.startsWith('/maps/preview/')) return 'preview';
  if (u.pathname.startsWith('/maps/rpc/')) return 'rpc';
  if (u.pathname === '/maps/search/' || u.pathname.startsWith('/maps/search/') || u.pathname.startsWith('/maps/place/')) return 'document';
  return null;
}

function diagSummary(kind, url, status, type, body) {
  const u = new URL(url);
  const pb = u.searchParams.get('pb') || '';
  const text = redact(body);
  const prices = [];
  const re = /.{0,80}\$\d{1,2}\.\d{2,3}.{0,80}/g;
  let m;
  while ((m = re.exec(text)) && prices.length < 40) prices.push(m[0]);
  const grades = [];
  const gre = /.{0,80}\b(Regular|Midgrade|Mid-grade|Premium|Diesel|Unleaded|E85)\b.{0,80}/g;
  while ((m = gre.exec(text)) && grades.length < 30) grades.push(m[0]);
  return {
    kind,
    path: u.pathname,
    params: Array.from(u.searchParams.keys()),
    q: u.searchParams.get('q') || undefined,
    pbHead: pb ? pb.slice(0, 300) : undefined,
    pbLength: pb.length || undefined,
    status,
    type,
    length: body.length,
    head: JSON.stringify(text.slice(0, 400)),
    prices,
    grades
  };
}

async function diagPage(page) {
  return page.evaluate(() => {
    const lines = (el) => (el ? el.innerText : '').split('\n').map((s) => s.trim()).filter(Boolean);
    const gradeish = /\$\d|regular|midgrade|mid-grade|premium|diesel|unleaded|gas prices|fuel/i;
    const feed = document.querySelector('[role="feed"]');
    const cards = feed ? Array.from(feed.querySelectorAll('[role="article"]')).slice(0, 20).map((c) => {
      const a = c.querySelector('a[href*="/maps/place/"]');
      return { name: a && a.getAttribute('aria-label'), lines: lines(c).filter((s) => gradeish.test(s)).slice(0, 12) };
    }) : [];
    const mains = Array.from(document.querySelectorAll('[role="main"]')).map((m) => ({ label: m.getAttribute('aria-label'), lines: lines(m).filter((s) => gradeish.test(s)).slice(0, 40) }));
    const controls = Array.from(document.querySelectorAll('button,[role="tab"],[role="option"],[role="menuitemradio"],[role="radio"]'))
      .filter((b) => b.getClientRects().length)
      .map((b) => ({ role: b.getAttribute('role') || b.tagName.toLowerCase(), label: (b.getAttribute('aria-label') || b.innerText || '').trim().slice(0, 80), popup: b.getAttribute('aria-haspopup') || undefined, pressed: b.getAttribute('aria-pressed') || b.getAttribute('aria-selected') || b.getAttribute('aria-checked') || undefined }))
      .filter((b) => gradeish.test(b.label))
      .slice(0, 40);
    const text = document.body ? document.body.innerText : '';
    return {
      href: location.href.replace(/[?&]authuser=\d+/, ''),
      title: document.title,
      limitedView: /limited view of Google Maps/i.test(text),
      blocked: /\/sorry\/|consent\.google/.test(location.href) || /unusual traffic|verify (?:that )?you are human|before you continue to Google|not a robot/i.test(text),
      feed: !!feed,
      cards,
      mains,
      controls
    };
  });
}

async function diagRefetch(page) {
  // The exact replay the reader does: the page's last gas search URL, fetched again.
  return page.evaluate(async () => {
    const entry = performance.getEntriesByType('resource').filter((r) => {
      try { const u = new URL(r.name); return u.pathname === '/search' && u.searchParams.get('tbm') === 'map'; } catch (e) { return false; }
    }).pop();
    if (!entry) return { found: false };
    const out = { found: true, entries: performance.getEntriesByType('resource').filter((r) => /tbm=map/.test(r.name)).length };
    const plain = new URL(entry.name);
    plain.searchParams.delete('sig');
    out.hadSig = plain.href !== entry.name;
    for (const [label, url, cache] of [['force-cache', entry.name, 'force-cache'], ['no-store', entry.name, 'no-store'], ['unsigned', plain.href, 'no-store']]) {
      try {
        const r = await fetch(url, { credentials: 'include', cache });
        const t = await r.text();
        out[label] = { status: r.status, type: r.headers.get('content-type'), redirected: r.redirected, length: t.length, head: JSON.stringify(t.slice(0, 300)), gradePrices: (t.match(/"\$\d{1,2}\.\d{2,3}",\d,\d+,"gallon"/g) || []).length };
      } catch (e) { out[label] = { error: String(e && e.message || e) }; }
    }
    return out;
  });
}

async function runDiagnose(args) {
  const started = Date.now();
  const browser = await connectBrowser();
  if (state.checkPage) {
    await state.checkPage.close().catch(() => {});
    state.checkPage = null;
  }
  const page = await browser.newPage();
  const responses = [];
  const raws = [];
  let phase = 'search';
  const pending = [];
  const onResponse = (res) => {
    const kind = diagInteresting(res.url());
    if (!kind || responses.length >= DIAG_MAX_RESPONSES) return;
    const at = phase;
    pending.push((async () => {
      let body = '';
      try { body = await res.text(); } catch (e) { body = ''; }
      const row = diagSummary(kind, res.url(), res.status(), res.headers()['content-type'] || '', body);
      row.phase = at;
      responses.push(row);
      if (args.raw && kind !== 'document' && raws.length < 8 && (row.prices.length || row.grades.length || kind === 'search')) {
        raws.push({ phase: at, kind, path: row.path, body: redact(body.slice(0, DIAG_RAW_MAX)), truncated: body.length > DIAG_RAW_MAX });
      }
    })());
  };
  page.on('response', onResponse);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const out = { diagnose: true, signedIn: state.signedIn, grade: args.grade, details: [] };
  try {
    await page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.bringToFront();
    await page.waitForSelector('[role="feed"]', { timeout: 20000 }).catch(() => {});
    await wait(3000);
    out.listing = await diagPage(page);
    if (out.listing.blocked) {
      state.needsCheck = true;
      state.checkPage = page;
      out.code = 'blocked';
      return out;
    }
    out.refetch = await diagRefetch(page);
    for (let i = 0; i < args.clicks; i++) {
      phase = 'detail' + i;
      const links = await page.$$('[role="feed"] a[href*="/maps/place/"]');
      if (!links[i]) break;
      const name = await links[i].evaluate((a) => a.getAttribute('aria-label'));
      await links[i].click();
      await page.waitForFunction((n) => Array.from(document.querySelectorAll('[role="main"]')).some((m) => m.getAttribute('aria-label') === n), { timeout: 12000 }, name).catch(() => {});
      await wait(2500);
      const view = await diagPage(page);
      out.details.push({ name, mains: view.mains, controls: view.controls, blocked: view.blocked });
      if (view.blocked) { out.code = 'blocked'; break; }
      const back = await page.$('button[aria-label="Back"]');
      if (back) await back.click(); else await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.waitForSelector('[role="feed"] a[href*="/maps/place/"]', { timeout: 12000 }).catch(() => {});
      await wait(1200);
    }
    await Promise.race([Promise.all(pending), wait(5000)]);
    out.responses = responses;
    if (args.raw) out.raw = raws;
    out.elapsedMs = Date.now() - started;
    return out;
  } catch (e) {
    out.error = e && e.message ? e.message : 'Diagnose failed';
    out.responses = responses;
    return out;
  } finally {
    page.off('response', onResponse);
    if (state.checkPage !== page) await page.close().catch(() => {});
  }
}

// Diagnostics take a tab slot and run one at a time.
let diagChain = Promise.resolve();
function runDiagnoseQueued(args) {
  state.waiting += 1;
  const job = async () => { const release = await takeSlot(); try { return await runDiagnose(args); } finally { release(); } };
  const run = diagChain.then(job, job);
  diagChain = run.then(() => {}, () => {});
  return run.finally(() => { state.waiting = Math.max(0, state.waiting - 1); });
}

function publicStatus() {
  return {
    signedIn: state.signedIn, signInReason: state.signedIn ? null : state.signInReason, emails: state.emails, needsCheck: state.needsCheck, browser: state.browserUp, waiting: state.waiting,
    maxTabs: MAX_TABS, activeReads: slots.active, openTabs: openTabCount(), blankTabs: spare.length,
    tabsOpened: tabStats.opened, tabsReused: tabStats.reused, taskResets: tabStats.resets, cacheClears: tabStats.cacheClears || 0,
    net: netWatch.summary(Date.now())
  };
}

/** The page's own requests. Each app on the Umbrel is the same "site" to a browser, so only this page's own origin counts, and
 * a change needs a header another page can't send without being asked for permission first (which is never given). */
function fromPage(req, change) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && !(site === 'none' && !change)) return false;
  return !change || req.headers['x-gasket'] === '1';
}

const LOCAL = new Set(['ui', 'keys-ui', 'local-status', 'local-keys', 'save-keys', 'rotate', 'sign-out', 'browser']);
const CHANGES = new Set(['save-keys', 'rotate', 'sign-out']);
const PAGE_HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "frame-ancestors 'self'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

/** options.refuseSelf: nothing for a caller inside this container (the sign-in browser shows web pages; it has no business here). */
function createServer(token, options) {
  const refuseSelf = !!(options && options.refuseSelf), keys = keyStore.createKeys(options && options.keysFile || KEYS_FILE);
  const server = http.createServer(async (req, res) => {
    const route = matchRoute(req.url, req.method);
    try {
      if (refuseSelf && req.socket.remoteAddress === req.socket.localAddress) { sendJson(res, 403, { error: 'Not from here' }); return; }
      if (LOCAL.has(route) && route !== 'browser' && !fromPage(req, CHANGES.has(route)) && !(/^(ui|keys-ui)$/.test(route) && req.headers['sec-fetch-mode'] === 'navigate')) {
        sendJson(res, 403, { error: 'Only the companion\u2019s own page can do that. Reload it and try again.' }); return;
      }
      if (route === 'preflight') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Max-Age': '600',
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }
      if (route === 'browser') { proxyHttp(req, res); return; }
      if (route === 'icon') { res.writeHead(204); res.end(); return; }
      if (route === 'ui') {
        res.writeHead(200, PAGE_HEADERS);
        res.end(UI);
        return;
      }
      if (route === 'keys-ui') { res.writeHead(200, PAGE_HEADERS); res.end(KEYS_UI); return; }
      if (route === 'local-keys') { sendJson(res, 200, { keys: keys.list() }); return; }
      if (route === 'save-keys') {
        let b = null;
        try { b = JSON.parse(await readBody(req, keyStore.MAX_REQUEST)); } catch (e) { if (e.status) throw e; }
        if (!b || typeof b !== 'object') { sendJson(res, 400, { error: 'Unreadable request' }); return; }
        let bad = [], set = null, error = null;
        if (typeof b.remove === 'string') error = keys.remove(b.remove);
        else if (typeof b.lines === 'string') { const p = keyStore.parseLines(b.lines); bad = p.bad; set = p.set; }
        else if (typeof b.id === 'string' && typeof b.value === 'string') set = { [b.id]: b.value.trim() };
        else error = 'Unreadable request';
        if (set && Object.keys(set).length) error = keys.set(set);
        if (error) { sendJson(res, 400, { error }); return; }
        sendJson(res, 200, { ok: true, count: set ? Object.keys(set).length : 0, bad, keys: keys.list() });
        return;
      }
      if (route === 'v1-keys') {
        // the app asks natively, so a request that comes from any web page is refused, token or not
        if (req.headers.origin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'none')) { sendJson(res, 403, { error: 'Not for web pages', code: 'origin' }); return; }
        if (!bearer(req, token)) { sendJson(res, 401, { error: 'Home companion refused the token', code: 'auth' }); return; }
        sendJson(res, 200, keys.values());
        return;
      }
      if (route === 'local-status') { sendJson(res, 200, Object.assign({ token }, publicStatus())); return; }
      if (route === 'rotate') {
        const next = crypto.randomBytes(32).toString('base64url');
        fs.writeFileSync(TOKEN_FILE, next + '\n', { mode: 0o600 });
        token = next;
        sendJson(res, 200, { ok: true });
        return;
      }
      if (route === 'sign-out') {
        await (async () => {
          for (const r of readers.values()) await r.chain.catch(() => {});
          readers.clear();
          spare.length = 0;
          clearTimeout(resetTimer);
          await stopChrome();
          fs.rmSync(PROFILE, { recursive: true, force: true });
          state.signedIn = false;
          state.signInReason = 'no-session';
          state.mapsSignedOut = null;
          state.sid = null;
          state.emails = [];
          state.needsCheck = false;
          state.checkPage = null;
          state.chromeHold = false;
          startChrome();
        })();
        sendJson(res, 200, { ok: true });
        return;
      }
      if (route === 'valhalla') {
        if (!bearer(req, token)) { sendJson(res, 401, { error: 'Home companion refused the token', code: 'auth' }, true); return; }
        const what = valhalla.action(req.url, req.method);
        let body = null;
        if (what !== 'status') {
          if (Number(req.headers['content-length']) > valhalla.MAX_REQUEST) {
            res.setHeader('Connection', 'close');
            sendJson(res, 413, { error: 'That route request is too large.', code: 'too_large' }, true); return;
          }
          body = Buffer.from(await readBody(req, valhalla.MAX_REQUEST));
          let parsed = null;
          try { parsed = JSON.parse(body.toString('utf8')); } catch (e) { /* below */ }
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) { sendJson(res, 400, { error: 'Unreadable route request.', code: 'bad_request' }, true); return; }
        }
        const r = await valhalla.call(what, body, { client: res });
        if (res.destroyed) return;
        const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', Vary: 'Accept-Encoding' };
        // 0.1.22: road lookups are up to 1.8 MB and shrink about 30 times; away from home the phone waited minutes for them
        const out = await valhalla.pack(r.body, req.headers['accept-encoding']);
        if (res.destroyed) return;
        if (out.gzip) headers['Content-Encoding'] = 'gzip';
        headers['Content-Length'] = out.body.length;
        res.writeHead(r.status, headers);
        res.end(out.body); // Valhalla's own JSON, unchanged
        return;
      }
      if (route === 'v1-status' || route === 'read') {
        if (!bearer(req, token)) { sendJson(res, 401, { error: 'Home companion refused the token', code: 'auth' }, true); return; }
        // read the sign-in cookies fresh (not the 15 s poll): the phone asks right after the owner taps Done
        if (route === 'v1-status') {
          await Promise.race([refreshAccount(), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
          sendJson(res, 200, publicStatus(), true); return;
        }
        const text = await readBody(req, 512 * 1024);
        let payload;
        try { payload = JSON.parse(text); } catch (e) { sendJson(res, 400, { error: 'Unreadable request', code: 'reader' }, true); return; }
        if (!gasKey(payload && payload.key)) { sendJson(res, 400, { stores: [], error: 'This companion reads Maps fuel prices only', code: 'reader' }, true); return; }
        const cleaned = cleanArgs(payload.args);
        if (cleaned.error) { sendJson(res, 400, { stores: [], error: cleaned.error, code: 'reader' }, true); return; }
        const result = await (cleaned.args.mode === 'diagnose' ? runDiagnoseQueued(cleaned.args) : runRead(payload.key, cleaned.args));
        sendJson(res, 200, result, true);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (e) {
      if (!res.headersSent && /^(local-keys|save-keys|v1-keys)$/.test(route)) sendJson(res, e.status || 500, { error: e.status === 413 ? 'That is too much text' : 'The saved keys could not be read or written', code: 'keys' });
      else if (!res.headersSent) sendJson(res, e.status || 500, { error: 'Companion failed', code: 'reader' }, route === 'read' || route === 'v1-status' || route === 'valhalla');
    }
  });
  server.on('upgrade', proxyUpgrade);
  return server;
}

async function main() {
  fs.mkdirSync(DATA, { recursive: true });
  const token = loadToken();
  startChrome();
  setInterval(() => { refreshAccount().catch(() => {}); }, 15000);
  setTimeout(() => { refreshAccount().catch(() => {}); }, 4000);
  const server = createServer(token, { refuseSelf: true });
  server.listen(PORT, '0.0.0.0');
}

module.exports = { allowedGasUrl, cleanArgs, gasKey, matchRoute, tokenEquals, browserRest, readerSource, createServer, diagInteresting, diagSummary, redact, maxTabs, chromeArgs, createNetWatch,
  _test: { state, runRead, readers, slots, MAX_TABS, spare, tabStats, resetTabs, TASK_QUIET_MS, netWatch, pump, accountFromCookies, publicStatus } };

if (require.main === module) main();
