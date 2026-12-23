/* DEF (diesel exhaust fluid) on a trip: how much is used, what it costs, and by which mile a truck stop is needed.
 * Pure; also runs in Node. Sources, terms and assumptions: docs/DEF.md.
 *
 *   Def.trip({settings, dieselMpg, totalMi, dieselTo, stops, now, maxAgeMs}) -> see trip() below
 *
 * settings (car.def, entered by the driver; nothing is filled in for them):
 *   uses     true | false (undefined = not answered)
 *   useMode  'pct' (usePct = gallons of DEF per 100 gallons of diesel) | 'mpg' (useMpg = miles per gallon of DEF)
 *   tankGal  DEF tank, gallons      levelPct  how full it is now, %      lowPct  refill before it falls to this, %
 *
 * DEF follows the diesel burned, not the miles (GM bulletin 20-NA-082), so diesel is the input: anything that raises diesel
 * use (towing, wind, hills) raises DEF with it. A miles-per-gallon figure is turned into a share of diesel once, with the
 * truck's own usual mpg (dieselMpg), for the same reason. */
(function (root) {
  'use strict';
  var LOW_PCT = 10;   // Gasket's own cushion, shown in the field: engines may slow the truck from 2.5% (40 CFR 1036.111)
  var LIMITS = { usePct: [0.1, 15], useMpg: [50, 5000], tankGal: [0.5, 150], levelPct: [0, 100], lowPct: [3, 50] };
  var HINT = {
    text: 'Truck makers and fleets report about 2 to 3 gallons of DEF per 100 gallons of diesel on the highway; International gives 3 to 6 for its A26 engine. Yours can differ: newer engines and hard pulling use more.',
    lowPct: 2, highPct: 6
  };
  function valid(field, v) {
    if (typeof v === 'string') v = v.trim() === '' ? NaN : +v;
    var l = LIMITS[field]; return typeof v === 'number' && v >= l[0] && v <= l[1] ? v : null;
  }
  /** Gallons of DEF per gallon of diesel, or null. */
  function ratio(s, dieselMpg) {
    if (!s) return null;
    if (s.useMode === 'mpg') { var m = valid('useMpg', s.useMpg), d = +dieselMpg; return m && d > 0 && isFinite(d) ? d / m : null; }
    var p = valid('usePct', s.usePct); return p == null ? null : p / 100;
  }
  /** What the driver still has to enter: any of 'uses', 'use', 'dieselMpg', 'tankGal', 'levelPct'. */
  function missing(s, dieselMpg) {
    if (!s || typeof s.uses !== 'boolean') return ['uses'];
    if (!s.uses) return [];
    var out = [];
    if (s.useMode === 'mpg') { if (valid('useMpg', s.useMpg) == null) out.push('use'); else if (ratio(s, dieselMpg) == null) out.push('dieselMpg'); }
    else if (valid('usePct', s.usePct) == null) out.push('use');
    if (valid('tankGal', s.tankGal) == null) out.push('tankGal');
    if (valid('levelPct', s.levelPct) == null) out.push('levelPct');
    return out;
  }
  function lowPct(s) { var v = valid('lowPct', s && s.lowPct); return v == null ? LOW_PCT : v; }
  /** A station's pump DEF price if one is published and recent enough, else null. Jugs never count as pump DEF. */
  function pumpPrice(def, now, maxAgeMs) {
    if (!def || def.pump !== true || !(typeof def.price === 'number' && def.price > 0 && isFinite(def.price))) return null;
    if (maxAgeMs > 0 && !(def.at > 0 && now - def.at <= maxAgeMs)) return null;
    return def.price;
  }
  /** OpenStreetMap's fuel tags -> {pump, jug}: true, false, or null when it doesn't say. */
  function fromOsm(tags) {
    function yn(v) { return v === 'yes' ? true : v === 'no' ? false : null; }
    return { pump: yn(tags && tags['fuel:adblue']), jug: yn(tags && tags['fuel:adblue:canister']) };
  }

  var CHAIN = /^(pilot|loves|ta)$/;   // Restrooms.chainOf: Pilot and Flying J, Love's, TA and Petro
  var TRUCK_NAME = /\b(travel ?(stop|plaza|cent(er|re))s?|truck ?(stop|plaza|cent(er|re))s?|stopping cent(er|re)s?)\b/i, SMALL = /\b(convenience|country store|express)\b/i;
  /** Whether a station probably has DEF though no tag says (docs/DEF.md, "The rule"): one of the big chains AND a sign it serves trucks.
   *  s: {chain, name, truck: true when it's tagged for trucks}. The brand alone isn't enough. */
  var SPARE_MI = 1;   // the next one to try is at least this much farther on: the same truck stop can be in the list twice
  function likely(s) {
    if (!s || !CHAIN.test(s.chain || '')) return false;
    return s.truck === true || TRUCK_NAME.test(s.name || '') && !SMALL.test(s.name || '');
  }

  /**
   * stops: the planned stops in route order: [{mi, name, detourGal, def: {pump: true|false|null, jug, price, at}}]
   *   detourGal = diesel burned going to the stop and back to the route; pump null = nobody says whether it has a DEF pump.
   *   def.likely = no tag says, but it probably has one (likely() above). It can cover a refill; a pump listed as having DEF goes first.
   * nearby: other stations on the route, same shape. They're used only when no planned stop will do, and as the next one to try.
   * dieselTo(mi) = gallons of diesel burned from the start to mile mi (trip.js model.galTo), without detours.
   *
   * -> {ok: false, reason: 'notUsed' | 'missing' | 'route', missing}
   *  | {ok: true, dieselGal, usedGal, endGal, endPct, runsLow, low: null | {mi, emptyMi}, fills, needsTruckStop, cost}
   *   low     without any DEF bought: the mile it reaches the refill level, and the mile it runs out (null = after the end)
   *   fills   what covers the trip: [{fromMi, byMi, stop, sellers, unknown, buyGal, price, cost}]
   *           byMi = last mile to have bought DEF; stop = index of the planned stop to buy at, or null: a truck stop has to be
   *           added between fromMi and byMi. sellers / unknown = planned stops in that stretch with a DEF pump / that might.
   *           near = index into nearby when the refill is there instead; likely = nobody says for sure that the chosen one has DEF;
   *           spare = {stop} or {near}: another one after it, still before byMi, or null: call ahead or carry a jug
   *   cost    {gal, perGal, total, basis: 'fills' | 'planned'} for the DEF used, or null: no published price to go by
   */
  function trip(o) {
    var s = o.settings, need = missing(s, o.dieselMpg);
    if (s && s.uses === false) return { ok: false, reason: 'notUsed', missing: [] };
    if (need.length) return { ok: false, reason: 'missing', missing: need };
    var total = +o.totalMi, to = o.dieselTo;
    if (!(total > 0) || typeof to !== 'function' || !(to(total) >= 0)) return { ok: false, reason: 'route', missing: [] };
    var r = ratio(s, o.dieselMpg), tank = valid('tankGal', s.tankGal), level = tank * valid('levelPct', s.levelPct) / 100, lowGal = tank * lowPct(s) / 100;
    var stops = (o.stops || []).map(function (x, i) { return { i: i, mi: Math.min(total, Math.max(0, +x.mi || 0)), det: Math.max(0, +x.detourGal || 0), def: x.def || null }; })
      .sort(function (a, b) { return a.mi - b.mi || a.i - b.i; });
    var nearby = (o.nearby || []).map(function (x, i) { return { near: i, i: -1, mi: +x.mi, det: Math.max(0, +x.detourGal || 0), def: x.def || null }; }).filter(function (x) { return x.mi >= 0 && x.mi <= total; }).sort(function (a, b) { return a.mi - b.mi; });
    function isKnown(x) { return !!x.def && x.def.pump === true; }
    function isLikely(x) { return !!x.def && x.def.pump == null && x.def.likely === true; }
    // DEF used by the time the truck is at mile mi: a stop passed on the way costs its whole detour
    function usedAt(mi) { var g = to(mi); stops.forEach(function (x) { if (x.mi < mi) g += x.det; }); return g * r; }
    // ... and on arriving at a stop: half its own detour, and all of the ones before it
    function usedAtStop(x) { var g = to(x.mi); stops.forEach(function (y) { if (y === x) g += y.det / 2; else if (y.mi < x.mi || y.mi === x.mi && y.i < x.i) g += y.det; }); if (x.near != null) g += x.det / 2; return g * r; }
    var allDet = stops.reduce(function (n, x) { return n + x.det; }, 0), used = (to(total) + allDet) * r, EPS = 1e-9;
    // the last mile (from `from`) by which at most `gal` has been used, or null when that's not before the end
    function mileAt(gal, from) {
      if (used <= gal + EPS) return null;
      if (usedAt(from) >= gal - EPS) return from;
      var lo = from, hi = total;
      for (var k = 0; k < 60; k++) { var mid = (lo + hi) / 2; if (usedAt(mid) <= gal) lo = mid; else hi = mid; }
      return lo;
    }
    var lowMi = mileAt(level - lowGal, 0), fills = [];
    // walk the trip: buy at the last DEF pump before it gets low (fewest stops), filling the tank each time. Order: a planned stop
    // listed as having DEF; a likely planned one with another after it; a listed one on the way (an extra stop); a likely planned one
    // on its own; then likely ones on the way.
    var from = 0, have = level, usedBefore = 0, done = {};
    for (var guard = 0; guard < 500; guard++) {
      var by = mileAt(usedBefore + have - lowGal, from); if (by == null) break;
      var inReach = function (x) { return x.mi >= from - EPS && usedAtStop(x) >= usedBefore - EPS && usedAtStop(x) <= usedBefore + have - lowGal + EPS; };
      var reach = stops.filter(function (x) { return !done[x.i] && inReach(x); }), way = nearby.filter(function (x) { return inReach(x) && (isKnown(x) || isLikely(x)); });
      var sell = reach.filter(function (x) { return x.def && x.def.pump === true; }), maybe = reach.filter(function (x) { return !x.def || x.def.pump == null; }), at = null;
      var ok = reach.filter(function (x) { return isKnown(x) || isLikely(x); }), spareOf = function (x) { return ok.concat(way).filter(function (y) { return y !== x && y.mi > x.mi + SPARE_MI; }).sort(function (a, b) { return isKnown(b) - isKnown(a) || a.mi - b.mi; })[0] || null; };
      var backed = function (x) { return !!spareOf(x); };
      [[ok, isKnown], [ok, backed], [way, isKnown], [ok, isLikely], [way, backed], [way, isLikely]].forEach(function (q) { if (!at) at = q[0].filter(q[1]).pop() || null; });
      var spare = at && spareOf(at), planned = at && at.near == null;
      var usedHere = at ? usedAtStop(at) : Math.max(usedBefore, Math.min(usedAt(by), usedBefore + Math.max(0, have - lowGal)));
      var buy = Math.max(0, tank - (have - (usedHere - usedBefore))), price = at ? pumpPrice(at.def, o.now, o.maxAgeMs) : null;
      fills.push({ fromMi: from, byMi: by, stop: planned ? at.i : null, near: at && !planned ? at.near : null, likely: !!at && !isKnown(at), spare: !spare ? null : spare.near == null ? { stop: spare.i } : { near: spare.near }, sellers: sell.map(function (x) { return x.i; }), unknown: maybe.map(function (x) { return x.i; }),
        buyGal: buy, price: price, cost: price == null ? null : price * buy });
      if (planned) stops.forEach(function (x) { if (x.mi < at.mi || x === at) done[x.i] = true; });
      from = at ? at.mi : by; if (at && !planned) nearby = nearby.filter(function (x) { return x.mi > at.mi; }); have = tank; usedBefore = usedHere;
    }
    // cost of the DEF this trip uses: at the price of the stops it's bought at; with none needed, the lowest one published on the way
    var cost = null;
    if (fills.length) {
      if (fills.every(function (f) { return f.price != null; })) {
        var bought = fills.reduce(function (n, f) { return n + f.buyGal; }, 0), paid = fills.reduce(function (n, f) { return n + f.cost; }, 0);
        if (bought > 0) cost = { gal: used, perGal: paid / bought, total: used * paid / bought, basis: 'fills' };
      }
    } else {
      var known = stops.map(function (x) { return pumpPrice(x.def, o.now, o.maxAgeMs); }).filter(function (p) { return p != null; });
      if (known.length) { var p = Math.min.apply(null, known); cost = { gal: used, perGal: p, total: used * p, basis: 'planned' }; }
    }
    var end = level - used;
    return { ok: true, dieselGal: to(total) + allDet, usedGal: used, endGal: Math.max(0, end), endPct: Math.max(0, end) / tank * 100,
      runsLow: lowMi != null, low: lowMi == null ? null : { mi: lowMi, emptyMi: mileAt(level, 0) },
      fills: fills, needsTruckStop: fills.some(function (f) { return f.stop == null && f.near == null; }), cost: cost };
  }

  var api = { LOW_PCT: LOW_PCT, LIMITS: LIMITS, HINT: HINT, valid: valid, ratio: ratio, missing: missing, lowPct: lowPct, pumpPrice: pumpPrice, fromOsm: fromOsm, likely: likely, trip: trip };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Def = api;
})(typeof window !== 'undefined' ? window : globalThis);
