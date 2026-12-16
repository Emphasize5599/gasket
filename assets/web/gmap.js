/* Google build (0.0.582): Google's native map (Maps SDK for Android) under the main map, like Amidst's Google build.
 * The page's Leaflet map stays on top, see-through. Since 0.0.593 Google's map takes drags and pinches over the map
 * itself (the app hands it the touch once it moves; taps stay here) and Leaflet follows when it stops (follow). The
 * page's own moves (buttons, fitting a route, a drag the app didn't hand over) still tell the native map where
 * Leaflet is looking, on every frame. Leaflet and
 * Google use the same Web Mercator 256-unit tiles and a WebView CSS px is one dp, so center + zoom carry over as is.
 * The native map keeps its Google logo clear of the bottom bar with padding, which moves its camera target to the
 * middle of the padded area, so the target sent is the point Leaflet shows there.
 * The Libre build, a phone without Google Play services and the desktop test stand-in have no gmapAvailable: attach
 * returns false and the caller keeps OpenStreetMap tiles. */
(function (root) {
  'use strict';
  var ZOOM_MS = 250;   // Leaflet's zoom animation (.leaflet-zoom-anim transition)

  function native() {
    var N = root.Native;
    try { return N && typeof N.gmapAvailable === 'function' && N.gmapAvailable() ? N : null; } catch (e) { return null; }
  }

  // The point the padded native map centers on, for a Leaflet view of (center, zoom). pad = [left, top, right, bottom].
  function target(map, center, zoom, pad) {
    var p = map.project(center, zoom);
    p.x += (pad[0] - pad[2]) / 2; p.y += (pad[1] - pad[3]) / 2;
    var t = map.unproject(p, zoom);
    return { lat: t.lat, lng: ((t.lng + 540) % 360) - 180, zoom: zoom };
  }

  // Space kept clear at the bottom, the same as Leaflet's own attribution (#map .leaflet-bottom: --sb + 92 px).
  function padding() {
    var sb = 0;
    try { sb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb')) || 0; } catch (e) { }
    return [0, 0, 0, Math.round(sb + 92)];
  }

  var state = null;

  // The debug log says which base map is in use and why (0.0.584: 582/583 silently never made Google's map).
  var logged = false;
  function logStatus(using) {
    if (logged || !root.FLog) return;
    logged = true;
    var NN = root.Native, st = function () { try { return NN && NN.gmapStatus ? String(NN.gmapStatus()) : 'no native map support'; } catch (e) { return String(e); } };
    root.FLog.info('map', 'Base map: ' + (using ? 'Google' : 'OpenStreetMap'), { status: st() });
    if (using) setTimeout(function () { root.FLog.info('map', 'Google map 10 s after start', { status: st() }); }, 10000);
  }

  function attach(map, dark) {
    var N = native();
    logStatus(!!N);
    if (!N) return false;
    if (state && state.map === map) { try { N.gmapDark(!!dark); } catch (e) { } if (root.GMirror) root.GMirror.refresh(); return true; }
    state = { map: map, N: N, pad: padding() };
    // 0.0.589: a pinch fires both 'zoom' and 'move' each frame with the same position: the second is not sent again.
    var last = '';
    function send(center, zoom, ms, force) {
      var t = target(map, center, zoom, state.pad), k = t.lat + ',' + t.lng + ',' + t.zoom + ',' + (ms || 0);
      if (k === last && !force && !ms) return;
      last = k;
      try { N.gmapCamera(t.lat, t.lng, t.zoom, ms || 0); } catch (e) { }
    }
    function sync(e, force) { if (state.following) return; send(map.getCenter(), map.getZoom(), 0, force); }
    motion(map, N);
    grab(map, N);
    function repad() {
      state.pad = padding();
      try { N.gmapPadding(state.pad[0], state.pad[1], state.pad[2], state.pad[3]); } catch (e) { }
      sync(null, true);
    }
    state.sync = sync; state.repad = repad;
    if (document.documentElement) document.documentElement.classList.add('gmap-on');
    // Google's map draws zoom 2 to 21; Leaflet with no tile layer would go past both.
    map.setMinZoom(Math.max(2, map.getMinZoom() || 0));
    map.setMaxZoom(20);
    map.on('move zoom viewreset resize', sync);
    map.on('zoomanim', function (e) { send(e.center, e.zoom, ZOOM_MS); });
    map.on('resize', repad);
    // The bottom inset arrives from the app after the page loads (window.setInsets).
    var setInsets = root.setInsets;
    if (typeof setInsets === 'function' && !setInsets.__gmap) {
      root.setInsets = function () { var r = setInsets.apply(this, arguments); repad(); return r; };
      root.setInsets.__gmap = true;
    }
    try { N.gmapDark(!!dark); } catch (e) { }
    repad();
    try { N.gmapShow(true); } catch (e) { }
    // 0.0.587: the map's labels, dots and lines drawn on Google's map itself, so they move with it (gmirror.js)
    if (root.GMirror) { try { root.GMirror.start(map, N); } catch (e) { } }
    return true;
  }

  // 0.0.593: a touch that starts on the map (not on Leaflet's own controls; not while the map's dragging is off, e.g.
  // drawing an area) is offered to Google's map: the app hands it over once it moves (MainActivity.onWebTouch).
  var lastGrab = 0;
  function grab(map, N) {
    if (typeof N.gmapGrab !== 'function') return;
    var el = map.getContainer && map.getContainer();
    if (!el || !el.addEventListener) return;
    el.addEventListener('touchstart', function (e) {
      if (!canGrab(map, e)) return;
      lastGrab = Date.now();
      try { N.gmapGrab(); } catch (x) { }
    }, { passive: true, capture: true });
  }
  function canGrab(map, e) {
    if (!map.dragging || !map.dragging.enabled()) return false;
    var b = root.document && root.document.body;
    if (b && b.classList && b.classList.contains('draw-on')) return false;
    var t = e && e.target;
    return !(t && t.closest && t.closest('.leaflet-control-container'));
  }

  // 0.0.593: Google's map stopped after a gesture at this camera target (the padded center) and zoom: Leaflet goes
  // there without sending it back. Fires dragstart like a Leaflet drag (Search this area, a trip map's fit button).
  // zoomSnap is off for this one move so Leaflet keeps Google's exact zoom (it would snap to the nearest 0.5).
  // 0.0.599: `live` = Google's map is still moving under a finger (Android sends one every ~180 ms): the page follows so
  // its stations and labels refresh during the gesture; gmirror sends what changed (dots keep their size until it stops)
  function follow(lat, lng, zoom, live) {
    if (!state || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) return false;
    var now = Date.now();
    if (live && now - (state.liveAt || 0) < 150) return false;   // a busy page doesn't queue them up
    state.live = !!live; state.liveAt = live ? now : 0;
    var map = state.map, pad = state.pad, p = map.project({ lat: lat, lng: lng }, zoom);
    p.x -= (pad[0] - pad[2]) / 2; p.y -= (pad[1] - pad[3]) / 2;
    var c = map.unproject(p, zoom), opts = map.options || {}, snap = opts.zoomSnap;
    state.following = true;
    try {
      opts.zoomSnap = 0;
      map.fire('dragstart');
      map.setView(c, zoom, { animate: false });
      map.fire('dragend');
    } finally { opts.zoomSnap = snap; state.following = false; }
    return true;
  }

  // 0.0.593: frame times of the app while Google's map moved under a finger (MainActivity.frameWatch)
  function nativeFrames(info) {
    if (!info || !root.FLog || !state) return;
    var now = Date.now();
    if (motionLog.n >= 3 && now - motionLog.at < 60000) return;
    motionLog.n++; motionLog.at = now;
    info.source = 'google';
    try { info.screen = state.N.gmapRefresh ? JSON.parse(state.N.gmapRefresh()) : null; } catch (e) { }
    if (info.screen && info.screen.maxHz > 61 && info.screen.hz < 61) info.note = 'The screen stayed at 60 Hz: Smooth display may be off (Settings > Display) or Battery Saver caps it';
    root.FLog.info('map', 'Map motion frames', info);
  }

  // 0.0.589: while the map moves, ask Android for the screen's top refresh rate (120 Hz with Smooth display on); let it
  // go 1.5 s after the map stops. The first gestures (and one a minute after) log their frame rate and the screen's.
  var motionLog = { n: 0, at: 0 };
  function motion(map, N) {
    if (typeof N.gmapMotion !== 'function') return;
    var on = false, offT = 0, frames = null, raf = root.requestAnimationFrame && root.requestAnimationFrame.bind(root);
    function tick(t) {
      if (!frames) return;
      frames.times.push(t);
      raf(tick);
    }
    function start() {
      root.clearTimeout(offT);
      if (!on) { on = true; try { N.gmapMotion(true); } catch (e) { } }
      if (!frames && raf) { frames = { times: [], t0: Date.now() }; raf(tick); }
    }
    function report(f) {
      var ts = f.times, gaps = [];
      for (var i = 1; i < ts.length; i++) gaps.push(ts[i] - ts[i - 1]);
      if (gaps.length < 10 || !root.FLog) return;
      if (lastGrab >= f.t0 - 100) return;   // Google's map moved, not this page: the app logs that one (nativeFrames)
      var now = Date.now();
      if (motionLog.n >= 3 && now - motionLog.at < 60000) return;
      motionLog.n++; motionLog.at = now;
      var total = ts[ts.length - 1] - ts[0], sorted = gaps.slice().sort(function (a, b) { return a - b; });
      var screen = null;
      try { screen = N.gmapRefresh ? JSON.parse(N.gmapRefresh()) : null; } catch (e) { }
      var info = { fps: Math.round(gaps.length * 1000 / total), frames: gaps.length, medianMs: +sorted[sorted.length >> 1].toFixed(1),
        worstMs: +sorted[sorted.length - 1].toFixed(1), over20ms: gaps.filter(function (g) { return g > 20; }).length, screen: screen };
      if (screen && screen.maxHz > 61 && screen.hz < 61) info.note = 'The screen stayed at 60 Hz: Smooth display may be off (Settings > Display) or Battery Saver caps it';
      root.FLog.info('map', 'Map motion frames', info);
    }
    function stop() {
      root.clearTimeout(offT);
      offT = root.setTimeout(function () {
        if (frames) { var f = frames; frames = null; try { report(f); } catch (e) { } }
        if (on) { on = false; try { N.gmapMotion(false); } catch (e) { } }
      }, 1500);
    }
    map.on('movestart zoomstart', start);
    map.on('moveend', stop);
    var el = map.getContainer && map.getContainer();
    if (el && el.addEventListener) {
      // a finger down is the earliest sign: switch before the first frame of the drag
      el.addEventListener('touchstart', start, { passive: true });
      el.addEventListener('touchend', function (e) { if (!e.touches || !e.touches.length) stop(); }, { passive: true });
    }
  }

  function active() { return !!state; }

  root.GMap = { attach: attach, active: active, follow: follow, following: function () { return !!(state && state.following); }, live: function () { return !!(state && state.live); }, nativeFrames: nativeFrames, target: target, padding: padding, ZOOM_MS: ZOOM_MS, _reset: function () { state = null; logged = false; } };
})(typeof window !== 'undefined' ? window : globalThis);
