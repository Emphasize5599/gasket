/* Hills and wind for a towing trip (T8, T10): reads them once per stretch of road and puts them on a trip model for one departure.
 * roadconditions.js does the reading, loadfuel.js the sums, and Trip.loaded (trip.js) is still the only place a trailer changes a
 * model. Here is what is read, shared and kept, and what the trip says about it. Rules and assumptions: docs/TOWING_RANGE.md.
 *
 * model.plain.cond = {hills: rows, wind: rows, road: the summary below, key, at, base}
 * road = {miles, hillsMi, windMi: miles really read; hillsLostMi, windLostMi: couldn't be read; windFarMi: past the forecast;
 *         climbFt, dropFt, depart, mapHills: heights came with the truck route} */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  function mod(name, file) { return root[name] || (node ? require(file) : null); }
  var T = function () { return mod('Trip', './trip.js'); }, X = function () { return mod('Traffic', './traffic.js'); }, RC = function () { return mod('RoadConditions', './roadconditions.js'); };
  var MI = 1609.344, DAY = 864e5, C = {
    FORECAST_DAYS: 16,          // how far ahead the forecast goes (Open-Meteo)
    FRESH_MS: 45 * 60e3,        // a forecast is asked for again after this, like Gasket's other weather
    RETRY_MS: 5 * 60e3,         // hills or wind that couldn't be read are tried again after this
    WAIT_MS: 45e3,              // a plan waits this long for them, then counts the 5% for what is missing
    KEEP: 24                    // stretches of road kept in memory
  };
  function create(io) {
    var roads = RC().create(io), held = new Map(), now = io.now || Date.now, plans = new WeakMap();
    function road(leg) {        // one stretch of road: what has been read for it, shared by every route and departure using it
      var k = RC().hash(leg.pts), r = held.get(k); if (r) held.delete(k); else r = { hills: null, fc: null }; held.set(k, r); while (held.size > C.KEEP) held.delete(held.keys().next().value); return r;
    }
    function readHills(r, leg, raw) {
      if (r.hills && (!(r.hills.unknownMi > 0) || now() - r.hillsAt < C.RETRY_MS)) return null; if (r.hillsRun) return r.hillsRun;
      var h = raw && raw.truck && raw.truck.heights; if (h && Math.abs(raw.distanceMeters / MI - leg.totalMi) > 0.1 + leg.totalMi / 100) h = null;      // another road's heights
      return r.hillsRun = roads.elevation(leg, { heights: h && h.list && h.list.length > 2 ? h.list : null }).then(function (x) { x.own = !!h; r.hills = x; r.hillsAt = now(); }, function () { r.hills = null; }).then(function () { r.hillsRun = null; });
    }
    function readWind(r, leg, until) {
      var need = RC().days(until, now()), age = now() - r.fcAt; if (r.fc && r.fc.days >= need && age < (r.fc.errors ? C.RETRY_MS : C.FRESH_MS)) return null; if (r.fcRun && r.fcDays >= need) return r.fcRun;
      r.fcDays = need; var run = r.fcRun = roads.forecast(leg, { until: until }).then(function (x) { if (!r.fc || x.days >= r.fc.days || now() - r.fcAt >= C.FRESH_MS) { r.fc = x; r.fcAt = now(); } }, function () {}).then(function () { if (r.fcRun === run) r.fcRun = null; }); return run;
    }
    /**
     * m: a trip model from Trip.loaded. o: {raw: its route, timeline: [{from, to, depart}] per leg (Trip.scheduleTimeline), stops: [{d, minutes}],
     * until: the latest hour any departure needs (window planning), wait}. -> the model with this departure's wind and the road's
     * hills in it. Without a trailer: the same object, and nothing is asked for. Never throws for something that can't be read.
     */
    async function apply(m, o) {
      if (!m || !m.rig || !m.plain) return m; o = o || {};
      var base = m.plain.cond && m.plain.cond.base || m.plain, ends = m.legEnds && m.legEnds.length ? m.legEnds : [m.totalMi], raws = o.raw && o.raw.parts && o.raw.parts.length === ends.length ? o.raw.parts : ends.length === 1 ? [o.raw] : [], memo = plans.get(base), at = 0;
      if (!memo) plans.set(base, memo = { made: new Map(), ends: '', legs: [] });
      if (memo.ends !== ends.join()) { memo.ends = ends.join(); memo.made.clear(); memo.legs = ends.map(function (to) { var leg = X().slice(base, at, to), l = { from: at, to: to, m: leg }; at = to; return l; }).filter(function (l) { return l.to - l.from > 0.01; }); }
      var legs = memo.legs, line = o.timeline || [], stops = (o.stops || []).filter(function (s) { return s.minutes > 0; });
      function start(l) { var t = line.find(function (t) { return Math.abs(t.from - l.from) < 0.01; }); return t ? t.depart : null; }
      function end(l) { return start(l) + l.m.durationSec * 1000 + stops.reduce(function (n, s) { return n + (s.d > l.from && s.d <= l.to ? s.minutes * 60e3 : 0); }, 0); }
      var reads = []; legs.forEach(function (l) {
        l.r = road(l.m); reads.push(readHills(l.r, l.m, raws[ends.indexOf(l.to)]));
        if (start(l) != null && start(l) < now() + C.FORECAST_DAYS * DAY) reads.push(readWind(l.r, l.m, Math.min(now() + C.FORECAST_DAYS * DAY, Math.max(end(l), o.until || 0))));
      });
      reads = reads.filter(Boolean); if (reads.length) { var timer; if (io.busy) io.busy(true); try { await Promise.race([Promise.all(reads), new Promise(function (r) { timer = setTimeout(r, o.wait || C.WAIT_MS); })]); } finally { clearTimeout(timer); if (io.busy) io.busy(false); } }
      var key = JSON.stringify([legs.map(function (l) { return [start(l), l.r.hillsAt && l.r.hills ? l.r.hillsAt : 0, l.r.fc ? l.r.fcAt : 0]; }), stops]), made = memo.made.get(key); if (made) return finish(made, m);
      var sum = { miles: m.totalMi, hillsMi: 0, windMi: 0, hillsLostMi: 0, windLostMi: 0, windFarMi: 0, climbFt: 0, dropFt: 0, depart: legs.length ? start(legs[0]) : null, mapHills: legs.length > 0 }, hills = [], wind = [];
      legs.forEach(function (l) {
        var long = l.to - l.from, h = l.r.hills, t = start(l), own = stops.filter(function (s) { return s.d > l.from && s.d < l.to; }).map(function (s) { return { mi: s.d - l.from, min: s.minutes }; });
        function move(r) { return Object.assign({}, r, { from: r.from + l.from, to: r.to + l.from }); }
        if (h) { if (l.rowsAt !== l.r.hillsAt) { l.rowsAt = l.r.hillsAt; l.rows = h.rows.map(move); } hills = hills.concat(l.rows); sum.climbFt += h.climbFt || 0; sum.dropFt += h.dropFt || 0; sum.hillsMi += long - h.unknownMi; sum.hillsLostMi += h.unknownMi; } else sum.hillsLostMi += long; if (!h || !h.own) sum.mapHills = false;
        if (t == null) { sum.windLostMi += long; return; } if (t >= now() + C.FORECAST_DAYS * DAY) { sum.windFarMi += long; return; }
        var w = roads.wind(l.m, l.r.fc, { depart: t, stops: own }); w.rows.forEach(function (r) { wind.push(move(r)); }); sum.windMi += long - w.unknownMi; sum.windFarMi += w.farMi; sum.windLostMi += w.unknownMi - w.farMi;
      });
      made = { hills: hills, wind: wind, road: sum, key: key, at: now(), base: base }; if (memo.made.size > 8) memo.made.delete(memo.made.keys().next().value); memo.made.set(key, made); return finish(made, m);
    }
    function finish(cond, m) {
      if (!cond.model || cond.rig !== m.rig) { var p = T().restoreModel(Object.assign({}, cond.base, { legEnds: m.legEnds, cond: cond })); cond.model = T().loaded(p, m.rig); cond.rig = m.rig; }
      if (m._lim) { cond.model._lim = m._lim; cond.model.plain._lim = m._lim; } return cond.model;
    }
    return { apply: apply, clear: function () { roads = RC().create(io); held.clear(); plans = new WeakMap(); } };
  }
  /** Part of a road's rows, for Traffic.slice. */
  function slice(cond, a, b) {
    function cut(rows) { return (rows || []).filter(function (r) { return r.to > a && r.from < b; }).map(function (r) { return Object.assign({}, r, { from: Math.max(a, r.from) - a, to: Math.min(b, r.to) - a }); }); }
    return cond && { hills: cut(cond.hills), wind: cut(cond.wind) };
  }
  /** New times on the same road (Traffic.overlay): the hills stay, wind read for the old times doesn't. */
  function retimed(cond) { return cond && { hills: cond.hills, wind: [] }; }
  var api = { create: create, slice: slice, retimed: retimed, CONSTANTS: C };
  if (node) module.exports = api; else root.TripConditions = api;
})(typeof window === 'undefined' ? globalThis : window);
