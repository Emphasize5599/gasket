// Google build: the page's small maps (trip route options, stop proposals, hazard maps, vehicle comparison) show
// pictures of Google's map taken by a hidden native map (gsnap.js); without one (Libre build, no Play services, desktop
// stand-in) or when the pictures keep failing they keep their OpenStreetMap layer exactly as before.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const web = (f) => fs.readFileSync(path.join(__dirname, '../assets/web', f), 'utf8');
const src = web('gsnap.js');

// Web Mercator at 256 px tiles, as Leaflet's L.CRS.EPSG3857 projects it.
function project(ll, z) { const s = 256 * 2 ** z, r = Math.PI / 180, y = Math.log(Math.tan(Math.PI / 4 + ll.lat * r / 2)); return { x: (ll.lng + 180) / 360 * s, y: (1 - y / Math.PI) / 2 * s }; }
function unproject(p, z) { const s = 256 * 2 ** z; return { lat: (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * p.y / s))) - Math.PI / 2) * 180 / Math.PI, lng: p.x / s * 360 - 180 }; }

// Just enough Leaflet: layers, image overlays, bounds, a map with events.
function fakeL() {
  const L = {};
  L.point = (x, y) => ({ x, y });
  L.latLngBounds = (a, b) => ({ sw: a, ne: b });
  function Layer() { }
  Layer.prototype.addTo = function (map) { map.addLayer(this); return this; };
  Layer.extend = function (proto) {
    function C() { if (this.initialize) this.initialize.apply(this, arguments); }
    C.prototype = Object.create(Layer.prototype);
    Object.assign(C.prototype, proto);
    return C;
  };
  L.Layer = Layer;
  L.imageOverlay = (url, bounds, opts) => {
    const o = Object.create(Layer.prototype);
    Object.assign(o, { url, bounds, opts, image: true, onAdd() { }, onRemove() { } });
    return o;
  };
  return L;
}
function tileLayer(maxZoom = 19) {
  return { osm: true, options: { maxZoom, className: 'osm-tiles' }, addTo(map) { map.addLayer(this); return this; }, onAdd() { }, onRemove() { } };
}
function fakeMap(center = { lat: 36.1, lng: -94.2 }, zoom = 9.25, size = { x: 360, y: 240 }) {
  const on = {}, classes = new Set(), m = {
    _loaded: true, center, zoom, size, min: 0, max: Infinity, layers: [], classes,
    rect: { left: 16, top: 412 },
    getCenter: () => m.center, getZoom: () => m.zoom, getSize: () => m.size, project, unproject,
    setMinZoom(z) { m.min = z; }, getMinZoom: () => m.min, setMaxZoom(z) { m.max = z; },
    getContainer: () => ({ classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) }, getBoundingClientRect: () => m.rect }),
    on(names, fn, ctx) { for (const n of names.split(' ')) (on[n] = on[n] || []).push([fn, ctx]); },
    off(names, fn, ctx) { for (const n of names.split(' ')) on[n] = (on[n] || []).filter((h) => h[0] !== fn || h[1] !== ctx); },
    fire(n) { for (const [fn, ctx] of (on[n] || []).slice()) fn.call(ctx, {}); },
    addLayer(l) { if (m.layers.includes(l)) return m; m.layers.push(l); l._map = m; l.onAdd(m); return m; },
    removeLayer(l) { if (!m.layers.includes(l)) return m; m.layers = m.layers.filter((x) => x !== l); l.onRemove(m); l._map = null; return m; },
    images: () => m.layers.filter((l) => l.image),
    handlers: on,
  };
  return m;
}
function load(bridge, { theme = 'light', dpr = 2.625 } = {}) {
  const timers = [], logs = [];
  const root = { Native: bridge, L: fakeL(), devicePixelRatio: dpr,
    FLog: { info: (...a) => logs.push(['info', ...a]), warn: (...a) => logs.push(['warn', ...a]) },
    document: { documentElement: { dataset: { theme } } },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (t) => { if (timers[t - 1]) timers[t - 1].fn = null; } };
  vm.runInNewContext(src, { window: root, globalThis: root });
  // run the short (debounce) timers, not the 15 s give-up ones
  root.flush = () => { for (let i = 0; i < timers.length; i++) { const t = timers[i]; if (t.fn && t.ms < 1000) { const f = t.fn; t.fn = null; f(); } } };
  root.giveUp = () => { for (const t of timers) if (t.fn && t.ms >= 1000) { const f = t.fn; t.fn = null; f(); } };
  return { GSnap: root.GSnap, root, logs };
}
function recorder(available = true) {
  const calls = [];
  const n = { gmapAvailable: () => available, gmapSnap: (...a) => calls.push(['gmapSnap', ...a]), gmapSnapDrop: (...a) => calls.push(['gmapSnapDrop', ...a]) };
  return { n, calls, snaps: () => calls.filter((c) => c[0] === 'gmapSnap'), last: () => calls.filter((c) => c[0] === 'gmapSnap').at(-1) };
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// No native map (Libre build, no Play services, an app without the picture call, desktop): the OSM layer as before.
{
  const noSnap = { gmapAvailable: () => true };
  for (const bridge of [undefined, {}, recorder(false).n, noSnap, { gmapAvailable() { throw Error('gone'); }, gmapSnap() { } }]) {
    const { GSnap, root } = load(bridge), map = fakeMap(), osm = tileLayer();
    assert.equal(GSnap.base(map, osm), osm);
    assert.deepEqual(map.layers, [osm]);
    assert.equal(map.min, 0); assert.equal(map.max, Infinity, 'zoom limits untouched');
    assert.equal(map.classes.size, 0);
    assert.equal(GSnap.active(), false);
    root.flush();
    assert.deepEqual(map.layers, [osm]);
  }
}

// Google build: a picture of exactly this view, from the hidden map placed under this small map.
{
  const r = recorder(), { GSnap, root } = load(r.n, { theme: 'dark' }), map = fakeMap(), osm = tileLayer();
  const layer = GSnap.base(map, osm);
  assert.notEqual(layer, osm);
  assert(!map.layers.includes(osm), 'no OpenStreetMap under Google');
  assert.equal(layer.getAttribution(), '© Google');
  assert.equal(map.min, 2); assert.equal(map.max, 19, 'the fallback\'s maximum still caps a fit');
  assert(map.classes.has('gsnap-on'), 'opaque map background while the picture loads');
  assert.equal(GSnap.active(), true);
  assert.equal(r.snaps().length, 0, 'asked once the map settles, not at once');
  root.flush();
  assert.equal(r.snaps().length, 1);
  const [, id, lat, lng, zoom, x, y, w, h, type, dark] = r.last();
  assert.deepEqual([lat, lng, zoom, x, y, w, h, type, dark], [36.1, -94.2, 9.25, 16, 412, 360, 240, 'normal', true]);
  // the picture covers exactly the view: its corners are the view's corners
  GSnap.done(id, { url: 'data:image/png;base64,AAA' });
  const imgs = map.images();
  assert.equal(imgs.length, 1);
  assert.equal(imgs[0].url, 'data:image/png;base64,AAA');
  assert.equal(imgs[0].opts.pane, 'tilePane', 'under the lines, pins and labels');
  assert.equal(imgs[0].opts.interactive, false);
  const c = project(map.center, map.zoom), sw = imgs[0].bounds.sw, ne = imgs[0].bounds.ne;
  const swp = project(sw, map.zoom), nep = project(ne, map.zoom);
  assert(near(swp.x, c.x - 180) && near(swp.y, c.y + 120) && near(nep.x, c.x + 180) && near(nep.y, c.y - 120));
  // nothing moved: no new picture
  map.fire('moveend'); root.flush();
  assert.equal(r.snaps().length, 1);
}

// A redrawn map at the same view reuses the picture; a partial picture (Google not finished drawing) isn't reused.
{
  const r = recorder(), { GSnap, root } = load(r.n);
  const a = fakeMap(); GSnap.base(a, tileLayer()); root.flush();
  GSnap.done(r.last()[1], { url: 'data:a' });
  const b = fakeMap(); GSnap.base(b, tileLayer()); root.flush();
  assert.equal(r.snaps().length, 1, 'remembered');
  assert.equal(b.images()[0].url, 'data:a');
  const c = fakeMap({ lat: 40, lng: -100 }); GSnap.base(c, tileLayer()); root.flush();
  GSnap.done(r.last()[1], { url: 'data:partial', partial: true });
  assert.equal(c.images()[0].url, 'data:partial', 'shown');
  const d = fakeMap({ lat: 40, lng: -100 }); GSnap.base(d, tileLayer()); root.flush();
  assert.equal(r.snaps().length, 3, 'not remembered');
  // the theme is part of the picture
  root.document.documentElement.dataset.theme = 'dark';
  const e = fakeMap(); GSnap.base(e, tileLayer()); root.flush();
  assert.equal(r.snaps().length, 4);
  assert.equal(r.last()[10], true);
}

// Moving: one picture in flight per map; the newest view is asked for after it. Three pictures stay underneath.
{
  const r = recorder(), { GSnap, root } = load(r.n), map = fakeMap();
  GSnap.base(map, tileLayer()); root.flush();
  const first = r.last()[1];
  map.center = { lat: 36.3, lng: -94.0 }; map.fire('moveend'); root.flush();
  map.center = { lat: 36.5, lng: -93.8 }; map.zoom = 10; map.fire('zoomend'); root.flush();
  assert.equal(r.snaps().length, 1, 'waits for the one in flight');
  GSnap.done(first, { url: 'data:1' });
  root.flush();
  assert.equal(r.snaps().length, 2);
  assert.deepEqual(r.last().slice(2, 5), [36.5, -93.8, 10], 'the latest view, not the one in between');
  for (let i = 2; i <= 4; i++) {
    GSnap.done(r.last()[1], { url: 'data:' + i });
    map.center = { lat: 36.5 + i / 10, lng: -93.8 }; map.fire('moveend'); root.flush();
  }
  assert.deepEqual(map.images().map((x) => x.url), ['data:2', 'data:3', 'data:4'], 'newest on top, oldest dropped');
  // longitudes past the date line are sent wrapped
  map.center = { lat: 10, lng: 190 }; GSnap.done(r.last()[1], { url: 'data:5' }); map.fire('moveend'); root.flush();
  assert(near(r.last()[3], -170));
}

// A map closed while its picture is on the way: the app drops it, a late answer changes nothing.
{
  const r = recorder(), { GSnap, root } = load(r.n), map = fakeMap(), osm = tileLayer();
  const layer = GSnap.base(map, osm); root.flush();
  const id = r.last()[1];
  map.removeLayer(layer);
  assert.deepEqual(r.calls.at(-1), ['gmapSnapDrop', id]);
  assert(!map.classes.has('gsnap-on'));
  GSnap.done(id, { url: 'data:late' });
  assert.equal(map.images().length, 0);
  assert.deepEqual(map.layers, []);
}

// Failing: one failure is tried again; two in a row and every small map keeps OpenStreetMap for the rest of the run.
{
  const r = recorder(), { GSnap, root, logs } = load(r.n), a = fakeMap(), b = fakeMap({ lat: 30, lng: -90 }), oa = tileLayer(), ob = tileLayer();
  GSnap.base(a, oa); GSnap.base(b, ob); root.flush();
  const [ia, ib] = r.snaps().map((c) => c[1]);
  GSnap.done(ia, { error: 'Google gave no picture' });
  root.flush();
  assert.equal(r.snaps().length, 3, 'tried again');
  assert(!a.layers.includes(oa));
  GSnap.done(r.last()[1], { url: 'data:ok' });   // a success resets the count
  GSnap.done(ib, { error: 'x' });
  assert(!b.layers.includes(ob), 'one failure is not enough');
  root.flush();
  GSnap.done(r.last()[1], { error: 'y' });
  assert(a.layers.includes(oa) && b.layers.includes(ob), 'both maps on OpenStreetMap');
  assert.equal(a.images().length, 0);
  assert.equal(GSnap.active(), false);
  assert(logs.some((l) => l[0] === 'warn' && /from now on/.test(l[2])));
  const c = fakeMap(), oc = tileLayer();
  assert.equal(GSnap.base(c, oc), oc, 'later maps go straight to OpenStreetMap');
}

// No answer at all: the page gives up on its own and counts it as a failure.
{
  const r = recorder(), { GSnap, root } = load(r.n), map = fakeMap(), osm = tileLayer();
  GSnap.base(map, osm); root.flush();
  root.giveUp(); root.flush(); root.giveUp();
  assert(map.layers.includes(osm));
}

// Hidden (closed details) maps wait for their size; a map too big for the hidden map keeps OpenStreetMap.
{
  const r = recorder(), { GSnap, root } = load(r.n), map = fakeMap(undefined, undefined, { x: 0, y: 0 });
  GSnap.base(map, tileLayer()); root.flush();
  assert.equal(r.snaps().length, 0);
  map.size = { x: 320, y: 220 }; map.fire('resize'); root.flush();
  assert.equal(r.snaps().length, 1);
  const big = fakeMap(undefined, undefined, { x: 900, y: 300 }), osm = tileLayer();
  GSnap.base(big, osm); root.flush();
  assert(big.layers.includes(osm));
  assert.equal(r.snaps().length, 1);
  // a map with no view yet waits for its first one
  const fresh = fakeMap(); fresh._loaded = false; GSnap.base(fresh, tileLayer()); root.flush();
  assert.equal(r.snaps().length, 1);
  fresh._loaded = true; fresh.fire('load'); root.flush();
  assert.equal(r.snaps().length, 2);
}

// Every small map with an OpenStreetMap layer goes through GSnap (the main map has GMap instead).
{
  const files = fs.readdirSync(path.join(__dirname, '../assets/web')).filter((f) => f.endsWith('.js'));
  const osm = /L\.tileLayer\('https:\/\/tile\.openstreetmap\.org/g;
  for (const f of files) {
    const s = web(f);
    for (const m of s.matchAll(osm)) {
      const before = s.slice(Math.max(0, m.index - 120), m.index);
      if (f === 'app.js') { assert(/GMap\.attach\(map, dark\)\) return;\s*tiles = $/.test(before), 'main map: Google first'); continue; }
      assert(/baseMap\(\w+, ?$|GSnap\.base\(map,$|:$/.test(before), f + ': OSM layer not routed through GSnap: …' + before);
    }
  }
  const trip = web('tripui.js');
  assert.equal((trip.match(/baseMap\(/g) || []).length, 6, 'five small trip maps + the helper');
  assert(/function baseMap\(m,osm\)\{return window\.GSnap\?GSnap\.base\(m,osm\):osm\.addTo\(m\);\}/.test(trip));
  assert(/root\.GSnap\?GSnap\.base\(map,L\.tileLayer\(/.test(web('vehiclecompareui.js')));
  const html = web('index.html'), at = (s) => html.indexOf('src="' + s + '"');
  assert(at('gsnap.js') > at('lib/leaflet.js') && at('gsnap.js') < at('vehiclecompareui.js') && at('gsnap.js') < at('tripui.js'));
  assert(/\.leaflet-container\.gsnap-on \{ background: var\(--surface-2/.test(web('app.css')));
}

// Native side: the bridge call, the hidden map and its answer.
{
  const java = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  const main = java('src/com/bensanzone/fuelmap/MainActivity.java'), host = java('src/com/bensanzone/fuelmap/MapHost.java');
  const g = java('flavors/google/java/com/bensanzone/fuelmap/GoogleMapHost.java');
  assert(/@JavascriptInterface public void gmapSnap\(final int id, final double lat, final double lng, final double zoom, final double x, final double y,/.test(main));
  assert(/@JavascriptInterface public void gmapSnapDrop\(final int id\)/.test(main));
  assert(/js\("window\.GSnap&&GSnap\.done\(" \+ id \+ "," \+ o \+ "\)"\)/.test(main));
  assert(/web\.getX\(\) \+ \(float\) x \* d/.test(main), 'placed under the page\'s small map');
  assert(/void snapshot\(int id, double lat, double lng, float zoom, int x, int y, int w, int h, boolean satellite, boolean dark, Snapped cb\);/.test(host));
  assert(/void dropSnapshot\(int id\);/.test(host));
  assert(/@Override public void snapshot\(/.test(g) && /@Override public void dropSnapshot\(/.test(g));
  assert(/snapMap\.snapshot\(bm ->/.test(g));
  assert(/addView\(snapView, 0,/.test(g), 'under the main map and the page');
  assert(/MAP_TYPE_SATELLITE/.test(g) && /MapColorScheme\.DARK : MapColorScheme\.LIGHT/.test(g));
  // drawn = map-loaded asked only after the camera got there
  const aim = g.slice(g.indexOf('private void aim('), g.indexOf('private void take('));
  assert(aim.indexOf('setOnCameraIdleListener(() ->') > 0 && aim.indexOf('moveCamera') > aim.indexOf('setOnCameraIdleListener(() ->'));
  assert(/Runnable whenDrawn = \(\) -> \{[\s\S]*setOnMapLoadedCallback/.test(aim));
  for (const k of ['onStart', 'onResume', 'onPause', 'onStop', 'onLowMemory', 'onDestroy']) assert(new RegExp('snapView\\.' + k + '\\(\\)').test(g), k + ' forwarded to the hidden map');
  assert(/if \(cb != null\) cb\.done\(url, partial, error\)/.test(g), 'one answer per picture');
}

console.log('gsnap tests passed');
