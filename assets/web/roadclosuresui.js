/* Published road closures in the app: the one shared reader, looking again when the answer is old, the words on the pages, and the free
 * state keys in Settings. The rules are in roadclosures.js, the lists in roadfeeds.js; docs/ROAD_UPDATES.md. */
(function (root) {
  'use strict';
  var OLD_MS = 30 * 60000;      // after this long the lists are read again when a trip is open
  function create(A) {
    var esc = A.esc, live = null, trying = new WeakMap(), D = root.RoadClosures, F = root.RoadFeeds;
    function get(url, header) {
      var native = root.Native; if (native && native.roadList) return root.__trip.call('roadList', url, header || '');
      return header ? Promise.resolve({ error: 'This version of Gasket can’t send that key.' }) : root.__trip.call('fetchJson', url);
    }
    /** What truckroute.js asks: {look(line, pieces, clock, rig)}; null without the state outlines, and the route then says it wasn't checked. */
    function io() {
      if (!D || !F || !(root.Limits && root.Limits.stateAt)) return null;
      return live || (live = D.open({ stateAt: root.Limits.stateAt, reader: F.reader({ get: get, keys: function () { return A.S.roadKeys || {}; }, log: function (t, d) { if (root.FLog) FLog.warn('roads', t, d); } }) }));
    }
    function old(at) { return !at || Date.now() - at > OLD_MS; }
    /** One saved line again. o: {shape points, roads (slim), clock, rig, avoided} -> the same parts a new route keeps; null when nothing could be read. */
    async function again(o) {
      var x = io(); if (!x) return null; var T = root.TruckRoute, line = T.measure(o.pts), r = await x.look(line, D.fat(o.roads), o.clock, o.rig);
      if (!r.states.read.length && r.states.failed.length) return null;
      return { checked: r.checked, at: r.at, states: r.states, on: r.on.map(function (h) { return h.bridge; }), limits: r.limits.map(function (h) { return h.bridge; }), avoided: o.avoided || [], again: true };
    }
    /** A planned route whose lists were read too long ago: read them again. -> true when something changed; done at most every five minutes. */
    function refresh(raw, clock, rig) {
      var t = raw && raw.truck, had = trying.get(raw); if (!t || !t.shape || t.live && !old(t.live.at) || had && (had.busy || Date.now() - had.at < 5 * 60000)) return null;
      var me = { busy: true, at: Date.now(), failed: false }; trying.set(raw, me);
      return again({ pts: root.TruckRoute.decode(t.shape, 6), roads: t.roads, clock: Object.assign({ minutes: parseFloat(raw.duration) / 60 }, clock), rig: rig, avoided: t.live && t.live.avoided }).catch(function (e) { if (root.FLog) FLog.warn('roads', 'Road closures could not be looked at again', String(e)); return null; })
        .then(function (r) { me.busy = false; me.at = Date.now(); if (!r) { me.failed = true; return { failed: true }; } var was = t.live ? t.live.on.map(function (b) { return b.id; }) : []; t.live = r; return { fresh: r.on.filter(function (b) { return was.indexOf(b.id) < 0; }) }; });
    }
    function busy(raw) { var x = trying.get(raw); return !!(x && x.busy); }
    function when(at) { var d = new Date(at), today = new Date().toDateString() === d.toDateString(); return (today ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ') + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
    function lis(a) { return '<ul class="truck-list">' + a.slice(0, 8).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + (a.length > 8 ? '<li>and ' + (a.length - 8) + ' more</li>' : '') + '</ul>'; }
    /** The red box: v is TruckRoads.bridges(raw).live. */
    function alertHtml(v, raw) {
      if (!v.on.length) return ''; var n = v.on.length, late = raw && raw.truck && raw.truck.live && raw.truck.live.again;
      return '<div class="truck-low" role="alert" data-truck-live="' + (v.sure ? 'closed' : 'maybe') + '"><b>' + (v.sure ? 'Part of this route is reported closed' : n === 1 ? 'A road on this route may be closed' : 'Roads on this route may be closed') + '</b>' + lis(v.on) + '<p>' + (v.sure ? late ? 'Get the routes again to look for a way around.' : 'No way around was found. Check before you drive.' : 'Check before you drive.') + '</p>' + (v.sure && late ? '<button type="button" class="btn tonal" data-truck-refresh>Get routes again</button>' : '') + '</div>';
    }
    /** For the "For your rig" card: what was and wasn't looked at, and when. */
    function moreHtml(v, raw) {
      var h = ''; if (v.limits.length) h += '<p data-truck-live-limits><b>Limits reported on this route:</b></p>' + lis(v.limits); if (v.avoided.length) h += '<p><b>Went around these closed roads:</b></p>' + lis(v.avoided);
      var x = trying.get(raw), say = D ? D.covered(v.states) : ['Road closures weren’t looked for.'];
      h += '<p class="small" data-truck-live-states>' + esc(say.join(' ')) + (v.at ? ' Last read: ' + esc(when(v.at)) + '.' : '') + (busy(raw) ? ' <span role="status">Reading them again…</span>' : x && x.failed ? ' They couldn’t be read again just now.' : '') + '</p>'; return h;
    }

    // ---------- Settings ----------
    function settingsHtml() {
      var K = A.S.roadKeys || {}; return '<div class="card" id="roadKeys"><h3>Road closure keys</h3><p class="lead small keep">Truck and bus routes go around roads that states report as closed. ' + (F ? F.SOURCES.reduce(function (l, s) { s.st.forEach(function (x) { if (!s.extra && l.indexOf(x) < 0) l.push(x); }); return l; }, []).length : 'Some') + ' states need no key. These need a free one. All are optional. Keys aren’t logged or put in shared exports. They haven’t been tried with a real key yet: after you add one, plan a truck route there and check Hazards.</p>' +
        (F ? F.KEYED.map(function (s) { return '<div class="field col"><div class="lbl">' + esc(s.name) + '<small>' + (s.hint ? 'Type it as ' + esc(s.hint) + '. ' : '') + '<a href="#" data-url="' + esc(s.page) + '">Get a key</a></small></div><input type="password" id="roadKey_' + s.key + '" data-road-key="' + s.key + '" aria-label="' + esc(s.name) + ' key" autocomplete="off" spellcheck="false" value="' + esc(K[s.key] || '') + '"></div>'; }).join('') : '') + '</div>';
    }
    function settingsSave(host) { var o = {}; host.querySelectorAll('[data-road-key]').forEach(function (i) { var v = i.value.trim(); if (v) o[i.dataset.roadKey] = v; }); if (Object.keys(o).length) A.S.roadKeys = o; else delete A.S.roadKeys; }
    return { io: io, old: old, again: again, refresh: refresh, busy: busy, when: when, alertHtml: alertHtml, moreHtml: moreHtml, settingsHtml: settingsHtml, settingsSave: settingsSave };
  }
  /** The keys, for the debug log's redaction list. */
  function secrets(S) { return Object.keys(S && S.roadKeys || {}).map(function (k) { return S.roadKeys[k]; }); }
  root.RoadClosuresUI = { create: create, secrets: secrets, get: function (A) { return this.one || (this.one = create(A)); } };
})(typeof window === 'undefined' ? globalThis : window);
