/* Home companion: the phone asks the owner's Umbrel to read Maps prices.
 * The Google session stays on that machine. This file never stores a Google password. */
(function (root) {
  'use strict';
  var GRADES = { regular: 1, midgrade: 1, premium: 1, diesel: 1 };

  function gasKey(key) { return /^gasweb(?:[2-9]|[1-4][0-9]|50)?$/.test(String(key || '')); }

  /** A Tailscale MagicDNS name: plain http is allowed there (0.0.579), since Tailscale encrypts the
   * connection. Only names: Android lets the app send http per host name (res/xml/network_security_config.xml). */
  function tailnetName(host) { return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$/i.test(String(host || '')); }

  /** A Tailscale address: IPv4 in 100.64.0.0/10 or IPv6 in fd7a:115c:a1e0::/48 (as URL.hostname gives it). Plain
   * http to one goes through the app's own client (Native.companionHttp), which sends it only while Tailscale's VPN
   * is the phone's network: 100.64.0.0/10 is also carrier-grade NAT space, so without the tunnel it's refused. */
  function tailnetIp(host) {
    var h = String(host || '');
    var m = /^100\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (m) return +m[1] >= 64 && +m[1] <= 127 && +m[2] <= 255 && +m[3] <= 255;
    return /^\[fd7a:115c:a1e0(:[0-9a-f]{0,4}){1,5}\]$/i.test(h);
  }

  /** http to a Tailscale IP: the WebView may not send it, the native client does (only through Tailscale). */
  function viaTailnetIp(raw) {
    try { var u = new URL(String(raw || '').trim()); return u.protocol === 'http:' && tailnetIp(u.hostname); } catch (e) { return false; }
  }
  var NOVPN = 'Turn on Tailscale to reach the companion at a 100.x address';

  function configured(S) {
    if (!S) return false;
    var token = String(S.companionToken || '').trim();
    if (token.length < 16) return false;
    try {
      var u = new URL(String(S.companionUrl || '').trim());
      if (u.username || u.password) return false;
      return u.protocol === 'https:' || (u.protocol === 'http:' && (tailnetName(u.hostname) || tailnetIp(u.hostname)));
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

  /** Where the native code fetches the owner's keys (ServerKeys.java). */
  function keysUrl(S) { return endpoint(S).replace(/\/v1\/read$/, '/v1/keys'); }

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

  var nativeSeq = 0, nativeWaiting = {};
  root.onCompanionHttp = function (id, res) { var f = nativeWaiting[id]; if (f) { delete nativeWaiting[id]; f(res || {}); } };
  /** A fetch-shaped request through Native.companionHttp. Rejects with code 'novpn' when Tailscale isn't on. */
  function nativeFetch(url, opts, ms) {
    var N = root.Native;
    if (!N || typeof N.companionHttp !== 'function') {
      var e0 = new Error('This version of the app can\u2019t reach a Tailscale address over http'); e0.code = 'native'; return Promise.reject(e0);
    }
    var auth = String(opts.headers && opts.headers.Authorization || '').replace(/^Bearer /, '');
    var id = ++nativeSeq, sig = opts.signal;
    return new Promise(function (resolve, reject) {
      function onAbort() { delete nativeWaiting[id]; try { N.companionHttpCancel(id); } catch (e) {} var a = new Error('Aborted'); a.name = 'AbortError'; reject(a); }
      if (sig) { if (sig.aborted) return onAbort(); sig.addEventListener('abort', onAbort); }
      nativeWaiting[id] = function (r) {
        if (sig) sig.removeEventListener('abort', onAbort);
        if (r.code === 'timeout') { var t = new Error(r.error || 'timeout'); t.name = 'AbortError'; return reject(t); }
        if (typeof r.status !== 'number') { var e = new TypeError(r.error || 'Home companion could not be reached'); e.code = r.code || 'network'; return reject(e); }
        var body = String(r.body || '');
        resolve({ status: r.status, ok: r.status >= 200 && r.status < 300, json: function () { return Promise.resolve().then(function () { return JSON.parse(body); }); } });
      };
      N.companionHttp(id, opts.method || 'GET', url, auth, opts.body == null ? '' : String(opts.body), ms || 30000);
    });
  }
  /** fetch() for https / ts.net, the native client for a Tailscale IP. */
  function send(url, opts, ms) { return viaTailnetIp(url) ? nativeFetch(url, opts, ms) : fetch(url, opts); }

  function read(settings, key, args, signal) {
    if (!configured(settings) || !gasKey(key)) return Promise.resolve({ error: 'Home companion is not set up', code: 'network' });
    if (!args || !allowedGasUrl(args.url)) return Promise.resolve({ error: 'That Maps search cannot be sent to the home companion', code: 'reader' });
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 205000);
    if (signal && ctrl) {
      if (signal.aborted) { clearTimeout(timer); return Promise.resolve({ cancelled: true }); }
      signal.addEventListener('abort', function () { ctrl.abort(); });
    }
    return send(endpoint(settings), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + String(settings.companionToken).trim() },
      body: JSON.stringify({ key: key, args: args }),
      credentials: 'omit',
      signal: ctrl ? ctrl.signal : undefined
    }, 210000).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (body) {
        if (res.status === 401) return { error: 'Home companion refused the token', code: 'auth' };
        if (!body || typeof body !== 'object') return { error: 'Home companion returned an unreadable answer', code: 'reader' };
        return body;
      });
    }).catch(function (e) {
      if (signal && signal.aborted) return { cancelled: true };
      if (e && e.name === 'AbortError') return { error: 'Home companion timed out', code: 'timeout' };
      if (e && e.code === 'novpn') return { error: NOVPN, code: 'network', novpn: true };
      return { error: 'Home companion could not be reached', code: 'network' };
    }).then(function (r) { clearTimeout(timer); if (r && r.code === 'network' && !r.novpn) diagnose(settings); return r; });
  }

  function fetchWithin(url, opts, ms) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    if (ctrl) opts.signal = ctrl.signal;
    return send(url, opts, ms).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  /** Truck routes from Valhalla on the Umbrel, through the companion. what = 'route' | 'trace_attributes' (body = Valhalla's
   * own request) | 'status'. Never rejects: {ok:true, status, data} or {ok:false, status, code, error, data}. code is
   * 'valhalla_error' for Valhalla's own errors (data.error_code), else see docs/VALHALLA_UMBREL.md. */
  function valhalla(settings, what, body, signal) {
    function no(code, error, status, data) { return { ok: false, status: status || 0, code: code, error: error, data: data || null }; }
    if (!/^(route|trace_attributes|status)$/.test(what)) return Promise.resolve(no('bad_request', 'Unknown truck route request'));
    if (!configured(settings)) return Promise.resolve(no('setup', 'Home companion is not set up'));
    if (signal && signal.aborted) return Promise.resolve(no('cancelled', 'Cancelled'));
    var status = what === 'status', ms = status ? 15000 : 75000;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var stop = function () { if (ctrl) ctrl.abort(); }, timer = setTimeout(stop, ms);
    if (signal) signal.addEventListener('abort', stop);
    var opts = { method: status ? 'GET' : 'POST', headers: { 'Authorization': 'Bearer ' + String(settings.companionToken).trim() }, credentials: 'omit', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined };
    if (!status) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body || {}); }
    return send(endpoint(settings).replace(/\/v1\/read$/, '/v1/valhalla/' + what), opts, ms).then(function (res) {
      return res.json().catch(function (e) { if (e && e.name === 'AbortError') throw e; return null; }).then(function (d) {
        var o = d && typeof d === 'object' ? d : null;
        if (res.status === 200 && o) return { ok: true, status: 200, data: o };
        if (o && o.error_code != null) return no('valhalla_error', String(o.error || 'No truck route was found'), res.status, o);
        if (o && typeof o.code === 'string') return no(o.code, String(o.error || 'Truck routes are not available'), res.status, o);
        if (!o && (res.status === 404 || res.status < 400)) return no('old_companion', 'Update Gasket Companion on your Umbrel to use truck routes', res.status);
        return no('network', 'Home companion returned an unreadable answer', res.status);
      });
    }).catch(function (e) {
      if (signal && signal.aborted) return no('cancelled', 'Cancelled');
      if (e && e.name === 'AbortError') return no('timeout', 'The truck route took too long');
      if (e && e.code === 'novpn') return no('novpn', NOVPN);
      return no('network', 'Home companion could not be reached');
    }).then(function (r) { clearTimeout(timer); if (signal) signal.removeEventListener('abort', stop); return r; });
  }

  /** Why the companion can't be used (0.0.578). A browser hides the cause of a failed request, so
   * two requests tell it apart: a plain request to the address (no token, no preflight) succeeds when
   * the host answers with a certificate the phone trusts; the real /v1/status request then shows
   * whether the companion itself let the phone in. */
  function probe(settings) {
    if (!configured(settings)) {
      var h = ''; try { var tu = new URL(String(settings && settings.companionUrl || '').trim()); h = tu.protocol === 'http:' ? tu.hostname : ''; } catch (e) {}
      return Promise.resolve({ ok: false, step: 'setup', message: h && /^(\d+\.){3}\d+$|^\[/.test(h)
        ? 'Plain http works only with a Tailscale address (100.64.x.x to 100.127.x.x) or Tailscale name, not ' + h + '. Use http://<tailscale-ip>:8421 or http://<umbrel-name>.<your-tailnet>.ts.net:8421 (Tailscale admin console \u2192 Machines shows both).'
        : 'Home companion is not set up: the address must start with https://, or http:// with a Tailscale IP (100.x) or .ts.net name, and the token must be pasted.' });
    }
    var base = new URL(String(settings.companionUrl).trim()), host = base.host, ip = viaTailnetIp(base.href);
    base.pathname = '/'; base.search = ''; base.hash = '';
    var status = endpoint(settings).replace(/\/v1\/read$/, '/v1/status');
    // a Tailscale IP: no no-cors step (the native client has no CORS); /v1/status alone tells it apart
    return (ip ? Promise.resolve() : fetchWithin(base.href, { mode: 'no-cors', credentials: 'omit', cache: 'no-store' }, 15000)).then(function () {
      return fetchWithin(status, { headers: { 'Authorization': 'Bearer ' + String(settings.companionToken).trim() }, credentials: 'omit', cache: 'no-store' }, 15000).then(function (res) {
        if (res.status === 401) return { ok: false, step: 'auth', host: host, message: 'The companion answered but refused the token. Copy the token from the companion page again.' };
        return res.json().catch(function () { return null; }).then(function (b) {
          if (res.ok && b && typeof b === 'object') return { ok: true, step: 'ok', host: host, status: b, message: 'Connected to the home companion' + (b.signedIn === false ? ', but it is not signed in to Google yet.' : '.') };
          return { ok: false, step: 'proxy', host: host, httpStatus: res.status, message: 'Reached ' + host + ', but it answered /v1/status with HTTP ' + res.status + ' instead of the companion. Check the address is the companion app itself (not the Umbrel dashboard).' };
        });
      }, function (e) {
        if (e && e.code === 'novpn') return { ok: false, step: 'vpn', host: host, message: NOVPN + ' (the app sends plain http there only inside Tailscale).' };
        if (e && e.code === 'native') return { ok: false, step: 'setup', host: host, message: e.message + '. Use http://<umbrel-name>.<your-tailnet>.ts.net:8421 instead.' };
        if (e && e.name === 'AbortError') return { ok: false, step: 'timeout', host: host, message: host + ' did not answer /v1/status within 15 s.' };
        if (ip) return { ok: false, step: 'unreachable', host: host, message: 'Tailscale is on, but nothing answered at ' + host + '. Check the address in the Tailscale app (Machines) and that the companion is running on port 8421.' };
        return { ok: false, step: 'blocked', host: host, message: 'Reached ' + host + ', but /v1/status was blocked before the companion answered. Usually a login page or proxy in front of the app (Umbrel login, Tailscale Funnel/Serve to the wrong port).' };
      });
    }, function (e) {
      if (e && e.name === 'AbortError') return { ok: false, step: 'timeout', host: host, message: host + ' did not answer within 15 s. Is the phone on a network that can reach it (home Wi-Fi or Tailscale on)?' };
      return { ok: false, step: 'unreachable', host: host, message: 'Could not open a secure connection to ' + host + '. Either the name does not resolve from this phone, nothing answers https there, or its certificate is not trusted. Umbrel\u2019s own port is http only: over Tailscale use http://<tailscale-ip>:8421 or http://<umbrel-name>.<your-tailnet>.ts.net:8421, or an https address with a real certificate.' };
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

  var api = { keysUrl: keysUrl, pageUrl: pageUrl, tailnetName: tailnetName, tailnetIp: tailnetIp, configured: configured, gasKey: gasKey, allowedGasUrl: allowedGasUrl, read: read, probe: probe, valhalla: valhalla };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Companion = api;
})(typeof window !== 'undefined' ? window : globalThis);
