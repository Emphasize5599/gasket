// Truck routes rebuilt in Google Maps (truckroute.js), on a small made-up road network: a "car" router stands in for
// Google (shortest time through the link's stops) and a "truck" router for Valhalla (skips roads the rig can't use).
const assert = require('assert'), path = require('path');
const T = require(path.join(process.env.GASKET_TRUCK_SOURCE || path.join(__dirname, '../assets/web'), 'truckroute.js'));
const MI = 1609.344, near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b);
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000, hazmat: false };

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
    W.bodies.push(body); const t = body.costing_options.truck, gone = (body.exclude_locations || []).map(l => snap({ lat: l.lat, lng: l.lon }, () => true).e), fits = e => !gone.includes(e) && !e.carOnly && !(e.low && t.height > e.low), pts = body.locations.map(l => ({ lat: l.lat, lng: l.lon }));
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
const io = (W, more) => ({ route: W.route, trace: W.trace, google: W.google, ...more });
const clear = s => s.junctionFt == null || s.junctionFt > 300;      // null: none within a quarter mile
const same = (a, b) => T.hav([a.lat, a.lng], [b.lat, b.lng]) < 5;
const banned = r => { const d = T.describe(r), s = JSON.stringify(d); assert.ok(!/\bsafe\b|truck-safe|is clear|route clear|all clear|guarantee/i.test(s), s); return d; };

(async () => {
  // ---- the rig: nothing about height is assumed ----
  const r0 = T.rig({ widthIn: 102 }); assert.equal(r0.ok, false); assert.deepEqual(r0.missing, ['height']); assert.equal(r0.options, null);
  const r1 = T.rig(RIG); assert.deepEqual(r1.options, { height: 4.12, width: 2.6, length: 21.34, weight: 36.29, hazmat: false }); assert.deepEqual(r1.assumed, []);
  assert.deepEqual(T.rig({ heightIn: 156 }).assumed, ['width', 'length', 'weight', 'no hazmat']); assert.equal(T.rig({ heightIn: 156, hazmat: true }).options.hazmat, true);
  for (const h of [0, '', null, 'x', -3]) assert.equal(T.rig({ heightIn: h }).ok, false, String(h));

  // ---- encoding ----
  const some = [[35.123456, -92.654321], [35.2, -92.1], [-1.5, 3.25]]; assert.deepEqual(T.decode(T.encode(some)), some);

  // ---- comparing lines in order ----
  const W0 = world({ A: [0, 0], B: [10, 0] }, [['A', 'B', 60]]), line = (...p) => { const o = []; for (let i = 1; i < p.length; i++) { const n = Math.ceil(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / 0.05); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const q = W0.at(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / n); o.push([q.lat, q.lng]); } } return o; };
  const straight = line([0, 0], [10, 0]);
  assert.ok(T.compare(straight, line([0, 0.01], [10, 0.01])).ok, 'the other carriageway is the same road');
  let c = T.compare(straight, line([0, 0], [4, 0], [4.05, 0.08], [6, 0.08], [6.05, 0], [10, 0])); assert.equal(c.ok, false, 'a parallel road 420 ft away'); assert.equal(c.differs.length, 1); near(c.differs[0].fromMi, 4, 0.15); near(c.differs[0].toMi, 6, 0.15); near(c.maxFt, 422, 25);
  c = T.compare(line([0, 0], [5, 0], [5, 1], [6, 1], [6, 0], [5, 0], [5, -3]), line([0, 0], [5, 0], [5, -3])); assert.equal(c.ok, false, 'a loop Google skips'); near(c.differs[0].truckMi, 4, 0.3); assert.ok(c.differs[0].googleMi < 0.2);
  c = T.compare(straight, line([0, 0], [7, 0], [4, 0], [10, 0])); assert.equal(c.ok, false, 'doubling back on the same road: every point is on the truck line'); near(c.differs.reduce((n, x) => n + x.googleMi - x.truckMi, 0), 6, 0.3);
  c = T.compare(straight, line([10, 0], [0, 0])); assert.equal(c.ok, false, 'the same road the other way');
  c = T.compare(straight, line([0, 0], [9, 0])); assert.equal(c.ok, false, 'stops short of the fuel stop');
  c = T.compare(straight, line([0, 0], [9.95, 0], [9.95, 0.05], [10, 0.05])); assert.ok(c.ok && c.ends.length === 1, 'a driveway apart at the end is reported, not failed');
  assert.equal(T.compare(straight, []).ok, false);

  // ---- a low bridge on the direct road ----
  const bridge = () => world({ A: [0, 0], B: [4, 0], C: [6, 0], D: [10, 0], N1: [4, 3], N2: [6, 3] }, [['A', 'B', 50], ['B', 'C', 50, { low: 3.6 }], ['C', 'D', 50], ['B', 'N1', 35], ['N1', 'N2', 35], ['N2', 'C', 35]]);
  let W = bridge(), from = W.at(0, 0), fuel = W.at(10, 0, { label: 'Fuel' });
  let r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 200 }, io(W));
  assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.how, 'direct'); assert.equal(r.links.length, 1); near(r.miles, 16, 0.2, 'around it'); assert.equal(r.links[0].stops.length, 1); assert.ok(r.links[0].stops[0].added);
  const g = await W.google(r.links[0].url); assert.ok(g.routes[0].pts.some(p => p[0] > W.at(5, 2.5).lat), 'the link itself goes around'); assert.equal(new URL(r.links[0].url).searchParams.get('destination'), fuel.lat.toFixed(6) + ',' + fuel.lng.toFixed(6));
  assert.ok(r.links[0].stops.every(s => !s.onRamp && clear(s))); near(r.speed.share, 1, 1e-9); assert.ok(r.requests.google <= 6);
  let d = banned(r); assert.match(JSON.stringify(d), /may reroute/); assert.match(JSON.stringify(d), /OpenStreetMap are not known/);
  r = await T.planLeg({ from, fuel: [fuel], rig: { ...RIG, heightIn: 120 }, rangeMi: 200 }, io(W)); assert.equal(r.links[0].stops.length, 0, 'a 10 ft rig fits: no stops needed');
  W.asked.length = W.bodies.length = 0; r = await T.planLeg({ from, fuel: [fuel], rig: { widthIn: 102 }, rangeMi: 200 }, io(W)); assert.equal(r.status, 'missing-height'); assert.equal(W.bodies.length + W.asked.length, 0, 'nothing is asked without a height'); assert.match(banned(r).title, /height/);
  assert.equal((await T.planLeg({ from, fuel: [fuel], rig: RIG }, io(W))).status, 'range-missing');

  // ---- a long leg needing several stops, some of them spare ----
  const N = {}, R = []; for (let i = 0; i <= 6; i++) { N['m' + i] = [i * 30, 0]; N['u' + i] = [i * 30 + 5, 6]; N['v' + i] = [i * 30 + 25, 6]; }
  const ladder = bad => { const rd = []; for (let i = 0; i < 6; i++) { rd.push(['m' + i, 'm' + (i + 1), 65, bad.includes(i) ? { low: 3.8 } : {}]); rd.push(['m' + i, 'u' + i, 45], ['u' + i, 'v' + i, 45], ['v' + i, 'm' + (i + 1), 45]); } return world(N, rd); };
  W = ladder([1, 3, 5]); from = W.at(0, 0); fuel = W.at(180, 0, { label: 'Fuel' });
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 400 }, io(W)); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.links[0].stops.length, 3); assert.ok(r.links[0].maxFt <= 165); assert.ok(r.requests.google <= 12, 'asked ' + r.requests.google);
  const miles = r.links[0].stops.map(s => s.mile); assert.deepEqual(miles, miles.slice().sort((a, b) => a - b), 'in route order');

  // ---- the limit counts your own stops; over it, the leg splits where a truck can stop ----
  W.asked.length = 0; const rest = W.at(75, 0, { label: 'Rest' });
  r = await T.planLeg({ from, fuel: [fuel], via: [rest], rig: RIG, rangeMi: 400, options: { alternates: 0, maxWaypoints: 3 } }, io(W)); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.how, 'split', '3 added + 1 rest is over 3'); assert.equal(r.links.length, 2); assert.ok(same(r.links[0].to, rest) && same(r.links[1].from, rest), 'your own rest stop first'); assert.ok(r.links.every(l => l.stops.length <= 3)); assert.ok(same(r.links[1].to, fuel));
  r = await T.planLeg({ from, fuel: [fuel], via: [rest], rig: RIG, rangeMi: 400, options: { alternates: 0 } }, io(W)); assert.ok(r.ok); assert.equal(r.links.length, 1); assert.equal(r.links[0].stops.length, 4); assert.equal(r.links[0].stops.filter(s => !s.added).length, 1, 'the rest stop is never trimmed');
  const park = W.at(88, 0.3, { label: 'Truck stop' }), opt2 = { alternates: 0, maxWaypoints: 2 };
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 400, options: opt2 }, io(W, { truckStops: async () => [W.at(60, 20), park] })); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.links.length, 2); assert.ok(same(r.links[0].to, park), 'a real place near the route, not one 20 miles off'); assert.match(JSON.stringify(banned(r).cautions), /2 links/);
  assert.ok(r.miles >= 180 && r.miles <= 400); r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: r.miles - 1, options: opt2 }, io(W, { truckStops: async () => [park] })); assert.equal(r.ok, false, 'both links share one tank'); assert.equal(r.links, undefined);
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 400, options: opt2 }, io(W)); assert.equal(r.status, 'couldnt-match', 'nowhere to stop'); assert.equal(r.reason, 'over-limit'); assert.equal(r.needs, 3); assert.equal(r.links, undefined); assert.match(JSON.stringify(banned(r).missing), /needs 3 stops and a link takes 2/);
  // a nearer fuel stop that needs fewer comes before splitting
  const other = W.at(80, 0, { label: 'Other fuel' }); r = await T.planLeg({ from, fuel: [fuel, other], rig: RIG, rangeMi: 400, options: { alternates: 0, maxWaypoints: 2 } }, io(W, { truckStops: async () => [park] })); assert.equal(r.how, 'other-fuel-stop'); assert.ok(same(r.fuel, other)); assert.ok(same(r.links[0].to, other));

  // ---- trimming never drops the fuel stop, which is the destination ----
  for (const x of W.asked) { const q = new URL(x).searchParams, dest = q.get('destination'); assert.ok([fuel, other, rest, park].some(p => dest === p.lat.toFixed(6) + ',' + p.lng.toFixed(6)), 'every question ends at a real stop'); }

  // ---- range counts the longer of the two lines and the detour to the station ----
  W = bridge(); from = W.at(0, 0); fuel = W.at(10, 0, { label: 'Fuel' }); const close = W.at(4, 1, { label: 'Close' });
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 12 }, io(W)); assert.equal(r.status, 'out-of-range', '10 miles by car, 16 by truck'); near(r.milesNeeded, 16, 0.2); assert.equal(r.links, undefined); banned(r);
  r = await T.planLeg({ from, fuel: [fuel, close], rig: RIG, rangeMi: 12 }, io(W)); assert.ok(r.ok); assert.ok(same(r.fuel, close)); assert.ok(r.rangeLeftMi > 0);
  r = await T.planLeg({ from, fuel: [W.at(10, 0.4)], rig: RIG, rangeMi: 16.2, options: { alternates: 0 } }, io(W)); assert.equal(r.status, 'out-of-range', 'the way from the road to the pumps counts'); near(r.milesNeeded, 16.4, 0.1);
  r = await T.planLeg({ from, fuel: [W.at(10, 2)], rig: RIG, rangeMi: 100 }, io(W)); assert.equal(r.status, 'ends-away', 'a route that ends 2 miles from the pumps doesn’t reach them'); assert.equal(r.links, undefined); banned(r);

  // ---- tolls ----
  const tolls = more => world({ A: [0, 0], T1: [5, 0], T2: [45, 0], D: [50, 0], F1: [5, 8], F2: [45, 8] }, [['A', 'T1', 50], ['T1', 'T2', 70, { toll: true }], ['T2', 'D', 50]].concat(more === false ? [] : [['T1', 'F1', 45], ['F1', 'F2', 45], ['F2', 'T2', 45]]));
  W = tolls(); from = W.at(0, 0); fuel = W.at(50, 0); const leg = (tolls, more, prior) => T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 200, tolls, priorTolls: prior }, io(W, more)), time = { priority: 'time', policy: { allowPaid: true, limited: false } };
  r = await leg({ priority: 'time', policy: { allowPaid: false } }); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.tolls.has, false); near(r.miles, 66, 0.5); assert.match(r.links[0].url, /avoid=tolls/); assert.ok(W.bodies.every(b => b.costing_options.truck.exclude_tolls), 'only toll-free routes are asked for');
  W.bodies.length = 0; r = await leg(time); assert.ok(r.ok); assert.equal(r.tolls.has, true); assert.equal(r.tolls.cost, null, 'an unknown price is not $0'); assert.equal(W.bodies.length, 2, 'both kinds are asked for'); assert.match(JSON.stringify(banned(r).missing), /truck price isn’t known/); assert.ok(!/avoid=/.test(r.links[0].url));
  r = await leg(time, { tollCost: () => ({ cost: 4, vehicle: 'car' }) }); assert.equal(r.tolls.cost, null); assert.equal(r.tolls.carPriceIgnored, true, 'a car price is not a truck price');
  const lim = max => ({ priority: 'time', policy: { allowPaid: true, limited: true, scope: 'trip', max } }), truck = c => ({ tollCost: () => ({ cost: c, vehicle: 'truck' }) });
  r = await leg(lim(30)); assert.equal(r.tolls.has, false, 'with a limit, an unknown price takes the toll-free route'); r = await leg(lim(30), truck(20)); assert.equal(r.tolls.cost, 20); r = await leg(lim(30), truck(20), [{ has: true, cost: 15 }]); assert.equal(r.tolls.has, false, 'a trip limit counts earlier legs');
  r = await leg({ priority: 'cost', avoid: false }); assert.equal(r.tolls.has, false, 'planning for cost, an unknown toll never wins as if free'); r = await leg({ priority: 'cost', avoid: true }); assert.equal(r.tolls.has, false);
  W = tolls(false); r = await leg({ priority: 'time', policy: { allowPaid: false } }); assert.equal(r.status, 'no-toll-free'); assert.equal(r.links, undefined); assert.equal(W.asked.length, 0); assert.match(banned(r).title, /No toll-free/);
  r = await leg(lim(5), truck(20)); assert.equal(r.status, 'toll-limit'); r = await leg(time, truck(20)); assert.ok(r.ok && r.tolls.cost === 20);

  // ---- a different truck route when the best one can't be rebuilt, and one that never matches ----
  const stuck = alt => world({ A: [0, 0], B: [4, 0], C: [6, 0], D: [10, 0], N1: [4, 3], N2: [6, 3], S1: [4, -4], S2: [6, -4] }, [['A', 'B', 50], ['B', 'C', 50, { low: 3.6 }], ['C', 'D', 50], ['B', 'N1', 45, { truckOnly: true }], ['N1', 'N2', 45, { truckOnly: true }], ['N2', 'C', 45, { truckOnly: true }]].concat(alt ? [['B', 'S1', 35], ['S1', 'S2', 35], ['S2', 'C', 35]] : []));
  W = stuck(true); from = W.at(0, 0); fuel = W.at(10, 0); r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W)); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.how, 'other-route'); near(r.miles, 18, 0.3);
  // the router offers no alternates: ask again without the road Google won't follow
  W = stuck(true); r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100, options: { alternates: 0 } }, io(W)); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.how, 'other-route'); near(r.miles, 18, 0.3); assert.ok(W.bodies.some(b => (b.exclude_locations || []).length));
  W = stuck(false); r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W, { truckStops: async () => [W.at(5, 3), W.at(4, 1)] })); assert.equal(r.ok, false); assert.equal(r.status, 'couldnt-match'); assert.equal(r.links, undefined); assert.ok(!JSON.stringify(r).includes('google.com/maps'), 'no link anywhere in a failed answer'); assert.ok(r.differs.length); near(r.differs[0].fromMi, 4, 0.3); assert.ok(r.differs[0].road); assert.ok(r.requests.google <= T.DEFAULTS.maxRequests); assert.match(JSON.stringify(banned(r).missing), /Google goes another way near/);
  W.asked.length = 0; r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100, options: { maxRequests: 3 } }, io(W)); assert.ok(W.asked.length <= 3); assert.equal(r.ok, false); assert.equal(new Set(W.asked).size, W.asked.length, 'nothing is asked twice');

  // ---- stops keep off ramps and junctions ----
  W = world({ A: [0, 0], B: [4, 0], C: [8, 0], D: [12, 0], R1: [4.5, 1], N1: [5, 3], N2: [7.5, 3] }, [['A', 'B', 60], ['B', 'C', 60, { low: 3.6 }], ['C', 'D', 60], ['B', 'R1', 30, { use: 'ramp' }], ['R1', 'N1', 30, { use: 'ramp' }], ['N1', 'N2', 40, { name: 'Main St' }], ['N2', 'C', 30, { use: 'ramp' }]]); from = W.at(0, 0); fuel = W.at(12, 0);
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W)); assert.ok(r.ok); assert.ok(r.links[0].stops.length); r.links[0].stops.forEach(s => { assert.equal(s.road, 'Main St'); assert.equal(s.onRamp, false); assert.ok(clear(s), String(s.junctionFt)); });
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, { route: W.route, google: W.google }); assert.ok(r.ok, 'works without road data'); assert.equal(r.speed.unavailable, true); assert.match(JSON.stringify(banned(r).missing), /couldn’t be read/);

  // ---- needless hops off the highway in a long truck route are taken out; a hop around a real low bridge stays ----
  const HW = { name: 'I 70', cls: 'motorway' }, exits = low => { const n = { A: [0, 0] }, rd = []; let last = 'A'; for (let i = 1; i <= 7; i++) { const x = i * 12; n['e' + i] = [x, 0]; n['f' + i] = [x + 0.4, 0]; n['t' + i] = [x + 0.2, 0.05]; rd.push([last, 'e' + i, 70, HW], ['e' + i, 'f' + i, 70, { ...HW, under: true, ...(low === i ? { low: 3.9 } : {}) }], ['e' + i, 't' + i, 30, { use: 'ramp' }], ['t' + i, 'f' + i, 30, { use: 'ramp' }]); last = 'f' + i; } n.Z = [100, 0]; rd.push([last, 'Z', 70, HW]); return world(n, rd); };
  for (const low of [0, 4]) {
    W = exits(low); W.quirk = true; from = W.at(0, 0); fuel = W.at(100, 0); r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 200, options: { alternates: 0 } }, io(W)); assert.ok(r.ok, JSON.stringify(r.tried)); assert.equal(r.links[0].straightened, low ? 6 : 7); assert.equal(r.links[0].stops.length, low ? 1 : 0, low ? 'only the real detour needs a stop' : 'no stops for made-up detours'); assert.ok(W.bodies.every(b => b.locations.length <= T.DEFAULTS.routerLocations)); near(r.speed.share, 1, 1e-6);
    assert.ok(W.bodies.slice(1).every(b => b.costing_options.truck.height === 4.12 && b.locations.every(l => l.heading === 90)), 'the short questions carry the rig’s size and direction');
  }

  // ---- missing speed limits ----
  W = world({ A: [0, 0], B: [9, 0], C: [10, 0] }, [['A', 'B', 60, { limit: 70 }], ['B', 'C', 25, { limit: 0, name: 'Elm St' }]]); from = W.at(0, 0); fuel = W.at(10, 0); const asked = [];
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W, { speedFallback: p => { asked.push(p.name); return 30; } })); near(r.speed.share, 0.9, 0.01); assert.deepEqual(r.speed.segs.map(s => [s.mph, s.known]), [[70, true], [30, false]]); assert.deepEqual(asked, ['Elm St']); assert.match(JSON.stringify(banned(r).missing), /known for (89|90)% of the miles/);
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W)); assert.equal(r.speed.segs[1].mph, null, 'missing stays missing without a fallback');

  // ---- services down, cancelled ----
  W.googleDown = true; r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W)); assert.equal(r.status, 'google-unavailable'); assert.equal(r.links, undefined);
  r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W, { route: async () => { throw Error('offline'); } })); assert.equal(r.status, 'router-unavailable'); r = await T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100 }, io(W, { valid: () => false })); assert.equal(r.status, 'cancelled');

  // ---- through the home companion ----
  W.googleDown = false; const calls = [], comp = reply => ({ google: W.google, ...T.companionIo(async (kind, body) => { calls.push(kind); return reply ? reply(kind) : { ok: true, status: 200, data: await (kind === 'route' ? W.route : W.trace)(body) }; }) }), go = x => T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100, tolls: { priority: 'time', policy: {} } }, x);
  r = await go(comp()); assert.ok(r.ok); assert.ok(calls.includes('route') && calls.includes('trace_attributes'));
  r = await go(comp(() => ({ ok: false, status: 422, code: 'valhalla_area', error: 'That trip leaves the Arkansas map.' }))); assert.equal(r.status, 'router-unavailable'); assert.equal(r.code, 'valhalla_area'); assert.match(JSON.stringify(banned(r).missing), /leaves the Arkansas map/);
  r = await go(comp(() => ({ ok: false, code: 'cancelled', error: 'x' }))); assert.equal(r.status, 'cancelled');
  const own = code => comp(() => ({ ok: false, status: 400, code: 'valhalla_error', data: { error_code: code, error: 'said Valhalla' } }));
  assert.equal((await go(own(442))).status, 'no-truck-route'); r = await go(own(154)); assert.equal(r.status, 'router-unavailable', 'a limit on the server is not "no truck route"'); assert.equal(r.code, 154);

  // ---- listed low bridges the map knows nothing about ----
  const L = require(path.join(path.dirname(require.resolve(path.join(__dirname, '../assets/web/truckroute.js'))), 'lowbridges.js'));
  const listed = (W, spots) => { let la = 0; return L.open({ date: '2025-08-11', maxCm: 460, text: spots.map(([x, y, cm, u, o]) => ({ p: W.at(x, y), cm, u, o })).sort((a, b) => a.p.lat - b.p.lat).map(b => { const l = Math.round(b.p.lat * 1e5), s = [(l - la).toString(36), Math.round(b.p.lng * 1e5).toString(36), b.cm, 20, b.u, b.o].join('|'); la = l; return s; }).join('~') }); };
  const grid = n => { const N = { A: [0, 0], B: [4, 0], C: [6, 0], D: [10, 0] }, R = [['A', 'B', 50, { name: 'US 9' }], ['B', 'C', 50, { name: 'US 9' }], ['C', 'D', 50, { name: 'US 9' }]]; for (let i = 1; i <= n; i++) { N['n' + i] = [4, i]; N['m' + i] = [6, i]; R.push([i > 1 ? 'n' + (i - 1) : 'B', 'n' + i, 40, { name: 'Side ' + i }], ['n' + i, 'm' + i, 40, { name: 'Oak' + i + ' Street' }], ['m' + i, i > 1 ? 'm' + (i - 1) : 'C', 40, { name: 'Side ' + i }]); } return world(N, R); };
  W = grid(3); from = W.at(0, 0); fuel = W.at(10, 0); const plan = (spots, more, o) => T.planLeg({ from, fuel: [fuel], rig: RIG, rangeMi: 100, options: { alternates: 0, ...o } }, io(W, { bridges: listed(W, spots), ...more }));
  r = await plan([[5, 0, 380, 'US 9', 'RAILWAY AVE']]); assert.ok(r.ok, JSON.stringify(r)); near(r.miles, 12, 0.2, 'around the listed bridge'); assert.equal(r.bridges.avoided.length, 1); assert.match(JSON.stringify(banned(r)), /Kept off 1 listed low bridge: RAILWAY AVE over US 9, listed 12 ft 5 in/);
  const ex = W.bodies.filter(b => b.exclude_locations).pop().exclude_locations; assert.equal(ex.length, 2); const spot = W.at(5, 0); ex.forEach(q => near(T.hav([q.lat, q.lon], [spot.lat, spot.lng]), 20, 2, '20 m along the lower road'));
  r = await plan([[5, 0, 380, 'US 9', 'X'], [5, 1, 380, 'OAK1 ST', 'Y'], [5, 2, 380, 'OAK2 ST', 'Z']]); assert.ok(r.ok, JSON.stringify(r)); near(r.miles, 16, 0.2, 'around all three'); assert.equal(r.bridges.avoided.length, 3);
  r = await plan([[5, 0, 380, 'US 9', 'X'], [5, 1, 380, 'OAK1 ST', 'Y'], [5, 2, 380, 'OAK2 ST', 'Z'], [5, 3, 380, 'OAK3 ST', 'Q']]); assert.equal(r.status, 'low-bridge'); assert.equal(r.links, undefined); assert.match(JSON.stringify(banned(r)), /Too low for your rig/);
  r = await plan([[5, 0, 425, 'US 9', 'X']]); near(r.miles, 10, 0.1, 'over the rig plus the margin'); r = await plan([[5, 0, 380, 'CEDAR CREEK RD', 'X']]); near(r.miles, 12, 0.2, 'the list names another road, but the route runs through the spot'); assert.equal(r.bridges.around.length, 1); assert.match(JSON.stringify(banned(r).checked), /probably would have gone under/);
  r = await plan([[5, 0, 380, 'CEDAR CREEK RD', 'X']], null, { likelyMi: 1 }); near(r.miles, 10, 0.1, 'too far around: kept'); assert.equal(r.bridges.likely.length, 1); assert.deepEqual(r.links.map(l => l.likely.length), [1], 'known on its link'); assert.match(JSON.stringify(banned(r).cautions), /probably goes under a bridge/);
  r = await plan([[5, 0.02, 380, 'CEDAR CREEK RD', 'X']]); near(r.miles, 10, 0.1); assert.equal(r.bridges.unsure.length, 1); d = banned(r); assert.match(JSON.stringify(d.cautions), /which road goes under it isn’t known/); assert.ok(!/Kept off/.test(JSON.stringify(d))); assert.match(JSON.stringify(d.missing), /railroad bridges and doesn’t cover Canada/);
  // more spots than one question may carry: still never a route under one
  r = await plan([[5, 0, 380, 'US 9', 'X'], [5, 1, 380, 'OAK1 ST', 'Y'], [5, 2, 380, 'OAK2 ST', 'Z']], null, { maxExclude: 3 }); assert.ok(W.bodies.slice(-1)[0].exclude_locations.length <= 3); if (r.ok) near(r.miles, 16, 0.2); else assert.equal(r.status, 'low-bridge');
  // Google's own line under one near the stop, where the lines may differ
  W = world({ A: [0, 0], B: [9.9, 0], D: [10, 0], E: [9.9, 0.05], F: [10, 0.05] }, [['A', 'B', 50, { name: 'US 9' }], ['B', 'D', 20, { name: 'Dock Road' , truckOnly: true }], ['B', 'E', 60, { name: 'Alley Road', carOnly: true }], ['E', 'F', 60, { name: 'Alley Road', carOnly: true }], ['F', 'D', 60, { name: 'Alley Road', carOnly: true }]]); from = W.at(0, 0); fuel = W.at(10, 0);
  r = await plan([]); assert.ok(r.ok && r.links[0].ends.length, JSON.stringify(r.tried)); r = await plan([[9.95, 0.05, 300, 'ALLEY ROAD', 'X']]); assert.equal(r.ok, false); assert.equal(r.links, undefined); assert.equal(r.reason, 'google-low-bridge'); banned(r);

  // ---- a trip is planned leg by leg, each from the fuel stop the last one reached ----
  W = ladder([1, 4]); const A = W.at(0, 0), F1 = W.at(90, 0, { label: 'F1' }), D = W.at(180, 0, { label: 'Home' }), starts = [];
  let t = await T.planTrip({ from: A, rig: RIG, tolls: time, next: (f, i) => { starts.push(f); return i ? { fuel: [D], rangeMi: 150, last: true } : { fuel: [W.at(170, 0), F1], rangeMi: 120 }; } }, io(W)); assert.ok(t.ok); assert.equal(t.legs.length, 2); assert.ok(same(starts[1], F1)); assert.ok(same(t.legs[1].links[0].from, F1) && same(t.legs[1].fuel, D));
  t = await T.planTrip({ from: A, rig: RIG, next: (f, i) => ({ fuel: [i ? D : F1], rangeMi: i ? 50 : 120, last: !!i }) }, io(W)); assert.equal(t.ok, false); assert.equal(t.failedLeg, 1); assert.equal(t.status, 'out-of-range');

  // ---- a departure time: bans by hour, and each leg its own clock ----
  const Z = 'America/Chicago', noon = Date.UTC(2027, 0, 13, 18), two = more => ({ from: A, rig: RIG, tolls: time, next: (f, i) => i ? { fuel: [D], rangeMi: 150, last: true } : { fuel: [F1], rangeMi: 120, serviceMin: 10 }, ...more });
  assert.ok(W.bodies.every(b => !b.date_time), 'no departure, no time'); W.bodies.length = 0;
  t = await T.planTrip(two({ depart: noon }), io(W, { zone: () => Z })); assert.ok(t.ok); assert.ok(W.bodies.length > 1 && W.bodies.every(b => b.date_time.type === 3), 'every question has the leg’s hour');
  assert.equal(t.legs[0].local, '2027-01-13T12:00'); assert.equal(W.bodies[0].date_time.value, '2027-01-13T12:00'); near(t.legs[1].depart, t.legs[0].depart + (t.legs[0].minutes + 10) * 60000, 1, 'after the first leg and the pump'); assert.equal(W.bodies.pop().date_time.value, t.legs[1].local); assert.equal(t.legs[0].traffic.on, false); assert.equal(t.legs[0].minutes, t.legs[0].quietMinutes);
  assert.match(JSON.stringify(banned(t.legs[0])), /truck bans by time of day for Wed 12:00 PM.*without traffic/);
  t = await T.planTrip(two({ depart: noon, next: (f, i) => i ? { fuel: [D], rangeMi: 150, last: true, leaveAt: noon + 86400000 } : { fuel: [F1], rangeMi: 120 } }), io(W, { zone: () => Z })); assert.equal(t.legs[1].local, '2027-01-14T12:00', 'overnight at the pump');
  const slow = { avoid: {}, forecast: async (m, at) => ({ rows: [{ from: 0, to: m.totalMi, seconds: m.totalMi * (at % 86400000 === 9 * 3600000 ? 60 : 80) }], legs: [{ from: 0, to: m.totalMi, coverage: 1 }], coverage: 1 }) };
  t = await T.planTrip(two({ depart: noon }), io(W, { zone: () => Z, traffic: slow })); near(t.legs[0].minutes - t.legs[0].quietMinutes, t.legs[0].links[0].truckMi / 3, 0.5); near((t.legs[1].depart - noon) / 60000, t.legs[0].minutes + 10, 0.01, 'traffic moves the next leg'); assert.match(JSON.stringify(banned(t.legs[0])), /plus the delay Google or HERE expects for cars/);
  // shut at that hour only: said so, not "no road"
  const route = W.route; W.route = async b => b.date_time ? { error_code: 442, error: 'No path' } : route(b); t = await T.planTrip(two({ depart: noon }), io(W, { zone: () => Z })); assert.equal(t.status, 'closed-now'); assert.ok(!t.legs[0].links); c = banned(t.legs[0]); assert.match(c.title + c.missing.join(), /Closed to trucks at that hour.*not at Wed 12:00 PM.*another departure time/);
  W.route = async () => ({ error_code: 442, error: 'No path' }); t = await T.planTrip(two({ depart: noon }), io(W, { zone: () => Z })); assert.equal(t.status, 'no-truck-route'); W.route = route;
  console.log('truck-route: ok');
})().catch(e => { console.error(e); process.exit(1); });
