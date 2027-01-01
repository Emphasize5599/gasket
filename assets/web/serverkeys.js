/* API keys the owner keeps on the home companion (its Keys page). Native code fetches and keeps them encrypted; this page only
 * learns which ones are there. For the five keys that can also be typed in Settings, S.apiKey and the others read as before:
 * the typed key if there is one, else "@server:apiKey", which the native methods turn into the value. That marker is never
 * saved. Road closures ask StateKeys.has('txdot'); native code puts that key into the request. */
(function (root) {
  'use strict';
  var TYPED = ['apiKey', 'nrelKey', 'ocmKey', 'fuelKey', 'hereKey'], MARK = '@server:', DAY = 24 * 3600e3;
  var NAMES = {
    apiKey: 'Google Maps', nrelKey: 'DOE station finder', ocmKey: 'Open Charge Map', fuelKey: 'Fuel API', hereKey: 'HERE',
    txdot: 'Texas', cotrip: 'Colorado', ohgo: 'Ohio', vdot: 'Virginia', 'odot-or': 'Oregon', ncdot: 'North Carolina', nysdot: 'New York', idot: 'Illinois', iltollway: 'Illinois Tollway',
    paturnpike: 'Pennsylvania Turnpike', mdot: 'Michigan', massdot: 'Massachusetts', wydot: 'Wyoming', adot: 'Arizona', gdot: 'Georgia', udot: 'Utah', nvdot: 'Nevada', mtc511: 'San Francisco Bay Area', nps: 'National Park Service',
    evgoApiKey: 'EVgo', chargewayApiKey: 'Chargeway key', chargewayApiToken: 'Chargeway token', plugshareBasic: 'PlugShare'
  };
  var WHY = {
    setup: 'Enter the companion\u2019s address and token first.', auth: 'The companion refused the token. Copy it again from the companion\u2019s page.',
    old: 'This companion has no Keys page yet. Update Gasket Companion on your Umbrel.', novpn: 'Turn on Tailscale to reach the companion.',
    timeout: 'The companion did not answer in time.', network: 'The companion could not be reached.', server: 'The companion could not read its saved keys.', store: 'This phone could not save the keys.'
  };
  var S = null, N = null, typed = {}, ids = [], at = 0, busy = null;

  function load() {
    var j = null; try { j = N && N.serverKeys ? JSON.parse(N.serverKeys()) : null; } catch (e) { }
    ids = j && Array.isArray(j.ids) ? j.ids : []; at = j && +j.at || 0;
  }
  function has(id) { return ids.indexOf(id) >= 0; }
  function clean(v) { v = v == null ? '' : String(v); return v.indexOf(MARK) === 0 ? '' : v; }
  function attach(settings, native) {
    S = settings; N = native; load();
    TYPED.forEach(function (id) {
      typed[id] = clean(S[id]);
      Object.defineProperty(S, id, { enumerable: true, configurable: true, get: function () { return typed[id].trim() ? typed[id] : has(id) ? MARK + id : typed[id]; }, set: function (v) { typed[id] = clean(v); } });
    });
    // what is saved, exported or reported holds typed keys only
    Object.defineProperty(S, 'toJSON', { enumerable: false, configurable: true, value: function () { var o = {}; for (var k in S) o[k] = TYPED.indexOf(k) >= 0 ? typed[k] : S[k]; return o; } });
  }
  function changed(before) {
    var now = ids.slice().sort().join();
    if (before !== now && root.dispatchEvent && root.Event) root.dispatchEvent(new root.Event('serverkeys'));
  }
  /** cfg: the address and token to use (Settings' unsaved fields), else the saved ones. → {ok, message} */
  function refresh(cfg) {
    if (busy) return busy;
    var C = root.Companion;
    if (!N || !N.serverKeysFetch || !root.__trip) return Promise.resolve({ ok: false, message: 'Only the Android app can fetch keys.' });
    if (!C || !C.configured(cfg || S)) return Promise.resolve({ ok: false, code: 'setup', message: WHY.setup });
    var before = ids.slice().sort().join();
    busy = root.__trip.call('serverKeysFetch', C.keysUrl(cfg || S), String((cfg || S).companionToken).trim()).then(function (r) {
      busy = null; load(); changed(before);
      var ok = !!(r && !r.error), code = ok ? 'ok' : r && r.code || 'network';
      if (root.FLog) root.FLog[ok ? 'info' : 'warn']('companion', 'Keys from the companion', { result: code, keys: ids.length });
      return { ok: ok, code: code, message: ok ? '' : (WHY[code] || WHY.network) + (ids.length ? ' The keys already on this phone stay.' : '') };
    }, function () { busy = null; return { ok: false, code: 'network', message: WHY.network }; });
    return busy;
  }
  /** At start and when the app comes back: at most one successful fetch a day. */
  function daily() {
    if (!S || !root.Companion || !root.Companion.configured(S) || (at && Date.now() - at < DAY && at <= Date.now())) return Promise.resolve(null);
    return refresh();
  }
  /** The companion's address was taken out of Settings, or everything is being erased. */
  function clear() {
    if (!N || !N.serverKeysClear || !root.__trip) return Promise.resolve();
    var before = ids.slice().sort().join();
    return root.__trip.call('serverKeysClear').then(function () { load(); changed(before); });
  }
  function describe() {
    if (!ids.length) return at ? 'The companion has no keys saved.' : 'None yet. Save them on the companion\u2019s Keys page, then refresh.';
    var own = ids.filter(function (id) { return typed[id] && typed[id].trim(); }), name = function (id) { return NAMES[id] || id; };
    return ids.map(name).join(', ') + '. Fetched ' + new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) + '.' +
      (own.length ? ' Your own key from Settings is used instead for ' + own.map(name).join(', ') + '.' : '');
  }
  root.ServerKeys = {
    attach: attach, has: has, refresh: refresh, daily: daily, clear: clear, describe: describe, ids: function () { return ids.slice(); }, at: function () { return at; },
    /** For a Settings field: the typed key only, and the hint to show in an empty one. */
    typed: function (id) { return S ? typed[id] || '' : ''; }, hint: function (id, other) { return has(id) ? 'From your companion' : other || ''; }
  };
  root.StateKeys = { has: has };
})(typeof window !== 'undefined' ? window : globalThis);
