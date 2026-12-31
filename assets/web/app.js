/* Gasket — UI logic. Talks to the Android shell through window.Native. */
(function () {
  'use strict';
  var P = window.Pricing;
  if(window.GasketStartup)GasketStartup.stage('Loading your garage and settings…');
  var $ = function (id) { return document.getElementById(id); };

  // ---------- native bridge (with a browser stand-in for testing) ----------
  var N = window.Native || (function () {
    var mem = {};
    // a restored backup survives the restart, as it does in the app's storage
    try { var rs = sessionStorage.getItem('standinRestored'); if (rs) { mem = JSON.parse(rs); sessionStorage.removeItem('standinRestored'); } } catch (e) { }
    return {
      loadSettings: function () { return mem.s || ''; }, saveSettings: function (j) { mem.s = j; },
      loadCache: function () { return mem.c || ''; }, saveCache: function (j) { mem.c = j; },
      callsThisMonth: function () { return 0; }, certFingerprint: function () { return 'BROWSER-TEST'; },
      routeCallsThisMonth: function () { return 0; },
      packageName: function () { return 'com.bensanzone.fuelmap'; },
      locate: function () { setTimeout(function () { window.onLocation(34.7450, -92.2900, 30); }, 300); },
      haptic: function () {}, tick: function () {}, setStatusBarDark: function () {},
      pickTextFile: function (req) { setTimeout(function () { var m = window.__mocks && window.__mocks.pick; window.onNativeResult(req, m ? { body: m } : { cancelled: true }); }, 30); },
      openUrl: function (u) { window.__lastUrl = u; },
      navigate: function (lat, lng, id) { console.log('navigate', lat, lng, id); window.__lastNav = [lat, lng, id]; },
      openInOtherApp: function (lat, lng) { console.log('geo', lat, lng); },
      siteSearch: function (key, req, argsJson) {
        var a = JSON.parse(argsJson), lat = a.lat, lng = a.lng;
        if (window.__siteMock) { var mr = window.__siteMock(key, a); if (mr) { window.onSiteProgress && onSiteProgress(key, req, 1, 2); return setTimeout(function () { window.onSiteResult(key, req, mr); }, (key === 'gmaps' && window.__gmapsDelay) || 60); } }
        setTimeout(function () {
          if (key === 'murphy') return window.onSiteResult('murphy', req, window.__muMock || { stores: [{ id: 1111, storeNumber: 2222, chainName: 'Murphy USA',
            address: '1 Test Dr', city: 'Testville', state: 'AR', zip: '72000', latitude: lat - 0.02, longitude: lng + 0.015, closeDate: '',
            gasPrices: [{ fuelType: 'Regular', price: 2.839, lastUpdateUtc: new Date().toISOString() }, { fuelType: 'PremiumNoEthanol', price: 3.899, lastUpdateUtc: new Date().toISOString() }] }] });
          window.onSiteResult('walmart', req, window.__wmMock || { stores: [{ id: '1234', name: 'Test Supercenter', geo: { latitude: lat + 0.01, longitude: lng - 0.01 },
            address: { addressLineOne: '1 Test St', city: 'Testville', state: 'AR', postalCode: '72000' },
            fuel: { metadata: { dateCreated: new Date().toISOString() }, prices: [{ name: 'UNLEAD', displayName: 'Unleaded', price: 2.879 }, { name: 'DIESEL', displayName: 'Diesel', price: 3.599 }] } }] });
        }, 150);
      },
      siteVerify: function (k) { window.__verifyOpened = k; },
      siteRead: function (req, key, args) { window.__siteRead = (window.__siteRead || []).concat([{ key: key, url: JSON.parse(args).url }]); setTimeout(function () { var m = window.__mocks && window.__mocks.siteRead; window.onNativeResult(req, m ? m(key, JSON.parse(args)) : { error: 'No Native bridge' }); }, 80); },
      restMapsChoose: function(req,args){setTimeout(function(){var m=window.__mocks&&window.__mocks.restMapsChoose;window.onNativeResult(req,m?m(JSON.parse(args)):{closed:true});},20);},
      siteShow: function (req, key, args) { window.__siteShown = { key: key, url: JSON.parse(args).url }; setTimeout(function () { var m = window.__mocks && window.__mocks.siteShow; window.onNativeResult(req, m ? m(key, JSON.parse(args)) : { closed: true }); }, 60); },
      saveLog: function (t) { mem.log = t; }, loadLog: function () { return mem.log || ''; },
      shareText: function (subj, t) { window.__shared = { subject: subj, text: t }; },
      saveAndShare: function (req, name, mime, t, subj) { window.__saved = { name: name, text: t }; window.__shared = { subject: subj, file: name }; setTimeout(function () { window.onNativeResult(req, { path: 'Downloads/Gasket/' + name }); }, 30); },
      saveAndShareBytes: function (req, name, mime, b64, subj, t) { window.__saved = { name: name, mime: mime, b64: b64, text: t }; window.__shared = { subject: subj, file: name, text: t }; setTimeout(function () { window.onNativeResult(req, { path: 'Downloads/Gasket/' + name }); }, 30); },
      backupAll: function (req, name) { window.__backupName = name; setTimeout(function () { window.onNativeResult(req, { path: 'Downloads/Gasket/' + name, prefs: 5, kv: 42 }); }, 30); },
      pickAndRestore: function (req) { setTimeout(function () { window.onNativeResult(req, window.__mocks && window.__mocks.restoreFile ? standinRestore(window.__mocks.restoreFile) : window.__restoreMock || { cancelled: true }); }, 30); },
      saveDownload: function (name, mime, t) { window.__saved = { name: name, text: t }; return 'Downloads/Gasket/' + name; },
      appVersion: function () { return 'test'; },
      kvGet: function (ns, k) { var m = window.__kv = window.__kv || {}; return m[ns + '|' + k] || ''; },
      kvPut: function (ns, k, v) { var m = window.__kv = window.__kv || {}; m[ns + '|' + k] = v; },
      kvClear: function (ns) { var m = window.__kv = window.__kv || {}, n = 0; Object.keys(m).forEach(function (x) { if (x.indexOf(ns + '|') === 0) { delete m[x]; n++; } }); return n; },
      routeCallsThisMonth: function () { return 0; },
      placesFind: function (req, key, q, lat, lng, bias, radius) { setTimeout(function () { var m = window.__mocks && window.__mocks.find; window.onNativeResult(req, m ? { body: JSON.stringify(m(q, lat, lng, radius)) } : { error: 'No find mock' }); }, 50); },
      resolveLink: function (req, url) { setTimeout(function () { window.onNativeResult(req, (window.__mocks && window.__mocks.link) || { url: url }); }, 50); },
      // HERE toll prices: tests answer through __mocks.here(query); the monthly count/cap as the native side keeps them
      hereCallsThisMonth: function () { return window.__hereCalls || 0; },
      fetchHere: function (req, key, query, cap) { setTimeout(function () { var m = window.__mocks && window.__mocks.here; if (cap > 0 && (window.__hereCalls || 0) >= cap) return window.onNativeResult(req, { error: 'Monthly HERE routing lookup cap reached (' + window.__hereCalls + '/' + cap + ').', code: 'here_cap' }); window.__hereCalls = (window.__hereCalls || 0) + 1; var v = m && m(query, key); window.onNativeResult(req, v && v.__error ? { error: v.__error } : m ? { body: JSON.stringify(v) } : { error: 'offline' }); }, 30); },
      fetchFuel: function (req, path, key) { setTimeout(function () { var m = window.__mocks && window.__mocks.fuel; window.onNativeResult(req, m ? m(path, key) : { error: 'offline' }); }, 30); },
      fetchImage: function (req, url) { setTimeout(function () { var m = window.__mocks && window.__mocks.image; window.onNativeResult(req, m ? m(url) : { error: 'offline' }); }, 30); },
      saveCarImage: function (req, url, name) { window.__savedCarImage = { url: url, name: name }; setTimeout(function () { window.onNativeResult(req, window.__mocks && window.__mocks.saveCarImage || { path: 'Downloads/Gasket/' + name }); }, 30); },
      fetchIcon: function (req, url) { setTimeout(function () { var m = window.__mocks && window.__mocks.icon; window.onNativeResult(req, m ? m(url) : { error: 'offline' }); }, 20); },
      epaArchive: function (req, path) { setTimeout(function () { var m = window.__mocks && window.__mocks.epaArchive; window.onNativeResult(req, m ? m(path) : { error: 'offline' }); }, 30); },
      serverKeys: function () { var m = window.__mocks && window.__mocks.serverKeys; return JSON.stringify({ ids: m || [], at: m ? Date.now() : 0 }); },
      serverKeysFetch: function (req, url, token) { setTimeout(function () { var m = window.__mocks && window.__mocks.serverKeysFetch; window.onNativeResult(req, m ? m(url, token) : { error: 'network', code: 'network' }); }, 20); },
      serverKeysClear: function (req) { if (window.__mocks) window.__mocks.serverKeys = null; setTimeout(function () { window.onNativeResult(req, {}); }, 5); },
      fetchKeyed: function (req, id) { setTimeout(function () { var m = window.__mocks && window.__mocks.keyed; window.onNativeResult(req, m ? m(id) : { error: 'No key for this road list', code: 'nokey' }); }, 20); },
      fetchJson: function (req, url) { setTimeout(function () { var m = window.__mocks && (/air-quality-api\.open-meteo/.test(url) ? window.__mocks.aq : /api\.open-meteo/.test(url) ? window.__mocks.wx : /api\.weather\.gov/.test(url) ? window.__mocks.nws : /nominatim/.test(url) ? window.__mocks.osm : /geo\.dot\.gov/.test(url) ? window.__mocks.hpms : /exxon\.com/.test(url) ? window.__mocks.xom : /nlr\.gov/.test(url) ? window.__mocks.afdc : /vpic\.nhtsa/.test(url) ? window.__mocks.vpic : /api\.nhtsa\.gov\/vehicles\/byYmmt/.test(url) ? window.__mocks.nhtsaPic : /api\.nhtsa\.gov\/products\/vehicle\/models/.test(url) ? window.__mocks.nhtsaModels : /commons\.wikimedia/.test(url) ? window.__mocks.commons : /en\.wikipedia/.test(url) ? window.__mocks.wikipedia : /api\.nhtsa/.test(url) ? window.__mocks.recalls : /ionna\.com|blinknetwork\.com/.test(url) ? window.__mocks.evnet : /rvparky\.com/.test(url) ? window.__mocks.rvparky : window.__mocks.epa); var v = m && m(url); window.onNativeResult(req, v && v.__error ? { error: v.__error } : m ? { body: typeof v === 'string' && /ionna\.com|blinknetwork\.com/.test(url) ? v : JSON.stringify(v) } : { error: 'offline' }); }, 50); },
      restImagery: function(req,kind,lat,lng){setTimeout(function(){var m=window.__mocks&&window.__mocks.restImagery;window.onNativeResult(req,m?m(kind,lat,lng):{error:'Imagery unavailable offline'});},20);},
      computeRoute: function (req, key, body, cap) { setTimeout(function () { var m = window.__mocks && window.__mocks.route; window.onNativeResult(req, m ? { body: JSON.stringify(m(JSON.parse(body))) } : { error: 'No route mock' }); }, 80); },
      routeSearch: function (req, key, jobs) { var jl = JSON.parse(jobs); window.__progSeen = []; jl.forEach(function (_, i) { setTimeout(function () { window.onNativeProgress && onNativeProgress(req, i, jl.length); window.__progSeen.push(document.getElementById('tNext') && document.getElementById('tNext').textContent); }, 5 * i); }); setTimeout(function () { var m = window.__mocks && window.__mocks.along; window.onNativeResult(req, m ? m(JSON.parse(jobs)) : { results: [], errors: [] }); }, 5 * jl.length + 40); },
      search: function (req, key, queries, lat1, lng1, lat2, lng2) { window.__searchCalls = (window.__searchCalls || 0) + 1; setTimeout(function () { var m = window.__mocks && window.__mocks.search; window.onSearchResult(req, m ? m(JSON.parse(queries), [lat1, lng1, lat2, lng2]) : { places: [], errors: ['No Native bridge'], calls: 0 }); }, 200); }
    };
    /** What MainActivity.readBackup does, for the browser: settings and the map cache from a full-backup file (any app's). */
    function standinRestore(text) {
      var d; try { d = JSON.parse(text); } catch (e) { return { error: 'That isn\'t a full backup file.' }; }
      if (!d || d.fullBackup !== 1 || !d.prefs) return { error: 'That isn\'t a full backup file.' };
      var p = d.prefs, kv = 0; Object.keys(d.kv || {}).forEach(function (ns) { kv += Object.keys(d.kv[ns]).length; });
      mem = { s: p.settings ? p.settings.v : '', c: p.cache ? p.cache.v : '' };
      try { sessionStorage.setItem('standinRestored', JSON.stringify(mem)); } catch (e) { }
      return { prefs: Object.keys(p).length, kv: kv, from: d.fromPackage || '' };
    }
  })();

  // ---------- state ----------
  var S = Object.assign({}, P.DEFAULTS);
  try { var saved = JSON.parse(N.loadSettings() || '{}'); S = Object.assign(S, saved); S.brands = Object.assign({}, P.DEFAULTS.brands, saved.brands || {});if(saved.trafficProviderVersion!==1){S.hereTraffic=false;S.googleTraffic=true;S.trafficProviderVersion=1;} } catch (e) {}
  if (window.ServerKeys) ServerKeys.attach(S, N);
  function typedKey(id) { return window.ServerKeys ? ServerKeys.typed(id) : S[id] || ''; }
  function keyHint(id, other) { return window.ServerKeys ? ServerKeys.hint(id, other) : other || ''; }
  S.blacklist = (S.blacklist || []).slice(); S.dieselRisk = Object.assign({}, S.dieselRisk || {});
  // Lookups that can simply be fetched again (recalls, the NHTSA VIN check, versions, Tire Rack's lists, Brave's answers,
  // recall ratings) live in the app's cache, not its settings: Android's "Clear cache" empties them and they load again.
  // Settings, your cars and anything that cost a Google lookup stay in storage.
  var CAR_CACHE = ['recalls', 'recallCheck', 'recallAuto', 'variants', 'tankLookup', 'dcKwLookup'], TIRE_CACHE = ['list', 'sizeLookup', 'fuelNudge', 'tr', 'trims', 'fuelTrims'], lastLookups = '';
  function splitLookups(o) {
    var cc = {};
    (o.cars || []).forEach(function (c) {
      var k = {}, any = false;
      CAR_CACHE.forEach(function (f) { if (c[f] !== undefined) { k[f] = c[f]; delete c[f]; any = true; } });
      if (c.tires) {
        var tk = {};
        TIRE_CACHE.forEach(function (f) { if (c.tires[f] !== undefined) { tk[f] = c.tires[f]; delete c.tires[f]; any = true; } });
        if (c.tires.spare && c.tires.spare.lookup) { tk.spareLookup = c.tires.spare.lookup; delete c.tires.spare.lookup; any = true; }
        k.tires = tk;
      }
      if (any) cc[c.id] = k;
    });
    if (o.recallSev) { cc['*sev'] = o.recallSev; delete o.recallSev; }
    return cc;
  }
  function mergeLookups() {
    try {
      var r = N.kvGet && N.kvGet('lookups', 'cars'), cc = r ? JSON.parse(r).v || {} : {};
      lastLookups = r ? JSON.stringify(cc) : '';
      (S.cars || []).forEach(function (c) {
        var k = cc[c.id]; if (!k) return;
        // Upgrade photo metadata out of the old lookup cache; subsequent saves keep it with the car.
        CAR_CACHE.concat(['pic']).forEach(function (f) { if (c[f] === undefined && k[f] !== undefined) c[f] = k[f]; });
        if (k.tires) {
          c.tires = c.tires || {};
          TIRE_CACHE.forEach(function (f) { if (c.tires[f] === undefined && k.tires[f] !== undefined) c.tires[f] = k.tires[f]; });
          if (k.tires.spareLookup) { c.tires.spare = c.tires.spare || {}; if (!c.tires.spare.lookup) c.tires.spare.lookup = k.tires.spareLookup; }
        }
      });
      if (!S.recallSev && cc['*sev']) S.recallSev = cc['*sev'];
    } catch (e) { }
  }
  mergeLookups();
  function save() {
    if (window.__restoring || window.__erasing) return;   // teardown owns storage, not late background completions
    // a switch changed in Settings goes into your default trip template; nothing else copies S into it (tripprefs.js)
    if (window.TripPrefs && window.__tripPrefsReady && !window.__tripPrefsHeld && !$('settings').classList.contains('hidden')) TripPrefs.settingsSaved(S);
    var o = JSON.parse(JSON.stringify(S)), cc = splitLookups(o), cs = JSON.stringify(cc);
    N.saveSettings(JSON.stringify(o));
    if (cs !== lastLookups && N.kvPut) { try { N.kvPut('lookups', 'cars', JSON.stringify({ t: Date.now(), v: cc })); lastLookups = cs; } catch (e) { } }
    logSetup();
  }
  // Detailed troubleshooting by default; explicit user opt-outs remain honored.
  if (S.debug == null) S.debug = true;
  if (!S.logLevel) S.logLevel = 5;
  if (S.osmPreview == null) S.osmPreview = true;
  function logSetup() {
    if (P.setCents) P.setCents(S.roundCents);
    if (!window.FLog) return;
    FLog.configure(S.debug ? S.logLevel : 0, N.saveLog ? { save: function (t) { N.saveLog(t); }, load: function () { return N.loadLog(); } } : null, ['apiKey', 'nrelKey', 'ocmKey', 'fuelKey', 'hereKey'].map(typedKey).concat(S.companionToken).filter(function (k) { return k && k !== 'DEMO_KEY'; }));
    if(window.VisualDiagnostics)VisualDiagnostics.sync();
  }
  if(window.GasketStartup)GasketStartup.stage('Restoring diagnostic history…');
  logSetup();
  if (window.FLog) FLog.info('app', 'Started Gasket ' + (N.appVersion ? N.appVersion() : ''));

  var me = null;            // {lat,lng,acc}
  var stations = [];        // normalised
  var lastFetch = null;     // {ts, lat, lng, demo}
  // the first start after restoring a full backup: show the restored prices, don't search (no Google lookups)
  var justRestored = location.hash === '#restored';
  if (justRestored) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { }
  var reqId = 0, pending = 0;
  var sortBy = 'price';
  var selectedId = null;
  var markers = {};
  var demo = false;

  // ---------- theme ----------
  var mq = window.matchMedia('(prefers-color-scheme: dark)');
  var tiles;
  function applyTheme() {
    var dark = mq.matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    N.setStatusBarDark(dark);
    if (tiles) map.removeLayer(tiles);
    tiles = null;
    // Google build: Google's own map under the page instead of OpenStreetMap tiles (gmap.js); false = keep OSM.
    if (window.GMap && GMap.attach(map, dark)) return;
    tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, className: 'osm-tiles',
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
  }
  window.setInsets = function (t, b) {
    var r = document.documentElement.style;
    r.setProperty('--st', t + 'px'); r.setProperty('--sb', b + 'px');
  };

  // ---------- map ----------
  var map = L.map('map', { zoomControl: false, attributionControl: true, tap: false, zoomSnap: 0.5 }).setView([36.5, -92.5], 5);
  applyTheme();
  if (mq.addEventListener) mq.addEventListener('change', function () { applyTheme(); render(); });
  var meMarker = null, meCircle = null;
  var movedByUser = false;
  // stations: a dot on each (one canvas, shared with the trip map) and a price bubble beside it where there's room
  if (!map.getPane('tdots')) { var dpn = map.createPane('tdots'); dpn.style.zIndex = 590; }
  var dotsRenderer = L.canvas({ padding: 0.3, pane: 'tdots', tolerance: 8 });
  if (!map.getPane('tleaders')) { var lpn = map.createPane('tleaders'); lpn.style.zIndex = 585; lpn.style.pointerEvents = 'none'; }
  var dotLayer = L.layerGroup().addTo(map), bubLayer = L.layerGroup().addTo(map), leadLayer = L.layerGroup(), bubs = {}, bubOrder = [], bubT = 0;
  // the canvas is made once, now, so the first trip doesn't pay for it
  setTimeout(function () { L.circleMarker([0, 0], { renderer: dotsRenderer, pane: 'tdots', radius: 0, opacity: 0, fillOpacity: 0, interactive: false }).addTo(map); }, 600);
  map.on('movestart', function (e) { if (e && e.originalEvent) movedByUser = true; });
  map.on('dragstart zoomstart', function () { movedByUser = true; });
  map.on('moveend', function () {
    if (!movedByUser) return;
    var c = map.getCenter();
    var ref=lastFetch||me;
    var far = !ref || P.haversineMi(c.lat, c.lng, ref.lat, ref.lng) > Math.max(2, S.radiusMi * 0.45);
    $('btnArea').classList.toggle('hidden', !far);
  });
  map.on('click', function () { closeDetail(); setListOpen(false); });
  // one redraw per gesture: a zoom fires zoomend and moveend together
  var renderT = 0; map.on('zoomend moveend resize', function () { clearTimeout(renderT); renderT = setTimeout(render, 0); });

  // ---------- grade selector ----------
  // ---------- fuel mode: gas & diesel, electric or hydrogen (the pill left of the top bar's selector) ----------
  var MODES = [['gas', '⛽', 'Gas & diesel', 'Station prices after your discounts'], ['ev', '⚡', 'Electric', 'Chargers for your plug'], ['h2', 'H₂', 'Hydrogen', 'Fuel-cell stations and what\'s in reach']];
  function altMode() { return S.fuelMode === 'ev' || S.fuelMode === 'h2'; }
  function syncPill() {
    var b = $('btnMode'), m = MODES.filter(function (x) { return x[0] === (S.fuelMode || 'gas'); })[0] || MODES[0];
    if (!b) return; b.textContent = m[1]; b.className = 'mode-pill m-' + m[0]; b.setAttribute('aria-label', 'Fuel: ' + m[2].toLowerCase());
  }
  function setMode(m) {
    m = m === 'ev' || m === 'h2' ? m : 'gas';
    if ((S.fuelMode || 'gas') === m) return;
    S.fuelMode = m; save(); apiCount(); if (window.FLog) FLog.info('app', 'Fuel mode: ' + m);
    closeDetail(); syncPill(); buildGrades(); render();
    if (window.AltFuel) AltFuel.modeChanged();
  }
  function openModeMenu() {
    var old = $('modeMenu'); if (old) { old.remove(); return; }
    var r = $('btnMode').getBoundingClientRect(), cur = S.fuelMode || 'gas';
    var mm = document.createElement('div'); mm.id = 'modeMenu'; mm.className = 'mode-menu'; mm.setAttribute('role', 'menu');
    mm.style.top = Math.round(r.bottom + 6) + 'px'; mm.style.left = Math.round(Math.max(8, r.left)) + 'px';
    mm.innerHTML = MODES.map(function (x) { return '<button type="button" role="menuitemradio" aria-checked="' + (x[0] === cur) + '" class="' + (x[0] === cur ? 'on' : '') + '" data-mode="' + x[0] + '"><span class="mi m-' + x[0] + '">' + x[1] + '</span><span><b>' + x[2] + '</b><small>' + x[3] + '</small></span></button>'; }).join('') +
      '<button type="button" class="mm-opts" data-mode-opts="1">EV & hydrogen options…</button>';
    document.body.appendChild(mm);
    var close = function () { mm.remove(); document.removeEventListener('pointerdown', away, true); };
    var away = function (e) { if (!mm.contains(e.target) && e.target !== $('btnMode')) close(); };
    setTimeout(function () { document.addEventListener('pointerdown', away, true); }, 0);
    mm.onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return; close();
      if (b.dataset.modeOpts) { if (window.AltFuel) AltFuel.open(); return; }
      setMode(b.dataset.mode);
    };
  }
  $('btnMode').onclick = openModeMenu;
  function buildGrades() {
    var g = $('grades'); g.innerHTML = '';
    syncPill();
    if (altMode() && window.AltFuel) { AltFuel.seg(g); return; }   // electric: charger speed; hydrogen: pressure
    Object.keys(P.GRADES).forEach(function (k) {
      var b = document.createElement('button');
      b.textContent = k === 'midgrade' ? 'Mid' : k === 'premium' ? 'Prem' : P.GRADES[k].label;
      if (k === 'regular') b.innerHTML = '<span class="g-long">' + P.GRADES[k].label + '</span><span class="g-short">Reg</span>';   // short on narrow phones
      b.className = S.grade === k ? 'on' : '';
      b.onclick = function () { S.grade = k; save(); buildGrades(); render(); if (selectedId) openDetail(selectedId); };
      g.appendChild(b);
    });
  }

  // ---------- status / toast ----------
  function status(msg, err) { var s = $('status'); s.textContent = msg; s.classList.toggle('err', !!err); }
  var toastT;
  window.toast = function (msg) {
    var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.add('hidden'); }, 3200);
  };
  /**
   * "Still working" over a map or any box: grayed out, with a progress bar and percentage. It only shows if the work
   * takes longer than 0.75 s — a CSS delay, so it appears even while the screen is busy. h.set(frac or null, label); h.done().
   */
  function loader(host, label, opts) {
    opts = opts || {};
    var el = document.createElement('div');
    el.className = 'ld-ov' + (opts.fixed ? ' fixed' : '') + (opts.now ? ' now' : '');
    el.innerHTML = '<div class="ld-card"><div class="ld-lab"></div><div class="ld-row"><span class="ld-bar"><i></i></span><b class="ld-pct"></b></div></div>';
    host.appendChild(el);
    var h = {
      el: el, live: true,
      set: function (f, lab) {
        if (!h.live) return h;
        if (lab != null) el.querySelector('.ld-lab').textContent = lab;
        if (f == null) { el.classList.add('ind'); el.querySelector('.ld-pct').textContent = ''; return h; }
        var p = Math.max(0, Math.min(100, Math.round(f * 100)));
        el.classList.remove('ind'); el.querySelector('.ld-bar i').style.transform = 'scaleX(' + (p / 100) + ')'; el.querySelector('.ld-pct').textContent = p + '%';
        return h;
      },
      done: function () { if (!h.live) return; h.live = false; el.classList.add('out'); setTimeout(function () { el.remove(); }, 220); }
    };
    return h.set(opts.frac != null ? opts.frac : null, label || 'Loading');
  }
  function ago(ts) {
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60); return h < 48 ? h + ' h ago' : Math.round(h / 24) + ' days ago';
  }
  function refreshStatus() {
    if (pending) return;
    if (!lastFetch) { status(me ? 'Ready' : 'Finding you…'); return; }
    var visible = visibleStations(), priced = visible.filter(function (s) { return s.prices[S.grade]; }).length;
    var msg = (demo ? 'DEMO data · ' : '') + visible.length + ' stations · ' + priced + ' priced · ' + ago(lastFetch.ts);
    status(msg);
  }
  setInterval(refreshStatus, 30000);
  /** One shared meter for enabled providers. Each row retains its real quota period. */
  function apiCount() {
    var el = $('apiCount'); if (!el) return;
    var g = !!S.apiKey, h = !!S.hereKey, rows = [], extra=window.ChargerData?ChargerData.meterRows():[],multiple=Number(g)+Number(h)+extra.length>1;
    var gn = N.callsThisMonth(), gc = Number(S.monthlyCap) || 0, hn = N.hereCallsThisMonth ? N.hereCallsThisMonth() : 0, hc = S.hereMonthlyCap == null ? 2000 : Math.max(0, parseInt(S.hereMonthlyCap, 10) || 0);
    var row = function (tag, text, title, high,provider) { return '<span class="apic-r' + (high ? ' hi' : '') + '" data-provider="'+provider+'" title="' + esc(title) + '" aria-label="'+esc((tag?tag+' ':'')+text+'. '+title)+'">' + (tag ? '<b>' + tag + '</b>' : '') + esc(text) + '</span>'; };
    if (g) rows.push(row(multiple ? 'G' : '', gn+' / '+(gc||'∞'), 'Google lookups this month', gc>0&&gn>=gc*.85,'google'));
    if (h) rows.push(row(multiple ? 'H' : 'HERE', hn+' / '+(hc||'∞'), 'HERE routing lookups this month', hc>0&&hn>=hc*.85,'here'));
    extra.forEach(function(r){rows.push(row(r.tag,r.text,r.title,r.high,r.provider));});
    var html = rows.join('');
    if (el.innerHTML !== html) el.innerHTML = html;
    el.classList.toggle('two', rows.length===2);el.classList.toggle('multi',rows.length>2);
    el.title = 'API usage · Google/HERE: month · DOE: rolling hour/day · OCM: rolling 24 hours';
    el.classList.remove('hi');
    el.classList.toggle('hidden', !rows.length); document.body.classList.toggle('api-meter', !!rows.length);
    document.body.style.setProperty('--api-space',rows.length?Math.max(56,Math.ceil(el.getBoundingClientRect().height)+27)+'px':'0px');
    if(window.Tasks)Tasks.layout();
  }
  window.__apiCount = apiCount;
  apiCount(); setInterval(apiCount, 4000);

  // ---------- location ----------
  var firstFix = true, located = false, locatedWait = [];
  function markLocated() { if (located) return; located = true; var q = locatedWait; locatedWait = []; q.forEach(function (f) { try { f(); } catch (e) {} });
    // 0.0.595: the loading screen lifts once the stations around you are drawn (render + placeBubs' 40 ms)
    if (window.GasketStartup && GasketStartup.release) setTimeout(function () { GasketStartup.release('location'); }, 120); }
  function whenLocated(fn) { if (located) fn(); else locatedWait.push(fn); }
  window.onLocation = function (lat, lng, acc) {
    me = { lat: lat, lng: lng, acc: acc };
    $('btnLocate').classList.add('live');
    if (!meMarker) {
      meMarker = L.marker([lat, lng], { icon: L.divIcon({ className: 'pin', html: '<div class="me-dot" style="transform:translate(-50%,-50%)"></div>' }), interactive: false, zIndexOffset: -1000 }).addTo(map);
      meCircle = L.circle([lat, lng], { radius: acc, stroke: false, fillColor: '#1a73e8', fillOpacity: 0.10, interactive: false }).addTo(map);
    } else { meMarker.setLatLng([lat, lng]); meCircle.setLatLng([lat, lng]).setRadius(acc); }
    if (firstFix) {
      firstFix = false;
      movedByUser = false;
      map.setView([lat, lng], zoomForRadius(S.radiusMi));
      markLocated();
      var fresh = lastFetch && (Date.now() - lastFetch.ts < 30 * 60000) && P.haversineMi(lat, lng, lastFetch.lat, lastFetch.lng) < 3;
      // prices on opening only if you turned that on (each search uses Google lookups); otherwise the last prices stay up
      if (!fresh && S.autoRefresh && !justRestored && (S.apiKey || demo || Object.keys(SITES).some(siteOn))) fetchAround(lat, lng);
      else { render(); if (!fresh && !demo) status(lastFetch ? 'Prices from ' + ago(lastFetch.ts) + ' · tap ↻ for fresh ones' : 'Tap ↻ to get prices nearby'); }
    } else render();
  };
  window.onLocationError = function (msg) { status(msg, true); if (!located) { markLocated(); render(); } };
  function zoomForRadius(mi) { return mi <= 3 ? 14 : mi <= 6 ? 13 : mi <= 12 ? 12 : mi <= 25 ? 11 : 10; }

  // ---------- fetching ----------
  function bbox(lat, lng, mi) {
    var dLat = mi / 69.0, dLng = mi / (69.17 * Math.cos(lat * Math.PI / 180));
    return [lat - dLat, lng - dLng, lat + dLat, lng + dLng];
  }
  // Sources, merged: Google Places (all brands) + each chain's own site (official pump prices).
  var SITES = {
    walmart: { label: 'Walmart', normalize: function (x) { return P.normalizeWalmart(x); }, max: 8 },
    murphy: { label: 'Murphy USA', normalize: function (x) { return P.normalizeMurphy(x); }, max: 25 }
  };
  function siteOn(k) { return !!S.brands[k] && S[k + 'Direct'] !== false && !!N.siteSearch; }
  /** "Walmart", "Walmart and Murphy USA", "A, B and C". */
  function andList(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  /**
   * The Google lookup cap is reached: say so, and which brands were still updated from their own sites (their prices
   * don't use Google lookups): "Only locations already in your phone's storage were updated, for Walmart and Murphy USA."
   */
  function capMsg(err, labels) {
    var m = /\((\d+)\/(\d+)\)/.exec(err || ''), head = 'Monthly Google lookup cap reached' + (m ? ' (' + m[1] + '/' + m[2] + ')' : '') + '.';
    return head + (labels.length ? ' Only locations already in your phone\'s storage were updated, for ' + andList(labels) + '.' : ' Showing prices already in your phone\'s storage.') +
      ' Raise the cap in Settings if you accept possible charges.';
  }
  var gStations = [], official = {}, errs = [];
  var pendingSources = 0, sitePending = {}, siteOk = {};
  function allOfficial() { var a = []; Object.keys(official).forEach(function (k) { a = a.concat(official[k] || []); }); return a; }
  // cells: search exactly these StationStore cells (a drawn area) instead of every cell in bounds.
  function fetchAround(lat, lng, bounds, method, cells) {
    if(pending||job)return;
    $('btnArea').classList.add('hidden');
    $('wmCheck').classList.add('hidden');
    keptStations = false;
    if (demo) { gStations = []; official = {}; receiveGoogle(window.demoPlaces(lat, lng), []); finish(lat, lng); return; }
    var sites = Object.keys(SITES).filter(siteOn);
    var keyless = method!=='api'&&(!S.apiKey||S.keylessRegular||method==='discover')&&window.KeylessGas;
    var useGoogle = !!S.apiKey && !keyless,cellApi=useGoogle&&window.StationStore&&N.fetchStationCell;
    if (!useGoogle && !keyless && !sites.length) { openSettings(true); return; }
    var b = bounds || bbox(lat, lng, S.radiusMi);
    var areas;
    if(keyless||cellApi)try{areas=cells&&cells.length?cells:KeylessGas.mapAreas(b,P);}catch(e){status(e.message,true);$('btnArea').classList.remove('hidden');return;}
    var id = ++reqId; pending = id; errs = [];
    // A search that finds nothing because it failed keeps what was there: saving the empty list wiped the map for good.
    var before = { g: gStations, o: Object.assign({}, official) }, keep = function () { gStations = before.g; official = before.o; keptStations = true; };
    pendingSources = 0; sitePending = {}; siteOk = {};
    pendingCenter = { lat: lat, lng: lng };
    $('btnRefresh').classList.add('spin');
    status('Getting live prices…');
    if (useGoogle&&!cellApi) {
      var queries = Object.keys(P.BRANDS).filter(function (k) { return S.brands[k]; }).map(function (k) { return P.BRANDS[k].query; });
      if (queries.length) { pendingSources++; N.search(id, S.apiKey, JSON.stringify(queries), b[0], b[1], b[2], b[3], Number(S.monthlyCap) || 0); }
    } else gStations = [];
    if (keyless||cellApi) {
      pendingSources++;
      jobStart({kind:'map',label:'Finding stations · '+(cellApi?'API':'No API'),cancel:function(){KeylessGas.cancel();}});
      (cellApi?KeylessGas.discoverAPI:KeylessGas.discover)(areas,function(f,text){jobProg(f,text);},S.grade,method==='discover'||method==='api').then(function(r){
        if(id!==reqId)return;
        gStations=r.stations.filter(function(s){return S.brands[s.brand]&&s.lat>=b[0]&&s.lat<=b[2]&&s.lng>=b[1]&&s.lng<=b[3];});
        errs=errs.concat(r.errors||[]);
        if(r.blocked)showSiteCheck(r.blockedSite||'gasweb',r.blockedSite==='walmart'?'Walmart':r.blockedSite==='murphy'?'Murphy USA':'Google Maps web');
        if(r.cancelled)errs.push('Discovery cancelled; completed stations kept.');
        var partial=(r.details||[]).some(function(d){return !d.exhausted;});if(partial)errs.push('Website discovery is partial; some lists did not finish.');
        if(!gStations.length&&(partial||r.cancelled||r.blocked||(r.errors||[]).length))keep();
        sourceDone();
      }).catch(function(e){if(id!==reqId)return;errs.push('Keyless gas: '+e.message);keep();sourceDone();}).finally(function(){jobEnd();});
    }
    var radius = Math.min(Math.max(P.haversineMi(lat, lng, b[2], lng), 3), 30);
    (keyless||cellApi?[]:sites).forEach(function (k) {
      pendingSources++; sitePending[k] = true;
      N.siteSearch(k, id, JSON.stringify({ lat: lat, lng: lng, radiusMi: radius, max: SITES[k].max }));
    });
    Object.keys(SITES).forEach(function (k) { if (keyless||cellApi||sites.indexOf(k) < 0) official[k] = []; });
    if (!pendingSources) { finish(lat, lng); }
  }
  var pendingCenter = null, keptStations = false;
  window.onSearchResult = function (id, res) {
    if (id !== reqId) return;
    receiveGoogle(res.places || [], res.errors || []);
    sourceDone();
  };
  window.onSiteResult = function (key, id, res) {
    if (key === 'nhtsa' || key === 'tirerack' || key === 'brave') { window.onNativeResult && window.onNativeResult(id, res); return; }   // read with siteRead / siteShow
    if (window.__tripSite && window.__tripSite(key, id, res)) return;
    if (id !== reqId || !sitePending[key]) return;
    sitePending[key] = false;
    if (res.blocked) siteNeedsCheck(key);
    else if (res.error) errs.push(SITES[key].label + ' prices: ' + res.error);
    else { official[key] = (res.stores || []).map(SITES[key].normalize).filter(Boolean); if(window.PriceHistory){official[key].forEach(function(s){PriceHistory.stamp(s,Date.now());});PriceHistory.observe(official[key]);} siteOk[key] = true; }
    sourceDone();
  };
  window.onSiteBlocked = function (key) {
    if (pending && sitePending[key]) { sitePending[key] = false; siteNeedsCheck(key); sourceDone(); }
  };
  window.onSiteVerified = function (key) {
    window.dispatchEvent(new CustomEvent('sitecheckdone',{detail:{key:key}})); // cancels that site's "Website check needed" notification
    if(window.EVPrices&&EVPrices.onVerified(key))return;
    if(/^(tesla|chargepoint)$/.test(key))return;
    if(key==='restmaps'){window.dispatchEvent(new Event('restmapsverified'));return;}
    if(key==='campendium'){window.dispatchEvent(new Event('campendiumverified'));return;} // never a map search
    if(key==='traffic'){window.dispatchEvent(new Event('trafficverified'));return;}
    if(key==='xom'){window.dispatchEvent(new Event('xomverified'));return;} // never a map search
    if(window.KeylessGas&&KeylessGas.onVerified&&KeylessGas.onVerified(key))return;
    if(/^(brave|nhtsa|tirerack|toyotaparts|lexusparts|subaruparts|kiaparts|mazdaparts|audiparts)$/.test(key))return; // vehicle verification must never start station/API discovery
    if(/^gasweb\d*$/.test(key)){status('Google Maps check closed. Retry the website price refresh when ready.');return;}
    var c = pendingCenter || me || map.getCenter();
    fetchAround(c.lat, c.lng);
  };
  var checkKey = null, checkHome = null;
  // A Google Maps check on the home companion (0.0.586) is finished in the companion's own browser, not on the phone:
  // Open goes to the companion's page, then the button turns into Done, which resumes the paused scan.
  // 0.0.590: only when the blocked read ran on the companion (home); a check on the phone's own reader shows here.
  // 0.0.615: the companion's Open leaves Gasket (external-link icon); after it, Done carries a check mark.
  var CHECK_ICONS={open:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z"/></svg>',done:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>'};
  function checkButton(step,icon){var b=$('wmCheckGo');b.dataset.step=step;b.innerHTML=(icon?CHECK_ICONS[step]:'')+'<span>'+(step==='open'?'Open':'Done')+'</span>';b.classList.toggle('ico',!!icon);}
  function companionCheck(key,home){return home&&/^gasweb/.test(String(key||''))&&window.Companion&&Companion.configured(S)?Companion.pageUrl(S):null;}
  // 0.0.649 (owner): why 'signin' = the home companion is signed out of Google. Same banner, notification, Open (the
  // companion page, where its sign-in browser is) and Done (asks the companion again); the scan waits until then.
  function showSiteCheck(key,label,home,why){
    var signin=why==='signin'&&!!companionCheck(key,home);
    window.dispatchEvent(new CustomEvent('sitecheckneeded',{detail:signin?{key:key,label:'Home companion',title:'Home companion signed out',text:'Your home companion is signed out of Google. Open its page and sign in again; the scan is paused and progress is kept.'}:{key:key,label:label}}));
    var evPaused=window.EVPrices&&EVPrices.isPaused(),paused=(window.KeylessGas&&KeylessGas.isPaused&&KeylessGas.isPaused())||evPaused;checkKey=key;
    checkHome=companionCheck(key,home);checkButton('open',!!checkHome);
    if(signin){
      if(window.FLog)FLog.info('companion','Home companion signed out of Google',{paused:!!paused});
      $('wmCheckTitle').textContent='Your home companion is signed out of Google';
      $('wmCheck').querySelector('span').textContent=(paused?'Scan paused. ':'')+'Open shows the companion page: tap Open the sign-in browser there and sign in to Google again, then come back and tap Done'+(paused?' to continue the scan. \u00d7 cancels the scan and keeps completed results.':'.');
      $('wmCheckX').setAttribute('aria-label',paused?'Cancel scan':'Dismiss');$('wmCheck').classList.remove('hidden');
      return;
    }
    if(checkHome){
      if(window.FLog)FLog.info('companion','Google check on the home companion',{paused:!!paused});
      $('wmCheckTitle').textContent='Google wants a check on your home companion';
      $('wmCheck').querySelector('span').textContent=(paused?'Scan paused. ':'')+'Open shows the companion page: tap Open the sign-in browser there and finish Google\u2019s check, then come back and tap Done'+(paused?' to continue the scan. \u00d7 cancels the scan and keeps completed results.':'.');
      $('wmCheckX').setAttribute('aria-label',paused?'Cancel scan':'Dismiss');$('wmCheck').classList.remove('hidden');
      return;
    }
    $('wmCheckTitle').textContent=label+' wants a check';
    $('wmCheck').querySelector('span').textContent=evPaused?'Price reads paused. Open the check, complete it, then tap Done to retry this station. × skips this network and keeps prices already found.':paused?'Scan paused. Open the check, complete it, then tap Done to retry unfinished areas. × cancels the scan and keeps completed results.':'Complete the site’s “are you human?” step to continue.';
    $('wmCheckX').setAttribute('aria-label',evPaused?'Skip this network':paused?'Cancel scan':'Dismiss');$('wmCheck').classList.remove('hidden');
  }
  function siteNeedsCheck(key) {
    errs.push(SITES[key].label + ' wants a quick “are you human?” check before showing prices.');
    showSiteCheck(key,SITES[key].label);
  }
  function sourceDone() {
    pendingSources--;
    if (pendingSources > 0) { render(); return; }
    finish(pendingCenter.lat, pendingCenter.lng);
  }
  function receiveGoogle(places, errors) {
    var seen = {}, list = [],observations=[];
    places.forEach(function (p) {
      var s = P.normalize(p);
      if(s&&!demo&&window.PriceHistory){PriceHistory.stamp(s,Date.now());observations.push(s);}
      if (!s || seen[s.id] || !S.brands[s.brand]) return;
      seen[s.id] = 1; list.push(s);
    });
    if(window.PriceHistory&&observations.length)PriceHistory.observe(observations);
    if(!demo&&window.StationStore)StationStore.observe(observations,'gas');
    if (list.length || !errors.length) gStations = list;
    errors.forEach(function (e) { errs.push(e); });
  }
  function finish(lat, lng) {
    pending = 0;
    $('btnRefresh').classList.remove('spin');
    stations = P.mergeOfficial(gStations, allOfficial()).filter(function (s) { return S.brands[s.brand]; });
    if(!demo&&window.PriceHistory)PriceHistory.observe(stations);
    if(!demo&&window.StationStore)StationStore.observe(stations,'gas');
    if (!keptStations || !lastFetch) lastFetch = { ts: Date.now(), lat: lat, lng: lng, demo: demo };
    if (!demo && !keptStations) N.saveCache(JSON.stringify({ lastFetch: lastFetch, g: gStations, o: official }));
    movedByUser = false;
    render();
    var capErr = errs.filter(function (e) { return /cap reached/i.test(e); })[0];
    if (capErr) errs = [capMsg(capErr, Object.keys(SITES).filter(function (k) { return siteOk[k]; }).map(function (k) { return SITES[k].label; }))].concat(errs.filter(function (e) { return e !== capErr; }));
    if (errs.length) { status(errs[0], true); if (errs.length > 1) console.warn(errs); }
    // which Exxon / Mobil stations take Walmart+ (free, from ExxonMobil's own station finder)
    if (window.__xom && !demo) window.__xom(gStations).then(function (n) {
      if (!n) return;
      stations = P.mergeOfficial(gStations, allOfficial()).filter(function (s) { return S.brands[s.brand]; });
      N.saveCache(JSON.stringify({ lastFetch: lastFetch, g: gStations, o: official })); render();
    }, function () {});
  }

  // ---------- computing & rendering ----------
  // the same view, filters and stored data give the same list: redraws after closing a trip / Settings re-read and
  // re-merged every stored station in view (about 0.6 s per redraw on an 8x-throttled CPU)
  // Owner (0.0.633): what counts as "in view" is the map you can see. Under the bottom sheet (the list or a station's
  // details) doesn't count: those stations aren't listed, searched or made green. Under the top bar does count (there's
  // a lot of map around it); their bubbles come out just below it (placeBubs). Measured live: the sheet's top edge.
  function sheetTop() {
    if (!mainOn()) return null;
    var sh = $('detail').classList.contains('hidden') ? $('listSheet') : $('detail');
    if (!sh || sh.classList.contains('hidden')) return null;
    var r = sh.getBoundingClientRect(); if (!r.height) return null;
    return r.top - map.getContainer().getBoundingClientRect().top;
  }
  function viewBounds() {
    var b = map.getBounds(), t = sheetTop(), h = map.getSize().y;
    if (!b.isValid() || t == null || t >= h) return b;
    var south = map.containerPointToLatLng(L.point(0, Math.max(48, t))).lat;   // a sheet pulled up nearly all the way still leaves a strip
    return L.latLngBounds([south, b.getWest()], [b.getNorth(), b.getEast()]);
  }
  window.__viewBounds = viewBounds;
  var visibleMemo=null;
  function visibleStations() {
    var b0=viewBounds();if(!b0.isValid())return stations;var memoKey=[b0.toBBoxString(),selectedId,stations.length,JSON.stringify(S.brands),demo,window.__stationRev||0].join('|');if(visibleMemo&&visibleMemo.key===memoKey&&visibleMemo.list===stations)return visibleMemo.out;var result=visibleStations0();visibleMemo={key:memoKey,list:stations,out:result};return result;
  }
  function visibleStations0() {
    var full=map.getBounds(),b=viewBounds();if(!full.isValid())return stations;
    var sw=b.getSouthWest(),ne=b.getNorthEast(),box=[sw.lat,sw.lng,ne.lat,ne.lng],fsw=full.getSouthWest(),fne=full.getNorthEast(),all=[fsw.lat,fsw.lng,fne.lat,fne.lng],out=[];
    // the station you opened stays listed even while its details sheet covers it (stored ones are looked up over the
    // whole map for that, then the rest of the area under the sheet is left out)
    function add(s){if(!s||!S.brands[s.brand]||!Number.isFinite(s.lat)||!Number.isFinite(s.lng))return;if(s.id!==selectedId&&(s.lat<box[0]||s.lat>box[2]||s.lng<box[1]||s.lng>box[3]))return;out.push(s);}
    stations.forEach(add);
    // This is local app storage, not a network lookup. It covers stations from earlier map searches and saved trips.
    var q=selectedId?all:box;
    if(!demo&&window.__app&&window.PriceHistory&&PriceHistory.near)PriceHistory.near(q,true).forEach(add);
    if(!demo&&window.__app&&window.StationStore)StationStore.query(q,'gas').forEach(add);
    return P.mergeSites(P.reconcileStations(out));
  }
  // same stations, settings, position and minute: same prices (redraws when closing Settings or a trip repeated it all)
  var enrichedMemo=null;
  function enriched() {
    var ref = me || (lastFetch ? { lat: lastFetch.lat, lng: lastFetch.lng } : null),vis=visibleStations(),key=[S.grade,JSON.stringify(['walmartPlus','samsMode','cashbackPct','citgoTier','citgoUsed','citgoHistory','blacklist','ignoredStations','dieselRisk','staleHours'].map(function(k){return S[k];})),ref?ref.lat+','+ref.lng:'',Math.floor(Date.now()/60000)].join('|');
    if(enrichedMemo&&enrichedMemo.vis===vis&&enrichedMemo.key===key)return enrichedMemo.out;
    var out=enriched0(vis,ref);enrichedMemo={vis:vis,key:key,out:out};return out;
  }
  function enriched0(vis,ref) {
    return vis.filter(function(s){return !IG||!IG.has(s);}).map(function (s) {
      var c = P.compute(s, S.grade, S, new Date());
      return { s: s, c: c, dist: ref ? P.haversineMi(ref.lat, ref.lng, s.lat, s.lng) : null };
    });
  }
  function priceHtml(v) { var f = P.fmtSign(v); return f.main + (f.tenth ? '<sup>' + f.tenth + '</sup>' : ''); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function shortAddr(a) { return String(a).split(',').slice(0, 2).join(','); }

  function shown(x) { return (!IG||!IG.has(x.s))&&(x.c || !S.hideUnpriced || x.s.id === selectedId); }
  var LIST_MAX = 200;   // rows in the list sheet: past that the page itself slows down
  function render() {
    if (!located) return;   // stations draw once the map is on you (or the fix timed out): drawing them first hung the UI
    syncMain();
    // Trip pans/zooms have their own route/station layers. Do not rebuild the
    // hidden main-map list, thousands of markers and price bubbles behind it.
    if(!mainOn())return;
    var auto = renderAuto; renderAuto = false; viewTop = sheetTop();
    if (altMode() && window.AltFuel) {   // chargers / hydrogen stations take the gas stations' place on the map and in the list
      dotLayer.clearLayers(); AltFuel.renderList($('bestLine'), $('rows'));
      syncMapGAttr(); sizeSheet(); return;
    }
    var list = enriched().filter(shown);
    var priced = list.filter(function (x) { return x.c; }).sort(function (a, b) { return a.c.final - b.c.final; });
    // green = the cheapest current price in view. An out-of-date price never turns green, and (0.0.619) it no longer
    // keeps the cheapest current one from turning green either: panning into an area scanned long ago, an old cheaper
    // price there left no station green at all.
    var fresh = priced.filter(function (x) { return !x.c.stale; });
    var bestIds = {}, bestVal = fresh.length ? fresh[0].c.final : null;
    fresh.forEach(function (x) { if (x.c.final <= bestVal + 0.0005) bestIds[x.s.id] = 1; });
    var rank = {}; priced.forEach(function (x, i) { rank[x.s.id] = i; });

    // zoomed out: only the cheapest few percent get a dot and a bubble (P.mapTier), all of them once a few towns across
    var tier = P.mapTier(list.map(function (x) { return { id: x.s.id, price: x.c ? x.c.final : null, keep: x.s.id === selectedId }; }), map.getZoom());
    drawStations(tier.all ? list : list.filter(function (x) { return tier.ids.has(x.s.id); }), bestIds, rank);

    // list sheet
    var gl = P.GRADES[S.grade].label.toLowerCase();
    if (priced.length) {
      var b = priced[0];
      $('bestLine').innerHTML = 'Best ' + gl + ' <span class="big">' + priceHtml(b.c.final) + '</span><br><b>' + esc(P.displayName(b.s)) + '</b>' +
        (b.dist != null ? ' · ' + b.dist.toFixed(1) + ' mi' : '');
    } else {
      $('bestLine').innerHTML = list.length ? 'No ' + gl + ' prices here yet' : 'No matching stations yet';
    }
    var rows = list.slice().sort(function (a, b) {
      if (sortBy === 'dist') return (a.dist || 0) - (b.dist || 0);
      if (!a.c) return 1; if (!b.c) return -1; return a.c.final - b.c.final;
    });
    var more = rows.length - LIST_MAX; if (more > 0) rows = rows.slice(0, LIST_MAX);
    var tierNote = tier.all ? '' : '<div class="empty tier-note">The map shows the cheapest ' + tier.shown + ' of ' + tier.total + ' stations here. Zoom in for more.</div>';
    $('rows').innerHTML = rows.length ? tierNote + rows.map(function (x) {
      return '<button class="row" data-id="' + esc(x.s.id) + '">' + badgeHtml(x.s.brand) +
        '<span class="mid"><div class="nm">' + esc(P.displayName(x.s)) + '</div><div class="sub">' + (x.dist != null ? x.dist.toFixed(1) + ' mi · ' : '') + esc(shortAddr(x.s.address)) +
        (x.c && x.c.stale ? ' · <span style="color:var(--warn)">stale</span>' : '') + '</div></span>' +
        '<span class="pr">' + (x.c ? '<div class="f' + (bestIds[x.s.id] ? ' best' : '') + '">' + priceHtml(x.c.final) + '</div><div class="o">' + priceHtml(x.c.base) + '</div>' : '<div class="o" style="text-decoration:none">no price</div>') + '</span></button>';
    }).join('') + (more > 0 ? '<div class="empty">' + more + ' more here. Zoom in to see them.</div>' : '') + (rows.some(function (x) { return x.s.google; }) ? gAttr() : '') + (rows.some(function(x){return x.s.osm;}) ? '<div class="gattr"><a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors · ODbL</a></div>' : '') : '<div class="empty">Stations will appear here.</div>';
    syncMapGAttr();
    refreshStatus();
    sizeSheet();
    // the list just drawn can change the sheet's height, and with it what's in view: one more pass, never a loop
    if (!auto) sheetMoved(true);
  }
  // 0.0.633: the sheet's top moved (dragged, opened, closed, details shown) far enough to change what's in view.
  // fromRender / a resize: at most one redraw after a user redraw (renderAuto), so a list that keeps changing its
  // own height can't keep redrawing.
  var viewTop = null, renderAuto = false, sheetT = 0;
  function sheetMoved(fromRender) {
    var t = sheetTop();
    if (t == null || viewTop == null || Math.abs(t - viewTop) <= 24) return;
    if (fromRender && renderAuto) return;
    clearTimeout(sheetT);
    sheetT = setTimeout(function () { renderAuto = !!fromRender; render(); }, fromRender ? 0 : 60);
  }
  $('rows').addEventListener('click', function (e) {
    var r = e.target.closest('.row'); if (!r) return;
    if (r.dataset.af && window.AltFuel) { AltFuel.focus(r.dataset.af); return; }
    var s = byId(r.dataset.id); if (!s) return;
    map.setView([s.lat, s.lng], Math.max(map.getZoom(), 14));
    openDetail(s.id);
  });
  $('sort').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    sortBy = b.dataset.sort;
    Array.prototype.forEach.call($('sort').children, function (x) { x.classList.toggle('on', x === b); });
    setListOpen(true); render();
  });
  function setListOpen(open) { $('listSheet').classList.toggle('open', open); setTimeout(function () { sizeSheet(); placeBubsSoon(); sheetMoved(false); }, 300); }
  var listDragged = false;
  $('listGrab').onclick = $('bestLine').onclick = function () { if (listDragged) { listDragged = false; return; } setListOpen(!$('listSheet').classList.contains('open')); };
  // drag the list's handle (or its header) up and down; let go anywhere — near the bottom it closes
  (function () {
    var sh = $('listSheet'), rows = $('rows'), y0 = 0, h0 = 0, on = false, moved = false;
    var down = function (e) {
      if (e.button > 0 || (e.target.closest('button') && !e.target.closest('#listGrab')) || e.target.closest('#sort')) return;
      on = true; moved = false; y0 = e.clientY; h0 = sh.classList.contains('open') ? rows.getBoundingClientRect().height : 0;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (x) { }
    };
    var move = function (e) {
      if (!on) return;
      var dy = e.clientY - y0;
      if (!moved && Math.abs(dy) < 6) return;
      if (!moved) { moved = true; sh.classList.add('dragging'); sh.classList.add('open'); }
      rows.style.maxHeight = Math.max(0, Math.min(innerHeight * 0.75, h0 - dy)) + 'px';
      sizeSheet(); placeBubsLive(); e.preventDefault();
    };
    var up = function () {
      if (!on) return; on = false;
      if (!moved) return;
      listDragged = true; setTimeout(function () { listDragged = false; }, 350);
      var h = rows.getBoundingClientRect().height;
      sh.classList.remove('dragging'); rows.style.maxHeight = '';
      if (h < 70) { sh.style.removeProperty('--rows-h'); setListOpen(false); }
      else { sh.style.setProperty('--rows-h', Math.round(h) + 'px'); setListOpen(true); }
      placeBubsSoon();
    };
    [$('listGrab'), sh.querySelector('.list-head')].forEach(function (el) {
      if (!el) return;
      el.style.touchAction = 'none';
      el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  })();
  function sizeSheet() {
    var vis = $('detail').classList.contains('hidden') ? $('listSheet') : $('detail');
    var h = vis.getBoundingClientRect().height;
    var sb = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb')) || 0;
    document.documentElement.style.setProperty('--sheet-h', Math.max(0, h - sb) + 'px');
  }
  function byId(id) { var all=visibleStations();for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i]; return null; }

  // ---------- the main map: dots and price bubbles ----------
  function mainOn() { return !document.body.classList.contains('trip-on'); }
  /** Main-map stations show only when the trip planner isn't open (it draws its own). */
  function syncMain() {
    var on = mainOn() && !altMode();
    [dotLayer, bubLayer].forEach(function (g) { if (on && !map.hasLayer(g)) g.addTo(map); if (!on && map.hasLayer(g)) map.removeLayer(g); });
    if (on) placeBubsSoon();
  }
  function drawStations(list, bestIds, rank) {
    var css = getComputedStyle(document.documentElement), ring = css.getPropertyValue('--surface').trim() || '#ffffff', acc = css.getPropertyValue('--accent').trim() || '#1a73e8';
    dotLayer.clearLayers();
    // drawn so the cheapest end up on top: no price first, then most to least expensive, the selected one last
    var order = list.slice().sort(function (a, b) {
      var sa = a.s.id === selectedId, sb = b.s.id === selectedId; if (sa !== sb) return sa ? 1 : -1;
      if (!a.c || !b.c) return (a.c ? 1 : 0) - (b.c ? 1 : 0);
      return b.c.final - a.c.final;
    });
    var keep = {};
    order.forEach(function (x) {
      var s = x.s, br = P.brand(s.brand), sel = s.id === selectedId; keep[s.id] = 1;
      L.circleMarker([s.lat, s.lng], { renderer: dotsRenderer, pane: 'tdots', radius: sel ? 8 : 6, color: sel ? acc : ring, weight: sel ? 3 : 2,
        fillColor: br.color, fillOpacity: x.c ? 1 : 0.55, bubblingMouseEvents: false })
        .on('click', function () { openDetail(s.id); }).addTo(dotLayer);
      var html = logoHtml(s.brand) + '<span class="pv">' + (x.c ? priceHtml(x.c.final) : 'no price') + '</span>';
      var cls = { best: !!(x.c && bestIds[s.id]), stale: !!(x.c && x.c.stale), none: !x.c, sel: sel };
      var b = bubs[s.id];
      if (!b) {
        b = bubs[s.id] = { tip: L.tooltip({ permanent: true, direction: 'top', offset: [0, -9], className: 'mbub', interactive: true, opacity: 1 }).setLatLng([s.lat, s.lng]), html: null };
        b.tip.setContent(html); b.html = html; bubLayer.addLayer(b.tip);
        var el = b.tip.getElement();
        if (el) { el.dataset.id = s.id; el.dataset.brand = s.brand; L.DomEvent.disableClickPropagation(el); el.addEventListener('click', function () { openDetail(s.id); }); }
      } else if (b.html !== html) { b.tip.setContent(html); b.html = html; }
      b.best = cls.best;
      var e2 = b.tip.getElement(); if (e2) Object.keys(cls).forEach(function (k) { e2.classList.toggle(k, cls[k]); });
    });
    // 0.0.594: a bubble whose station left the list shrinks into its dot first (no-op on the Google build: Google's map
    // animates its own copy); a whole batch going at once (zoomed out to fewer, another fuel) just goes
    var gone = Object.keys(bubs).filter(function (id) { return !keep[id]; });
    gone.forEach(function (id) {
      var tip = bubs[id].tip, el = tip.getElement(); delete bubs[id];
      if (el && window.LabelAnim && gone.length <= 12) LabelAnim.hide(map, tip, el, function () { bubLayer.removeLayer(tip); });
      else bubLayer.removeLayer(tip);
    });
    // who gets a bubble first when they're crowded: the one you tapped, then cheapest to dearest, then no price
    bubOrder = list.slice().sort(function (a, b) {
      var sa = a.s.id === selectedId, sb = b.s.id === selectedId; if (sa !== sb) return sa ? -1 : 1;
      if (!a.c || !b.c) return (b.c ? 1 : 0) - (a.c ? 1 : 0);
      return (a.c.stale - b.c.stale) || a.c.final - b.c.final;
    }).map(function (x) { return x.s.id; });
    placeBubsSoon();
  }
  function placeBubsSoon() { clearTimeout(bubT); bubT = setTimeout(placeBubs, 40); }
  function placeBubs() {
    if (!mainOn() || altMode() || !window.Labels) return;
    lastPlace = Date.now();
    // 0.0.633: the green best bubbles always come out from under the top bar; up to PULL_MAX others too
    var tips = bubOrder.filter(function (id) { return bubs[id]; }).map(function (id) { var b = bubs[id]; return { cands: [b.tip.getLatLng()], tip: b.tip, color: '#8a94a6', pull: !!b.best }; });
    if (!bubLayer.hasLayer(leadLayer)) bubLayer.addLayer(leadLayer);
    Labels.place(map, tips, { animate: true, obst: mapCovers(), hide: true, routeFree: false, passes: 1, repair: false, sep: 6, dists: [12, 28], angles: 8, leaders: leadLayer, leaderPane: 'tleaders', pullMax: PULL_MAX });
  }
  // What sits over the main map, measured now. The top ones (Android's status bar strip, the bar's buttons, the status
  // pill, Search this area, a site-check banner, the task bar) are `cover`: what's under them still counts as in view,
  // and a bubble that can't sit beside its station comes out just below them on a line. The sheet and the buttons
  // beside it just keep bubbles off. 0.0.633: the bar's own pieces, not the whole header (it's see-through between them).
  var PULL_MAX = 3;
  /** What sits over the top of the main map, measured now (container px, padded by pad): the bar's buttons and chips,
   *  the status pill, the API request counter, Search this area, the check banner, the task bar and the status-bar
   *  strip. Hidden ones (display none, visibility hidden, .hidden) don't count. */
  function topCovers(pad) {
    var els = [$('btnMode'), $('grades'), $('btnRefresh'), $('btnSettings'), $('status'), $('apiCount'), $('btnArea'), $('wmCheck'), document.querySelector('.task-hub')]
      .filter(function (e) { return e && getComputedStyle(e).visibility !== 'hidden'; });
    var st = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0;
    var top = Labels.rectsOf(map, els, pad);
    if (st > 0) top.push({ x: 0, y: 0, w: map.getSize().x, h: st });
    top.forEach(function (r) { r.cover = true; });
    return top;
  }
  function mapCovers() {
    var q = function (s) { return document.querySelector(s); };
    var sheet = $('detail').classList.contains('hidden') ? $('listSheet') : $('detail');
    return topCovers(6).concat(Labels.rectsOf(map, [$('btnTrip'), $('btnLocate'), $('btnAlt'), $('afLegend'), sheet, q('.leaflet-control-attribution')].filter(Boolean), 6));
  }
  window.__mapCovers = mapCovers;
  /** Leaflet padding for fitting a route, stops or stations on the main map below what covers its top, measured live
   *  (owner, 0.0.636: centering the route ignored the API request counter, which grows to two or three lines).
   *  o.bottom: px covered at the bottom (a trip panel); default: the station list or details sheet. o.side, o.gap
   *  (below the top covers), o.bottomGap. A fit area under 80 px tall gives way at the bottom. */
  function fitPadding(o) {
    o = o || {};
    var sz = map.getSize(), gap = o.gap != null ? o.gap : 14, side = o.side != null ? o.side : 24, top = 0;
    topCovers(0).forEach(function (r) { if (r.y < sz.y / 2) top = Math.max(top, r.y + r.h); });
    top = Math.round(top + gap);
    var bottom = o.bottom;
    if (bottom == null) { var t = sheetTop(); bottom = t == null ? 0 : Math.max(0, sz.y - t); }
    bottom = Math.round(bottom + (o.bottomGap != null ? o.bottomGap : gap));
    if (sz.y - top - bottom < 80) bottom = Math.max(0, sz.y - top - 80);
    return { paddingTopLeft: [side, top], paddingBottomRight: [side, bottom] };
  }
  window.__fitPadding = fitPadding;
  // while the sheet is dragged: bubbles move with its edge, at most about 10 times a second (the list redraws when it's let go)
  var lastPlace = 0, liveT = 0;
  function placeBubsLive() {
    clearTimeout(liveT);
    var wait = 100 - (Date.now() - lastPlace);
    if (wait <= 0) placeBubs(); else liveT = setTimeout(placeBubs, wait);
  }
  // anything over the map changing size (the sheet animating, the status pill wrapping, the status bar inset, a
  // banner) places the bubbles again, and a sheet edge that moved far enough redraws what's in view
  (function () {
    var again = function () { placeBubsLive(); sheetMoved(true); };
    if (window.ResizeObserver) { var ro = new ResizeObserver(again); ['listSheet', 'detail', 'wmCheck'].forEach(function (id) { if ($(id)) ro.observe($(id)); }); var tq = document.querySelector('.top'); if (tq) ro.observe(tq); }
    ['listSheet', 'detail'].forEach(function (id) { if ($(id)) $(id).addEventListener('transitionend', function () { placeBubsSoon(); sheetMoved(false); }); });
  })();

  // ---------- brand logos ----------
  // Each brand's own icon, fetched once on this phone from the addresses Pricing.logoUrls lists (checked by hand) and
  // kept; until then — or if it can't be fetched, or a brand has none (Exxon) — the brand's letter on its color.
  var LOGO = {}, LOGO_BRANDS = ['walmart', 'murphy', 'sams', 'exxon', 'mobil', 'citgo'];
  // an icon that won't draw (a bad download) quietly falls back to the letter
  var IMG_ERR = ' onerror="this.parentNode.classList.add(\'bad\')"';
  function logoHtml(brand) {
    var br = P.brand(brand), u = LOGO[brand];
    return '<span class="lg' + (u ? ' img' : '') + '" style="--bc:' + br.color + '">' + (u ? '<img src="' + u + '" alt=""' + IMG_ERR + '><i>' + esc(br.short) + '</i>' : esc(br.short)) + '</span>';
  }
  function badgeHtml(brand, cls) {
    var br = P.brand(brand), u = LOGO[brand];
    return '<span class="badge' + (u ? ' logo' : '') + (cls ? ' ' + cls : '') + '" style="--bc:' + br.color + ';background:' + (u ? '#fff' : br.color) + '">' + (u ? '<img src="' + u + '" alt=""' + IMG_ERR + '><i>' + esc(br.short) + '</i>' : esc(br.short)) + '</span>';
  }
  /**
   * Brand icons: kept on this phone once found. Any that are missing are looked up each time the app starts, from that
   * brand's own listed addresses only — one at a time, each with its own time limit, so a failure never holds
   * anything else up; the letters stay until an icon arrives. Icons saved from older sources (before
   * Pricing.LOGO_VERSION) are dropped first: those came from whichever icon service answered, and Murphy USA's site
   * icon is a red speedometer that reads as Speedway's.
   */
  var logoRun = false;
  function loadLogos(tries) {
    try {
      var ver = KV.get('logos', 'version');
      if (!ver || !ver.v || ver.v.n !== P.LOGO_VERSION) { KV.clear('logos'); KV.put('logos', 'version', { n: P.LOGO_VERSION }); }
      LOGO_BRANDS.forEach(function (b) { var o = KV.get('logos', b); if (o && o.v && o.v.img && P.logoUrls(b).length) LOGO[b] = o.v.img; });
    } catch (e) { }
    if (!N.fetchIcon || logoRun) return;
    if (!window.__trip || !window.__trip.call) { if ((tries || 0) < 40) setTimeout(function () { loadLogos((tries || 0) + 1); }, 250); return; }
    var todo = LOGO_BRANDS.filter(function (b) { return !LOGO[b] && P.logoUrls(b).length; });
    if (!todo.length) return;
    logoRun = true;
    var ask = function (url) {
      return Promise.race([
        window.__trip.call('fetchIcon', url).catch(function (e) { return { error: String(e) }; }),
        new Promise(function (r) { setTimeout(function () { r({ error: 'timed out' }); }, 15000); })
      ]);
    };
    var check = function (src) {   // does it actually draw as an image?
      return new Promise(function (r) { var im = new Image(); im.onload = function () { r(im.naturalWidth >= 16); }; im.onerror = function () { r(false); }; im.src = src; setTimeout(function () { r(false); }, 5000); });
    };
    (async function () {
      var got = 0, fails = [];
      for (var i = 0; i < todo.length; i++) {
        var b = todo[i], urls = P.logoUrls(b), img = null;
        for (var k = 0; k < urls.length && !img; k++) {
          try {
            var r = await ask(urls[k]);
            if (r && r.body && /^data:image\//.test(r.body) && Math.max(r.w || 0, r.h || 0) >= 24 && await check(r.body)) img = r.body;
            else fails.push(b + ': ' + (r && (r.error || (r.w + 'x' + r.h))) + ' (' + urls[k].split('/')[2] + ')');
          } catch (e) { fails.push(b + ': ' + e); }
        }
        if (img) { LOGO[b] = img; got++; try { KV.put('logos', b, { img: img }); } catch (e) { } }
      }
      logoRun = false;
      if (window.FLog) { if (got) FLog.info('app', 'Brand icons saved', got); if (fails.length) FLog.debug('app', 'Brand icon lookups that failed', fails); }
      if (got) try { render(); if (selectedId) openDetail(selectedId); if (window.__trip && window.__trip.relogo) window.__trip.relogo(); } catch (e) { }
    })().catch(function () { logoRun = false; });
  }

  // ---------- detail ----------
  function money(v, sign) {
    var a = Math.abs(v), s = '$' + P.fmt3(a);
    if (sign && v < 0) return '−' + s; if (sign && v > 0) return '+' + s; return s;
  }
  function openDetail(id) {
    var s = byId(id); if (!s) return;if(IG&&IG.has(s)){closeDetail();return;}
    selectedId = id;
    var br = P.brand(s.brand);
    var c = P.compute(s, S.grade, S, new Date());
    var ref = me || lastFetch;
    var dist = ref ? P.haversineMi(ref.lat, ref.lng, s.lat, s.lng) : null;
    var h = '<div class="grab"><span></span></div><div class="d-head">' + badgeHtml(s.brand) +
      '<div style="min-width:0"><h2>' + esc(P.displayName(s)) + '</h2><div class="sub">' + (dist != null ? dist.toFixed(1) + ' mi away · ' : '') + esc(shortAddr(s.address)) + '</div></div>' +
      '<button class="x" id="dClose" aria-label="Close">✕</button></div>';
    if (c) {
      var saved = c.base - c.final;
      h += '<div class="final"><span class="v">' + priceHtml(c.final) + '</span><span class="l">/gal ' + P.GRADES[S.grade].label.toLowerCase() + '</span></div>';
      h += '<div class="fresh' + (c.stale ? ' stale' : '') + '">' + (c.updated ? (c.source || s.source || 'Google') + ' price updated ' + ago(c.updated.getTime()) : 'Update time unknown') + (c.stale ? ' — may be out of date' : '') + '</div>';
      if(c.observedAt)h+='<div class="note">Price retrieved '+esc(ago(c.observedAt))+'. Retrieval time is not a pump-update time.</div>';
      h += '<div class="bd">';
      c.steps.forEach(function (st) {
        h += '<div class="ln"><div class="k">' + esc(st.label) + (st.note ? '<small>' + esc(st.note) + '</small>' : '') + '</div><div class="a' + (st.amount < 0 ? ' neg' : '') + '">' +
          (st.kind === 'base' ? money(st.amount) : st.kind === 'none' ? 'not counted' : st.amount === 0 ? 'included' : money(st.amount, true)) + '</div></div>';
      });
      var info = c.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') + (S.walmartPlus ? '<p><b>How to get it:</b> ' + esc(br.howTo) + '</p>' : '') +
        (s.extra ? '<p>Also sold here: ' + esc(s.extra.label) + ' — $' + P.fmt3(s.extra.price) + ' posted.</p>' : '');
      h += '<div class="ln tot"><div class="k">You pay per gallon' + (info ? ' ' + qBtn(info) : '') + '</div><div class="a">' + money(c.final) + '</div></div></div>';
      var car = window.Garage && Garage.car(), gallons = car && Garage.kind(car)==='gas' ? Number(car.tank) : 0;
      if (saved > 0 && Number.isFinite(gallons) && gallons > 0) h += '<span class="save-pill">Save $' + (saved * gallons).toFixed(2) + ' on ' + gallons + (gallons===1?' gallon':' gallons') + '</span>';
    } else {
      h += '<div class="empty">No ' + P.GRADES[S.grade].label.toLowerCase() + ' price is published for this station (not on Google or the brand\'s site).</div>';
    }
    // all grades
    h += '<div class="grades">';
    Object.keys(P.GRADES).forEach(function (g) {
      var cg = P.compute(s, g, S, new Date());
      h += '<button data-g="' + g + '" class="' + (g === S.grade ? 'on' : '') + '"><div class="gl">' + P.GRADES[g].label + '</div><div class="gv">' + (cg ? priceHtml(cg.final) : '—') + '</div></button>';
    });
    h += '</div>';
    h += blButtons(s, 'd', S.grade);
    h += '<div class="actions"><button class="btn primary" id="dNav"><svg viewBox="0 0 24 24"><path d="M21.71 11.29l-9-9a1 1 0 0 0-1.42 0l-9 9a1 1 0 0 0 0 1.42l9 9a1 1 0 0 0 1.42 0l9-9a1 1 0 0 0 0-1.42zM14 14.5V12h-4v3H8v-4a1 1 0 0 1 1-1h5V7.5l3.5 3.5-3.5 3.5z"/></svg>Directions in Google Maps</button>' +
      '<div class="btn-row"><button class="btn tonal" id="dOther">Other maps app</button><button class="btn tonal" id="dPlace">' + (s.wmStoreId ? 'Walmart store page' : 'Google listing') + '</button></div></div>';
    if (s.google) h += gAttr('in-detail');
    if (s.osm) h += '<div class="gattr"><a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors · ODbL</a></div>';
    var d = $('detail'); d.innerHTML = h; d.classList.remove('hidden'); d.scrollTop = 0;
    $('btnLocate').classList.add('hidden'); $('btnTrip').classList.add('hidden'); if ($('btnAlt')) $('btnAlt').classList.add('hidden');
    $('listSheet').classList.add('hidden');
    $('dClose').onclick = closeDetail;
    $('dNav').onclick = function () { N.navigate(s.lat, s.lng, String(s.id).indexOf('demo') === 0 ? '' : s.id, s.name); };
    $('dOther').onclick = function () { N.openInOtherApp(s.lat, s.lng, s.name); };
    bindBl(s, 'd');
    $('dPlace').onclick = function () {
      N.openUrl(s.wmStoreId ? 'https://www.walmart.com/store/' + s.wmStoreId : (s.mapsUri || ('https://www.google.com/maps/search/?api=1&query=' + s.lat + ',' + s.lng)));
    };
    d.querySelector('.grades').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      S.grade = b.dataset.g; save(); buildGrades(); render(); openDetail(id);
    };
    render();
    setTimeout(sizeSheet, 250);
    // keep the pin visible above the sheet
    var pt = map.latLngToContainerPoint([s.lat, s.lng]);
    var sheetTop = window.innerHeight - d.getBoundingClientRect().height;
    if (pt.y > sheetTop - 40 || pt.y < 140) {
      var target = map.containerPointToLatLng([pt.x, pt.y]);
      var offset = (sheetTop / 2 + 40) - window.innerHeight / 2;
      var c2 = map.latLngToContainerPoint(target).subtract([0, offset]);
      map.panTo(map.containerPointToLatLng([window.innerWidth / 2, c2.y]), { animate: true });
    }
  }
  function closeDetail() {
    if ($('detail').classList.contains('hidden')) return false;
    $('detail').classList.add('hidden'); $('listSheet').classList.remove('hidden'); $('btnLocate').classList.remove('hidden'); $('btnTrip').classList.remove('hidden'); if ($('btnAlt')) $('btnAlt').classList.remove('hidden');
    selectedId = null; render(); return true;
  }

  // ---------- bad CITGO stations ----------
  // CITGOs where Walmart+ didn't work for you: no 10¢ there from then on. Kept in settings, shown in Settings →
  // Bad CITGO stations, and shareable (export / import; imports only ever add).
  var BL = {
    list: function () { return S.blacklist || (S.blacklist = []); },
    has: function (st) { return P.isBad(st, S); },
    same: function (a, b) { return (a.id && a.id === b.id) || (a.brand === b.brand && a.lat != null && b.lat != null && P.haversineMi(a.lat, a.lng, b.lat, b.lng) < 0.05); },
    entryOf: function (st) { return { id: st.id, name: st.name, address: st.address || '', brand: st.brand, lat: st.lat, lng: st.lng, t: Date.now() }; },
    add: function (st) {
      if (BL.has(st)) return;
      var e = BL.entryOf(st);
      BL.list().push(e); save(); BL.changed();
      undoToast('Added ' + st.name + ' to your bad CITGO list', function () { S.blacklist = BL.list().filter(function (x) { return x !== e; }); save(); BL.changed(); });
    },
    remove: function (st) {
      var gone = BL.list().filter(function (x) { return BL.same(x, st); });
      if (!gone.length) return;
      S.blacklist = BL.list().filter(function (x) { return gone.indexOf(x) < 0; }); save(); BL.changed();
      undoToast('Removed ' + (gone[0].name || 'station') + ' from your bad CITGO list', function () { gone.forEach(function (x) { BL.list().push(x); }); save(); BL.changed(); });
    },
    /** Count Walmart+ on CITGO diesel at this station anyway (your own risk). */
    dieselRisk: function (st, on) { S.dieselRisk = Object.assign({}, S.dieselRisk); if (on) S.dieselRisk[st.id] = true; else delete S.dieselRisk[st.id]; save(); BL.changed(); },
    changed: function () {
      render();
      if (selectedId && !$('detail').classList.contains('hidden')) openDetail(selectedId);
      if (window.__trip && window.__trip.blChanged) window.__trip.blChanged();
      if (!$('blPage').classList.contains('hidden')) drawBlPage();
      [['blCount', BL], ['blCountSav', BL], ['igCount', IG]].forEach(function (x) { if ($(x[0])) $(x[0]).textContent = countOf(x[1]); });
    }
  };
  // ---------- stations you don't want Gasket to use ----------
  // A station with a price you don't trust (or that you just won't stop at): trip plans skip it. Kept in settings,
  // listed on the same page as the bad CITGOs; Use again takes it off.
  var IG = {
    list: function () { return S.ignoredStations || (S.ignoredStations = []); },
    has: function (st) { return !!st && IG.list().some(function (e) { return BL.same(e, st); }); },
    add: function (st) {
      if (!st || IG.has(st)) return;
      var e = BL.entryOf(st);
      IG.list().push(e); save(); FLog.info('stations', 'Station ignored', { brand: st.brand }); BL.changed();
      undoToast('Station hidden throughout Gasket', function () { S.ignoredStations = IG.list().filter(function (x) { return x !== e; }); save(); BL.changed(); });
    },
    remove: function (st) {
      var gone = IG.list().filter(function (x) { return BL.same(x, st); });
      if (!gone.length) return;
      S.ignoredStations = IG.list().filter(function (x) { return gone.indexOf(x) < 0; }); save(); BL.changed();
    }
  };
  function countOf(l) { var n = l.list().length; return n + ' station' + (n === 1 ? '' : 's'); }
  /** A message with an Undo button for a few seconds. */
  var undoT;
  function undoToast(msg, undo) {
    var u = $('undoBar');
    u.innerHTML = '<span>' + esc(msg) + '</span><button id="undoBtn">Undo</button>';
    u.classList.remove('hidden', 'gone'); clearTimeout(undoT);
    $('undoBtn').onclick = function () { clearTimeout(undoT); u.classList.add('hidden'); undo(); };
    undoT = setTimeout(function () { u.classList.add('gone'); setTimeout(function () { u.classList.add('hidden'); }, 250); }, 5000);
  }
  window.undoToast = undoToast;
  /** Buttons for a station's details: mark / unmark a bad CITGO, and count Walmart+ on its diesel at your own risk. */
  function blButtons(st, idp, grade) {
    var ig = IG.has(st), igh = ig ? '<div class="bl-on"><span>Gasket won\'t use this station.</span><button class="btn tonal sm" id="' + idp + 'IgRm">Use again</button></div>' : '<button class="btn tonal bl-add caution" id="' + idp + 'IgAdd">Don\'t use this station</button>';
    if (st.brand !== 'citgo') return '<div class="bl-box">' + igh + '</div>';
    var bad = BL.has(st), h = '<div class="bl-box">';
    if (bad) h += '<div class="bl-on"><span>On your bad CITGO list — no Walmart+ here.</span><button class="btn tonal sm" id="' + idp + 'BlRm">Remove</button></div>';
    else h += '<button class="btn tonal bl-add" id="' + idp + 'BlAdd">Didn\'t get Walmart+ here</button>';
    if (!bad && grade === 'diesel' && st.prices && st.prices.diesel) {   // only when you're buying diesel
      var on = !!(S.dieselRisk && S.dieselRisk[st.id]);
      h += '<label class="bl-risk"><input type="checkbox" id="' + idp + 'BlRisk"' + (on ? ' checked' : '') + '><span>Count Walmart+ on diesel here <small>at your own risk — CITGO diesel pumps often can\'t take it</small></span></label>';
    }
    return h + igh + '</div>';
  }
  function bindBl(st, idp) {
    if ($(idp + 'IgAdd')) $(idp + 'IgAdd').onclick = function () { IG.add(st); };
    if ($(idp + 'IgRm')) $(idp + 'IgRm').onclick = function () { IG.remove(st); };
    if ($(idp + 'BlAdd')) $(idp + 'BlAdd').onclick = function () { BL.add(st); };
    if ($(idp + 'BlRm')) $(idp + 'BlRm').onclick = function () { confirmDel({ title: 'Take this CITGO off your bad list?', body: esc(st.name || 'This station') + ' will get the Walmart+ discount again.', action: 'Remove' }).then(function (ok) { if (ok) BL.remove(st); }); };
    if ($(idp + 'BlRisk')) $(idp + 'BlRisk').onchange = function () { BL.dieselRisk(st, this.checked); };
  }
  /** Settings → Bad CITGO stations: each one opens on the map; ✕ takes it off the list. */
  function openBlPage(at) { drawBlPage(); $('blPage').classList.remove('hidden'); $('blPage').scrollTop = 0; if (at && $(at)) $(at).scrollIntoView(); }
  function drawBlPage() {
    var l = BL.list().filter(function(st){return !IG.has(st);}).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var h = '<div class="pg-head"><button class="x" id="blBack" aria-label="Back">←</button><h1>Station lists</h1></div>';
    var il = IG.list().slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    h += '<div class="card"><h3>Hidden stations</h3><p class="lead small keep">Hidden stations are omitted from maps, lists and trip choices. Use again restores one.</p>' + (il.length ? '<div class="bl-list">' + il.map(function (e, i) {
      return '<div class="bl-row"><span class="bl-go"><b>' + esc(e.name || (P.BRANDS[e.brand] || {}).name || 'Station') + '</b><small>' + esc([shortAddr(e.address || ''), e.t ? 'hidden ' + new Date(e.t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : ''].filter(Boolean).join(' \u00b7 ')) + '</small></span>' +
        '<button class="btn tonal sm" data-igrm="' + i + '" aria-label="Use ' + esc(e.name || 'this station') + ' again">Use again</button></div>';
    }).join('') + '</div>' : '<p class="small keep">None yet. Open a station\'s details or a trip stop and tap Don\'t use this station.</p>') + '</div>';
    h += '<h3 class="sec" id="blBad">Bad CITGO stations</h3><p class="lead">CITGOs where Walmart+ didn\'t work. They don\'t get the 10¢ in prices or trip plans. Tap one to see it on the map.</p>';
    h += l.length ? '<div class="card bl-list">' + l.map(function (e, i) {
      return '<div class="bl-row"><button class="bl-go" data-bl="' + i + '"><b>' + esc(e.name || 'CITGO') + '</b><small>' + esc(shortAddr(e.address || '')) + (e.t ? ' · added ' + new Date(e.t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '') + '</small></button>' +
        '<button class="x sm" data-blrm="' + i + '" aria-label="Remove from the list">✕</button></div>';
    }).join('') + '</div>' : '<div class="card empty-res">No bad stations yet. Mark one from a CITGO\'s details if Walmart+ doesn\'t work there.</div>';
    var risk = Object.keys(S.dieselRisk || {});
    if (risk.length) h += '<h3 class="sec">CITGO diesel at your own risk</h3><p class="lead">You chose to count Walmart+ on diesel at these stations.</p><div class="card bl-list">' + risk.map(function (id) {
      var st = stations.filter(function (x) { return x.id === id; })[0];
      return '<div class="bl-row"><span class="bl-go"><b>' + esc(st && st.name || 'CITGO') + '</b><small>' + (st ? esc(shortAddr(st.address || '')) : 'Not on the map right now, so its address isn\u2019t known here') + '</small></span><button class="btn tonal sm" data-riskrm="' + esc(id) + '">Stop</button></div>';
    }).join('') + '</div>';
    h += '<div class="card"><h3>Share the list ' + qBtn('Export saves the list to Downloads/Gasket and opens the share sheet. Importing only adds stations you don\'t already have — it never removes or changes yours.') + '</h3><div class="btns wrap bl-share"><button class="btn tonal sm" id="blExp">Export list</button><button class="btn tonal sm" id="blImp">Import a list</button>' + (l.length ? '<button class="btn tonal sm danger-sm" id="blDel">Delete all</button>' : '') + '</div></div>';
    var pg = $('blPage'); pg.innerHTML = h;
    $('blBack').onclick = function () { pg.classList.add('hidden'); };
    $('blExp').onclick = function () { exportData('blacklist'); };
    $('blImp').onclick = function () { importData('blacklist'); };
    if ($('blDel')) $('blDel').onclick = function () { askDeleteBl(); };
    pg.querySelectorAll('[data-ig]').forEach(function (b) { b.onclick = function () { showBad(il[+b.dataset.ig]); }; });
    pg.querySelectorAll('[data-riskrm]').forEach(function (b) { b.onclick = function () { BL.dieselRisk({ id: b.dataset.riskrm }, false); }; });
    pg.querySelectorAll('[data-igrm]').forEach(function (b) { b.onclick = function () { IG.remove(il[+b.dataset.igrm]); }; });
    pg.querySelectorAll('[data-bl]').forEach(function (b) { b.onclick = function () { showBad(l[+b.dataset.bl]); }; });
    pg.querySelectorAll('[data-blrm]').forEach(function (b) { b.onclick = function () { var e = l[+b.dataset.blrm]; confirmDel({ title: 'Take this CITGO off your bad list?', body: esc(e.name || 'This station') + ' will get the Walmart+ discount again.', action: 'Remove' }).then(function (ok) { if (ok) BL.remove(e); }); }; });
  }
  // ---------- Google Maps credit: Google's terms want it wherever its Places or Routes content shows ----------
  function gAttr(extra) { return '<div class="gattr' + (extra ? ' ' + extra : '') + '" role="note" aria-label="Google Maps">Google Maps</div>'; }
  var mapGAttr = false;
  /** On the map's own credit line while Google stations, or a trip (its route comes from Google), are on the map. */
  function syncMapGAttr() {
    var on = document.body.classList.contains('trip-on') || stations.some(function (s) { return s.google; });
    if (on === mapGAttr || !map.attributionControl) return;
    var a = '<span class="gattr in-map">Google Maps</span>';
    if (on) map.attributionControl.addAttribution(a); else map.attributionControl.removeAttribution(a);
    mapGAttr = on;
  }

  // ---------- licenses & credits (Settings -> About) ----------
  /** Just enough Markdown for LICENSE.md and THIRD_PARTY_NOTICES.md: headings, paragraphs, lists, **bold**, code blocks, links. */
  function mdHtml(md) {
    var out = [], para = [], list = [], code = null;
    var inline = function (t) {
      return esc(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/(https?:\/\/[^\s<)]+[^\s<).,])/g, '<a href="#" data-url="$1">$1</a>');
    };
    var flush = function () {
      if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; }
      if (list.length) { out.push('<ul>' + list.map(function (x) { return '<li>' + inline(x) + '</li>'; }).join('') + '</ul>'); list = []; }
    };
    String(md || '').split('\n').forEach(function (ln) {
      if (code !== null) { if (/^```/.test(ln)) { out.push('<pre class="lic-pre">' + esc(code.join('\n')) + '</pre>'); code = null; } else code.push(ln); return; }
      if (/^```/.test(ln)) { flush(); code = []; return; }
      var m = /^(#{1,3})\s+(.*)$/.exec(ln);
      if (m) { flush(); out.push('<h' + (m[1].length + 1) + '>' + inline(m[2]) + '</h' + (m[1].length + 1) + '>'); return; }
      if (/^- /.test(ln)) { if (para.length) flush(); list.push(ln.slice(2)); return; }
      if (!ln.trim()) { flush(); return; }
      if (list.length) list[list.length - 1] += ' ' + ln.trim(); else para.push(ln.trim());
    });
    flush();
    return out.join('');
  }
  function openLicPage() {
    var L = window.LEGAL || {};
    var h = '<div class="pg-head"><button class="x" id="licBack" aria-label="Back">←</button><h1>Licenses & credits</h1></div>' +
      '<p class="lead">Gasket ' + esc(N.appVersion ? N.appVersion() : '') + '. The open-source code it includes and the data it uses, with their licenses.</p>' +
      '<div class="card lic-doc">' + mdHtml(L.notices) + '</div>' +
      '<div class="card lic-doc">' + mdHtml(L.license) + '</div>';
    var pg = $('licPage'); pg.innerHTML = h; pg.classList.remove('hidden'); pg.scrollTop = 0;
    if (N.aiNotices) {
      var runtimeLicenses=document.createElement('button');runtimeLicenses.className='btn tonal';runtimeLicenses.textContent='Full AI runtime license notices';pg.appendChild(runtimeLicenses);
      runtimeLicenses.onclick=async function(){runtimeLicenses.disabled=true;try{var r=await window.__trip.call('aiNotices');if(r.error){toast(r.error);return;}subPage('AI runtime licenses','<pre class="logtxt" style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(r.body)+'</pre>');}finally{runtimeLicenses.disabled=false;}};
    }
    $('licBack').onclick = function () { pg.classList.add('hidden'); };
    pg.querySelectorAll('a[data-url]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); N.openUrl(a.dataset.url); }; });
  }

  /** Close everything and show a bad station on the main map (its details if it's in the current results). */
  var badMarker = null;
  function showBad(e) {
    $('blPage').classList.add('hidden'); closeSettings(false);
    if (document.body.classList.contains('trip-on') && window.__trip && window.__trip.close) window.__trip.close();
    map.setView([e.lat, e.lng], 15, { animate: false });
    if (badMarker) { map.removeLayer(badMarker); badMarker = null; }
    var hit = stations.filter(function (x) { return BL.same(e, x); })[0];
    if (hit) { openDetail(hit.id); return; }
    badMarker = L.marker([e.lat, e.lng], { icon: L.divIcon({ className: 'pin', html: '<div class="pin-in bad"><span class="b" style="background:' + P.BRANDS.citgo.color + '">C</span>✕ W+</div>', iconSize: null }) }).addTo(map);
    var h = '<div class="grab"><span></span></div><div class="d-head"><span class="badge" style="background:' + P.BRANDS.citgo.color + '">C</span>' +
      '<div style="min-width:0"><h2>' + esc(e.name || 'CITGO') + '</h2><div class="sub">' + esc(shortAddr(e.address || '')) + '</div></div><button class="x" id="dClose" aria-label="Close">✕</button></div>' +
      '<div class="bl-box"><div class="bl-on"><span>On your bad CITGO list — no Walmart+ here.</span><button class="btn tonal sm" id="dBlRm">Remove</button></div></div>' +
      '<div class="actions"><button class="btn primary" id="dNav">Directions in Google Maps</button></div>';
    var d = $('detail'); d.innerHTML = h; d.classList.remove('hidden'); d.scrollTop = 0;
    $('btnLocate').classList.add('hidden'); $('btnTrip').classList.add('hidden'); if ($('btnAlt')) $('btnAlt').classList.add('hidden'); $('listSheet').classList.add('hidden');
    $('dClose').onclick = function () { closeDetail(); if (badMarker) { map.removeLayer(badMarker); badMarker = null; } };
    $('dNav').onclick = function () { N.navigate(e.lat, e.lng, e.id || '', e.name || 'CITGO'); };
    $('dBlRm').onclick = function () { confirmDel({ title: 'Take this CITGO off your bad list?', body: esc(e.name || 'This station') + ' will get the Walmart+ discount again.', action: 'Remove' }).then(function (ok) { if (ok) { BL.remove(e); $('dClose').onclick(); } }); };
  }

  var CACHE_NS = ['wx', 'traffic', 'aiexplanations', 'along', 'murphy', 'wmnodes', 'wmprice', 'limits', 'routes', 'routes2', 'mapsopts', 'find', 'xom', 'afdc', 'vin', 'osm-fuel', 'gasweb', 'evprices', 'evguest'];
  function askDeleteBl() {
    var n = BL.list().length; if (!n) { deleteBl(); return Promise.resolve(false); }
    return confirmDel({ title: 'Delete your bad CITGO list?', body: 'All ' + n + ' station' + (n === 1 ? '' : 's') + ' will get the Walmart+ discount again.', action: 'Delete' })
      .then(function (ok) { if (ok) deleteBl(); return ok; });
  }
  /**
   * Ask before deleting anything (Settings → General → Ask before deleting). o: {title, body (html), action}.
   * -> Promise<true to go ahead>. Off: always true at once.
   */
  function confirmDel(o) {
    if (S.confirmDeletes === false && !o.always) return Promise.resolve(true);   // always: a question that isn't about deleting
    return new Promise(function (resolve) {
      var old = $('cfm'); if (old) old.remove();
      var bg = document.createElement('div'); bg.className = 'cfm-bg'; bg.id = 'cfm';
      bg.innerHTML = '<div class="cfm" role="alertdialog" aria-modal="true" aria-labelledby="cfmT"><div class="cfm-t" id="cfmT">' + esc(o.title || 'Delete?') + '</div>' +
        (o.body ? '<div class="cfm-b">' + o.body + '</div>' : '') +
        '<div class="cfm-btns">'+(o.singleAction?'':'<button class="btn tonal" id="cfmNo">' + esc(o.no || 'Cancel') + '</button>')+'<button class="btn ' + (o.goClass || 'cfm-go') + '" id="cfmYes">' + esc(o.action || 'Delete') + '</button></div>' +
        (o.always ? '' : '<div class="cfm-hint">Turn these off in Settings → General.</div>') + '</div>';
      document.body.appendChild(bg);
      requestAnimationFrame(function () { bg.classList.add('on'); });
      var done = function (v) { window.__cfmClose = null; bg.classList.remove('on'); setTimeout(function () { bg.remove(); }, 160); resolve(v); };
      // three: a tap outside or Back is "neither" (null), apart from the No button (false)
      window.__cfmClose = function () { done(o.three ? null : false); };
      bg.onclick = function (e) { if (e.target === bg) done(o.three ? null : false); };
      if($('cfmNo'))$('cfmNo').onclick = function () { done(false); };
      $('cfmYes').onclick = function () { done(true); };
    });
  }
  /** Empty the bad CITGO list (Undo puts it all back). */
  function deleteBl() {
    var was = BL.list().slice(); if (!was.length) { toast('Your bad CITGO list is already empty.'); return; }
    S.blacklist = []; save(); BL.changed();
    undoToast('Deleted ' + was.length + ' bad CITGO station' + (was.length === 1 ? '' : 's'), function () {
      was.forEach(function (e) { if (!BL.list().some(function (y) { return BL.same(y, e); })) BL.list().push(e); }); save(); BL.changed();
      if ($('blCount2')) $('blCount2').textContent = BL.list().length + ' station' + (BL.list().length === 1 ? '' : 's');
      if ($('blCount')) $('blCount').textContent = BL.list().length + ' station' + (BL.list().length === 1 ? '' : 's');
    });
  }
  /** Back to a fresh install (keeps this month's lookup count, so the safety cap still protects you). */
  async function eraseAll() {
    window.__erasing=true;
    if(N.evGuestConfig&&window.__trip){var cleared=await window.__trip.call('evGuestConfig','{"clear":true}');if(cleared.error){window.__erasing=false;toast('Could not erase private EV credentials. Please try again.');return;}}
    if(window.ServerKeys)await ServerKeys.clear();
    if(N.chargerInventory&&window.__trip){var erased=await window.__trip.call('chargerInventory','clear','');if(erased.error){window.__erasing=false;toast('Could not erase the charger inventory. Please try again.');return;}}
    CACHE_NS.concat(['trims', 'trips', 'logos', 'lookups', 'carpics', 'gasmeta', 'pricehistory','stationstore','restplaces']).forEach(function (ns) { KV.clear(ns); });
    if(window.StationStore)StationStore.reset();
    if(window.PriceHistory)PriceHistory.reset();
    try { N.saveCache(''); } catch (e) { }
    try { N.saveSettings(JSON.stringify({debug:true,logLevel:5})); } catch (e) { }
    if (window.FLog) { FLog.configure(0); FLog.clear(); }
    if (window.__eraseNoReload) { window.__erased = true; return; }
    location.reload();
  }

  // ---------- your data: export / import (imports only ever add) ----------
  function stamp() { return new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'); }
  function exportData(kind) {
    var d = { gasketData: 1, kind: kind, app: N.appVersion ? N.appVersion() : '', exported: new Date().toISOString(), blacklist: BL.list() };
    if (kind === 'all') {
      var st = JSON.parse(JSON.stringify(S)); delete st.apiKey; delete st.nrelKey; delete st.ocmKey; delete st.fuelKey; delete st.hereKey; delete st.companionToken; delete st.blacklist;   // API keys and the companion token are never exported
      d.settings = st;
      var idx = (KV.get('trips', 'index') || {}).v || [];
      d.trips = idx.map(function (x) { var o = KV.get('trips', 'trip|' + x.id); return o ? { entry: x, t: o.t, trip: o.v } : null; }).filter(Boolean);
    }
    var text = JSON.stringify(d), name = 'gasket-' + (kind === 'all' ? 'data' : 'bad-citgos') + '-' + stamp() + '.json';
    var where = N.saveDownload ? N.saveDownload(name, 'application/json', text) : '';
    if (kind !== 'all' || text.length < 300000) N.shareText('Gasket ' + (kind === 'all' ? 'data' : 'bad CITGO list'), text);
    toast(where && !/^error/.test(where) ? 'Saved to ' + where : kind === 'all' ? 'Couldn\'t save the file' + (where ? ' (' + where.replace(/^error: /, '') + ')' : '') : 'Shared the list');
  }
  var portableTypes = {
    garage:'Garage (without VINs)',
    stations:'Station locations and prices',
    traffic:'Traffic data',
    restRatings:'Rest-stop ratings',
    restAppearance:'Rest stops marked Not pleasing',
    restAmenities:'Added rest-stop amenities',
    preferences:'Station preferences (use / don’t use)',
    citgo:'Bad CITGO lists'
  };
  var portableRecords = {stations:['stationstore','pricehistory'],traffic:['traffic']};
  var portableRestFields = {restRatings:'rating',restAppearance:'unsightly',restAmenities:'amenities'};
  function restFields(types) {
    return Object.keys(portableRestFields).filter(function(type){return types.includes(type);}).map(function(type){return portableRestFields[type];});
  }
  function portableChecklist(action, available) {
    return '<fieldset data-portable-list><legend>Data types</legend><label class="keep"><input type="checkbox" data-portable-all> All</label>'+
      Object.keys(portableTypes).map(function(k){
        return '<label class="keep"><input type="checkbox" value="'+k+'" data-portable-type'+
          (available.includes(k)?(action==='delete'?'':' checked'):' disabled')+'> '+esc(portableTypes[k])+'</label>';
      }).join('')+'</fieldset>';
  }
  function bindPortable(host, button, action) {
    var master=host.querySelector('[data-portable-all]'),boxes=Array.from(host.querySelectorAll('[data-portable-type]:not(:disabled)'));
    function sync(){
      var checked=boxes.filter(function(box){return box.checked;}).length;
      master.checked=!!boxes.length&&checked===boxes.length;
      master.indeterminate=checked>0&&checked<boxes.length;
      master.disabled=!boxes.length;
      button.disabled=!checked;
    }
    master.onchange=function(){boxes.forEach(function(box){box.checked=master.checked;});sync();};
    boxes.forEach(function(box){box.onchange=sync;});
    button.onclick=async function(){
      button.disabled=true;
      try{await action(boxes.filter(function(b){return b.checked;}).map(function(b){return b.value;}));}
      catch(e){toast(e.message);}
      finally{sync();}
    };
    sync();
  }
  function portableCars(cars) {
    return JSON.parse(JSON.stringify(Array.isArray(cars)?cars:[]),function(key,value){
      return /^vin/i.test(key)?undefined:value;
    });
  }
  function restMarks(fields) {
    return (((KV.get('restplaces','user-index')||{}).v)||[]).map(function(id){
      var record=(KV.get('restplaces','user|'+id)||{}).v;
      if(!record||!record.origin||!fields.some(function(k){return record[k]!=null;}))return null;
      var marks={origin:record.origin};
      fields.forEach(function(key){if(record[key]!=null)marks[key]=record[key];});
      return {id:id,marks:marks};
    }).filter(Boolean);
  }
  function importRestMarks(data,types) {
    var index=new Set(((KV.get('restplaces','user-index')||{}).v)||[]);
    types.filter(function(type){return portableRestFields[type];}).forEach(function(type){
      var field=portableRestFields[type];
      data[type].forEach(function(row){
        if(!row||typeof row.id!=='string'||!row.marks||row.marks[field]==null)return;
        var origin=row.marks.origin;
        if(!origin||!Number.isFinite(origin.lat)||!Number.isFinite(origin.lng)||Math.abs(origin.lat)>90||Math.abs(origin.lng)>180)return;
        var key='user|'+row.id,record=(KV.get('restplaces',key)||{}).v||{origin:origin};
        if(record[field]==null){record[field]=row.marks[field];if(KV.put('restplaces',key,record))index.add(row.id);}
      });
    });
    KV.put('restplaces','user-index',Array.from(index));
    window.dispatchEvent(new Event('restmarksimport'));
  }
  function portableImportTypes(file) {
    if(!file||typeof file!=='object')return null;
    if(file.gasketPortable===2&&file.types&&typeof file.types==='object')return file.types;
    if(file.gasketPortable===1&&file.types&&typeof file.types==='object'){
      var data=Object.assign({},file.types),general=data.general;
      if(!general)return data;
      delete data.general;
      if(Array.isArray(general.cars))data.garage=general.cars;
      Object.keys(portableRecords).forEach(function(type){
        var records={};
        portableRecords[type].forEach(function(ns){if(general.records&&general.records[ns])records[ns]=general.records[ns];});
        if(Object.keys(records).length)data[type]=records;
      });
      if(Array.isArray(general.rests))Object.keys(portableRestFields).forEach(function(type){
        var field=portableRestFields[type];
        var rows=general.rests.filter(function(row){return row&&row.marks&&row.marks[field]!=null;});
        if(rows.length)data[type]=rows;
      });
      return data;
    }
    if(file.gasketData!==1&&file.fuelPlusData!==1)return null;
    var legacy={};
    if(Array.isArray(file.blacklist))legacy.citgo=file.blacklist;
    if(file.settings&&Array.isArray(file.settings.cars))legacy.garage=file.settings.cars;
    if(file.settings&&Array.isArray(file.settings.ignoredStations))legacy.preferences={ignored:file.settings.ignoredStations};
    return legacy;
  }
  async function transferRecords(namespace, incoming) {
    if(!N.portableRecords)throw Error('This transfer needs the Android app.');
    var result=await window.__trip.call('portableRecords',namespace,incoming?JSON.stringify(incoming):'');
    if(result.error)throw Error(result.error);
    return result.records||{};
  }
  async function exportPortable(types) {
    var data={gasketPortable:2, types:{}};
    for(var type of types){
      if(portableRecords[type]){
        var records={};
        for(var ns of portableRecords[type])records[ns]=await transferRecords(ns);
        data.types[type]=records;
      }else if(portableRestFields[type])data.types[type]=restMarks([portableRestFields[type]]);
      else if(type==='garage')data.types.garage=portableCars(S.cars);
      else if(type==='preferences')data.types.preferences={ignored:IG.list(),brands:S.brands,layout:S.stationLayout||{}};
      else if(type==='citgo')data.types.citgo=BL.list();
    }
    if(!N.exportPortable)throw Error('The folder picker needs the Android app.');
    var result=await window.__trip.call('exportPortable','gasket-data-'+stamp()+'.json',JSON.stringify(data));
    if(result.error)throw Error(result.error);
    if(result.saved)toast('Export saved.');
  }
  async function importPortable() {
    var res=await window.__trip.call('pickTextFile');
    if(res.cancelled)return;
    if(res.error)throw Error(res.error);
    var data=portableImportTypes(JSON.parse(res.body));
    if(!data)throw Error('That is not a Gasket data export.');
    var available=Object.keys(portableTypes).filter(function(type){
      if(portableRecords[type])return portableRecords[type].some(function(ns){return data[type]&&data[type][ns]&&typeof data[type][ns]==='object';});
      if(type==='preferences')return !!data[type]&&typeof data[type]==='object';
      return Array.isArray(data[type]);
    });
    if(!available.length)throw Error('This file has no importable data.');
    var close=subPage('Import data',portableChecklist('import',available)+'<button class="btn primary" data-portable-confirm>Confirm</button><button class="btn tonal" data-portable-cancel>Cancel</button>',function(body){
      body.querySelector('[data-portable-cancel]').onclick=function(){close();};
      bindPortable(body,body.querySelector('[data-portable-confirm]'),async function(types){
        for(var type of types){
          for(var ns of portableRecords[type]||[])if(data[type][ns])await transferRecords(ns,data[type][ns]);
        }
        if(types.includes('garage'))mergeData({gasketData:1,settings:{cars:portableCars(data.garage)}},'all');
        if(restFields(types).length)importRestMarks(data,types);
        if(types.includes('preferences')){
          var current=IG.list(),incoming=data.preferences;
          (Array.isArray(incoming.ignored)?incoming.ignored:[]).forEach(function(row){if(row&&typeof row.id==='string'&&Number.isFinite(row.lat)&&Number.isFinite(row.lng)&&!current.some(function(v){return v.id===row.id;}))current.push(row);});
          if(window.StationScout)StationScout.merge(S,incoming.layout);
          if(incoming.brands&&typeof incoming.brands==='object')Object.keys(S.brands).forEach(function(k){if(typeof incoming.brands[k]==='boolean')S.brands[k]=incoming.brands[k];});
        }
        if(types.includes('citgo'))mergeData({gasketData:1,blacklist:data.citgo},'bl');
        save();window.dispatchEvent(new Event('stationsreset'));window.dispatchEvent(new Event('cacheclear'));BL.changed();close();toast('Selected data imported.');
      });
    });
  }
  async function deletePortable(types) {
    if(!await confirmDel({always:true,title:'Delete selected data?',body:types.map(function(k){return esc(portableTypes[k]);}).join('<br>')+(types.includes('stations')?'<br><small>Station data includes all saved trips: each keeps its own station list and would bring them back.</small>':''),action:'Delete'}))return;
    if(types.includes('garage')){S.cars=[];S.carId='';}
    if(types.includes('stations'))await forgetStationData();
    types.forEach(function(type){(portableRecords[type]||[]).forEach(function(ns){KV.clear(ns);});});
    var fields=restFields(types);
    if(fields.length)restMarks(fields).forEach(function(row){
      var key='user|'+row.id,record=(KV.get('restplaces',key)||{}).v;
      if(!record)return;
      fields.forEach(function(field){delete record[field];});
      KV.put('restplaces',key,record);
    });
    if(types.includes('preferences')){S.ignoredStations=[];S.stationLayout={};S.brands=Object.assign({},P.DEFAULTS.brands);}
    if(types.includes('citgo'))S.blacklist=[];
    save();window.dispatchEvent(new Event('stationsreset'));window.dispatchEvent(new Event('cacheclear'));BL.changed();
    if(window.__eraseNoReload){window.__deleted=types;return;}
    // Reload hydrated in-memory caches and garage state after a deletion.
    location.reload();
  }
  // 0.0.609 (owner): "no matter what I do, short of erasing all app data, I can't get Gasket to forget the stations".
  // Deleting stations cleared the station store and price history, but every saved trip keeps its own station list and
  // PriceHistory.seed re-imported those at the next start (then StationStore.seedHistory copied them back). Forgetting
  // now takes every place a station or price lives: saved trips and their queue, discovery/refresh caches, price checks,
  // the other sites' answers, EV/H2 inventories, the map's last results, and the WebView's HTTP cache (Google answers).
  var STATION_NS=['stationstore','pricehistory','trips','tripmeta','tripqueue','gasweb','gasmeta','wmprice','wmnodes','murphy','xom','osm-fuel','find','along','afdc','evprices','chargerusage','mapsopts','truckroute'];
  async function forgetStationData(){
    var n=0;
    if(window.KeylessGas&&KeylessGas.cancel)try{KeylessGas.cancel();}catch(e){}
    STATION_NS.forEach(function(ns){n+=KV.clear(ns)||0;});
    try{N.saveCache('');}catch(e){}
    gStations=[];official={};stations=[];lastFetch=null;
    if(window.StationStore)StationStore.reset();
    if(window.PriceHistory)PriceHistory.reset();
    if(N.chargerInventory&&window.__trip)try{await window.__trip.call('chargerInventory','clear','');}catch(e){}
    if(N.clearWebCache)try{N.clearWebCache();}catch(e){}
    if(S.trip){delete S.trip.histId;}
    if(window.FLog)FLog.info('stations','Forgot every station and price',{files:n});
    return n;
  }
  /** Full backup: the native side writes every setting, saved answer, trip and lookup count straight to a file. */
  function fullBackup(btn) {
    if (!N.backupAll || !window.__trip) { toast('This needs the app.'); return; }
    save(); // Include upgraded photo metadata and the current car edits before native streaming starts.
    btn.disabled = true; var lbl = btn.textContent; btn.textContent = 'Saving…';
    window.__trip.call('backupAll', 'gasket-full-backup-' + stamp() + '.json.gz').then(function (r) {
      btn.disabled = false; btn.textContent = lbl;
      if (!r || r.error) { toast('Couldn\'t save the backup' + (r && r.error ? ': ' + r.error : '') + '.'); return; }
      toast('Saved to ' + r.path + ' (' + r.kv + ' saved items).');
      if (window.FLog) FLog.info('data', 'Full backup saved', { prefs: r.prefs, kv: r.kv });
    });
  }
  /** Restore a full backup: replaces everything, then restarts the page so it all loads from the restored data. */
  function fullRestore(btn) {
    if (!N.pickAndRestore || !window.__trip) { toast('This needs the app.'); return; }
    confirmDel({ title: 'Replace everything with a backup?', body: 'All settings, cars, trips and saved searches in this app are replaced by the backup you pick. This month\'s lookup counts keep the higher number.', action: 'Pick backup' }).then(function (ok) {
      if (!ok) return;
      window.__trip.call('pickAndRestore').then(function (r) {
        if (!r || r.cancelled) return;
        if (r.error) { toast('Couldn\'t restore: ' + r.error); return; }
        window.__restoring = true;                    // nothing may write the old settings back over the restored ones
        toast('Restored ' + r.prefs + ' settings and ' + r.kv + ' saved items. Restarting…');
        // '#restored' tells the restarted page not to search on opening, so a restore never uses Google lookups
        setTimeout(function () { location.hash = 'restored'; location.reload(); }, 900);
      });
    });
  }
  var pickN = 0, pickWait = {};
  function importData(kind) {
    if (!N.pickTextFile) { toast('Importing needs the app.'); return; }
    var id = 'p' + (++pickN);
    if (window.__trip && window.__trip.call) window.__trip.call('pickTextFile').then(function (res) { gotImport(kind, res); });
  }
  function gotImport(kind, res) {
    if (!res || res.cancelled) return;
    if (res.error) { toast('Couldn\'t read the file: ' + res.error); return; }
    var d; try { d = JSON.parse(res.body); } catch (e) { toast('That isn\'t a Gasket data file.'); return; }
    var r = mergeData(d, kind);
    if (!r) { toast('That isn\'t a Gasket data file.'); return; }
    save(); BL.changed();
    var parts = [];
    parts.push(r.bl + ' bad station' + (r.bl === 1 ? '' : 's') + ' added' + (r.blSkip ? ' (' + r.blSkip + ' already on your list)' : ''));
    if (kind === 'all') {
      if (r.cars) parts.push(r.cars + ' car' + (r.cars === 1 ? '' : 's'));
      if (r.trips) parts.push(r.trips + ' saved trip' + (r.trips === 1 ? '' : 's'));
      if (r.settings) parts.push(r.settings + ' setting' + (r.settings === 1 ? '' : 's') + ' you hadn\'t set');
    }
    toast('Imported: ' + parts.join(', ') + '.');
    if (window.FLog) FLog.info('data', 'Imported ' + kind, r);
  }
  /** Add what's new from an exported file; never overwrite or remove anything. -> counts, or null if it isn't one. */
  function mergeData(d, kind) {
    if (!d || (d.gasketData !== 1 && d.fuelPlusData !== 1)) return null;   // fuelPlusData: exports from Fuel+ Map
    var r = { bl: 0, blSkip: 0, cars: 0, trips: 0, settings: 0 };
    (Array.isArray(d.blacklist) ? d.blacklist : []).forEach(function (e) {
      if (!e || e.lat == null || e.lng == null || typeof e.lat !== 'number' || typeof e.lng !== 'number') return;
      var x = { id: String(e.id || ''), name: String(e.name || 'CITGO').slice(0, 120), address: String(e.address || '').slice(0, 200), brand: e.brand === 'citgo' ? 'citgo' : String(e.brand || 'citgo'), lat: e.lat, lng: e.lng, t: +e.t || Date.now() };
      if (BL.list().some(function (y) { return BL.same(y, x); })) { r.blSkip++; return; }
      BL.list().push(x); r.bl++;
    });
    if (kind !== 'all') return r;
    var st = d.settings && typeof d.settings === 'object' ? d.settings : {};
    // cars: ones you don't have (same id, or same year/make/model)
    (Array.isArray(st.cars) ? st.cars : []).forEach(function (c) {
      if (!c || !c.id) return;
      var dup = (S.cars || []).some(function (y) { return y.id === c.id || (c.year && y.year === c.year && y.make === c.make && y.model === c.model); });
      if (!dup) { (S.cars = S.cars || []).push(c); r.cars++; }
    });
    // diesel own-risk stations: add any you hadn't
    Object.keys(st.dieselRisk || {}).forEach(function (k) { if (!S.dieselRisk[k]) { S.dieselRisk[k] = true; r.settings++; } });
    // other settings: only ones you've never set
    Object.keys(st).forEach(function (k) {
      if (k === 'apiKey' || k === 'nrelKey' || k === 'ocmKey' || k === 'fuelKey' || k === 'hereKey' || k === 'companionToken' || k === 'cars' || k === 'blacklist' || k === 'dieselRisk' || k === 'carId') return;
      if (S[k] === undefined) { S[k] = st[k]; r.settings++; if (window.TripPrefs && TripPrefs.TOP_KEYS.indexOf(k) >= 0 && S.tripDefaults && S.tripDefaults.top && S.tripDefaults.top[k] === undefined) S.tripDefaults.top[k] = JSON.parse(JSON.stringify(st[k])); }
    });
    // saved trips you don't have
    var idx = (KV.get('trips', 'index') || {}).v || [];
    (Array.isArray(d.trips) ? d.trips : []).forEach(function (x) {
      if (!x || !x.entry || !x.entry.id || !x.trip) return;
      if (idx.some(function (y) { return y.id === x.entry.id; })) return;
      KV.put('trips', 'trip|' + x.entry.id, x.trip); idx.push(x.entry); r.trips++;
    });
    if (r.trips) { idx.sort(function (a, b) { return (b.t || 0) - (a.t || 0); }); KV.put('trips', 'index', idx); }
    return r;
  }
  window.__data = { mergeData: mergeData, exportData: exportData, BL: BL };

  // ---------- "there's more below" ----------
  /**
   * A small round button at the bottom of a scrolling area (centered, half over its edge): ↓ while there's more below (scrolls most of a screen),
   * ↑ once you're at the bottom (back to the top); hidden when it all fits. It sits on the page itself (fixed), so a
   * panel being dragged doesn't carry it off; it follows the area's size, scrolling and content.
   */
  function scrollHint(sc) {
    if (!sc || sc._hint) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'scroll-hint hidden'+(sc.classList.contains('sub-body')?' sub-hint':''); b.setAttribute('aria-label', 'More below');
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/></svg>';
    document.body.appendChild(b); sc._hint = b;
    var up = false, raf = 0, lastTop = 0, goingUp = false;
    var update = function () {
      raf = 0;
      var r = sc.getBoundingClientRect(), shown = sc.offsetParent !== null && r.height > 120 && !sc.closest('.hidden');
      var below = sc.scrollHeight - sc.scrollTop - sc.clientHeight;
      if (sc.scrollTop !== lastTop) { goingUp = sc.scrollTop < lastTop; lastTop = sc.scrollTop; }
      var show = shown && sc.scrollHeight > sc.clientHeight + 24 && (below > 24 || sc.scrollTop > 200);
      b.classList.toggle('hidden', !show);
      if (!show) return;
      // back to the top: near the end (phones stop a little short of it), or heading back up after a screen or more
      up = below <= Math.max(48, sc.clientHeight * 0.12) || (goingUp && sc.scrollTop > sc.clientHeight);
      b.classList.toggle('up', up); b.setAttribute('aria-label', up ? 'Back to the top' : 'More below');
      // a subpage's body runs behind Android's bar, unless a footer (the car editor's Discard / Save) sits below it
      var inset=sc.classList.contains('sub-body')&&!sc.nextElementSibling?(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sb'))||0):0;
      b.style.top = Math.round(r.bottom - inset - 34 - 10) + 'px'; b.style.left = Math.round(r.left + r.width / 2 - 17) + 'px';   // subpages also clear Android's gesture/three-button bar
    };
    var soon = function () { if (!raf) raf = requestAnimationFrame(update); };
    sc.addEventListener('scroll', soon, { passive: true });
    window.addEventListener('resize', soon);
    var ro=window.ResizeObserver?new ResizeObserver(soon):null,mo=window.MutationObserver?new MutationObserver(soon):null;
    if(ro)ro.observe(sc);if(mo)mo.observe(sc,{ childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'open'] });
    b._dispose=function(){sc.removeEventListener('scroll',soon);window.removeEventListener('resize',soon);if(ro)ro.disconnect();if(mo)mo.disconnect();if(raf)cancelAnimationFrame(raf);b.remove();delete sc._hint;};
    // 0.0.362: the arrow floats over the scroller, so it can sit on a control (the car editor's Remove once it's just in view):
    // a tap there means that control, not "scroll"
    var under = function (ev) {
      if (!ev || !(ev.clientX || ev.clientY) || !document.elementsFromPoint) return null;
      var els = document.elementsFromPoint(ev.clientX, ev.clientY);
      for (var i = 0; i < els.length; i++) { var e = els[i]; if (e === b || b.contains(e)) continue; if (!sc.contains(e)) return null; var c = e.closest('button,a[href],input,select,textarea,label,summary,[role=button]'); return c && sc.contains(c) && !c.disabled ? c : null; }
      return null;
    };
    b.onclick = function (ev) { var c = under(ev); if (c) { if (/^(INPUT|SELECT|TEXTAREA)$/.test(c.tagName)) c.focus(); c.click(); return; } sc.scrollTo({ top: up ? 0 : sc.scrollTop + Math.round(sc.clientHeight * 0.8), behavior: 'smooth' }); };
    soon();
    return { update: soon };
  }

  // ---------- a submenu: a page of its own over everything, with a Back bar ----------
  /** Opens title + html as a full page; onOpen(body) runs once it's on screen and may return a cleanup (stop animations). */
  function subPage(title, html, onOpen) {
    if (window.__subClose) window.__subClose(true);
    var pg = document.createElement('section');
    pg.className = 'page sub-page';
    pg.innerHTML = '<div class="sub-bar"><button type="button" class="sub-back" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg></button><h2>' + esc(title) + '</h2></div><div class="sub-body"></div>';
    pg.querySelector('.sub-body').innerHTML = html;
    document.body.appendChild(pg);
    var header=pg.querySelector('.sub-bar'),headFrame=0,resize=new ResizeObserver(function(){if(!headFrame)headFrame=requestAnimationFrame(function(){headFrame=0;if(!pg.isConnected)return;var h=header.getBoundingClientRect().height+'px';if(pg.style.getPropertyValue('--sub-head-h')!==h)pg.style.setProperty('--sub-head-h',h);});});resize.observe(header);
    var stop = null;
    var close = function (force) { if(force!==true&&pg.beforeClose&&pg.beforeClose()===false)return false;resize.disconnect();if(headFrame)cancelAnimationFrame(headFrame); if (stop) try { stop(); } catch (e) { } var hint=pg.querySelector('.sub-body')._hint;if(hint)hint._dispose();pg.remove(); window.__subClose = null;return true; };
    window.__subClose = close;
    pg.querySelector('.sub-back').onclick = function(){close();};
    qify(pg); scrollHint(pg.querySelector('.sub-body'));
    if (onOpen) stop = onOpen(pg.querySelector('.sub-body')) || null;
    if (window.Tasks) Tasks.draw();   // small lookups leave the status bar before this page is first shown (tasks.js visible)
    return close;
  }

  // ---------- settings ----------
  function sw(key, on) { return '<label class="switch"><input type="checkbox" data-k="' + key + '"' + (on ? ' checked' : '') + '><span></span></label>'; }
  function homeRate(){var r=+S.homeKwhPrice;return Number.isFinite(r)&&r>=0&&r<=2?r:P.DEFAULTS.homeKwhPrice;}
  function discountKey(){return JSON.stringify([S.citgoTier,S.citgoUsed,S.citgoHistory,S.walmartPlus,S.samsMode,S.cashbackPct,P.todayKey()]);}
  function openSettings(onboarding) {
    $('settings').dataset.discountKey=discountKey();if(window.TripPrefs)TripPrefs.settingsOpened(S);
    var calls = N.callsThisMonth(), cap = Number(S.monthlyCap) || 0;
    var mk = P.monthKey();
    var used = function (k) { return P.citgoRedeemed(S,k,mk); };
    var heading='<h1>' + (onboarding ? 'Set up Gasket' : 'Settings') + '</h1>',h='';
    if (onboarding) h += '<p class="lead">Start without an API key. Website searches are slower and coverage varies.</p>';
    h+='<button class="btn tonal" id="sDemo">Demo vehicles...</button><p class="lead small keep">Example cars, trucks and buses to try Gasket with. Add them in sets, and remove them all at once.</p>';
    h += '<div class="card"><h3>Station discovery</h3><div class="field"><div class="lbl">Prefer website discovery<small>Works without an API key for nearby and route searches. Scans overlapping areas and scrolls each result list. Slower and less consistent: websites can omit stations or prices, stall, or restrict access. No automatic paid fallback. Without a key this method is selected automatically; with a key you can choose either method.</small></div>' + sw('keylessRegular',!!S.keylessRegular) + '</div></div>';
    h+=WorkerSettings.html(window.__app,S.keylessWorkers);
    h += '<div class="card"><h3>Google API key · recommended</h3><p class="lead small">Optional. Faster station discovery and more reliable trip planning.</p>' +
      '<div class="field col"><input type="password" id="apiKey" placeholder="' + keyHint('apiKey', 'AIza…') + '" autocomplete="off" spellcheck="false" value="' + esc(typedKey('apiKey')) + '"></div>' +
      '<details class="alt-entry"><summary>How to get a key</summary><ol class="steps"><li>Open <a href="#" data-url="https://console.cloud.google.com/apis/library/places.googleapis.com">Places API (New)</a> in Google Cloud and enable it (needs a billing account; 1,000 price lookups/month are free).</li>' +
      '<li>Enable <a href="#" data-url="https://console.cloud.google.com/apis/library/routes.googleapis.com">Routes API</a> for API trip planning. <a href="#" data-url="https://console.cloud.google.com/apis/credentials">Create an API key</a>, restrict it to <b>Places API (New)</b>, <b>Routes API</b> and Android apps:</li></ol>' +
      '<div class="mono">package: ' + esc(N.packageName()) + '<br>SHA-1: ' + esc(fmtSha(N.certFingerprint())) + '</div></details>' +
      '<div class="field"><div class="lbl">API calls this month<small>Each refresh uses one call per brand (~6). Free tier: 1,000/month.</small><div class="meter"><i style="width:' + Math.min(100, cap ? calls / cap * 100 : 0) + '%"></i></div></div><b>' + calls + (cap ? '/' + cap : '') + '</b></div>' +
      '<div class="field"><div class="lbl">Monthly safety cap<small>Stops lookups past this count. If you and someone else share one key, split it (e.g. 450 each).</small></div><input type="number" id="monthlyCap" min="0" step="50" value="' + cap + '"></div></div>';
    var routeCalls=N.routeCallsThisMonth?N.routeCallsThisMonth():0;
    h += '<div class="card"><h3>Routes API — separate budget</h3><div class="field"><div class="lbl">Routes calls this month<small>Saved routes use no new calls. Current routing uses Essentials features: 10,000 free/month. This device counter is separate from Places; shared keys/accounts need a shared budget.</small></div><b>'+routeCalls+'</b></div><div class="field"><div class="lbl">Monthly Routes safety cap<small>Default 9,500. Stops new route requests at this count; cached routes still work. 0 disables the cap. Advanced routing features have lower free allowances.</small></div><input type="number" id="routesMonthlyCap" min="0" step="100" value="'+S.routesMonthlyCap+'"></div></div>';
    h += '<div class="card"><h3>Home companion</h3><p class="lead small">Optional. An app on your Umbrel, signed in to Google Maps with the Gmail you choose. Gasket asks it for prices that need your Google account (midgrade, premium and diesel); regular prices are read on this phone, which needs no account, unless you turn on the option below. Your Google password stays in that browser. If Google asks the Umbrel to confirm you are human, finish that on the Umbrel; a check for this phone\u2019s own reads opens here.</p>' +
      '<div class="field col"><div class="lbl">Companion address<small>An https address with nothing after the host, or over Tailscale http://&lt;tailscale-ip&gt;:8421 (100.x) or http://&lt;umbrel-name&gt;.&lt;tailnet&gt;.ts.net:8421. Tailscale encrypts it; the app sends plain http only while Tailscale is on. The phone adds /v1/read.</small></div><input type="url" id="companionUrl" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://" value="' + esc(S.companionUrl || '') + '"></div>' +
      '<div class="field col"><div class="lbl">Companion token<small>From the companion\'s page. A full backup keeps it. Shared exports and the debug log leave it out.</small></div><input type="password" id="companionToken" autocomplete="off" spellcheck="false" value="' + esc(S.companionToken || '') + '"></div>' +
      '<div class="field"><div class="lbl">Use it for regular prices too<small>Signed out, Google Maps sometimes gives this phone a limited view with missing stations or prices. With this on, regular prices are read by the companion too.</small></div>' + sw('companionRegular', S.companionRegular === true) + '</div>' +
      '<div class="field col cmp-act"><div class="btns cmp-btns"><button class="btn tonal sm" id="companionTest" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.74 18.33C21.15 16.6 22 14.4 22 12c0-5.52-4.48-10-10-10S2 6.48 2 12s4.48 10 10 10c2.4 0 4.6-.85 6.33-2.26.27-.22.54-.47.79-.73.17-.15.32-.31.46-.48l.16-.2zM12 20c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8c0 1.85-.63 3.54-1.69 4.9l-1.43-1.43c.69-.98 1.12-2.17 1.12-3.47 0-3.31-2.69-6-6-6s-6 2.69-6 6 2.69 6 6 6c1.3 0 2.51-.42 3.49-1.13l1.42 1.42C15.55 19.37 13.85 20 12 20zm1.92-7.49c.17-.66.02-1.38-.49-1.9l-.02-.02c-.77-.77-2-.78-2.78-.04-.01.01-.03.02-.05.04-.78.78-.78 2.05 0 2.83l.02.02c.52.51 1.25.67 1.91.49l1.51 1.51c-.6.36-1.29.58-2.04.58-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4c0 .75-.22 1.45-.59 2.04l-1.49-1.5z"/></svg><span>Test connection</span></button><button class="btn tonal sm" id="companionOpen" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3zM19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z"/></svg><span>Open in browser</span></button></div><small class="keep" id="companionTestOut" role="status"></small></div>' +
      (window.ServerKeys ? '<div class="field col"><div class="lbl">Keys from the companion<small>API keys saved on the companion\'s Keys page. Fetched once a day and kept encrypted on this phone, so they work away from home. A key you type in Gasket is used first. Never in backups, exports or the log.</small></div><small class="keep" id="keysState" role="status">' + esc(ServerKeys.describe()) + '</small><button class="btn tonal sm" id="keysRefresh" type="button">Refresh keys</button></div>' : '') + '</div>';

    h += '<div class="card"><h3>General</h3>' +
      '<div class="field"><div class="lbl">Ask before deleting<small>A confirmation before anything is deleted or removed — cars, mileage entries, saved trips, lists, the cache.</small></div>' + sw('confirmDeletes', S.confirmDeletes !== false) + '</div></div>';
    // first-time setup too (the download still asks first, and keeps going after setup). Setup opens before gemma.js
    // loads: a slot it fills when it does
    h += window.Gemma ? Gemma.settingsHtml() : '<div id="gemmaSlot"></div>';
    h += '<div class="card"><h3>Discounts</h3>' +
      '<div class="field"><div class="lbl">Walmart+ member<small>10¢/gal off (5¢ in Alabama) at Walmart, Murphy, Exxon, Mobil, CITGO; member pricing at Sam\'s.</small></div>' + sw('walmartPlus', S.walmartPlus) + '</div>' +
      '<div class="field"><div class="lbl">Club CITGO status<small>Stacks with Walmart+ at CITGO. Club 3¢, Premier 6¢ (12 fills of 8+ gal in a quarter).</small></div><select id="citgoTier">' +
      opt('none', 'Not a member', S.citgoTier) + opt('club', 'Club (3¢)', S.citgoTier) + opt('premier', 'Premier (6¢)', S.citgoTier) + '</select></div>' +
      '<div class="field' + (S.citgoTier === 'none' ? ' hidden' : '') + '" id="citgoBonusRow"><div class="lbl">Monthly CITGO bonus used<small>Triple Tuesday (3× your reward) and Friday Savings (+2¢) apply on their own at CITGO on a Tuesday or Friday — once a month each, on your first fill that day. Tap one after you use it so it stops for the rest of the month.</small>' +
        '<small class="keep citgo-today">' + citgoToday() + '</small></div>' +
        '<div class="chips mini" id="citgoUsed"><button data-cu="tuesday" class="' + (used('tuesday') ? 'on' : '') + '">Tue</button><button data-cu="friday" class="' + (used('friday') ? 'on' : '') + '">Fri</button></div></div>' +
      '<div class="field"><div class="lbl">Sam\'s Club price<small>Google normally shows Sam\'s member price, which Walmart+ gets you.</small></div><select id="samsMode">' +
      opt('member', 'Use as member price', S.samsMode) + opt('minus10', 'Take 10¢ off too', S.samsMode) + '</select></div>' +
      '<div class="field"><div class="lbl">CITGOs where Walmart+ didn\'t work<small class="keep" id="blCountSav">' + countOf(BL) + '</small></div><button class="btn tonal sm" id="blOpenSav">Manage</button></div>' +
      '<div class="field"><div class="lbl">Card cash back %<small>Optional; shown as its own line in the breakdown.</small></div><input type="number" id="cashbackPct" min="0" max="10" step="0.5" value="' + (S.cashbackPct || 0) + '"></div></div>';
    h += '<div class="card"><h3>Energy prices</h3>' +
      '<div class="field"><div class="lbl">Home electricity rate ($/kWh)<small>What you pay per kWh at home: your electric bill\u2019s total ÷ its kWh (delivery and taxes included). Trips use it for a plug-in hybrid\u2019s electric miles. Default ' + P.DEFAULTS.homeKwhPrice.toFixed(2) + ', about the U.S. average (EIA).</small></div><input type="number" id="homeKwhPrice" inputmode="decimal" min="0" max="2" step="0.01" value="' + homeRate().toFixed(2) + '"></div></div>';

    h += '<div class="card"><h3>Official price sources</h3>' +
      '<div class="field"><div class="lbl">Walmart (walmart.com)<small>Walmart\'s own store pages. Updated daily by Walmart.</small></div>' + sw('walmartDirect', S.walmartDirect !== false) + '</div>' +
      '<div class="field"><div class="lbl">Murphy USA (murphyusa.com)<small>Murphy\'s own store-finder map. Updated through the day.</small></div>' + sw('murphyDirect', S.murphyDirect !== false) + '</div>' +
      '</div>';
    h += '<div class="card"><h3>Prices</h3>' +
      '<div class="field"><div class="lbl">Round prices to the nearest cent<small>$3.199 shows as $3.20; $3.191 shows as $3.19. Only changes how prices look; savings are still worked out exactly.</small></div>' + sw('roundCents', !!S.roundCents) + '</div></div>';
    h += '<div class="card"><h3>Search</h3>' +
      '<div class="field"><div class="lbl">Search radius (miles)</div><input type="number" id="radiusMi" min="2" max="25" step="1" value="' + S.radiusMi + '"></div>' +
      '<div class="field"><div class="lbl">Mark prices stale after (hours)</div><input type="number" id="staleHours" min="1" max="168" step="1" value="' + S.staleHours + '"></div>' +
      '<div class="field"><div class="lbl">Hide stations with no price<small>Only on the map and in the list. Trips still count them: where no priced station is in reach (very rural stretches), a station with no posted price can be a stop, at an estimated price.</small></div>' + sw('hideUnpriced', !!S.hideUnpriced) + '</div>';
    Object.keys(P.BRANDS).forEach(function (k) {
      h += '<div class="field"><div class="lbl">' + esc(P.BRANDS[k].name) + '</div>' + sw('brand:' + k, S.brands[k]) + '</div>';
    });
    h += '</div>';
    h += '<div class="card"><h3>Trip planner</h3>' +
      '<div class="field"><div class="lbl">Estimate traffic energy (experimental)<small>Estimates stop-and-go fuel use and EV cabin energy using your Garage climate settings. Requires a traffic forecast for congestion effects. Values are estimates, not measured vehicle performance.</small></div>' + sw('trafficEnergy', S.trafficEnergy === true).replace('<input ', '<input id="trafficEnergy" ') + '</div>' +
      '<div class="field"><div class="lbl">Show cities when a route is imported<small>Free lookup from OpenStreetMap using each stop\'s spot (sends those coordinates to OpenStreetMap). No Google lookups.</small></div>' + sw('osmPreview', S.osmPreview !== false) + '</div>' +
      '<div class="field"><div class="lbl">Check which Exxon and Mobil stations take Walmart+<small>Free, from ExxonMobil\'s own station finder (sends the map area or route area to exxonmobilfuels.com). Stations it lists without Walmart+ don\'t get the 10¢. No Google lookups.</small></div>' + sw('xomCheck', S.xomCheck !== false) + '</div>' +
      '<div class="field"><div class="lbl">Look up posted speed limits<small>Free, from the Federal Highway Administration\'s road inventory (sends points along your route to geo.dot.gov). Off = state maximums only. No Google lookups.</small></div>' + sw('limitLookup', S.limitLookup !== false) + '</div>' +
      '<div class="field"><div class="lbl">Get prices when the app opens<small>Off: the map shows the last prices you got; tap ↻ (or Search this area) for fresh ones. On: searches nearby every time you open the app — uses Google lookups each time.</small></div>' + sw('autoRefresh', !!S.autoRefresh) + '</div>' +
      '<div class="field"><div class="lbl">Old saved prices on a trip<small>When a trip reuses stations whose prices are older than the hours above.</small></div><select id="priceRefreshMode">' + [['ask', 'Ask me'], ['always', 'Refresh'], ['never', 'Use on-device data']].map(function (o) { return '<option value="' + o[0] + '"' + ((S.priceRefreshMode || 'ask') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><div class="lbl">Leave earlier when traffic allows<small>Trips with time windows, every vehicle: leave as early as your window allows when traffic adds no more than the minutes below over the whole trip. Off: departures are picked by cost or time alone.</small></div>' + sw('earlyDepartOn', S.earlyDepartOn === true) + '</div>' +
      '<div class="field"><div class="lbl">Extra traffic allowed when leaving earlier<small>Minutes, whole trip (0–240).</small></div><input id="earlyDepartMin" type="number" inputmode="numeric" min="0" max="240" step="1" value="' + esc(S.earlyDepartMin == null ? 20 : S.earlyDepartMin) + '"></div>' +
      '<div class="field"><div class="lbl">Raise traffic allowance to fit my windows<small>If your usual allowance blocks a plan, try the smallest increase that works among the trips checked. Applies only to that plan.</small></div>' + sw('earlyDepartAutoRaise', S.earlyDepartAutoRaise === true) + '</div>' +
      '<div class="field"><div class="lbl">Always get fresh prices when finding stops<small>Off: stations and prices already found along a route are reused for up to ' + S.staleHours + ' hours (faster, fewer Google lookups). On: search again every time.</small></div>' + sw('alwaysRefresh', !!S.alwaysRefresh) + '</div>' +
      '<div class="field"><div class="lbl">Trip history<small class="keep" id="histCount">' + histCount() + '</small></div><button class="btn tonal sm" id="histClear">Clear</button></div>' + (window.RidbUI ? RidbUI.html() : '') + (window.EpaList ? EpaList.html() : '') + '</div>';
    h += '<div class="card"><h3>EV & hydrogen</h3>' +
      (window.ChargerData?ChargerData.settingsHtml():'') +
      '<div class="field col"><div class="lbl">HERE routing key (optional)<small>HERE: optional traffic forecasts, departure comparisons and toll estimates share this key and monthly limiter. A departure comparison uses one uncached request per tested time per leg; final planning can refine forecasts for stop delays. Check your HERE plan and billing limits. Toll answers are kept 30 days; near-term traffic 10 minutes, future traffic 6 hours. Get one: <a href="#" data-url="https://platform.here.com/">platform.here.com</a> → Access Manager → Apps → Register new app → Credentials → API Keys. Never logged or exported.</small></div><input type="password" id="hereKey" placeholder="' + keyHint('hereKey') + '" autocomplete="off" spellcheck="false" value="' + esc(typedKey('hereKey')) + '"></div>' +
      '<div class="field"><div class="lbl">Google website traffic forecasts<small>Keyless, estimated traffic at your projected arrival. Sends route sections and departure times to Google; origin timezone lookup uses Open-Meteo. Verification may be required. © Google.</small></div>' + sw('googleTraffic', S.googleTraffic !== false).replace('<input ', '<input id="googleTraffic" ') + '</div>' +
      '<div class="field"><div class="lbl">Use HERE for traffic forecasts<small>Optional alternative to Google website forecasts. Uses the shared HERE allowance; toll estimates remain independent.</small></div>' + sw('hereTraffic', S.hereTraffic === true).replace('<input ', '<input id="hereTraffic" ') + '</div>' +
      '<div class="field"><div class="lbl">HERE routing lookups this month<small class="keep">' + (N.hereCallsThisMonth ? N.hereCallsThisMonth() : 0) + ' used. Stops at this many (0 = no limit); traffic forecasts and toll lookups share this cap. Check your HERE account allowance.</small></div><input type="number" id="hereMonthlyCap" min="0" max="100000" step="100" value="' + (S.hereMonthlyCap == null ? 2000 : S.hereMonthlyCap) + '"></div>' +
      '<div class="field col"><div class="lbl">Car pictures key (optional)<small>Fuel API: pick one of your trim\'s factory colors under Edit and see your car in it. Demo keys show a large FUEL watermark on every picture (kept as is). Get one: <a href="#" data-url="https://fuelapi.com/demo">fuelapi.com</a>. Never logged or exported.</small></div><input type="password" id="fuelKey" placeholder="' + keyHint('fuelKey') + '" autocomplete="off" spellcheck="false" value="' + esc(typedKey('fuelKey')) + '"></div>'  + '</div>';
    h += '<div class="card"><h3>Station lists</h3>' +
      '<div class="field"><div class="lbl">Hidden stations<small class="keep" id="igCount">' + countOf(IG) + '</small></div><button class="btn tonal sm" id="igOpen">Manage</button></div>' +
      '<div class="field"><div class="lbl">Bad CITGO stations<small class="keep" id="blCount">' + countOf(BL) + '</small></div><button class="btn tonal sm" id="blOpen">Manage</button></div></div>';
    h += '<div class="card"><h3>Your data</h3>' +
      '<div class="field"><div class="lbl">Remembered stations & price history<small>Station locations, completed scan areas and price observations are shared across trips and map searches in app storage. Full backups include them. Clear cache keeps them; Rediscover checks an area again, while Update prices only checks known stations. To forget them all, use Delete selected data → Station locations and prices.</small></div></div>' +
      '<details class="disclosure-tile" id="portableExport"><summary>Export</summary>'+portableChecklist('export',Object.keys(portableTypes))+'<button class="btn tonal" id="exAll">Choose a folder…</button></details>' +
      '<div class="field col"><div class="lbl">Import</div><button class="btn tonal" id="imAll">Browse…</button></div>' +
      '<div class="field col"><div class="lbl">Full backup (moving to a new install)<small class="keep">Everything, exactly as it is: settings <b>including your API keys and home companion token</b>, cars, trips, all saved searches and prices, the bad CITGO list, the debug log and this month\'s Google lookup counts. Restoring replaces everything in the app, and lookup counts never go down, so your monthly cap still holds. Uses no lookups. Keep the file private — it has your keys.</small></div>' +
        '<div class="btns wrap"><button class="btn tonal sm" id="bkSave">Save full backup</button><button class="btn tonal sm" id="bkRestore">Restore full backup</button></div></div>' +
      '<div class="field"><div class="lbl">Clear cache<small>Clears temporary responses, AI explanations, speed limits and route lookups. Remembered stations, scanned areas, price history, trips, cars and settings stay.</small></div><button class="btn tonal sm" id="kvClear">Clear</button></div>' +
      '<details class="disclosure-tile" id="portableDelete"><summary>Delete selected data</summary>'+portableChecklist('delete',Object.keys(portableTypes))+'<button class="btn tonal caution" id="blDelAll">Delete selected</button></details>' +

      '<div class="field"><div class="lbl">Erase all data<small>Settings, API key, cars, mileage log, trips, the bad CITGO list and the cache — like a fresh install. This month\'s lookup count is kept so your safety cap still works.</small></div><button class="btn tonal sm danger-sm" id="eraseAll">Erase</button></div></div>';
    h += '<div class="card"><h3>Debugging</h3>' +
      '<div class="field"><div class="lbl">Debug logging<small>Keeps a log on this phone you can share for troubleshooting. Your API key is never written to it.</small></div>' + sw('debug', !!S.debug) + '</div>' +
      '<div class="field"><div class="lbl">How much detail</div><select id="logLevel">' +
      [[1, 'Errors only'], [2, 'Errors + warnings'], [3, 'Steps'], [4, 'Details'], [5, 'Everything']].map(function (o) {
        return '<option value="' + o[0] + '"' + (S.logLevel === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><div class="lbl">Show visual glitch button<small>Optional troubleshooting control during AI work. Requires Debug logging at Steps or higher. Off by default.</small></div>' + sw('visualGlitchButton',!!S.visualGlitchButton) + '</div>' +
      '<div class="field"><div class="lbl">Log<small class="keep" id="logCount">' + (window.FLog ? FLog.entries().length : 0) + ' entries</small></div>' +
      '<div class="btns"><button class="btn tonal sm" id="sLogView">View</button><button class="btn tonal sm" id="sLogShare">Share</button><button class="btn tonal sm" id="sLogClear">Clear</button></div></div></div>';
    h += '<div class="card"><h3>About</h3><div class="field"><div class="lbl">Gasket ' + esc(N.appVersion ? N.appVersion() : '') + '<small>The code this app includes and the data it uses, with their licenses.</small></div>' +
      '<button class="btn tonal sm" id="licOpen">Licenses & credits</button></div></div>';
    h += '<button class="btn primary" id="sDone">' + (onboarding ? 'Save & find gas' : 'Done') + '</button>';
    h += '<p class="lead" style="margin-top:16px;font-size:12.5px">Prices: Google Maps (crowd/partner-sourced, not guaranteed). Discount rules as published by Walmart and CITGO, Oct 2026 — the Walmart app\'s Gas Savings page is the final word on which locations participate.</p>';
    var pg = $('settings'),oldBody=pg.querySelector('.settings-body');if(oldBody&&oldBody._hint)oldBody._hint._dispose();pg.classList.add('settings-layout');pg.innerHTML='<header class="settings-bar">'+heading+'</header><div class="settings-body">'+h+'</div>'; pg.classList.remove('hidden');pg.querySelector('.settings-body').scrollTop=0;scrollHint(pg.querySelector('.settings-body'));
    pg.querySelectorAll('a[data-url]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); N.openUrl(a.dataset.url); }; });
    if(window.KeySetup)KeySetup.reveal(pg);
    $('sDone').onclick = function () { closeSettings(true); };
    if (window.Gemma) Gemma.bindSettings();
    WorkerSettings.bind({S:S,N:N});
    $('sLogView').onclick = function () { showLog(); };
    // 0.0.620: the companion's own page in the phone's default browser (sign in to Google, answer a check). Only the
    // address is needed: the page itself doesn't take the token.
    if ($('companionOpen')) $('companionOpen').onclick = function () {
      var raw = $('companionUrl').value.trim(), u = null;
      try { u = new URL(raw); } catch (e) { u = null; }
      if (!u || !/^https?:$/.test(u.protocol)) { $('companionTestOut').textContent = 'Enter the companion address first.'; return; }
      u.pathname = u.pathname.replace(/\/+$/, '') + '/'; u.search = ''; u.hash = '';
      $('companionTestOut').textContent = '';
      N.openUrl(u.href);
    };
    if ($('companionTest')) $('companionTest').onclick = function () {
      var b = this, out = $('companionTestOut');
      var cfg = { companionUrl: $('companionUrl').value.trim(), companionToken: $('companionToken').value.trim() };
      b.disabled = true; out.textContent = 'Checking…';
      window.Companion.probe(cfg).then(function (p) {
        out.textContent = p.message;
        if (window.FLog) FLog.info('companion', 'Home companion test', { step: p.step, host: p.host || null, httpStatus: p.httpStatus || null });
      }).catch(function (e) { out.textContent = 'Check failed: ' + (e && e.message || e); }).then(function () { b.disabled = false; });
    };
    if ($('keysRefresh')) $('keysRefresh').onclick = function () {
      var b = this, out = $('keysState');
      b.disabled = true; out.textContent = 'Fetching…';
      ServerKeys.refresh({ companionUrl: $('companionUrl').value.trim(), companionToken: $('companionToken').value.trim() }).then(function (r) { out.textContent = r.ok ? ServerKeys.describe() : r.message; b.disabled = false; });
    };
    $('blOpen').onclick = $('blOpenSav').onclick = function () { openBlPage('blBad'); };
    $('igOpen').onclick = function () { openBlPage(); };
    $('licOpen').onclick = openLicPage;
    bindPortable($('portableExport'),$('exAll'),exportPortable);
    bindPortable($('portableDelete'),$('blDelAll'),deletePortable);
    $('imAll').onclick=function(){importPortable().catch(function(e){toast(e.message);});};

    $('bkSave').onclick = function () { fullBackup(this); };
    $('bkRestore').onclick = function () { fullRestore(this); };
    $('sLogShare').onclick = function () { shareLog(); };
    pg.querySelector('[data-k="visualGlitchButton"]').onchange=function(){S.visualGlitchButton=this.checked;save();if(window.Tasks)Tasks.draw();};
    $('histClear').onclick = function () {
      var o = KV.get('trips', 'index'), n = o && o.v ? o.v.length : 0;
      if (!n) { toast('No saved trips.'); return; }
      confirmDel({ title: 'Clear your trip history?', body: 'Deletes ' + n + ' saved trip' + (n === 1 ? '' : 's') + '. Reopening one later would need new lookups.', action: 'Clear' }).then(function (ok) {
        if (!ok) return; KV.clear('trips'); $('histCount').textContent = histCount(); toast('Cleared ' + n + ' saved trip' + (n === 1 ? '' : 's') + '.');
      });
    };
    $('citgoTier').onchange = function () { $('citgoBonusRow').classList.toggle('hidden', this.value === 'none'); };
    $('citgoUsed').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      b.classList.toggle('on'); P.setCitgoRedeemed(S,b.dataset.cu,P.monthKey(),b.classList.contains('on'));
      document.querySelector('.citgo-today').textContent = citgoToday();
    };
    $('kvClear').onclick = function () {
      confirmDel({ title: 'Clear the cache?', body: 'Temporary responses, AI explanations, speed limits and route lookups will be cleared. Remembered stations, scanned areas, price history, trips, cars and settings stay.', action: 'Clear' }).then(function (ok) {
        if (!ok) return; var n = 0; CACHE_NS.forEach(function (ns) { n += KV.clear(ns); });window.dispatchEvent(new Event('cacheclear')); toast('Cleared ' + n + ' saved answers.');
      });
    };
    $('eraseAll').onclick = function () {
      var b = this;
      if (S.confirmDeletes !== false) {
        confirmDel({ title: 'Erase all your data?', body: 'Settings, API keys, cars, mileage log, trips, the bad CITGO list and the cache — like a fresh install. This can\'t be undone.', action: 'Erase everything' }).then(function (ok) { if (ok) eraseAll(); });
        return;
      }
      if (!b.classList.contains('armed')) {       // two taps: the first one only asks
        b.classList.add('armed'); b.textContent = 'Tap again to erase';
        setTimeout(function () { b.classList.remove('armed'); b.textContent = 'Erase'; }, 4000);
        return;
      }
      eraseAll();
    };
    $('sLogClear').onclick = function () {
      confirmDel({ title: 'Clear the debug log?', action: 'Clear' }).then(function (ok) { if (!ok) return; if (window.FLog) FLog.clear(); $('logCount').textContent = '0 entries'; toast('Log cleared.'); });
    };
    $('sDemo').onclick = function () {
      DemoUI.open();
    };
    if(window.SettingsNav)SettingsNav.attach(window.__app,pg);
    if(window.ChargerData)ChargerData.attach(pg);if(window.RidbUI)RidbUI.attach(pg);if(window.EpaList)EpaList.attach(pg);
  }
  function logHeader() {
    return 'Gasket ' + (N.appVersion ? N.appVersion() : '') + ' debug log · ' + new Date().toString() + ' · level ' + S.logLevel + '\n';
  }
  function shareLog() {
    if (!window.FLog || !FLog.entries().length) { toast(S.debug ? 'The log is empty.' : 'Turn on Debug logging first.'); return; }
    shareFile('gasket-log-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt', 'text/plain', logHeader() + FLog.text().slice(-1200000)+(window.VisualDiagnostics?VisualDiagnostics.report():''), 'Gasket debug log');
  }
  /** Save a big text file and offer it to other apps as a file (in the background — the app never waits on it). */
  function shareFile(name, mime, text, subject, btn) {
    if (btn) { btn.disabled = true; btn.dataset.lbl = btn.dataset.lbl || btn.textContent; btn.textContent = 'Saving…'; }
    var done = function (r) {
      if (btn) { btn.disabled = false; btn.textContent = btn.dataset.lbl; }
      if (r && r.error) toast('Couldn\'t save: ' + r.error); else if (r && r.path) toast('Saved to ' + r.path);
    };
    if (N.saveAndShare && window.__trip && window.__trip.call) return window.__trip.call('saveAndShare', name, mime, text, subject).then(done, function (e) { done({ error: String(e) }); });
    N.shareText(subject, text.slice(0, 100000)); done(null);   // older app: text only
  }
  window.__shareFile = shareFile;
  function showLog() {
    var pg = $('logPage');
    if (!pg) { pg = document.createElement('section'); pg.id = 'logPage'; pg.className = 'page'; document.body.appendChild(pg); }
    var txt = (window.FLog ? FLog.text() : '')+(window.VisualDiagnostics?VisualDiagnostics.report():'');
    pg.innerHTML = '<div class="t-head"><h1>Debug log</h1><button class="x" id="lgClose" aria-label="Close">✕</button></div>' +
      '<p class="lead small">' + (S.debug ? 'Newest at the bottom. Large logs show a preview; Share and Save include the full log.' : 'Debug logging is off — turn it on in Settings to record.') + '</p>' +
      '<pre class="logtxt">' + esc(txt.slice(-150000) || '(empty)') + '</pre>' +
      '<div class="btn-row"><button class="btn tonal" id="lgShare">Share</button><button class="btn tonal" id="lgSave">Save to Downloads</button></div>';
    pg.classList.remove('hidden');
    var pre = pg.querySelector('.logtxt'); pre.scrollTop = pre.scrollHeight;
    $('lgClose').onclick = function () { pg.classList.add('hidden'); };
    $('lgShare').onclick = shareLog;
    $('lgSave').onclick = function () {
      var where = N.saveDownload('gasket-log-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt', 'text/plain', logHeader() + (txt || ''));
      toast(/^error/.test(where) ? 'Couldn\'t save: ' + where : 'Saved to ' + where);
    };
  }
  window.__showLog = showLog;
  function histCount() { var o = KV && KV.get('trips', 'index'), n = o && o.v ? o.v.length : 0; return n ? n + ' saved trip' + (n === 1 ? '' : 's') + ' — reopen them with no lookups' : 'No saved trips yet'; }
  function citgoToday() {
    var d = new Date().getDay(), b = P.citgoBonus(S, new Date());
    if (d !== 2 && d !== 5) return '';
    var name = d === 2 ? 'Triple Tuesday' : 'Friday Savings';
    return b === 'none' ? 'Today: ' + name + ' already used.' : 'Today: ' + name + ' applies.';
  }
  function opt(v, label, cur) { return '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + label + '</option>'; }
  function fmtSha(s) { return String(s).replace(/(..)(?!$)/g, '$1:'); }
  function closeSettings(apply) {
    var previousHereTraffic = S.hereTraffic === true;
    var previousTrafficEnergy = S.trafficEnergy === true;
    var previousGoogleTraffic = S.googleTraffic !== false;
    var pg = $('settings'); if (pg.classList.contains('hidden')) return false;
    var hadKey = !!S.apiKey;
    S.apiKey = $('apiKey').value.trim(); apiCount();
    S.monthlyCap = Math.max(0, parseInt($('monthlyCap').value, 10) || 0);
    S.routesMonthlyCap = Math.max(0, parseInt($('routesMonthlyCap').value, 10) || 0);
    S.trafficWorkers=$('trafficWorkers').dataset.manual==='yes'?Math.min(50,Math.max(1,parseInt($('trafficWorkers').value,10)||1)):null;
    S.keylessSearchMethod=$('keylessSearchMethod').value;
    if($('searchRate'))S.searchRate=Math.min(7.4,Math.max(1,parseFloat($('searchRate').value)||7.4));
    S.keylessWorkers=$('keylessWorkers').dataset.manual==='yes'?Math.min(50,Math.max(1,parseInt($('keylessWorkers').value,10)||4)):null;
    S.citgoTier = $('citgoTier').value;
    S.samsMode = $('samsMode').value;
    S.cashbackPct = Math.min(10, Math.max(0, parseFloat($('cashbackPct').value) || 0));
    if ($('homeKwhPrice')) { var hk = parseFloat($('homeKwhPrice').value); S.homeKwhPrice = Number.isFinite(hk) && hk >= 0 && hk <= 2 ? Math.round(hk * 1000) / 1000 : P.DEFAULTS.homeKwhPrice; }
    S.radiusMi = Math.min(25, Math.max(2, parseFloat($('radiusMi').value) || 8));
    S.staleHours = Math.max(1, parseFloat($('staleHours').value) || 24);
    if ($('priceRefreshMode')) S.priceRefreshMode = $('priceRefreshMode').value;
    if ($('earlyDepartMin')) { var em = parseInt($('earlyDepartMin').value, 10); S.earlyDepartMin = Number.isFinite(em) ? Math.max(0, Math.min(240, em)) : 20; }
    S.logLevel = parseInt($('logLevel').value, 10) || 5;
    S.nrelKey = $('nrelKey').value.trim();
    S.ocmKey = $('ocmKey').value.trim();
    S.evUseDOE = $('evUseDOE').checked; S.evUseOCM = $('evUseOCM').checked; if ($('evNetPrices')) S.evNetPrices = $('evNetPrices').checked; S.evRefreshPrices = $('evRefreshPrices').checked;
    if ($('evPriceAgeHours')) S.evPriceAgeHours = Math.max(1,Math.min(720,Number($('evPriceAgeHours').value)||24));
    if ($('evAllowUnknownPrices')) S.evAllowUnknownPrices = $('evAllowUnknownPrices').checked;
    if ($('hereKey')) { S.hereKey = $('hereKey').value.trim(); apiCount(); }
    if ($('hereMonthlyCap')) S.hereMonthlyCap = Math.max(0, parseInt($('hereMonthlyCap').value, 10) || 0);
    if ($('fuelKey')) { var fk = $('fuelKey').value.trim(); if (fk !== typedKey('fuelKey')) { S.fuelKey = fk; if (window.CarPics) CarPics.keyChanged(); } }
    var hadCompanion = !!S.companionUrl, wasCompanion = S.companionUrl + ' ' + S.companionToken;
    if ($('companionUrl')) S.companionUrl = $('companionUrl').value.trim();
    if ($('companionToken')) S.companionToken = $('companionToken').value.trim();
    if (window.ServerKeys) { if (hadCompanion && !S.companionUrl) ServerKeys.clear(); else if (wasCompanion !== S.companionUrl + ' ' + S.companionToken) ServerKeys.refresh(); }
    // 0.0.639: Trip defaults (buffer, savings, detour, …) are edited in the trip template (tripui.js openTemplate)
    pg.querySelectorAll('input[type=checkbox]').forEach(function (cb) {
      var k = cb.dataset.k;
      if(!k)return;
      if (k.indexOf('brand:') === 0) S.brands[k.slice(6)] = cb.checked; else S[k] = cb.checked;
    });
    save();
    pg.classList.add('hidden');
    if(previousHereTraffic !== (S.hereTraffic === true) || previousTrafficEnergy !== (S.trafficEnergy === true) || previousGoogleTraffic !== (S.googleTraffic !== false))window.dispatchEvent(new Event('trafficsettingschange'));
    if(pg.dataset.discountKey!==discountKey()&&window.__trip&&__trip.discountsChanged)__trip.discountsChanged();
    stations = stations.filter(function (s) { return S.brands[s.brand]; });
    render();
    if (selectedId) openDetail(selectedId);
    if(window.__onboardingSettings)return true;
    var firstSetup = !S.setupDone; S.setupDone = true; save();
    if (apply && !demo && ((S.apiKey && !hadKey) || (firstSetup && !lastFetch))) { var c = me || map.getCenter(); fetchAround(c.lat, c.lng); }
    return true;
  }

  // ---------- buttons ----------
  $('wmCheckGo').onclick = function () {
    if (checkHome) {
      if (this.dataset.step === 'open') { checkButton('done', true); if (N.openUrl) N.openUrl(checkHome); return; }
      $('wmCheck').classList.add('hidden'); var k = checkKey; checkHome = null;
      if (window.FLog) FLog.info('companion', 'Google check on the home companion marked done');
      if (window.onSiteVerified) window.onSiteVerified(k);
      return;
    }
    if (checkKey && N.siteVerify) window.dispatchEvent(new Event('sitecheckopened')); // the notification stays until the check is done
    $('wmCheck').classList.add('hidden'); if (checkKey && N.siteVerify) N.siteVerify(checkKey);
  };
  $('wmCheckX').onclick = function () { $('wmCheck').classList.add('hidden');if(checkKey==='restmaps')window.dispatchEvent(new Event('restmapscancel'));window.dispatchEvent(new Event('trafficcancel'));if(window.EVPrices)EVPrices.dismissCheck();if(window.KeylessGas&&KeylessGas.isPaused&&KeylessGas.isPaused())KeylessGas.cancel(); };
  $('btnSettings').onclick = function () { openSettings(false); };
  $('btnLocate').onclick = function () {
    if (me) { movedByUser = false; map.setView([me.lat, me.lng], Math.max(map.getZoom(), zoomForRadius(S.radiusMi))); $('btnArea').classList.add('hidden'); }
    N.locate();
  };
  $('btnRefresh').onclick = function () {
    if (altMode() && window.AltFuel) return AltFuel.refresh(movedByUser);
    // Rediscover covers the whole visible map (it was the small circle around you: 5 areas however far you zoomed out)
    var view=function(){var b=map.getBounds();return [b.getSouth(),b.getWest(),b.getNorth(),b.getEast()];};
    refreshMenu(this,function(){
      var c=map.getCenter(),previous=S.keylessRegular;S.keylessRegular=false;
      try{fetchAround(c.lat,c.lng,view());}finally{S.keylessRegular=previous;}
    },refreshKnownMap,visibleStations().length>0,function(){var c=map.getCenter();fetchAround(c.lat,c.lng,view(),'discover');},drawStart);
  };
  // ---------- one station search or price update at a time, which can run in the background ----------
  // A job: {kind: 'trip' | 'map', label, cancel(), inline() (true while its own screen shows its progress)}. While one
  // runs, body.job-on grays out what would change its data or start another search (grades, fuel mode, refresh, search
  // this area, settings, other trips); the status bar (#jobBar) shows its progress with a ✕ to cancel. Progress is
  // drawn at most once a frame, so the work never makes the screen or touch lag.
  var job = null, jobRaf = 0, jobDoneT = 0;
  var JOB_LOCKS = ['btnMode', 'btnRefresh', 'btnArea', 'btnSettings'];
  function jobStart(o) {
    clearTimeout(jobDoneT);
    job = Object.assign({ frac: 0, text: o.label || 'Working…' }, o);
    document.body.classList.add('job-on');
    JOB_LOCKS.concat(job.locks || []).forEach(function (id) { var b = $(id); if (b) b.disabled = true; });
    document.body.classList.toggle('job-map', job.kind === 'map');
    if ($('refreshMenu')) $('refreshMenu').remove();
    jobDraw(); return job;
  }
  function jobProg(f, text) {
    if (!job) return;
    if (f != null) job.frac = Math.max(0, Math.min(1, f)); if (text) job.text = text;
    if (!jobRaf) jobRaf = requestAnimationFrame(function () { jobRaf = 0; jobDraw(); });
  }
  /** done: {text, action, onAction} shown for a few seconds (e.g. "Stops are ready · Open"), or nothing. */
  function jobEnd(done) {
    var locks = JOB_LOCKS.concat(job && job.locks || []);
    job = null; document.body.classList.remove('job-on', 'job-map');
    locks.forEach(function (id) { var b = $(id); if (b) b.disabled = false; });
    if (window.Tasks) { Tasks.remove('stations', done); return; }
    var bar = $('jobBar'); if (!bar) return;
    if (done && done.text) {
      bar.className = 'job-bar done'; bar.innerHTML = '<span class="jb-t">' + esc(done.text) + '</span>' + (done.action ? '<button class="btn primary sm jb-go">' + esc(done.action) + '</button>' : '') + '<button class="jb-x" aria-label="Close">✕</button>';
      bar.querySelector('.jb-x').onclick = function () { bar.classList.add('hidden'); };
      if (done.action) bar.querySelector('.jb-go').onclick = function () { bar.classList.add('hidden'); done.onAction(); };
      jobDoneT = setTimeout(function () { bar.classList.add('hidden'); }, 10000);
    } else bar.classList.add('hidden');
  }
  /** The status bar's words in a full-screen menu, where it's one line: "Stations 12/170 · ~5 min". */
  function jobShort(t) {
    return String(t || '').replace(/^Discovering stations/, 'Stations').replace(/^Refreshing (?:saved )?prices/, 'Prices').replace(/^Checking (\w+(?: \w+)?) website prices/, '$1 prices')
      .replace(/ areas to (?:search|check)/, ' areas').replace(/(\d+\/\d+) areas/, '$1').replace(/ · Estimating time…/, '').replace(/ remaining/, ' left').replace(/^Finding stations$/, 'Stations');
  }
  function jobDraw() {
    if (window.Tasks) {
      if (job) Tasks.upsert('stations', { text: job.cancelling ? 'Cancelling…' : job.text, frac: job.frac, priority: 10, inline: job.inline, cancel: function () { if (job && job.cancel) { job.cancelling = true; job.cancel(); } } });
      else Tasks.draw();
      return;
    }
    var bar = $('jobBar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'jobBar'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
    if (!job) { bar.classList.add('hidden'); return; }
    if (!bar.querySelector('.pbar') || bar.classList.contains('done')) {
      bar.className = 'job-bar';
      bar.innerHTML = '<span class="jb-t"></span><span class="pbar"><i></i></span><span class="pct"></span><button class="jb-x" aria-label="Cancel">✕</button>';
      bar.querySelector('.jb-x').onclick = function () { if (job && job.cancel) { bar.querySelector('.jb-t').textContent = 'Cancelling…'; job.cancelling = true; job.cancel(); } };
    }
    bar.classList.toggle('hidden', !!(job.inline && job.inline()));
    if (!job.cancelling) bar.querySelector('.jb-t').textContent = document.body.classList.contains('trip-full') ? jobShort(job.text) : job.text;
    bar.querySelector('.pbar i').style.width = Math.round(job.frac * 100) + '%';
    bar.querySelector('.pct').textContent = Math.round(job.frac * 100) + '%';
  }
  function refreshMenu(anchor,api,web,allowWeb,discover,drawArea){
    var old=$('refreshMenu');if(old){old.remove();return;}
    var menu=document.createElement('div');menu.id='refreshMenu';menu.className='refresh-menu';menu.setAttribute('role','menu');
    // the same blue buttons as the trip's refresh card, each with its (?) beside it; a tap anywhere else closes it
    var row=function(k,label,off,help,why){return '<button class="btn primary'+(why?' rf-off':'')+'" data-refresh="'+k+'" role="menuitem"'+(off||why?' disabled':'')+'><span class="rf-l">'+label+'</span>'+(why?'<small class="rf-why">'+why+'</small>':'')+'</button>'+qBtn(help);};
    // a view too wide to scan whole (more search cells than allowed) can't be rediscovered
    var wide='';try{var mb=map.getBounds();if(mb.isValid()&&window.KeylessGas)KeylessGas.mapAreas([mb.getSouth(),mb.getWest(),mb.getNorth(),mb.getEast()],P);}catch(e){wide='Disabled - Zoom in to re-enable';}
    menu.innerHTML=row('web','Refresh prices · No API',!allowWeb,'Updates the prices of the stations already on the map from the Google Maps website, Walmart and Murphy USA. No API calls.'+(!allowWeb?' Nothing on the map to refresh yet.':''))+
      row('discover','Rediscover stations · No API',false,'Scans this area again, including remembered cells, for new or changed stations. Slower: websites can omit stations or prices. Ordinary Search this area only discovers unknown cells.',wide)+
      (drawArea&&window.DrawArea?row('draw','Draw an area · No API',false,'Draw around just the stretch you care about (a corridor, a few towns) instead of searching everything on screen. Only the search areas your outline touches are searched, each one whole, for stations and their prices. Fewer searches, fewer Google checks. No API calls.'):'')+
      row('api','Rediscover stations · API',!S.apiKey,'Scans this area again with Google\'s Places API, including remembered cells. Uses your monthly budget; incomplete pages remain eligible for another search.'+(!S.apiKey?' Add the recommended API key in Settings to use this.':''),wide);
    document.body.appendChild(menu);
    var away=function(e){if(menu.contains(e.target)||anchor.contains(e.target)||e.target.closest('.qpop'))return;menu.remove();document.removeEventListener('pointerdown',away,true);};
    document.addEventListener('pointerdown',away,true);   // opened on click: this tap's pointerdown is already past
    menu.onclick=function(e){var b=e.target.closest('[data-refresh]');if(!b||b.disabled)return;menu.remove();document.removeEventListener('pointerdown',away,true);if(b.dataset.refresh==='web')web();if(b.dataset.refresh==='api')api();if(b.dataset.refresh==='discover'&&discover)discover();if(b.dataset.refresh==='draw'&&drawArea)drawArea();};
  }
  // ---------- draw an area to update (0.0.581) ----------
  // The map stops moving; a finger (or mouse) draws a line that may not cross itself. Brought back near its start it
  // snaps shut into a polygon, and every search cell the polygon touches is searched whole (DrawArea.cellsFor).
  var draw=null;
  var DRAW_HINT='Draw around the area with your finger. Bring the line back to where it started to close it.';
  function drawStart(){
    if(draw||pending||job||!window.DrawArea||!window.StationStore)return;
    var layer=document.createElement('div'),bar=document.createElement('div'),back=document.createElement('button'),was={};
    // 0.0.587: drawing clears the screen (map labels and the app's buttons hide); a back chevron top left leaves.
    back.id='drawBack';back.type='button';back.className='icon draw-back';back.dataset.draw='cancel';back.setAttribute('aria-label','Back');
    back.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg>';
    back.addEventListener('click',function(){drawEnd();});
    layer.id='drawLayer';layer.innerHTML='<svg aria-hidden="true"><polyline></polyline><circle r="7" cx="-20" cy="-20"></circle></svg>';
    bar.id='drawBar';bar.setAttribute('role','dialog');bar.setAttribute('aria-label','Draw an area to update');
    document.body.appendChild(layer);document.body.appendChild(bar);document.body.appendChild(back);document.body.classList.add('draw-on');
    ['dragging','touchZoom','doubleClickZoom','scrollWheelZoom','boxZoom','keyboard'].forEach(function(k){if(map[k]&&map[k].enabled){was[k]=map[k].enabled();map[k].disable();}});
    draw={pts:[],ll:[],closed:false,cells:null,shapes:null,layer:layer,bar:bar,back:back,was:was,stroke:null,hint:DRAW_HINT,err:false};
    var at=function(e){var r=map.getContainer().getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
    layer.addEventListener('pointerdown',function(e){
      if(!draw||draw.closed)return;var p=at(e),pts=draw.pts;
      if(pts.length&&Math.hypot(p.x-pts[pts.length-1].x,p.y-pts[pts.length-1].y)>40){drawHint('Continue from the end of your line, or tap Clear to start over.',true);return;}
      e.preventDefault();draw.stroke=e.pointerId;try{layer.setPointerCapture(e.pointerId);}catch(_){}
      if(!pts.length){DrawArea.step(pts,p);draw.ll.push(map.containerPointToLatLng([p.x,p.y]));drawHint(DRAW_HINT,false);}
      drawPaint();
    });
    layer.addEventListener('pointermove',function(e){
      if(!draw||draw.closed||draw.stroke!==e.pointerId)return;e.preventDefault();
      var p=at(e),r=DrawArea.step(draw.pts,p);
      if(r==='added'){draw.ll.push(map.containerPointToLatLng([p.x,p.y]));if(draw.err)drawHint(DRAW_HINT,false);drawPaint();}
      else if(r==='cross'){drawHint('The line can\'t cross itself. Go back and draw around.',true);}
      else if(r==='closed')drawClose();
    });
    var lift=function(e){if(draw&&draw.stroke===e.pointerId)draw.stroke=null;};
    layer.addEventListener('pointerup',lift);layer.addEventListener('pointercancel',lift);
    bar.addEventListener('click',function(e){var b=e.target.closest('[data-draw]');if(!b||b.disabled||!draw)return;var k=b.dataset.draw;
      if(k==='cancel')return drawEnd();
      if(k==='clear'){drawClear();return;}
      if(k==='go'){var cells=draw.cells,cv=DrawArea.cover(cells);drawEnd();fetchAround((cv[0]+cv[2])/2,(cv[1]+cv[3])/2,cv,'discover',cells);}
    });
    document.addEventListener('keydown',drawKey,true);
    drawBar();
  }
  function drawKey(e){if(draw&&e.key==='Escape'){e.preventDefault();drawEnd();}}
  function drawHint(text,err){if(!draw)return;draw.hint=text;draw.err=!!err;draw.layer.classList.toggle('cross',!!err);drawBar();}
  function drawBar(){
    if(!draw)return;var n=draw.cells?draw.cells.length:0;
    var html='<div class="draw-hint'+(draw.err?' err':'')+'" role="status">'+esc(draw.hint)+'</div><div class="draw-actions">'+
      '<button class="btn tonal" data-draw="clear"'+(draw.pts.length?'':' disabled')+'>Clear</button>'+
      (draw.closed&&n?'<button class="btn primary" data-draw="go">Update prices · '+n+' area'+(n===1?'':'s')+'</button>':'')+'</div>';
    if(draw.bar.innerHTML!==html)draw.bar.innerHTML=html;
  }
  function drawPaint(){
    if(!draw)return;var svg=draw.layer.querySelector('svg'),line=svg.querySelector('polyline'),dot=svg.querySelector('circle'),pts=draw.pts;
    line.setAttribute('points',draw.closed?'':pts.map(function(p){return p.x.toFixed(1)+','+p.y.toFixed(1);}).join(' '));
    dot.setAttribute('cx',pts.length&&!draw.closed?pts[0].x:-20);dot.setAttribute('cy',pts.length&&!draw.closed?pts[0].y:-20);
  }
  function drawClose(){
    if(!draw)return;draw.closed=true;draw.stroke=null;
    try{draw.cells=DrawArea.cellsFor(draw.ll.map(function(l){return {lat:l.lat,lng:l.lng};}),StationStore);}
    catch(e){draw.closed=false;drawClear();drawHint(e.message,true);return;}
    var g=L.layerGroup();
    draw.cells.forEach(function(c){L.rectangle([[c.bounds[0],c.bounds[1]],[c.bounds[2],c.bounds[3]]],{className:'draw-cell',weight:1,dashArray:'6 5',color:'#1f6fb2',opacity:.6,fillOpacity:.06,interactive:false}).addTo(g);});
    L.polygon(draw.ll,{className:'draw-shape',weight:3,color:'#1f6fb2',fillOpacity:.12,interactive:false}).addTo(g);
    g.addTo(map);draw.shapes=g;
    var n=draw.cells.length;drawHint(n+' search area'+(n===1?'':'s')+': each one your outline touches is searched whole.',false);drawPaint();
  }
  function drawClear(){if(!draw)return;if(draw.shapes){map.removeLayer(draw.shapes);draw.shapes=null;}draw.pts=[];draw.ll=[];draw.closed=false;draw.cells=null;draw.stroke=null;drawHint(DRAW_HINT,false);drawPaint();}
  function drawEnd(){
    if(!draw)return;var d=draw;draw=null;
    if(d.shapes)map.removeLayer(d.shapes);d.layer.remove();d.bar.remove();d.back.remove();document.body.classList.remove('draw-on');
    Object.keys(d.was).forEach(function(k){if(d.was[k])map[k].enable();});
    document.removeEventListener('keydown',drawKey,true);
  }
  window.__drawArea={start:function(){drawStart();},end:drawEnd,state:function(){return draw&&{pts:draw.pts.length,closed:draw.closed,cells:draw.cells?draw.cells.map(function(c){return c.id;}):null,hint:draw.hint,err:draw.err};}};

  async function refreshKnownMap(){
    if(pending||job)return;
    jobStart({kind:'map',label:'Refreshing prices · No API',cancel:function(){KeylessGas.cancel();}});
    var original=stations,known=visibleStations();
    try{
      var r=await KeylessGas.refreshKnown(known,function(f,label){jobProg(f,label);},[],S.grade);
      if(stations!==original){status('Map changed; completed observations kept in price history.',true);return;}
      if(window.PriceHistory)PriceHistory.observe(r.stations);
      var by=new Map(r.stations.map(function(s){return [s.brand+'|'+s.id,s];}));
      gStations=gStations.map(function(s){return by.get(s.brand+'|'+s.id)||s;});
      Object.keys(official).forEach(function(k){official[k]=official[k].map(function(s){return by.get(s.brand+'|'+s.id)||s;});});
      stations=stations.map(function(s){return by.get(s.brand+'|'+s.id)||s;});
      N.saveCache(JSON.stringify({lastFetch:lastFetch,g:gStations,o:official}));render();
      status((r.cancelled?'Cancelled · ':'')+r.updated+'/'+r.total+' prices refreshed; '+r.retained+' unchanged. No API calls.',!!r.errors.length);
      if(r.blocked)showSiteCheck(r.blockedSite||'gasweb',r.blockedSite==='walmart'?'Walmart':r.blockedSite==='murphy'?'Murphy USA':'Google Maps web');
    }catch(e){status(e.message,true);}finally{jobEnd();}
  }
  $('btnArea').onclick = function () {
    if (altMode() && window.AltFuel) { $('btnArea').classList.add('hidden'); return AltFuel.refresh(true); }
    var c = map.getCenter(), b = map.getBounds();   // scans read the whole map, under the sheet too (0.0.634)
    fetchAround(c.lat, c.lng, [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]);
  };
  window.onBack = function () { if (draw) { drawEnd(); return true; } if (window.__cfmClose) { window.__cfmClose(); return true; } if (window.Tasks && Tasks.back()) return true; if (document.querySelector('.qpop')) { window.__closeQ(); return true; } if (window.__subClose) { window.__subClose(); return true; } var lp = $('logPage'); if (lp && !lp.classList.contains('hidden')) { lp.classList.add('hidden'); return true; }
    if (!$('blPage').classList.contains('hidden')) { $('blPage').classList.add('hidden'); return true; }
    if (!$('licPage').classList.contains('hidden')) { $('licPage').classList.add('hidden'); return true; }
    if(window.Onboarding&&Onboarding.back())return true;
    if(window.SettingsNav&&SettingsNav.back())return true;
    if(!$('settings').classList.contains('hidden'))return closeSettings(true);
    return (window.__tripBack && window.__tripBack()) || closeSettings(true) || closeDetail() || (function () {
    if ($('listSheet').classList.contains('open')) { setListOpen(false); return true; } return false; })(); };

  // ---------- startup ----------
  function loadCache() {
    try {
      var c = JSON.parse(N.loadCache() || '{}');
      if (c.lastFetch && (c.g || c.o)) {
        gStations = c.g || []; official = c.o || {}; lastFetch = c.lastFetch;
        stations = P.mergeOfficial(gStations, allOfficial()).filter(function (s) { return S.brands[s.brand]; });
      }
    } catch (e) {}
  }
  buildGrades();
  if(window.GasketStartup)GasketStartup.stage('Restoring saved stations…');
  loadCache();
  if(window.GasketStartup)GasketStartup.stage('Preparing the map…');
  if (lastFetch) map.setView([lastFetch.lat, lastFetch.lng], zoomForRadius(S.radiusMi));
  render();
  // The short first-run walkthrough starts after all feature modules have loaded.
  // 0.0.595 (owner): the loading screen stays up while Gasket finds you (at most the 6 s below, plus a margin)
  // (the phone only: the desktop stand-in answers in 300 ms and UI tests start tapping as soon as the page loads)
  if (window.Native && window.GasketStartup && GasketStartup.hold) GasketStartup.hold('location', 7000);
  N.locate();
  setTimeout(function () { if (!located) { markLocated(); render(); } }, 6000);   // no fix: draw where the map is
  window.addEventListener('resize', sizeSheet);
  setTimeout(function () { loadLogos(); }, 0);
  /** Saved answers (searches, speed limits, routes) in the app's private storage: {t: saved ms, v: value}. */
  // Android's bridge copies a saved string into a 256 MB Java heap (twice its length in bytes, plus
  // the file's bytes): a 250M-character record crashed the app. Refuse anything near that instead.
  var KV_MAX_CHARS = 40e6;
  function kvSizes(v){var out=[];if(v&&typeof v==='object')Object.keys(v).forEach(function(k){try{var n=JSON.stringify(v[k]);out.push([k,n?n.length:0]);}catch(e){out.push([k,-1]);}});return out.sort(function(a,b){return b[1]-a[1];}).slice(0,6).map(function(x){return x[0]+':'+x[1];});}
  var KV = {
    get: function (ns, key, maxAgeMs) {
      try { if (!N.kvGet) return null; var t0=performance.now(),s = N.kvGet(ns, key);if(window.GasketStartup&&GasketStartup.read)GasketStartup.read(ns,performance.now()-t0); if (!s) return null; var o = JSON.parse(s);if(ns==='trips'&&key.startsWith('trip|'))o.v=TripStorage.unpack(o.v);return maxAgeMs && Date.now() - o.t > maxAgeMs ? null : o; } catch (e) { return null; }
    },
    put: function (ns, key, v) { if(window.__erasing)return false;try { if(ns==='trips'&&key.startsWith('trip|'))v=TripStorage.pack(v);if (N.kvPut) { var text=JSON.stringify({ t: Date.now(), v: v });if(text.length>KV_MAX_CHARS){KV.tooLarge={namespace:ns,chars:text.length};if(window.FLog)FLog.error('storage','Record too large to save',{namespace:ns,chars:text.length,largest:kvSizes(v)});return false;}KV.tooLarge=null;return N.kvPut(ns, key, text)!==false; } } catch (e) { if(window.FLog)FLog.error('storage','Persistent serialization or bridge failure',{namespace:ns,error:e.name||'Error'}); } return false; },
    clear: function (ns) { try { return N.kvClear ? N.kvClear(ns) : 0; } catch (e) { return 0; } }
  };
  var lastScan=KV.get('gasmeta','last-scan');
  if(lastScan&&lastScan.v&&lastScan.v.status==='running'&&window.FLog)FLog.info('keyless','Unfinished scan recovered after restart',{kind:lastScan.v.kind,completed:lastScan.v.completed,total:lastScan.v.total,elapsedMs:lastScan.v.elapsedMs,minSystemAvailableMB:lastScan.v.minSystemAvailableMB,peakAppJavaHeapMB:lastScan.v.peakAppJavaHeapMB});
  // ---------- quiet UI: explanations live behind a small (?) instead of filling the screen ----------
  // Hint text under labels and explanatory paragraphs become a circled ? that shows the text when tapped.
  // Warnings (.msg, .note, .warn) and anything marked .keep stay on screen.
  function qBtn(html) { return '<button type="button" class="qi" aria-label="More info" data-q="' + encodeURIComponent(html) + '">?</button>'; }
  function cleanNumber(input){if(!input||!input.matches||!input.matches('input[type="number"],input[inputmode="decimal"],input[inputmode="numeric"]'))return;var value=input.value,next=value.replace(/^([+-]?)\.(?=\d)/,'$10.');if(next!==value){var at=input.selectionStart;input.value=next;if(at!=null)try{input.setSelectionRange(at+1,at+1);}catch(e){}}}
  ['input','change','blur'].forEach(function(type){document.addEventListener(type,function(e){cleanNumber(e.target);},true);});
  // a (?) that would wrap alone takes the word before it along (the pair never splits)
  function glueQ(q){
    if(q.dataset.glued||!q.parentNode||q.parentNode.matches('.in-q,.obs-row,.tz-same,.qglue'))return;q.dataset.glued='1';
    // a flex / grid parent would make the word its own item (a new line): only plain text flow
    if(!/^(inline|block|inline-block|list-item|table-cell)$/.test(getComputedStyle(q.parentNode).display))return;
    var p=q.previousSibling;while(p&&p.nodeType===3&&!p.textContent.trim())p=p.previousSibling;
    if(!p||p.nodeType!==3)return;var t=p.textContent,m=t.match(/(\S+)\s*$/);if(!m)return;
    var span=document.createElement('span');span.className='qglue';p.textContent=t.slice(0,m.index);
    span.textContent=m[1]+'\u00a0';q.parentNode.insertBefore(span,q);span.appendChild(q);
  }
  function glueAll(root){if(root&&root.querySelectorAll)root.querySelectorAll('.qi:not([data-glued])').forEach(glueQ);}
  if(window.MutationObserver){var glueFrame=0;new MutationObserver(function(){if(!glueFrame)glueFrame=requestAnimationFrame(function(){glueFrame=0;glueAll(document.body);});}).observe(document.documentElement,{childList:true,subtree:true});}
  function qify(root) {
    if(window.UIKit)UIKit.enhance(root);
    if(root&&root.querySelectorAll)root.querySelectorAll('input[type="number"],input[inputmode="decimal"],input[inputmode="numeric"]').forEach(cleanNumber);
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('.lbl > small, .nf > span > small, .sub-h > small, .switch-row small').forEach(function (sm) {
      if (sm.closest('.keep') || sm.dataset.qd || !sm.textContent.trim() || /&nbsp;/.test(sm.innerHTML) && !sm.textContent.trim()) return;
      var host = sm.parentElement;
      sm.dataset.qd = 1;
      // a label over a text box: the (?) goes inside the box, on the right
      var box = host.closest('.nf, .field.col'), ctl = box && box.querySelector('input:not([type=checkbox]):not([type=range]):not([type=datetime-local]), textarea');
      if(ctl&&ctl.closest('.key-secret')){var secret=ctl.closest('.key-secret');secret.classList.add('in-q','has-key-help');secret.insertAdjacentHTML('beforeend',qBtn(sm.innerHTML));sm.remove();return;}
      if (ctl && !ctl.closest('.in-q')) {
        var wrap = document.createElement('span'); wrap.className = 'in-q' + (ctl.tagName === 'TEXTAREA' ? ' ta' : '');
        // moving a focused box drops its focus, and with it what you're typing (this runs a frame after the box appears;
        // 0.0.650 CI: a fill that landed in between saved the old value): focus goes back, with its selection
        var typing = ctl === document.activeElement;
        ctl.parentNode.insertBefore(wrap, ctl); wrap.appendChild(ctl);
        if (typing) ctl.focus({ preventScroll: true });
        wrap.insertAdjacentHTML('beforeend', qBtn(sm.innerHTML));
        sm.remove(); return;
      }
      sm.insertAdjacentHTML('beforebegin', qBtn(sm.innerHTML));
      sm.remove();
      host.classList.add('has-q');
    });
    root.querySelectorAll('.lead.small:not(.keep), .disclaimer:not(.keep), p.lead.intro').forEach(function (el) {
      if (el.dataset.qd || !el.textContent.trim()) return;
      el.dataset.qd = 1;
      var prev = el.previousElementSibling, html = el.innerHTML;
      // several explanation lines in a row share one (?)
      if (prev && prev.classList.contains('qline') && !el.classList.contains('disclaimer')) {
        var qb = prev.querySelector('.qi'); qb.dataset.q = encodeURIComponent(decodeURIComponent(qb.dataset.q) + '<p>' + html + '</p>'); el.remove(); return;
      }
      html = '<p>' + html + '</p>';
      var okPrev = prev && !prev.matches('.kpis, .epa-tiles, .grid2, .grid3, .btn-row, .alts-pick, .rmap, .leaflet-container, input, select, textarea, .spd-chart, svg, .buf-track, .buf-scale, .actions, .chips, .stop, .scard, details, .leg, .road-g, .road-tog, .parse-load') && !prev.querySelector('input[type=range]');
      if (prev && prev.matches('.lead.keep') && !prev.querySelector('.qi') && !prev.querySelector('input, button')) { prev.insertAdjacentHTML('beforeend', ' ' + qBtn(html)); prev.classList.add('has-q'); el.remove(); return; }
      if (okPrev && prev.children.length < 12 && !prev.classList.contains('keep') && !prev.matches('.lead, .msg, .note')) { prev.insertAdjacentHTML('beforeend', ' ' + qBtn(html)); prev.classList.add('has-q'); el.remove(); return; }
      // otherwise: the (?) on the section's heading, so there's no extra "Details" row
      var hd = null;
      for (var sib = el.previousElementSibling, n = 0; sib && n < 25 && !hd; sib = sib.previousElementSibling, n++) {
        if (sib.matches('h3, .sub-h, .tb-h, .adj-h, .t-title, summary')) hd = sib;
        else if (sib.querySelector) hd = sib.querySelector(':scope > h3, :scope > .tb-h, :scope > .adj-h, :scope .t-title');
      }
      if (!hd && el.parentElement) hd = el.parentElement.querySelector(':scope > h3, :scope > .tb-h, :scope > .sub-h, :scope > summary');
      if (hd) {
        var q0 = hd.querySelector(':scope > .qi');
        if (q0) q0.dataset.q = encodeURIComponent(decodeURIComponent(q0.dataset.q) + html);
        else { hd.insertAdjacentHTML('beforeend', ' ' + qBtn(html)); hd.classList.add('has-q'); }
        el.remove(); return;
      }
      el.outerHTML = '<div class="qline">' + qBtn(html) + '<span>' + (el.classList.contains('disclaimer') ? 'About these estimates' : 'Details') + '</span></div>';
    });
  }
  // (?) opens a small floating card above everything (never pushes the layout around); tap anywhere or scroll to close
  var qpop = null, qFrom = null;
  function closeQ() { if (qpop) { qpop.remove(); qpop = null; } if (qFrom) { qFrom.classList.remove('on'); qFrom = null; } }
  function openQ(b) {
    closeQ();
    qpop = document.createElement('div'); qpop.className = 'qpop'; qpop.setAttribute('role', 'dialog');
    qpop.innerHTML = '<div class="qpop-in">' + decodeURIComponent(b.dataset.q || '') + '</div><i class="qpop-tail"></i>';
    document.body.appendChild(qpop); qFrom = b; b.classList.add('on');
    var r = b.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, m = 12;
    var w = Math.min(340, W - 2 * m); qpop.style.width = w + 'px';
    var left = Math.max(m, Math.min(W - m - w, r.left + r.width / 2 - w / 2));
    // the status bar's dock (when it shows) is off limits at the top
    var hub = document.getElementById('taskHub'), topMin = hub && !hub.classList.contains('hidden') ? Math.ceil(hub.getBoundingClientRect().bottom) + 8 : m;
    var ph = qpop.offsetHeight, below = r.bottom + 10 + ph <= H - m || r.top - 10 - ph < topMin;
    var top = below ? r.bottom + 10 : r.top - 10 - ph;
    qpop.style.left = left + 'px'; qpop.style.top = Math.max(topMin, top) + 'px';
    qpop.classList.add(below ? 'below' : 'above');
    qpop.querySelector('.qpop-tail').style.left = Math.max(14, Math.min(w - 14, r.left + r.width / 2 - left)) + 'px';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.qi');
    if(b&&b.hasAttribute('data-sub-help'))return; // styled (?) with its own full explanation page
    if (!b) { if (qpop && !qpop.contains(e.target)) closeQ(); return; }
    e.preventDefault(); e.stopPropagation();
    if (qFrom === b) { closeQ(); return; }
    openQ(b);
  }, true);
  document.addEventListener('scroll', function () { closeQ(); }, true);
  window.addEventListener('resize', closeQ);
  window.__closeQ = closeQ;
  // added nodes are (?)-ified once per frame, never inside the map: every station marker the map draws was a full
  // qify pass (0.4 s of a cancelled trip's map redraw on an 8x-throttled CPU)
  var qifyRoots=new Set(),qifyFrame=0;
  new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType !== 1) return; var host=n.parentElement||n; if (host.closest&&host.closest('.leaflet-container')) return; qifyRoots.add(host); }); }); if(qifyRoots.size&&!qifyFrame)qifyFrame=requestAnimationFrame(function(){qifyFrame=0;var roots=Array.from(qifyRoots);qifyRoots.clear();roots.forEach(function(r){if(r.isConnected&&!roots.some(function(o){return o!==r&&o.contains(r);}))qify(r);});}); })
    .observe(document.body, { childList: true, subtree: true });
  qify(document.body);

  window.__app = { whenLocated: whenLocated, located: function () { return located; }, showSiteCheck:showSiteCheck, setMode: setMode, altMode: altMode, rebuild: function () { buildGrades(); render(); }, justRestored: justRestored, ldBar: function (label) { return '<div class="parse-load ind-load"><span>' + esc(label) + '</span><span class="pbar"><i></i></span></div>'; },  gAttr: gAttr, syncMapGAttr: syncMapGAttr, ignore: IG, bl: { buttons: blButtons, bind: bindBl, has: function (st) { return BL.has(st); } }, qBtn: qBtn, KV: KV, S: S, save: save, N: N, map: map, P: P, $: $, status: status, esc: esc, priceHtml: priceHtml, ago: ago,
    me: function () { return me; }, fitPadding: fitPadding, stations: function () { return stations.filter(function(st){return !IG.has(st);}); }, siteOn: siteOn, closeDetail: closeDetail, refreshStatus: refreshStatus,
    openDetail: openDetail, openSettings: openSettings, setDemo: function (v) { demo = v; }, fetchAround: fetchAround, render: render,
    logoHtml: logoHtml, badgeHtml: badgeHtml, confirmDel: confirmDel, job: function () { return job; }, jobStart: jobStart, jobProg: jobProg, jobEnd: jobEnd, jobDraw: jobDraw, jobShort: jobShort, toast: function (m) { toast(m); }, dotsRenderer: dotsRenderer, syncMain: syncMain, loader: loader, scrollHint: scrollHint, subPage: subPage, capMsg: capMsg, qify: qify, reloadLogos: function () { LOGO = {}; logoRun = false; try { KV.clear('logos'); } catch (e) { } loadLogos(); } };
  window.__app.confirmDiscard=function(){return confirmDel({always:true,title:'Discard changes?',body:'Your changes in this editor will be undone.',action:'Discard changes',goClass:'tonal caution'});};
  // Keep Android's native select/date dialogs out of app-owned forms. OS file,
  // permission and sharing panels remain system-owned.
  function appPicker(control){
    if(control.disabled||window.__pickerClose)return;
    var label=control.closest('label,.field'),title=label&&(label.querySelector('span,.lbl')||label).textContent.split('*')[0].trim()||control.getAttribute('aria-label')||'Choose';
    var overlay=document.createElement('div');overlay.className='app-picker';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label',title);
    overlay.innerHTML='<div class="app-picker-card"><div class="app-picker-head"><b>'+esc(title)+'</b><button type="button" aria-label="Close">✕</button></div><div class="app-picker-body"></div></div>';
    var body=overlay.querySelector('.app-picker-body'),prior=document.activeElement,optionObserver=null,pickerCleanup=null;
    var close=function(){if(pickerCleanup)pickerCleanup();if(optionObserver)optionObserver.disconnect();document.removeEventListener('keydown',keys,true);overlay.remove();window.__pickerClose=null;if(prior&&prior.isConnected)prior.focus({preventScroll:true});};window.__pickerClose=close;
    function keys(e){if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){var list=Array.from(overlay.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')),i=list.indexOf(document.activeElement);e.preventDefault();list[(i+(e.shiftKey?-1:1)+list.length)%list.length].focus();}}
    overlay.addEventListener('click',function(e){if(e.target===overlay)close();});overlay.querySelector('.app-picker-head button').onclick=close;document.addEventListener('keydown',keys,true);
    function commit(value){var target=control.isConnected?control:control.id&&document.getElementById(control.id);if(!target){close();return;}target.value=value;target.dispatchEvent(new Event('input',{bubbles:true}));target.dispatchEvent(new Event('change',{bubbles:true}));close();}
    if(control.tagName==='SELECT'){
      control.focus({preventScroll:true}); // lazily populated menus can begin their lookup before the popup renders
      function renderOptions(){var filter=body.querySelector('input'),query=filter&&filter.value||'',scroll=body.scrollTop,hadFocus=body.contains(document.activeElement);body.innerHTML='';
      if(control.options.length>12){var search=document.createElement('input');search.type='search';search.placeholder='Filter options';search.setAttribute('aria-label','Filter options');body.appendChild(search);search.oninput=function(){body.querySelectorAll('[data-option]').forEach(function(row){row.hidden=!row.textContent.toLowerCase().includes(search.value.toLowerCase());});};}
      Array.from(control.children).forEach(function(child){var options=child.tagName==='OPTGROUP'?Array.from(child.children):[child];if(child.tagName==='OPTGROUP'){var heading=document.createElement('h3');heading.textContent=child.label;body.appendChild(heading);}options.forEach(function(option){var button=document.createElement('button');button.type='button';button.dataset.option=option.value;button.textContent=option.textContent;button.className=option.selected?'chosen':'';button.disabled=control.disabled||option.disabled||child.disabled;button.setAttribute('aria-selected',String(option.selected));button.onclick=function(){commit(option.value);};body.appendChild(button);});});
      filter=body.querySelector('input');if(filter){filter.value=query;filter.oninput();}body.scrollTop=scroll;var focus=filter||body.querySelector('.chosen,button');if(hadFocus&&focus)focus.focus({preventScroll:true});}
      renderOptions();optionObserver=new MutationObserver(function(){if(overlay.isConnected)renderOptions();});optionObserver.observe(control,{childList:true,subtree:true,attributes:true,characterData:true,attributeFilter:['disabled','label','value','selected']});
    }else{
      pickerCleanup=DateTimePicker.mount(body,control,{get24:function(){return !!S.clock24;},set24:function(on){S.clock24=!!on;save();},commit:commit});
    }
    document.body.appendChild(overlay);(overlay.querySelector('.cal-day[aria-selected="true"],.chosen')||overlay.querySelector('input,button,[tabindex="0"]')||overlay).focus();
  }
  function pickerTarget(e){return e.target.closest('select,input[type="date"],input[type="datetime-local"],input[type="time"]');}
  document.addEventListener('pointerdown',function(e){var control=pickerTarget(e);if(control&&!control.disabled){e.preventDefault();}},true);
  document.addEventListener('click',function(e){var control=pickerTarget(e);if(control&&!control.disabled){e.preventDefault();e.stopPropagation();appPicker(control);}},true);
  document.addEventListener('keydown',function(e){var control=pickerTarget(e);if(control&&['Enter',' ','ArrowDown'].includes(e.key)){e.preventDefault();appPicker(control);}},true);
  var nativeBack=window.onBack;window.onBack=function(){if(window.__pickerClose){window.__pickerClose();return true;}return nativeBack();};
  var markRequired=function(){document.querySelectorAll('.need,input[required],select[required]').forEach(function(control){var parent=control.closest('label,.nf,.field'),label=parent&&parent.querySelector('span:first-child,.lbl');if(label&&!label.querySelector('.req')){var star=document.createElement('span');star.className='req';star.textContent='*';star.setAttribute('aria-label','required');label.appendChild(star);}});};
  // once per frame: every DOM change (map markers included) used to re-scan the whole page
  var requiredFrame=0;new MutationObserver(function(){if(!requiredFrame)requiredFrame=requestAnimationFrame(function(){requiredFrame=0;markRequired();});}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','required']});markRequired();
  // after the loading screen, never while the page is still starting
  window.addEventListener('stationhistory',function(){render();});
  // keys kept on the home companion (serverkeys.js): fetched after the start, then at most daily
  if (window.ServerKeys) {
    var hadFuelKey = ServerKeys.has('fuelKey');
    window.addEventListener('serverkeys', function () {
      apiCount();
      if (hadFuelKey !== ServerKeys.has('fuelKey')) { hadFuelKey = !hadFuelKey; if (window.CarPics && !typedKey('fuelKey')) CarPics.keyChanged(); }
    });
    window.addEventListener('gasketready', function () { setTimeout(ServerKeys.daily, 3000); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && window.__trip) ServerKeys.daily(); });
  }
  if(window.PriceHistory)window.addEventListener('gasketready',function(){setTimeout(function(){PriceHistory.seed().catch(function(e){if(window.FLog)FLog.warn('history','Price history seed failed',e.message);});},1000);},{once:true});
})();
