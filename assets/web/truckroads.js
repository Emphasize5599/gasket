/* Truck roads for the whole trip (docs/TRUCK_ROUTE_STEP.md). A route from the truck router is put in the shape the rest of
 * the planner takes from Google (Trip.buildRoute), with a `truck` part. fits() is the one check on whether a route may be
 * used for the rig in front of us; everything that plans, reuses or reopens a route asks it.
 * Pure; the pages are in tripui.js and truckrouteui.js. Tests: tests/truck-roads.test.js. */
(function (root) {
  'use strict';
  var MI = 1609.344, VERSION = 1;
  var MOST = 3;                 // routes listed for each stretch between two of the trip's stops
  function R() { return root.TruckRoute || require('./truckroute.js'); }

  /** Everything that changes which roads the rig gets. rig: Rig.of(); tolls: the app's toll settings. */
  function sig(rig, tolls) {
    var t = tolls || {}, p = t.policy || {}, paid = R().tollsAllowed(t);
    var s = JSON.stringify([VERSION, rig.heightIn, rig.widthIn, rig.lengthFt, rig.weightLb, rig.hazmat || null, paid, paid && t.priority === 'time' && p.limited ? [p.scope || 'leg', String(p.max)] : 0].concat(rig.bus ? ['bus'] : rig.semi ? ['semi'] : [], rig.axles ? ['axles', rig.axles] : [], ['axle limits', rig.trailerAxles || 0, rig.axlesSure ? 1 : 0], rig.kpraFt != null ? ['kingpin', rig.kpraFt, rig.trailerFt || 0] : [])), h = 5381, g = 7;
    for (var i = 0; i < s.length; i++) { h = (h * 33 ^ s.charCodeAt(i)) >>> 0; g = (g * 31 + s.charCodeAt(i)) >>> 0; }
    return h.toString(36) + g.toString(36);
  }
  /** raw: a route; want: {sig} when this trip needs truck roads, null when it uses car roads. */
  function fits(raw, want) { return !!raw && (want ? !!(raw.truck && raw.truck.v === VERSION && raw.truck.sig === want.sig) : !raw.truck); }

  /** "I 40" as the rest of the app reads road names. */
  function road(name) { return String(name || '').replace(/^(I|US|[A-Z]{2}) (\d)/, '$1-$2'); }
  /** The roads as steps: one for each stretch of the same name and speed, at the truck's own times. */
  function steps(r) {
    var T = r.time && r.time.segs, P = r.pieces; if (!T || !T.length || !P || !P.length) return [];
    var out = [], j = 0, name = '';
    P.forEach(function (p) {
      var a = p.from / MI, z = p.to / MI; if (p.name && (z - a > 0.1 || !name)) name = road(p.name);
      while (a < z - 1e-9) {
        while (j < T.length - 1 && T[j].toMi <= a + 1e-9) j++;
        var e = j < T.length - 1 ? Math.min(z, T[j].toMi) : z, last = out[out.length - 1];
        if (last && last.name === name && last.mph === T[j].mph) last.mi += e - a; else out.push({ name: name, mph: T[j].mph, mi: e - a });
        a = e;
      }
    });
    var sec = out.reduce(function (n, x) { return n + x.mi / x.mph * 3600; }, 0), k = sec > 0 ? r.minutes * 60 / sec : 1;      // waits at junctions, spread over it
    return out.map(function (x) { return { distanceMeters: x.mi * MI, staticDuration: (x.mi / x.mph * 3600 * k).toFixed(1) + 's', navigationInstruction: { instructions: x.name ? 'Continue on ' + x.name : '' } }; });
  }
  /** The road or two most of it is on. */
  function title(r, bus) {
    var by = {}; (r.pieces || []).forEach(function (p) { if (p.name && p.use === 'road') by[road(p.name)] = (by[road(p.name)] || 0) + p.to - p.from; });
    var names = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).slice(0, 2); if (names.length > 1 && by[names[1]] < 0.15 * by[names[0]]) names.pop();
    return names.join(' and ') || (bus ? 'Bus route' : 'Truck route');
  }
  function bridge(b) { return b.weight || b.shut || b.long ? Object.assign({}, b) : Object.assign({ kind: b.kind, id: b.id, over: b.over || '', under: b.under || '', cm: b.cm, lat: b.lat, lng: b.lng }, b.across ? { across: true, laneCm: b.laneCm } : b.lengthwise ? { lengthwise: true } : {}); }

  /** Railroad bridges, kept small: whole records only for what is shown. */
  function railPart(s) { return s && { checked: s.checked, date: s.date, unknown: s.unknown.map(bridge), near: s.near.map(bridge), avoided: s.avoided.map(bridge), interstate: s.interstate, partial: s.partial, crowded: s.crowded }; }

  /** Bridges listed as closed, the same way. */
  function shutPart(s) { return s && { checked: s.checked, date: s.date, on: s.on.map(bridge), avoided: s.avoided.map(bridge) }; }

  /** Roads with a length limit, the same way. */
  function longPart(s) { return s && { checked: s.checked, date: s.date, on: s.on.map(bridge), avoided: s.avoided.map(bridge), none: !!s.none, gaps: s.gaps || [], detour: s.detour ? Object.assign({}, s.detour, { why: s.detour.why.map(bridge) }) : null }; }

  /** Published road closures, the same way, with when the lists were read and for which states. */
  function livePart(s) { return s && { checked: s.checked, at: s.at, states: s.states, on: s.on, limits: s.limits, avoided: s.avoided }; }

  /** Posted weight limits, the same way. */
  function loadPart(s) { return s && { checked: s.checked, date: s.date, likely: s.likely.map(bridge), maybe: s.maybe.map(bridge), avoided: s.avoided.map(bridge), crowded: s.crowded }; }

  /** One of tripRoads' answers as a route the planner takes. meta: {sig, local, found: tripRoads' whole answer} */
  function toRaw(r, meta) {
    var F = R(), B = meta.found && meta.found.bridges, st = steps(r), dur = Math.round(r.minutes * 60) + 's', likely = [], unsure = [];
    (r.low && r.low.unsure || []).forEach(function (h) { var l = h.likely ? likely : unsure; if (!l.some(function (x) { return x.id === h.bridge.id; })) l.push(Object.assign(bridge(h.bridge), { mi: h.d / MI })); });
    return { description: title(r, meta.bus), distanceMeters: r.miles * MI, duration: dur, polyline: { encodedPolyline: F.encode(r.pts, 5) }, legs: [{ distanceMeters: r.miles * MI, duration: dur, steps: st }],
      truck: Object.assign(meta.bus ? { bus: true } : {}, { v: VERSION, sig: meta.sig, hasToll: !!r.hasToll, local: meta.local || null, topMph: meta.topMph || null, needIn: meta.found && meta.found.rig ? meta.found.rig.heightIn : null, likely: likely, unsure: unsure,
        avoided: B ? B.avoided.concat(r.around || []).map(bridge) : [], checked: !!B && !!r.pieces, across: true, listDate: B ? B.date : null, partial: !!(B && B.partial), crowded: !!(B && B.crowded), rail: railPart(r.railSaid), weights: loadPart(r.loadSaid), closed: shutPart(r.shutSaid), live: livePart(r.liveSaid), long: longPart(r.longSaid), roads: r.liveSaid ? (root.RoadClosures || require('./roadclosures.js')).slim(r.pieces) : null, bans: meta.found && meta.found.bans || { state: 'missing', date: null }, lists: root.RoadData && root.RoadData.one ? root.RoadData.one.versions() : null,
        back: r.back && r.back.mi != null ? { mi: Math.round(r.back.mi * 10) / 10, over: r.back.over } : null, knownMi: r.time ? r.time.knownMi : null, accessMi: r.accessMi, shape: F.encode(r.pts, 6), heights: r.heights ? { every: r.heights.every, list: r.heights.list.map(function (z) { return Math.round(z * 10) / 10; }) } : null }) };
  }
  /** How many of these routes take back roads that save too little time (TruckRoute.mainFirst). */
  function backs(raws) { return (raws || []).filter(function (r) { return r && r.truck && r.truck.back && r.truck.back.over; }).length; }
  /** The worst state of the truck routes among these; null when there are none. */
  function worst(raws) { return (raws || []).reduce(function (w, r) { return r && r.truck ? R().worse(w, r.truck.bans || { state: 'old', date: null }) : w; }, null); }
  var AGAIN = 'get the routes again';
  var BANS = {
    checked: ['Roads closed to trucks', 'Your truck map has the closed roads that OpenStreetMap marks. Some aren’t marked, and a route can still use one to reach a stop. Follow the signs.'],
    adding: ['Roads closed to trucks weren’t checked', 'They’re being added to your truck map now. When that’s done, ' + AGAIN + '.'],
    not_checked: ['Roads closed to trucks weren’t checked', 'They couldn’t be added to your truck map. Restart Gasket Truck Routes on your Umbrel, then ' + AGAIN + '.'],
    missing: ['Roads closed to trucks weren’t checked', 'Your truck map doesn’t say if it has them. Update Gasket Truck Routes on your Umbrel, then ' + AGAIN + '.'],
    old: ['Roads closed to trucks weren’t checked', 'This route was found before Gasket kept track of that. To check, ' + AGAIN + '.']
  };
  var BUS_BANS = 'Gasket keeps a bus off parkways and freeways that OpenStreetMap marks as closed to trucks, because many of them ban buses too. Your route may use other streets closed to trucks. Some bans aren’t marked. Follow the signs.';
  /** Were roads closed to trucks checked on these routes? In words, for the pages. It never says a route has none. */
  function bans(raws) { var w = worst(raws); return w && banWords(w, raws.some(function (r) { return r && r.truck && r.truck.bus; })); }
  function banWords(b, bus) { var s = b && BANS[b.state] ? b.state : 'old'; return { state: s, ok: s === 'checked', date: b && b.date || null, title: BANS[s][0], text: bus && s === 'checked' ? BUS_BANS : BANS[s][1], again: s !== 'checked' }; }
  /** The planned roads for TruckRoute.planTrip's guide. raws: each trip leg's chosen route; miles: the plan's own length. */
  function guide(raws, miles) {
    if (!raws.length || !raws.every(function (r) { return r && r.truck && r.truck.shape; })) return null;
    var F = R(), pts = [], high = [], base = 0, all = true;
    raws.forEach(function (r) {
      var p = F.decode(r.truck.shape, 6), n = F.measure(p).length, h = r.truck.heights; if (h) h.list.forEach(function (z, i) { high.push([base + Math.min(n, i * h.every), z]); }); else all = false; base += n;
      if (pts.length && p.length && F.hav(pts[pts.length - 1], p[0]) < 1) p = p.slice(1); pts = pts.concat(p);
    });
    var line = F.measure(pts);
    return { pts: pts, line: line, miles: miles, hasToll: raws.some(function (r) { return r.truck.hasToll; }), rail: raws.every(function (r) { return r.truck.rail && r.truck.rail.checked; }), lengths: raws.every(function (r) { return r.truck.long && r.truck.long.checked; }), bans: worst(raws), minutes: raws.reduce(function (n, r) { return n + parseFloat(r.duration) / 60; }, 0), heights: all ? F.even(high, line.length) : null };
  }

  /** How far a leg's links are from the plan's miles for it (detours included). It matters over MI, or over SHARE of the leg
   *  once that is at least LEAST_MI. */
  var MATTERS = { MI: 2, SHARE: 0.03, LEAST_MI: 0.5 };
  function against(leg, plan) { var d = leg.miles - plan.mi, a = Math.abs(d); return { diff: d, matters: a > MATTERS.MI || a > MATTERS.LEAST_MI && a > MATTERS.SHARE * plan.mi }; }
  /**
   * Measured detours for the plan's fuel stops. What a leg's links add to its planned road goes to the fuel stops at
   * its ends: half each, or all of it to the only one. rows: [{miles, roadMi (the plan, no detours), from, to: fuel stop ids or
   * null}] -> {id: miles}
   */
  function detours(rows) {
    var out = {}; rows.forEach(function (r) { var ids = [r.from, r.to].filter(Boolean); ids.forEach(function (id) { out[id] = (out[id] || 0) + (r.miles - r.roadMi) / ids.length; }); });
    Object.keys(out).forEach(function (k) { out[k] = Math.max(0, Math.round(out[k] * 100) / 100); }); return out;
  }

  /** For the Route and Hazards cards: what is known of low bridges and railroad bridges on a route. */
  function bridges(raw) {
    var t = raw && raw.truck; if (!t) return null;
    function line(b) { return R().bridgeLabel(b); }
    // a route saved before railroad bridges were looked at counts as not checked
    var q = t.rail || { checked: false, unknown: [], near: [], avoided: [], interstate: 0 }, rail = { checked: q.checked, date: q.date || null, unknown: q.unknown.map(line), near: q.near.map(line), avoided: q.avoided.map(line), interstate: q.interstate, partial: !!q.partial, crowded: !!q.crowded };
    // and one saved before weight limits were looked at (2026-12-23) too
    var w = t.weights || { checked: false, likely: [], maybe: [], avoided: [] }, names = root.BridgeWeights || typeof require === 'function' && require('./bridgeweights.js'), weights = { checked: !!w.checked, axle: w.likely.some(function (b) { return b.kindOf === 'axle'; }), likely: w.likely.map(line), maybe: w.maybe.map(function (b) { return names.name(b); }), avoided: w.avoided.map(line) };
    // or before bridges listed as closed were (2026-12-29)
    var s = t.closed || { checked: false, on: [], avoided: [] }, closed = { checked: !!s.checked, on: s.on.map(line), avoided: s.avoided.map(line) };
    // or before published road closures were (2026-12-31); those are only ever as good as the hour they were read
    var v = t.live || { checked: false, at: null, states: null, on: [], limits: [], avoided: [] }, live = { checked: !!v.checked, at: v.at, states: v.states, on: v.on.map(line), sure: v.on.some(function (b) { return !b.why.length; }), limits: v.limits.map(line), avoided: v.avoided.map(line) };
    // or before length limits were (2027-01-02). no: the rig breaks it; advised: only advice; maybe: a measurement isn't known
    var g = t.long || { checked: false, on: [], avoided: [] }, long = { checked: !!g.checked, no: g.on.filter(function (b) { return b.no && !b.adv; }).map(line), advised: g.on.filter(function (b) { return b.no && b.adv; }).map(line), maybe: g.on.filter(function (b) { return !b.no; }).map(line), avoided: g.avoided.map(line), none: !!g.none, gaps: g.gaps || [], detour: g.detour ? { miles: g.detour.miles, minutes: g.detour.minutes, legal: g.detour.legal, why: g.detour.why.map(line) } : null };
    // across: were bridges it drives over looked at too? Not on routes saved before 2026-12-23. says: 'goes under a low bridge'
    return { across: !!t.across, says: (root.LowBridges || require('./lowbridges.js')).meets(t.likely || []), rail: rail, weights: weights, closed: closed, live: live, long: long, needIn: t.needIn, checked: t.checked, partial: t.partial, crowded: t.crowded, date: t.listDate, likely: (t.likely || []).map(line), near: (t.unsure || []).map(line), avoided: (t.avoided || []).map(line) };
  }

  var api = { VERSION: VERSION, MOST: MOST, MATTERS: MATTERS, sig: sig, fits: fits, road: road, steps: steps, toRaw: toRaw, guide: guide, against: against, detours: detours, bridges: bridges, bans: bans, banWords: banWords, backs: backs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TruckRoads = api;
})(typeof window === 'undefined' ? globalThis : window);
