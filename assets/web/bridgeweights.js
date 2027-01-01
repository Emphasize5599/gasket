/* Posted weight limits of bridges the rig drives across (bridgeweights-data.js), checked against a route. Pure.
 * Sources, terms, assumptions and doubts: docs/BRIDGE_WEIGHTS.md. Which bridge a route is on is decided by crossing() in
 * lowbridges.js, the same as for low framing.
 *   over    the rig is over a certain limit on a bridge the route certainly crosses   -> keep off it
 *   likely  over the limit, but the bridge, or the limit, isn't certain               -> say so
 *   maybe   a posted bridge whose tons aren't known, rated below this rig             -> say so, never a detour
 * Limits on a single or tandem axle: the app knows the whole weight and the number of axles, not the weight on each. The rig is over for
 * certain only when no legal way of loading it could pass; when it would be with a usual load, that is likely (axle() below).
 * Exactly at the limit passes, and a rig's weight is never rounded. A sign that names no limit for this kind of rig doesn't count.
 */
(function (root) {
  'use strict';
  var CELL = 0.05, LB = 2000;      // US short tons
  var TWO_AXLES_LB = 33000;        // with no axle count known, a single truck up to this weight has two (the heaviest class with two)
  function low() { return root.LowBridges || (typeof require === 'function' ? require('./lowbridges.js') : null); }
  function open(d) {
    if (!d || !d.text && !d.rated) return null; var grid = new Map(), list = [], M = d.map ? low().mapped(d.map) : new Map();      // where the map has them, numbered through both parts
    function read(text, more) {
      var la = 0; if (text) text.split('~').forEach(function (s) {
        var p = s.split('|'), b = { id: list.length, lat: (la += parseInt(p[0], 36)) / 1e5, lng: parseInt(p[1], 36) / 1e5, lenM: +p[2], under: p[3], over: p[4] }; more(b, p); if (M.size) low().place(b, M.get(b.id));
        list.push(b); var k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]);
      });
    }
    function tons(v, same) { return v === '-' ? null : v === '' || v == null ? same : +v; }
    read(d.text, function (b, p) { b.source = d.sources[+p[5]] || null; b.t2 = tons(p[6], null); b.t3 = tons(p[7], b.t2); b.tc = tons(p[8], b.t2); b.warn = p[9] === 'w'; b.twin = p[9] === 't';
      b.t4 = tons(p[10], b.t3); b.a = tons(p[11], null); b.d = tons(p[12], null); b.semis = p[13] ? p[13].split(',').map(function (v) { return tons(v, null); }) : null; b.soft = p[14] === 'x'; });
    read(d.rated, function (b, p) { b.rated = +p[5]; });
    return { list: list, grid: grid, date: d.date, sources: d.sources };
  }
  /**
   * The limit on the sign for this rig: {tons, kind, sure}, or null when there is none for it.
   * rig: {weightLb, semi, towing, axles, trailerAxles, axlesSure}. semi: a tractor with its trailer; towing: anything else with one; axles: the
   * vehicle's own, left out for two or not known; trailerAxles: one number a trailer; axlesSure: all of these are known. rare: a limit that `soft` puts in doubt.
   */
  function limit(b, rig) {
    if (b.rated) return { tons: b.rated, kind: 'rated', sure: false };
    var t4 = b.t4 === undefined ? b.t3 : b.t4, own = t4 !== b.t3, one = b.t2 != null && b.t2 === b.t3 && !own && b.t2 === b.tc;
    if (rig.semi && b.semis && rig.axlesSure) {
      var n = Math.max(3, Math.min(5, count(rig))), v = b.semis[n - 3]; if (v != null) return { tons: v, kind: 'semi' + n, sure: true, rare: true };
    }
    if (rig.semi || rig.towing) {
      if (b.tc != null) return { tons: b.tc, kind: one ? 'all' : rig.semi ? 'semi' : 'combination', sure: true };
      // the sign has nothing for a truck with a trailer; its single limit may still be meant for the truck in front
      var s = Math.min(b.t2 == null ? Infinity : b.t2, b.t3 == null ? Infinity : b.t3, rig.axles > 3 && t4 != null ? t4 : Infinity); return rig.semi || s === Infinity ? null : { tons: s, kind: 'single', sure: false };
    }
    var k = rig.axles || (rig.weightLb <= TWO_AXLES_LB ? 2 : 3), t = k <= 2 ? b.t2 : k > 3 ? t4 : b.t3;
    // heavy enough for a fourth axle, and nobody said how many it has
    if (k === 3 && !rig.axles && own && t4 != null && heavier(rig, t4) && !(t != null && heavier(rig, t))) return { tons: t4, kind: 'four', sure: false, rare: true };
    return t == null ? null : { tons: t, kind: one ? 'all' : k > 3 && own ? 'four' : b.t2 === b.t3 ? own ? 'twothree' : 'single' : k <= 2 ? 'two' : own ? 'justthree' : 'three', sure: true, rare: k > 3 && own };
  }
  /** All axles of the rig. */
  function count(rig) { return (rig.axles || 2) + (rig.trailerAxles || []).reduce(function (n, x) { return n + x; }, 0); }

  // ---------- limits on an axle ----------
  var AXLE_LB = 20000, TANDEM_LB = 34000, STEER_LB = 12000;      // the legal most on a single and on a tandem axle; what a semi's steering axle usually carries
  /** The rig's axles as groups that stand together: [steering axle, the vehicle's others, each trailer's]. Where the number isn't known, a usual one. */
  function groups(rig) {
    var lb = rig.weightLb, own = rig.axles || (rig.axlesSure ? 2 : rig.semi ? 3 : rig.towing || lb <= TWO_AXLES_LB ? 2 : lb <= AXLE_LB + TANDEM_LB ? 3 : 4);
    return [1, own - 1].concat(rig.trailerAxles && rig.trailerAxles.length ? rig.trailerAxles : rig.semi || rig.towing ? [2] : []);
  }
  /**
   * A bridge with a limit of b.a tons on a single axle and b.d on a tandem (two axles close together), against this rig. With a limit for single axles
   * alone, it counts for every axle; with both, only for one that stands alone. Three together count as a tandem and one more.
   * -> {kind: 'axle', a, d, sure} or null when the rig is probably within it. sure: over it however it is loaded, with no axle over the legal weight.
   */
  function axle(b, rig) {
    if (b.a == null && b.d == null) return null;
    var lb = rig.weightLb, a = b.a == null ? Infinity : b.a * LB, d = b.d == null ? Infinity : b.d * LB, G = groups(rig), rest = 0, alone = Math.min(AXLE_LB, a);
    function sum(one, two) { return G.reduce(function (n, k) { return n + (k > 1 ? two : 0) + (k !== 2 ? one : 0); }, 0); }      // 1: one; 2: two; 3: two + one
    G.slice(1).forEach(function (k) { rest += k; });
    var most = b.d == null ? (rest + 1) * a : sum(alone, d), legal = sum(AXLE_LB, TANDEM_LB);
    // more than its axles may carry anywhere: then there are more of them than the app was told
    var sure = !!rig.axlesSure && lb <= legal && lb > most;
    var steer = rig.semi ? Math.min(STEER_LB, lb / 3) : rig.towing ? lb / 5 : Math.min(AXLE_LB, lb / 3), each = (lb - steer) / rest, near = 1e-6;
    var likely = steer > a + near || G.slice(1).some(function (k) { return (k === 1 || b.d == null) && each > a + near || k > 1 && 2 * each > d + near; });
    return sure || likely || lb > most ? { kind: 'axle', a: b.a, d: b.d, sure: sure, rare: true } : null;
  }
  /** The limit this rig is over, or null: a certain one first, then the one for its whole weight. */
  function over(b, rig) {
    var l = limit(b, rig), x = axle(b, rig); if (l && !heavier(rig, l.tons)) l = null;
    return l && x ? x.sure && !l.sure && !b.soft ? x : l : l || x;
  }
  function heavier(rig, tons) { return rig.weightLb > Math.round(tons * LB); }
  /** What is told and kept about a bridge: the limit is the one for this rig. */
  function told(b, l) { var o = { id: b.id, weight: true, over: b.over, under: b.under, lat: b.lat, lng: b.lng, kindOf: l.kind }; if (l.kind === 'axle') { if (l.a != null) o.a = l.a; if (l.d != null) o.d = l.d; o.source = b.source && b.source.name || ''; } else if (l.kind !== 'rated') { o.tons = l.tons; o.source = b.source && b.source.name || ''; } return o; }
  /** Bridges this rig is too heavy for within reach of a line, with where they are along it. */
  function near(db, line, rig) { return low().near(db, line, function (b) { return !!over(b, rig); }); }
  /** pieces: TruckRoute.roads(). -> {over: [{bridge, d}], likely: [], maybe: []}; nothing is said when the roads couldn't be read. */
  function check(db, line, pieces, rig) {
    var out = { checked: !!pieces, over: [], likely: [], maybe: [] }; if (!pieces) return out;
    near(db, line, rig).forEach(function (h) { h.passes.forEach(function (p) {
      var b = h.bridge, x = low().crossing(b, line, pieces, p, 0); if (!x || !x.sure && !x.likely && !x.spot) return;
      var l = over(b, rig), hit = { bridge: told(b, l), d: x.d, offM: x.offM };
      (b.rated ? out.maybe : x.sure && x.road && l.sure && !b.warn && !b.twin && !(l.rare && b.soft) ? out.over : out.likely).push(hit);
    }); });
    return out;
  }
  var FOR = { all: 'for all vehicles', semi: 'for tractor-trailers', combination: 'for a truck with a trailer', single: 'for single trucks', two: 'for trucks with two axles', three: 'for single trucks with three or more axles',
    twothree: 'for single trucks with two or three axles', justthree: 'for single trucks with three axles', four: 'for single trucks with four or more axles', semi3: 'for tractor-trailers with three axles', semi4: 'for tractor-trailers with four axles', semi5: 'for tractor-trailers with five or more axles' };
  function pounds(lb) { return Math.round(lb).toLocaleString('en-US') + ' lb'; }
  function name(b) { return (b.over || 'A road') + ' bridge' + (b.under ? ' over ' + b.under : ''); }
  /** "24 tons (48,000 lb) for tractor-trailers" */
  function sign(b) {
    if (b.kindOf === 'axle') return b.a != null && b.a === b.d ? pounds(b.a * LB) + ' on a single axle or on a tandem axle' : [b.a != null ? pounds(b.a * LB) + (b.d != null ? ' on a single axle' : ' on each axle') : '', b.d != null ? pounds(b.d * LB) + ' on a tandem axle' : ''].filter(Boolean).join(' and ');
    return b.tons + ' ton' + (b.tons === 1 ? '' : 's') + ' (' + pounds(b.tons * LB) + ') ' + FOR[b.kindOf];
  }
  /** Added where a warning is about an axle limit: the app doesn't know these weights. */
  var ESTIMATE = 'Gasket estimates the weight on each axle from the rig’s whole weight and its number of axles. A tandem axle is two axles close together.';
  function label(b) { return name(b) + (b.kindOf === 'rated' ? ', may be posted, tons not known' : ', limit ' + sign(b)); }

  var api = { open: open, limit: limit, axle: axle, over: over, ESTIMATE: ESTIMATE, near: near, check: check, name: name, sign: sign, label: label, pounds: pounds, TWO_AXLES_LB: TWO_AXLES_LB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BridgeWeights = api;
})(typeof window === 'undefined' ? globalThis : window);
