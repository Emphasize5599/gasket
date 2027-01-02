/* How much road a rig sweeps in a tight turn, and where a route turns tightly (docs/TURNING_ROOM.md, part B). Pure; not used by the app yet.
 *   sweep(rig, radius, angle) -> {off, width}: feet the last axles cut inside the front axle's path, and the width the whole rig needs
 *   parts({wheelbaseIn, kpraFt, spreadFt, widthIn}) -> rig, or null when a measurement is missing
 *   places(pts, near, turns) -> [{at, angle, radius, lat, lng, junction, hairpin}]: bends of 60 degrees or more, tighter than `near` feet.
 *     turns: indexes into pts where the route turns onto another road; two turns close together are two places, and a turn at a junction is no hairpin
 * Method: the front axle is moved along the path in small steps and every axle behind is pulled after it, without slip (low speed).
 * TRB, CTBSSP Synthesis 3, chapter 2, describes it; its Table 5 is what tests/turn-room.test.js checks against. */
(function (root) {
  'use strict';
  var STEP = 0.25, FT = 3.28084, RAD = Math.PI / 180;
  /** units: feet from each pivot to the axle (or middle of the axle group) that follows; w: width of the vehicle in front and behind. */
  function parts(r) {
    if (!r || !(r.wheelbaseIn > 0) || !(r.kpraFt > 0)) return null; var w = r.widthIn > 0 ? r.widthIn / 12 : 8.5;
    return { units: [r.wheelbaseIn / 12, r.kpraFt - (r.spreadFt || 0) / 2], front: Math.min(w, 8), back: w };
  }
  function sweep(rig, radius, angle) {
    var turn = angle * RAD, arc = radius * turn, before = 5, all = rig.units.reduce(function (a, b) { return a + b; }, 0), end = arc + all * 3, off = 0;
    function head(s) { if (s <= 0) return [s, 0]; if (s <= arc) return [radius * Math.sin(s / radius), radius * (1 - Math.cos(s / radius))]; var d = s - arc; return [radius * Math.sin(turn) + d * Math.cos(turn), radius * (1 - Math.cos(turn)) + d * Math.sin(turn)]; }
    /** How far a point is inside the front axle's path. */
    function inside(p) {
      var best = p[0] <= 0 ? Math.abs(p[1]) : Infinity, a = Math.atan2(p[0], radius - p[1]); if (a < 0) a += 2 * Math.PI; if (a <= turn) best = Math.min(best, Math.abs(radius - Math.hypot(p[0], radius - p[1])));
      var e = head(arc), dx = p[0] - e[0], dy = p[1] - e[1]; if (dx * Math.cos(turn) + dy * Math.sin(turn) >= 0) best = Math.min(best, Math.abs(dx * Math.sin(turn) - dy * Math.cos(turn))); return best === Infinity ? 0 : best;
    }
    var at = [], x = -before; rig.units.forEach(function (L) { x -= L; at.push([x, 0]); });
    for (var s = -before; s <= end; s += STEP) {
      var lead = head(s); for (var i = 0; i < at.length; i++) { var q = at[i], ex = lead[0] - q[0], ey = lead[1] - q[1], d = Math.hypot(ex, ey), m = d - rig.units[i]; q[0] += ex / d * m; q[1] += ey / d * m; lead = q; }
      off = Math.max(off, inside(at[at.length - 1]));
    }
    return { off: off, width: off + rig.front / 2 + rig.back / 2 };
  }
  /** pts: [[lat, lng]]. A bend is where the heading keeps turning the same way; its radius is the length of the bend over its angle, so a corner drawn with one point counts as `corner`. */
  function places(pts, near, turns) {
    near = near || 150; var J = {}, T = []; (turns || []).forEach(function (i) { J[i] = 1; }); var P = [], k = 364000, c = Math.cos((pts[0] ? pts[0][0] : 0) * RAD), D = 0, out = [];
    pts.forEach(function (p, n) { c = Math.cos(p[0] * RAD); var q = P[P.length - 1]; if (q) { var d = Math.hypot((p[0] - q.p[0]) * k, (p[1] - q.p[1]) * k * c); if (d < 3) { if (J[n]) { q.j = true; T.push(D); } return; } D += d; q.h = Math.atan2((p[0] - q.p[0]), (p[1] - q.p[1]) * c); } P.push({ p: p, d: D, j: !!J[n] }); if (J[n]) T.push(D); });
    var t = P.map(function (q, i) { if (!i || i >= P.length - 1) return 0; var a = (q.h - P[i - 1].h) / RAD; return a > 180 ? a - 360 : a < -180 ? a + 360 : a; });
    // an exit onto a ramp is a turn for the router too: a junction is only where the road really bends, 45 degrees within 30 ft
    function bends(d) { return Math.abs(t.reduce(function (s, a, i) { return Math.abs(P[i].d - d) <= 30 ? s + a : s; }, 0)) >= 45; }
    T = T.filter(bends); P.forEach(function (q) { if (q.j && !bends(q.d)) q.j = false; });
    for (var i = 1; i < P.length - 1; i++) {
      if (Math.abs(t[i]) < 4) continue; var sign = t[i] > 0 ? 1 : -1, j = i, sum = Math.abs(t[i]);
      while (j + 1 < P.length - 1 && t[j + 1] * sign > 1 && P[j + 1].d - P[j].d < near * 0.9 && P[j + 1].d - P[i].d < near * 3.6 && !(P[j + 1].j && sum >= 45)) { j++; sum += Math.abs(t[j]); }
      var len = P[j].d - P[i].d, full = j > i ? len * (j - i + 1) / (j - i) : 0, r = full / (sum * RAD);
      if (sum >= 60 && r < near) { var mid = P[(i + j) >> 1], from = P[i].d - 30, to = P[j].d + 30, met = T.some(function (d) { return d >= from && d <= to; }); out.push({ at: (P[i].d + P[j].d) / 2, angle: Math.round(sum), radius: j > i ? Math.round(r) : null, corner: j === i, lat: mid.p[0], lng: mid.p[1], junction: met, hairpin: sum >= 130 && !met }); }
      i = j;
    }
    return out;
  }
  var api = { parts: parts, sweep: sweep, places: places };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TurnRoom = api;
})(typeof window === 'undefined' ? globalThis : window);
