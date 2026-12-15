/* Google build (0.0.582): Google's native map (Maps SDK for Android) under the main map, like Amidst's Google build.
 * The page's Leaflet map stays on top, see-through: it still takes every touch and draws stations, routes and the
 * drawn area; this only tells the native map where Leaflet is looking, on every frame of a pan or zoom. Leaflet and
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
    function send(center, zoom, ms) {
      var t = target(map, center, zoom, state.pad);
      try { N.gmapCamera(t.lat, t.lng, t.zoom, ms || 0); } catch (e) { }
    }
    function sync() { send(map.getCenter(), map.getZoom(), 0); }
    function repad() {
      state.pad = padding();
      try { N.gmapPadding(state.pad[0], state.pad[1], state.pad[2], state.pad[3]); } catch (e) { }
      sync();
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

  function active() { return !!state; }

  root.GMap = { attach: attach, active: active, target: target, padding: padding, ZOOM_MS: ZOOM_MS, _reset: function () { state = null; logged = false; } };
})(typeof window !== 'undefined' ? window : globalThis);
