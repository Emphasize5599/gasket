// A small made-up road network for the truck route tests: a "car" router stands in for Google (shortest time through the
// link's stops) and a "truck" router for Valhalla (skips roads the rig can't use).
const path = require('path'), T = require(path.join(process.env.GASKET_TRUCK_SOURCE || path.join(__dirname, '../assets/web'), 'truckroute.js')), MI = 1609.344;

/** nodes: {A:[east miles, north miles]}; roads: [from, to, mph, {low, toll, oneWay, limit, name, use}] */
function world(nodes, roads) {
  const O = [35, -92], ll = p => [O[0] + p[1] * MI / 110574, O[1] + p[0] * MI / (111320 * Math.cos(O[0] * Math.PI / 180))];
  const E = roads.map(([a, b, mph, o], i) => ({ i, a, b, mph, ...(o || {}), A: nodes[a], B: nodes[b] })), len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const xy = p => [(p.lng - O[1]) * 111320 * Math.cos(O[0] * Math.PI / 180) / MI, (p.lat - O[0]) * 110574 / MI];
  function snap(p, ok) { const q = xy(p); let best = null; E.filter(ok).forEach(e => { const dx = e.B[0] - e.A[0], dy = e.B[1] - e.A[1], t = Math.max(0, Math.min(1, ((q[0] - e.A[0]) * dx + (q[1] - e.A[1]) * dy) / (dx * dx + dy * dy))), s = [e.A[0] + dx * t, e.A[1] + dy * t], d = len(q, s); if (!best || d < best.d) best = { d, e, t, s }; }); return best; }
  function leg(p, q, ok, cost) {      // Dijkstra between two spots on roads
    const a = snap(p, ok), b = snap(q, ok); if (!a || !b) return null;
    const G = {}, add = (x, y, e, s, t) => { const L = len(s, t); (G[x] = G[x] || []).push({ to: y, c: cost(e, L), L, e, s, t }); };
    E.filter(ok).forEach(e => { add(e.a, e.b, e, e.A, e.B); if (!e.oneWay) add(e.b, e.a, e, e.B, e.A); });
    add('_s', a.e.b, a.e, a.s, a.e.B); if (!a.e.oneWay) add('_s', a.e.a, a.e, a.s, a.e.A);
    add(b.e.a, '_t', b.e, b.e.A, b.s); if (!b.e.oneWay) add(b.e.b, '_t', b.e, b.e.B, b.s);
    if (a.e === b.e && (!a.e.oneWay || b.t >= a.t)) add('_s', '_t', a.e, a.s, b.s);
    const D = { _s: 0 }, P = {}, done = new Set();
    for (;;) { let u = null; for (const k in D) if (!done.has(k) && (u == null || D[k] < D[u])) u = k; if (u == null || u === '_t') break; done.add(u); (G[u] || []).forEach(x => { if (D[u] + x.c < (D[x.to] ?? Infinity)) { D[x.to] = D[u] + x.c; P[x.to] = { u, x }; } }); }
    if (D._t == null) return null; const out = []; for (let k = '_t'; k !== '_s'; k = P[k].u) out.unshift(P[k].x); return out.filter(x => x.L > 1e-6);
  }
  function route(points, ok, cost) { const parts = []; for (let i = 1; i < points.length; i++) { const l = leg(points[i - 1], points[i], ok, cost); if (!l) return null; parts.push(...l); (parts.legs = parts.legs || []).push(l); } return parts; }
  const shape = parts => { const pts = [ll(parts[0].s)]; parts.forEach(x => { const n = Math.max(1, Math.ceil(x.L / 0.25)); for (let k = 1; k <= n; k++) pts.push(ll([x.s[0] + (x.t[0] - x.s[0]) * k / n, x.s[1] + (x.t[1] - x.s[1]) * k / n])); }); return pts; };
  const sum = (p, f) => p.reduce((n, x) => n + f(x), 0), time = (e, L) => L / e.mph;
  const W = { at: (x, y, more) => { const p = ll([x, y]); return { lat: p[0], lng: p[1], ...more }; }, asked: [], bodies: [], last: null, traces: 0 };
  W.route = async body => {
    W.bodies.push(body); const t = body.costing_options.truck, gone = (body.exclude_locations || []).map(l => snap({ lat: l.lat, lng: l.lon }, () => true).e), hour = body.date_time ? +body.date_time.value.slice(11, 13) : null, fits = e => !(e.shut && hour != null && e.shut(hour)) && !gone.includes(e) && !e.carOnly && !(e.low && t.height > e.low), pts = body.locations.map(l => ({ lat: l.lat, lng: l.lon }));
    const ask = ok => route(pts, ok, time), trip = p => ({ trip: { status: 0, units: 'miles', summary: { length: sum(p, x => x.L), time: sum(p, x => x.L / x.e.mph) * 3600, has_toll: p.some(x => x.e.toll) }, legs: p.legs.map(l => ({ shape: T.encode(shape(l)), summary: {}, maneuvers: l.map(() => ({ begin_shape_index: 0 })) })) } });
    // W.quirk: like Valhalla on long routes, leaves the highway and comes straight back on for no reason
    const p = ask(e => fits(e) && !(t.exclude_tolls && e.toll) && !(W.quirk && pts.length === 2 && e.under)); if (!p) return { error_code: 442, error: 'No path could be found for input' };
    const j = trip(p); 
    if (body.alternates) { const used = new Set(p.map(x => x.e)); const alt = []; used.forEach(u => { const q = ask(e => fits(e) && !(t.exclude_tolls && e.toll) && e !== u); if (q && T.hav(shape(q).pop(), shape(p).pop()) < 1 && T.hav(shape(q)[0], shape(p)[0]) < 1 && sum(q, x => x.L) < 1.6 * sum(p, x => x.L)) alt.push(q); }); j.alternates = alt.sort((a, b) => sum(a, x => x.L / x.e.mph) - sum(b, x => x.L / x.e.mph)).slice(0, body.alternates).map(q => { const a = trip(q); return a; }); }
    return j;
  };
  /** The roads a line follows, in order, like an exact edge walk. */
  function walk(pts) { const o = []; for (let i = 1; i < pts.length; i++) { const a = { lat: pts[i - 1][0], lng: pts[i - 1][1] }, b = { lat: pts[i][0], lng: pts[i][1] }, L = T.hav(pts[i - 1], pts[i]) / MI; if (L < 1e-6) continue; const e = snap({ lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 }, () => true).e, last = o[o.length - 1]; if (last && last.e === e) last.L += L; else o.push({ e, L }); } return o; }
  W.trace = async body => { W.traces++; const pts = T.decode(body.encoded_polyline), p = walk(pts); W.traced = pts; return { units: 'miles', edges: p.map(x => ({ length: x.L, use: x.e.use || 'road', names: [x.e.name || x.e.a + x.e.b], bridge: !!x.e.deck, speed_limit: x.e.limit === undefined ? 55 : x.e.limit, toll: !!x.e.toll, road_class: x.e.cls || 'primary', traversability: x.e.oneWay ? 'forward' : 'both', end_node: { type: 'street_intersection', intersecting_edges: [{ driveability: 'both' }] } })) }; };
  W.google = async url => {
    W.asked.push(url); if (W.googleDown) return { error: 'no page' }; const q = new URL(url).searchParams, pt = s => { const [a, b] = s.split(',').map(Number); return { lat: a, lng: b }; };
    const p = route([pt(q.get('origin')), ...(q.get('waypoints') || '').split('|').filter(Boolean).map(pt), pt(q.get('destination'))], e => !(q.get('avoid') === 'tolls' && e.toll) && !e.truckOnly, time);
    const pts = shape(p).map(x => [x[0] + (W.shift || 0) / 110574, x[1]]); return { routes: [{ pts, miles: +sum(p, x => x.L).toFixed(1), minutes: sum(p, x => x.L / x.e.mph) * 60, tolls: p.some(x => x.e.toll) }] };
  };
  W.shape = shape; return W;
}
module.exports = { world, io: (W, more) => ({ route: W.route, trace: W.trace, google: W.google, ...more }) };
