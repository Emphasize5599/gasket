/* Google build: the page's small maps (trip route options, stop proposals, hazard maps, vehicle comparison) show
 * Google's map too, not only the main map. They sit inside scrolling pages and sheets, so a native map can't sit
 * under each one the way it does under the main map (gmap.js): the page would have to be see-through there, and the
 * map would trail the page while it scrolls. Instead the app keeps one hidden native Google map and takes a picture of
 * it (GoogleMap.snapshot, the SDK's way to show a map inside an app where a live one won't fit) at exactly the small
 * map's center, zoom and size; the picture goes under the small map's Leaflet lines, pins and labels, which stay page
 * content and scroll with it. A moved or zoomed map gets a new picture when it stops (the last few stay underneath so
 * a drag doesn't uncover blank space right away).
 * The Libre build, a phone without Google Play services and the desktop stand-in have no native map: base() adds the
 * caller's own OpenStreetMap layer, exactly as before. So does a phone where the pictures keep failing. */
(function (root) {
  'use strict';
  var WAIT_MS = 15000;   // the app gives up on a picture after ~8 s itself
  var KEEP = 3;          // pictures kept under a map: the newest on top
  var CACHE = 24;        // pictures remembered for redrawn maps (pages rebuild their maps often)
  var MAX_PX = 2048;     // the hidden map's largest side, in screen pixels
  var nid = 0, pending = {}, cache = [], layers = [], fails = 0, failed = '', Snap = null;

  function native() {
    var N = root.Native;
    try { return N && typeof N.gmapAvailable === 'function' && typeof N.gmapSnap === 'function' && N.gmapAvailable() ? N : null; } catch (e) { return null; }
  }
  function dark() {
    var d = root.document && root.document.documentElement;
    return !!(d && d.dataset && d.dataset.theme === 'dark');
  }
  function log(level, msg, data) { try { if (root.FLog) root.FLog[level]('map', msg, data); } catch (e) { } }

  // Where a picture of (center, zoom, size) sits on the map: Leaflet and Google share Web Mercator at 256 px tiles
  // and a CSS px is a dp, so the picture covers exactly the map's view.
  function boundsOf(map, center, zoom, size) {
    var c = map.project(center, zoom), L = root.L;
    return L.latLngBounds(map.unproject(L.point(c.x - size.x / 2, c.y + size.y / 2), zoom), map.unproject(L.point(c.x + size.x / 2, c.y - size.y / 2), zoom));
  }

  function remember(e) {
    cache = cache.filter(function (x) { return x.key !== e.key; });
    cache.push(e);
    if (cache.length > CACHE) cache.shift();
  }
  function cached(key) { for (var i = cache.length - 1; i >= 0; i--) if (cache[i].key === key) return cache[i]; return null; }

  function make() {
    var L = root.L;
    return L.Layer.extend({
      initialize: function (N, fallback, opts) { this._N = N; this._fallback = fallback; this._type = opts && opts.satellite ? 'satellite' : 'normal'; },
      getAttribution: function () { return '© Google'; },
      onAdd: function (map) {
        this._imgs = []; this._shown = ''; this._busy = 0; this._again = false; this._retried = false;
        var el = map.getContainer();
        if (el && el.classList) el.classList.add('gsnap-on');
        map.on('moveend zoomend resize viewreset load', this._soon, this);
        layers.push(this);
        this._soon();
      },
      onRemove: function (map) {
        map.off('moveend zoomend resize viewreset load', this._soon, this);
        root.clearTimeout(this._t);
        this._imgs.forEach(function (i) { map.removeLayer(i); });
        this._imgs = [];
        var el = map.getContainer();
        if (el && el.classList) el.classList.remove('gsnap-on');
        if (this._busy) { delete pending[this._busy]; try { this._N.gmapSnapDrop(this._busy); } catch (e) { } this._busy = 0; }
        layers = layers.filter(function (l) { return l !== this; }, this);
      },
      _soon: function () {
        var self = this;
        root.clearTimeout(this._t);
        this._t = root.setTimeout(function () { self._want(); }, 120);
      },
      // The picture this view needs: shown already, remembered, asked for, or asked for once the one in flight is back.
      _want: function () {
        var map = this._map;
        if (!map || !map._loaded) return;
        var size = map.getSize(), center = map.getCenter(), zoom = map.getZoom(), d = dark();
        if (size.x < 8 || size.y < 8) return;   // a closed <details> or a page not laid out yet: its resize asks again
        var dpr = root.devicePixelRatio || 1;
        if (size.x * dpr > MAX_PX || size.y * dpr > MAX_PX) { this._useFallback('too large for a picture'); return; }
        var key = [this._type, d ? 'dark' : 'light', center.lat.toFixed(6), center.lng.toFixed(6), zoom.toFixed(3), size.x, size.y].join('|');
        if (key === this._shown) return;
        var hit = cached(key);
        if (hit) { this._show(hit); return; }
        if (this._busy) { this._again = true; return; }
        var id = ++nid, self = this, r = { left: 0, top: 0 };
        try { r = map.getContainer().getBoundingClientRect(); } catch (e) { }
        pending[id] = this; this._busy = id;
        this._ask = { key: key, bounds: boundsOf(map, center, zoom, size) };
        root.setTimeout(function () { if (pending[id]) done(id, { error: 'no picture in ' + WAIT_MS / 1000 + ' s' }); }, WAIT_MS);
        var lng = center.lng >= -180 && center.lng <= 180 ? center.lng : ((center.lng % 360) + 540) % 360 - 180;
        try { this._N.gmapSnap(id, center.lat, lng, zoom, Math.round(r.left), Math.round(r.top), size.x, size.y, this._type, d); }
        catch (e) { done(id, { error: String(e && e.message || e) }); }
      },
      _show: function (e) {
        var map = this._map, L = root.L;
        this._shown = e.key;
        var img = L.imageOverlay(e.url, e.bounds, { pane: 'tilePane', interactive: false, className: 'gsnap-img' }).addTo(map);
        this._imgs.push(img);
        while (this._imgs.length > KEEP) map.removeLayer(this._imgs.shift());
      },
      _useFallback: function (why) {
        var map = this._map;
        if (!map) return;
        log('info', 'Small map uses OpenStreetMap', { reason: why });
        map.removeLayer(this);
        map.addLayer(this._fallback);
      }
    });
  }

  // The app's answer to gmapSnap: {url: data URL, partial: true when Google hadn't finished drawing} or {error}.
  function done(id, r) {
    var layer = pending[id];
    delete pending[id];
    if (!layer) return;
    layer._busy = 0;
    if (!layer._map) return;
    if (r && r.url) {
      fails = 0;
      var e = { key: layer._ask.key, url: r.url, bounds: layer._ask.bounds };
      if (!r.partial) remember(e);
      layer._show(e);
    } else {
      fails++;
      var why = String(r && r.error || 'no picture');
      if (fails === 1) log('warn', 'Google small map picture failed', { reason: why });
      if (fails >= 2) {   // twice in a row: this phone can't, so every small map keeps OpenStreetMap from now on
        failed = why;
        log('warn', 'Small maps use OpenStreetMap from now on', { reason: why });
        layers.slice().forEach(function (l) { l._useFallback(why); });
        return;
      }
      if (!layer._retried) { layer._retried = true; layer._again = true; }
    }
    if (layer._again) { layer._again = false; layer._soon(); }
  }

  /** Adds Google's map to a small Leaflet map on the Google build, or `fallback` (the caller's OpenStreetMap layer,
   *  not yet added) everywhere else. opts.satellite: Google's satellite map. Returns the layer added. */
  function base(map, fallback, opts) {
    var N = failed ? null : native(), L = root.L;
    if (!N || !L || !L.Layer || !L.imageOverlay) return fallback.addTo(map);
    if (!Snap) Snap = make();
    // Google's map draws zoom 2 to 20 here; the fallback's own maximum still caps a fit (fitBounds) as before
    var max = fallback && fallback.options && fallback.options.maxZoom;
    map.setMinZoom(Math.max(2, map.getMinZoom() || 0));
    map.setMaxZoom(Math.min(20, max || 20));
    return new Snap(N, fallback, opts).addTo(map);
  }

  root.GSnap = { base: base, done: done, active: function () { return !failed && !!native(); },
    _reset: function () { nid = 0; pending = {}; cache = []; layers = []; fails = 0; failed = ''; Snap = null; } };
})(typeof window !== 'undefined' ? window : globalThis);
