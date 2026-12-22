/* Per-trip planning preferences (owner, after 0.0.626): "saved trips are not saving all the settings for that specific
 * trip … I don't always make trips for myself."
 * Before: Parameters wrote S.trip, which was also the user's defaults (Settings → Trip defaults edits it, a new trip
 * starts from it), and opening a saved trip restored only some of it. So editing someone else's trip changed your own,
 * and your own trip opened with theirs.
 * Now: S.tripDefaults holds the defaults. A new trip starts from them; a saved trip stores its own snapshot (record.prefs)
 * and opens with it; closing a trip puts the defaults back, so outside a trip S shows (and Settings edits) the defaults.
 * read(S) / apply(S, prefs[, partial]) / share(prefs). Pure: runs in the page and in Node (tests).
 * 0.0.639 (owner: "a way for the user to make a default trip template … they can configure most things without [a
 * route]"): Settings → Trip defaults opens the trip planner's own steps in template mode (tripui.js openTemplate), which
 * saves S.tripDefaults; gasket(appDefaults, carId) is "Reset to Gasket's defaults". trip.arrivalDefaults {leg, end}
 * ({mode, extraMi}) is the template's arrival choice for a destination that has none of its own (arrivals.js). */
(function initTripPrefs(root) {
  'use strict';
  var VERSION = 1;
  // in S.trip: what Parameters, Route, Timing and Stops let you choose for a trip
  var TRIP_KEYS = ['bufferMi', 'bufferFloor', 'minSave', 'maxDetourMin', 'fillUp', 'topUpMi', 'topUpMi20', 'tankPrice', 'evTankPrice', 'h2TankPrice',
    'altCompare', 'altMinSave', 'avoid', 'tollCompare', 'costAvoidTolls', 'restroomPrefer', 'restroomChains', 'restroomNear', 'restroomNearMi', 'stationScout',
    'arrive', 'arriveSet', 'fullLegs', 'fullEnd', 'evChargers', 'evNetworksOff', 'trafficPreset', 'trafficForecast', 'restRoutes', 'restTraffic',
    'priceReroute', 'minFillOn', 'minFillMode', 'minFillGauge', 'minFillGal', 'minFillPct', 'minFillRulesWin', 'arrivalDefaults', 'phevStart', 'phevStartPct', 'phevPlugs'];
  // top-level settings that shape a trip's plan (Settings → Trip defaults, the Timing tile, rest-stop and EV choices)
  var TOP_KEYS = ['speed', 'earlyDepartOn', 'earlyDepartMin', 'earlyDepartAutoRaise', 'trafficEnergy', 'limitLookup', 'hourlyHazardApproval',
    'autoTripPriority', 'evPriceAgeHours', 'evAllowUnknownPrices', 'restSources', 'restDetourMin', 'restHideUnsightly', 'restChargerMode',
    'restChargerTypes', 'restChargerRadius', 'restAtChargerTypes', 'restNearAllowComplimentary', 'restAtAllowComplimentary'];
  // Gasket's own trip settings: what tripui.js starts S.trip with (tests/trip-template checks they agree), plus the
  // 0.0.625 top-up marker so a reset trip doesn't get migrated again. Other keys: unset = their built-in meaning.
  var FACTORY_TRIP = { bufferMi: 40, bufferFloor: 10, fillUp: false, minSave: 1, arrive: 'buffer', topUpMi: 20, tankPrice: '',
    maxDetourMin: 10, altCompare: false, altMinSave: 5, avoid: { tolls: false, highways: false, ferries: false } };
  var FACTORY_SPEED = { min: 55, max: 84, price: '' };   // garage.js's S.speed start
  // left out of a shared .gasket: what you paid for the fuel in your tank, and your vehicle
  var NOT_SHARED = ['tankPrice', 'evTankPrice', 'h2TankPrice'];

  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }

  /** A snapshot of the trip preferences now in S: {version, trip: {}, top: {}, carId}. Unset keys are left out. */
  function read(S) {
    var t = S && S.trip || {}, out = { version: VERSION, trip: {}, top: {}, carId: S && S.carId || '' };
    TRIP_KEYS.forEach(function (k) { if (t[k] !== undefined) out.trip[k] = clone(t[k]); });
    TOP_KEYS.forEach(function (k) { if (S && S[k] !== undefined) out.top[k] = clone(S[k]); });
    return out;
  }

  /** Puts a snapshot into S. Whole (default): a key the snapshot doesn't have is cleared, so it means what an unset key
   *  always meant. partial: only the keys it has (a shared trip's preferences over your defaults). The car changes only
   *  when it's still in your garage. Returns S. */
  function apply(S, p, partial) {
    if (!S || !p) return S;
    var t = S.trip || (S.trip = {}), pt = p.trip || {}, top = p.top || {};
    TRIP_KEYS.forEach(function (k) { if (k in pt) t[k] = clone(pt[k]); else if (!partial) delete t[k]; });
    TOP_KEYS.forEach(function (k) { if (k in top) S[k] = clone(top[k]); else if (!partial) delete S[k]; });
    if (p.carId && (S.cars || []).some(function (c) { return c && c.id === p.carId; })) S.carId = p.carId;
    return S;
  }

  /** What a shared trip carries: the preferences without your tank's price or your car. */
  function share(p) {
    var s = { version: VERSION, trip: {}, top: clone(p && p.top || {}) };
    Object.keys(p && p.trip || {}).forEach(function (k) { if (NOT_SHARED.indexOf(k) < 0) s.trip[k] = clone(p.trip[k]); });
    return s;
  }

  /** A shared trip's preferences, kept only for keys Gasket knows (a file can't set anything else). */
  function fromShared(x) {
    if (!x || typeof x !== 'object') return null;
    var s = { version: VERSION, trip: {}, top: {} };
    TRIP_KEYS.forEach(function (k) { if (x.trip && k in x.trip && NOT_SHARED.indexOf(k) < 0) s.trip[k] = clone(x.trip[k]); });
    TOP_KEYS.forEach(function (k) { if (x.top && k in x.top) s.top[k] = clone(x.top[k]); });
    return s;
  }

  /** "Reset to Gasket's defaults": Gasket's trip settings as a snapshot. appDefaults = Pricing.DEFAULTS (its values for
   *  top-level keys, e.g. trafficEnergy on); carId = the car to keep (a reset doesn't take your vehicle away). */
  function gasket(appDefaults, carId) {
    var out = { version: VERSION, trip: clone(FACTORY_TRIP), top: { speed: clone(FACTORY_SPEED) }, carId: carId || '' };
    out.trip.topUpMi20 = true;
    TOP_KEYS.forEach(function (k) { if (appDefaults && appDefaults[k] !== undefined && k !== 'speed') out.top[k] = clone(appDefaults[k]); });
    return out;
  }

  // ---------- several trip templates (0.0.641) ----------
  // Owner: "the ability to add multiple templates. There will be a template selected by default, but when the user selects
  // a planning mode, there should be a popup with a dropdown that lists their different templates if they have more than
  // the default". S.tripTemplates = [{id, name, prefs}], S.tripTemplateId = the default one. The default template's
  // settings stay in S.tripDefaults (everything that reads your defaults still does), so its entry has no prefs; the others
  // keep their own. Before 0.0.641 there was one: it becomes "My template", with nothing lost.
  var FIRST_ID = 'default', NAME_MAX = 40;
  function cleanName(n) { return String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX); }
  /** The template list (made once from your defaults), each non-default with its prefs, the default without. */
  function templates(S) {
    var l = Array.isArray(S.tripTemplates) ? S.tripTemplates.filter(function (t) { return t && t.id && typeof t.id === 'string'; }) : [];
    if (!l.length) l = [{ id: FIRST_ID, name: 'My template' }];
    if (!S.tripDefaults) S.tripDefaults = read(S);
    if (!l.some(function (t) { return t.id === S.tripTemplateId; })) S.tripTemplateId = l[0].id;
    l.forEach(function (t) {
      t.name = cleanName(t.name) || 'Template';
      if (t.id === S.tripTemplateId) delete t.prefs; else if (!t.prefs || typeof t.prefs !== 'object') t.prefs = clone(S.tripDefaults);
    });
    S.tripTemplates = l;
    return l;
  }
  function template(S, id) { return templates(S).filter(function (t) { return t.id === id; })[0] || null; }
  /** A template's settings (unknown id: the default's). */
  function prefsOf(S, id) { var t = template(S, id) || template(S, S.tripTemplateId); return t.id === S.tripTemplateId ? S.tripDefaults : t.prefs; }
  /** Saves settings into a template; the default's go to S.tripDefaults. */
  function store(S, id, prefs) { var t = template(S, id); if (!t || !prefs) return false; if (t.id === S.tripTemplateId) S.tripDefaults = clone(prefs); else t.prefs = clone(prefs); return true; }
  /** Makes another template the default. The caller puts S.tripDefaults into S (outside a trip S holds your defaults). */
  function setDefault(S, id) {
    var t = template(S, id), cur = template(S, S.tripTemplateId); if (!t || t === cur) return false;
    cur.prefs = clone(S.tripDefaults); S.tripDefaults = t.prefs; delete t.prefs; S.tripTemplateId = t.id; return true;
  }
  /** A new template (settings: prefs, else a copy of the default's); returns its id. */
  function add(S, name, prefs) {
    var l = templates(S), id;
    do { id = 't' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); } while (l.some(function (t) { return t.id === id; }));
    l.push({ id: id, name: cleanName(name) || 'Template ' + (l.length + 1), prefs: clone(prefs || S.tripDefaults) });
    return id;
  }
  function rename(S, id, name) { var t = template(S, id), n = cleanName(name); if (!t || !n) return false; t.name = n; return true; }
  /** Deletes a template that isn't the default (the default always stays). */
  function remove(S, id) {
    var l = templates(S); if (id === S.tripTemplateId || !l.some(function (t) { return t.id === id; })) return false;
    S.tripTemplates = l.filter(function (t) { return t.id !== id; }); return true;
  }

  var api = { VERSION: VERSION, FACTORY_TRIP: FACTORY_TRIP, FACTORY_SPEED: FACTORY_SPEED, gasket: gasket, NAME_MAX: NAME_MAX,
    templates: templates, template: template, prefsOf: prefsOf, store: store, setDefault: setDefault, add: add, rename: rename, remove: remove, TRIP_KEYS: TRIP_KEYS, TOP_KEYS: TOP_KEYS, NOT_SHARED: NOT_SHARED, read: read, apply: apply, share: share, fromShared: fromShared };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TripPrefs = api;
})(typeof window !== 'undefined' ? window : globalThis);
