'use strict';

const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');

const DATA = process.env.GASKET_DATA || '/data';
const PROFILE = path.join(DATA, 'profile');
const TOKEN_FILE = path.join(DATA, 'token');
const READERS = path.join(__dirname, 'readers');
const UI = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const PORT = Number(process.env.PORT || 3000);
const GRADES = new Set(['regular', 'midgrade', 'premium', 'diesel']);
const METHODS = new Set(['commands100', 'commands20', 'scroll']);

const state = {
  browserUp: false,
  signedIn: false,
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

function cleanArgs(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Missing read' };
  if (!allowedGasUrl(input.url)) return { error: 'That Maps search is not one Gasket reads' };
  const grade = input.grade == null || input.grade === '' ? 'regular' : String(input.grade);
  if (!GRADES.has(grade)) return { error: 'Unsupported fuel grade' };
  const mode = input.mode == null || input.mode === '' ? undefined : String(input.mode);
  if (mode && mode !== 'discover') return { error: 'Unsupported read' };
  const args = { url: String(input.url), grade };
  if (mode) args.mode = mode;
  if (input.searchMethod != null && input.searchMethod !== '') {
    const method = String(input.searchMethod);
    if (!METHODS.has(method)) return { error: 'Unsupported search method' };
    args.searchMethod = method;
  }
  if (input.area && typeof input.area === 'object') {
    const lat = Number(input.area.lat), lng = Number(input.area.lng), radius = Number(input.area.radius);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(radius) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180 && radius > 0 && radius <= 15) {
      args.area = { lat, lng, radius };
    }
  }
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
  if (pathOnly.includes('/browser/')) return 'browser';
  if (method === 'OPTIONS' && (pathOnly.endsWith('/v1/read') || pathOnly.endsWith('/v1/status'))) return 'preflight';
  if (method === 'POST' && pathOnly.endsWith('/v1/read')) return 'read';
  if (method === 'GET' && pathOnly.endsWith('/v1/status')) return 'v1-status';
  if (method === 'GET' && pathOnly.endsWith('/local/status')) return 'local-status';
  if (method === 'POST' && pathOnly.endsWith('/local/sign-out')) return 'sign-out';
  if (method === 'POST' && pathOnly.endsWith('/local/rotate-token')) return 'rotate';
  if (method === 'GET' && pathOnly.endsWith('/favicon.ico')) return 'icon';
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
  if (!pathname.includes('/browser/')) { socket.destroy(); return; }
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
    state.signedIn = cookies.some((c) => c.name === 'SAPISID' || c.name === 'SID');
    state.emails = state.signedIn ? readEmails() : [];
    state.browserUp = true;
  } catch (e) {
    state.browserUp = false;
    state.signedIn = false;
  }
}

function readerSource(mode) {
  const gas = fs.readFileSync(path.join(READERS, 'gasweb_worker.js'), 'utf8');
  const lines = [
    'var module = undefined;',
    'window.__gasketOut = null;',
    'window.GasketSite = { result: function (_id, json) { window.__gasketOut = json; } };',
    'window.__gasketLeanResources = false;'
  ];
  if (mode !== 'discover') {
    lines.push(fs.readFileSync(path.join(READERS, 'pricing.js'), 'utf8').replace(/\)\(this\);\s*$/, ')(window);'));
    lines.push(fs.readFileSync(path.join(READERS, 'keylessgas.js'), 'utf8'));
  }
  lines.push('return (' + gas + ')(1, args).then(function () { return window.__gasketOut; });');
  return lines.join('\n');
}

async function runRead(args) {
  const browser = await connectBrowser();
  if (state.checkPage) {
    await state.checkPage.close().catch(() => {});
    state.checkPage = null;
  }
  const page = await browser.newPage();
  try {
    await page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.bringToFront();
    const runner = new Function('args', readerSource(args.mode));
    const timeout = args.mode === 'discover' ? 200000 : 45000;
    const json = await Promise.race([
      page.evaluate(runner, args),
      new Promise((_resolve, reject) => setTimeout(() => reject(Object.assign(new Error('Site lookup timed out'), { code: 'timeout' })), timeout))
    ]);
    let result;
    try { result = JSON.parse(json); } catch (e) { result = { stores: [], error: 'Google gas results could not be read', code: 'unreadable' }; }
    if (!result || typeof result !== 'object') result = { stores: [], error: 'Google gas results could not be read', code: 'unreadable' };
    if (result.blocked) {
      state.needsCheck = true;
      state.checkPage = page;
      await page.bringToFront().catch(() => {});
    } else {
      state.needsCheck = false;
      await page.close().catch(() => {});
    }
    return result;
  } catch (e) {
    await page.close().catch(() => {});
    const blocked = !!(e && e.blocked);
    if (blocked) state.needsCheck = true;
    return { stores: [], blocked, error: e && e.message ? e.message : 'Page reader failed', code: blocked ? 'blocked' : (e && e.code) || 'reader' };
  }
}

let chain = Promise.resolve();
function enqueue(job) {
  state.waiting += 1;
  const run = chain.then(job, job);
  chain = run.then(() => { state.waiting = Math.max(0, state.waiting - 1); }, () => { state.waiting = Math.max(0, state.waiting - 1); });
  return run;
}

function publicStatus() {
  return { signedIn: state.signedIn, emails: state.emails, needsCheck: state.needsCheck, browser: state.browserUp, waiting: state.waiting };
}

function createServer(token) {
  const server = http.createServer(async (req, res) => {
    const route = matchRoute(req.url, req.method);
    try {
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
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(UI);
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
        await enqueue(async () => {
          await stopChrome();
          fs.rmSync(PROFILE, { recursive: true, force: true });
          state.signedIn = false;
          state.emails = [];
          state.needsCheck = false;
          state.checkPage = null;
          state.chromeHold = false;
          startChrome();
        });
        sendJson(res, 200, { ok: true });
        return;
      }
      if (route === 'v1-status' || route === 'read') {
        if (!bearer(req, token)) { sendJson(res, 401, { error: 'Home companion refused the token', code: 'auth' }, true); return; }
        if (route === 'v1-status') { sendJson(res, 200, publicStatus(), true); return; }
        const text = await readBody(req, 512 * 1024);
        let payload;
        try { payload = JSON.parse(text); } catch (e) { sendJson(res, 400, { error: 'Unreadable request', code: 'reader' }, true); return; }
        if (!gasKey(payload && payload.key)) { sendJson(res, 400, { stores: [], error: 'This companion reads Maps fuel prices only', code: 'reader' }, true); return; }
        const cleaned = cleanArgs(payload.args);
        if (cleaned.error) { sendJson(res, 400, { stores: [], error: cleaned.error, code: 'reader' }, true); return; }
        const result = await enqueue(() => runRead(cleaned.args));
        sendJson(res, 200, result, true);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    } catch (e) {
      if (!res.headersSent) sendJson(res, e.status || 500, { error: 'Companion failed', code: 'reader' }, route === 'read' || route === 'v1-status');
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
  const server = createServer(token);
  server.listen(PORT, '0.0.0.0');
}

module.exports = { allowedGasUrl, cleanArgs, gasKey, matchRoute, tokenEquals, browserRest, readerSource, createServer };

if (require.main === module) main();
