/* Home companion: the phone asks the owner's Umbrel to read Maps prices.
 * The Google session stays on that machine. This file never stores a Google password. */
(function (root) {
  'use strict';
  var GRADES = { regular: 1, midgrade: 1, premium: 1, diesel: 1 };

  function gasKey(key) { return /^gasweb(?:[2-9]|[1-4][0-9]|50)?$/.test(String(key || '')); }

  function configured(S) {
    if (!S) return false;
    var token = String(S.companionToken || '').trim();
    if (token.length < 16) return false;
    try {
      var u = new URL(String(S.companionUrl || '').trim());
      return u.protocol === 'https:' && !u.username && !u.password;
    } catch (e) { return false; }
  }

  /** The same Maps search the phone already opens. Nothing else may be sent. */
  function allowedGasUrl(raw) {
    var u;
    try { u = new URL(String(raw || '')); } catch (e) { return false; }
    if (u.protocol !== 'https:' || u.hostname !== 'www.google.com' || u.username || u.password || (u.port && u.port !== '443')) return false;
    var m = /^\/maps\/search\/gas\+stations\/@(-?\d{1,2}\.\d{1,8}),(-?\d{1,3}\.\d{1,8}),(\d{1,2})z$/.exec(u.pathname);
    if (!m) return false;
    var lat = +m[1], lng = +m[2], zoom = +m[3];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180 || zoom < 1 || zoom > 21) return false;
    var extra = false;
    u.searchParams.forEach(function (_v, k) { if (k !== 'hl') extra = true; });
    if (extra) return false;
    var hl = u.searchParams.get('hl');
    return !hl || hl === 'en';
  }

  function endpoint(S) {
    var u = new URL(String(S.companionUrl).trim());
    var path = u.pathname.replace(/\/+$/, '');
    u.pathname = (path ? path : '') + '/v1/read';
    u.search = '';
    u.hash = '';
    return u.href;
  }

  function read(settings, key, args, signal) {
    if (!configured(settings) || !gasKey(key)) return Promise.resolve({ error: 'Home companion is not set up', code: 'network' });
    if (!args || !allowedGasUrl(args.url)) return Promise.resolve({ error: 'That Maps search cannot be sent to the home companion', code: 'reader' });
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 205000);
    if (signal && ctrl) {
      if (signal.aborted) { clearTimeout(timer); return Promise.resolve({ cancelled: true }); }
      signal.addEventListener('abort', function () { ctrl.abort(); });
    }
    return fetch(endpoint(settings), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + String(settings.companionToken).trim() },
      body: JSON.stringify({ key: key, args: args }),
      credentials: 'omit',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (body) {
        if (res.status === 401) return { error: 'Home companion refused the token', code: 'auth' };
        if (!body || typeof body !== 'object') return { error: 'Home companion returned an unreadable answer', code: 'reader' };
        return body;
      });
    }).catch(function (e) {
      if (signal && signal.aborted) return { cancelled: true };
      if (e && e.name === 'AbortError') return { error: 'Home companion timed out', code: 'timeout' };
      return { error: 'Home companion could not be reached', code: 'network' };
    }).then(function (r) { clearTimeout(timer); return r; });
  }

  var api = { configured: configured, gasKey: gasKey, allowedGasUrl: allowedGasUrl, read: read };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Companion = api;
})(typeof window !== 'undefined' ? window : globalThis);
