// Google build (0.0.582): the main map hands its camera to Google's native map underneath (gmap.js), and keeps
// OpenStreetMap when there is no native map (Libre build, no Play services, desktop stand-in).
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const src = fs.readFileSync(path.join(__dirname, '../assets/web/gmap.js'), 'utf8');

// Web Mercator at 256 px tiles, as Leaflet's L.CRS.EPSG3857 projects it.
function project(ll, z) { const s = 256 * 2 ** z, r = Math.PI / 180, y = Math.log(Math.tan(Math.PI / 4 + ll.lat * r / 2)); return { x: (ll.lng + 180) / 360 * s, y: (1 - y / Math.PI) / 2 * s }; }
function unproject(p, z) { const s = 256 * 2 ** z; return { lat: (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * p.y / s))) - Math.PI / 2) * 180 / Math.PI, lng: p.x / s * 360 - 180 }; }
function fakeMap() {
  const on = {}, m = { center: { lat: 34.75, lng: -92.29 }, zoom: 11, min: 0, max: Infinity, on: on,
    getCenter: () => m.center, getZoom: () => m.zoom, project, unproject,
    setMinZoom(z) { m.min = z; }, getMinZoom: () => m.min, setMaxZoom(z) { m.max = z; },
    on(names, fn) { for (const n of names.split(' ')) (on[n] = on[n] || []).push(fn); },
    fire(n, e) { for (const fn of on[n] || []) fn(e || {}); } };
  m.on = m.on.bind(m); m.handlers = on;
  return m;
}
function load(nativeBridge, sb, timers) {
  const classes = new Set(), root = { Native: nativeBridge, setInsets() { root.insets = [...arguments]; } };
  if (timers) { root.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; }; root.clearTimeout = () => {}; }
  const ctx = { window: root, globalThis: root, document: { documentElement: { classList: { add: (c) => classes.add(c) } } },
    getComputedStyle: () => ({ getPropertyValue: (k) => k === '--sb' ? String(sb) + 'px' : '' }) };
  vm.runInNewContext(src, ctx);
  return { GMap: root.GMap, root, classes };
}
function recorder(available = true) {
  const calls = [];
  const n = { gmapAvailable: () => available };
  for (const k of ['gmapShow', 'gmapCamera', 'gmapPadding', 'gmapDark']) n[k] = (...a) => calls.push([k, ...a]);
  return { n, calls, of: (k) => calls.filter((c) => c[0] === k) };
}

// No native map: attach says no, nothing is made see-through, OSM stays.
{
  for (const bridge of [undefined, {}, recorder(false).n, { gmapAvailable() { throw Error('gone'); } }]) {
    const { GMap, classes } = load(bridge, 24), map = fakeMap();
    assert.equal(GMap.attach(map, false), false);
    assert.equal(classes.size, 0);
    assert.equal(GMap.active(), false);
    assert.deepEqual(Object.keys(map.handlers), []);
  }
}

// With one: see-through page, padding for the Google logo above the bottom bar, shown, camera follows every move.
{
  const r = recorder(), { GMap, root, classes } = load(r.n, 24), map = fakeMap();
  assert.equal(GMap.attach(map, true), true);
  assert(classes.has('gmap-on'));
  assert.equal(map.min, 2); assert.equal(map.max, 20);
  assert.deepEqual(r.of('gmapDark'), [['gmapDark', true]]);
  assert.deepEqual(r.of('gmapPadding'), [['gmapPadding', 0, 0, 0, 116]], 'bottom = --sb + 92, like Leaflet\'s attribution');
  assert.deepEqual(r.of('gmapShow'), [['gmapShow', true]]);
  // The padded native map centers its target in the area above the padding, 58 px above the screen middle,
  // so the target is the point Leaflet shows there.
  let [, lat, lng, zoom, ms] = r.of('gmapCamera').at(-1);
  const above = unproject({ x: project(map.center, 11).x, y: project(map.center, 11).y - 58 }, 11);
  assert(Math.abs(lat - above.lat) < 1e-9 && Math.abs(lng - above.lng) < 1e-9, 'target is the point Leaflet shows mid-padding');
  assert(lat > map.center.lat, "that point is north of the center");
  assert.equal(zoom, 11); assert.equal(ms, 0);
  // Drag / pinch / flyTo frames: every move and zoom is sent at once, fractional zoom kept.
  map.center = { lat: 35.1, lng: -90.05 }; map.zoom = 12.37; map.fire('move');
  [, lat, lng, zoom, ms] = r.of('gmapCamera').at(-1);
  assert.equal(zoom, 12.37); assert.equal(ms, 0);
  assert(Math.abs(lng - -90.05) < 1e-9, 'no sideways offset');
  // An animated zoom goes to its end in Leaflet's 250 ms.
  map.fire('zoomanim', { center: { lat: 36, lng: -94 }, zoom: 14 });
  [, lat, lng, zoom, ms] = r.of('gmapCamera').at(-1);
  assert.equal(zoom, 14); assert.equal(ms, GMap.ZOOM_MS); assert.equal(ms, 250);
  // Insets arrive from the app later: the padding and the camera follow.
  const before = r.of('gmapCamera').length;
  root.setInsets(30, 48);
  assert.deepEqual(root.insets, [30, 48], 'the app\'s own setInsets still runs');
  assert(r.of('gmapCamera').length > before);
  // A theme change re-runs applyTheme: same map = only the color scheme changes, no second set of listeners.
  const moves = map.handlers.move.length;
  assert.equal(GMap.attach(map, false), true);
  assert.deepEqual(r.of('gmapDark').at(-1), ['gmapDark', false]);
  assert.equal(map.handlers.move.length, moves);
  assert.equal(r.of('gmapShow').length, 1);
  // 0.0.589: a pinch frame fires 'zoom' and 'move' at the same position: sent once; a new position is sent.
  map.center = { lat: 35.2, lng: -90.1 }; map.zoom = 12.5;
  let n = r.of('gmapCamera').length; map.fire('zoom'); map.fire('move');
  assert.equal(r.of('gmapCamera').length, n + 1, 'one camera message per pinch frame');
  map.zoom = 12.52; map.fire('zoom'); map.fire('move');
  assert.equal(r.of('gmapCamera').length, n + 2);
  // While the map moves the app is asked for the screen's top refresh rate, and let go 1.5 s after it stops.
  {
    const r2 = recorder(); r2.n.gmapMotion = (on) => r2.calls.push(['gmapMotion', on]);
    const timers = [], { GMap: G2, root: root2 } = load(r2.n, 24, timers), m2 = fakeMap();
    G2.attach(m2, false);
    m2.fire('movestart'); m2.fire('move'); m2.fire('movestart');
    assert.deepEqual(r2.of('gmapMotion'), [['gmapMotion', true]], 'asked once per gesture');
    m2.fire('moveend');
    assert.deepEqual(r2.of('gmapMotion'), [['gmapMotion', true]], 'not let go at once (flings, the next drag)');
    const t = timers.at(-1); assert.equal(t.ms, 1500); t.fn();
    assert.deepEqual(r2.of('gmapMotion').at(-1), ['gmapMotion', false]);
    // an older app without the call: nothing breaks
    const r3 = recorder(), { GMap: G3 } = load(r3.n, 24, []), m3 = fakeMap();
    assert.equal(G3.attach(m3, false), true); m3.fire('movestart'); m3.fire('moveend');
  }
  // Across the antimeridian the longitude stays in range.
  map.center = { lat: 0, lng: 179.9999 }; map.zoom = 3; map.fire('move');
  [, lat, lng] = r.of('gmapCamera').at(-1);
  assert(lng >= -180 && lng <= 180);
}

// Wiring: the page loads gmap.js before app.js, app.js asks it before adding OSM tiles, CSS makes the page see-through.
{
  const html = fs.readFileSync(path.join(__dirname, '../assets/web/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '../assets/web/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../assets/web/app.css'), 'utf8');
  assert(html.indexOf('src="gmap.js"') > 0 && html.indexOf('src="gmap.js"') < html.indexOf('src="app.js"'));
  const theme = app.slice(app.indexOf('function applyTheme'), app.indexOf('window.setInsets'));
  assert(theme.indexOf('GMap.attach(map, dark)') > 0 && theme.indexOf('GMap.attach(map, dark)') < theme.indexOf('L.tileLayer('));
  assert.match(css, /html\.gmap-on[^{]*#map[^{]*\{\s*background:\s*transparent/);
  // Native side: the host is only made in the Google build and sits just under the page.
  const java = fs.readFileSync(path.join(__dirname, '../src/com/bensanzone/fuelmap/MainActivity.java'), 'utf8');
  const host = fs.readFileSync(path.join(__dirname, '../src/com/bensanzone/fuelmap/MapHost.java'), 'utf8');
  const google = fs.readFileSync(path.join(__dirname, '../flavors/google/java/com/bensanzone/fuelmap/GoogleMapHost.java'), 'utf8');
  assert(java.indexOf('root.addView(mapHost.view()') < java.indexOf('root.addView(web, new FrameLayout.LayoutParams(-1, -1));'));
  for (const m of ['gmapAvailable', 'gmapShow', 'gmapCamera', 'gmapPadding', 'gmapDark']) assert(java.includes('@JavascriptInterface public ' + (m === 'gmapAvailable' ? 'boolean ' : 'void ') + m + '('), m);
  assert.match(host, /Class\.forName\("com\.bensanzone\.fuelmap\.GoogleMapHost"\)/);
  // 0.0.582/583: getMethod only finds public methods and create wasn't public, so the map was never made.
  // The lookup must find create whatever its access, and create must be what it looks up.
  assert.match(host, /getDeclaredMethod\("create", Activity\.class, boolean\.class\)/);
  assert.match(host, /setAccessible\(true\)/);
  assert(!/getMethod\(/.test(host), 'getMethod misses non-public methods');
  assert.match(google, /public static MapHost create\(Activity a, boolean dark\)/);
  assert.match(java, /public String gmapStatus\(\) \{ return MapHost\.Factory\.status; \}/);
  assert(!/com\.google\.android\.gms/.test(java + host), 'shared code never names the Maps SDK (the Libre build has none)');
  assert.match(google, /isGooglePlayServicesAvailable/);
  assert.match(google, /setAllGesturesEnabled\(false\)/);
  const manifest = fs.readFileSync(path.join(__dirname, '../flavors/google/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /com\.google\.android\.geo\.API_KEY" android:value="\$\{gasketMapsKey\}"/);
  const gradle = fs.readFileSync(path.join(__dirname, '../build.gradle'), 'utf8');
  assert.match(gradle, /googleImplementation 'com\.google\.android\.gms:play-services-maps:/);
  assert(!/^\s*implementation 'com\.google\.android\.gms/m.test(gradle), 'Play services only in the Google build');
  assert.match(gradle, /System\.getenv\('GASKET_MAPS_KEY'\)/);
  assert(!/AIza[0-9A-Za-z_-]{20,}/.test(gradle + manifest + java), 'no key in the repository');
  // 0.0.587: labels, dots and lines drawn by Google's map itself (gmirror.js), sent through one bridge call,
  // parsed off the main thread and applied on it in order; the page's copies hidden but still tappable.
  const gm = fs.readFileSync(path.join(__dirname, '../assets/web/gmap.js'), 'utf8');
  assert(html.indexOf('src="gmirror.js"') > html.indexOf('src="gmap.js"') && html.indexOf('src="gmirror.js"') < html.indexOf('src="app.js"'));
  assert.match(gm, /GMirror\.start\(map, N\)/);
  assert.match(gm, /GMirror\.refresh\(\)/);
  assert.match(css, /html\.gmap-on \.gm-mirror \{ filter: opacity\(0\) !important; \}/);
  assert.match(java, /@JavascriptInterface public void gmapOverlay\(final String json\)/);
  const bridge = java.slice(java.indexOf('public void gmapOverlay('), java.indexOf('public void gmapOverlay(') + 900);
  assert(bridge.indexOf('prepareOverlay(json)') < bridge.indexOf('main.post('), 'decoded on the bridge thread, applied on the main thread');
  assert.match(bridge, /if \(mapHost == h\) h\.applyOverlay\(prepared\)/);
  assert.match(host, /Object prepareOverlay\(String json\) throws Exception;/);
  assert.match(host, /void applyOverlay\(Object prepared\);/);
  assert.match(java, /@JavascriptInterface public void gmapMotion\(final boolean on\)/);
  assert.match(java, /preferredDisplayModeId = best\.getModeId\(\)/);
  assert.match(java, /super\.onPause\(\);\s*pageMotion = false; nativeMotion\(false\);[^\n]*\n\s*setFastRefresh\(false\);/);
  // 0.0.593: drags and pinches over the map handed to Google's map; taps stay with the page
  assert.match(java, /if \(mapHost != null\) web\.setOnTouchListener\(this::onWebTouch\);/);
  assert.match(java, /@JavascriptInterface public boolean gmapGrab\(\)/);
  assert.match(java, /mapGrabAt < ev\.getDownTime\(\)/, 'only the page\'s word for this touch counts');
  assert.match(java, /cancel\.setAction\(android\.view\.MotionEvent\.ACTION_CANCEL\);\s*web\.onTouchEvent\(cancel\);/, 'Leaflet gets a cancel');
  assert.match(java, /float slop = 3f \* getResources\(\)\.getDisplayMetrics\(\)\.density;/, 'Leaflet\'s own 3 px drag threshold: a tap stays a tap');
  assert.match(java, /js\("window\.GMap&&GMap\.follow\(" \+ lat/);
  assert.match(java, /public void moving\(double lat, double lng, float zoom\) \{ nativeMoving\(lat, lng, zoom\); \}/, 'live camera moves reach the page');
  assert.match(java, /now - liveFollowAt < LIVE_FOLLOW_MS/, 'throttled'); assert.match(java, /zoom \+ ",1\)"\)/, 'as live follows');
  assert.match(java, /setFastRefresh\(pageMotion \|\| nativeMotion\)/);
  const gHost = fs.readFileSync(path.join(__dirname, "../flavors/google/java/com/bensanzone/fuelmap/GoogleMapHost.java"), "utf8");
  for (const k of ['setScrollGesturesEnabled(true)', 'setZoomGesturesEnabled(true)', 'REASON_GESTURE', 'setOnCameraIdleListener', 'setOnCameraMoveListener', 'listener.moving(', 'setOnMarkerClickListener(mk -> true)', 'maxZoomPreference(20f)', '.rotateGesturesEnabled(false).tiltGesturesEnabled(false)']) assert(gHost.includes(k), k);
  // 0.0.594: Google's markers pop, sway, glide and shrink about their dots; a new picture never leaves a gap
  for (const k of ['ANIMATOR_DURATION_SCALE', 'Choreographer.getInstance().postFrameCallback(tick)', 'Bitmap.createScaledBitmap(pic, w, h, true)',
    'a.m.setRotation(', 'offset(n, at, dx, dy)', 'old.type = SWAP', 'SWAP_MS = 200', 'zIndex(z + 0.5f)', 'old.with = a', 'a.n.setZIndex(a.z)', 'dying.put(id, a)', 'readAnimOn();']) assert(gHost.includes(k), k);
  const gmSrc = fs.readFileSync(path.join(__dirname, '../assets/web/gmirror.js'), 'utf8');
  assert(/if \(l instanceof L\.Tooltip\) \{ d\.item\.an = 'l'; d\.item\.c = \[/.test(gmSrc), 'bubbles marked with their center from the dot');
  assert(gmSrc.includes("l.options.pane === 'tdots') d.item.an = 'd'"), 'station dots marked');
  const iface = fs.readFileSync(path.join(__dirname, '../src/com/bensanzone/fuelmap/MapHost.java'), 'utf8');
  assert(/void listen\(Listener l\);/.test(iface) && /boolean touchable\(\);/.test(iface));
  for (const k of ['addMarker(', 'addPolyline(', 'addPolygon(', 'addCircle(', 'BitmapDescriptorFactory.fromBitmap(', '.anchor(u, v)', 'waiting.add(']) assert(google.includes(k), k);
  const mirror = fs.readFileSync(path.join(__dirname, '../assets/web/gmirror.js'), 'utf8');
  assert(!/com\.google|AIza/.test(mirror));
}
// 0.0.593: Google's map takes the gesture; Leaflet follows where it stopped, without sending it back.
{
  const r = recorder(), { GMap, root } = load(r.n, 24), map = fakeMap();
  const seen = [];
  map.options = { zoomSnap: 0.5 };
  map.setView = (c, z) => { seen.push(['setView', map.options.zoomSnap]); map.center = c; map.zoom = z; map.fire('movestart'); map.fire('move'); map.fire('zoom'); map.fire('moveend'); };
  map.on('dragstart', () => seen.push(['dragstart'])); map.on('dragend', () => seen.push(['dragend']));
  GMap.attach(map, false);
  const sent = r.of('gmapCamera').length;
  // a target and zoom as Google reports it: Leaflet's center is the point 58 px below it (the logo padding)
  const t = GMap.target(map, { lat: 35.2, lng: -91.7 }, 13.37, [0, 0, 0, 116]);
  assert.equal(GMap.follow(t.lat, t.lng, 13.37), true);
  assert(Math.abs(map.center.lat - 35.2) < 1e-9 && Math.abs(map.center.lng + 91.7) < 1e-9, 'Leaflet centers where Google shows: ' + JSON.stringify(map.center));
  assert.equal(map.zoom, 13.37, 'Google\'s exact zoom');
  assert.deepEqual(seen, [['dragstart'], ['setView', 0], ['dragend']], 'a drag for the app (Search this area), zoom unsnapped for that move');
  assert.equal(map.options.zoomSnap, 0.5, 'snap restored');
  assert.equal(r.of('gmapCamera').length, sent, 'nothing sent back to Google');
  map.center = { lat: 35.3, lng: -91.7 }; map.fire('move');
  assert.equal(r.of('gmapCamera').length, sent + 1, 'the page\'s own moves are sent again after');
  assert.equal(GMap.follow(NaN, 1, 2), false);
  // 0.0.599: live follows while Google's map is still moving: at most one per 150 ms (a busy page doesn't queue them);
  // the follow when it stops isn't live (gmirror then sends the dots' new sizes)
  assert.equal(GMap.follow(t.lat, t.lng, 13.4, 1), true); assert.equal(GMap.live(), true, 'live during the gesture');
  assert.equal(GMap.follow(t.lat, t.lng, 13.5, 1), false, 'a second live follow within 150 ms is skipped');
  assert.equal(map.zoom, 13.4);
  assert.equal(GMap.follow(t.lat, t.lng, 13.5), true); assert.equal(GMap.live(), false, 'the stop is not live'); assert.equal(map.zoom, 13.5);
  assert.equal(r.of('gmapCamera').length, sent + 1, 'live follows send nothing back either');

  // A touch on the map is offered; on Leaflet's controls, with dragging off, or while drawing, it isn't.
  const grabs = [], listeners = {};
  const r2 = recorder(); r2.n.gmapGrab = () => { grabs.push(1); return true; };
  const { GMap: G2, root: root2 } = load(r2.n, 24), m2 = fakeMap();
  let dragOn = true; const body = { classList: { contains: (c) => c === 'draw-on' && drawing } }; let drawing = false;
  m2.dragging = { enabled: () => dragOn };
  m2.getContainer = () => ({ addEventListener: (n, fn, o) => { listeners[n] = { fn, o }; } });
  root2.document = { body };
  G2.attach(m2, false);
  assert(listeners.touchstart && listeners.touchstart.o.passive && listeners.touchstart.o.capture, 'a passive capture listener');
  const target = (inControls) => ({ closest: (sel) => sel === '.leaflet-control-container' && inControls ? {} : null });
  listeners.touchstart.fn({ target: target(false) }); assert.equal(grabs.length, 1, 'on the map: offered');
  listeners.touchstart.fn({ target: target(true) }); assert.equal(grabs.length, 1, 'on a map control: not');
  dragOn = false; listeners.touchstart.fn({ target: target(false) }); assert.equal(grabs.length, 1, 'dragging off: not');
  dragOn = true; drawing = true; listeners.touchstart.fn({ target: target(false) }); assert.equal(grabs.length, 1, 'drawing an area: not');
  // an older app without gmapGrab: no listener, nothing breaks
  const m3 = fakeMap(); let added = 0; m3.getContainer = () => ({ addEventListener: () => { added++; } });
  load(recorder().n, 24).GMap.attach(m3, false);
  assert.equal(added, 0);
}
// Owner on 0.0.624: Google's state names overlapped the route and markers; on 0.0.625: use Google's own light and dark
// maps. Light = Google's light map with state, country, neighborhood, parcel and point-of-interest names hidden (roads
// and towns kept); dark = Google's dark scheme with no JSON style (a JSON style turns it off), so its names show.
// A map ID (cloud styles for both) replaces the JSON style when set; empty by default.
{
  const g = fs.readFileSync(path.join(__dirname, '../flavors/google/java/com/bensanzone/fuelmap/GoogleMapHost.java'), 'utf8');
  const javaString = (name) => {
    const m = g.match(new RegExp('static final String ' + name + ' =([\\s\\S]*?);\\r?\\n'));
    assert(m, name + ' style');
    return [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((x) => JSON.parse('"' + x[1] + '"')).join('');
  };
  const hide = JSON.parse('[' + javaString('HIDE') + ']');
  const off = (rules, type) => rules.some((r) => r.featureType === type && r.elementType === 'labels' && r.stylers.some((s) => s.visibility === 'off'));
  for (const t of ['administrative.province', 'administrative.country', 'administrative.neighborhood', 'poi']) assert(off(hide, t), t + ' names hidden');
  for (const t of ['administrative.locality', 'road', 'road.highway', 'water']) assert(!hide.some((r) => r.featureType === t), t + ' kept as Google draws it');
  assert(!hide.some((r) => r.stylers.some((s) => s.color)), 'Google\'s own colors');
  assert(!/static final String DARK/.test(g), 'no colors of our own for dark mode');
  assert.equal(javaString('MAP_ID'), '', 'no map ID until the owner makes one');
  // style(): light gets the JSON style, dark clears it before Google's dark scheme; a map ID skips JSON styling
  const style = g.slice(g.indexOf('static void style(GoogleMap m, boolean dark)'), g.indexOf('@Override public void dark('));
  assert(/if \(MAP_ID\.isEmpty\(\)\) \{/.test(style));
  assert(/if \(!dark\) \{[\s\S]*ok = m\.setMapStyle\(new MapStyleOptions\("\[" \+ HIDE \+ "\]"\)\)/.test(style));
  assert(/if \(!ok\) m\.setMapStyle\(null\);/.test(style), 'dark (or a refused style): no JSON style');
  assert(style.indexOf('setMapColorScheme(dark ? MapColorScheme.DARK : MapColorScheme.LIGHT)') > style.indexOf('setMapStyle(null)'), 'scheme after the style is cleared');
  assert.equal((g.match(/setMapColorScheme\(/g) || []).length, 1, 'only inside style()');
  assert.equal((g.match(/if \(!MAP_ID\.isEmpty\(\)\) o\.mapId\(MAP_ID\);/g) || []).length, 2, 'main map and the small maps\' hidden map');
  assert(/style\(m, this\.dark\);/.test(g) && /if \(map != null\) style\(map, d\);/.test(g) && /style\(m, s\.dark\); snapStyle =/.test(g));
  assert(/import com\.google\.android\.gms\.maps\.model\.MapStyleOptions;/.test(g));
}

console.log('Google map: follows Leaflet with logo padding, OSM without a native map, Google build only; gestures on Google\'s map, Leaflet follows');
