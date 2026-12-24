/* Posted weight limits of bridges the rig drives across (bridgeweights-data.js), checked against a route. Pure.
 * Sources, terms, assumptions and doubts: docs/BRIDGE_WEIGHTS.md. Which bridge a route is on is decided by crossing() in
 * lowbridges.js, the same as for low framing.
 *   over    the rig is over a certain limit on a bridge the route certainly crosses   -> keep off it
 *   likely  over the limit, but the bridge, or the limit, isn't certain               -> say so
 *   maybe   a posted bridge whose tons aren't known, rated below this rig             -> say so, never a detour
 * Exactly at the limit passes, and a rig's weight is never rounded. A sign that names no limit for this kind of rig doesn't count.
 */
(function (root) {
  'use strict';
  var CELL = 0.05, LB = 2000;      // US short tons
  var TWO_AXLES_LB = 33000;        // with no axle count known, a single truck up to this weight has two (the heaviest class with two)
  function low() { return root.LowBridges || (typeof require === 'function' ? require('./lowbridges.js') : null); }
  function open(d) {
    if (!d || !d.text && !d.rated) return null; var grid = new Map(), list = [];
    function read(text, more) {
      var la = 0; if (text) text.split('~').forEach(function (s) {
        var p = s.split('|'), b = { id: list.length, lat: (la += parseInt(p[0], 36)) / 1e5, lng: parseInt(p[1], 36) / 1e5, lenM: +p[2], under: p[3], over: p[4] }; more(b, p);
        list.push(b); var k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]);
      });
    }
    function tons(v, same) { return v === '-' ? null : v === '' || v == null ? same : +v; }
    read(d.text, function (b, p) { b.source = d.sources[+p[5]] || null; b.t2 = tons(p[6], null); b.t3 = tons(p[7], b.t2); b.tc = tons(p[8], b.t2); b.warn = p[9] === 'w'; b.twin = p[9] === 't'; });
    read(d.rated, function (b, p) { b.rated = +p[5]; });
    return { list: list, grid: grid, date: d.date, sources: d.sources };
  }
  /**
   * The limit on the sign for this rig: {tons, kind, sure}, or null when there is none for it.
   * rig: {weightLb, semi, towing, axles}. semi: a tractor with its trailer; towing: anything else with one; axles: the vehicle's own.
   */
  function limit(b, rig) {
    if (b.rated) return { tons: b.rated, kind: 'rated', sure: false };
    var one = b.t2 != null && b.t2 === b.t3 && b.t2 === b.tc;
    if (rig.semi || rig.towing) {
      if (b.tc != null) return { tons: b.tc, kind: one ? 'all' : rig.semi ? 'semi' : 'combination', sure: true };
      // the sign has nothing for a truck with a trailer; its single limit may still be meant for the truck in front
      var s = Math.min(b.t2 == null ? Infinity : b.t2, b.t3 == null ? Infinity : b.t3); return rig.semi || s === Infinity ? null : { tons: s, kind: 'single', sure: false };
    }
    var two = (rig.axles || (rig.weightLb <= TWO_AXLES_LB ? 2 : 3)) <= 2, t = two ? b.t2 : b.t3;
    return t == null ? null : { tons: t, kind: one ? 'all' : b.t2 === b.t3 ? 'single' : two ? 'two' : 'three', sure: true };
  }
  function heavier(rig, tons) { return rig.weightLb > Math.round(tons * LB); }
  /** What is told and kept about a bridge: the limit is the one for this rig. */
  function told(b, l) { var o = { id: b.id, weight: true, over: b.over, under: b.under, lat: b.lat, lng: b.lng, kindOf: l.kind }; if (l.kind !== 'rated') { o.tons = l.tons; o.source = b.source && b.source.name || ''; } return o; }
  /** Bridges this rig is too heavy for within reach of a line, with where they are along it. */
  function near(db, line, rig) { return low().near(db, line, function (b) { var l = limit(b, rig); return !!l && heavier(rig, l.tons); }); }
  /** pieces: TruckRoute.roads(). -> {over: [{bridge, d}], likely: [], maybe: []}; nothing is said when the roads couldn't be read. */
  function check(db, line, pieces, rig) {
    var out = { checked: !!pieces, over: [], likely: [], maybe: [] }; if (!pieces) return out;
    near(db, line, rig).forEach(function (h) { h.passes.forEach(function (p) {
      var b = h.bridge, x = low().crossing(b, line, pieces, p, 0); if (!x || !x.sure && !x.likely) return;
      var l = limit(b, rig), hit = { bridge: told(b, l), d: x.d, offM: x.offM };
      (b.rated ? out.maybe : x.sure && x.road && l.sure && !b.warn && !b.twin ? out.over : out.likely).push(hit);
    }); });
    return out;
  }
  var FOR = { all: 'for all vehicles', semi: 'for tractor-trailers', combination: 'for a truck with a trailer', single: 'for single trucks', two: 'for trucks with two axles', three: 'for single trucks with three or more axles' };
  function pounds(lb) { return Math.round(lb).toLocaleString('en-US') + ' lb'; }
  function name(b) { return (b.over || 'A road') + ' bridge' + (b.under ? ' over ' + b.under : ''); }
  /** "24 tons (48,000 lb) for tractor-trailers" */
  function sign(b) { return b.tons + ' ton' + (b.tons === 1 ? '' : 's') + ' (' + pounds(b.tons * LB) + ') ' + FOR[b.kindOf]; }
  function label(b) { return name(b) + (b.kindOf === 'rated' ? ', may be posted, tons not known' : ', limit ' + sign(b)); }

  var api = { open: open, limit: limit, near: near, check: check, name: name, sign: sign, label: label, pounds: pounds, TWO_AXLES_LB: TWO_AXLES_LB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BridgeWeights = api;
})(typeof window === 'undefined' ? globalThis : window);
