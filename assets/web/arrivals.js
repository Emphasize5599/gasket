/* When you get there, per destination, and leaving part-way through a trip.
   Owner (after 0.0.619): each destination along the way, and the final destination (the start again on a round trip),
   gets one of three choices: 'fill' (fill up near the end: the last stop before it fills the tank), 'extra' (extra to
   drive around there: arrive with your buffer plus extraMi miles, which you then use up there) or 'keep' (keep what I
   have: just your buffer). trip.arrivals = {key: {mode, extraMi}}. Before this, 0.0.616 had two switches (trip.fullLegs:
   every destination along the way; trip.fullEnd: the final one) and earlier still trip.arrive 'full' (the final one):
   a destination with no choice of its own takes those as its default, so old saved trips open as they were planned.
   trip.leaveFrom = {key}: reopening a saved trip, you said you're leaving from that destination; the plan starts there
   with the fuel you have now (trip.fuel). Keys follow the destination (its address), not its position, so adding a rest
   doesn't move a choice to another place; the final destination is always 'end'. */
(function (root) {
  'use strict';
  var MODES = ['fill', 'extra', 'keep'], DEFAULT_EXTRA_MI = 20;
  function isDest(p) { return !!p && !p.rest && p.stopRole !== 'rest'; }
  function placeKey(p) {
    var k = String(p.address || p.label || '').trim().toLowerCase();
    return k || (p.lat != null && p.lng != null ? (+p.lat).toFixed(4) + ',' + (+p.lng).toFixed(4) : '?');
  }
  /** The destinations you choose for, in order: [{key, index (in stops), leg (index into model.legEnds), end, stop}]. */
  function list(stops) {
    stops = stops || []; var seen = {}, out = [];
    stops.forEach(function (p, i) {
      if (i === 0 || !isDest(p)) return;
      var end = i === stops.length - 1, k = end ? 'end' : placeKey(p);
      if (!end) { seen[k] = (seen[k] || 0) + 1; if (seen[k] > 1) k += '#' + seen[k]; }
      out.push({ key: k, index: i, leg: i - 1, end: end, stop: p });
    });
    if (!out.length || !out[out.length - 1].end) out.push({ key: 'end', index: -1, leg: -1, end: true, stop: null });
    return out;
  }
  // trip.arrivalDefaults {leg, end}: your trip template's choice (0.0.637), for a destination with none of its own
  function tplOf(trip, item) { var d = trip && trip.arrivalDefaults, x = d && d[item.end ? 'end' : 'leg']; return x && MODES.indexOf(x.mode) >= 0 ? x : null; }
  function mode(trip, item) {
    var x = (trip.arrivals || {})[item.key];
    if (x && MODES.indexOf(x.mode) >= 0) return x.mode;
    var d = tplOf(trip, item); if (d) return d.mode;
    if (item.end) return trip.fullEnd === true || trip.arrive === 'full' ? 'fill' : 'keep';
    return trip.fullLegs === true ? 'fill' : 'keep';
  }
  function extraMi(trip, item) {
    var x = (trip.arrivals || {})[item.key], v = x ? +x.extraMi : NaN; if (v > 0) return v;
    var d = tplOf(trip, item); v = d ? +d.extraMi : NaN; return v > 0 ? v : DEFAULT_EXTRA_MI;
  }
  function set(trip, key, patch) { var a = Object.assign({}, trip.arrivals); a[key] = Object.assign({}, a[key], patch); trip.arrivals = a; }
  /** Write every shown destination's choice down, so the old switches stop mattering for this trip. */
  function settle(trip, stops) { list(stops).forEach(function (it) { if (!(trip.arrivals || {})[it.key]) set(trip, it.key, { mode: mode(trip, it) }); }); }
  /** Where you leave from: {item, d (miles from the start)} or null (from the start, or that destination is gone). */
  function leaving(trip, stops, legEnds) {
    var lf = trip.leaveFrom; if (!lf || !lf.key) return null;
    var it = list(stops).filter(function (x) { return !x.end && x.key === lf.key; })[0]; if (!it) return null;
    var d = (legEnds || [])[it.leg]; return Number.isFinite(d) && d > 0 ? { item: it, d: d } : null;
  }
  /**
   * Planner options for trip.js plan(): {lastFull, fullLegsAt, extraAt, extraEndGal, startMi, anyFill}.
   * legEnds: model.legEnds (miles); gpm: the model's combined gallons (kWh) per mile. Destinations behind the one you
   * leave from are left out.
   */
  function opts(trip, stops, legEnds, gpm) {
    var out = { lastFull: false, fullLegsAt: null, extraAt: null, extraEndGal: 0, startMi: 0, anyFill: false }, fill = [], extra = [];
    var lv = leaving(trip, stops, legEnds); if (lv) out.startMi = lv.d;
    list(stops).forEach(function (it) {
      var m = mode(trip, it);
      if (it.end) { if (m === 'fill') out.lastFull = true; else if (m === 'extra') out.extraEndGal = extraMi(trip, it) * gpm; return; }
      var d = (legEnds || [])[it.leg]; if (!Number.isFinite(d) || d <= out.startMi + 1e-6) return;
      if (m === 'fill') fill.push(d); else if (m === 'extra') extra.push({ d: d, gal: extraMi(trip, it) * gpm });
    });
    if (fill.length) out.fullLegsAt = fill; if (extra.length) out.extraAt = extra;
    out.anyFill = out.lastFull || fill.length > 0;
    return out;
  }
  function label(m, kind) {
    return m === 'fill' ? (kind === 'ev' ? 'Charge up near the end' : 'Fill up near the end') : m === 'extra' ? 'Extra to drive around there' : 'Keep what I have';
  }
  var api = { MODES: MODES, DEFAULT_EXTRA_MI: DEFAULT_EXTRA_MI, isDest: isDest, list: list, mode: mode, extraMi: extraMi, set: set, settle: settle, leaving: leaving, opts: opts, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Arrivals = api;
})(typeof window !== 'undefined' ? window : this);
