/* Leaving from a destination part-way makes a new trip (owner, after 0.0.679: reusing the saved trip "seems to break stuff …
 * have it make a new trip and strip everything before the user's chosen point out of it"). docs/LEAVE_NEW_TRIP.md.
 * build() works out that trip from the old one and changes nothing itself: its places, what to set in S.trip and what to
 * forget. tripui.js gets the roads, saves it and only then deletes the old trip, if you asked for that.
 * Settings kept by a stop's place in the list (time windows, charging, traffic minutes) move with their stop. Pure: runs
 * in the page and in Node (tests). */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, Arr = node ? require('./arrivals') : root.Arrivals, Stops = node ? require('./tripstops') : root.TripStops;
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  // Worked out for, or answered about, the old trip. tankPrice: what you paid for the fuel you left the old start with.
  var DROP = ['legDepartures', 'hazardExclusions', 'allowPast', 'trafficJourney', 'trafficDateShiftPending', 'restScreen', 'restForecastExtensive',
    'propulsionRoads', 'propulsionOffset', 'batteryStart', 'truckDetours', 'tankPrice', 'evTankPrice', 'h2TankPrice', 'returnTo', 'leaveFrom', 'timesPastAsk', 'hoursLeft'];
  // a stop's own facts; anything else on it (address choices, its old road) belongs to the old route
  var PLACE = ['address', 'label', 'short', 'lat', 'lng', 'placeId', 'fromLink', 'timeZone', 'osmPlace', 'stopRole', 'restId'];
  function place(p) { var o = {}; PLACE.forEach(function (k) { if (p[k] !== undefined) o[k] = clone(p[k]); }); return o; }
  function text(p) { return p.address || p.label || p.short || (p.lat != null ? (+p.lat).toFixed(6) + ',' + (+p.lng).toFixed(6) : ''); }
  function plugKey(p) { return String(p.address || p.label || '').trim().toLowerCase() || (p.lat != null ? (+p.lat).toFixed(4) + ',' + (+p.lng).toFixed(4) : '?'); }
  function ended(iso, now) { var t = Date.parse(iso); return Number.isFinite(t) && t < now; }
  /** A chosen rest whose night or leaving time is already over. */
  function restOver(r, now) { return Number.isFinite(r.nightEnd) ? r.nightEnd < now : Number.isFinite(r.leaveAt) && r.leaveAt < now; }
  /** The rest place and stay you chose; when you'd leave it is worked out again for the new trip. */
  function restAgain(r) { return Object.assign(clone(r), { leaveAt: null, pendingTiming: true, timingRefresh: false, samples: [] }); }

  function windowPlan(old, stops, kept, index, now, passed) {
    if (!old) return null;
    var c = clone(old), past = c.allowPast === true, ds = c.destinations || [], from = ds[index - 1] || {};
    var over = function (iso) { return !past && ended(iso, now); }, name = function (i) { var p = stops[i]; return p.short || p.label || p.address || 'a stop'; };
    var arrival = c.clockVersion === 2 ? (c.windowTimes || {}).arrival || {} : c.mode === 'arrive' ? { start: c.start, end: c.end } : c.otherEnabled ? { start: c.otherStart, end: c.otherEnd } : (function (d) { return { start: d.arriveStart, end: d.arriveEnd }; })(ds[stops.length - 2] || {});
    arrival = { start: arrival.start || '', end: arrival.end || '' };
    if (c.enabled && over(arrival.end)) { passed.push('arriving at ' + name(stops.length - 1)); arrival = { start: '', end: '' }; }
    var depart = { start: '', end: '' };   // blank: from now on
    if (from.leaveStart && from.leaveEnd && !over(from.leaveEnd)) depart = { start: over(from.leaveStart) ? '' : from.leaveStart, end: from.leaveEnd };
    c.destinations = kept.slice(1).map(function (i) {
      if (Stops.isRest(stops[i])) return { arriveOn: false, leaveOn: false, wait: 0 };
      var d = ds[i - 1] || {};
      if (over(d.arriveEnd)) { passed.push('arriving at ' + name(i)); d.arriveOn = false; d.arriveStart = d.arriveEnd = ''; delete d.arriveInput; }
      if (over(d.leaveEnd)) { passed.push('leaving ' + name(i)); d.leaveOn = false; d.leaveStart = d.leaveEnd = ''; delete d.leaveInput; }
      return d;
    });
    var zones = (c.windowTimes || {}).zones;
    c.clockVersion = 2; c.windowTimes = { depart: depart, arrival: arrival };
    if (Array.isArray(zones)) c.windowTimes.zones = kept.map(function (i) { return zones[i]; });
    c.mode = 'depart'; c.start = depart.start; c.end = depart.end || arrival.end; c.otherEnabled = true; c.otherStart = arrival.start; c.otherEnd = arrival.end;
    // nights you chose to drive through and hours you chose to leave in: kept by leg number and its two places
    var all = Stops.groups({ stops: stops }), mine = Stops.groups({ stops: kept.map(function (i) { return stops[i]; }) });
    ['driveThroughNights', 'noLeaveSkips'].forEach(function (k) {
      if (!c[k]) return; var out = {};
      mine.forEach(function (g) { var o = all.filter(function (x) { return x.end === kept[g.end]; })[0], v = o && c[k][Stops.nightKey({ stops: stops }, o)]; if (v) out[Stops.nightKey({ stops: kept.map(function (i) { return stops[i]; }) }, g)] = v; });
      c[k] = out;
    });
    ['overnightSelection', 'overnightApproval', 'visualStarts', 'exampleStarts', 'autoFirstNight', 'fixedTimes', 'earliestLeave', 'clockLegacyIssue', 'legacyZone', 'timeZoneAnchored'].forEach(function (k) { delete c[k]; });
    return c;
  }

  /**
   * o: {stops, index (the stop you leave from), trip (S.trip), now, evSignature (EVCharging.signature), phev}
   * → {stops, set, drop, restsPast, timesPast: ['arriving at …']}. Throws when nothing comes after that stop.
   */
  function build(o) {
    var old = o.stops, k = o.index, t = o.trip || {}, now = o.now, passed = [];
    if (!(k > 0 && k < old.length - 1) || Stops.isRest(old[k])) throw Error('Choose a destination with somewhere to go after it.');
    var past = !!(t.windowPlan && t.windowPlan.enabled && t.windowPlan.allowPast), restsPast = 0;
    var kept = old.map(function (_, i) { return i; }).filter(function (i) { if (i < k) return false; if (i > k && old[i].rest && !past && restOver(old[i].rest, now)) { restsPast++; return false; } return true; });
    var stops = kept.map(function (i, n) { var p = place(old[i]); if (n && old[i].rest) p.rest = restAgain(old[i].rest); if (old[i].ret) p.ret = true; return p; });
    var last = stops[stops.length - 1], places = stops.filter(function (p) { return !p.rest; }), ret = !!last.ret;
    // The way back goes to the ORIGINAL start (returnTo; tripui syncReturn). With nothing before it, it's a plain drive there.
    var round = ret && places.length > 2, returnTo = null;
    if (ret) { returnTo = place(last); if (!round) { delete last.ret; returnTo = null; } }
    var typed = places.filter(function (p) { return !p.ret; }), set = { src: 'typed', link: '', from: text(typed[0]), to: text(typed[typed.length - 1]), via: typed.slice(1, -1).map(text), returnTrip: round, depart: '', departNow: true };
    if (returnTo) set.returnTo = returnTo;
    set.backAuto = round ? (t.backAuto != null ? !!t.backAuto : !t.backAt) : true; set.backAt = round && !set.backAuto ? t.backAt || '' : '';
    if (set.backAt && ended(set.backAt, now) && !(t.windowPlan && t.windowPlan.enabled)) { passed.push('heading back'); set.backAt = ''; }

    // arrival choices are kept by address, with #2 for a place visited again: matched by the stop, not the name
    var was = Arr.list(old), arrivals = {};
    Arr.list(stops).forEach(function (it) { var x = was.filter(function (y) { return y.index === kept[it.index]; })[0], v = x && (t.arrivals || {})[x.key]; if (v) arrivals[it.key] = clone(v); });
    set.arrivals = arrivals;
    set.windowPlan = windowPlan(t.windowPlan, old, kept, k, now, passed);
    var ev = t.evDestinations; set.evDestinations = null;
    if (ev && ev.items && o.evSignature && ev.signature === o.evSignature(old)) { var items = {}; kept.slice(1).forEach(function (i, n) { if (ev.items[i - 1]) items[n] = clone(ev.items[i - 1]); }); set.evDestinations = { signature: o.evSignature(stops), items: items }; }
    if (t.restTraffic) {   // minutes per stretch between your own stops; tripui signs it for the new stops
      var behind = old.slice(1, k + 1).filter(function (p) { return !p.rest; }).length, rt = clone(t.restTraffic), legs = {};
      Object.keys(rt.legs || {}).forEach(function (s) { if (+s >= behind) legs[+s - behind] = rt.legs[s]; }); rt.legs = legs; set.restTraffic = rt;
    }
    if (o.phev) {   // only the gas was asked: charged if you plug in there, else hybrid from the start
      var plugs = t.phevPlugs || {}, ahead = {}; places.slice(1).forEach(function (p) { if (plugs[plugKey(p)]) ahead[plugKey(p)] = true; });
      set.phevPlugs = ahead; set.phevStart = plugs[plugKey(old[k])] ? 'full' : 'empty';
    }
    return { stops: stops, set: set, drop: DROP.filter(function (x) { return !(x in set); }), restsPast: restsPast, timesPast: passed };
  }
  var api = { build: build, DROP: DROP };
  if (node) module.exports = api; else root.LeaveTrip = api;
})(typeof window !== 'undefined' ? window : this);
