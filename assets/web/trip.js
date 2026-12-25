/* Trip planner: Google Maps link parsing, route geometry, a speed-based MPG model, and the fuel-stop optimizer.
 * Pure logic (no DOM, no network) so it can be unit-tested in Node.
 *
 * Model
 *  - The route is a polyline with cumulative miles. Each Routes API step has a length and a no-traffic duration;
 *    its average speed picks a gallons-per-mile between your city and highway MPG.
 *  - Candidate stations are projected onto the route: "d" = route mile where you'd leave the road,
 *    detourMi = extra miles to get to the station and back on route.
 *  - Optimizer = dynamic program over (station, fuel level in 0.1 gal steps). Cost = gas bought at each stop's
 *    final price (after your discounts) + a per-stop threshold ("a stop has to save at least $X") + optional
 *    value of your time, minus the value of gas left in the tank at the end (at the typical price on this route).
 *    Detour fuel is burned from the tank, so its cost shows up in what you have to buy.
 *  - You never arrive anywhere (station or destination) with less than your buffer.
 */
(function initTrip(root) {
  'use strict';
  var EP=typeof module!=='undefined'&&module.exports?require('./propulsion.js'):root.Propulsion;
  var ET=typeof module!=='undefined'&&module.exports?require('./evtariffs.js'):root.EVTariffs;
  var M_PER_MI = 1609.344;

  // ---------------- Google Maps links ----------------

  function extractUrl(text) {
    var m = String(text || '').match(/https?:\/\/[^\s<>"']+/);
    return m ? m[0].replace(/[).,]+$/, '') : null;
  }
  function isShortLink(url) { return /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i.test(url || ''); }

  var LATLNG = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
  function dec(s) { try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); } }
  function toStop(raw) {
    var s = dec(raw).trim();
    if (!s || /^(my|your|current) ?location$/i.test(s)) return { current: true, label: 'Your location' };
    var m = LATLNG.exec(s);
    if (m) return { lat: +m[1], lng: +m[2], label: s, short: s };
    return { address: s, label: s, short: shortLabel(s) };
  }
  /** Short name for headers: "Walmart Supercenter" stays as is; a street address keeps its city ("100 Main St, Conway"). */
  function shortLabel(s) {
    var parts = String(s).split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    if (!parts.length) return s;
    return /^\d/.test(parts[0]) && parts[1] ? parts[0] + ', ' + parts[1] : parts[0];
  }

  /** Full Google Maps directions URL -> {stops:[origin, ...waypoints, destination], avoid:{...}, mode, notes:[]} */
  function parseMapsUrl(url) {
    var out = { stops: [], avoid: { tolls: false, highways: false, ferries: false }, mode: 'drive', notes: [], avoidDetected: false };
    var u;
    try { u = new URL(url); } catch (e) { return null; }
    var path = u.pathname;
    var qs = u.searchParams;
    if (/\/maps\/dir\//.test(path) && !(qs.get('api') === '1' || qs.get('destination'))) {
      var after = path.split('/maps/dir/')[1] || '';
      var parts = after.split('/');
      var data = '';
      var segs = [];
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (/^@/.test(p)) continue;
        if (/^data=/.test(p)) { data = p.slice(5); continue; }
        if (/^am=/.test(p)) continue;
        segs.push(p);
      }
      while (segs.length > 2 && segs[segs.length - 1] === '') segs.pop();
      out.stops = segs.map(toStop);
      if (data) applyData(out, dec(data));
    } else if (qs.get('destination')) {
      if (qs.get('origin')) out.stops.push(toStop(qs.get('origin'))); else out.stops.push({ current: true, label: 'Your location' });
      (qs.get('waypoints') || '').split('|').filter(Boolean).forEach(function (w) { out.stops.push(toStop(w)); });
      if (qs.get('destination')) out.stops.push(toStop(qs.get('destination')));
      var tm = qs.get('travelmode'); if (tm && tm !== 'driving') out.mode = tm;
      var av = (qs.get('avoid') || '').toLowerCase();
      if (av) { out.avoidDetected = true; out.avoid = { tolls: /toll/.test(av), highways: /highway/.test(av), ferries: /ferr/.test(av) }; }
    } else if (qs.get('daddr')) {
      out.stops.push(qs.get('saddr') ? toStop(qs.get('saddr')) : { current: true, label: 'Your location' });
      qs.get('daddr').split(/\s+to:/).forEach(function (w) { out.stops.push(toStop(w)); });
    } else return null;
    if (out.stops.length < 2) return null;
    return out;
  }

  /** The data= blob carries exact coordinates for named places (!1d lng !2d lat), the travel mode (!3eN)
   *  and route options (!2m3!1b1!2b1!3b1 = avoid highways / tolls / ferries). */
  /**
   * Google's data= blob is a flattened message: tokens "!<field><type><value>", where an "m" token's value is how many
   * of the following tokens belong inside it. The directions part looks like
   *   !4m..!4m..  !1m..(stop 1)  !1m..(stop 2) ...  !2m3!1b1!2b1!3b1 (avoid)  !3e0 (mode)  !5i1 (which route you picked)
   * and each stop block may hold !2m2!1d<lng>!2d<lat>. Stop blocks are in the same order as the stops in the path.
   */
  function parseData(data) {
    var toks = String(data).split('!').filter(Boolean).map(function (t) {
      var m = /^(\d+)([a-z])(.*)$/.exec(t); return m ? { f: +m[1], t: m[2], v: m[3] } : null;
    });
    if (toks.some(function (t) { return !t; })) return null;
    var i = 0;
    function read(n) {
      var out = [];
      for (var k = 0; k < n && i < toks.length; k++) {
        var t = toks[i++];
        if (t.t === 'm') { var cnt = parseInt(t.v, 10) || 0, start = i; t.kids = read(cnt); k += i - start; }
        out.push(t);
      }
      return out;
    }
    var tree = read(toks.length);
    function find(nodes) {
      for (var a = 0; a < nodes.length; a++) {
        var n = nodes[a];
        if (n.t === 'm' && n.f === 4 && n.kids) {
          var inner = n.kids.filter(function (x) { return x.t === 'm' && x.f === 4; })[0];
          if (inner && inner.kids && inner.kids.some(function (x) { return x.f === 1 && x.t === 'm'; })) { inner.outer = n; return inner; }
        }
        if (n.kids) { var r = find(n.kids); if (r) return r; }
      }
      return null;
    }
    var dir = find(tree);
    if (!dir) return null;
    var res = { stops: [], avoid: null, mode: null, routeIndex: null };
    dir.kids.forEach(function (k) {
      if (k.f === 1 && k.t === 'm') {
        // Google writes a stop's position two ways: !2m2!1d<lng>!2d<lat> (desktop) or, nested inside the place,
        // !8m2!3d<lat>!4d<lng> (phone share links). Look for either anywhere inside this stop's block.
        var c = null;
        (function look(list) {
          (list || []).forEach(function (x) {
            if (c || x.t !== 'm' || !x.kids) return;
            var d = function (f) { return x.kids.filter(function (y) { return y.f === f && y.t === 'd'; })[0]; };
            if (x.f === 2 && d(1) && d(2)) c = { lat: +d(2).v, lng: +d(1).v };
            else if (x.f === 8 && d(3) && d(4)) c = { lat: +d(3).v, lng: +d(4).v };
            else look(x.kids);
          });
        })(k.kids);
        if (c && !(Math.abs(c.lat) <= 90 && Math.abs(c.lng) <= 180)) c = null;
        res.stops.push(c);
      } else if (k.f === 2 && k.t === 'm' && k.kids && k.kids.every(function (x) { return x.t === 'b'; })) {
        var on = function (f) { return k.kids.some(function (x) { return x.f === f && x.v === '1'; }); };
        res.avoid = { highways: on(1), tolls: on(2), ferries: on(3) };
      } else if (k.f === 3 && k.t === 'e') res.mode = +k.v;
      else if (k.f === 5 && k.t === 'i') res.routeIndex = +k.v;
    });
    [dir.outer ? dir.outer.kids : [], tree].forEach(function (lvl) {
      if (res.routeIndex == null) lvl.forEach(function (k) { if (k.f === 5 && k.t === 'i') res.routeIndex = +k.v; });
    });
    return res;
  }

  function applyData(out, data) {
    var d = parseData(data);
    if (d) {
      if (d.stops.length === out.stops.length) {
        out.stops.forEach(function (s, i) { var c = d.stops[i]; if (c && !s.current) { s.lat = c.lat; s.lng = c.lng; s.fromLink = true; } });
      }
      if (d.avoid) { out.avoidDetected = true; out.avoid = d.avoid; }
      if (d.mode != null && d.mode !== 0) out.mode = ({ 1: 'bicycling', 2: 'walking', 3: 'transit' })[d.mode] || 'other';
      if (d.routeIndex != null) out.routeIndex = d.routeIndex;
      return;
    }
    // unrecognized layout: only trust travel mode / options, never guess which coordinates belong to which stop
    var mode = /!3e(\d)/.exec(data);
    if (mode && mode[1] !== '0') out.mode = ({ 1: 'bicycling', 2: 'walking', 3: 'transit' })[mode[1]] || 'other';
  }

  // ---------------- polylines & geometry ----------------

  function decodePolyline(str) {
    var pts = [], i = 0, lat = 0, lng = 0;
    while (i < str.length) {
      var b, shift = 0, res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
      lat += (res & 1) ? ~(res >> 1) : (res >> 1);
      shift = 0; res = 0;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
      lng += (res & 1) ? ~(res >> 1) : (res >> 1);
      pts.push({ lat: lat / 1e5, lng: lng / 1e5 });
    }
    return pts;
  }
  function encodePolyline(pts) {
    var out = '', plat = 0, plng = 0;
    function enc(v) {
      v = v < 0 ? ~(v << 1) : (v << 1);
      var s = '';
      while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
      return s + String.fromCharCode(v + 63);
    }
    pts.forEach(function (p) {
      var la = Math.round(p.lat * 1e5), ln = Math.round(p.lng * 1e5);
      out += enc(la - plat) + enc(ln - plng); plat = la; plng = ln;
    });
    return out;
  }
  function hav(a, b) {
    var R = 3958.8, r = Math.PI / 180;
    var dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function parseDur(s) { var m = /^(\d+(?:\.\d+)?)s$/.exec(String(s || '')); return m ? +m[1] : 0; }

  /** Build the route model from a Routes API route + your MPG. */
  function buildRoute(r, car) {
    var pts = decodePolyline(r.polyline.encodedPolyline);
    var cum = [0];
    for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hav(pts[i - 1], pts[i]));
    var totalMi = (r.distanceMeters || 0) / M_PER_MI || cum[cum.length - 1];
    var k = cum[cum.length - 1] > 0 ? totalMi / cum[cum.length - 1] : 1;   // polyline -> road miles
    for (i = 0; i < cum.length; i++) cum[i] *= k;

    var adj = (car.adjustPct || 100) / 100;
    var city = car.city * adj, hwy = car.hwy * adj;
    function gpmAt(mph) {
      var w = Math.max(0, Math.min(1, (mph - 25) / 30));        // <=25 mph city, >=55 mph highway
      return (1 - w) / city + w / hwy;
    }
    var segs = [], at = 0, tAt = 0, legEnds = [];
    (r.legs || []).forEach(function (leg) {
      var start = at;
      (leg.steps || []).forEach(function (st) {
        var mi = (st.distanceMeters || 0) / M_PER_MI, sec = parseDur(st.staticDuration);
        if (mi <= 0) return;
        var mph = sec > 0 ? mi / (sec / 3600) : 45;
        segs.push({ from: at, to: at + mi, gpm: gpmAt(mph), t0: tAt, t1: tAt + sec, mph: mph, instr: st.navigationInstruction && st.navigationInstruction.instructions || '' });
        at += mi; tAt += sec;
      });
      // a leg with no turn-by-turn steps (website routes): one stretch at its own length and time, so the stops
      // between legs still fall where they are
      if (at === start) {
        var lmi = (leg.distanceMeters || 0) / M_PER_MI, lsec = parseDur(leg.duration);
        if (lmi > 0) {
          var lmph = lsec > 0 ? lmi / (lsec / 3600) : 50;
          segs.push({ from: at, to: at + lmi, gpm: gpmAt(lmph), t0: tAt, t1: tAt + (lsec || lmi / 50 * 3600), mph: lmph, instr: '' });
          at += lmi; tAt += lsec || lmi / 50 * 3600;
        }
      }
      legEnds.push(at);
    });
    if (!segs.length) {
      var sec0 = parseDur(r.duration) || totalMi / 50 * 3600;
      segs.push({ from: 0, to: totalMi, gpm: gpmAt(totalMi / (sec0 / 3600)), t0: 0, t1: sec0 });
      at = totalMi;
    }
    var ks = at > 0 ? totalMi / at : 1;
    segs.forEach(function (s) { s.from *= ks; s.to *= ks; });
    legEnds = legEnds.map(function (x) { return x * ks; });
    var combGpm = 1 / (car.comb ? car.comb * adj : 1 / (0.55 / city + 0.45 / hwy));
    return loaded(makeModel({ truckRoads: !!r.truck, pts: pts, cum: cum, totalMi: totalMi, durationSec: parseDur(r.duration) || (segs.length ? segs[segs.length - 1].t1 : 0),
      segs: segs, legEnds: legEnds, cityGpm: 1 / city, hwyGpm: 1 / hwy, combGpm: combGpm, engine: car.engine || null }), car.load);
  }

  /**
   * The one place a trailer changes a trip model (docs/TOWING_RANGE.md). plain: the model at the vehicle's own mileage, with
   * traffic already in it; load: TowRange.load, or nothing. The result burns the cautious (high) figure, so range, reserve and
   * stops all use it; .load has the expected one. .plain and .rig stay on it: whatever changes the road or its traffic
   * (Traffic.slice, Traffic.overlay) works on plain and comes back here, so nothing is applied twice.
   * plain.cond: the road's hills and this departure's wind (tripconditions.js). Miles without them keep the flat 5% extra.
   */
  function loaded(plain, load) {
    if (!load || load.off || load.missing) return plain;
    var LF = root.LoadFuel || (typeof module !== 'undefined' && module.exports ? require('./loadfuel.js') : null);
    if (plain.segs.some(function (s) { return !(s.mph > 0); })) { var lim = plain._lim; plain = makeModel(Object.assign({}, plain, { segs: plain.segs.map(function (s) { return s.mph > 0 || !(s.t1 > s.t0) ? s : Object.assign({}, s, { mph: (s.to - s.from) / (s.t1 - s.t0) * 3600 }); }) })); if (lim) plain._lim = lim; }
    var m = LF.high(LF.apply(plain, load, plain.cond)); if (plain.cond && plain.cond.road) m.load.road = plain.cond.road; m.plain = plain; m.rig = load; if (plain._lim) m._lim = plain._lim; return m;
  }
  /** account()'s legs with the fuel a tow is expected to burn instead of the cautious figure the plan uses. Purchases stay. */
  function likely(legs, startGal, load) {
    if (!load || !(load.highGal > 0)) return legs;
    var share = load.midGal / load.highGal, plan = startGal, real = startGal;
    function burn(to) { real -= Math.max(0, plan - to) * share; plan = to; return real; }
    return legs.map(function (l) { return Object.assign({}, l, { stops: l.stops.map(function (s) { var a = burn(s.arriveGal); plan += s.buyGal; real += s.buyGal; return Object.assign({}, s, { arriveGal: a }); }), arriveGal: burn(l.arriveGal) }); });
  }

  function makeModel(m) {
    var pts = m.pts, cum = m.cum, segs = m.segs, totalMi = m.totalMi;
    var gal = [0];
    segs.forEach(function (s, idx) { gal.push(gal[idx] + (s.to - s.from) * s.gpm); });
    function segment(d){var lo=0,hi=segs.length-1;while(lo<hi){var mid=(lo+hi)>>>1;if(d<=segs[mid].to)hi=mid;else lo=mid+1;}return lo;}
    return {
      pts: pts, cum: cum, totalMi: totalMi, durationSec: m.durationSec,
      segs: segs, legEnds: m.legEnds, cityGpm: m.cityGpm, hwyGpm: m.hwyGpm, combGpm: m.combGpm, engine: m.engine || null,
      traffic: m.traffic, trafficUnavailable:m.trafficUnavailable, trafficStops:m.trafficStops, load: m.load, cond: m.cond, truckRoads: !!m.truckRoads,
      /** gallons burned driving the route from mile 0 to mile d */
      galTo: function (d) {
        if (d <= 0) return 0;
        if(!segs.length)return 0;
        var j=segment(d),s=segs[j];if(d<=s.to)return gal[j]+(d-s.from)*s.gpm;
        return gal[gal.length - 1] + (d - totalMi) * segs[segs.length - 1].gpm;
      },
      /** seconds of driving to reach mile d */
      timeTo: function (d) {
        if(!segs.length)return 0;
        var s=segs[segment(d)];if(d<=s.to)return s.t0+(s.to>s.from?(d-s.from)/(s.to-s.from):0)*(s.t1-s.t0);
        return segs.length ? segs[segs.length - 1].t1 : 0;
      },
      pointAt: function (d) {
        for (var j = 1; j < cum.length; j++) {
          if (cum[j] >= d) {
            var t = cum[j] > cum[j - 1] ? (d - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0;
            return { lat: pts[j - 1].lat + (pts[j].lat - pts[j - 1].lat) * t, lng: pts[j - 1].lng + (pts[j].lng - pts[j - 1].lng) * t };
          }
        }
        return pts[pts.length - 1];
      }
    };
  }

  /** The same roads driven the other way (estimate for the drive back). */
  function reverseModel(m) {
    var L = m.totalMi, T = m.segs.length ? m.segs[m.segs.length - 1].t1 : m.durationSec;
    var pts = m.pts.slice().reverse(), cum = m.cum.map(function (c) { return L - c; }).reverse();
    var segs = m.segs.slice().reverse().map(function (s) {
      return { from: L - s.to, to: L - s.from, gpm: s.gpm, t0: T - s.t1, t1: T - s.t0, mph: s.mph };
    });
    var legEnds = m.legEnds.slice(0, -1).map(function (x) { return L - x; }).reverse().concat([L]);
    return makeModel({ pts: pts, cum: cum, totalMi: L, durationSec: m.durationSec, segs: segs, legEnds: legEnds,
      cityGpm: m.cityGpm, hwyGpm: m.hwyGpm, combGpm: m.combGpm });
  }

  /** Nearest point on the route: {along: route mile, offset: miles off the road line}. */
  /**
   * Nearest point on the route to p: {along (route miles), offset (miles off the route)}.
   * Long routes have 100,000+ points, so this uses a grid of ~3.5-mile cells built once per route and only checks the
   * pieces of road near p; points farther away fall back to a coarse pass plus a local refine.
   */
  var CELL = 0.02;
  function segDist(pts, cum, i, p, kx, ky) {
    var ax = pts[i - 1].lng * kx, ay = pts[i - 1].lat * ky, bx = pts[i].lng * kx, by = pts[i].lat * ky;
    var px = p.lng * kx, py = p.lat * ky;
    var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    var t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
    var qx = ax + t * dx, qy = ay + t * dy;
    return { along: cum[i - 1] + t * (cum[i] - cum[i - 1]), offset: Math.sqrt((px - qx) * (px - qx) + (py - qy) * (py - qy)) };
  }
  /** Built once per route: the route thinned to a point every ~0.1 mile, and a grid of which pieces cross each cell. */
  function gridOf(model) {
    if (model._grid) return model._grid;
    var P = model.pts, C = model.cum, pts = [P[0]], cum = [C[0]];
    for (var i = 1; i < P.length; i++) if (C[i] - cum[cum.length - 1] >= 0.1 || i === P.length - 1) { pts.push(P[i]); cum.push(C[i]); }
    var g = {};
    for (i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i];
      var x0 = Math.floor(Math.min(a.lng, b.lng) / CELL), x1 = Math.floor(Math.max(a.lng, b.lng) / CELL);
      var y0 = Math.floor(Math.min(a.lat, b.lat) / CELL), y1 = Math.floor(Math.max(a.lat, b.lat) / CELL);
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) { var k = x * 100000 + y; (g[k] || (g[k] = [])).push(i); }
    }
    var G = { pts: pts, cum: cum, cells: g, stamp: new Int32Array(pts.length), q: 0 };
    try { Object.defineProperty(model, '_grid', { value: G, enumerable: false }); } catch (e) { model._grid = G; }
    return G;
  }
  // Geometry is immutable (as for gridOf). Forecasts often project the same
  // station/polyline points repeatedly; speed/traffic changes do not move them.
  // Separate cumulative-distance arrays can scale route miles differently.
  var projections = new WeakMap();
  function project(model, p) {
    if (!model.cum || typeof model.cum !== 'object' || !Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return project0(model, p);
    var byDistance = projections.get(model.pts);
    if (!byDistance) { byDistance = new WeakMap(); projections.set(model.pts, byDistance); }
    var memo = byDistance.get(model.cum);
    if (!memo) { memo = new Map(); byDistance.set(model.cum, memo); }
    var key = p.lat + ',' + p.lng, found = memo.get(key);
    if (!found) {
      found = project0(model, p);
      if (memo.size >= 16384) memo.delete(memo.keys().next().value);
      memo.set(key, found);
    }
    return { along: found.along, offset: found.offset };
  }
  function project0(model, p) {
    var best = { along: 0, offset: Infinity };
    if (model.pts.length < 2) return model.pts.length ? { along: 0, offset: hav(model.pts[0], p) } : best;
    var kx = 69.17 * Math.cos(p.lat * Math.PI / 180), ky = 69.0, i;
    if (model.pts.length < 3000) {
      for (i = 1; i < model.pts.length; i++) { var r = segDist(model.pts, model.cum, i, p, kx, ky); if (r.offset < best.offset) best = r; }
      return best;
    }
    var G = gridOf(model), pts = G.pts, cum = G.cum, cx = Math.floor(p.lng / CELL), cy = Math.floor(p.lat / CELL), q = ++G.q;
    var cellMi = CELL * Math.min(kx, ky);
    for (var ring = 0; ring <= 6; ring++) {
      for (var x = cx - ring; x <= cx + ring; x++) for (var y = cy - ring; y <= cy + ring; y++) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring) continue;
        var list = G.cells[x * 100000 + y]; if (!list) continue;
        for (var j = 0; j < list.length; j++) {
          var si = list[j]; if (G.stamp[si] === q) continue; G.stamp[si] = q;
          var r2 = segDist(pts, cum, si, p, kx, ky); if (r2.offset < best.offset) best = r2;
        }
      }
      if (best.offset <= ring * cellMi) return best;      // nothing in a farther ring can be closer
    }
    if (best.offset <= 6 * cellMi) return best;
    // far from the route: coarse pass over every k-th point, then the exact pieces around the closest one
    var k = Math.ceil(pts.length / 1500), bi = 0, bd = Infinity;
    for (var c = 0; c < pts.length; c += k) { var d = hav(pts[c], p); if (d < bd) { bd = d; bi = c; } }
    for (i = Math.max(1, bi - 2 * k); i < Math.min(pts.length, bi + 2 * k + 1); i++) { var r3 = segDist(pts, cum, i, p, kx, ky); if (r3.offset < best.offset) best = r3; }
    return best;
  }

  /** Each leg of a trip with stops in between as its own piece of route (miles stay trip miles). null for one leg. */
  function legModels(model) {
    if (model._legs !== undefined) return model._legs;
    var ends = model.legEnds || [], out = null;
    if (ends.length > 1) {
      out = []; var a = 0;
      ends.forEach(function (b, i) {
        if (i === ends.length - 1) b = model.totalMi;
        var pts = [], cum = [];
        for (var k = 0; k < model.pts.length; k++) if (model.cum[k] >= a - 0.01 && model.cum[k] <= b + 0.01) { pts.push(model.pts[k]); cum.push(model.cum[k]); }
        out.push({ pts: pts, cum: cum, from: a, to: b }); a = b;
      });
    }
    try { Object.defineProperty(model, '_legs', { value: out, enumerable: false }); } catch (e) { model._legs = out; }
    return out;
  }
  /**
   * Where a station sits on the trip — once per leg it's near. A round trip on the same roads passes a station twice
   * (out and back), so it's a candidate at both miles. [{along, offset, leg}] within maxOff miles.
   */
  function projectLegs(model, p, maxOff) {
    var L = legModels(model);
    if (!L) { var r = project(model, p); return r.offset <= maxOff ? [{ along: r.along, offset: r.offset, leg: 0 }] : []; }
    var out = [];
    L.forEach(function (sm, i) { if (sm.pts.length < 2) return; var r2 = project(sm, p); if (r2.offset <= maxOff) out.push({ along: r2.along, offset: r2.offset, leg: i }); });
    return out;
  }
  /** Is this search piece on roads an earlier leg already covers (the way back on a round trip)? Then it needn't be searched again. */
  function coveredBefore(model, ch) {
    var L = legModels(model); if (!L) return false;
    var n = 0, hit = 0;
    for (var d = ch.fromMi; d <= ch.toMi; d += 5) {
      // each point counts as covered only if it's on a later leg and an earlier leg runs right by it
      var li = 0, p = model.pointAt(d); n++;
      L.forEach(function (sm, i) { if (d >= sm.from) li = i; });
      for (var j = 0; j < li; j++) if (L[j].pts.length > 1 && project(L[j], p).offset < 0.5) { hit++; break; }
    }
    return n > 0 && hit / n >= 0.9;
  }

  /** Split the route into ~chunkMi pieces (with a little overlap) for along-route searches. */
  function chunks(model, chunkMi) {
    var out = [], n = Math.max(1, Math.ceil(model.totalMi / chunkMi)), size = model.totalMi / n;
    for (var c = 0; c < n; c++) {
      var a = Math.max(0, c * size - 3), b = Math.min(model.totalMi, (c + 1) * size + 3), seg = [];
      for (var i = 0; i < model.pts.length; i++) if (model.cum[i] >= a && model.cum[i] <= b) seg.push(model.pts[i]);
      if (seg.length < 2) seg = [model.pointAt(a), model.pointAt(b)];
      out.push({ fromMi: a, toMi: b, start: seg[0], polyline: encodePolyline(seg) });
    }
    return out;
  }

  /** Points every stepMi along the route (for brand store-finders that search by location). */
  function samplePoints(model, stepMi) {
    var out = [], n = Math.max(1, Math.round(model.totalMi / stepMi));
    for (var i = 0; i <= n; i++) out.push(model.pointAt(model.totalMi * i / n));
    return out;
  }

  // ---------------- optimizer ----------------

  /**
   * opts: {model, cands:[{id, d, detourMi, detourMin, price, ...}], startGal, capGal, bufferGal, arriveGal,
   *        fillUp:bool, stopPenalty:$, timeValue:$/hr, stopMinutes, refPrice}
   * cost overrides for the baseline: priceFn(c), stopCostFn(c)
   */
  function legPolicy(o,d){return (o.legPolicies||[]).find(function(p){return d>=p.from-1e-7&&d<=p.to+1e-7;})||o;}
  // 0.0.642 (owner: "filling up near the end did not work for this trip"): a destination set to "Fill up near the end"
  // (o.lastFull, o.fullLegsAt) only asked that the last stop before it fill the tank, wherever that was. An automatic
  // sweep at shortest time with a 1-minute detour filled up 471 mi early. o.fillNearMi (the trip's "Top-up within", 20 mi)
  // = the filling stop must be within that many route miles of the destination when some station is; those stations
  // stay usable up to o.fillNearDetourMin (your own max extra time) whatever detour a sweep tries.
  function fillDests(o) {
    var out = (o.fullLegsAt || []).filter(function (d) { return Number.isFinite(d); });
    if (o.lastFull && o.model) out.push(o.model.totalMi);
    return out;
  }
  function nearFill(o, c) {
    var mi = o.fillNearMi; if (!(mi > 0) || !c || !Number.isFinite(c.d)) return false;
    return fillDests(o).some(function (d) { return c.d <= d + 1e-9 && d - c.d <= mi + 1e-9; });
  }
  /** Within the detour limit at c's mile, or a station "Fill up near the end" may use (nearFill, up to your own limit). */
  function detourOk(o, c) {
    var lim = legPolicy(o, c.d).maxDetourMin, det = c.detourMin || 0;
    if (lim == null || det <= lim) return true;
    return nearFill(o, c) && (o.fillNearDetourMin == null || det <= o.fillNearDetourMin);
  }
  // nearIn[j]: a fill destination j has a station within o.fillNearMi before it (since the previous boundary)
  function nearBefore(o, nodes, isStop, isBoundary, isFill) {
    var mi = o.fillNearMi;
    return nodes.map(function (n, j) {
      if (!(mi > 0) || !isFill(n, j)) return false;
      for (var k = j - 1; k >= 0; k--) { var x = nodes[k]; if (n.d - x.d > mi + 1e-9) break; if (isStop(x)) return true; if (k === 0 || isBoundary(x)) break; }
      return false;
    });
  }
  // Destination AC charging: nameplate/onboard limit, losses, and a clearly generic near-full tail.
  // Not an assertion that AC has the same 80% slowdown as DC fast charging.
  function destinationCharge(e,arrival,cap){
    arrival=Math.max(0,Math.min(cap,arrival));var efficiency=.9,kw=Math.max(.1,+e.kw||1.4)*efficiency,limit=Math.max(arrival,Math.min(cap,e.limit==null?cap:+e.limit)),target=Math.max(arrival,Math.min(limit,e.target==null?cap:+e.target)),energy=arrival,minutes=0,left=e.mode==='time'?Math.max(0,+e.minutes||0):Infinity;
    var bands=[{end:cap*.9,kw:kw},{end:cap*.98,kw:kw*.5},{end:cap,kw:kw*.25}];
    if(e.level==='dc'&&e.curve&&e.curve.length){
      bands=Array.from({length:20},function(_,i){return {end:cap*(i+1)/20,kw:Math.min(kw,curveKw(e.curve,(i+.5)/20)*efficiency)};});
    }
    bands.forEach(function(b){var to=Math.min(e.mode==='time'?limit:target,b.end);if(to<=energy||left<=0)return;var rate=b.kw,buy=Math.min(to-energy,left*rate/60),time=buy/rate*60;energy+=buy;minutes+=time;left-=time;});
    var added=Math.max(0,energy-arrival);return {arriveGal:arrival,departGal:energy,buyGal:added,gridKWh:added/efficiency,cost:added/efficiency*Math.max(0,+e.price||0),minutes:e.mode==='time'?Math.max(0,+e.minutes||0):minutes,estimated:true};
  }
  function purchasePrice(s){return s.propulsion&&s.propulsion.ok&&s.buyGal>0?s.propulsion.cost/s.buyGal:s.c.price;}
  function purchases(p){return (p.stops||[]).map(function(s){return {d:s.c.d,arriveGal:s.arriveGal,buyGal:s.buyGal,price:purchasePrice(s),destination:false};}).concat((p.destinationCharges||[]).map(function(c){return {d:c.d,arriveGal:c.arriveGal,buyGal:c.buyGal,price:c.buyGal>0?c.cost/c.buyGal:0,destination:true};})).sort(function(a,b){return a.d-b.d||Number(a.destination)-Number(b.destination);});}
  // Check reserves at leg boundaries even when there is no fuel stop there.
  function reserveBetween(o,from,to,base,detourEnd,galTo){
    var need=base,gal=galTo||function(d){return o.model.galTo(d);};
    (o.legPolicies||[]).forEach(function(p,i,ps){
      if(p.to<=from+1e-7||p.to>=to-1e-7)return;
      var reserve=Math.max(p.bufferGal||0,ps[i+1]&&ps[i+1].bufferGal||0);
      need=Math.max(need,reserve-(gal(to)-gal(p.to))-(detourEnd||0));
    });
    return Math.max(0,need);
  }
  // Boundary fuel is invariant during a plan. Avoid reintegrating the entire
  // route (and speed overrides) for every candidate-pair transition.
  function reserveChecker(o){
    var boundaries=(o.legPolicies||[]).map(function(p,i,ps){return {d:p.to,gal:o.model.galTo(p.to)+Math.max(p.bufferGal||0,ps[i+1]&&ps[i+1].bufferGal||0)};});
    return function(from,to,base,detourEnd,galTo){var need=base;for(var i=0;i<boundaries.length;i++){var p=boundaries[i];if(p.d>from+1e-7&&p.d<to-1e-7)need=Math.max(need,p.gal-galTo-(detourEnd||0));}return Math.max(0,need);};
  }
  // EV charging time on the car's curve (o.chargeCurve {points [[SOC %, kW]], acKw}, from ChargeCurve.forCar): T[g] =
  // minutes from empty to level g at this charger, so a stop from f to g takes T[g] - T[f]. Power = the lower of the
  // car's curve and the charger (shared power scales it); AC tapers above 90%. A stop low in the battery charges faster
  // than the same energy near the top, so "fastest" plans can choose more, shorter stops.
  function curveKw(p,soc){var pct=Math.max(0,Math.min(100,soc*100));if(pct<=p[0][0])return p[0][1];for(var i=1;i<p.length;i++)if(pct<=p[i][0])return p[i-1][1]+(p[i][1]-p[i-1][1])*(pct-p[i-1][0])/Math.max(1e-9,p[i][0]-p[i-1][0]);return p[p.length-1][1];}
  function chargeTimes(o,step,levels){
    var cc=o.chargeCurve;if(!cc||!Array.isArray(cc.points)||cc.points.length<2||o.fuelKind!=='ev'||!(o.capGal>0))return null;
    var pts=cc.points,ac=+cc.acKw||7.2,memo={};
    return function(c){
      var dc=c.chargeLevel?c.chargeLevel==='dc_fast':(+c.stationKw||0)>=20,kw=+c.stationKw||0;
      if(!(kw>0)){if(!(c.kw>0))return null;kw=c.kw/(dc?.7:.9);}
      var share=+c.powerShare>0&&+c.powerShare<=1?+c.powerShare:1,key=(dc?'d':'a')+kw*share;
      if(memo[key])return memo[key];
      var t=new Float64Array(levels+1),eta=dc?.93:.9;
      for(var l=0;l<levels;l++){var soc=(l+.5)*step/o.capGal,pw=dc?Math.min(curveKw(pts,soc),kw*share*.98):Math.min(ac,kw)*(soc>.9?Math.max(.2,(1-soc)/.1):1);t[l+1]=t[l]+step/(Math.max(.1,pw)*eta)*60;}
      return memo[key]=t;
    };
  }
  /** "Only stop when it's worth filling" (owner, 0.0.632; minfill.js): o.minFill {mode 'gauge'|'gal'|'pct', value}. A stop
   *  may buy fuel only when you arrive with the tank at or below the gauge level (value 0..1), or with at least value
   *  gallons / value % of the tank empty, and must buy at least that empty space (Cheapest overall too: no 0.4 gal
   *  top-ups). A hard rule on every stop, both fill modes. Returns the most fuel you may arrive with, or Infinity. */
  function minFillMax(o) {
    var m = o.minFill, cap = o.capGal, v = m && +m.value; if (!m || !(cap > 0) || !Number.isFinite(v)) return Infinity;
    if (m.mode === 'gal') return Math.max(0, cap - v);
    if (m.mode === 'pct') return Math.max(0, cap * (1 - Math.min(100, Math.max(0, v)) / 100));
    return Math.max(0, Math.min(1, v)) * cap;
  }
  function minFillLevel(o, step, levels) { var m = minFillMax(o); return m === Infinity ? levels : Math.min(levels, Math.floor(m / step + 1e-9)); }
  /** "Let my other fill rules override this" (owner, 0.0.633; on unless minFill.rulesWin === false): the stop a fill rule
   *  asks for may ignore the minimum fill: the last stop before a destination you fill up for ("Fill up near the end",
   *  each destination along the way set to fill) or keep extra miles for ("Extra to drive around there", o.extraAt /
   *  o.extraEndGal). Every other stop still follows it. Off: the rule gives way instead (plan(): rulesYielded). */
  function minFillRulesWin(o) { return !!(o.minFill && o.minFill.rulesWin !== false); }
  /** A stop away from the trip's preferred chains (restrooms.js) costs extra, so a preferred one wins when it's in reach. */
  function prefCost(o, c) { return o.preferChains && !o.preferChains[c.chain] && !preferFree(o, c) ? (o.preferPenalty || 0) : 0; }
  /** A stop within o.preferFreeMi route miles of the start or a destination (o.preferFreeAt) ignores the brand preference:
   *  you just left, or are about to reach, a restroom there, so the cheapest station is fine (owner, 0.0.625). */
  function preferFree(o, c) {
    var mi = o.preferFreeMi, at = o.preferFreeAt; if (!(mi > 0) || !at || !c || !Number.isFinite(c.d)) return false;
    for (var i = 0; i < at.length; i++) if (Math.abs(c.d - at[i]) <= mi + 1e-9) return true;
    return false;
  }
  // 0.0.616 (owner): "arrive with the most gas" split in two. o.lastFull = the final destination (the start again on a
  // round trip); o.fullLegsAt = the distances of the destinations along the way whose last stop before them fills the tank.
  // Those destinations become 'leg' nodes no hop may skip. If that leaves no plan at all, plan without them and say so.
  // Per destination (owner, after 0.0.619): each destination along the way is "fill up near the end" (o.fullLegsAt: [d]),
  // "extra to drive around there" (o.extraAt: [{d, gal}]: arrive with the buffer plus gal, which is then burned there) or
  // "keep what I have" (nothing).
  // A big tank (0.0.683): a semi's 120-240 gal in 0.1 gal steps over 1,000+ stations took minutes on a phone. First a rough
  // plan over every station in steps of 1/240 tank, then the usual exact one over the stations that could win: those near
  // the rough plan's stops, and the cheapest and handiest of every few miles. Anything the short list can't settle gets
  // every station at 0.1 gal, as before. Cars (up to 40 gal) and EVs aren't changed.
  var BIG_LEVELS = 400, ROUGH_LEVELS = 240, FEW = 120, AROUND = 30, SPREAD = 90;
  function optimize(o, priceFn, stopCostFn) {
    var step = o.step || .1;
    if (o.exact || o.cands.length <= FEW || o.capGal / step <= BIG_LEVELS + 1e-9 || (o.destinationCharges || []).length || o.chargeCurve) return optimizeAll(o, priceFn, stopCostFn);
    var rough = optimizeAll(Object.assign({}, o, { step: o.capGal / ROUGH_LEVELS }), priceFn, stopCostFn), given = rough.fullLegsSkipped || rough.fillNearSkipped;
    if (rough.ok && !given) {
      var fine = optimizeAll(Object.assign({}, o, { cands: shortList(o, rough.stops, priceFn, stopCostFn) }), priceFn, stopCostFn);
      if (fine.ok && !fine.fullLegsSkipped && !fine.fillNearSkipped) return fine;
    }
    return optimizeAll(o, priceFn, stopCostFn);
  }
  function shortList(o, stops, priceFn, stopCostFn) {
    var keep = new Set(), span = Math.max(1, o.model.totalMi / SPREAD), bins = new Map();
    stops.forEach(function (s) {
      var near = o.cands.filter(function (c) { return Math.abs(c.d - s.c.d) <= AROUND; }), fill = Math.max(1, s.buyGal), all = function (c) { return (priceFn ? priceFn(c) : c.price) * fill + (stopCostFn ? stopCostFn(c) : (c.detourMin || 0) * .05 + (c.detourMi || 0) * .3); };
      near.sort(function (a, b) { return all(a) - all(b); }).slice(0, 12).forEach(function (c) { keep.add(c); }); keep.add(s.c);
    });
    o.cands.forEach(function (c) {
      var k = Math.floor(c.d / span), b = bins.get(k); if (!b) bins.set(k, b = {});
      if (!b.p || c.price < b.p.price) b.p = c; if (!b.a || (c.detourMin || 0) < (b.a.detourMin || 0)) b.a = c;
      if (c.citgo && (!b.r || c.price - (c.citgo.extra || 0) < b.r.price - (b.r.citgo.extra || 0))) b.r = c;
    });
    bins.forEach(function (b) { ['p', 'a', 'r'].forEach(function (k) { if (b[k]) keep.add(b[k]); }); });
    return o.cands.filter(function (c) { return keep.has(c); });
  }
  function optimizeAll(o, priceFn, stopCostFn) {
    if (o.fillNearMi > 0) {   // no plan fills up that close: the old rule (any last stop fills the tank), and say so
      var r0 = optimize0(o, priceFn, stopCostFn); if (r0.ok) return r0;
      var far = optimize0(Object.assign({}, o, { fillNearMi: 0 }), priceFn, stopCostFn); if (!far.ok) return r0; far.fillNearSkipped = true; return far;
    }
    return optimize0(o, priceFn, stopCostFn);
  }
  function optimize0(o, priceFn, stopCostFn) {
    if (!legNodesOf(o).length) return optimize1(o, priceFn, stopCostFn);
    var r = optimize1(o, priceFn, stopCostFn); if (r.ok) return r;
    var x = optimize1(Object.assign({}, o, { fullLegsAt: null, extraAt: null }), priceFn, stopCostFn); if (x.ok) x.fullLegsSkipped = true; return x;
  }
  function legNodesOf(o, events) {
    var L = o.model.totalMi, out = [];
    var ok = function (d) { return Number.isFinite(d) && d > 1e-6 && d < L - 1e-6 && !(events || []).some(function (e) { return Math.abs(e.d - d) < 1e-6; }) && !out.some(function (y) { return Math.abs(y.d - d) < 1e-6; }); };
    (o.fullLegsAt || []).forEach(function (d) { if (ok(d)) out.push({ d: d, fill: true, extra: 0 }); });
    (o.extraAt || []).forEach(function (x) { if (x && x.gal > 0 && ok(x.d)) out.push({ d: x.d, fill: false, extra: x.gal }); });
    return out.sort(function (a, b) { return a.d - b.d; });
  }
  // stopIn[j]: some station lies between node j and the boundary before it (origin, a destination or a charging stop).
  function stopsBefore(nodes, isStop, isBoundary) {
    var out = [], seen = false;
    nodes.forEach(function (n, j) { out.push(seen); if (isStop(n)) seen = true; else if (j === 0 || isBoundary(n)) seen = false; });
    return out;
  }
  function optimize1(o, priceFn, stopCostFn) {
    // Ordinary Club discounts are linear when a tank cannot exceed the purchase
    // cap. Only actual monthly eligibility or a reachable cap needs reward states.
    var grain=o.step||.1,levels=Math.max(1,Math.round(o.capGal/grain)),maxBuy=(o.fillCap?Math.max(1,Math.min(levels,Math.round(o.fillCap/grain))):levels)*grain;
    if(o.objective!=='time'&&o.cands.some(function(c){return c.citgo&&(c.citgo.bit||c.citgo.cap<maxBuy-1e-9);}))return optimizeRewards(o,priceFn,stopCostFn);
    // o.step: the planning grain (0.1 gal; coarser for a big EV battery). o.fillCap: fill no higher than this at a stop
    // (EVs: 80% — charging slows to a crawl above it), though you may start the trip above it.
    var STEP = o.step || 0.1, model = o.model;
    var LV = Math.max(1, Math.round(o.capGal / STEP)), FL = o.fillCap ? Math.max(1, Math.min(LV, Math.floor(o.fillCap / STEP+1e-9))) : LV;
    var cands = o.cands.slice().sort(function (a, b) { return a.d - b.d; });
    var AM = minFillLevel(o, STEP, LV), EB = LV - AM;   // the most you may arrive with and still buy; the least you buy (minFillMax)
    var RW = EB > 0 && minFillRulesWin(o), bestFromR = [];   // rows without the minimum fill, for the stop a fill rule asks for
    var events=(o.destinationCharges||[]).filter(function(e){return e.d>0&&e.d<=model.totalMi;});
    var rank={origin:0,stop:0,leg:1,charge:2};
    var nodes = [{ kind: 'origin', d: 0 }].concat(cands.map(function (c) { return { kind: 'stop', d: c.d, c: c }; })).concat(events.map(function(e){return {kind:'charge',d:e.d,event:e};})).concat(legNodesOf(o,events).map(function(x){return {kind:'leg',d:x.d,fill:x.fill,extra:x.extra};})).sort(function(a,b){return a.d-b.d||rank[a.kind]-rank[b.kind];}).concat([{ kind: 'dest', d: model.totalMi }]);
    var stopIn = stopsBefore(nodes, function (n) { return n.kind === 'stop'; }, function (n) { return n.kind === 'leg' || n.kind === 'charge'; });
    var nearIn = nearBefore(o, nodes, function (n) { return n.kind === 'stop'; }, function (n) { return n.kind === 'leg' || n.kind === 'charge'; }, function (n) { return o.lastFull && n.kind === 'dest' || n.kind === 'leg' && n.fill; });
    var N = nodes.length, INF = 1e18;
    var lv = function (g) { return Math.round(g / STEP); };
    var start = Math.min(LV, Math.floor(o.startGal / STEP + 1e-9));
    var buf = Math.ceil(o.bufferGal / STEP - 1e-9), arr = Math.ceil(o.arriveGal / STEP - 1e-9);
    // o.firstDip: no plan keeps the buffer on the way to the first station (you're already low), so let that
    // first hop dip toward empty instead of failing outright. plan() retries with it only when it has to.
    var firstMin = o.firstDip ? 0 : buf;
    // c.timeCost: what the time to put one unit in costs you here (EV charging: slower chargers cost more of your time)
    var price = priceFn || function (c) { return c.price + (c.timeCost || 0); };
    // Extra time has to pay for itself: every stop must save at least stopPenalty, and leaving the road for a
    // station (more than ~1.5 min of detour) must save at least detourPenalty more than staying on the route.
    var stopCost = stopCostFn || function (c) {
      return (o.stopPenalty || 0) + (c.penalty || 0) + prefCost(o, c) + Math.max(0,+c.sessionFee||0) + ((c.detourMin || 0) > 1.5 ? (o.detourPenalty || 0) : 0) +
        (o.timeValue || 0) * ((c.detourMin || 0) + (o.stopMinutes || 0)) / 60;
    };
    var detGal = function (n) { return n.kind === 'stop' ? (n.c.detourMi || 0) * model.cityGpm : 0; };
    var routeGal = nodes.map(function (n) { return model.galTo(n.d); }),reserveAt=reserveChecker(o);

    // charging minutes on the curve: the objective when time is what's optimized, else a tie-break between equal costs
    var CT=chargeTimes(o,STEP,LV),TW=o.objective==='time'?1:1e-6;
    var dp = [], par = [], bestFrom = [], RB = N * (LV + 1);   // par codes >= RB: the hop used the rule row (bestFromR)
    for (var i = 0; i < N; i++) { dp.push(new Float64Array(LV + 1).fill(INF)); par.push(new Int32Array(LV + 1).fill(-1)); }
    dp[0][start] = 0;
    var reachMi = 0;

    for (i = 0; i < N - 1; i++) {
      var row = dp[i], best = new Float64Array(LV + 1).fill(INF), from = new Int16Array(LV + 1).fill(-1), any = false, bestR = null, fromR = null, g;
      if (nodes[i].kind === 'stop') {
        var p = price(nodes[i].c), Tc = CT ? CT(nodes[i].c) : null;
        var tAt = function (g) { return Tc ? TW * Tc[g] : 0; };
        // what leaving here with g costs: arrive at or below am and buy at least eb (am = LV, eb = 0: no minimum fill)
        var buyRow = function (am, eb, best, from) {
          var runBest = INF, runF = -1, f, g;
          if (o.fillUp) {
            for (f = 0; f <= LV; f++) if (row[f] < INF) {
              if (f > FL) { if (row[f] < best[f]) { best[f] = row[f]; from[f] = f; } continue; }   // already above the fill cap
              if (f > am) continue;   // not low enough to be worth filling: this stop can't be used at this level
              var v = row[f] + (FL - f) * STEP * p + tAt(FL) - tAt(f);
              if (v < best[FL]) { best[FL] = v; from[FL] = f; }
            }
          } else {
            for (g = 0; g <= LV; g++) {
              if (g > FL) { if (row[g] < INF) { best[g] = row[g]; from[g] = g; } continue; }   // above the fill cap: no buying
              // min over f<=g of row[f] - f*STEP*p - T(f), then + g*STEP*p + T(g) (curve time stays separable)
              var fa = g - eb;   // a purchase from fa (at or below am) up to g buys at least eb
              if (fa >= 0 && fa <= am && row[fa] < INF && row[fa] - fa * STEP * p - tAt(fa) < runBest) { runBest = row[fa] - fa * STEP * p - tAt(fa); runF = fa; }
              if (runF >= 0) { best[g] = runBest + g * STEP * p + tAt(g); from[g] = runF; }
            }
          }
        };
        buyRow(AM, EB, best, from);
        if (RW) { bestR = new Float64Array(LV + 1).fill(INF); fromR = new Int16Array(LV + 1).fill(-1); buyRow(LV, 0, bestR, fromR); }
      } else if(nodes[i].kind==='charge'){
        for(var f=0;f<=LV;f++)if(row[f]<INF){var charged=destinationCharge(nodes[i].event,f*STEP,o.capGal),depart=Math.max(f,Math.min(LV,Math.floor(charged.departGal/STEP+1e-9))),cost=o.objective==='time'?charged.minutes:(depart-f)*STEP/.9*Math.max(0,+nodes[i].event.price||0);if(row[f]+cost<best[depart]){best[depart]=row[f]+cost;from[depart]=f;}}
      } else { var ex = nodes[i].kind === 'leg' && nodes[i].extra > 0 ? Math.ceil(nodes[i].extra / STEP - 1e-9) : 0;   // driving around there burns the extra
        for (g = ex; g <= LV; g++) { best[g - ex] = row[g]; from[g - ex] = g; } }
      bestFrom.push(from); bestFromR.push(fromR);
      var firstFuel=LV+1,lastFuel=-1;
      for (g = 0; g <= LV; g++) if (best[g] < INF || bestR && bestR[g] < INF) { any = true;firstFuel=Math.min(firstFuel,g);lastFuel=g; }
      if (!any) continue;
      reachMi = Math.max(reachMi, nodes[i].d);

      for (var j = i + 1; j < N; j++) {
        if(j>i+1&&(nodes[j-1].kind==='charge'||nodes[j-1].kind==='leg'))break; // a destination with charging or a fill-up is mandatory; never teleport past it
        var legFill = nodes[j].kind === 'leg' && nodes[j].fill, fillJ = nodes[i].kind === 'stop' && (o.lastFull && nodes[j].kind === 'dest' || legFill);
        if ((o.lastFull && nodes[j].kind === 'dest' || legFill) && stopIn[j] && nodes[i].kind !== 'stop') continue;   // must stop to fill
        if (nearIn[j] && nodes[j].d - nodes[i].d > o.fillNearMi + 1e-9) continue;   // ... near the end (fillNearMi)
        var burnG = routeGal[j] - routeGal[i] + detGal(nodes[i]) / 2 + detGal(nodes[j]) / 2;
        var burn = Math.ceil(burnG / STEP - 1e-9);
        if (routeGal[j] - routeGal[i] > o.capGal) break;              // beyond a full tank: stop looking
        var reserve=(nodes[j].kind==='dest'?o.arriveGal:i===0&&o.firstDip?0:legPolicy(o,nodes[j].d).bufferGal)+(nodes[j].kind==='leg'?nodes[j].extra||0:0);
        var minA=Math.ceil(reserveAt(nodes[i].d,nodes[j].d,reserve,detGal(nodes[j])/2,routeGal[j])/STEP-1e-9);
        if (LV - burn < minA) continue;
        var add = nodes[j].kind === 'stop' ? stopCost(nodes[j].c) : 0;
        var credit = nodes[j].kind === 'dest' ? (o.refPrice || 0) * STEP : 0;
        // "arrive with the most gas": you asked for the final fill-up, so it doesn't have to clear the per-stop threshold
        if (fillJ) add -= (o.stopPenalty || 0);
        var dj = dp[j], pj = par[j];
        var gLo = Math.max(burn + minA,firstFuel);
        if (fillJ) gLo = FL;   // last stop fills the tank
        // the stop a fill rule asks for: may ignore the minimum fill (minFillRulesWin)
        var useR = !!bestR && (fillJ || nodes[j].kind === 'leg' && nodes[j].extra > 0 || nodes[j].kind === 'dest' && o.extraEndGal > 0), src = useR ? bestR : best;
        for (g = gLo; g <= lastFuel; g++) {
          if (src[g] >= INF) continue;
          var f2 = g - burn, val = src[g] + add - f2 * credit;
          if (val < dj[f2]) { dj[f2] = val; pj[f2] = i * (LV + 1) + g + (useR ? RB : 0); }
        }
      }
    }
    bestFrom.push(null);

    var last = N - 1, bestF = -1, bestV = INF;
    for (var f3 = 0; f3 <= LV; f3++) if (dp[last][f3] < bestV) { bestV = dp[last][f3]; bestF = f3; }
    if (bestF < 0) return { ok: false, reachMi: reachMi, nodes: nodes };

    // walk back
    var stops = [], charges=[], cur = last, curF = bestF;
    while (cur > 0) {
      var code = par[cur][curF], viaR = code >= RB; if (viaR) code -= RB;
      var pi = Math.floor(code / (LV + 1)), pg = code % (LV + 1);
      var pf = (viaR ? bestFromR : bestFrom)[pi][pg];
      if (nodes[pi].kind === 'stop') { var Tw = CT ? CT(nodes[pi].c) : null; stops.unshift(Object.assign({ c: nodes[pi].c, arriveGal: pf * STEP, departGal: pg * STEP, buyGal: (pg - pf) * STEP }, Tw ? { curveMin: Tw[pg] - Tw[pf] } : {},
        viaR && (pf > AM || pg - pf < EB) ? { minFillRule: ruleOf(o, nodes[cur], nodes[cur].kind === 'dest') } : {})); }
      if(nodes[pi].kind==='charge'){var e=nodes[pi].event,ch=destinationCharge(e,pf*STEP,o.capGal);ch.departGal=pg*STEP;ch.buyGal=(pg-pf)*STEP;ch.gridKWh=ch.buyGal/.9;ch.cost=ch.gridKWh*Math.max(0,+e.price||0);charges.unshift(Object.assign(ch,{d:e.d,index:e.index,label:e.label,level:e.level,kw:e.kw,price:e.price}));}
      cur = pi; curF = pf;
    }
    return { ok: true, stops: stops,destinationCharges:charges, arriveGal: bestF * STEP, objective: bestV };
  }
  /** Why a stop below the minimum fill was allowed (stop.minFillRule): the rule at the destination it drives to.
   *  {kind 'fill' | 'extra', end: the final destination, d: its route mile}. */
  function ruleOf(o, n, end) { return { kind: end ? (o.lastFull ? 'fill' : 'extra') : (n.fill ? 'fill' : 'extra'), end: !!end, d: n.d }; }

  // A purchase's effective average price, including the 30-gallon Club cap. Never mutate a
  // shared candidate: alternative routes/sweeps must not consume each other's hypothetical reward.
  function purchaseQuote(c,gal,monthly){
    if(!c.citgo||!(gal>0))return {c:c,cost:gal*c.price+(gal>0?Math.max(0,+c.sessionFee||0):0)};
    var r=c.citgo,discount=r.ordinary+(monthly?r.extra:0),factor=Math.min(gal,r.cap)/gal;
    var price=r.price-discount*factor,yes=monthly?r.bonus:r.normal,no=r.none;
    var steps=yes.steps.map(function(s){var base=no.steps.find(function(x){return x.label===s.label;});return Object.assign({},s,{amount:(base?base.amount:0)*(1-factor)+s.amount*factor});});
    var calc=Object.assign({},yes,{final:price,steps:steps,notes:(yes.notes||[]).concat(gal>r.cap?['Club CITGO rewards apply only to the first 30 gallons; shown price is the purchase average.']:[])});
    return {c:Object.assign({},c,{price:price,calc:calc}),cost:gal*price};
  }
  // Four reward states per fuel level (Tuesday/Friday used in this month). Month changes reset
  // the path's bits; already-redeemed rewards are omitted by Pricing.tripPrice. Positive purchases
  // consume the first eligible reward automatically, including a small partial fill. Zero buys don't.
  function optimizeRewards(o,priceFn,stopCostFn){
    var step=o.step||0.1,m=o.model,lv=Math.max(1,Math.round(o.capGal/step)),fl=o.fillCap?Math.max(1,Math.min(lv,Math.round(o.fillCap/step))):lv,w=lv+1,size=4*w,inf=1e18;
    var cs=o.cands.slice().sort(function(a,b){return a.d-b.d;}),nodes=[{d:0}].concat(cs.map(function(c){return {d:c.d,c:c};}).concat(legNodesOf(o).map(function(x){return {d:x.d,leg:true,fill:x.fill,extra:x.extra};})).sort(function(a,b){return a.d-b.d||(a.leg?1:0)-(b.leg?1:0);}),[{d:m.totalMi}]),n=nodes.length;
    var stopIn=stopsBefore(nodes,function(x){return !!x.c;},function(x){return !!x.leg;});
    var nearIn=nearBefore(o,nodes,function(x){return !!x.c;},function(x){return !!x.leg;},function(x,j){return o.lastFull&&j===nodes.length-1||!!(x.leg&&x.fill);});
    var dp=nodes.map(function(){return new Float64Array(size).fill(inf);}),par=nodes.map(function(){return new Int32Array(size).fill(-1);}),from=[];
    var rg=nodes.map(function(x){return m.galTo(x.d);}),reserveAt=reserveChecker(o),det=function(i){return nodes[i].c?(nodes[i].c.detourMi||0)*m.cityGpm/2:0;};
    var period=function(i){return nodes[i].c&&(nodes[i].c.rewardMonth||(nodes[i].c.citgo||{}).period);};
    var am0=minFillLevel(o,step,lv),eb0=lv-am0,RW=eb0>0&&minFillRulesWin(o),fromR=[],RB=n*size,start=Math.min(lv,Math.floor(o.startGal/step+1e-9)),buf=Math.ceil(o.bufferGal/step-1e-9),arr=Math.ceil(o.arriveGal/step-1e-9),reach=0;
    dp[0][start]=0;
    for(var i=0;i<n-1;i++){
      var row=dp[i],best=new Float64Array(size).fill(inf),src=new Int32Array(size).fill(-1),c=nodes[i].c,bestR=null,srcR=null,tb=best,ts=src;
      function put(mask,g,val,f){var ix=mask*w+g;if(val<tb[ix]){tb[ix]=val;ts[ix]=f;}}
      // the purchases at this node with a minimum fill (am, eb), and again without it for the stop a fill rule asks for
      function fillRow(am,eb){for(var mask=0;mask<4;mask++){
        var off=mask*w;
        if(!c){var ex=nodes[i].leg&&nodes[i].extra>0?Math.ceil(nodes[i].extra/step-1e-9):0;for(var g=ex;g<=lv;g++)if(row[off+g]<inf)put(mask,g-ex,row[off+g],off+g);continue;}
        var r=c.citgo,eligible=!!(r&&r.bit&&!(mask&r.bit)),outMask=eligible?mask|r.bit:mask;
        var scale=priceFn?priceFn(c)/c.price:1,fullPrice=r?r.price*scale:c.price*scale+(c.timeCost||0),discount=r?(r.ordinary+(eligible?r.extra:0))*scale:0;
        var cap=r?Math.max(0,Math.floor(r.cap/step+1e-9)):lv,cheap=fullPrice-discount;
        function cost(q){return q*step*fullPrice-Math.min(q*step,r?r.cap:0)*discount;}
        if(o.fillUp){
          for(var f=0;f<=lv;f++)if(row[off+f]<inf&&(f<=am||f>fl)){var to=Math.max(f,fl),q=to-f;put(q?outMask:mask,to,row[off+f]+cost(q),off+f);}
        }else{
          // Sliding minimum for purchases <=30 gal, running minimum beyond the cap: O(fuel levels),
          // not a quadratic quantity loop for every station and every buffer/speed sweep.
          var deque=[],head=0,oldBest=inf,oldF=-1;
          for(g=0;g<=lv;g++){
            if(row[off+g]<inf&&(eb===0||g>fl))put(mask,g,row[off+g],off+g);   // passing by without buying (not with a minimum fill)
            if(g>fl)continue;
            var add=g-Math.max(1,eb);
            if(add>=0&&add<=am&&row[off+add]<inf){var v=row[off+add]-add*step*cheap;while(deque.length>head&&deque[deque.length-1].v>=v)deque.pop();deque.push({f:add,v:v});}
            while(head<deque.length&&deque[head].f<g-cap)head++;
            if(head<deque.length)put(outMask,g,deque[head].v+g*step*cheap,off+deque[head].f);
            var old=g-cap-1;
            if(old>=0&&old<=am&&old<=g-eb&&row[off+old]<inf&&row[off+old]-old*step*fullPrice<oldBest){oldBest=row[off+old]-old*step*fullPrice;oldF=old;}
            if(oldF>=0)put(outMask,g,oldBest+g*step*fullPrice-(r?r.cap:0)*discount,off+oldF);
          }
        }
      }}
      fillRow(am0,eb0);
      if(RW&&c){bestR=tb=new Float64Array(size).fill(inf);srcR=ts=new Int32Array(size).fill(-1);fillRow(lv,0);}
      from[i]=src;fromR[i]=srcR;
      var lows=[w,w,w,w],highs=[-1,-1,-1,-1],active=false,mask,g;
      for(mask=0;mask<4;mask++)for(g=0;g<=lv;g++)if(best[mask*w+g]<inf||bestR&&bestR[mask*w+g]<inf){lows[mask]=Math.min(lows[mask],g);highs[mask]=g;active=true;}
      if(!active)continue;reach=Math.max(reach,nodes[i].d);
      for(var j=i+1;j<n;j++){
        if(j>i+1&&nodes[j-1].leg)break;
        var dest=j===n-1,fillAt=o.lastFull&&dest||!!(nodes[j].leg&&nodes[j].fill);if(fillAt&&stopIn[j]&&!c)continue;if(nearIn[j]&&nodes[j].d-nodes[i].d>o.fillNearMi+1e-9)continue;
        if(rg[j]-rg[i]>o.capGal)break;
        var burn=Math.ceil((rg[j]-rg[i]+det(i)+det(j))/step-1e-9),reserve=(dest?o.arriveGal:i===0&&o.firstDip?0:legPolicy(o,nodes[j].d).bufferGal)+(nodes[j].leg?nodes[j].extra||0:0);
        var min=Math.ceil(reserveAt(nodes[i].d,nodes[j].d,reserve,det(j),rg[j])/step-1e-9);
        if(lv-burn<min)continue;
        var cj=nodes[j].c,pen=cj?(stopCostFn?stopCostFn(cj):(o.stopPenalty||0)+(cj.penalty||0)+prefCost(o,cj)+((cj.detourMin||0)>1.5?(o.detourPenalty||0):0)+(o.timeValue||0)*((cj.detourMin||0)+(o.stopMinutes||0))/60):0;
        if(fillAt&&c)pen-=o.stopPenalty||0;
        var lo=fillAt&&c?fl:burn+min;
        var resetPeriod=period(i)&&period(j)&&period(i)!==period(j);
        var useR=!!bestR&&(fillAt||nodes[j].leg&&nodes[j].extra>0||dest&&o.extraEndGal>0),bs=useR?bestR:best;   // a fill rule's stop (minFillRulesWin)
        for(mask=0;mask<4;mask++)for(g=Math.max(lo,lows[mask]);g<=highs[mask];g++){
          var bi=mask*w+g;if(bs[bi]>=inf)continue;
          var nextMask=resetPeriod?0:mask,f2=g-burn,ix=nextMask*w+f2,val=bs[bi]+pen-(dest?f2*step*(o.refPrice||0):0);
          if(val<dp[j][ix]){dp[j][ix]=val;par[j][ix]=i*size+bi+(useR?RB:0);}
        }
      }
    }
    var last=n-1,bestIx=-1,bestVal=inf;
    for(var x=0;x<size;x++)if(dp[last][x]<bestVal){bestVal=dp[last][x];bestIx=x;}
    if(bestIx<0)return {ok:false,reachMi:reach,nodes:nodes};
    var stops=[],cur=last,curIx=bestIx;
    while(cur>0){var code=par[cur][curIx],viaR=code>=RB;if(viaR)code-=RB;var pi=Math.floor(code/size),pg=code%size,pf=(viaR?fromR:from)[pi][pg],candidate=nodes[pi].c;
      if(candidate){var buy=(pg%w-pf%w)*step,reward=candidate.citgo,redeem=buy>0&&reward&&reward.bit&&!(Math.floor(pf/w)&reward.bit);
        stops.unshift(Object.assign({c:candidate,arriveGal:pf%w*step,departGal:pg%w*step,buyGal:buy,citgoRedemption:redeem?{kind:reward.kind,month:reward.period}:null},
          viaR&&(pf%w>am0||pg%w-pf%w<eb0)?{minFillRule:ruleOf(o,nodes[cur],cur===n-1)}:{}));}
      cur=pi;curIx=pf;
    }
    return {ok:true,stops:stops,arriveGal:bestIx%w*step,objective:bestVal,rewards:true};
  }

  function evaluate(o, res) {
    var buy = 0, cost = 0, det = 0, detMin = 0;
    res.stops.forEach(function (s) {
      var quote=purchaseQuote(s.c,s.buyGal,!!s.citgoRedemption);s.c=quote.c;
      s.cost = s.propulsion&&s.propulsion.ok?s.propulsion.cost:quote.cost; buy += s.buyGal; cost += s.cost; det += s.c.detourMi || 0; detMin += s.c.detourMin || 0;
    });
    (res.destinationCharges||[]).forEach(function(c){buy+=c.buyGal;cost+=c.cost;});
    var credit = res.arriveGal * (o.refPrice || 0);
    return { gallons: buy, cost: cost, detourMi: det, detourMin: detMin, leftoverGal: res.arriveGal, leftoverValue: credit,
      net: cost - credit, stops: res.stops.length };
  }

  function median(xs) { var a = xs.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; }

  /** Full plan: optimized + a "convenient" baseline (fewest stops, least detour, fill up) for comparison. */
  // Recommendation previews only: keep geographic coverage and useful price,
  // access and charging choices without optimizing every nearby pump each hour.
  // This is not an exact dominance rule. The winner is replanned with ALL stations.
  function previewCandidates(o) {
    var all=withoutSkipped(o).cands;if(all.length<=300)return all;
    var usable=Math.max(.001,o.capGal-Math.max(o.bufferGal||0,o.arriveGal||0)),
      span=Math.max(1,Math.min(20,usable/Math.max(.001,o.model.combGpm)/12)),bins=new Map(),keep=new Set();
    all.forEach(function(c){
      if(c.d<0||c.d>o.model.totalMi||!detourOk(o,c))return;
      var key=(c.leg||0)+'|'+Math.floor(c.d/span),b=bins.get(key);if(!b){b={};bins.set(key,b);}
      function choose(name,score){if(!b[name]||score<b[name].score)b[name]={c:c,score:score};}
      choose('first',c.d);choose('last',-c.d);
      choose('price',c.price+Math.max(0,c.sessionFee||0)/Math.max(1,usable));
      choose('access',(c.detourMin||0)+(c.detourMi||0)*.01);
      if(c.citgo&&(c.citgo.bit||c.citgo.extra))choose('reward'+(c.citgo.bit||0),c.price-(c.citgo.extra||0));
      if(o.fuelKind==='ev'){
        choose('power',-Math.max(0,c.kw||c.stationKw||0));
        if(c.priceKnown===true&&c.calc&&Number.isFinite(+c.calc.updated)&&o.priceNow-(+c.calc.updated)<=o.priceAgeHours*3600e3)choose('fresh',c.price);
      }
    });
    bins.forEach(function(b){Object.keys(b).forEach(function(k){keep.add(b[k].c);});});
    return all.filter(function(c){return keep.has(c);});
  }
  /** The options without the stations you've ruled out for your rig (o.skipStations: station ids, stationscout.js). */
  function withoutSkipped(o) {
    if (!(o.skipStations || []).length) return o;
    var off = {}; o.skipStations.forEach(function (id) { off[id] = 1; });
    return Object.assign({}, o, { skipStations: null, cands: o.cands.filter(function (c) { return !(c.station && off[c.station.id]); }) });
  }
  function plan(o) {
    if((o.skipStations||[]).length){var allowed=withoutSkipped(o),kept=plan(allowed);o.refPrice=allowed.refPrice;return kept;}
    if(o.preferredFillCap>0&&o.fillCap>o.preferredFillCap+1e-8&&!o.preferredChargePass)return preferredChargePlan(o);
    if(EP&&o.propulsion&&!o.propulsionPass)return propulsionPlan(o);
    // EV reliability is a preference tier, not an invented dollar surcharge. Try a whole
    // feasible trip with recently observed tariffs first; never strand the driver by
    // treating stale/undated published tariffs as unavailable. Unknown tariffs require opt-in.
    if(o.priceAgeHours && !o.pricePolicyApplied){
      var now=o.priceNow||Date.now(),eligible=o.cands.filter(function(c){return !o.requireKnownPrice||c.priceKnown===true;}),
        fresh=eligible.filter(function(c){var t=c.calc&&+c.calc.updated;return c.priceKnown===true&&t>0&&t<=now&&now-t<=o.priceAgeHours*3600e3;}),
        policy=Object.assign({},o,{pricePolicyApplied:true});
      if(fresh.length&&fresh.length<eligible.length){var recent=plan(Object.assign({},policy,{cands:fresh}));if(recent.ok){o.refPrice=recent.refPrice;return Object.assign(recent,{priceFreshFallback:false});}}
      var fallback=plan(Object.assign({},policy,{cands:eligible}));o.refPrice=fallback.refPrice;
      return Object.assign(fallback,{priceFreshFallback:fresh.length<eligible.length});
    }
    if(o.rewardPriceAt&&!o.rewardPass&&o.cands.some(function(c){return c.citgo;}))return calendarPlan(o);
    var tooFar = 0, farList = [];
    var cands = o.cands.filter(function (c) {
      if (!((c.price > 0 || c.price === 0 && c.freeCharging === true) && c.d >= 0 && c.d <= o.model.totalMi)) return false;
      var policy=legPolicy(o,c.d);
      if (!detourOk(o, c)) { tooFar++; farList.push(c); return false; }
      return true;
    });
    if (!o.refPrice) {
      o.refPrice = median(cands.map(function (c) { return c.price; }));
      // arriving full: gas in the tank at the end is worth what filling up near the destination would cost
      var near = cands.filter(function (c) { return o.model.totalMi - c.d <= 15; }).map(function (c) { return c.price; });
      if (o.lastFull && near.length) o.refPrice = Math.max(o.refPrice, Math.min.apply(null, near));
    }
    var oo = Object.assign({}, o, { cands: cands });
    var noStopGal = o.startGal - o.model.galTo(o.model.totalMi) - (o.extraAt || []).reduce(function (n, x) { return n + (x && x.d > 0 && x.gal > 0 ? x.gal : 0); }, 0);
    if((o.destinationCharges||[]).length){var at=0,g=o.startGal,valid=true;o.destinationCharges.filter(function(e){return e.d>0;}).forEach(function(e){g-=o.model.galTo(e.d)-o.model.galTo(at);if(g<0)valid=false;if(valid)g=destinationCharge(e,g,o.capGal).departGal;at=e.d;});noStopGal=valid?g-(o.model.galTo(o.model.totalMi)-o.model.galTo(at)):-1;}
    // Time is a separate objective in minutes, not a hidden dollars/hour preference.
    // Nonlinear EV charging/thermal estimates are validated by propulsionPlan below.
    // With a charging curve the charging minutes come from it (optimize's chargeTimes), not a flat average kW.
    function choose(){if(o.objective!=='time')return optimize(oo);var curve=!!chargeTimes(o,1,1);return optimize(Object.assign({},oo,{refPrice:0,stopPenalty:0}),function(c){return (curve?0:serviceMinutes({c:c,buyGal:1},o.fuelKind))+Math.max(0,c.price)*1e-8;},function(c){return (c.detourMin||0)+(o.stopMinutes||0)+(o.preferChains&&!o.preferChains[c.chain]&&!preferFree(o,c)?(o.preferMinutes||0):0);});}
    var best = choose();
    if (!best.ok) { oo.firstDip = true; best = choose(); }
    // Rules don't override the minimum fill (switch off): a fill rule it blocks gives way, and the Warnings say which
    // (rulesYielded: the rules whose stop the same plan with rules overriding would have put below the minimum fill).
    // fullLegsSkipped already drops the ones along the way when nothing fits (optimize); the final destination's goes here.
    var ruleSet = !!(oo.lastFull || oo.extraEndGal > 0 || (oo.fullLegsAt || []).length || (oo.extraAt || []).length), rulesYielded = null;
    if (oo.minFill && !minFillRulesWin(oo) && ruleSet) {
      var withRules = Object.assign({}, oo, { minFill: Object.assign({}, oo.minFill, { rulesWin: true }) });
      if (!best.ok && (oo.lastFull || oo.extraEndGal > 0)) {   // the final destination's rule gives way
        var keep = { lastFull: oo.lastFull, arriveGal: oo.arriveGal, extraEndGal: oo.extraEndGal, firstDip: oo.firstDip };
        oo.lastFull = false; oo.arriveGal = Math.max(0, oo.arriveGal - (oo.extraEndGal || 0)); oo.extraEndGal = 0; oo.firstDip = false; best = choose();
        if (!best.ok) { oo.firstDip = true; best = choose(); }
        if (!best.ok) Object.assign(oo, keep);
      }
      if (best.ok) {
        var won = optimize(withRules);
        var ruled = won.ok ? won.stops.filter(function (s) { return s.minFillRule; }).map(function (s) { return s.minFillRule; }) : [];
        if (ruled.length) rulesYielded = ruled;
      }
    }
    // "Only stop when it's worth filling" leaves no plan with these stations: plan without it and say so (tripui notes)
    if (!best.ok && oo.minFill) { oo.minFill = null; oo.firstDip = false; best = choose(); if (!best.ok) { oo.firstDip = true; best = choose(); } if (best.ok) best.minFillSkipped = true; }
    if (!best.ok) return { ok: false, reachMi: best.reachMi, noStopGal: noStopGal, refPrice: o.refPrice, tooFar: tooFar };
    // the stop that fills up for a destination ended up farther out than fillNearMi (no station that close): say so
    if (oo.fillNearMi > 0 && !best.fillNearSkipped) best.fillNearSkipped = fillDests(best.fullLegsSkipped ? Object.assign({}, oo, { fullLegsAt: null }) : oo).some(function (d) {
      var s = best.stops.filter(function (x) { return x.c.d <= d + 1e-9; }).pop(); return !!s && d - s.c.d > oo.fillNearMi + 1e-9; });
    var bestEval = evaluate(oo, best);
    if (o.lite) return { ok: true, lite: true, tooFar: tooFar, cands: cands, stops: best.stops,destinationCharges:best.destinationCharges||[], arriveGal: best.arriveGal, totals: bestEval, refPrice: o.refPrice, noStopGal: noStopGal,
      firstDip: !!oo.firstDip, arriveMi: best.arriveGal / o.model.combGpm, fullLegsSkipped: !!best.fullLegsSkipped, fillNearSkipped: !!best.fillNearSkipped, minFillSkipped: !!best.minFillSkipped, rulesYielded: rulesYielded };
    // baseline: what you'd do without the app -- fewest stops, closest to the road, fill up each time
    var easy = optimize(Object.assign({}, oo, { fillUp: true, refPrice: oo.refPrice * 1e-4 }),
      function (c) { return c.price * 1e-4; },
      function (c) { return 1000 + (c.detourMi || 0) * 10; });
    var easyEval = easy.ok ? evaluate(oo, easy) : null;
    var minStops = easy.ok ? easy.stops.length : null;

    var stopElapsed=0;
    best.stops.forEach(function (s) {
      s.mile = s.c.d;
      s.etaSec = o.model.timeTo(s.c.d)+stopElapsed*60;
      stopElapsed+=stopDelay(o,s);
      s.arriveMi = s.arriveGal / o.model.combGpm;
      s.alts = best.rewards||(best.destinationCharges||[]).length?[]:alternatives(oo, s, cands);
    });
    best.stops.forEach(function (s, k) { s.why = best.rewards||(best.destinationCharges||[]).length?null:whyNotCheaper(oo, best.stops, k, cands, farList); });
    return { ok: true, tooFar: tooFar, cands: cands, stops: best.stops,destinationCharges:best.destinationCharges||[], arriveGal: best.arriveGal, totals: bestEval, easy: easy.ok ? { stops: easy.stops,destinationCharges:easy.destinationCharges||[], totals: easyEval } : null,
      minStops: minStops, refPrice: o.refPrice, noStopGal: noStopGal, firstDip: !!oo.firstDip, fullLegsSkipped: !!best.fullLegsSkipped, fillNearSkipped: !!best.fillNearSkipped, minFillSkipped: !!best.minFillSkipped, rulesYielded: rulesYielded,
      arriveMi: best.arriveGal / o.model.combGpm, savings: easyEval ? easyEval.net - bestEval.net : null };
  }

  // An efficiency preference is not a physical battery limit. Only callers that explicitly
  // provide a preferred target may expand to their separately supplied maximum.
  function preferredChargePlan(o){
    var firstOpts=Object.assign({},o,{preferredChargePass:true,fillCap:o.preferredFillCap}),first=plan(firstOpts),chosen=first,used=firstOpts;
    if(!first.ok&&(first.reachMi!==0||(first.stops||[]).length)){
      var fullOpts=Object.assign({},o,{preferredChargePass:true}),full=plan(fullOpts);
      if(full.ok){chosen=full;used=fullOpts;var high=(full.stops||[]).filter(function(s){return s.departGal>o.preferredFillCap+Math.max(.01,o.step||.1);});
        if(high.length)full.higherChargeFallback={preferredPct:Math.round(o.preferredFillCap/o.capGal*100),maxPct:Math.min(100,Math.ceil(Math.max.apply(null,high.map(function(s){return s.departGal;}))/o.capGal*100)),stops:high.length};
      }
    }
    ['model','refPrice','propulsionBase'].forEach(function(k){if(used[k]!==undefined)o[k]=used[k];});return chosen;
  }

  // Reuse the existing cost optimizer. Coupled thermal/ETA validation happens in the
  // same worker, with a bounded replan if weather or a previous charge changes burn.
  // This is not a global speed/temperature/price optimum.
  function propulsionPlan(o){
    if(!o.propulsionBase){o.propulsionBase={};['totalMi','durationSec','segs','legEnds','cityGpm','hwyGpm','combGpm'].forEach(function(k){o.propulsionBase[k]=o.model[k];});}
    var base=makeModel(Object.assign({},o.model,o.propulsionBase)),ctx=Object.assign({},o.propulsionContext,{startGal:o.startGal,fillCap:o.fillCap||o.capGal,reserve:o.bufferGal,stopMinutes:o.stopMinutes,destinations:o.destinationCharges||[],burns:legNodesOf(o).filter(function(x){return x.extra>0;}).map(function(x){return {d:x.d,gal:x.extra};})}),projection=EP.project(base,o.propulsion,ctx,null),m=makeModel(projection.model),p,applied;
    var tariffCands=o.cands,priceChanged=false;
    for(var pass=0;pass<3;pass++){
      var oo=Object.assign({},o,{model:m,cands:tariffCands,propulsionPass:true});p=plan(oo);o.refPrice=oo.refPrice;if(!p.ok)return p;
      applied=EP.project(base,o.propulsion,ctx,p);
      priceChanged=false;
      if(ET&&o.propulsion.kind==='ev')tariffCands=tariffCands.map(function(c){if(!c.tariffOffer)return c;
        var delay=p.stops.filter(function(s){return s.c.d<c.d;}).reduce(function(sum,s){return sum+stopDelay(o,s)*60;},0),at=(ctx.departAt||Date.now())+(m.timeTo(c.d)+delay+(c.detourMin||0)*30)*1000,q=ET.quote(c.tariffOffer,ctx.waits&&ctx.waits.length?travelClock(m,c.d,ctx.departAt||Date.now(),p.stops,ctx.waits,o,p.destinationCharges)+(c.detourMin||0)*30000:at);
        if(!q)return c;var changed=Math.abs(c.price-q.rate)>1e-8;priceChanged=priceChanged||changed;return Object.assign({},c,{price:q.rate,sessionFee:q.fee});});
      if(!priceChanged&&applied.ok&&applied.mismatch<=Math.max(.01,2*(o.step||.1))&&Math.abs(applied.arriveGal-p.arriveGal)<=Math.max(.01,2*(o.step||.1))&&applied.arriveGal>=o.arriveGal-1e-7)break;
      m=makeModel(applied.model);
    }
    if(priceChanged)return Object.assign(p,{ok:false,propulsionReason:'Charging prices changed across arrival-time windows. Adjust departure or charging settings and retry.'});
    if(!applied.ok||applied.mismatch>Math.max(.01,2*(o.step||.1))||Math.abs(applied.arriveGal-p.arriveGal)>Math.max(.01,2*(o.step||.1))||applied.arriveGal<o.arriveGal-1e-7)return Object.assign(p,{ok:false,propulsionReason:applied.reason||'Weather-aware energy estimate did not settle. Review range, buffer and charging settings.',propulsionFlags:applied.flags});
    m=makeModel(applied.model);o.model=m;
    p.arriveGal=applied.arriveGal;p.arriveMi=p.arriveGal/m.combGpm;p.stops=p.stops.filter(function(s){return s.buyGal>1e-8;});
    p.propulsion={flags:applied.flags,profile:o.propulsion.profile||'estimate',temperature:applied.temperature,iterations:pass+1,estimated:true,stopMinutes:applied.stopMinutes,chargingMinutes:applied.chargingMinutes};
    p.propulsionModel={segs:m.segs,durationSec:m.durationSec,cityGpm:m.cityGpm,hwyGpm:m.hwyGpm,combGpm:m.combGpm};
    p.totals=evaluate(Object.assign({},o,{model:m}),p);p.savings=null;p.easy=null;
    return p;
  }

  // Recheck calendar eligibility after stop delays and speed/return-date changes. Usually one pass;
  // only midnight/month boundaries matter. Oscillating schedules omit monthly specials rather
  // than promise a reward that this plan cannot reach in time. No real redemption is recorded.
  function calendarPlan(o){
    var cs=o.cands.map(function(c){return o.rewardPriceAt(c,o.model,[]);}),p,stable=false;
    function sig(c){var r=c.citgo;return [c.id,c.price,c.rewardMonth,r&&r.bit,r&&r.extra].join('|');}
    for(var pass=0;pass<5;pass++){
      p=plan(Object.assign({},o,{cands:cs,rewardPass:true}));if(!p.ok)return p;if(!o.refPrice)o.refPrice=p.refPrice;
      var next=o.cands.map(function(c){return o.rewardPriceAt(c,o.model,p.stops);});
      if(cs.every(function(c,i){return sig(c)===sig(next[i]);})){stable=true;break;}cs=next;
    }
    if(!stable){cs=cs.map(function(c){return c.citgo?Object.assign({},c,{citgo:Object.assign({},c.citgo,{bit:0,extra:0,kind:'none'})}):c;});p=plan(Object.assign({},o,{cands:cs,rewardPass:true}));p.rewardTimingUncertain=true;}
    if(!p.ok)return p;
    p.stops.forEach(function(s){var dated=o.rewardPriceAt(s.c,o.model,p.stops);s.c.arrivalAt=dated.arrivalAt;if(o.rewardDepartAt&&Number.isFinite(dated.arrivalAt))s.etaSec=(dated.arrivalAt-o.rewardDepartAt)/1000;});
    if(p.easy){var used=new Set(),stops=p.easy.stops;
      stops.forEach(function(s){var c=o.rewardPriceAt(s.c,o.model,stops),r=c.citgo,key=r&&r.period+'|'+r.kind,monthly=!!(r&&r.bit&&!used.has(key)&&s.buyGal>0);if(monthly)used.add(key);s.c=c;s.citgoRedemption=monthly?{kind:r.kind,month:r.period}:null;});
      p.easy.totals=evaluate(o,{stops:stops,arriveGal:p.easy.totals.leftoverGal});p.savings=p.easy.totals.net-p.totals.net;
    }return p;
  }

  var CLUSTER_MI = 15;
  /** Explain a cheaper nearby station's rejection: reachability, detour or whole-trip cost. */
  function whyNotCheaper(o, stops, k, cands, farList) {
    var m = o.model, s = stops[k], c0 = s.c;
    var prevD = k ? stops[k - 1].c.d : 0, nextD = k < stops.length - 1 ? stops[k + 1].c.d : m.totalMi;
    var prevDepart = k ? stops[k - 1].departGal : o.startGal, prevDet = k ? (stops[k - 1].c.detourMi || 0) : 0;
    var chosen = {}; stops.forEach(function (x) { chosen[x.c.id] = 1; });
    var pool = cands.map(function (c) { return { c: c, far: false }; }).concat((farList || []).map(function (c) { return { c: c, far: true }; }));
    var alt = null;
    pool.forEach(function (p) {
      var c = p.c;
      if (chosen[c.id] || !(c.price < c0.price - 0.0005) || c.d < prevD - 0.01 || c.d > nextD + 0.01) return;
      if (Math.abs(c.d - c0.d) > (o.clusterMi || CLUSTER_MI)) return;   // only stations you could practically have used instead
      if (!alt || c.price < alt.c.price - 0.0005 || (Math.abs(c.price - alt.c.price) < 0.0005 && Math.abs(c.d - c0.d) < Math.abs(alt.c.d - c0.d))) alt = p;
    });
    if (!alt) return null;
    var c = alt.c, cents = Math.round((c0.price - c.price) * 1000) / 10;
    var where = c.d < c0.d ? Math.round(c0.d - c.d) + ' mi earlier' : c.d > c0.d ? Math.round(c.d - c0.d) + ' mi later' : 'nearby';
    var head = (c.station && c.station.name || 'A station') + ' (' + where + ') is ' + (cents >= 1 ? Math.round(cents) + '¢' : cents.toFixed(1) + '¢') + '/gal cheaper, but ';
    var off = (c.detourMi || 0) < 0.15 ? 'on the route' : (c.detourMi || 0).toFixed(1) + ' mi off the route';
    if (alt.far) return head + 'it\'s about ' + Math.round(c.detourMin) + ' min out of the way — over your ' + o.maxDetourMin + '-minute limit.';
    var burnIn = m.galTo(c.d) - m.galTo(prevD) + (prevDet + (c.detourMi || 0)) / 2 * m.cityGpm;
    if (prevDepart - burnIn < o.bufferGal - 0.05) {
      return head + 'you\'d get there with less than your ' + Math.round(o.bufferGal / m.combGpm) + '-mile buffer' + (k ? ' after the previous stop.' : '.');
    }
    var gal = s.buyGal;
    var save = gal * (c0.price - c.price);
    var extraDet = Math.max(0, (c.detourMi || 0) - (c0.detourMi || 0));
    var detCost = extraDet * m.cityGpm * c.price;
    var pen = ((c.detourMin || 0) > 1.5 && (c0.detourMin || 0) <= 1.5) ? (o.detourPenalty || 0) : 0;
    var timeCost = (o.timeValue || 0) * Math.max(0, (c.detourMin || 0) - (c0.detourMin || 0)) / 60;
    var money = function (v) { return '$' + v.toFixed(2); };
    if (save <= detCost + 0.005) return head + 'it\'s ' + off + ': the extra ' + extraDet.toFixed(1) + ' mi burns about ' + money(detCost) + ' of gas, more than the ' + money(save) + ' it would save on ' + gal.toFixed(1) + ' gal.';
    if (pen > 0 && save - detCost <= pen + 0.005) return head + 'it\'s ' + off + ', and leaving the route has to save at least ' + money(pen) + ' — this would save about ' + money(save - detCost) + '.';
    if (timeCost > 0 && save - detCost - pen <= timeCost + 0.005) return head + 'the extra ' + Math.round((c.detourMin || 0) - (c0.detourMin || 0)) + ' min of detour is worth ' + money(timeCost) + ' at your time value, more than the ' + money(save - detCost) + ' it saves.';
    return head + 'stopping there instead throws off the rest of the trip — the plan as a whole comes out cheaper this way.';
  }

  /**
   * Re-plan the same trip at several buffers (miles you always keep). Gas left at the end is valued at the same
   * reference price for every buffer so the totals compare fairly. Returns [{mi, ok, net, plan, opts}] in ascending mi,
   * with mark=true where lowering the buffer to that point saves money vs. the next higher buffer.
   */
  /**
   * How much gas to leave with. You can add gas before you go at a station by the start (price p0); with more in the
   * tank you skip or shrink stops where gas costs more. Tries every start level from what you have now up to a full
   * tank (whole gallons, then half-gallon steps around the best) and keeps the cheapest, counting your stop rule and
   * time value. All plans value gas left at the end at the same refPrice, so totals compare fairly. Pass
   * refPrice = min(typical, p0) to buy only what the trip uses (extra gas is then worth just what it cost).
   * Returns { gal, addGal, dollars, nowDollars, saves, rows } — gal == the current amount when adding gas doesn't pay.
   */
  function idealStart(o, p0, refPrice) {
    var cur = o.startGal, cap = o.capGal, rows = [];
    if (!(p0 > 0) || !(cap > cur + 0.25)) return null;
    var hrs = function (p) { return (o.timeValue || 0) * (p.totals.detourMin + p.stops.length * (o.stopMinutes || 0)) / 60; };
    var tryG = function (g) {
      g = Math.min(cap, Math.max(cur, g));
      var hit = rows.filter(function (r) { return Math.abs(r.gal - g) < 1e-6; })[0]; if (hit) return hit;
      var p = plan(Object.assign({}, o, { startGal: g, refPrice: refPrice, lite: true }));
      var add = g - cur, extra = add > 0.05;
      var row = { gal: g, addGal: add, ok: p.ok, plan: p };
      if (p.ok) {
        row.dollars = add * p0 + p.totals.net;
        // what your rule says a stop costs (adding gas before you leave is a stop too), plus your time if you set a value
        row.score = row.dollars + (p.stops.length + (extra ? 1 : 0)) * (o.stopPenalty || 0) + hrs(p) + (extra ? (o.timeValue || 0) * (o.stopMinutes || 0) / 60 : 0);
      }
      rows.push(row); return row;
    };
    var now = tryG(cur);
    for (var g = Math.ceil(cur); g <= cap; g++) tryG(g);
    tryG(cap);
    // the least gas that's within a cent of the cheapest (more than you'll use is no better if leftover is valued at p0)
    var best = function () {
      var ok = rows.filter(function (r) { return r.ok; }); if (!ok.length) return null;
      var lo = Math.min.apply(null, ok.map(function (r) { return r.score; }));
      return ok.filter(function (r) { return r.score <= lo + 0.01; }).sort(function (a, b) { return a.gal - b.gal; })[0];
    };
    var b = best();
    if (!b) return null;
    [0.5, 0.25, 0.1].forEach(function (st) { tryG(b.gal - st); tryG(b.gal + st); b = best(); });
    rows.sort(function (a, c) { return a.gal - c.gal; });
    return { gal: b.gal, addGal: b.addGal, dollars: b.dollars, plan: b.plan, nowOk: now.ok, nowDollars: now.ok ? now.dollars : null,
      saves: now.ok ? now.dollars - b.dollars : null, scoreGain: now.ok ? now.score - b.score : null, price: p0, rows: rows };
  }

  function bufferSweep(o, list, refPrice) {
    var out = list.map(function (mi) {
      var oo = Object.assign({}, o, { bufferGal: mi * o.model.combGpm, arriveGal: mi * o.model.combGpm, refPrice: refPrice, lite: true });
      var p = plan(oo);
      var net = p.ok ? p.totals.net + (o.timeValue || 0) * (p.totals.detourMin + p.stops.length * (o.stopMinutes || 0)) / 60 : null;
      return { mi: mi, ok: p.ok, net: net, plan: p, opts: oo };
    });
    marks(out);
    return out;
  }
  function marks(out) {
    for (var i = 0; i < out.length; i++) {
      var a = out[i], b = out[i + 1];
      a.mark = !!(a.ok && b && b.ok && a.net < b.net - 0.2);
    }
    return out;
  }

  /** Other priced stations within +-25 route miles of a chosen stop, with what using them instead would cost. */
  function alternatives(o, stop, cands) {
    var c0 = stop.c, out = [];
    cands.forEach(function (c) {
      if (c === c0 || Math.abs(c.d - c0.d) > 25) return;
      var extra = stop.buyGal * (c.price - c0.price) + ((c.detourMi || 0) - (c0.detourMi || 0)) * o.model.cityGpm * c0.price;
      out.push({ c: c, extra: extra });
    });
    out.sort(function (a, b) { return a.extra - b.extra; });
    var onRoute = out.filter(function (a) { return (a.c.detourMi || 0) < (c0.detourMi || 0) - 0.2; }).slice(0, 1);
    var cheaper = out.slice(0, 2);
    var seen = {}, res = [];
    onRoute.concat(cheaper).forEach(function (a) { if (!seen[a.c.id]) { seen[a.c.id] = 1; res.push(a); } });
    return res.slice(0, 3);
  }

  /**
   * Stations within radiusMi of the destination (route miles left + half the detour) where you could top the tank
   * back up after the plan's last stop. Closest first (that's the most gas on arrival).
   */
  function topUps(o, p, radiusMi) {
    var model = o.model, L = model.totalMi, last = p.stops.length ? p.stops[p.stops.length - 1] : null;
    var fromD = last ? last.c.d : 0, fromGal = last ? last.departGal : o.startGal, fromDet = last ? (last.c.detourMi || 0) : 0;
    var out = [];
    o.cands.forEach(function (c) {
      if (last && c.id === last.c.id) return;
      if (c.d < fromD) return;
      var toDest = (L - c.d) + (c.detourMi || 0) / 2;
      if (toDest > radiusMi + 1e-9) return;
      var burnIn = model.galTo(c.d) - model.galTo(fromD) + (fromDet + (c.detourMi || 0)) / 2 * model.cityGpm;
      var arrive = fromGal - burnIn;
      if (arrive < 0) return;
      var top = o.fillCap || o.capGal, buy = Math.max(0, top - arrive);
      var reward=c.citgo,monthly=!!(reward&&reward.bit&&!p.stops.some(function(s){return s.buyGal>0&&s.citgoRedemption&&s.citgoRedemption.kind===reward.kind&&s.citgoRedemption.month===reward.period;}));
      var quote=purchaseQuote(c,buy,monthly);c=quote.c;
      var burnOut = model.galTo(L) - model.galTo(c.d) + (c.detourMi || 0) / 2 * model.cityGpm;
      var extraPerGal = last ? c.price - last.c.price : 0;
      var entry={ c: c, toDestMi: toDest, arriveGal: arrive, buyGal: buy, cost: quote.cost, extraPerGal: extraPerGal,citgoRedemption:monthly&&buy>0?{kind:reward.kind,month:reward.period}:null,endGal:top-burnOut,endMi:(top-burnOut)/model.combGpm };
      if(o.propulsion&&o.fuelKind==='ev'){
        var cx=o.propulsionContext||{},at=(cx.departAt||Date.now())+(model.timeTo(c.d)+p.stops.reduce(function(n,s){return n+stopDelay(o,s)*60;},0))*1000;
        var cr=EP.charge({profile:o.propulsion,soc:arrive/o.capGal,target:top/o.capGal,cap:top/o.capGal,temperature:p.propulsion.temperature,kw:c.stationKw||c.kw||50,level:c.chargeLevel,basis:c.billingBasis,share:c.powerShare,ambient:function(dt,f){return EP.weather(cx.weather,c.d,at+dt*1000,f);}});
        if(!cr.ok)return;cr.flags.push('optional_topup_temperature_estimated');cr.cost=cr.billedKWh*c.price;entry.propulsion=cr;entry.cost=cr.cost;
      }
      out.push(entry);
    });
    out.sort(function (a, b) { return a.toDestMi - b.toDestMi || a.cost - b.cost; });
    return out;
  }

  /**
   * What the gas you burn actually cost, leg by leg. Tank gas is valued at its average cost: what's in the tank at
   * the start counts at startPrice, every purchase adds at its price, and burned gallons take the running average.
   * legs: [{stops:[{arriveGal, buyGal, price}], arriveGal}]  ->  {legs:[{burnGal, cost, bought, spend}], endGal, endValue}
   */
  function account(startGal, startPrice, legs) {
    var G = startGal, V = startGal * startPrice, out = [];
    legs.forEach(function (leg) {
      var cost = 0, burnGal = 0, bought = 0, spend = 0;
      function burnTo(g) {
        var b = Math.max(0, G - g), avg = G > 0 ? V / G : startPrice;
        cost += b * avg; burnGal += b; V -= b * avg; G = g;
      }
      leg.stops.forEach(function (s) {
        burnTo(s.arriveGal);
        G += s.buyGal; V += s.buyGal * s.price; bought += s.buyGal; spend += s.buyGal * s.price;
      });
      burnTo(leg.arriveGal);
      out.push({ burnGal: burnGal, cost: cost, bought: bought, spend: spend });
    });
    return { legs: out, endGal: G, endValue: V };
  }

  /** Per-leg summaries reconcile to account(): split each actual (rounded) burn
   * interval by road/detour energy, carrying the tank's weighted value forward.
   * Destination purchases/time belong to the leg arriving there. */
  // Retail fueling estimates, not station throughput/queue measurements. EVs keep their average-kW model.
  function serviceMinutes(s,kind){
    if(s.propulsion&&s.propulsion.ok!==false&&Number.isFinite(s.propulsion.minutes))return s.propulsion.minutes;
    if(Number.isFinite(s.curveMin))return s.curveMin;
    var amount=Math.max(0,Number(s.buyGal)||0);if(!Number.isFinite(amount))return 0;
    if(kind==='ev'||!kind&&s.c.kw)return s.c.kw>0?amount/s.c.kw*60:0;
    return kind?amount/(kind==='h2'?1:8):0;
  }
  /** o.holds: {stationId: minutes}, fuel stops made longer so they count as a truck driver's 30-minute break (drivinghoursui.js). */
  function stopDelay(o,s){var m=(o.stopMinutes==null?8:o.stopMinutes)+serviceMinutes(s,o.fuelKind),hold=o.holds&&s.c.station&&o.holds[s.c.station.id];return (s.c.detourMin||0)+(hold>m?hold:m);}
  function legSummaries(model,p,startGal,startPrice,top,fuelKind){
    var ends=(model.legEnds||[]).slice();if(!ends.length)ends=[model.totalMi];ends[ends.length-1]=model.totalMi;
    var rows=ends.map(function(b,i){var a=i?ends[i-1]:0;return {from:a,to:b,miles:b-a,drivingSec:0,stops:0,chargingMin:0,refuelingMin:0,burnGal:0,cost:0,bought:0,spend:0};});
    var seconds=model.timeTo(model.totalMi)||1;rows.forEach(function(r){r.drivingSec=(model.timeTo(r.to)-model.timeTo(r.from))/seconds*model.durationSec;});
    function leg(d){var i=ends.findIndex(function(b){return d<=b+1e-7;});return i<0?ends.length-1:i;}
    var events=(p.stops||[]).map(function(s){return {d:s.c.d,arriveGal:s.arriveGal,buyGal:s.buyGal,price:purchasePrice(s),det:s.c.detourMi||0,minutes:serviceMinutes(s,fuelKind),refuel:!!fuelKind&&fuelKind!=='ev',stop:true};});
    events=events.concat((p.destinationCharges||[]).map(function(c){return {d:c.d,arriveGal:c.arriveGal,buyGal:c.buyGal,price:c.buyGal>0?c.cost/c.buyGal:0,det:0,minutes:c.minutes,destination:true};}));
    if(top)events.push({d:top.c.d,arriveGal:top.arriveGal,buyGal:top.buyGal,price:purchasePrice(top),det:top.c.detourMi||0,minutes:serviceMinutes(top,fuelKind),refuel:!!fuelKind&&fuelKind!=='ev',stop:true});
    events.sort(function(a,b){return a.d-b.d||Number(!!a.destination)-Number(!!b.destination);});
    events.push({d:model.totalMi,arriveGal:top?top.endGal:p.arriveGal,buyGal:0,price:0,det:0,minutes:0});
    if(model.load)events=likely([{stops:events,arriveGal:0}],startGal,model.load)[0].stops;
    var gas=startGal,value=startGal*startPrice,at=0,lastDet=0;
    events.forEach(function(e){
      var burn=Math.max(0,gas-e.arriveGal),cost=burn*(gas>0?value/gas:startPrice),weights=rows.map(function(r){return e.d>at?Math.max(0,model.galTo(Math.min(e.d,r.to))-model.galTo(Math.max(at,r.from))):0;});
      weights[leg(at)]+=lastDet*model.cityGpm/2;weights[leg(e.d)]+=e.det*model.cityGpm/2;
      var total=weights.reduce(function(a,b){return a+b;},0),i=leg(e.d);if(!total){weights[i]=1;total=1;}
      rows.forEach(function(r,k){r.burnGal+=burn*weights[k]/total;r.cost+=cost*weights[k]/total;});
      value-=cost;gas=e.arriveGal;value+=e.buyGal*e.price;gas+=e.buyGal;
      rows[i].bought+=e.buyGal;rows[i].spend+=e.buyGal*e.price;rows[i][e.refuel?'refuelingMin':'chargingMin']+=e.minutes||0;if(e.stop)rows[i].stops++;
      at=e.d;lastDet=e.det;
    });return rows;
  }

  /** Candidates mirrored for the drive back on the same roads. */
  function mirror(cands, L) {
    return cands.map(function (c) { return Object.assign({}, c, { d: L - c.d }); });
  }

  // ---------------- back to Google Maps ----------------

  function ll(s) { return s.lat.toFixed(6) + ',' + s.lng.toFixed(6); }
  /** A stop's text is only safe to hand to Google Maps if it's a full address (has a city); otherwise use its exact spot. */
  function fullAddress(a) { return !!a && a.indexOf(',') > 0; }
  function stopParam(s) { return fullAddress(s.address) || s.lat == null ? (s.address || ll(s)) : ll(s); }
  function stationAddress(c) { var a = c.station && c.station.address; return a && /\d/.test(a) && a.indexOf(',') > 0 ? a : ll(c); }
  function stationPlaceId(c) { return c.station && c.station.id && !/^(?:(wm|mu|demo)-|(?:afdc|ocm)\d)/.test(c.station.id) ? c.station.id : null; }
  /** Directions link with the original stops plus the fuel stops in route order, using full addresses (and Google
   *  place IDs when every stop has one, so Maps can't pick a same-named street elsewhere). Nine points per link. */
  function exportUrl(route, planStops, model) {
    var stops = route.stops, origin = stops[0], dest = stops[stops.length - 1];
    var wps = [];
    stops.slice(1, -1).forEach(function (s, i) { wps.push({ at: model.legEnds[i] != null ? model.legEnds[i] : 0, v: stopParam(s), id: s.placeId || null }); });
    planStops.forEach(function (p) { wps.push({ at: p.c.d, v: stationAddress(p.c), id: stationPlaceId(p.c) }); });
    wps.sort(function (a, b) { return a.at - b.at; });
    var q = 'api=1&travelmode=driving';
    if (!origin.current) {
      q += '&origin=' + encodeURIComponent(stopParam(origin));
      if (origin.placeId) q += '&origin_place_id=' + encodeURIComponent(origin.placeId);
    }
    q += '&destination=' + encodeURIComponent(stopParam(dest));
    if (dest.placeId) q += '&destination_place_id=' + encodeURIComponent(dest.placeId);
    if (wps.length) {
      q += '&waypoints=' + wps.map(function (w) { return encodeURIComponent(w.v); }).join('%7C');
      if (wps.every(function (w) { return w.id; })) q += '&waypoint_place_ids=' + wps.map(function (w) { return encodeURIComponent(w.id); }).join('%7C');
    }
    return { url: 'https://www.google.com/maps/dir/?' + q, waypoints: wps.length, tooMany: wps.length + 2 > 9 };
  }

  /**
   * Several Routes API routes driven one after another (one per leg of a trip) as one route: points joined, miles,
   * time and turn-by-turn steps added up. Each part keeps its own leg, so legEnds mark where each stop is.
   */
  /** Several legs as one trip: truck roads (truckroads.js) only when every leg is, for the same rig. One car leg: `mixed`, which fits nobody. */
  function joinTruck(list) {
    if(!list.some(function(r){return r&&r.truck;}))return null;var a=list[0]&&list[0].truck,same=!!a&&list.every(function(r){return r.truck&&r.truck.v===a.v&&r.truck.sig===a.sig;});
    return {v:same?a.v:0,sig:same?a.sig:'mixed',joined:true,hasToll:list.some(function(r){return !!(r.truck&&r.truck.hasToll);})};
  }
  function joinRoutes(list) {
    var pts = [], legs = [], m = 0, sec = 0;
    list.forEach(function (r) {
      var p = decodePolyline(r.polyline.encodedPolyline);
      if (pts.length && p.length && hav(pts[pts.length - 1], p[0]) < 0.05) p = p.slice(1);
      pts = pts.concat(p);
      m += r.distanceMeters || 0; sec += parseDur(r.duration);
      (r.legs && r.legs.length ? r.legs : [{ distanceMeters: r.distanceMeters, duration: r.duration, steps: [] }]).forEach(function (l) { legs.push(l); });
    });
    var joined={ distanceMeters: m, duration: Math.round(sec) + 's', polyline: { encodedPolyline: encodePolyline(pts) }, legs: legs,
      description: list.map(function (r) { return r.description || ''; }).filter(Boolean).join(' / ') };
    if(list.some(function(r){return r.websiteApproximate;}))joined.websiteApproximate=true;
    var truck=joinTruck(list);if(truck)joined.truck=truck;
    Object.defineProperty(joined,'parts',{value:list.slice()});      // each leg's own route: its heights (tripconditions.js). Not saved
    return joined;
  }
  /**
   * Balanced links of at most nine TOTAL points, grouped by trip leg. Adjacent
   * parts share their handoff stop: no road segment is omitted. planStops need .c.d.
   */
  function exportLegs(route, planStops, model) {
    var stops = route.stops, out = [], ends = model.legEnds || [],destinations=stops.map(function(p,i){return p.rest||p.stopRole==='rest'?-1:i;}).filter(function(i){return i>=0;});
    for (var g = 0; g < destinations.length - 1; g++) {
      var i=destinations[g],last=destinations[g+1],a = i ? ends[i - 1] || 0 : -1, b = last < stops.length - 1 ? ends[last-1] : Infinity;
      var mine = planStops.filter(function (p) { return p.c.d > a && p.c.d <= b; });
      mine=mine.slice().sort(function(x,y){return x.c.d-y.c.d;});
      var points=[{stop:stops[i],d:Math.max(0,a)}].concat(mine.map(function(p){return {stop:{address:stationAddress(p.c),placeId:stationPlaceId(p.c),label:p.c.station&&p.c.station.name||'Charging / fuel stop'},d:p.c.d,fuel:p};}));
      for(var ri=i+1;ri<last;ri++){var rest=stops[ri],d=ends[ri-1],via={rest:true,c:{d:d,lat:rest.lat,lng:rest.lng,station:{id:rest.placeId||null,address:rest.address,name:rest.short||rest.label}}};points.push({stop:rest,d:d,fuel:via});}
      points.sort(function(a,b){return a.d-b.d;});points.push({stop:stops[last],d:b===Infinity?model.totalMi:b});
      var edges=points.length-1,parts=Math.ceil(edges/8),at=0;
      for(var part=0;part<parts;part++){
        var end=at+Math.ceil((edges-at)/(parts-part)),slice=points.slice(at,end+1);
        var ex=exportUrl({stops:[slice[0].stop,slice[slice.length-1].stop]},slice.slice(1,-1).map(function(p){return p.fuel;}),{legEnds:[]});
        out.push({leg:g,part:part,parts:parts,from:slice[0].stop,to:slice[slice.length-1].stop,url:ex.url,waypoints:ex.waypoints,tooMany:ex.tooMany,
          destinations:slice.slice(1).map(function(p){return {stop:p.stop,d:p.d,kind:p.stop.rest||p.fuel&&p.fuel.rest?'rest':p.fuel?'fuel':'destination',url:exportUrl({stops:[{current:true},p.stop]},[],{legEnds:[]}).url};}),
          fuelStops:slice.slice(1).filter(function(p){return p.fuel&&!p.fuel.rest;}).length,fromMi:slice[0].d,toMi:slice[slice.length-1].d});
        at=end;
      }
    }
    return out;
  }

  // ---------------- cruising speed vs. gas in the tank ----------------
  /**
   * Extra gallons per mile on each speed-limit section at its offset from the limit (0 at the limit, negative when
   * slower). secs: [{from, to, limit}], offsets: [mph], mpg(v): the car's curve.
   */
  function speedRates(secs, offsets, mpg, lo, hi) {
    var out=[],indexes=new WeakMap();secs.forEach(function (sc, i) {
      var off=offsets[i]||0;
      if(!off){out.push({from:sc.from,to:sc.to,rate:0});return;}
      var source=sc.traffic||[],index=indexes.get(source),traffic=source;
      if(!index){var ordered=true;for(var j=1;j<source.length;j++)if(source[j].from<source[j-1].to){ordered=false;break;}index={ordered:ordered};indexes.set(source,index);}
      if(index.ordered){var a=0,b=source.length;while(a<b){var mid=(a+b)>>>1;if(source[mid].to<=sc.from)a=mid+1;else b=mid;}traffic=[];while(a<source.length&&source[a].from<sc.to)traffic.push(source[a++]);}

      var cuts=[sc.from,sc.to];traffic.forEach(function(r){if(r.from>sc.from&&r.from<sc.to)cuts.push(r.from);if(r.to>sc.from&&r.to<sc.to)cuts.push(r.to);});cuts.sort(function(a,b){return a-b;});var ti=0;
      for(var k=1;k<cuts.length;k++){if(cuts[k]<=cuts[k-1])continue;var mid=(cuts[k]+cuts[k-1])/2,r;if(index.ordered){while(ti<traffic.length&&traffic[ti].to<=mid)ti++;if(traffic[ti]&&mid>=traffic[ti].from&&mid<traffic[ti].to)r=traffic[ti];}else r=traffic.filter(function(r){return mid>=r.from&&mid<r.to;})[0];var off=offsets[i]||0,v0=sc.limit,v1=Math.max(lo||25,Math.min(hi||90,v0+off));if(r&&r.trafficMph>0){v0=Math.min(v0,r.trafficMph);v1=Math.min(v1,r.trafficMph);}out.push({from:cuts[k-1],to:cuts[k],rate:off?1/mpg(v1)-1/mpg(v0):0});}
    });
    return out;
  }
  function extraBetween(rates, a, b) {
    var g = 0;
    rates.forEach(function (r) { var o = Math.min(b, r.to) - Math.max(a, r.from); if (o > 0) g += o * r.rate; });
    return g;
  }
  /**
   * Does a fuel plan still work at these speeds? Each stretch (start → stop 1 → … → end) burns its extra gas from what
   * you'd have arrived with; the tank must never run dry (you buy back what driving faster used at the next stop).
   * -> {ok, worst: {leg, a, b, margin(gal)}, bad: [{a, b}]}
   */
  function fuelCheck(plan, rates, totalMi) {
    if (!plan || !plan.ok) return { ok: false, worst: null, bad: [] };
    var pts = [0], arr = [];
    purchases(plan).forEach(function (st) { pts.push(st.d); arr.push(st.arriveGal); });
    pts.push(totalMi); arr.push(plan.arriveGal);
    var worst = null, bad = [];
    for (var i = 0; i < arr.length; i++) {
      var m = arr[i] - extraBetween(rates, pts[i], pts[i + 1]);
      if (!worst || m < worst.margin) worst = { leg: i, a: pts[i], b: pts[i + 1], margin: m };
      if (m < -1e-6) bad.push({ a: pts[i], b: pts[i + 1] });
    }
    return { ok: !bad.length, worst: worst, bad: bad };
  }

  /** The route as you'll drive it: gas used includes the extra for your cruising speeds (rates from speedRates). */
  // These rate arrays are immutable snapshots. Share their cumulative integral
  // across fuel queries and the thousands of arrival-clock/discount quotes.
  var rateIndexes=new WeakMap();
  function indexedRates(rates) {
    var hit=rateIndexes.get(rates);if(hit)return hit;

    // Integrate once. Long traffic profiles contain thousands of speed sections;
    // scanning all of them at every station (and every optimizer retry) is quadratic.
    // Events also preserve the old additive behavior for overlapping sections.
    var events=[];rates.forEach(function(r){if(r.to>r.from&&r.rate){events.push([r.from,r.rate],[r.to,-r.rate]);}});
    events.sort(function(a,b){return a[0]-b[0];});
    var xs=[],areas=[],slopes=[],area=0,slope=0,previous=events.length?events[0][0]:0;
    for(var i=0;i<events.length;){var x=events[i][0];area+=(x-previous)*slope;while(i<events.length&&events[i][0]===x)slope+=events[i++][1];xs.push(x);areas.push(area);slopes.push(slope);previous=x;}
    function integral(d){var lo=0,hi=xs.length;while(lo<hi){var mid=(lo+hi)>>>1;if(xs[mid]<=d)lo=mid+1;else hi=mid;}var j=lo-1;return j<0?0:areas[j]+(d-xs[j])*slopes[j];}
    var zero=integral(0),value=function(d){return d>0?integral(d)-zero:0;};rateIndexes.set(rates,value);return value;
  }
  function withSpeeds(model,rates){
    if(!rates||!rates.some(function(r){return r.rate;}))return model;
    var extra=indexedRates(rates),m=Object.create(model);
    m.galTo=function(d){return model.galTo(d)+extra(d);};
    m.speedRates = rates;
    return m;
  }
  /**
   * Is there any fuel plan at all (plan.ok) for these options at these speeds? A quick check: hop to the farthest
   * station you can reach with at least the buffer left (anything on the way to the first stop, like the planner),
   * fill up, repeat; done when the end is in reach with arriveGal left. o: plan options on the plain (limit-speed) model.
   */
  function reachable(o, rates) {
    o=withoutSkipped(o);
    if((o.destinationCharges||[]).length||(o.extraAt||[]).length)return plan(Object.assign({},o,{model:rates?withSpeeds(o.model,rates):o.model,lite:true})).ok;
    var m = o.model, end = m.totalMi;
    var G = function (d) { return m.galTo(d) + (rates ? extraBetween(rates, 0, d) : 0); };
    var det = function (c) { return (c.detourMi || 0) * m.cityGpm / 2; };
    var cs = o.cands.filter(function (c) {
      var policy=legPolicy(o,c.d);return (c.price > 0 || c.price === 0 && c.freeCharging === true) && c.d >= 0 && c.d <= end && !(policy.maxDetourMin != null && (c.detourMin || 0) > policy.maxDetourMin);
    }).sort(function (a, b) { return a.d - b.d; });
    var pos = 0, gas = o.startGal, back = 0, first = true;
    for (var hops = 0; hops <= cs.length + 1; hops++) {
      var gp = G(pos);
      if (gas - back - (G(end) - gp) - 2 * (o.step || 0.1) >= reserveBetween(o,pos,end,o.arriveGal,0,G) - 1e-9) return true;
      var best = null;
      for (var k = 0; k < cs.length; k++) {
        var c = cs[k]; if (c.d <= pos) continue;
        var used = back + G(c.d) - gp + det(c);
        if (used > o.capGal + 1e-9) break;
        if (gas - used - 2 * (o.step || 0.1) >= reserveBetween(o,pos,c.d,first?0:legPolicy(o,c.d).bufferGal,det(c),G) - 1e-9) best = c;   // the planner rounds to its grain
      }
      if (!best) return false;
      pos = best.d; gas = o.fillCap || o.capGal; back = det(best); first = false;
    }
    return false;
  }

  var api = { minFillMax: minFillMax, withSpeeds: withSpeeds, reachable: reachable, speedRates: speedRates, extraBetween: extraBetween, fuelCheck: fuelCheck, projectLegs: projectLegs, coveredBefore: coveredBefore, legModels: legModels, joinRoutes: joinRoutes, exportLegs: exportLegs, fullAddress: fullAddress, parseData: parseData, shortLabel: shortLabel, extractUrl: extractUrl, isShortLink: isShortLink, parseMapsUrl: parseMapsUrl, decodePolyline: decodePolyline,
    encodePolyline: encodePolyline, buildRoute: buildRoute, loaded: loaded, likely: likely, project: project, chunks: chunks, samplePoints: samplePoints,
    optimize: optimize, preferFree: preferFree, previewCandidates:previewCandidates, nearFill: nearFill, detourOk: detourOk, plan: plan, topUps: topUps, account: account, legSummaries:legSummaries, mirror: mirror, reverseModel: reverseModel, exportUrl: exportUrl, hav: hav, bufferSweep: bufferSweep, marks: marks, idealStart: idealStart };
  /** Absolute stop-aware clock, with destination departure constraints kept out of driving time. */
  function travelClock(m,d,depart,stops,waits,options,charges){
    var before=function(at,inclusive){return ((stops||[]).filter(function(s){return s.c.d<at||inclusive&&s.c.d===at;}).reduce(function(n,s){return n+stopDelay(options||{},s);},0)+(charges||[]).filter(function(s){return s.d<at||inclusive&&s.d===at;}).reduce(function(n,s){return n+s.minutes;},0))*60000;},extra=0;
    var rates=options&&options.drivingRates,driving=rates&&indexedRates(rates);function drive(at){return m.timeTo(at)*1000+(driving?driving(at)*3600000:0);}
    (waits||[]).filter(function(w){return w.d<=d;}).slice().sort(function(a,b){return a.d-b.d;}).forEach(function(w){extra+=Math.max(0,w.at-(depart+drive(w.d)+before(w.d,true)+extra));});
    return depart+drive(d)+before(d)+extra;
  }
  function scheduleTimeline(o,p){
    var m=o.model,depart=o.rewardDepartAt,ends=m.legEnds&&m.legEnds.length?m.legEnds:[m.totalMi],clock=depart,from=0,rows=[];
    ends.forEach(function(to,i){var requested=(o.legDepartures||[])[i],wait=(o.waits||[]).find(function(w){return Math.abs(w.d-from)<.001;}),start=Math.max(clock,Number.isFinite(requested)?requested:clock,wait?wait.at:clock),service=(p.stops||[]).filter(function(s){return s.c.d>from&&s.c.d<=to;}).reduce(function(n,s){return n+stopDelay(o,s);},0),driving=(m.timeTo(to)-m.timeTo(from))/60;
      (o.drivingRates||[]).forEach(function(r){driving+=Math.max(0,Math.min(to,r.to)-Math.max(from,r.from))*r.rate*60;});
      var arrival=start+(driving+service)*60000,destination=(p.destinationCharges||[]).filter(function(c){return c.index===i;}).reduce(function(n,c){return n+c.minutes;},0),ready=arrival+destination*60000;
      rows.push({depart:start,arrive:arrival,ready:ready,drivingMinutes:driving,serviceMinutes:service,destinationMinutes:destination,waitMinutes:(start-clock)/60000,from:from,to:to});clock=ready;from=to;
    });return rows;
  }
  api.travelClock=travelClock;api.scheduleTimeline=scheduleTimeline;
  api.restoreModel=makeModel;api.joinTruck=joinTruck;api.destinationCharge=destinationCharge;api.purchases=purchases;api.purchasePrice=purchasePrice;api.serviceMinutes=serviceMinutes;api.stopDelay=stopDelay;
  api.workerSource='('+initTrip.toString()+')(self);';
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Trip = api;
})(this);
