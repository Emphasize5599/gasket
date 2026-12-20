/* Daytime rests (0.0.646, owner: "daytime rests would be easy to add; just make a new dropdown option with it"; TODO 75):
 * restorative breaks planned inside the trip's departure and arrival windows, without overnight planning.
 * windowPlan.daytime = {on, every, minutes}: a rest after every `every` minutes of driving within a leg, `minutes` long.
 * Fuel and charging stops don't count as rests. A rest is left out within TAIL minutes of the end of a leg (you're about
 * to stop there anyway) and when taking it would miss the leg's latest arrival (the rests are optional).
 * Estimates only: rest sites are searched when you ask (Stops → Find rest stops), never for a window-only trip.
 * Pure: runs in the page and in Node (tests). */
(function (root) {
  'use strict';
  var MIN = 60000, TAIL = 30, DEFAULTS = { every: 240, minutes: 45 };
  function num(v, lo, hi, d) { v = +v; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; }
  /** Settings with defaults: every 60–720 min of driving (default 4 h), 10–240 min long (default 45). */
  function defaults(c) { c = c || {}; return { on: c.on === true, every: num(c.every, 60, 720, DEFAULTS.every), minutes: num(c.minutes, 10, 240, DEFAULTS.minutes) }; }
  /** Daytime rests are part of this time-window plan (the "Daytime rests" or "Overnight + daytime rests" mode). */
  function on(plan) { return !!(plan && plan.enabled && plan.daytime && plan.daytime.on === true); }
  /** The Timing dropdown's value for a window plan. */
  function mode(plan) {
    if (!plan || !plan.enabled) return 'fixed';
    var night = plan.planningMode === 'overnight', day = on(plan);
    return night ? (day ? 'both' : 'overnight') : (day ? 'daytime' : 'windows');
  }
  /** Writes a dropdown value into the plan (planningMode stays 'windows' or 'overnight', so overnight code is unchanged). */
  function setMode(plan, value) {
    plan.enabled = value !== 'fixed';
    if (!plan.enabled) return plan;
    plan.planningMode = value === 'overnight' || value === 'both' ? 'overnight' : 'windows';
    var d = defaults(plan.daytime);
    if (value === 'daytime' || value === 'both') { d.on = true; plan.daytime = d; }
    else if (plan.daytime) plan.daytime = Object.assign(d, { on: false });   // the lengths you chose stay for next time
    return plan;
  }
  function validate(c) {
    if (!c || !c.on) return null;
    var every = +c.every, minutes = +c.minutes;
    if (!(every >= 60 && every <= 720)) return 'Daytime rests: drive between 1 and 12 hours between rests.';
    if (!(minutes >= 10 && minutes <= 240)) return 'Daytime rests: each rest is 10 minutes to 4 hours.';
    return null;
  }
  /** Minutes of driving after which each rest of a leg comes. */
  function points(driving, c) {
    c = defaults(c); var out = [];
    for (var k = 1; k * c.every < driving - TAIL; k++) out.push(k * c.every);
    return out;
  }
  /** Splits a leg's parts ({kind: drive|fuel|charge|rest, minutes}) with daytime rests {kind:'rest', daytime:true}. A rest that
   * would make the leg miss `deadline` (ms) is left out; `dropped` on the result counts those. */
  function insert(parts, depart, c, deadline) {
    c = defaults(c); deadline = Number.isFinite(deadline) ? deadline : Infinity;
    var driving = parts.reduce(function (n, p) { return p.kind === 'drive' ? n + p.minutes : n; }, 0), after = points(driving, c);
    if (!after.length) return parts;
    var out = [], driven = 0, at = depart, k = 0, dropped = 0;
    function later(i, left) { return left + parts.slice(i + 1).reduce(function (n, q) { return n + q.minutes; }, 0); }
    parts.forEach(function (p, i) {
      if (p.kind !== 'drive') { out.push(p); at += p.minutes * MIN; return; }
      var left = p.minutes;
      while (k < after.length && driven + left >= after[k]) {
        var d = after[k] - driven;
        if (d > 0) out.push({ kind: 'drive', minutes: d });
        at += d * MIN; driven += d; left -= d; k++;
        if (at + (c.minutes + later(i, left)) * MIN <= deadline) { out.push({ kind: 'rest', minutes: c.minutes, daytime: true, after: after[k - 1] }); at += c.minutes * MIN; }
        else dropped++;
      }
      if (left > 0) { out.push({ kind: 'drive', minutes: left }); at += left * MIN; driven += left; }
    });
    out.dropped = dropped;
    return out;
  }
  /** When you could reach each rest of a leg, from the window you may leave in and the latest you may arrive:
   * earliest = leave at the earliest and drive straight there; latest = still leave by the latest departure and still reach
   * the destination by the latest arrival after this rest and the ones after it. `other` = fuel/charging minutes on the leg
   * (counted before every rest for the latest bound and after it for the earliest, so the window is never too wide).
   * [{after, earliest, latest, fits}] (ms); fits false = no time for this rest within your windows. */
  function windowsFor(driving, other, depart, arrive, c) {
    c = defaults(c); other = other || 0;
    var after = points(driving, c), n = after.length, ds = depart && Number.isFinite(depart.start) ? depart.start : NaN,
      de = depart && Number.isFinite(depart.end) ? depart.end : ds, ae = arrive && Number.isFinite(arrive.end) ? arrive.end : Infinity;
    return after.map(function (a, i) {
      var k = i + 1, earliest = ds + (a + (k - 1) * c.minutes) * MIN,
        latest = Math.min(de + (a + (k - 1) * c.minutes + other) * MIN, ae - (c.minutes + (driving - a) + (n - k) * c.minutes) * MIN);
      return { after: a, minutes: c.minutes, earliest: earliest, latest: latest, fits: Number.isFinite(earliest) && earliest <= latest };
    });
  }
  var api = { TAIL: TAIL, DEFAULTS: DEFAULTS, defaults: defaults, on: on, mode: mode, setMode: setMode, validate: validate, points: points, insert: insert, windowsFor: windowsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DaytimeRest = api;
})(typeof window === 'undefined' ? globalThis : window);
