/* Home companion: the phone asks the owner's Umbrel to read Maps prices.
 * The Google session stays on that machine. This file never stores a Google password. */
(function (root) {
  'use strict';
  var GRADES = { regular: 1, midgrade: 1, premium: 1, diesel: 1 };

  function gasKey(key) { return /^gasweb(?:[2-9]|[1-4][0-9]|50)?$/.test(String(key || '')); }

  /** A Tailscale MagicDNS name: plain http is allowed there (0.0.579), since Tailscale encrypts the
   * connection. Only names: Android lets the app send http per host name (res/xml/network_security_config.xml). */
  function tailnetName(host) { return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/i.test(String(host || '')); }

  /** A Tailscale address (100.64.0.0/10): the phone can only use http there through its ts.net name. */
  function tailnetIp(host) {
    var m = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(String(host || ''));
    return !!m && +m[1] >= 64 && +m[1] <= 127;
  }

  function configured(S) {
    if (!S) return false;
    var token = String(S.companionToken || '').trim();
    if (token.length < 16) return false;
    try {
      var u = new URL(String(S.companionUrl || '').trim());
      if (u.username || u.password) return false;
      return u.protocol === 'https:' || (u.protocol === 'http:' && tailnetName(u.hostname));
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

  var lastDiag = 0;
  /** Log why reads fail, at most once a minute (the read error itself can't say). */
  function diagnose(settings) {
    var now = Date.now();
    if (now - lastDiag < 60000) return;
    lastDiag = now;
    probe(settings).then(function (p) {
      if (root.FLog) root.FLog.warn('companion', 'Home companion check', { step: p.step, host: p.host || null, httpStatus: p.httpStatus || null, message: p.message });
    }).catch(function () {});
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
    }).then(function (r) { clearTimeout(timer); if (r && r.code === 'network') diagnose(settings); return r; });
  }

  function fetchWithin(url, opts, ms) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    if (ctrl) opts.signal = ctrl.signal;
    return fetch(url, opts).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  /** Why the companion can't be used (0.0.578). A browser hides the cause of a failed request, so
   * two requests tell it apart: a plain request to the address (no token, no preflight) succeeds when
   * the host answers with a certificate the phone trusts; the real /v1/status request then shows
   * whether the companion itself let the phone in. */
  function probe(settings) {
    if (!configured(settings)) {
      var h = ''; try { var tu = new URL(String(settings && settings.companionUrl || '').trim()); h = tu.protocol === 'http:' && tailnetIp(tu.hostname) ? tu.hostname : ''; } catch (e) {}
      return Promise.resolve({ ok: false, step: 'setup', message: h
        ? 'Plain http works only with the Umbrel\u2019s Tailscale name, not its address ' + h + '. Use http://<umbrel-name>.<your-tailnet>.ts.net:8421 (Tailscale admin console \u2192 Machines shows the name; MagicDNS must be on).'
        : 'Home companion is not set up: the address must start with https:// (or http:// with a Tailscale .ts.net name) and the token must be pasted.' });
    }
    var base = new URL(String(settings.companionUrl).trim()), host = base.host;
    base.pathname = '/'; base.search = ''; base.hash = '';
    var status = endpoint(settings).replace(/\/v1\/read$/, '/v1/status');
    return fetchWithin(base.href, { mode: 'no-cors', credentials: 'omit', cache: 'no-store' }, 15000).then(function () {
      return fetchWithin(status, { headers: { 'Authorization': 'Bearer ' + String(settings.companionToken).trim() }, credentials: 'omit', cache: 'no-store' }, 15000).then(function (res) {
        if (res.status === 401) return { ok: false, step: 'auth', host: host, message: 'The companion answered but refused the token. Copy the token from the companion page again.' };
        return res.json().catch(function () { return null; }).then(function (b) {
          if (res.ok && b && typeof b === 'object') return { ok: true, step: 'ok', host: host, status: b, message: 'Connected to the home companion' + (b.signedIn === false ? ', but it is not signed in to Google yet.' : '.') };
          return { ok: false, step: 'proxy', host: host, httpStatus: res.status, message: 'Reached ' + host + ', but it answered /v1/status with HTTP ' + res.status + ' instead of the companion. Check the address is the companion app itself (not the Umbrel dashboard).' };
        });
      }, function (e) {
        if (e && e.name === 'AbortError') return { ok: false, step: 'timeout', host: host, message: host + ' did not answer /v1/status within 15 s.' };
        return { ok: false, step: 'blocked', host: host, message: 'Reached ' + host + ', but /v1/status was blocked before the companion answered. Usually a login page or proxy in front of the app (Umbrel login, Tailscale Funnel/Serve to the wrong port).' };
      });
    }, function (e) {
      if (e && e.name === 'AbortError') return { ok: false, step: 'timeout', host: host, message: host + ' did not answer within 15 s. Is the phone on a network that can reach it (home Wi-Fi or Tailscale on)?' };
      return { ok: false, step: 'unreachable', host: host, message: 'Could not open a secure connection to ' + host + '. Either the name does not resolve from this phone, nothing answers https there, or its certificate is not trusted. Umbrel\u2019s own port is http only: over Tailscale use http://<umbrel-name>.<your-tailnet>.ts.net:8421, or an https address with a real certificate.' };
    });
  }

  /** The companion's own page (0.0.586): its browser shows Google's check when one comes up. */
  function pageUrl(settings) {
    if (!configured(settings)) return null;
    var u = new URL(String(settings.companionUrl).trim());
    u.pathname = u.pathname.replace(/\/+$/, '') + '/';
    u.search = ''; u.hash = '';
    return u.href;
  }

  var api = { pageUrl: pageUrl, tailnetName: tailnetName, tailnetIp: tailnetIp, configured: configured, gasKey: gasKey, allowedGasUrl: allowedGasUrl, read: read, probe: probe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Companion = api;
})(typeof window !== 'undefined' ? window : globalThis);
