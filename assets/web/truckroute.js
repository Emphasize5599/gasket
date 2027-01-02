/* Truck routes: ask Valhalla for a route that fits the rig, then rebuild it in Google Maps with added stops.
 *
 * Pure: every network call is passed in (io), so nothing here knows a server address.
 *   io.route(body)        Valhalla /route JSON            io.trace(body)   Valhalla /trace_attributes JSON
 *   io.google(url)        what assets/gmaps_worker.js returns for a directions link: {routes:[{pts,miles,minutes,tolls}]}
 *   io.tollCost(route)    optional {cost, vehicle:'truck'}; anything not marked as a truck price is not used
 *   io.truckStops(line)   optional [{lat,lng,label}]: real places a truck can stop, to split a leg
 *   io.bridges            optional LowBridges.open(…): the listed low bridges to keep off
 *   io.weights            optional BridgeWeights.open(…): posted weight limits of bridges to keep off (docs/BRIDGE_WEIGHTS.md)
 *   io.stateAt(lat,lng)   optional 'AR': for the usual speed where a limit isn't known
 *   io.truckLimit(state, piece, mph)  optional: the state's lower limit for trucks
 *   io.zone({lat,lng})    optional 'America/Chicago': with it, truck bans by time of day are obeyed
 *   io.traffic            optional; what TruckDrive.traffic reads forecasts with, or null when traffic is off
 *   io.valid()            optional; false cancels
 * A bus: wrap io in busIo(io) first (docs/BUS_ROUTES.md).
 *
 * A leg runs from where the tank was last filled to the next fuel stop. The fuel stop is the link's destination, never
 * one of its stops, so trimming can't drop it. Distances are meters inside, miles and feet in results.
 */
(function (root) {
  'use strict';
  var MI = 1609.344, FT = 0.3048, RAD = Math.PI / 180;
  var DEFAULTS = {
    maxWaypoints: 9,      // stops allowed in a link. Gasket's trip links already use 9 in the Google Maps app (owner, 2026-12-22)
    probeWaypoints: 9,    // used to learn how many a leg needs, even when maxWaypoints is set lower
    toleranceFt: 165,     // lines this close count as the same road
    extraFt: 500,         // same road, but this much longer or shorter: a loop or a doubling-back
    endFt: 1000,          // differences this close to a leg's ends are the way in and out of the stop: reported, not matched
    maxGapFt: 2640,       // a truck route ending farther than this from the stop doesn't reach it
    maxRounds: 8,         // questions to Google while adding stops, per truck route
    maxRequests: 40,      // questions to Google per leg, everything included
    routerLocations: 10,  // points one router request may carry (Valhalla's public server refuses more)
    bridgeMarginIn: 3,    // a listed bridge must be this much higher than the rig
    likelyMi: 10,         // extra miles worth driving to keep off a bridge the route only probably goes under
    lengthRounds: 20,     // times to ask again without roads too short for the rig (lengthlimits.js)
    bridgeRounds: 10,     // times to ask again without the low bridges a route went under
    railRounds: 10,       // the same for railroad bridges whose height isn't known
    maxExclude: 50,       // spots one router request may leave out
    detours: 2,           // times to ask for a truck route without the roads Google wouldn't follow
    joinMi: 3,            // a planned truck road is left for a fuel stop, and joined again, at most this far from it
    alternates: 2, maxFuelStops: 3, maxParts: 4, splitTries: 3
  };

  // ---------- geometry ----------
  function hav(a, b) {
    var dl = (b[0] - a[0]) * RAD, dg = (b[1] - a[1]) * RAD, h = Math.pow(Math.sin(dl / 2), 2) + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.pow(Math.sin(dg / 2), 2);
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function decode(str, precision) {
    var out = [], i = 0, la = 0, ln = 0, f = Math.pow(10, precision || 6);
    function next() { var r = 0, s = 0, b; do { b = str.charCodeAt(i++) - 63; r += (b & 31) * Math.pow(2, s); s += 5; } while (b >= 32 && i < str.length + 1); return r % 2 ? -(r + 1) / 2 : r / 2; }
    while (i < str.length) { la += next(); ln += next(); out.push([la / f, ln / f]); }
    return out;
  }
  function encode(pts, precision) {
    var f = Math.pow(10, precision || 6), la = 0, ln = 0, s = '';
    function put(v) { v = v < 0 ? -2 * v - 1 : 2 * v; while (v >= 32) { s += String.fromCharCode(v % 32 + 32 + 63); v = Math.floor(v / 32); } s += String.fromCharCode(v + 63); }
    pts.forEach(function (p) { var a = Math.round(p[0] * f), b = Math.round(p[1] * f); put(a - la); put(b - ln); la = a; ln = b; });
    return s;
  }
  /** A line with its distance along at every point. */
  function measure(pts) {
    var cum = [0]; for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hav(pts[i - 1], pts[i]));
    return { pts: pts, cum: cum, length: cum[cum.length - 1] || 0 };
  }
  function at(line, d) {
    var c = line.cum, lo = 0, hi = c.length - 1; if (d <= 0) return line.pts[0]; if (d >= line.length) return line.pts[hi];
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
    var a = line.pts[lo], b = line.pts[hi], t = (d - c[lo]) / (c[hi] - c[lo] || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  /** Even points in flat meters around an origin, with the direction of travel at each. */
  function sample(line, step, o) {
    var n = Math.max(1, Math.ceil(line.length / step)), s = line.length / n, kx = 111320 * Math.cos(o[0] * RAD), ky = 110574, x = new Float64Array(n + 1), y = new Float64Array(n + 1), k = new Float64Array(n + 1), ux = new Float64Array(n + 1), uy = new Float64Array(n + 1), j = 0, c = line.cum, p = line.pts;
    for (var i = 0; i <= n; i++) {
      var d = Math.min(line.length, i * s); while (j < p.length - 2 && c[j + 1] < d) j++;
      var q = p[j + 1] || p[j], t = p[j + 1] ? Math.min(1, (d - c[j]) / (c[j + 1] - c[j] || 1)) : 0;
      x[i] = (p[j][1] + (q[1] - p[j][1]) * t - o[1]) * kx; y[i] = (p[j][0] + (q[0] - p[j][0]) * t - o[0]) * ky; k[i] = widths(o[0], y[i]);
    }
    for (i = 0; i <= n; i++) { var a = Math.max(0, i - 1), b = Math.min(n, i + 1), dx = x[b] - x[a], dy = y[b] - y[a], L = Math.hypot(dx, dy) || 1; ux[i] = dx / L; uy[i] = dy / L; }
    return { n: n, step: s, x: x, y: y, k: k, ux: ux, uy: uy };
  }
  function gap(S, i, G, j) { var dx = (S.x[i] - G.x[j]) * S.k[i], dy = S.y[i] - G.y[j]; return Math.sqrt(dx * dx + dy * dy); }
  /** Longitude miles shrink with latitude: scaled by the point's own, so a long north-south leg isn't stretched. */
  function widths(lat0, y) { return Math.cos((lat0 + y / 110574) * RAD) / Math.cos(lat0 * RAD); }
  function nearest(S, i, G, a, b) { var best = Infinity; for (var j = Math.max(0, a); j <= Math.min(G.n, b); j++) { var d = gap(S, i, G, j); if (d < best) best = d; } return best; }

  /** The nearest place on a line to a point, at or after `from`. */
  function along(line, p, from) {
    var step = Math.max(25, line.length / 20000), best = { d: from || 0, off: Infinity };
    for (var d = from || 0; ; d += step) { var x = Math.min(d, line.length), off = hav([p.lat, p.lng], at(line, x)); if (off < best.off) best = { d: x, off: off }; if (d >= line.length) return best; }
  }

  /**
   * Follow both lines from start to end, in order. While they run together each step along one is a step along the
   * other, going the same way. Where that stops, look for the first place farther along both where they run together
   * again; what lies between is a difference. So a parallel road, a missed loop and a doubling-back all show up, which
   * nearest-point distances alone would miss.
   */
  function compare(truckPts, googlePts, opt) {
    opt = Object.assign({}, DEFAULTS, opt || {});
    var A = measure(truckPts), B = measure(googlePts), tol = opt.toleranceFt * FT, extra = opt.extraFt * FT, endM = opt.endFt * FT;
    if (A.pts.length < 2 || B.pts.length < 2) return { ok: false, differs: [], ends: [], maxFt: null, unread: true };
    var step = Math.max(20, A.length / 60000), S = sample(A, step, A.pts[0]), G = sample(B, step, A.pts[0]), cell = Math.max(tol, step), grid = new Map(), j, i;
    for (j = 0; j <= G.n; j++) { var k = Math.floor(G.x[j] / cell) + ',' + Math.floor(G.y[j] / cell), l = grid.get(k); if (l) l.push(j); else grid.set(k, [j]); }
    function agree(i, j) { return S.ux[i] * G.ux[j] + S.uy[i] * G.uy[j] > 0.5; }
    function follow(i, j) {      // the best next place on Google's line, one step on from j
      var best = -1, bd = tol, span = Math.ceil(tol / G.step) + 1;
      for (var q = j; q <= Math.min(G.n, j + span); q++) { if (!agree(i, q)) continue; var d = gap(S, i, G, q) + Math.abs(q - j - 1) * G.step * 0.15; if (d < bd) { bd = d; best = q; } }
      return best;
    }
    var need = Math.max(4, Math.ceil(150 / step));       // running together means for 150 m, so a crossing isn't a match
    function together(i, j) { for (var q = 1; q <= need; q++) { if (i + q > S.n) return true; if (j >= G.n) return i + q >= S.n - 3; j = follow(i + q, j); if (j < 0) return false; } return true; }
    // longitude cells are measured at the start's latitude; that is at most a few percent off over a leg, so look one cell further
    function candidates(i, from) {
      var cx = Math.floor(S.x[i] / cell), cy = Math.floor(S.y[i] / cell), out = [];
      for (var a = -2; a <= 2; a++) for (var b = -1; b <= 1; b++) { var l = grid.get((cx + a) + ',' + (cy + b)); if (l) for (var q = 0; q < l.length; q++) if (l[q] >= from && agree(i, l[q]) && gap(S, i, G, l[q]) <= tol) out.push(l[q]); }
      return out.sort(function (x, y) { return x - y; });
    }
    function rejoin(i, from) {
      for (; i <= S.n; i++) {
        var c = candidates(i, from);
        for (var q = 0; q < c.length; q++) { if (q && c[q] === c[q - 1] + 1 && q % 4) continue; if (together(i, c[q])) {
          var best = c[q]; for (var z = q + 1; z < c.length && c[z] - c[z - 1] === 1; z++) if (gap(S, i, G, c[z]) < gap(S, i, G, best)) best = c[z];
          return { i: i, j: best }; } }
      }
      return null;
    }
    var gaps = [], together0 = 0, near = 0, cur = rejoin(0, 0);
    function add(i0, j0, i1, j1) {
      var far = 0, tl = (i1 - i0) * S.step, gl = (j1 - j0) * G.step, st = Math.max(1, Math.floor((i1 - i0) / 1200)), sg = Math.max(1, Math.floor((j1 - j0) / 1200)), worst = i0;
      for (var a = i0; a <= i1; a += st) { var d = nearest(S, a, G, j0, j1); if (d > far) { far = d; worst = a; } }
      for (a = j0; a <= j1; a += sg) { var g = Infinity; for (var b = i0; b <= i1; b += st) { var e = gap(S, b, G, a); if (e < g) g = e; } if (g > far) { far = g; worst = null; } }
      // short and close is only the two maps drawing a corner differently; long and close is the same road the other way
      if (far <= tol && Math.abs(tl - gl) <= extra && Math.max(tl, gl) <= endM) { near = Math.max(near, far); return; }
      gaps.push({ t0: i0 * S.step, t1: i1 * S.step, g0: j0 * G.step, g1: j1 * G.step, max: far, worst: worst == null ? null : worst * S.step });
    }
    if (!cur) add(0, 0, S.n, G.n);
    else {
      if (cur.i || cur.j) add(0, 0, cur.i, cur.j);
      while (cur) {
        i = cur.i; j = cur.j; near = Math.max(near, gap(S, i, G, j));
        while (i < S.n) { var nx = follow(i + 1, j); if (nx < 0) break; i++; j = nx; together0++; near = Math.max(near, gap(S, i, G, j)); }
        if (i >= S.n) { if (G.n - j > 1) add(i, j, S.n, G.n); break; }
        cur = rejoin(i + 1, j);
        if (cur) add(i, j, cur.i, cur.j); else add(i, j, S.n, G.n);
      }
    }
    var ends = [], differs = [];
    gaps.forEach(function (g) {
      // the way in or out of the stop itself: a driveway or the station's own lot, which the two maps draw differently
      var tl = A.length, small = g.max <= endM && g.t1 - g.t0 <= endM && g.g1 - g.g0 <= endM * 2;
      (small && (g.t1 <= endM || g.t0 >= tl - endM) ? ends : differs).push(g);
    });
    function out(g) { return { fromMi: g.t0 / MI, toMi: g.t1 / MI, truckMi: (g.t1 - g.t0) / MI, googleMi: (g.g1 - g.g0) / MI, maxFt: Math.round(g.max / FT), from: at(A, g.t0), to: at(A, g.t1), _g: g }; }
    var all = gaps.map(function (g) { return g.max; }).concat(near);
    return { ok: !differs.length, differs: differs.map(out), ends: ends.map(out), maxFt: Math.round(Math.max.apply(null, all) / FT), sameMaxFt: Math.round(near / FT), share: S.n ? together0 / S.n : 0, truckMi: A.length / MI, googleMi: B.length / MI };
  }

  // ---------- the rig ----------
  var ASSUME = { widthIn: 102, lengthFt: 70, weightLb: 80000 };
  var ASSUME_BUS = { widthIn: 102, lengthFt: 45, weightLb: 54000 };      // a full-size coach with three axles (docs/BUS_ROUTES.md)
  function assumed(bus) { return bus ? ASSUME_BUS : ASSUME; }
  function num(v) { return v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v); }
  /** Rig sizes to Valhalla's truck options (meters, metric tons). No height: no route, because the router would quietly
   *  use its own. Other sizes left out are filled with a full-size US rig and listed in `assumed`. */
  function rig(r) {
    r = r || {}; var h = num(r.heightIn), out = { ok: h != null, missing: [], assumed: [], heightIn: h, options: null }; if (r.bus) out.bus = true;
    if (h == null) { out.missing.push('height'); }
    var v = {}; ['widthIn', 'lengthFt', 'weightLb'].forEach(function (k) { v[k] = num(r[k]); if (v[k] == null) { v[k] = assumed(r.bus)[k]; out.assumed.push(k.replace(/(In|Ft|Lb)$/, '')); } });
    if (typeof r.hazmat !== 'boolean') out.assumed.push('no hazmat');
    if (!out.ok) return out;
    out.load = { weightLb: v.weightLb }; if (r.semi === true && !r.bus) out.load.semi = true; else if (r.towing === true) out.load.towing = true; if (r.axles > 2) out.load.axles = r.axles;      // which weight limit on a sign is this rig's
    // for length limits only what was entered counts, never the full-size truck assumed above (lengthlimits.js)
    out.long = { semi: r.semi === true && !r.bus, rig: !r.bus && (r.semi === true || r.towing === true), truck: !r.bus && (r.semi === true || r.truck === true), trailers: (r.trailerAxles || []).length, lengthFt: num(r.lengthFt), trailerFt: num(r.trailerFt), kpraFt: num(r.kpraFt) };
    out.sizes = Object.assign({ heightIn: h }, v);      // for limits at road works, in signs' own units
    if (Array.isArray(r.trailerAxles) && r.trailerAxles.length && !r.bus) out.load.trailerAxles = r.trailerAxles.slice(); if (r.axlesSure === true && out.assumed.indexOf('weight') < 0) out.load.axlesSure = true;      // for limits on an axle
    // No size is rounded up (the owner's decision, 2026-12-23). Each is rounded as Valhalla rounds the signs, so a rig exactly
    // at a limit passes: an 8'6" sign is stored as 2.59 m, and 102 in rounded up (2.60) was refused by every one of them
    // (docs/TRUCK_ROUTES_AND_WIND.md). One inch, one foot or 100 lb over is still refused.
    out.options = { height: asSign(h * 0.0254), width: asSign(v.widthIn * 0.0254), length: asSign(v.lengthFt * 0.3048), weight: tonsAsSign(v.weightLb), hazmat: r.hazmat === true };
    // Many bridges have a higher weight limit for tractor-trailers. Without this the Umbrel's map holds a truck to the one for
    // single trucks. It is also what Valhalla assumes, so other servers answer the same.
    if (r.semi === true && !r.bus) out.options.axle_count = 5;
    return out;
  }
  /** Valhalla rounds a signed length to the centimeter, then stores whole centimeters by cutting a 32-bit number: 53'2" is
   *  16.21 m and stored as 1620. */
  function asSign(v) { return cut(Math.round(v * 100) / 100) / 100; }
  function cut(v) { var f = Math.fround; return Math.trunc(f(f(v) * 100)); }
  /** A US weight sign is kept in hundredths of a short ton first, then in metric tons at 0.907 (not 0.90718): 80,000 lb is
   *  stored as 36.28, and a rig sent as 36.29 was refused there. */
  function tonsAsSign(lb) { return Math.round(Math.fround(cut(Math.round(lb / 20) / 100) * Math.fround(0.907))) / 100; }

  function point(p) {
    var o = { lat: +p.lat, lon: +p.lng };
    // a truck stop beside an interstate must be reached by its street, not "arrived at" from the highway or a ramp
    if (!p.onRoad) o.search_filter = { exclude_ramp: true, max_road_class: 'trunk' };
    if (p.through) o.type = 'through';      // holds a road; not a place to stop or turn round
    if (p.heading != null) { o.heading = p.heading; o.heading_tolerance = 45; }
    return o;
  }
  function request(stops, options, mode) {
    var t = Object.assign({}, options); if (mode && mode.tollFree) { t.use_tolls = 0; t.exclude_tolls = true; }
    var b = { locations: stops.map(point), costing: 'truck', costing_options: { truck: t }, units: 'miles', directions_type: 'maneuvers' };
    if (mode && mode.heights) b.elevation_interval = 60;
    if (mode && mode.exclude && mode.exclude.length) b.exclude_locations = mode.exclude.map(function (p) { return { lat: +p[0].toFixed(6), lon: +p[1].toFixed(6) }; });
    if (mode && mode.alternates && stops.length === 2) b.alternates = mode.alternates;
    return b;
  }
  /** Valhalla's answer as routes: the first, then its alternates. */
  function parse(json, stops) {
    var trips = json && json.trip ? [json.trip].concat((json.alternates || []).map(function (a) { return a && a.trip; })) : [];
    return trips.filter(function (t) { return t && Array.isArray(t.legs) && t.legs.length && !(t.status > 0); }).map(function (t) {
      var pts = [], toll = false, turns = [], base = 0, high = [], gone = 0;
      t.legs.forEach(function (l) {
        var p = decode(l.shape), el = l.elevation, every = num(l.elevation_interval), long = measure(p).length, ft = t.units !== 'kilometers' && t.units !== 'km';
        if (Array.isArray(el) && el.length > 1 && every) el.forEach(function (z, i) { high.push([gone + (i === el.length - 1 ? long : Math.min(long, i * every * (ft ? FT : 1))), ft ? z * FT : z]); }); gone += long; (l.maneuvers || []).forEach(function (m) { if (m.toll) toll = true; turns.push(base + m.begin_shape_index); });
        if (l.summary && l.summary.has_toll) toll = true;
        if (pts.length && p.length && hav(pts[pts.length - 1], p[0]) < 1) p = p.slice(1); pts = pts.concat(p); base = pts.length - 1;
      });
      var s = t.summary || {}, line = measure(pts), first = stops[0], last = stops[stops.length - 1], k = t.units === 'kilometers' || t.units === 'km' ? 1 / 1.609344 : 1;
      var g0 = hav([first.lat, first.lng], pts[0]), g1 = hav([last.lat, last.lng], pts[pts.length - 1]);
      return { pts: pts, line: line, heights: even(high, line.length), miles: Math.max(num(s.length) * k || 0, line.length / MI), minutes: (num(s.time) || 0) / 60, hasToll: toll || !!s.has_toll, turns: turns.map(function (i) { return line.cum[Math.min(i, line.cum.length - 1)]; }),
        accessMi: (g0 + g1) / MI, endGapFt: Math.round(g1 / FT), startGapFt: Math.round(g0 / FT) };
    });
  }

  /** Did the truck map know roads closed to trucks? It says so with each route (docs/VALHALLA_UMBREL.md). No word of it is
   *  'missing': Gasket Truck Routes 0.1.1, or another server. Only 'checked' is checked. */
  function bansOf(json) {
    if (!json || !json.gasket) return { state: 'missing', date: null }; var b = json.gasket.truckBans || {};
    return { state: b.state === 'checked' || b.state === 'adding' ? b.state : 'not_checked', date: b.state === 'checked' && typeof b.date === 'string' ? b.date : null };
  }
  var WORST = ['checked', 'adding', 'not_checked', 'missing', 'old'];      // old: a route saved before this was kept
  function worse(a, b) { return !a ? b : !b ? a : WORST.indexOf(b.state) > WORST.indexOf(a.state) ? b : a; }

  /** Heights along the whole route at even steps, in meters; null when the router has none. */
  function even(high, length) {
    if (high.length < 3 || high[high.length - 1][0] < length * 0.95 || high.every(function (h) { return h[1] === high[0][1]; })) return null;
    var n = Math.max(2, Math.round(length / 60)), out = [], j = 0; for (var i = 0; i <= n; i++) { var d = length * i / n; while (j < high.length - 2 && high[j + 1][0] < d) j++; var a = high[j], b = high[j + 1]; out.push(a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (d - a[0]) / (b[0] - a[0] || 1)))); }
    return { every: length / n, list: out };
  }

  // ---------- roads along the route: limits, ramps, junctions ----------
  var ATTRS = ['edge.speed_limit', 'edge.length', 'edge.use', 'edge.names', 'edge.toll', 'edge.road_class', 'edge.internal_intersection', 'edge.roundabout', 'edge.bridge', 'edge.tunnel', 'edge.traversability', 'edge.unpaved', 'edge.density', 'edge.way_id',
    'node.type', 'node.transition_time', 'node.fork', 'node.intersecting_edge.driveability', 'node.intersecting_edge.use'];
  function traceRequest(pts, options) { return { encoded_polyline: encode(pts), shape_match: 'edge_walk', costing: 'truck', costing_options: { truck: options }, units: 'miles', filters: { attributes: ATTRS, action: 'include' } }; }
  /** The pieces of road in order, in meters along the truck line. */
  function roads(route, json) {
    var e = json && Array.isArray(json.edges) ? json.edges.filter(function (x) { return x && Number.isFinite(x.length); }) : []; if (!e.length) return null;
    var sum = e.reduce(function (n, x) { return n + x.length; }, 0), scale = route.line.length / (sum || 1), d = 0;
    if (Math.abs(scale / MI - 1) > 0.05) return null;      // not this route
    return e.map(function (x) {
      var a = d; d += x.length * scale; var n = x.end_node || {}, limit = Number(x.speed_limit);
      return { from: a, to: d, limit: Number.isFinite(limit) && limit > 0 && limit < 100 ? limit : null, unlimited: x.speed_limit === 'unlimited', use: x.use || 'road', name: (x.names || [])[0] || '', names: x.names || [], cls: x.road_class || '', way: x.way_id || 0, density: Number.isFinite(x.density) ? x.density : null, delay: n.transition_time > 0 && n.transition_time < 600 ? n.transition_time : 0, toll: !!x.toll, unpaved: !!x.unpaved, tunnel: !!x.tunnel, bridge: !!x.bridge, oneWay: x.traversability === 'forward' || x.traversability === 'backward',
        bad: /ramp|turn_channel|roundabout|ferry|parking|driveway|service|alley|drive_thru/.test(x.use || '') || !!x.internal_intersection || !!x.roundabout || !!x.tunnel,
        junction: (n.intersecting_edges || []).some(function (q) { return q && q.driveability && q.driveability !== 'none'; }) || !!n.fork || !!n.type && n.type !== 'street_intersection' };
    });
  }
  /**
   * On long truck routes Valhalla (3.9.3, 2026-12) leaves the interstate at an exit and takes the next ramp straight back on, at up to
   * 37 interchanges in 233 miles, for any rig size and at different ones with each setting; asked for a few miles at a
   * time it stays on. Google never copies those, so each would cost a stop. Find them: ramps between two pieces of the
   * same highway.
   */
  function hops(pieces) {
    var out = []; if (!pieces) return out;
    for (var i = 1; i < pieces.length; i++) {
      if (pieces[i].use !== 'ramp' || pieces[i - 1].use === 'ramp') continue;
      var a = pieces[i - 1], j = i; while (j < pieces.length && (pieces[j].use !== 'road' || !/^(motorway|trunk)$/.test(pieces[j].cls)) && pieces[j].to - a.to < 1.2 * MI) j++;
      var b = pieces[j]; if (b && b.use === 'road' && /^(motorway|trunk)$/.test(a.cls) && b.name && a.name === b.name) { out.push({ from: a.to, to: b.from }); i = j; }
    }
    return out;
  }
  /** Ask the same router, for the same rig, about just those stretches, and use its answer where it is shorter. A real
   *  low bridge or ban makes it leave the highway again, so that detour stays. */
  async function steady(S, route, pieces, options, tollFree, opt) {
    var list = hops(pieces), per = Math.max(1, Math.floor(opt.routerLocations / 2)), patches = [], line = route.line;
    function spot(d) { var p = at(line, d), q = at(line, Math.min(line.length, d + 30)), dy = q[0] - p[0], dx = (q[1] - p[1]) * Math.cos(p[0] * RAD); return { lat: p[0], lng: p[1], onRoad: true, heading: Math.round((Math.atan2(dx, dy) / RAD + 360) % 360) }; }
    list = list.map(function (h) { return { from: Math.max(0, h.from - 500), to: Math.min(line.length, h.to + 500) }; });
    for (var i = 0; i < list.length; i += per) {
      var some = list.slice(i, i + per), pts = []; some.forEach(function (h) { pts.push(spot(h.from), spot(h.to)); });
      var j; try { j = await S.route(request(pts, options, { tollFree: tollFree })); } catch (e) { if (e.status === 'cancelled') throw e; break; }
      var legs = j.trip && j.trip.legs || []; if (legs.length !== pts.length - 1) continue;
      some.forEach(function (h, k) {
        var p = decode(legs[k * 2].shape), m = measure(p); if (p.length < 2) return;
        if (m.length < h.to - h.from + 60 && m.length > 0.8 * (h.to - h.from) && hav(p[0], at(line, h.from)) < 20 && hav(p[p.length - 1], at(line, h.to)) < 20 && !compare(p, slice(line, h.from, h.to), { toleranceFt: 60, extraFt: 60, endFt: 60 }).ok) patches.push({ from: h.from, to: h.to, pts: p });
      });
    }
    if (!patches.length) return 0;
    // only the router's own points at the joins: a made-up one in the middle of a road stops the exact road lookup
    function real(q) { return line.pts.some(function (x) { return Math.abs(x[0] - q[0]) < 3e-6 && Math.abs(x[1] - q[1]) < 3e-6; }); }   // it may start right on one
    var out = [], d = 0; patches.forEach(function (p) { if (p.from < d) return; out = out.concat(slice(line, d, p.from).slice(d ? 1 : 0, -1), p.pts.filter(function (q, i) { return i && i < p.pts.length - 1 || real(q); })); d = p.to; }); out = out.concat(slice(line, d, line.length).slice(1));
    route.pts = out.filter(function (p, i) { return !i || hav(p, out[i - 1]) > 0.02; }); route.line = measure(route.pts); route.miles = route.line.length / MI; route.turns = [];
    return patches.length;
  }
  function slice(line, a, b) { var out = [at(line, a)]; for (var i = 0; i < line.pts.length; i++) if (line.cum[i] > a + 0.01 && line.cum[i] < b - 0.01) out.push(line.pts[i]); out.push(at(line, b)); return out; }

  /** Speed limits by stretch, and the share of the miles that have one. Where one is missing, `fallback(piece)` is the
   *  app's own speed handling; the piece stays marked as not known. */
  function speedLimits(pieces, fallback) {
    if (!pieces) return { share: 0, known: 0, miles: 0, segs: [], unavailable: true };
    var known = 0, all = 0, segs = [];
    pieces.forEach(function (p) {
      var mi = (p.to - p.from) / MI, has = p.limit != null, f = has ? null : fallback ? fallback({ fromMi: p.from / MI, toMi: p.to / MI, name: p.name, roadClass: p.cls, use: p.use }) : null, mph = has ? p.limit : Number.isFinite(f) && f > 0 ? f : null, last = segs[segs.length - 1];
      all += mi; if (has) known += mi;
      if (last && last.mph === mph && last.known === has) last.toMi = p.to / MI; else segs.push({ fromMi: p.from / MI, toMi: p.to / MI, mph: mph, known: has });
    });
    return { share: all ? known / all : 0, known: known, miles: all, segs: segs };
  }
  function roadAt(pieces, d) { if (!pieces) return ''; for (var i = 0; i < pieces.length; i++) if (pieces[i].to >= d) return pieces[i].name; return ''; }

  /**
   * Where to put a stop inside a difference: on the truck line, away from Google's line, on plain road, clear of
   * junctions and ramps, and not where the route passes itself (the other side of a divided road, an out-and-back).
   */
  function place(route, pieces, googlePts, diff, used, tolFt) {
    var g = diff._g, line = route.line, len = g.t1 - g.t0, tol = (tolFt || DEFAULTS.toleranceFt) * FT, n = Math.max(4, Math.min(120, Math.ceil(len / 40))), o = at(line, g.t0), best = null;
    var S = sample(line, Math.max(25, line.length / 8000), o), B = googlePts && googlePts.length > 1 ? sample(measure(googlePts), 40, o) : null, from = 0, to = B ? B.n : 0;
    if (B) { from = Math.max(0, Math.floor(g.g0 / B.step) - 25); to = Math.min(B.n, Math.ceil(g.g1 / B.step) + 25); }
    var ks = Math.max(1, Math.floor((to - from) / 3000)), pi = 0;
    for (var i = 1; i < n; i++) {
      var d = g.t0 + len * i / n; if (used.some(function (u) { return Math.abs(u - d) < Math.max(30, Math.min(len / 12, 800)); })) continue;
      var p = at(line, d), Q = { x: [(p[1] - o[1]) * 111320 * Math.cos(o[0] * RAD)], y: [(p[0] - o[0]) * 110574], k: [widths(o[0], (p[0] - o[0]) * 110574)] }, away = Infinity, own = Infinity, junction = Infinity, bad = false, piece = null;
      if (B) for (var j = from; j <= to; j += ks) away = Math.min(away, gap(Q, 0, B, j));
      for (j = 0; j <= S.n; j++) if (Math.abs(j * S.step - d) > 250) own = Math.min(own, gap(Q, 0, S, j));
      if (pieces) {
        while (pi < pieces.length - 1 && pieces[pi].to < d) pi++; piece = pieces[pi]; bad = piece.bad;
        for (j = pi; j >= 0 && d - pieces[j].from < 400; j--) if (j && pieces[j - 1].junction || !j) { junction = d - pieces[j].from; break; }
        for (j = pi; j < pieces.length && pieces[j].to - d < 400; j++) if (pieces[j].junction) { junction = Math.min(junction, pieces[j].to - d); break; }
      } else route.turns.forEach(function (t) { junction = Math.min(junction, Math.abs(t - d)); });
      var score = (bad ? -6 : 0) + 3 * Math.min(1, junction / 120) + 3 * Math.min(1, away / Math.max(tol * 3, 1)) - (away < tol * 0.6 ? 4 : 0) - (own < 45 ? 3 : 0) - (piece && piece.bridge ? 1 : 0) + 1.5 * (1 - Math.abs(2 * i / n - 1));
      if (!best || score > best.score) best = { score: score, d: d, lat: +p[0].toFixed(6), lng: +p[1].toFixed(6), onRamp: bad, junctionFt: junction === Infinity ? null : Math.round(junction / FT), road: piece ? piece.name : '' };
    }
    return best;
  }

  // ---------- Google ----------
  function ll(p) { return (+p.lat).toFixed(6) + ',' + (+p.lng).toFixed(6); }
  function link(from, to, stops, avoidTolls) {
    var q = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=' + encodeURIComponent(ll(from)) + '&destination=' + encodeURIComponent(ll(to));
    if (to.placeId) q += '&destination_place_id=' + encodeURIComponent(to.placeId);
    if (stops.length) q += '&waypoints=' + stops.map(function (s) { return encodeURIComponent(ll(s)); }).join('%7C');
    return q + (avoidTolls ? '&avoid=tolls' : '');
  }

  function Stop(status, extra) { this.status = status; Object.assign(this, extra || {}); }

  /** One leg's worth of asking: answers kept, questions counted. local: the leg's start, the clock there (2027-01-13T17:00).
   *  Valhalla obeys bans by time of day only with a time. Type 3 is one moment for the whole leg: types 1 and 2 switch off the
   *  truck-only limits, and 1 the alternates (docs/VALHALLA_UMBREL.md). */
  function session(io, opt, local) {
    var cache = new Map(), count = { google: 0, valhalla: 0 };
    function live() { if (io.valid && !io.valid()) throw new Stop('cancelled'); }
    /** Every question leaves out the lower roads found so far. Over the router's limit, the ones nearest this trip go
     *  in; the finished route is checked against the whole list either way. */
    function kept(body) {
      var soft = [].concat.apply([], S.soft.map(function (x) { return x.pts; })); if (!avoid.length && !soft.length) return body; var own = body.exclude_locations || [], L = body.locations.map(function (l) { return [l.lat, l.lon]; }), room = Math.max(0, opt.maxExclude - own.length), use = avoid;
      function nearest(l, n) { var line = measure(L); return l.map(function (p) { return { p: p, o: along(line, { lat: p[0], lng: p[1] }).off }; }).sort(function (a, b) { return a.o - b.o; }).slice(0, n).map(function (x) { return x.p; }); }
      if (avoid.length > room) { S.crowded = true; use = nearest(avoid, room); }
      if (soft.length > room - use.length) {      // whole bridges: one of its two spots alone may miss the road under it
        S.railCrowded = true; var firsts = nearest(S.soft.map(function (x) { return x.pts[0]; }), S.soft.length), left = room - use.length; soft = [];
        firsts.forEach(function (p) { var x = S.soft.find(function (y) { return y.pts[0] === p; }); if (x.pts.length <= left) { soft = soft.concat(x.pts); left -= x.pts.length; } });
      }      // too low goes first; heights not known get what is left
      use = use.concat(soft);
      return Object.assign({}, body, { exclude_locations: own.concat(use.map(function (p) { return { lat: +p[0].toFixed(6), lon: +p[1].toFixed(6) }; })) });
    }
    var avoid = [], S = {
      avoid: avoid, soft: [], crowded: false, railCrowded: false,      // soft: [{id, pts}], railroad bridges with no known height
      count: count, left: function () { return opt.maxRequests - count.google; }, live: live,
      google: async function (url) {
        if (cache.has(url)) return cache.get(url);
        live(); if (count.google >= opt.maxRequests) return null; count.google++;
        var g; try { g = await io.google(url); } catch (e) { g = { error: String(e && e.message || e) }; } live();
        var r = g && (g.routes || [])[0];
        if (!r || !Array.isArray(r.pts) || r.pts.length < 2) throw new Stop('google-unavailable', { detail: g && (g.error || g.answer || g.blocked && 'site check') || 'no route line' });
        var o = { pts: r.pts, miles: Number.isFinite(r.miles) ? r.miles : measure(r.pts).length / MI, minutes: r.minutes, tolls: r.tolls };
        cache.set(url, o); return o;
      },
      local: local || null, bans: null,      // the worst state any answer came with
      route: async function (body, anyTime) { live(); count.valhalla++; var j; try { j = await io.route(kept(local && !anyTime ? Object.assign({}, body, { date_time: { type: 3, value: local } }) : body)); } catch (e) { live(); throw new Stop(e && e.code === 'cancelled' ? 'cancelled' : 'router-unavailable', { detail: String(e && e.message || e), code: e && e.code || null }); } live();
        // 442 no path, 170 not connected, 171 no usable road nearby: real answers. Any other error says nothing about the roads.
        if (j && (j.trip || [442, 170, 171].indexOf(j.error_code) >= 0)) { if (j.trip) S.bans = worse(S.bans, bansOf(j)); return j; } throw new Stop('router-unavailable', { detail: j && j.error || 'no answer', code: j && j.error_code || null }); },
      // asked twice: without the road names a bridge the route goes under can't be told from one beside it
      trace: async function (route, options) { if (!io.trace) return null; for (var n = 0; n < 2; n++) { live(); count.valhalla++; try { var j = await io.trace(traceRequest(route.pts, options)); live(); var p = roads(route, j); if (p) return p; } catch (e) { if (e instanceof Stop) throw e; live(); } } return null; },
      /** The roads a piece of Google's line runs on. */
      snap: async function (pts, options) { live(); if (!io.trace) return null; count.valhalla++; try { var b = traceRequest(pts, options); b.shape_match = 'map_snap'; b.costing = 'auto'; delete b.costing_options; var j = await io.trace(b); live(); return roads({ line: measure(pts) }, j); } catch (e) { if (e instanceof Stop) throw e; return null; } }
    };
    return S;
  }

  /**
   * Rebuild one truck route in Google Maps. Add a stop inside each difference, ask again, until the lines agree or the
   * tries run out; then take out every stop that turns out not to matter. Asks with up to 9 stops, so the answer says
   * how many the leg needs even when a phone link takes fewer.
   */
  async function rebuild(S, route, from, to, fixed, avoidTolls, opt) {
    var most = Math.max(opt.maxWaypoints, opt.probeWaypoints), stops = [], used = [], seen = {}, best = null, rounds = 0, fixedAt = [];
    fixed.forEach(function (f, i) { fixedAt.push(along(route.line, f, i ? fixedAt[i - 1] : 0).d); });
    function all(added) { return added.concat(fixed.map(function (f, i) { return Object.assign({}, f, { d: fixedAt[i], fixed: true }); })).sort(function (a, b) { return a.d - b.d; }); }
    async function ask(added) {
      var list = all(added), url = link(from, to, list, avoidTolls), g = await S.google(url); if (!g) return null;
      var c = compare(route.pts, g.pts, opt);
      return { url: url, stops: list, added: added, google: g, cmp: c, bad: c.differs.reduce(function (n, x) { return n + Math.max(x.truckMi, x.googleMi, 0.01); }, 0) };
    }
    if (fixed.length > most) return { ok: false, reason: 'too-many-stops', needs: fixed.length, last: null };
    while (rounds < opt.maxRounds) {
      var r = await ask(stops); if (!r) break; rounds++;
      if (!best || r.bad < best.bad) best = r; if (r.cmp.ok) { best = r; break; }
      var room = most - fixed.length - stops.length, todo = r.cmp.differs.slice().sort(function (a, b) { return Math.max(b.truckMi, b.googleMi) - Math.max(a.truckMi, a.googleMi); }), changed = false, next = stops.slice();
      todo.forEach(function (x) {
        var inside = next.filter(function (s) { return s.d > x._g.t0 - 50 && s.d < x._g.t1 + 50; }), key = Math.round(x._g.t0 / 200) + '|' + Math.round(x._g.t1 / 200);
        // the same difference again with a stop already in it: that stop is where Google goes wrong, so move it
        seen[key] = (seen[key] || 0) + 1;
        if (inside.length && (seen[key] > 1 || room <= 0)) { next = next.filter(function (s) { return s !== inside[0]; }); room++; }
        if (room <= 0) return;
        var wide = x; if (x._g.t1 - x._g.t0 < 120) wide = { _g: Object.assign({}, x._g, { t0: Math.max(0, x._g.t0 - 250), t1: Math.min(route.line.length, x._g.t1 + 250) }) };
        var p = place(route, route.pieces, r.google.pts, wide, used, opt.toleranceFt); if (!p) return;
        used.push(p.d); next.push(p); room--; changed = true;
      });
      if (!changed) break;
      stops = next.sort(function (a, b) { return a.d - b.d; });
    }
    if (!best) return { ok: false, reason: 'requests', last: null, rounds: rounds };
    if (!best.cmp.ok) return { ok: false, reason: 'differs', last: best, rounds: rounds, needs: null };
    // trim: the ones nearest another stop are the likeliest to be spare
    var order = best.added.slice().sort(function (a, b) { return room1(a) - room1(b); }), trimmed = 0;
    function room1(s) { return Math.min.apply(null, best.stops.filter(function (x) { return x.d !== s.d; }).map(function (x) { return Math.abs(x.d - s.d); }).concat(s.d, route.line.length - s.d)); }
    for (var i = 0; i < order.length; i++) {
      var less = best.added.filter(function (s) { return s !== order[i]; }), t = await ask(less); if (!t) break;
      if (t.cmp.ok) { best = t; trimmed++; }
    }
    return { ok: true, last: best, rounds: rounds, trimmed: trimmed, needs: best.stops.length };
  }

  function longer(route, google) { return Math.max(route.miles, google ? google.miles : 0, google ? measure(google.pts).length / MI : 0) + route.accessMi; }

  // ---------- tolls ----------
  function drive() { return root.TruckDrive || (typeof require === 'function' ? require('./truckdrive.js') : null); }
  /** Minutes for a route from its roads, or the router's own when they couldn't be read. */
  function timed(io, r, opt) {
    var states = {}, D = drive(), t = D && r.pieces ? D.time(r.pieces, { topMph: opt.topMph, truckLimit: io.truckLimit, stateAt: io.stateAt ? function (d) { var k = Math.floor(d / 5000); if (!(k in states)) { var p = at(r.line, k * 5000 + 2500); states[k] = io.stateAt(p[0], p[1]); } return states[k]; } : null }) : null;
    r.time = t; if (t) r.minutes = t.minutes; return r;
  }
  function low() { return root.LowBridges || (typeof require === 'function' ? require('./lowbridges.js') : null); }
  function weights() { return root.BridgeWeights || (typeof require === 'function' ? require('./bridgeweights.js') : null); }
  function closed() { return root.ClosedBridges || (typeof require === 'function' ? require('./closedbridges.js') : null); }
  function rail() { return root.RailBridges || (typeof require === 'function' ? require('./railbridges.js') : null); }
  function lengths() { return root.LengthLimits || (typeof require === 'function' ? require('./lengthlimits.js') : null); }
  /** A bridge (or a road with a limit) from any of the lists, in words. */
  function live() { return root.RoadClosures || (typeof require === 'function' ? require('./roadclosures.js') : null); }
  function bridgeLabel(b) { return b.long ? lengths().label(b) : b.live ? live().label(b) : b.shut ? closed().label(b) : b.weight ? weights().label(b) : b.kind ? rail().label(b) : low().label(b); }
  /**
   * Railroad bridges on a line, sorted by what has to happen: low (keep off), unknown (keep off if there is another way),
   * near (can't tell, or only roughly placed), interstate (allowed though the height isn't known). When the roads
   * couldn't be read nothing is certain, so all of them are only near, and the route counts as not checked.
   */
  function rails(db, line, pieces, needCm) {
    var x = rail().check(db, line, pieces, needCm), out = { checked: !!pieces, low: [], unknown: [], near: x.unsure, interstate: x.allowed };
    if (!pieces) out.near = x.avoid.concat(x.unsure); else x.avoid.forEach(function (h) { out[h.why === 'low' ? 'low' : 'unknown'].push(h); }); return out;
  }
  function only(hits) { var m = new Map(); (hits || []).forEach(function (h) { if (!m.has(h.bridge.id)) m.set(h.bridge.id, h.bridge); }); return m; }
  function rules() { return root.AutoTrip || (typeof require === 'function' ? require('./autotrip.js') : null); }
  /** pref: {priority:'time'|'cost', policy: the vehicle's tollPreference, avoid: the trip's own "avoid tolls" (used when
   *  planning for cost)}, as the app has them. */
  function tollsAllowed(pref) { pref = pref || {}; return pref.priority === 'time' ? !!(pref.policy && pref.policy.allowPaid) : !pref.avoid; }
  function priced(io, route) {
    if (!route.hasToll) return { has: false, cost: 0 };
    var t = null; try { t = io.tollCost && io.tollCost(route); } catch (e) { t = null; }
    if (t && t.vehicle === 'truck' && Number.isFinite(t.cost) && t.cost >= 0) return { has: true, cost: t.cost };
    return { has: true, cost: null, carPriceIgnored: !!(t && Number.isFinite(t.cost)) };
  }
  /** The truck routes worth trying, best first. */
  async function truckRoutes(S, io, stops, R, pref, opt, prior) {
    var allowed = tollsAllowed(pref), jobs = allowed ? [{}, { tollFree: true }] : [{ tollFree: true }], got = [], error = null, any = false;
    for (var i = 0; i < jobs.length; i++) {
      if (jobs[i].tollFree && i && got.length && got.every(function (r) { return !r.hasToll; })) continue;   // no toll to avoid
      var j = await S.route(request(stops, R.options, Object.assign({ alternates: opt.alternates, heights: true }, jobs[i])));
      if (!j.trip) { error = j.error || 'no route'; continue; }
      parse(j, stops).forEach(function (r, k) { any = true; if (jobs[i].tollFree && r.hasToll) return; r.alternate = k > 0; got.push(r); });
    }
    if (!got.length) {
      // open at another hour? Then say that, not that there is no road
      if (!any && S.local) { var other = await S.route(request(stops, R.options, allowed ? {} : { tollFree: true }), true); if (other.trip) throw new Stop('closed-now', { detail: S.local }); }
      if (allowed) throw new Stop('no-truck-route', { detail: error });
      var paid = await S.route(request(stops, R.options, {})); throw new Stop(paid.trip ? 'no-toll-free' : 'no-truck-route', { detail: error, any: any });
    }
    var uniq = []; got.forEach(function (r) {
      var twin = uniq.find(function (u) { return u.hasToll === r.hasToll && Math.abs(u.miles - r.miles) < 0.05 && compare(u.pts, r.pts, opt).ok; });
      if (twin) twin.alternate = twin.alternate && r.alternate; else uniq.push(r);      // an alternate of one answer can be the best of the other
    });
    var A = rules(), refused = null, unknown = false;
    function judge(r) {
      r.tolls = priced(io, r);
      if (r.tolls.cost == null) unknown = true;
      var c = allowed ? A.checkTolls(pref.policy, (prior || []).concat([r.tolls]), pref.priority) : { ok: !r.hasToll };
      r.allowed = c.ok; if (!c.ok) refused = c;
      r.score = { minutes: r.minutes, cost: r.tolls.cost == null ? NaN : r.tolls.cost + (Number.isFinite(pref && pref.fuelPerMile) ? pref.fuelPerMile * r.miles : 0), buffer: 0 };
      return r;
    }
    // two to choose between: by the time posted limits give, not the router's
    var main = uniq.filter(function (r) { return !r.alternate; }); if (main.length > 1) for (i = 0; i < Math.min(2, main.length); i++) { main[i].pieces = await S.trace(main[i], R.options); timed(io, main[i], opt); }
    uniq.forEach(judge);
    var ok = uniq.filter(function (r) { return r.allowed; });
    if (!ok.length) throw new Stop('toll-limit', { detail: refused && refused.reason, unknown: !!(refused && refused.unknown) });
    var prio = pref && pref.priority === 'time' ? 'time' : 'cost';
    ok.sort(function (a, b) { return A.better(a.score, b.score, prio) ? -1 : A.better(b.score, a.score, prio) ? 1 : 0; });
    // alternates are for when the best one can't be rebuilt; the router's own first answers come before them
    return { list: ok.filter(function (r) { return !r.alternate; }).concat(ok.filter(function (r) { return r.alternate; })), tollPriceUnknown: unknown, refused: refused,
      /** The same trip again, without the given spots' roads. */
      without: async function (spots, tollFree, info) {      // info.known: the route already in hand that is the answer again
        var j = await S.route(request(stops, R.options, { tollFree: tollFree, exclude: spots, heights: true })), r = parse(j, stops)[0];
        if (!r || tollFree && r.hasToll || !judge(r).allowed) return null; var twin = uniq.find(function (u) { return compare(u.pts, r.pts, opt).ok; }); 
        // the other half of a split street is as good as the same route, but not the same road: with info.halves it's one more to look at
        if (twin && !(info && info.halves && !uniq.some(function (u) { return u.pts.length === r.pts.length && u.pts.every(function (p, k) { return hav(p, r.pts[k]) < 2; }); }))) { if (info) info.known = twin; return null; }
        r.alternate = true; uniq.push(r); return r;
      } };
  }

  /**
   * One route's roads, drive time and listed low bridges, for both the Route step and the fuel legs. c: {S, io, R, opt, B,
   * needCm, noTolls, met, spared, dodges, budget}, for weight limits {W, heavyMet}, for bridges listed as closed {C, shutMet}, for length limits {LL, longMet, longNone, longQuick, longDodges, longSettled} and for railroad bridges {RB, railMet, stuck, held, railDodges, settled}.
   * -> {skip, low, rail, added}: skip when it goes under a lower one, or when a way around was put next in routes.list (added
   * more entries).
   */
  async function inspect(c, routes, i) {
    var S = c.S, r = routes.list[i], tollFree = c.noTolls || !r.hasToll;
    if (!r.pieces) r.pieces = await S.trace(r, c.R.options);
    if (r.pieces && !r.guided && (r.straightened = await steady(S, r, r.pieces, c.R.options, tollFree, c.opt))) r.pieces = await S.trace(r, c.R.options);
    timed(c.io, r, c.opt); r.low = c.B ? low().check(c.B, r.line, r.pieces, c.needCm) : null; r.rail = c.RB ? rails(c.RB, r.line, r.pieces, c.needCm) : null; r.load = c.W ? weights().check(c.W, r.line, r.pieces, c.R.load) : null; r.shut = c.C ? closed().check(c.C, r.line, r.pieces) : null;
    r.live = c.L ? await c.L.look(r.line, r.pieces, Object.assign({ minutes: r.minutes }, c.clock), c.R.sizes) : null;      // published road closures, on their own terms (roadclosures.js); shares offClosed
    r.long = c.LL ? lengths().check(c.LL, r.line, r.pieces, c.R.long) : null;
    var under = (r.low ? r.low.under : []).concat(r.load ? r.load.over : []).map(function (h) { return { h: h, pts: [at(r.line, h.d - 20), at(r.line, h.d + 20)] }; }).concat((r.rail ? r.rail.low : []).map(function (h) { return { h: h, pts: rail().spots(r.line, h, at) }; }));
    if (under.length) {      // off the lower road, 20 m either side of the bridge: at the bridge itself the router may take the road on top
      var fresh = 0, n = 0; under.forEach(function (u) { (u.h.bridge.weight ? c.heavyMet : u.h.bridge.kind ? c.railMet : c.met).set(u.h.bridge.id, u.h.bridge); u.pts.forEach(function (p) { if (!S.avoid.some(function (q) { return hav(p, q) < 5; })) { S.avoid.push(p); fresh++; } }); });
      if (fresh && c.dodges < c.opt.bridgeRounds) { c.dodges++; var round = await again(routes, tollFree, { halves: true }); if (!round && S.soft.length) { S.soft = []; round = await again(routes, tollFree, { halves: true }); }      // the too-low ones matter more: without them alone, then
        if (round) { round.alternate = r.alternate; routes.list.splice(i + 1, 0, round); n = 1; } }
      return { skip: true, low: under.map(function (u) { return u.h.bridge; }), added: n };
    }
    var off = await offRail(c, routes, i, tollFree) || await offClosed(c, routes, i, tollFree) || await offLength(c, routes, i, tollFree); if (off) return off;
    // probably under one, though the list names another road: go around if that costs little, else say so
    // (on a planned road only near the fuel stops: the rest was settled, and shown, on the Route step)
    var maybe = r.low && !r.spared ? r.low.unsure.filter(function (h) { return h.likely && !(r.guided && h.d >= r.guided.from && h.d <= r.guided.to); }) : [];
    if (maybe.length && c.dodges < c.opt.bridgeRounds) {
      c.dodges++; r.spared = true; var had = S.avoid.length; maybe.forEach(function (h) { S.avoid.push(at(r.line, h.d - 20), at(r.line, h.d + 20)); });
      var way = await again(routes, tollFree), base = r.first || r.miles;
      if (way && way.miles + way.accessMi <= Math.min(c.budget, base + Math.max(c.opt.likelyMi, base * 0.05))) { way.alternate = r.alternate; way.first = base; way.instead = r; maybe.forEach(function (h) { c.spared.push(h.bridge); }); routes.list.splice(i + 1, 0, way, r); return { skip: true, low: null, added: 2 }; }
      S.avoid.splice(had, S.avoid.length - had);
    }
    return { skip: false };
  }
  /** Ask again with everything found so far left out. No road at all is an answer here; a router that doesn't answer isn't. */
  async function again(routes, tollFree, info) { try { return await routes.without([], tollFree, info); } catch (e) { if (!(e instanceof Stop) || /unavailable|cancelled/.test(e.status)) throw e; return null; } }
  /**
   * The owner's rule for railroad bridges whose height isn't known: another way, however long, as long as there is one.
   * All of a route's are left out at once. When that leaves no way, one at a time, so only those that really can't be avoided stay (c.stuck).
   * -> null to go on with this route, with the ones on it in r.rail.unknown; or {skip, added}, a way around being next.
   */
  async function offRail(c, routes, i, tollFree) {
    var S = c.S, r = routes.list[i], todo = []; if (!r.rail || r.held) return null;
    r.rail.unknown.forEach(function (h) {
      if (c.stuck.has(h.bridge.id) || c.settled && r.guided && h.d >= r.guided.from && h.d <= r.guided.to) return;
      var had = S.soft.concat(todo).filter(function (x) { return x.id === h.bridge.id; }), pts = rail().spots(r.line, h, at).filter(function (p) { return !had.some(function (x) { return x.pts.some(function (q) { return hav(p, q) < 5; }); }); });
      if (pts.length) todo.push({ id: h.bridge.id, bridge: h.bridge, pts: pts }); else c.stuck.add(h.bridge.id);      // left out already, and still under it
    });
    todo.forEach(function (x) { if (c.stuck.has(x.id)) x.gone = true; }); todo = todo.filter(function (x) { return !x.gone; }); if (!todo.length) return fewest();
    /** Nothing without one, then: the route seen so far with the fewest. A detour can end up under more than it set out to avoid. */
    function fewest() {
      if (!r.rail.unknown.length) return null; var best = null; c.held.forEach(function (x) { if (!x.held && !x.shutHeld && railCount(x) < railCount(best || r)) best = x; }); if (!best) return null;
      c.held.splice(c.held.indexOf(best), 1, r); r.held = best.held = true; routes.list.splice(i + 1, 0, best); return { skip: true, rail: true, low: null, added: 1 };
    }
    var base = S.soft, way = null, info = null;
    function fine(x) { return !!x && x.miles + x.accessMi <= c.budget && Math.max(x.endGapFt, x.startGapFt) <= c.opt.maxGapFt; }
    async function without(list) {
      if (c.railDodges >= c.opt.railRounds) return false; c.railDodges++; S.soft = base.concat(list); info = {}; way = await again(routes, tollFree, info);
      if (!fine(way)) way = null; return !!way || info.known !== r && fine(info.known) && !info.known.longHeld;
    }
    var use = todo, found = await without(todo);
    if (!found) {
      var last = null; use = []; if (todo.length > 1) for (var k = 0; k < todo.length; k++) if (await without(use.concat(todo[k]))) { use.push(todo[k]); last = { way: way }; } else if (c.railDodges >= c.opt.railRounds) break;
      todo.forEach(function (x) { if (use.indexOf(x) < 0) c.stuck.add(x.id); }); found = !!last; way = last && last.way;
    }
    S.soft = base.concat(use); if (!found) return fewest();
    use.forEach(function (x) { c.railMet.set(x.id, x.bridge); });
    if (!way) { c.held.push(r); return { skip: true, rail: true, low: null, added: 0 }; }      // the way around is one we have: this one only if none of them works out
    way.alternate = r.alternate; routes.list.splice(i + 1, 0, way); c.held.push(r); return { skip: true, rail: true, low: null, added: 1 };
  }
  /**
   * Off the bridges listed as closed. One that a second source calls closed too: another way, however long; this route is then
   * kept only for when none works out. The others: another way when it costs little, with this one as the next choice. No way
   * around: the route stays, with a warning, because a bridge can have reopened since the list was made.
   */
  async function offClosed(c, routes, i, tollFree) {
    var S = c.S, r = routes.list[i], known = null; if (!r.shut && !r.live || r.shutDone) return null;
    var on = (r.shut ? r.shut.on : []).concat(r.live ? r.live.on : []).filter(function (h) { return h.avoid && (h.sure || !(r.guided && h.d >= r.guided.from && h.d <= r.guided.to)); }), sure = on.filter(function (h) { return h.sure; }); if (!on.length || c.dodges >= c.opt.bridgeRounds) return null;
    r.shutDone = true; var base = r.first || r.miles, had = S.avoid.length;
    async function around(list, most) {
      c.dodges++; list.forEach(function (h) { S.avoid.push.apply(S.avoid, h.pts || [at(r.line, h.d - 20), at(r.line, h.d + 20)]); }); var info = {}, w = await again(routes, tollFree, info); known = null;
      function fine(x) { return !!x && x !== r && x.miles + x.accessMi <= Math.min(c.budget, most) && Math.max(x.endGapFt, x.startGapFt) <= c.opt.maxGapFt; }
      if (fine(w)) return w; if (fine(info.known) && !info.known.longHeld) return known = info.known;      // the way around is one we have
      S.avoid.splice(had, S.avoid.length - had); return null;
    }
    var way = await around(on, sure.length === on.length ? Infinity : base + Math.max(c.opt.likelyMi, base * 0.05)), off = on;
    if (!way && sure.length && sure.length < on.length && c.dodges < c.opt.bridgeRounds) { off = sure; way = await around(sure, Infinity); }
    if (!way) return null; if (!known) way.alternate = r.alternate; off.forEach(function (h) { c.shutMet.set(h.bridge.id, h.bridge); });
    if (known) {      // its turn comes, or has been: this one after it, or only if nothing else works out
      if (sure.length) { r.shutHeld = true; c.held.push(r); return { skip: true, closed: true, low: null, added: 0 }; }
      var k = routes.list.indexOf(known); if (k < i) return null; routes.list.splice(k + 1, 0, r); return { skip: true, low: null, added: 1 };
    }
    if (sure.length) { r.shutHeld = true; c.held.push(r); routes.list.splice(i + 1, 0, way); return { skip: true, closed: true, low: null, added: 1 }; }
    way.first = base; routes.list.splice(i + 1, 0, way, r); return { skip: true, low: null, added: 2 };
  }
  /**
   * Off the roads the rig is too long for (docs/TURNING_ROOM.md).
   * - What a state forbids: a way without any such road, however far. Each new way's own limited roads, and its roads on no list
   *   (a county road isn't known to be open to a long truck), are left out too and the router is asked again, up to lengthRounds times.
   * - No such way: a road with a limit the rig can't get round (h.hard) is still stayed off, however far. Otherwise a way with fewer
   *   miles over a limit counts only when it costs little; else the route stays, with a warning.
   * - What a state only advises against: another way when that costs little.
   */
  function overLimit(r, hard) { return r.long ? r.long.on.reduce(function (n, h) { return n + (h.sure && h.avoid && (!hard || h.hard) ? h.to - h.from : 0); }, 0) : 0; }
  /** The same stretch on two routes? One listed road can have several, far apart. */
  function stretch(a, b) { return a.bridge.id === b.bridge.id && hav([a.bridge.lat, a.bridge.lng], [b.bridge.lat, b.bridge.lng]) < (a.to - a.from + b.to - b.from) / 2 + 200; }
  /** Highways their state's list leaves out, away from the ends; motorways and trunk roads aside: not known to be open either. */
  function unchecked(r) { return (r.long ? r.long.unchecked : []).filter(function (x) { return !x.fast && x.to > 3 * MI && x.from < r.line.length - 3 * MI; }); }
  function uncheckedM(r) { return unchecked(r).reduce(function (n, x) { return n + x.to - x.from; }, 0); }
  /** The held route to fall back on: the first one, or one with fewer miles over a limit. */
  function takeBack(c) { var least = 0; c.held.forEach(function (x, k) { if (overLimit(x) < overLimit(c.held[least])) least = k; }); return c.held.splice(least, 1)[0]; }
  function unlistedM(c, r) { return lengths().unlisted(r.line, r.pieces, c.LL).reduce(function (n, x) { return n + x.to - x.from; }, 0); }
  async function offLength(c, routes, i, tollFree) {
    var S = c.S, r = routes.list[i]; if (!r.long || r.longDone || r.held) return null; r.longDone = true;
    var settled = new Set(), counts = function (h) { return h.avoid && !settled.has(h.bridge.id); }, had = S.avoid.slice(), base = r.first || r.miles, little = base + Math.max(c.opt.likelyMi, base * 0.05), seen = [];
    if (c.longSettled && r.guided) r.long.on.forEach(function (h) { if (h.d >= r.guided.from && h.d <= r.guided.to) settled.add(h.bridge.id); });
    var on = r.long.on.filter(counts), sure = on.filter(function (h) { return h.sure; }); if (sure.length && c.longOwn == null) { c.longOwn = unlistedM(c, r); c.longGap = uncheckedM(r); }
    var own = c.longOwn == null ? unlistedM(c, r) : c.longOwn, back0 = !sure.length && c.longOwn != null && unlistedM(c, r) - own > LOCAL_MORE;      // back0: a way around for another reason (a bridge) that went over county roads
    if (!on.length && !back0) return null;
    function meters(x, hard) { return x.long ? x.long.on.reduce(function (n, h) { return n + (h.sure && counts(h) && (!hard || h.hard) ? h.to - h.from : 0); }, 0) : 0; }
    function back(list) { S.avoid.splice(0, S.avoid.length); S.avoid.push.apply(S.avoid, list); }
    /** Spots on a stretch to leave out, other ones each round, so a street beside the road doesn't get the same route through twice. */
    function spots(x, from, to, round) { var n = to - from < 8000 ? 1 : to - from < 25000 ? 2 : 3, o = []; /* few: the router takes 50 in all */ for (var k = 0; k < n; k++) o.push(at(x.line, from + (to - from) * (k + (0.5 + round * 0.382) % 1) / n)); return o; }
    /** Ways without the roads `pick` names, each found one's own included. -> the first that has none left, and no more roads on no list than this one. */
    async function search(pick, most, tries) {
      var x = r, second = null; back(had);      // second: no limit known on it, but it takes a highway that couldn't be checked
      for (var round = 0; c.longDodges < c.opt.lengthRounds && round < (tries || Infinity); round++) {
        var fresh = 0, out = [], parts = []; x.long.on.filter(function (h) { return counts(h) && pick(h) && h.pts.length; }).forEach(function (h) { var a = Math.max(h.from, MI), b = Math.min(h.to, x.line.length - MI), l = parts[parts.length - 1]; if (b > a) { if (l && a < l[1] + 200) l[1] = Math.max(l[1], b); else parts.push([a, b]); } });
        parts.forEach(function (p) { out = out.concat(spots(x, p[0], p[1], round)); });
        if (unlistedM(c, x) - own > LOCAL_MORE) lengths().unlisted(x.line, x.pieces, c.LL).forEach(function (u) { if (u.to - u.from > 400) out = out.concat(spots(x, u.from, u.to, round)); });
        if (x !== r && uncheckedM(x) - (c.longGap || 0) > LOCAL_MORE) { var far = []; unchecked(x).forEach(function (u) { var l = far[far.length - 1]; if (l && u.from - l[1] < 2000) l[1] = u.to; else far.push([u.from, u.to]); }); far.forEach(function (u) { if (u[1] - u[0] > 400) out = out.concat(spots(x, u[0], u[1], round)); }); }
        out.forEach(function (p) { if (!S.avoid.some(function (q) { return hav(p, q) < 5; })) { S.avoid.push(p); fresh++; } }); if (!fresh || S.avoid.length > c.opt.maxExclude) break;
        c.longDodges++; var info = { halves: true }, w = await again(routes, tollFree, info); x = w || info.known;
        if (!x || x === r || x.miles + x.accessMi > Math.min(c.budget, most) || Math.max(x.endGapFt, x.startGapFt) > c.opt.maxGapFt) break;
        if (!x.pieces) x.pieces = await S.trace(x, c.R.options); if (!x.pieces) break; if (!x.long) x.long = lengths().check(c.LL, x.line, x.pieces, c.R.long);
        timed(c.io, x, c.opt); var open = unlistedM(c, x) - own <= LOCAL_MORE; if (open) seen.push({ x: x, avoid: S.avoid.slice() });
        if (open && !x.long.on.some(function (h) { return counts(h) && pick(h); })) { if (uncheckedM(x) - (c.longGap || 0) <= LOCAL_MORE) return seen[seen.length - 1]; second = second || seen[seen.length - 1]; }
      }
      back(had); return second;
    }
    /** No way around for this one. Was one held before that is a better choice, by the same rule (fewest miles over a limit, and not much further than the shortest)? */
    function least() {
      var l = (c.out || []).length ? [] : c.held.filter(function (x) { return x.longHeld && !x.held && overLimit(x, true) <= overLimit(r, true); }); if (!l.length) return null;
      var short = Math.min.apply(null, l.concat(r).map(function (x) { return x.miles; })), most = short + Math.max(c.opt.likelyMi, short * 0.05), best = null; [r].concat(l).forEach(function (x) { if (x.miles <= most && (!best || overLimit(x) < overLimit(best) - LESS)) best = x; });
      if (best === r) return null; c.held.splice(c.held.indexOf(best), 1, r); r.longHeld = best.held = true; routes.list.splice(i + 1, 0, best); return { skip: true, long: true, low: null, added: 1 };
    }
    var got = null, legal = function (h) { return h.sure; };
    if (sure.length || back0) {
      if ((c.out || []).some(function (o) { return !overLimit(o); })) { hold(); return { skip: true, long: true, low: null, added: 0 }; }      // a legal one is on the list already
      if (sure.some(function (h) { return h.home; })) c.longNone = true;      // a stop inside a city closed to the rig: nothing to look for
      if (!c.longNone) { got = await search(legal, Infinity); if (!got && !back0) c.longNone = true; }
      if (!got && meters(r, true)) { c.longDodges = Math.min(c.longDodges, c.opt.lengthRounds >> 1); got = await search(function (h) { return h.sure && h.hard; }, Infinity); }
      // part of the way, only for a little: one road at a time, the longest first, because without all of them there is no way at all
      if (!got && !back0 && !c.longPart) { c.longPart = true; c.longDodges = Math.min(c.longDodges, c.opt.lengthRounds >> 1); var gone = [], by = sure.slice().sort(function (a, b) { return b.to - b.from - a.to + a.from; });
        for (var k = 0; k < by.length && k < 4; k++) { gone.push(by[k]); if (!await search(function (h) { return gone.some(function (g) { return stretch(g, h); }); }, little, 2)) gone.pop(); } }
      if (!got && !back0) seen.forEach(function (y) { if (y.x.miles + y.x.accessMi <= little && meters(y.x) < meters(r) - LESS && meters(y.x, true) <= meters(r, true) && (!got || meters(y.x) < meters(got.x))) got = y; });
      if (!got) { if (!back0) return least(); hold(); return { skip: true, long: true, low: null, added: 0 }; } got.x.longDone = true;
    } else { got = await search(function (h) { return true; }, little); if (!got) return null; }
    back(got.avoid); var way = got.x; on.filter(function (h) { return !way.long.on.some(function (q) { return stretch(q, h); }); }).forEach(function (h) { c.longMet.set(h.bridge.id, h.bridge); });
    var at0 = routes.list.indexOf(way); if (at0 < 0) { way.alternate = r.alternate; way.first = base; }
    function hold() { r.longHeld = true; c.held.push(r); if (sure.length && (!c.longQuick || r.minutes < c.longQuick.minutes && r.miles < c.longQuick.miles)) c.longQuick = r; }
    if (sure.length || back0) { hold(); if (at0 < 0) routes.list.splice(i + 1, 0, way); else if (at0 < i && !way.held && (c.out || []).indexOf(way) < 0) { routes.list.splice(i + 1, 0, way); at0 = -1; } return { skip: true, long: true, low: null, added: at0 < 0 ? 1 : 0 }; }
    if (at0 >= 0) { if (at0 < i) return null; routes.list.splice(at0 + 1, 0, r); return { skip: true, low: null, added: 1 }; }
    routes.list.splice(i + 1, 0, way, r); return { skip: true, low: null, added: 2 };
  }
  /** Why a route is longer than the road the rig is too long for: {miles, minutes} more, whether it is legal all along, and what it goes around. Null when it isn't. */
  function detour(c, r) {
    var q = c.longQuick; if (!q || q === r || !r.long || overLimit(r) >= overLimit(q) || r.miles - q.miles < 1) return null;
    return { miles: Math.round((r.miles - q.miles) * 10) / 10, minutes: Math.max(0, Math.round(r.minutes - q.minutes)), legal: !overLimit(r), why: lengths().told(q.long.on.filter(function (h) { return h.sure && h.avoid && !r.long.on.some(function (x) { return stretch(x, h); }); })) };
  }
  /** State highways missing from their state's list, once each. */
  function gaps(all) { var m = new Map(); all.forEach(function (x) { (x.gaps || []).forEach(function (g) { var o = m.get(g.road); if (!o) m.set(g.road, Object.assign({}, g)); else o.mi = Math.round((o.mi + g.mi) * 10) / 10; }); }); return Array.from(m.values()); }
  /** What to tell about length limits on lines that were looked at: [r.long or null]. */
  function longSaid(c, all) {
    if (!c.LL) return null; all = all.filter(Boolean); var on = lengths().told([].concat.apply([], all.map(function (x) { return x.on; })));
    return { checked: all.length > 0 && all.every(function (x) { return x.checked; }), date: c.LL.date, on: on, none: !!c.longNone && all.some(function (x) { return x.on.some(function (h) { return h.sure && h.avoid; }); }), gaps: gaps(all), detour: null, avoided: lengths().told(Array.from(c.longMet.values()).map(function (b) { return { bridge: b }; })).filter(function (b) { return !on.some(function (x) { return lengths().key(x) === lengths().key(b); }); }) };
  }
  /** What to tell about bridges listed as closed on lines that were looked at: [r.shut or null]. */
  function shutSaid(c, all) {
    if (!c.C) return null; all = all.filter(Boolean); var on = only([].concat.apply([], all.map(function (x) { return x.on; })));
    return { checked: all.length > 0 && all.every(function (x) { return x.checked; }), date: c.C.date, on: Array.from(on.values()), avoided: Array.from(c.shutMet.values()).filter(function (b) { return !b.live && !on.has(b.id); }) };
  }
  /** The same for published road closures: [r.live or null]. */
  function liveSaid(c, all) {
    if (!c.L) return null; all = all.filter(Boolean); var on = only([].concat.apply([], all.map(function (x) { return x.on; }))), lim = only([].concat.apply([], all.map(function (x) { return x.limits; })));
    return { checked: all.length > 0 && all.every(function (x) { return x.checked; }), at: all.length ? Math.min.apply(null, all.map(function (x) { return x.at; })) : null, states: live().join(all.map(function (x) { return x.states; })), on: Array.from(on.values()), limits: Array.from(lim.values()), avoided: Array.from(c.shutMet.values()).filter(function (b) { return b.live && !on.has(b.id); }) };
  }
  function railCount(r) { return only(r.rail && r.rail.unknown).size; }
  /** What to tell about railroad bridges on lines that were looked at: [r.rail or null]. */
  function railSaid(c, all) {
    var on = only([].concat.apply([], all.map(function (x) { return x ? x.unknown : []; }))), close = only([].concat.apply([], all.map(function (x) { return x ? x.near : []; }))); on.forEach(function (b, k) { close.delete(k); });
    return { checked: !!c.RB && all.every(function (x) { return x && x.checked; }), date: c.RB ? c.RB.date : null, unknown: Array.from(on.values()), near: Array.from(close.values()), interstate: only([].concat.apply([], all.map(function (x) { return x ? x.interstate : []; }))).size,
      avoided: Array.from(c.railMet.values()).filter(function (b) { return !on.has(b.id); }), crowded: c.S.railCrowded, partial: !!c.RB && c.needCm > c.RB.maxCm };
  }
  /** What to tell about weight limits on lines that were looked at: [r.load or null]. */
  function loadSaid(c, all) {
    if (!c.W) return null; all = all.filter(Boolean); function list(k) { return Array.from(only([].concat.apply([], all.map(function (x) { return x[k]; }))).values()); }
    return { checked: all.length > 0 && all.every(function (x) { return x.checked; }), date: c.W.date, likely: list('likely'), maybe: list('maybe'), avoided: Array.from(c.heavyMet.values()), crowded: c.S.crowded };
  }
  function kept(c, r) { return c.spared.filter(function (x) { return !r.low || !r.low.unsure.some(function (h) { return h.bridge.id === x.id; }); }); }

  // ---------- the Route step: truck roads between two of the trip's own stops ----------
  /**
   * req: {stops:[from, to], rig, tolls, priorTolls, options, most, local (only to get around a ban at that hour)}.
   * -> {ok:true, routes:[best first]} or {ok:false, status}. Nothing is asked of Google.
   */
  async function tripRoads(req, io) {      // req.clock: when it starts, for road closures ({at: ms or null, slackMin, rests}, roadclosures.js)
    var opt = Object.assign({}, DEFAULTS, req.options || {}), R = rig(req.rig), S = session(io, opt, req.local), pref = req.tolls || {}, most = req.most || 3, out = [], blocked = null, away = null;
    function fail(status, extra) { return Object.assign({ ok: false, status: status, rig: R, requests: S.count }, extra || {}); }
    if (!R.ok) return fail('missing-height', { missing: R.missing });
    var c = { S: S, io: io, R: R, opt: opt, W: io.weights || null, heavyMet: new Map(), C: io.closed || null, L: io.live || null, LL: io.lengths || null, longMet: new Map(), longNone: false, longPart: false, longOwn: null, longQuick: null, longDodges: 0, longSettled: false, clock: req.clock || { at: null }, shutMet: new Map(), B: io.bridges || null, needCm: (R.heightIn + opt.bridgeMarginIn) * 2.54, noTolls: !tollsAllowed(pref), met: new Map(), spared: [], dodges: 0, budget: Infinity, RB: io.rail || null, railMet: new Map(), stuck: new Set(), held: [], railDodges: 0, settled: false }, warned = [];
    try {
      var routes = await truckRoutes(S, io, req.stops, R, pref, opt, req.priorTolls); c.out = out;
      for (var i = 0; out.length < most; i++) {
        if (i >= routes.list.length) { if (out.length || warned.length || !c.held.length) break; var back = takeBack(c); back.held = true; routes.list.push(back); }
        var r = routes.list[i], gap = Math.max(r.endGapFt, r.startGapFt); if (gap > opt.maxGapFt) { away = Math.min(away || Infinity, gap); continue; }
        var look = await inspect(c, routes, i); if (look.low) blocked = look.low; if (look.skip) continue;
        if (out.some(function (o) { return compare(o.pts, r.pts, opt).ok; })) continue;
        r.around = kept(c, r); if (!r.rail || !r.rail.unknown.length) out.push(r); else if (!warned.some(function (o) { return compare(o.pts, r.pts, opt).ok; })) warned.push(r);
      }
      // one under a railroad bridge of unknown height is shown only when there is no other: those with the fewest
      if (!out.length && warned.length) { var few = Math.min.apply(null, warned.map(railCount)); out = warned.filter(function (r) { return railCount(r) === few; }).slice(0, most); }
      if (out.some(function (r) { return !overLimit(r); })) out = out.filter(function (r) { return !overLimit(r); });      // owner, 2027-01-01: legal routes only, no shorter way over a limit as a choice
      out = mainFirst(out, pref.priority === 'time', opt.backRoadMin);
      out.forEach(function (r) { r.railSaid = railSaid(c, [r.rail]); r.loadSaid = loadSaid(c, [r.load]); r.shutSaid = shutSaid(c, [r.shut]); r.liveSaid = liveSaid(c, [r.live]); r.longSaid = longSaid(c, [r.long]); if (r.longSaid) r.longSaid.detour = detour(c, r); });
      if (!out.length) return blocked ? fail('low-bridge', { bridges: blocked }) : away != null ? fail('ends-away', { gapFt: away }) : fail('no-truck-route');
      return { ok: true, routes: out, rig: R, requests: S.count, tollPriceUnknown: routes.tollPriceUnknown, bans: S.bans, bridges: c.B ? { date: c.B.date, marginIn: opt.bridgeMarginIn, avoided: Array.from(c.met.values()), crowded: S.crowded, partial: c.needCm > c.B.maxCm } : null };
    } catch (e) { if (e instanceof Stop) return fail(e.status, { detail: e.detail, code: e.code || null, unknown: !!e.unknown }); throw e; }
  }
  function toll(r) { return r.tolls && r.tolls.cost != null ? r.tolls.cost : r.hasToll ? Infinity : 0; }
  function doubts(r) { return (r.low ? r.low.unsure.filter(function (h) { return h.likely; }).length : 0) + (r.load ? r.load.likely.length : 0) + (r.rail ? r.rail.unknown.length : 0) + (r.shut ? r.shut.on.length : 0) + (r.live ? r.live.on.length : 0) + (r.long ? r.long.on.filter(function (h) { return h.bridge.no; }).length : 0); }
  /**
   * The router can put a route first that takes far longer by the posted limits (Las Vegas to Phoenix by way of I-10: 53
   * miles and 43 minutes more). One that is clearly quicker, by 5 minutes and 3%, goes first, unless its tolls are higher
   * or unknown and time isn't what matters most. Never one with more bridges that probably don't fit: the safer one was put
   * first on purpose.
   */
  function quickFirst(list, timeFirst) {
    var best = list[0]; list.forEach(function (r) { if (doubts(r) <= doubts(best) && best.minutes - r.minutes >= Math.max(5, best.minutes * 0.03) && (timeFirst || toll(r) <= toll(best))) best = r; });
    return best && best !== list[0] ? [best].concat(list.filter(function (r) { return r !== best; })) : list;
  }
  /**
   * Back roads: OpenStreetMap's tertiary and smaller roads, and any that aren't paved. Around Hopland Grade (CA 175) a 26
   * mile route with 19 miles of them saved 4 minutes over 49 miles of highway (owner, 2026-12-24: a rig should save about
   * 10 minutes for that). On 21 ordinary trips between cities the first route had 1.3 miles of them at most.
   * -> miles, or null when the roads couldn't be read.
   */
  var BACK = /^(tertiary|unclassified|residential|service_other)$/, BACK_MORE = 3, LOCAL_MORE = 3 * MI, LESS = 0.5 * MI;      // LOCAL_MORE: roads on no list a way around may add; LESS: fewer meters over a limit than this aren't worth going further
  function backMiles(r) { return r.pieces && r.pieces.length ? r.pieces.reduce(function (n, p) { return n + (p.unpaved || BACK.test(p.cls) && p.use !== 'ferry' ? p.to - p.from : 0); }, 0) / MI : null; }
  /** Minutes back roads have to save to go first: 0 = any, Infinity = never first. Anything odd: 10. */
  function backMin(v) { return v === 'never' || v === Infinity ? Infinity : v !== '' && v != null && +v >= 0 && +v <= 120 ? +v : 10; }
  /**
   * The routes in order. One with 3 more miles of back roads than another goes after it when it saves less than `save` minutes,
   * unless the other has more bridges that probably don't fit, or higher tolls while time isn't what matters most.
   * r.back = {mi, over}: over marks those, so the planner doesn't take them by itself either.
   */
  function mainFirst(list, timeFirst, save) {
    save = backMin(save); list.forEach(function (r) { r.back = { mi: backMiles(r), over: false }; });
    if (save > 0) list.forEach(function (r) { r.back.over = r.back.mi != null && list.some(function (m) { return m.back.mi != null && r.back.mi - m.back.mi >= BACK_MORE && m.minutes - r.minutes < save && doubts(m) <= doubts(r) && (timeFirst || toll(m) <= toll(r)); }); });
    return quickFirst(list.filter(function (r) { return !r.back.over; }), timeFirst).concat(quickFirst(list.filter(function (r) { return r.back.over; }), timeFirst));
  }
  /** Points that hold a route's own roads: up to three, inside its longest plain pieces, in order. */
  function holds(r) {
    var p = (r.pieces || []).filter(function (x) { return !x.bad && !x.bridge && x.to - x.from > 400; }), out = [];
    [0.25, 0.5, 0.75].forEach(function (f) { var d = r.line.length * f, b = null; p.forEach(function (x) { var o = d < x.from ? x.from - d : d > x.to ? d - x.to : 0; if (!b || o < b.o) b = { o: o, d: Math.max(x.from + 150, Math.min(x.to - 150, d)) }; }); if (b && !out.some(function (q) { return Math.abs(q - b.d) < 500; })) out.push(b.d); });
    return out.sort(function (a, b) { return a - b; }).map(function (d) { return Object.assign(headed(r.line, d), { through: true }); });
  }
  function headed(line, d) { var p = at(line, d), q = at(line, Math.min(line.length, d + 30)), dy = q[0] - p[0], dx = (q[1] - p[1]) * Math.cos(p[0] * RAD); return { lat: p[0], lng: p[1], onRoad: true, heading: Math.round((Math.atan2(dx, dy) / RAD + 360) % 360) }; }
  /** Are these roads open to the rig at that hour? The same question with the time and, only if the answer isn't this route, without it. */
  async function openThen(S, r, from, to, R, tollFree, opt) {
    var stops = [from].concat(holds(r), [to]), body = request(stops, R.options, { tollFree: tollFree }), then = await S.route(body), a = parse(then, stops)[0];
    if (a && compare(r.pts, a.pts, opt).ok) return true;
    var any = parse(await S.route(body, true), stops)[0]; if (!any) return null;      // it won't route this road at any hour: nothing learned
    return !!a && compare(any.pts, a.pts, opt).ok;
  }
  /** req: {route:{pts}, stops, rig, tollFree, local, options} -> {open: true | false | null when it couldn't be told}. */
  async function hours(req, io) {
    var opt = Object.assign({}, DEFAULTS, req.options || {}), R = rig(req.rig), S = session(io, opt, req.local), r = { pts: req.route.pts, line: measure(req.route.pts) }; if (!R.ok || !req.local) return { open: null };
    try { r.pieces = await S.trace(r, R.options); return { open: await openThen(S, r, req.stops[0], req.stops[1], R, req.tollFree, opt), requests: S.count }; }
    catch (e) { if (e instanceof Stop) return { open: null, status: e.status, code: e.code || null, requests: S.count }; throw e; }
  }

  // ---------- a fuel leg ----------
  /**
   * req: {from, fuel:[the next fuel stop, then others that would do], via:[rests and other stops], rig, rangeMi (usable,
   * after the reserve), tolls, priorTolls, options, local: when it starts, for bans by time of day}. Returns {ok:true, links:[…]} or {ok:false, status, differs, …}. A
   * failed leg never carries a link.
   */
  async function planLeg(req, io) {
    var opt = Object.assign({}, DEFAULTS, req.options || {}), R = rig(req.rig), S = session(io, opt, req.local), tried = [], worst = null, fuels = (req.fuel || []).slice(0, opt.maxFuelStops), pref = req.tolls || {}, noTolls = !tollsAllowed(pref);
    function fail(status, extra) { return Object.assign({ ok: false, status: status, rig: R, tried: tried, requests: S.count, differs: [] }, extra || {}); }
    if (!R.ok) return fail('missing-height', { missing: R.missing });
    if (!fuels.length) return fail('no-fuel-stop');
    if (!(num(req.rangeMi) > 0)) return fail('range-missing');
    var W = io.weights || null, heavyMet = new Map(), C = io.closed || null, shutMet = new Map(), LL = io.lengths || null, longMet = new Map(), B = io.bridges || null, RB = io.rail || null, needCm = (R.heightIn + opt.bridgeMarginIn) * 2.54, blocked = null, met = new Map(), railMet = new Map();
    /** Does Google's own line go under one? Where it runs on the truck line the answer is the same; elsewhere (the way in
     *  or out of a stop, a road alongside) its own roads are looked up. */
    async function googleUnder(r, g) {
      var line = measure(g.pts), out = { under: [], unsure: [], rail: { checked: true, low: [], unknown: [], near: [], interstate: [] }, load: { checked: true, over: [], likely: [], maybe: [] } }, hits = B ? low().near(B, line, needCm) : [];
      for (var i = 0; i < hits.length; i++) for (var k = 0; k < hits[i].passes.length; k++) {
        var p = hits[i].passes[k], b = hits[i].bridge; if (p.off > 100 + Math.min(b.lenM / 2, 100)) continue;
        var q = at(line, p.d); if (along(r.line, { lat: q[0], lng: q[1] }).off <= (b.across ? 12 : 25)) continue;      // an old bridge can stand right beside the new one
        var a = Math.max(0, p.d - 400), part = measure(slice(line, a, Math.min(line.length, p.d + 400))), c = low().check(B, part, await S.snap(part.pts, R.options), needCm);
        ['under', 'unsure'].forEach(function (w) { c[w].forEach(function (x) { if (x.bridge.id === b.id) out[w].push(x); }); });
      }
      var loads = W ? weights().near(W, line, R.load) : [];
      for (i = 0; i < loads.length; i++) for (k = 0; k < loads[i].passes.length; k++) {      // the ones it drives across, where it isn't on the truck line
        var w = loads[i].passes[k], wb = loads[i].bridge; if (w.off > 40 + Math.min(wb.lenM / 2, 60)) continue; var wq = at(line, w.d); if (along(r.line, { lat: wq[0], lng: wq[1] }).off <= 12) continue;
        var near = measure(slice(line, Math.max(0, w.d - 400), Math.min(line.length, w.d + 400))), y = weights().check(W, near, await S.snap(near.pts, R.options), R.load); if (!y.checked) out.load.checked = false;
        ['over', 'likely', 'maybe'].forEach(function (v) { y[v].forEach(function (x) { if (x.bridge.id === wb.id) out.load[v].push(x); }); });
      }
      var tracks = RB ? rail().near(RB, line) : [], street = new Map();      // street: one look for each 600 m lengthwise beneath a line, not one for each of its spots
      for (i = 0; i < tracks.length; i++) {
        var t = tracks[i]; if (rail().verdict(t.bridge, needCm) === 'fits' || t.along > 35 && !t.bridge.approx) continue; var tb = t.bridge.stretch || t.bridge; if (t.bridge.stretch && street.has(tb.id) && t.d - street.get(tb.id) < 600) continue; var u = at(line, t.d); if (along(r.line, { lat: u[0], lng: u[1] }).off <= 12) continue; if (t.bridge.stretch) street.set(tb.id, t.d);
        var piece = measure(slice(line, Math.max(0, t.d - 400), Math.min(line.length, t.d + 400))), x = rails(RB, piece, await S.snap(piece.pts, R.options), needCm); if (!x.checked) out.rail.checked = false;
        ['low', 'unknown', 'near', 'interstate'].forEach(function (w) { x[w].forEach(function (h) { if (h.bridge.id === tb.id) out.rail[w].push(h); }); });
      }
      return out;
    }
    var range = num(req.rangeMi), stopped = null, short = null, away = null, leftWhy = null;
    /**
     * The leg on the trip's planned truck roads (req.guide: {pts, line, miles, hasToll}; every point's d is its mile of the
     * plan): the planned road as it is, with the router asked only for the way out of the last fuel stop and into the next.
     */
    async function guided(from, to, via) {
      var G = req.guide; if (!G || !Number.isFinite(from.d) || !Number.isFinite(to.d)) return null;
      var k = G.line.length / G.miles, a = from.d * k, b = to.d * k, long = b - a, most = Math.min(opt.joinMi * MI, long / 3), tollFree = noTolls || !G.hasToll; if (!(long > 1000)) return { why: 'short' };
      var own = via.map(function (v) { return v.d * k; }), J1 = Math.min.apply(null, [most].concat(own.map(function (d) { return d - a - 50; }))), J2 = Math.min.apply(null, [most].concat(own.map(function (d) { return b - d - 50; })));
      function real(q) { return G.pts.some(function (x) { return Math.abs(x[0] - q[0]) < 3e-6 && Math.abs(x[1] - q[1]) < 3e-6; }); }      // a made-up point in the middle of a road stops the exact road lookup
      async function end(stops, onto) {
        var j = await S.route(request(stops, R.options, { tollFree: tollFree, heights: true })), r = parse(j, stops)[0]; if (!r) return null;
        var p = r.pts, join = onto ? p[p.length - 1] : p[0], q = onto ? stops[1] : stops[0]; if (hav(join, [q.lat, q.lng]) > 25) return null;
        r.own = p.filter(function (x, i) { return i !== (onto ? p.length - 1 : 0) || real(x); }); return r;
      }
      var out = null, into = null, s0 = a, s1 = b;
      if (a > 1) { if (J1 < 300) return { why: 'short' }; s0 = a + J1; out = await end([from, headed(G.line, s0)], true); if (!out) return { why: 'no-way' }; }
      if (b < G.line.length - 1) { if (J2 < 300) return { why: 'short' }; s1 = b - J2; into = await end([headed(G.line, s1), to], false); if (!into) return { why: 'no-way' }; }
      var mid = slice(G.line, s0, s1); if (out) mid = mid.slice(1); if (into) mid = mid.slice(0, -1);
      var pts = (out ? out.own : []).concat(mid, into ? into.own : []).filter(function (p, i, all) { return !i || hav(p, all[i - 1]) > 0.02; }), line = measure(pts), g0 = hav([from.lat, from.lng], pts[0]), g1 = hav([to.lat, to.lng], pts[pts.length - 1]);
      var r = { pts: pts, line: line, heights: null, miles: line.length / MI, minutes: (G.minutes || 0) * (s1 - s0) / G.line.length + (out ? out.minutes : 0) + (into ? into.minutes : 0), hasToll: !!(G.hasToll || out && out.hasToll || into && into.hasToll), turns: [], accessMi: (g0 + g1) / MI, startGapFt: Math.round(g0 / FT), endGapFt: Math.round(g1 / FT), alternate: false, guided: { from: out ? measure(out.own).length : 0, to: line.length - (into ? measure(into.own).length : 0) } };
      if (G.heights && (!out || out.heights) && (!into || into.heights)) {      // the hills go along: plan and both ends
        var high = [], add = function (h, from, to, base) { h.list.forEach(function (z, i) { var d = i * h.every; if (d >= from && d <= to) high.push([base + d - from, z]); }); };
        if (out) add(out.heights, 0, out.line.length, 0); add(G.heights, s0, s1, out ? out.line.length : 0); if (into) add(into.heights, 0, into.line.length, (out ? out.line.length : 0) + s1 - s0);
        r.heights = even(high, line.length);
      }
      r.tolls = priced(io, r); var t = noTolls ? { ok: !r.hasToll } : rules().checkTolls(pref.policy, (req.priorTolls || []).concat([r.tolls]), pref.priority); return t.ok ? { route: r } : { why: 'tolls' };
    }

    // one link: a truck route, matched, with no more stops than the link takes
    async function fit(from, to, via, budget, wanted) {
      var routes, full = null, ends = []; async function router() { return full || (full = await truckRoutes(S, io, [from].concat(via, [to]), R, pref, opt, req.priorTolls)); }
      async function rest() { try { var f = await router(); routes.list = routes.list.concat(f.list); routes.tollPriceUnknown = f.tollPriceUnknown; } catch (e) { if (!(e instanceof Stop) || /unavailable|cancelled/.test(e.status)) throw e; stopped = stopped || e; } }
      try { var way0 = await guided(from, to, via); if (way0 && way0.route) ends.push(way0.route); if (way0 && way0.route) routes = { list: [way0.route], planned: true, tollPriceUnknown: way0.route.tolls.cost == null, without: async function (a, b, info) {
        // first the same plan with other ways in and out of the stops, then the router's own routes
        if (!a.length) { var g = await guided(from, to, via); if (g && g.route && !ends.some(function (x) { return compare(x.pts, g.route.pts, opt).ok; })) { ends.push(g.route); return g.route; } }
        return (await router()).without(a, b, info); } }; else { if (way0) leftWhy = leftWhy || way0.why; routes = await router(); } } catch (e) { if (!(e instanceof Stop)) throw e; if (/unavailable|cancelled/.test(e.status)) throw e; stopped = stopped || e; tried.push({ to: to.label || ll(to), result: e.status }); return { ok: false, status: e.status }; }
      var out = { ok: false, status: 'couldnt-match', list: [] }, spots = [], detours = 0, c = { S: S, io: io, R: R, opt: opt, W: W, heavyMet: heavyMet, C: C, L: io.live || null, LL: LL, longMet: longMet, longNone: false, longQuick: null, longDodges: 0, longSettled: !!(req.guide && req.guide.lengths), clock: req.clock || { at: null }, shutMet: shutMet, B: B, needCm: needCm, noTolls: noTolls, met: met, spared: [], dodges: 0, budget: budget, RB: RB, railMet: railMet, stuck: new Set(), held: [], railDodges: 0, settled: !!(req.guide && req.guide.rail) };
      for (var i = 0; ; i++) {
        if (i >= routes.list.length && routes.planned) { routes.planned = false; if (wanted) wanted++; leftWhy = leftWhy || out.list.length && out.list[0].why || out.status; await rest(); }      // the planned road didn't work out: the router's own, after all
        if (i >= routes.list.length && c.held.length) { var back = takeBack(c); back.held = true; routes.list.push(back); if (wanted) wanted++; }      // no way around worked out either: the road itself, with a warning
        if (i >= Math.min(routes.list.length, wanted || 9)) break;
        var r = routes.list[i], need = r.miles + r.accessMi;
        if (need > budget) { short = Math.min(short || Infinity, need); tried.push({ to: to.label || ll(to), route: i, result: 'out-of-range', miles: need }); out.status = out.list.length ? out.status : 'out-of-range'; continue; }
        if (Math.max(r.endGapFt, r.startGapFt) > opt.maxGapFt) { away = Math.min(away || Infinity, Math.max(r.endGapFt, r.startGapFt)); tried.push({ to: to.label || ll(to), route: i, result: 'ends-away', gapFt: Math.max(r.endGapFt, r.startGapFt) }); out.status = out.list.length ? out.status : 'ends-away'; continue; }
        if (S.left() <= 0) { tried.push({ to: to.label || ll(to), route: i, result: 'request-limit' }); break; }
        var look = await inspect(c, routes, i); if (wanted) wanted += look.added || 0;
        if (look.low) { tried.push({ to: to.label || ll(to), route: i, result: 'low-bridge', bridges: look.low.map(bridgeLabel) }); blocked = look.low; if (!out.list.length) out.status = 'low-bridge'; }
        if (look.rail && r.guided) leftWhy = leftWhy || 'rail-bridge'; if (look.closed && r.guided) leftWhy = leftWhy || (r.live && r.live.on.some(function (h) { return h.avoid; }) ? 'closed-road' : 'closed-bridge'); if (look.long && r.guided) leftWhy = leftWhy || 'length-limit';
        if (look.skip) continue;
        if (r.guided && S.local && !await openThen(S, r, from, to, R, noTolls || !r.hasToll, opt).then(function (o) { return o !== false; })) { tried.push({ to: to.label || ll(to), route: i, result: 'closed-now' }); leftWhy = leftWhy || 'closed-now'; continue; }
        var b = await rebuild(S, r, from, to, via, noTolls, opt), g = b.last && b.last.google, miles = longer(r, g), why = null; r.around = kept(c, r);
        if (!b.ok) why = b.reason; else if (b.needs > opt.maxWaypoints) why = 'over-limit'; else if (miles > budget) { why = 'out-of-range'; short = Math.min(short || Infinity, miles); } else if (noTolls && g.tolls === true) why = 'google-shows-tolls';
        if (!why && (B || RB || W)) { r.googleLow = await googleUnder(r, g); var bad = r.googleLow.under.concat(r.googleLow.rail.low, r.googleLow.load.over); if (bad.length) { why = 'google-low-bridge'; blocked = bad.map(function (h) { return h.bridge; }); } }
        tried.push({ to: to.label || ll(to), route: i, result: why || 'matched', needs: b.needs == null ? null : b.needs, rounds: b.rounds, miles: miles, maxFt: b.last && b.last.cmp.maxFt });
        var x = { route: r, built: b, why: why, miles: miles, unknown: routes.tollPriceUnknown };
        out.list.push(x); if (b.last && !b.last.cmp.ok) { var df = b.last.cmp.differs.map(function (d) { return clean(d, r.pieces); }); if (!worst) worst = df; }
        if (!why) return Object.assign(out, { ok: true, status: 'matched', pick: x });
        // a few places Google won't follow, such as a turn it says isn't allowed: no stop fixes that, another road might
        var stuck = why === 'differs' && b.last && b.last.cmp.differs.length <= 4 ? b.last.cmp.differs.filter(function (d) { return d._g.t1 - d._g.t0 > 15; }) : [];
        if (stuck.length && detours < opt.detours && !wanted) {
          detours++; stuck.forEach(function (d) { spots.push(at(r.line, d._g.worst != null ? d._g.worst : (d._g.t0 + d._g.t1) / 2)); });
          var other = await routes.without(spots, noTolls || !r.hasToll); if (other) routes.list.splice(i + 1, 0, other);
        }
      }
      return out;
    }
    function clean(d, pieces) { var o = Object.assign({}, d, { road: roadAt(pieces, (d._g.t0 + d._g.t1) / 2) }); delete o._g; return o; }
    function part(from, to, x) {
      var L = x.built.last, r = x.route;
      return { url: L.url, from: from, to: to, stops: L.stops.map(function (s) { return { lat: s.lat, lng: s.lng, mile: s.d / MI, added: !s.fixed, label: s.label || '', onRamp: !!s.onRamp, junctionFt: s.junctionFt, road: s.road || '' }; }), truckMi: r.miles, googleMi: L.google.miles, miles: x.miles, minutes: r.minutes, time: r.time, hills: r.heights && drive() ? drive().hills(r.heights.list, r.heights.every, r.line.length, r.pieces) : null, googleMinutes: L.google.minutes, maxFt: L.cmp.maxFt,
        ends: L.cmp.ends.map(function (d) { return clean(d, r.pieces); }), endGapFt: r.endGapFt, startGapFt: r.startGapFt, rounds: x.built.rounds, trimmed: x.built.trimmed, straightened: r.straightened || 0, tolls: r.tolls, pts: r.pts, pieces: r.pieces, low: r.low, googleLow: r.googleLow, railOn: RB ? [r.rail].concat(r.googleLow ? r.googleLow.rail : []) : [null], loadOn: [r.load].concat(r.googleLow ? r.googleLow.load : []), shutOn: [r.shut], liveOn: [r.live], longOn: [r.long], roads: io.live ? live().slim(r.pieces) : null, around: r.around || [], guided: !!r.guided };
    }
    function done(to, parts, how) {
      var pieces = [], base = 0, have = parts.every(function (p) { return p.pieces; }), miles = parts.reduce(function (n, p) { return n + p.miles; }, 0);
      if (have) parts.forEach(function (p) { p.pieces.forEach(function (q) { pieces.push(Object.assign({}, q, { from: q.from + base, to: q.to + base })); }); base += p.pieces[p.pieces.length - 1].to; });
      var cost = parts.reduce(function (n, p) { return n == null || p.tolls.cost == null ? null : n + p.tolls.cost; }, 0);
      var out = { ok: true, status: 'matched', how: how, fuel: to, rig: R, local: req.local || null, miles: miles, rangeLeftMi: range - miles, minutes: parts.reduce(function (n, p) { return n + p.minutes; }, 0), tolls: { has: parts.some(function (p) { return p.tolls.has; }), cost: cost, carPriceIgnored: parts.some(function (p) { return p.tolls.carPriceIgnored; }) }, speed: speedLimits(have ? pieces : null, io.speedFallback),
        links: parts.map(function (p) { var c = Object.assign({}, p); delete c.pieces; return c; }), tried: tried, requests: S.count };
      // against the plan: on its roads from end to end, or not, and why
      if (req.guide) out.plan = { followed: parts.every(function (p) { return p.guided; }), why: parts.every(function (p) { return p.guided; }) ? null : leftWhy || 'split' };
      var ts = parts.map(function (p) { return p.time; }); out.time = ts.every(Boolean) ? { minutes: out.minutes, topMph: ts[0].topMph, estimatedMi: ts.reduce(function (n, t) { return n + t.estimatedMi; }, 0), knownMi: ts.reduce(function (n, t) { return n + t.knownMi; }, 0) } : null;
      if (B) {
        var unsure = new Map(), likely = new Map(); parts.forEach(function (p) { [p.low, p.googleLow].forEach(function (x) { (x && x.unsure || []).forEach(function (h) { (h.likely ? likely : unsure).set(h.bridge.id, h.bridge); }); }); });
        likely.forEach(function (b, k) { unsure.delete(k); });
        // which link each one is on, so the page can ask at that link
        parts.forEach(function (p, i) { var m = new Map(); [p.low, p.googleLow].forEach(function (x) { (x && x.unsure || []).forEach(function (h) { if (h.likely) m.set(h.bridge.id, h.bridge); }); }); out.links[i].likely = Array.from(m.values()); }); var around = new Map(); parts.forEach(function (p) { p.around.forEach(function (b) { if (!met.has(b.id)) around.set(b.id, b); }); });
        out.bridges = { date: B.date, marginIn: opt.bridgeMarginIn, avoided: Array.from(met.values()), unsure: Array.from(unsure.values()), likely: Array.from(likely.values()), around: Array.from(around.values()), crowded: S.crowded, partial: needCm > B.maxCm };
      }
      // weight limits: the same, and on which link
      if (W) { var LC = { W: W, heavyMet: heavyMet, S: S }; out.weights = loadSaid(LC, [].concat.apply([], parts.map(function (p) { return p.loadOn; }))); parts.forEach(function (p, i) { out.links[i].heavy = loadSaid(LC, p.loadOn).likely; }); }
      if (C) { var SC = { C: C, shutMet: shutMet }; out.closed = shutSaid(SC, [].concat.apply([], parts.map(function (p) { return p.shutOn; }))); parts.forEach(function (p, i) { out.links[i].closed = shutSaid(SC, p.shutOn).on; }); }
      if (io.live) { var LV = { L: io.live, shutMet: shutMet }; out.live = liveSaid(LV, [].concat.apply([], parts.map(function (p) { return p.liveOn; }))); parts.forEach(function (p, i) { out.links[i].live = liveSaid(LV, p.liveOn).on; }); }
      if (LL) { var TL = { LL: LL, longMet: longMet }; out.long = longSaid(TL, [].concat.apply([], parts.map(function (p) { return p.longOn; }))); parts.forEach(function (p, i) { out.links[i].long = longSaid(TL, p.longOn).on; }); }
      out.links.forEach(function (l) { delete l.longOn; delete l.loadOn; delete l.shutOn; delete l.liveOn; });
      // roads closed to trucks: the plan's state or the new stretches', whichever is worse
      var mine = parts.some(function (p) { return p.guided; }) && req.guide.bans || null; out.bans = Object.assign({}, worse(S.bans, mine)); out.bans.plan = !!mine && out.bans.state !== 'checked' && mine.state === out.bans.state;
      // the same for railroad bridges: the ones under this leg, and on which link
      var RC = { RB: RB, railMet: railMet, S: S, needCm: needCm }; out.rail = railSaid(RC, [].concat.apply([], parts.map(function (p) { return p.railOn; }))); parts.forEach(function (p, i) { out.links[i].rail = railSaid(RC, p.railOn).unknown; delete out.links[i].railOn; });
      return out;
    }
    /** Two links or more, meeting where a truck can really stop. No fuel is bought there, so the range covers them all. */
    async function split(from, to, via, budget, parts, guide) {
      if (parts < 2) return null;
      var line = guide.route.line, places = via.map(function (v) { return Object.assign({ yours: true }, v); }), more = [];
      if (io.truckStops) { try { more = await io.truckStops({ pts: guide.route.pts, miles: guide.route.miles }) || []; } catch (e) { more = []; } S.live(); }
      var last = guide.built.last, want = last ? last.stops.map(function (s) { return s.d; }) : [];
      places = places.concat(more).filter(function (p) { return p && Number.isFinite(p.lat) && Number.isFinite(p.lng); }).map(function (p) {
        var a = along(line, p), d0 = a.d, before = want.filter(function (w) { return w < d0; }).length;
        return { p: p, d: d0, off: a.off, even: want.length ? Math.max(before, want.length - before) : 0 };
      }).filter(function (x) { return (x.p.yours || x.off <= 1.5 * MI) && x.d > 2 * MI && x.d < line.length - 2 * MI; })
        .sort(function (a, b) { return a.even - b.even || (b.p.yours ? 1 : 0) - (a.p.yours ? 1 : 0) || Math.abs(a.d - line.length / 2) - Math.abs(b.d - line.length / 2); });
      for (var i = 0; i < Math.min(places.length, opt.splitTries) && S.left() > 0; i++) {
        // your own stops stay on the side they fall; the one the links meet at is an end now, not a stop
        var P = places[i], v1 = [], v2 = []; via.forEach(function (v) { if (P.p.yours && v.lat === P.p.lat && v.lng === P.p.lng) return; (along(line, v).d < P.d ? v1 : v2).push(v); });
        var a = await piece(from, P.p, v1, budget, parts - 1); if (!a) continue;
        var used = a.reduce(function (n, x) { return n + x.miles; }, 0), b = await piece(P.p, to, v2, budget - used, parts - a.length); if (!b) continue;
        return a.concat(b);
      }
      return null;
    }
    async function piece(from, to, via, budget, parts) {
      var f = await fit(from, to, via, budget, 1); if (f.ok) return [part(from, to, f.pick)];
      var g = f.list && f.list[0]; return g && g.why === 'over-limit' || g && /differs|too-many/.test(g.why || '') ? split(from, to, via, budget, parts, g) : null;
    }

    try {
      var first = null, sawMatch = false;
      for (var i = 0; i < fuels.length; i++) {
        var f = await fit(req.from, fuels[i], req.via || [], range);
        if (f.ok) return done(fuels[i], [part(req.from, fuels[i], f.pick)], i ? 'other-fuel-stop' : f.pick.route.alternate || f.list.length > 1 ? 'other-route' : 'direct');
        if (f.list && f.list.length) { sawMatch = true; f.list.forEach(function (x) { if (x.why !== 'out-of-range' && !first) first = { to: fuels[i], x: x }; }); }
      }
      if (first) { var s = await split(req.from, first.to, req.via || [], range, opt.maxParts, first.x); if (s) return done(first.to, s, 'split'); }
      if (blocked && !first && short == null) return fail('low-bridge', { bridges: blocked });
      if (!sawMatch) return fail(short != null ? 'out-of-range' : away != null ? 'ends-away' : stopped ? stopped.status : 'couldnt-match', { milesNeeded: short, gapFt: away, rangeMi: range, detail: stopped && stopped.detail, tollPriceUnknown: !!(stopped && stopped.unknown) });
      if (!first) return fail('out-of-range', { milesNeeded: short, rangeMi: range });
      var over = first.x.why === 'over-limit';
      return fail('couldnt-match', { bridges: first.x.why === 'google-low-bridge' ? blocked : null, differs: worst || [], reason: over ? 'over-limit' : first.x.why, needs: over ? first.x.built.needs : null, limit: opt.maxWaypoints });
    } catch (e) { if (e instanceof Stop) return fail(e.status, { detail: e.detail, code: e.code || null }); throw e; }
  }

  /**
   * A whole trip, one fuel leg at a time. next(from, i, legs) gives the leg's choices, {fuel, via, rangeMi} with
   * last:true for the destination, or null when there are no more. The first leg that can't be done ends it.
   * With req.depart (ms) each leg has its own clock: it starts when the one before ended, plus next()'s serviceMin at the
   * pump, and not before next()'s leaveAt. A via with leaveAt is left no earlier than that. Traffic is added to leg.minutes;
   * leg.quietMinutes is the time without it.
   */
  async function planTrip(req, io) {
    var legs = [], from = req.from, tolls = [], i = 0, clock = Number.isFinite(req.depart) ? req.depart : null;
    while (i < (req.maxLegs || 40)) {
      var n = await req.next(from, i, legs); if (!n) break;
      if (clock != null && n.leaveAt > clock) clock = n.leaveAt;
      var zone = clock != null && io.zone ? io.zone(from) : null, local = zone ? drive().local(clock, zone) : null;
      var leg = await planLeg({ guide: req.guide, local: local, clock: { at: clock, rests: false, slackMin: clock == null ? 0 : (n.via || []).reduce(function (m, v) { return Math.max(m, v.leaveAt ? (v.leaveAt - clock) / 60000 : 0); }, 0) }, from: from, fuel: n.fuel, via: n.via, rangeMi: n.rangeMi, rig: req.rig, tolls: req.tolls, priorTolls: tolls, options: req.options }, io); legs.push(leg); i++;
      if (!leg.ok) return { ok: false, failedLeg: i - 1, status: leg.status, legs: legs };
      if (clock != null) {
        leg.depart = clock; leg.quietMinutes = leg.minutes;
        leg.traffic = await drive().traffic(leg.links, clock, (n.via || []).filter(function (v) { return v.leaveAt; }).map(function (v) { return { lat: v.lat, lng: v.lng, at: v.leaveAt }; }), io.traffic ? Object.assign({ zone: io.zone, valid: io.valid }, io.traffic) : null);
        leg.minutes += leg.traffic.delayMin; clock = leg.arrive = leg.traffic.arrive; clock += (n.serviceMin || 0) * 60000;
      }
      tolls.push({ has: leg.tolls.has, cost: leg.tolls.cost }); from = leg.fuel; if (n.last) break;
    }
    return { ok: legs.length > 0, legs: legs };
  }

  /**
   * io.route and io.trace through the home companion. call(kind, body) is Companion.valhalla with its settings filled in:
   * {ok, data} or {ok:false, code, error, data}. Valhalla's own errors pass through as its JSON; the companion's (map
   * still building, trip off the installed map, no VPN) are thrown with their code and a sentence to show.
   * Every leg of a trip shares one line of at most ATONCE questions: a trip with many stops would otherwise be refused as
   * too busy, or time out. Busy, or starting again (a few seconds, after the truck bans are added), is waited out.
   */
  var ATONCE = 3, WAITS = [1, 2, 3, 4, 5, 5], line = { active: 0, next: [] };      // seconds
  async function turn(job) {
    if (line.active >= ATONCE) await new Promise(function (ok) { line.next.push(ok); }); else line.active++;      // a place is handed on, so nobody can slip in between
    try { return await job(); } finally { var n = line.next.shift(); if (n) n(); else line.active--; }
  }
  function companionIo(call, wait) {
    wait = wait || function (s) { return new Promise(function (ok) { setTimeout(ok, s * 1000); }); };
    async function ask(kind, body) {
      var r; for (var i = 0; ; i++) { r = await turn(function () { return call(kind, body); }); if (!r || r.ok || !/^valhalla_(busy|starting)$/.test(r.code) || i >= WAITS.length) break; await wait(WAITS[i]); }
      if (r && r.ok) return r.data; if (r && r.code === 'valhalla_error' && r.data) return r.data;
      var e = Error(r && r.error || 'The home companion didn’t answer.'); e.code = r && r.code || 'network'; throw e;
    }
    return { route: function (b) { return ask('route', b); }, trace: function (b) { return ask('trace_attributes', b); } };
  }

  // ---------- a bus ----------
  /** Roads a bus may not take although the router's bus mode would: checked on every bus route (docs/BUS_ROUTES.md). */
  var BUS = {
    closedMi: 0.1,        // this much of a closed parkway or freeway makes a route unusable; less is a crossing or a map error
    joinMi: 2,            // stretches to check this close together are asked about at once
    pieceMi: 60,          // and none is longer: the router matches at most 124 mi (200 km) at a time
    rounds: 3,            // times to ask again without the bus-only roads a route used
    stopMi: 0.25          // a stop the router puts on a bus-only road is moved to the nearest street on the way, at most this far
  };
  /** Parkways (any road called one) and freeways, except interstates: where "no trucks" is taken to mean "no buses" too. */
  function maybeClosed(e) {
    var n = e.names || []; if (e.use === 'ramp' || n.some(function (x) { return /^I[ -]?\d/.test(x); })) return false;
    return e.road_class === 'motorway' || e.road_class === 'trunk' || n.some(function (x) { return /\b(parkway|pkwy)\b/i.test(x); });
  }
  /**
   * io for a bus: the same questions, asked in the router's bus mode. Bus mode also opens busways, and parkways that ban
   * trucks and buses but are only marked for trucks. So each answer is checked, and one that uses such a road is replaced by the
   * truck route for a vehicle of the bus's size, which can use neither. A route that can't be checked is replaced too.
   * io.busCount: {bus, truck, why: {reason: n}} for the log.
   */
  function busIo(io) {
    var count = { bus: 0, truck: 0, why: {} }, seen = new Map();
    function asBus(body) { var o = Object.assign({}, body.costing_options && body.costing_options.truck); delete o.hazmat; return Object.assign({}, body, { costing: 'bus', costing_options: { bus: o } }); }
    function gone(e) { return e && e.code === 'cancelled' || io.valid && !io.valid(); }
    async function edges(pts, costing, match, size) {
      var b = { encoded_polyline: encode(pts), shape_match: match, costing: costing, units: 'miles', filters: { attributes: ['edge.way_id', 'edge.length', 'edge.names', 'edge.road_class', 'edge.use'], action: 'include' } }; if (size) { b.costing_options = {}; b.costing_options[costing] = size; }
      var j = await io.trace(b); return j && Array.isArray(j.edges) ? j.edges.filter(function (e) { return e && Number.isFinite(e.length); }) : [];
    }
    /** Why a bus shouldn't take this line, or ''. */
    async function wrong(shape, size) {
      var pts = decode(shape), line = measure(pts); if (pts.length < 2 || line.length < 30) return '';
      // a car can't use a busway or a bus gate, so a line it can't follow has one
      var e = await edges(pts, 'auto', 'edge_walk'); if (!e.length) return 'bus-only';
      var sum = e.reduce(function (n, x) { return n + x.length; }, 0), k = line.length / (sum || 1), d = 0, look = [];
      if (Math.abs(k / MI - 1) > 0.05) return 'unchecked';
      e.forEach(function (x) {
        var a = d, z = d += x.length * k, l = look[look.length - 1]; if (!maybeClosed(x)) return;
        if (!(x.way_id > 0)) { look.bad = true; return; }
        if (!l || a - l.to > BUS.joinMi * MI || z - l.from > BUS.pieceMi * MI) look.push(l = { from: a, to: z, list: [] }); l.to = z; l.list.push(x);
      });
      if (look.bad) return 'unchecked';
      for (var i = 0; i < look.length; i++) {
        var open = {}; (await edges(slice(line, look[i].from, look[i].to), 'truck', 'map_snap', size)).forEach(function (x) { open[x.way_id] = 1; });
        if (look[i].list.reduce(function (n, x) { return n + (open[x.way_id] ? 0 : x.length); }, 0) >= BUS.closedMi) return 'closed-to-trucks';
      }
      return '';
    }
    /** The bus-only roads of this trip: spots for the router to leave out, and stops to move off one, by number. */
    async function busOnly(trip, size) {
      var out = { spots: [], stops: {} }; for (var i = 0; i < trip.legs.length; i++) {
        if (seen.get(trip.legs[i].shape) !== 'bus-only') continue;
        var pts = decode(trip.legs[i].shape), line = measure(pts), all = await edges(pts, 'bus', 'edge_walk', size), sum = all.reduce(function (n, x) { return n + x.length; }, 0), car = {}, d = 0;
        var near = all.length ? await edges(pts, 'auto', 'map_snap') : []; if (!near.length) continue; near.forEach(function (x) { car[x.way_id] = 1; });
        all.forEach(function (x) { x.a = d; d += x.length / (sum || 1) * line.length; x.z = d; });
        var ok = all.filter(function (x) { return car[x.way_id]; }), first = ok[0], last = ok[ok.length - 1], most = BUS.stopMi * MI; if (!first) continue;
        if (first.a > 0 && first.a <= most) out.stops[i] = at(line, (first.a + first.z) / 2);
        if (last.z < line.length && line.length - last.z <= most) out.stops[i + 1] = at(line, (last.a + last.z) / 2);
        all.forEach(function (x) { if (!car[x.way_id] && !(out.stops[i] && x.z <= first.a) && !(out.stops[i + 1] && x.a >= last.z)) out.spots.push(at(line, (x.a + x.z) / 2)); });
      }
      return out;
    }
    async function check(trip, size) {
      try { for (var i = 0; i < trip.legs.length; i++) { var s = trip.legs[i].shape; if (!seen.has(s)) seen.set(s, await wrong(s, size)); if (seen.get(s)) return seen.get(s); } return ''; }
      catch (e) { if (gone(e)) throw e; return 'unchecked'; }
    }
    return Object.assign({}, io, {
      busCount: count,
      route: async function (body) {
        if (body.costing !== 'truck' || !io.trace) return io.route(body);
        var size = body.costing_options.truck, own = body.exclude_locations || [], out = [], places = body.locations, j, why;
        for (var n = 0; ; n++) {
          j = await io.route(asBus(n ? Object.assign({}, body, { locations: places }, out.length ? { exclude_locations: own.concat(out) } : {}) : body)); why = j && j.trip && Array.isArray(j.trip.legs) ? await check(j.trip, size) : 'no-route';
          if (why !== 'bus-only' || n >= BUS.rounds) break;
          var more = null; try { more = await busOnly(j.trip, size); } catch (e) { if (gone(e)) throw e; }
          if (!more || !more.spots.length && !Object.keys(more.stops).length || own.length + out.length + more.spots.length > DEFAULTS.maxExclude) break;
          places = places.map(function (p, i) { var q = more.stops[i]; if (!q) return p; p = Object.assign({}, p, { lat: q[0], lon: q[1] }); delete p.heading; delete p.heading_tolerance; return p; });
          out = out.concat(more.spots.map(function (p) { return { lat: +p[0].toFixed(6), lon: +p[1].toFixed(6) }; }));
        }
        if (!why) {
          var good = []; for (var i = 0; i < (j.alternates || []).length; i++) { var a = j.alternates[i]; if (a && a.trip && Array.isArray(a.trip.legs) && !await check(a.trip, size)) good.push(a); }
          count.bus++; return j.alternates ? Object.assign({}, j, { alternates: good }) : j;
        }
        count.truck++; count.why[why] = (count.why[why] || 0) + 1;
        var b = Object.assign({}, body); delete b.date_time; return io.route(b);      // hours when trucks are banned don't bind a bus
      },
      trace: async function (body) {
        if (body.costing !== 'truck') return io.trace(body);
        var j = null; try { j = await io.trace(asBus(body)); } catch (e) { if (gone(e)) throw e; }
        return j && Array.isArray(j.edges) && j.edges.length ? j : io.trace(body);      // a truck route may use a road closed to buses
      }
    });
  }

  // ---------- words ----------
  /** The same words for a bus. The Umbrel app's name (Gasket Truck Routes) and "trucks" stay. */
  function busWords(s) { return String(s).replace(/\b([Tt])ruck (routes?|roads|router|links|tolls|price)\b/g, function (m, t, w) { return (t === 'T' ? 'Bus ' : 'bus ') + w; }); }
  /** '2027-01-13T17:00' -> 'Wed 5:00 PM' */
  function hour(local) { var d = new Date(local + ':00Z'); return d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' }) + ' ' + d.toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' }); }
  function feet(inches) { return Math.floor(inches / 12) + ' ft ' + Math.round(inches % 12) + ' in'; }
  function some(list) { var s = list.slice(0, 4).map(bridgeLabel).join('; '); return list.length > 4 ? s + '; and ' + (list.length - 4) + ' more' : s; }
  function where(d) { return (d.road ? 'near ' + d.road + ', ' : '') + 'mile ' + d.fromMi.toFixed(d.fromMi < 10 ? 1 : 0) + ': ' + (d.maxFt >= 1000 ? (d.maxFt / 5280).toFixed(1) + ' mi' : d.maxFt + ' ft') + ' apart'; }
  /** Why the bridges in the way are in the way: too low, posted for less than the rig weighs, or both. */
  function wayBlocked(list) {
    var n = (list || []).filter(function (b) { return b.weight; }).length, all = n && n === list.length;
    return all ? { title: 'Every truck route found has a bridge your rig is too heavy for', why: 'Your rig is over the weight limit: ', google: 'Google Maps takes a bridge your rig is too heavy for: ' }
      : n ? { title: 'Every truck route found has a bridge your rig can’t use', why: 'Too low, or your rig is over the weight limit: ', google: 'Google Maps takes a bridge your rig can’t use: ' }
      : { title: 'Every truck route found has a low bridge on it', why: 'Too low for your rig: ', google: 'Google Maps takes a low bridge: ' };
  }
  /** What to tell the driver: what was checked, what isn't known, and that Google may still change the route. It never
   *  says a route is clear or right for a truck. */
  function describe(r) {
    var checked = [], missing = [], cautions = [], title, R = r.rig || {};
    if (r.ok) {
      title = 'Google Maps followed the truck route when checked';
      checked.push(R.bus ? 'Asked for a bus route for ' + feet(R.heightIn) + ' tall, using the height, width, weight and length limits in OpenStreetMap. Kept off busways, and off parkways and freeways closed to trucks.' : 'Asked for a truck route for ' + feet(R.heightIn) + ' tall, using the height, weight, length and truck limits in OpenStreetMap.');
      checked.push('Compared Google’s line with it from start to finish: ' + Math.max.apply(null, r.links.map(function (l) { return l.maxFt; })) + ' ft apart at most.');
      checked.push('Range counts the longer of the two: ' + Math.round(r.miles) + ' mi to the fuel stop, about ' + Math.round(r.rangeLeftMi) + ' mi to spare.');
      if (R.bus) missing.push('Bus bans that OpenStreetMap doesn’t list aren’t known. The route may use streets closed to trucks, because most of those allow buses.');
      else if (r.local) { checked.push('Asked about truck bans by time of day for ' + hour(r.local) + ', when this leg starts.'); missing.push('Some roads close to trucks later on the way than that. Only bans that OpenStreetMap lists with plain hours are known.'); }
      else missing.push('Truck bans by time of day weren’t checked.');
      var LB = r.bridges;
      if (LB) {
        checked.push('Compared both lines with the US bridge inventory (' + LB.date + '): ' + (LB.likely.length ? 'apart from ' + 'the low bridge warning, ' : '') + 'neither is known to go under or across a road bridge listed lower than your rig plus ' + LB.marginIn + ' in.');
        if (LB.avoided.length) checked.push('Kept off ' + LB.avoided.length + ' listed low bridge' + (LB.avoided.length === 1 ? '' : 's') + ': ' + some(LB.avoided) + '.');
        if (LB.around.length) checked.push('Went around ' + LB.around.length + ' place' + (LB.around.length === 1 ? '' : 's') + ' where it probably would have met one: ' + some(LB.around) + '.');
        [false, true].forEach(function (a) {      // the ones it goes under, then the ones it drives across
          var on = LB.likely.filter(function (b) { return !!b.across === a; }), by = LB.unsure.filter(function (b) { return !!b.across === a; });
          if (on.length) cautions.push('This route probably ' + (a ? 'drives across a bridge with too little room above its deck' : 'goes under a bridge listed too low') + ' for your rig: ' + some(on) + '. Check its height before you drive.');
          if (by.length) cautions.push('A listed low bridge is near this route, and ' + (a ? 'whether you drive across it, or fit in your lane,' : 'which road goes under it') + ' isn’t known: ' + some(by) + '. Look at ' + (by.length === 1 ? 'it' : 'them') + ' before you drive.');
        });
        if (LB.partial) missing.push('The bridge list stops at 15 ft 1 in, so some bridges too low for this rig aren’t in it.');
        missing.push('The bridge list has no heights for railroad bridges and doesn’t cover Canada. Its heights and positions can be wrong.');
      } else missing.push('The low bridge list wasn’t checked.');
      var RL = r.rail; if (RL) {
        if (RL.checked) checked.push('Looked for railroad bridges over these roads (list from ' + RL.date + '). Most have no known height, and some aren’t in the list.'); else missing.push('Railroad bridges weren’t checked on all of this leg.');
        if (RL.avoided.length) checked.push('Kept off ' + RL.avoided.length + ' railroad bridge' + (RL.avoided.length === 1 ? '' : 's') + ' that ' + (RL.avoided.length === 1 ? 'is' : 'are') + ' too low or ' + (RL.avoided.length === 1 ? 'has' : 'have') + ' no known height: ' + some(RL.avoided) + '.');
        if (RL.unknown.length) cautions.push('This route goes under ' + (RL.unknown.length === 1 ? 'a railroad bridge whose height isn’t known' : RL.unknown.length + ' railroad bridges whose heights aren’t known') + ': ' + some(RL.unknown) + '. No way around was found. Check before you drive.');
        if (RL.near.length) cautions.push('A railroad bridge is on or near this route, and whether you go under it isn’t known: ' + some(RL.near) + '. Look at ' + (RL.near.length === 1 ? 'it' : 'them') + ' before you drive.');
        if (RL.interstate) missing.push('The height of ' + RL.interstate + ' railroad bridge' + (RL.interstate === 1 ? '' : 's') + ' over the interstates you use isn’t known.');
        if (RL.partial) missing.push('The railroad bridge list stops at 15 ft 1 in, so some too low for this rig aren’t in it.');
        missing.push('The bridge lists don’t cover Canada.');
      }
      var WL = r.weights; if (WL && WL.checked) {
        var sure = R.assumed && R.assumed.indexOf('weight') >= 0 ? 'the assumed ' + weights().pounds(R.load.weightLb) : weights().pounds(R.load.weightLb);
        checked.push('Compared the bridges this route drives across with posted weight limits, for ' + sure + ': ' + (WL.likely.length ? 'apart from the weight limit warning, ' : '') + 'none is known to be posted for less.');
        if (WL.avoided.length) checked.push('Kept off ' + WL.avoided.length + ' bridge' + (WL.avoided.length === 1 ? '' : 's') + ' with a weight limit your rig is over: ' + some(WL.avoided) + '.');
        if (WL.likely.length) cautions.push('This route probably drives across a bridge your rig is too heavy for: ' + some(WL.likely) + '. Check the sign before you cross.' + (WL.likely.some(function (b) { return b.kindOf === 'axle'; }) ? ' ' + weights().ESTIMATE : ''));
        if (WL.maybe.length) cautions.push('' + (WL.maybe.length === 1 ? 'A bridge on this route may have a posted weight limit; the tons aren’t known' : WL.maybe.length + ' bridges on this route may have posted weight limits; the tons aren’t known') + ': ' + WL.maybe.slice(0, 4).map(weights().name).join('; ') + (WL.maybe.length > 4 ? '; and ' + (WL.maybe.length - 4) + ' more' : '') + '. Watch for the sign.');
        missing.push('Bridge weight limits are known for only some states, from lists that can be out of date.');
      } else missing.push('Posted bridge weight limits weren’t checked' + (WL ? ' on all of this leg.' : '.'));
      var CL = r.closed; if (CL && CL.checked) {
        checked.push('Looked for bridges listed as closed on this route (' + CL.date + '): ' + (CL.on.length ? CL.on.length + ' found.' : 'none found.') + ' Bridges close and reopen between lists.');
        if (CL.avoided.length) checked.push('Went around ' + CL.avoided.length + ' bridge' + (CL.avoided.length === 1 ? '' : 's') + ' listed as closed: ' + some(CL.avoided) + '.');
        if (CL.on.length) cautions.push('This route crosses ' + (CL.on.length === 1 ? 'a bridge' : 'bridges') + ' listed as closed: ' + some(CL.on) + '. ' + (CL.on.length === 1 ? 'It' : 'They') + ' may have reopened. Check before you drive.');
      } else missing.push('Bridges listed as closed weren’t looked for' + (CL ? ' on all of this leg.' : '.'));
      var LO = r.long; if (LO && LO.checked) {
        var bad = LO.on.filter(function (b) { return b.no && !b.adv; }), adv = LO.on.filter(function (b) { return b.no && b.adv; }), open = LO.on.filter(function (b) { return !b.no; });
        checked.push('Looked for length limits in California, Oregon, Virginia and North Carolina (' + LO.date + '): ' + (bad.length ? bad.length + ' your rig breaks.' : 'none your rig breaks for certain.') + ' Other states and local roads aren’t covered.');
        if (LO.avoided.length) checked.push('Went around ' + LO.avoided.length + ' road' + (LO.avoided.length === 1 ? '' : 's') + ' with a length limit: ' + some(LO.avoided) + '.');
        if (bad.length) cautions.push('Your rig is too long for ' + (bad.length === 1 ? 'a road' : 'roads') + ' on this route: ' + some(bad) + '.');
        if (adv.length) cautions.push('The state advises against ' + (adv.length === 1 ? 'a road' : 'roads') + ' on this route for your rig: ' + some(adv) + '.');
        if (open.length) cautions.push('Gasket couldn’t compare ' + (open.length === 1 ? 'a length limit' : 'length limits') + ' with your rig: ' + some(open) + '.');
      } else missing.push('Length limits weren’t checked' + (LO ? ' on all of this leg.' : '.'));
      var LC = r.live; if (LC) {
        live().covered(LC.states).forEach(function (s) { (/^Looked/.test(s) ? checked : missing).push(s); });
        if (LC.avoided.length) checked.push('Went around ' + (LC.avoided.length === 1 ? 'a closed road' : LC.avoided.length + ' closed roads') + ': ' + some(LC.avoided) + '.');
        if (LC.on.length) cautions.push('This route may use ' + (LC.on.length === 1 ? 'a road' : 'roads') + ' reported closed: ' + some(LC.on) + '. Check before you drive.');
        if (LC.limits.length) cautions.push('Limits reported on this route: ' + some(LC.limits) + '.');
      } else missing.push('Road closures weren’t looked for.');
      if (!r.bans || r.bans.state !== 'checked') missing.push('Roads closed to trucks weren’t checked on all of this leg.');
      if (r.links.length > 1) cautions.push('This leg needs ' + r.links.length + ' links. Open the next one when you reach ' + (r.links[0].to.label || 'the place where they meet') + '.');
      if (r.links.some(function (l) { return l.ends.length; })) missing.push('The last stretch in or out of a stop differs between the two maps. Look at it before you drive.');
      if (r.links.some(function (l) { return l.endGapFt > 500; })) missing.push('The truck route ends ' + Math.max.apply(null, r.links.map(function (l) { return l.endGapFt; })) + ' ft from the stop. The rest isn’t checked.');
      missing.push(r.speed.unavailable ? 'Speed limits couldn’t be read.' : 'Speed limits are known for ' + Math.floor(r.speed.share * 100) + '% of the miles. They may be the car limit where ' + (R.bus ? 'buses' : 'trucks') + ' have a lower one.');
      missing.push(r.time ? 'Drive time uses posted limits, up to ' + r.time.topMph + ' mph' + (r.traffic && r.traffic.knownMi > 0 ? ', plus the delay Google or HERE expects for cars at that hour. ' + (r.traffic.unknownMi >= 1 ? 'Traffic isn’t known for ' + Math.round(r.traffic.unknownMi) + ' of its miles.' : '') : ', without traffic. City driving usually takes longer.') + (r.time.estimatedMi >= 0.5 ? ' For ' + Math.round(r.time.estimatedMi) + ' mi with no known limit it’s an estimate from the kind of road and the state.' : '') : 'Drive time is the truck router’s own estimate.');
      if (r.tolls.has) missing.push(r.tolls.cost == null ? 'This route has tolls. The truck price isn’t known.' + (r.tolls.carPriceIgnored ? ' Car prices don’t apply.' : '') : 'Truck tolls: about $' + r.tolls.cost.toFixed(2) + '.');
    } else {
      title = { 'missing-height': 'Add your rig’s height first', 'range-missing': 'Add your fuel range first', 'no-fuel-stop': 'No fuel stop to plan to', 'out-of-range': 'No fuel stop in range by truck route', 'ends-away': 'The truck route doesn’t reach the fuel stop', 'no-toll-free': 'No toll-free truck route found', 'toll-limit': 'No truck route fits your toll settings', 'no-truck-route': 'No truck route found for this rig', 'low-bridge': wayBlocked(r.bridges).title,
        'closed-now': 'Closed to trucks at that hour', 'google-unavailable': 'Google Maps didn’t answer', 'router-unavailable': 'The truck router didn’t answer', cancelled: 'Stopped' }[r.status] || 'Couldn’t match the truck route in Google Maps';
      if (r.code === 'valhalla_area') { title = 'Part of this trip is outside your truck map'; if (r.detail) missing.push(r.detail); missing.push('Pick an area that covers the whole trip in Gasket Truck Routes on your Umbrel.'); }
      if (r.bridges && r.bridges.length) missing.push((r.status === 'low-bridge' ? wayBlocked(r.bridges).why : wayBlocked(r.bridges).google) + some(r.bridges) + '.');
      if (r.reason === 'over-limit') missing.push('It needs ' + r.needs + ' stops and a link takes ' + r.limit + '.');
      (r.differs || []).slice(0, 5).forEach(function (d) { missing.push('Google goes another way ' + where(d) + '.'); });
      if (r.status === 'toll-limit' && r.detail) missing.push(r.detail);
      if (r.status === 'router-unavailable' && typeof r.code === 'string' && r.code !== 'valhalla_area' && r.detail) missing.push(r.detail);
      if (r.status === 'closed-now') missing.push('There is a truck route, but not at ' + hour(r.detail) + ', when this leg starts. Try another departure time.');
      if (r.status === 'no-toll-free') missing.push('Allow tolls to see the truck route that uses them.');
      if (r.status === 'ends-away') missing.push('The nearest road the router allows for this rig is ' + (r.gapFt / 5280).toFixed(1) + ' mi away.');
      if (r.status === 'out-of-range') missing.push('It takes at least ' + Math.ceil(r.milesNeeded) + ' mi and you have ' + Math.floor(r.rangeMi) + '.');
    }
    if (R.assumed && R.assumed.length && R.ok) missing.push('Assumed because you didn’t enter it: ' + R.assumed.join(', ') + '.');
    if (r.ok) {
      missing.push('Low bridges, weight limits and ' + (R.bus ? 'bus' : 'truck') + ' bans that aren’t in OpenStreetMap are not known, and railroad bridges are often missing. Posted signs come first.');
      cautions.push('Google Maps may reroute you while you drive, for traffic or a missed turn. It doesn’t know your rig’s size.');
    }
    if (R.bus) { title = busWords(title); checked = checked.map(busWords); missing = missing.map(busWords); cautions = cautions.map(busWords); }
    return { title: title, checked: checked, missing: missing, cautions: cautions };
  }

  var api = { tripRoads: tripRoads, wayBlocked: wayBlocked, hours: hours, DEFAULTS: DEFAULTS, rig: rig, assumed: assumed, busIo: busIo, busWords: busWords, request: request, parse: parse, compare: compare, place: place, roads: roads, hops: hops, speedLimits: speedLimits, link: link, tollsAllowed: tollsAllowed, companionIo: companionIo, planLeg: planLeg, planTrip: planTrip, describe: describe, hour: hour, bridgeLabel: bridgeLabel, worse: worse, decode: decode, encode: encode, measure: measure, at: at, hav: hav, even: even, quickFirst: quickFirst, mainFirst: mainFirst, backMin: backMin };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TruckRoute = api;
})(typeof window === 'undefined' ? globalThis : window);
