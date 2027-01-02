/* Bridges listed as closed (closedbridges-data.js), checked against a route. Pure. Rules and doubts: docs/CLOSED_BRIDGES.md.
 * Which bridge a route is on is decided by crossing() in lowbridges.js. A closed bridge can have reopened, so the words are
 * always "listed as closed", and a route is never refused for one.
 *   avoid  the route certainly crosses it: go around. sure: a second source says closed too, however long the way around;
 *          else only when that costs little
 *   else   say so. A local road (kind l) only when the route certainly crosses it, or (LOCAL_M) passes right by the listed point on the road of a doubtful match
 */
(function (root) {
  'use strict';
  var LOCAL_M = 8;      // 0 = a local road only when it is certain, as before 2027-01-01
  var CELL = 0.05, MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function low() { return root.LowBridges || (typeof require === 'function' ? require('./lowbridges.js') : null); }
  function open(d) {
    if (!d || !d.text) return null; var grid = new Map(), list = [], la = 0, M = d.map ? low().mapped(d.map) : new Map();
    d.text.split('~').forEach(function (s) {
      var p = s.split('|'), m = p[6] ? parseInt(p[6], 36) : null, b = { id: 'c' + list.length, lat: (la += parseInt(p[0], 36)) / 1e5, lng: parseInt(p[1], 36) / 1e5, lenM: +p[2] || 0, under: p[3] || '', over: p[4] || '', kind: p[5] || '', since: m == null ? '' : MONTHS[m % 12] + ' ' + (1900 + Math.floor(m / 12)) };
      if (M.size) low().place(b, M.get(list.length)); list.push(b); var k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]);
    });
    return { list: list, grid: grid, date: d.date, source: d.source };
  }
  function told(b) { return { id: b.id, shut: true, over: b.over, under: b.under, lat: b.lat, lng: b.lng, since: b.since }; }
  /** pieces: TruckRoute.roads(). -> {checked, on: [{bridge, d, avoid, sure}]}; nothing is said when the roads couldn't be read. */
  function check(db, line, pieces) {
    var out = { checked: !!pieces, on: [] }; if (!pieces) return out;
    low().near(db, line, function () { return true; }).forEach(function (h) { h.passes.forEach(function (p) {
      var b = h.bridge, x = low().crossing(b, line, pieces, p, 0), certain = !!x && !!x.sure && !!x.road;
      if (b.kind === 'l' && !certain) { if (low().doubtful(b, line, pieces, p, LOCAL_M)) out.on.push({ bridge: told(b), d: p.d, offM: Math.round(p.off), avoid: false, sure: false }); return; }
      if (!x || !x.sure && !x.likely && !x.spot) return;
      // one a second source calls closed too, right on the route: its place is enough, the lists often name a road otherwise (E1100 is Southwest 44th Street)
      var c = b.kind === 'c' && (x.sure || !!x.road && x.offM <= 15); out.on.push({ bridge: told(b), d: x.d, offM: x.offM, avoid: c || certain && b.kind === 'a', sure: b.kind === 'c' });
    }); });
    return out;
  }
  function name(b) { return (b.over || 'A road') + ' bridge' + (b.under ? ' over ' + b.under : ''); }
  function label(b) { return name(b) + ', listed as closed' + (b.since ? ' (status of ' + b.since + ')' : ''); }

  var api = { open: open, check: check, name: name, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ClosedBridges = api;
})(typeof window === 'undefined' ? globalThis : window);
