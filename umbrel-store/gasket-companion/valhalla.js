'use strict';
// Truck routes (0.1.21): passes the phone's /v1/valhalla requests to the Gasket Truck Routes app, whose container is on
// the same Umbrel network. That app has no login, so server.js checks the phone's token before calling this.
const http = require('http');
const zlib = require('zlib');

const MAX_REQUEST = 2 * 1024 * 1024;
const MAX_ANSWER = 8 * 1000 * 1000 + 1000;
const MISSING = 'Truck routes need the Gasket Truck Routes app. It isn\'t installed on your Umbrel, or isn\'t running.';
const STARTING = 'The truck route server is starting. Try again in a moment.';

/** 'route' | 'trace_attributes' | 'status', or null. Exact paths only; no query string. */
function action(url, method) {
  const m = /^\/v1\/valhalla\/(route|trace_attributes|status)$/.exec(String(url || ''));
  return m && method === (m[1] === 'status' ? 'GET' : 'POST') ? m[1] : null;
}

function call(what, body, options) {
  const o = Object.assign({ target: process.env.GASKET_VALHALLA_URL || 'http://gasket-valhalla_web_1:8002', timeoutMs: 70000 }, options);
  const fail = (status, code, error) => ({ status, body: Buffer.from(JSON.stringify({ error, code })) });
  return new Promise((resolve) => {
    const status = what === 'status', u = new URL(o.target);
    let done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    const req = http.request({ host: u.hostname, port: u.port, method: status ? 'GET' : 'POST', path: '/' + what, agent: false,
      headers: status ? {} : { 'Content-Type': 'application/json', 'Content-Length': body.length } }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > MAX_ANSWER) { finish(fail(502, 'answer_too_large', 'The truck route answer was too large.')); req.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', () => finish({ status: res.statusCode, body: Buffer.concat(chunks) }));
      res.on('error', () => finish(fail(503, 'valhalla_starting', STARTING)));
    });
    const timer = setTimeout(() => { finish(fail(504, 'valhalla_timeout', 'The truck route took too long to work out.')); req.destroy(); }, status ? 5000 : o.timeoutMs);
    req.on('error', (e) => {
      const gone = e.code === 'ENOTFOUND' || e.code === 'EAI_AGAIN';
      if (status) finish({ status: 200, body: Buffer.from(JSON.stringify({ state: gone ? 'not_installed' : 'starting', message: gone ? MISSING : STARTING, area: null, mapDate: null, elevation: false, valhalla: null, progress: null })) });
      else finish(gone ? fail(503, 'valhalla_not_installed', MISSING) : fail(503, 'valhalla_starting', STARTING));
    });
    if (o.client) o.client.on('close', () => { if (!done) { finish(fail(499, 'cancelled', 'Cancelled')); req.destroy(); } });
    req.end(status ? undefined : body);
  });
}

/** The answer gzipped when the phone takes that and it is worth it; as it was otherwise. */
function pack(body, accepts) {
  if (body.length < 2000 || !/(^|,)\s*gzip\s*(;\s*q=(1|0\.0*[1-9])[\d.]*\s*)?(,|$)/i.test(String(accepts || ''))) return Promise.resolve({ body, gzip: false });
  return new Promise((resolve) => zlib.gzip(body, { level: 5 }, (e, z) => resolve(e ? { body, gzip: false } : { body: z, gzip: true })));
}

module.exports = { action, call, pack, MAX_REQUEST };
