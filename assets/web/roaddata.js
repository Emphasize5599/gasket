/* Newer bridge lists without a new app: once a day the app asks GitHub whether the lists behind truck and bus routes have changed,
 * and downloads the ones that have. A download counts only when its size, checksum, format and number of rows are what the
 * manifest says; otherwise, and before the first download, the list built into the app is used. It is read as data and never run.
 * tools/road-data.js makes the lists; docs/ROAD_UPDATES.md, part 2. */
(function (root) {
  'use strict';
  var KEY = 'gasket.roadData', DAY = 24 * 3600000, AGAIN = 3600000, WAIT = 8000, NEAR_M = 80;
  var LISTS = {      // fields: a downloaded list without one of these texts is refused
    low: { global: 'LOW_BRIDGES', format: 1, texts: ['text', 'across'] }, weights: { global: 'BRIDGE_WEIGHTS', format: 1, texts: ['text', 'rated'] },
    rail: { global: 'RAIL_BRIDGES', format: 1, texts: ['osm', 'state', 'fra'] }, closed: { global: 'CLOSED_BRIDGES', format: 1, texts: ['text'] }
  };
  function base() { return root.ROAD_DATA_BASE || {}; }
  function count(d, L) { return L.texts.reduce(function (n, t) { return n + (d[t] ? d[t].split('~').length : 0); }, 0); }
  /** Is this what the manifest promised? Throws when not. */
  function read(body, e, L) {
    var d = JSON.parse(body); if (!d || L.texts.some(function (t) { return typeof d[t] !== 'string' || !d[t]; }) || L.global === 'BRIDGE_WEIGHTS' && !Array.isArray(d.sources)) throw Error('not a list this app can read');
    if (count(d, L) !== e.rows) throw Error('rows are missing'); return d;
  }
  /** The manifest's lists this app can use: a known name and format, newer than the one built in. */
  function usable(m) {
    var out = {}; if (!m || m.format !== 1 || !m.lists) return out;
    Object.keys(LISTS).forEach(function (k) { var e = m.lists[k], b = base()[k]; if (e && e.format === LISTS[k].format && e.v > (b ? b.v : 0) && new RegExp('^' + k + '-\\d+\\.json$').test(e.file) && /^[0-9a-f]{64}$/.test(e.sha256) && e.bytes > 0 && e.rows > 0) out[k] = e; });
    return out;
  }
  /** Places whose limit became stricter, or is new, between the version a route was checked with and now. null = not known. */
  function changedSince(changes, was, now) {
    if (was === now) return []; if (!(was < now)) return null; var by = {}; (changes || []).forEach(function (c) { by[c.v] = c; });
    var out = [], v = now, n = 0; while (v !== was) { var c = by[v]; if (!c || c.many || ++n > 500) return null; out = out.concat(c.spots); v = c.from; if (v < was) return null; } return out;
  }
  /** Which of these places [lat, lng in 1e-5 degrees] are within 80 m of the line [[lat, lng]…]. */
  function near(pts, spots) {
    if (!pts.length || !spots.length) return []; var s = 90, n = -90, w = 180, e = -180; pts.forEach(function (p) { s = Math.min(s, p[0]); n = Math.max(n, p[0]); w = Math.min(w, p[1]); e = Math.max(e, p[1]); });
    return spots.filter(function (q) {
      var la = q[0] / 1e5, ln = q[1] / 1e5; if (la < s - 0.001 || la > n + 0.001 || ln < w - 0.0015 || ln > e + 0.0015) return false; var kx = 111320 * Math.cos(la * Math.PI / 180), ky = 110574;
      for (var i = 0; i < pts.length; i++) { var a = pts[Math.max(0, i - 1)], b = pts[i], ax = (a[1] - ln) * kx, ay = (a[0] - la) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0; if (Math.hypot(ax + t * dx, ay + t * dy) <= NEAR_M) return true; } return false;
    });
  }

  function create(A) {
    var st = {}, busy = null, using = {}, fns = [], told = new WeakMap(); try { st = JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch (e) { st = {}; }
    function keep() { try { root.localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* asked again next time */ } }
    function warn(t, d) { if (root.FLog) FLog.warn('roads', t, d); }
    function can() { return !!(A.N && A.N.roadData && root.__trip && root.__trip.call); }
    /** file from the phone, or from GitHub when it isn't there yet. */
    async function fetchFile(e, stored) { var r = await root.__trip.call('roadData', e ? e.file : 'manifest.json', e ? e.sha256 : '', e ? e.bytes : 0, !!stored); if (!r || r.error || typeof r.body !== 'string') throw Error(r && r.error || 'no answer'); return r.body; }
    async function load(k, e, stored) { var d = read(await fetchFile(e, stored), e, LISTS[k]); root[LISTS[k].global] = d; using[k] = e.v; return d; }
    function due() { return Date.now() - (st.at || 0) > DAY && Date.now() - (st.tried || 0) > AGAIN || st.at > Date.now() + DAY; }
    /** Looks for newer lists. -> true when one was put in place. */
    function check(now) {
      if (busy) return busy; if (!can() || !now && !due()) return Promise.resolve(false); st.tried = Date.now(); keep();
      return busy = (async function () {
        var m = JSON.parse(await fetchFile(null)), good = usable(m), lists = {}, news = [], failed = []; if (m.format !== 1) throw Error('a manifest for a newer app');
        for (var k of Object.keys(good)) {
          var e = good[k]; if (using[k] === e.v) { lists[k] = e; continue; }
          try { read(await fetchFile(e), e, LISTS[k]); lists[k] = e; news.push(k); } catch (x) { failed.push(k); warn('A new bridge list was refused', { list: k, version: e.v, why: String(x.message || x) }); if (st.lists && st.lists[k]) lists[k] = st.lists[k]; }
        }
        // only in a format for a newer app: the last one this app could read stays
        Object.keys(LISTS).forEach(function (k) { var e = m.lists[k]; if (e && e.format !== LISTS[k].format && st.lists && st.lists[k]) lists[k] = st.lists[k]; });
        // a list the manifest no longer has (or that is older than the app's own) goes back to the one built in
        var back = Object.keys(using).filter(function (k) { return !lists[k] && using[k] !== (base()[k] || {}).v; });
        st.lists = lists; st.changes = m.changes || {}; if (!failed.length) st.at = Date.now(); st.checked = {}; Object.keys(LISTS).forEach(function (k) { var c = m.lists[k]; if (c && c.checked) st.checked[k] = c.checked; }); keep();
        news.concat(back).forEach(function (k) { delete root[LISTS[k].global]; delete using[k]; }); told = new WeakMap(); if (news.length || back.length) { if (root.FLog) FLog.info('roads', 'Bridge lists updated', { lists: news, builtInAgain: back }); fns.forEach(function (f) { f(); }); } return news.length + back.length > 0;
      })().catch(function (x) { warn('Newer bridge lists could not be looked for', String(x.message || x)); return false; }).then(function (r) { busy = null; return r; });
    }
    /** Before a list is used: puts a downloaded one in place, if there is one. The list built in is loaded by the caller when nothing was. */
    async function ready(k) {
      if (root[LISTS[k].global]) return; if (due() || busy) await Promise.race([check(), new Promise(function (r) { setTimeout(r, WAIT); })]);
      var e = usable({ format: 1, lists: st.lists || {} })[k]; if (!e || !can() || root[LISTS[k].global]) return;
      try { await load(k, e, true); } catch (x) { warn('A saved bridge list could not be read; using the one built in', { list: k, why: String(x.message || x) }); if (st.lists) delete st.lists[k]; st.at = 0; keep(); }
    }
    /** Looked for quietly when a trip with truck routes is open; at most once a day. */
    function look() { if (due()) check(); }
    function versions() { var o = {}; Object.keys(LISTS).forEach(function (k) { o[k] = using[k] || (base()[k] || {}).v || 0; }); return o; }
    /** What the lists mean for a route found earlier: {near: places, unknown: true when that can't be told}. */
    function since(raw) {
      var t = raw && raw.truck; if (!t || !t.shape) return null; if (told.has(raw)) return told.get(raw); var was = t.lists, now = {}, spots = [], unknown = !was, L = usable({ format: 1, lists: st.lists || {} });
      Object.keys(LISTS).forEach(function (k) { now[k] = L[k] ? L[k].v : (base()[k] || {}).v || 0; if (!was) return; var s = changedSince((st.changes || {})[k], was[k] || 0, now[k]); if (s) spots = spots.concat(s); else unknown = true; });
      var r = { near: near(root.TruckRoute.decode(t.shape, 6), spots), unknown: unknown }; told.set(raw, r); return r;
    }
    function day(s) { var d = new Date(s + 'T12:00:00'); return isNaN(d) ? s : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
    /** The date of the lists in use, in words. */
    function words() {
      var L = usable({ format: 1, lists: st.lists || {} }), newest = Object.keys(LISTS).map(function (k) { return (L[k] || base()[k] || {}).date || ''; }).sort().pop(), h = newest ? 'Newest change in the bridge lists: ' + day(newest) + '.' : '';
      return h + (st.at ? ' Last looked for changes: ' + new Date(st.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + '.' : can() ? ' Changes haven’t been looked for yet.' : '');
    }
    function alertHtml(raw) { var r = since(raw), n = r ? r.near.length : 0; return !n ? '' : '<div class="truck-low" role="alert" data-truck-lists><b>' + (n === 1 ? 'A bridge limit on or near this route is new or stricter' : n + ' bridge limits on or near this route are new or stricter') + '</b><p>It changed after this route was found. Get the routes again to check your rig against it.</p><button type="button" class="btn tonal" data-truck-refresh>Get routes again</button></div>'; }
    function moreHtml(raw) { var r = since(raw); return '<p class="small" data-truck-lists-date>' + words() + (r && r.unknown ? ' This route was checked with older lists. Get the routes again to use the newest.' : '') + '</p>'; }
    return { check: check, look: look, ready: ready, versions: versions, since: since, words: words, alertHtml: alertHtml, moreHtml: moreHtml, onChange: function (f) { fns.push(f); }, state: function () { return st; } };
  }
  var api = { LISTS: LISTS, create: create, read: read, usable: usable, changedSince: changedSince, near: near, count: count, get: function (A) { return this.one || (this.one = create(A)); } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RoadData = api;
})(typeof window === 'undefined' ? globalThis : window);
