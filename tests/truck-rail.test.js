// Railroad bridges on truck routes (truckroute.js, truckroads.js with railbridges.js): the owner's rule on the Route step and on
// the fuel legs. Unknown heights are avoided except on interstates, too low is always avoided, and a route is
// never called clear. The roads, the router and Google are made up.
const assert = require('assert'), path = require('path'), W0 = process.env.GASKET_TRUCK_SOURCE || path.join(__dirname, '../assets/web');
const F = require(path.join(W0, 'truckroute.js')), R = require(path.join(W0, 'truckroads.js')), L = require(path.join(W0, 'lowbridges.js')), Rail = require(path.join(W0, 'railbridges.js')), { world, io } = require('./truck-world.js');
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 50, weightLb: 20000, missing: [], estimated: [] }, near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, (m || '') + ' ' + a + ' vs ' + b);
const b36 = n => Math.round(n).toString(36), text = (W, list, row) => { let la = 0; return list.map(b => ({ b, p: W.at(b[0], b[1]) })).sort((a, b) => a.p.lat - b.p.lat).map(({ b, p }) => { const l = Math.round(p.lat * 1e5), s = [b36(l - la), b36(p.lng * 1e5), ...row(b)].join('|'); la = l; return s; }).join('~'); };
/** [x, y, cm or 0 when not known, road under, flags, degrees (east = 90)] */
const rails = (W, list, fra) => Rail.open({ date: '2026-12-22', maxCm: 460, along: fra && fra.along || '', osm: text(W, list.concat([[300, 200, 0, 'Far Road']]), b => [b[2] ? b36(b[2] / 0.254) : '', b[4] || '', b36((b[5] == null ? 90 : b[5]) / 5), '0', b[3]]), state: '', fra: fra && fra.length ? text(W, fra, b => [b[2], '']) : '' });
const lows = (W, list) => L.open({ date: '2025-08-11', maxCm: 460, text: text(W, list, b => [b[2], 20, b[3], b[4]]) });
// a straight road A-B-C-D with n ways around its middle, each a mile farther out
const grid = (n, name = 'US 9', o) => { const N = { A: [0, 0], B: [4, 0], C: [6, 0], D: [10, 0] }, r = [['A', 'B', 50, { name }], ['B', 'C', 50, { name, ...o }], ['C', 'D', 50, { name }]]; for (let i = 1; i <= n; i++) { N['n' + i] = [4, i]; N['m' + i] = [6, i]; r.push([i > 1 ? 'n' + (i - 1) : 'B', 'n' + i, 40, { name: 'Side ' + i }], ['n' + i, 'm' + i, 40, { name: 'Oak' + i + ' Street' }], ['m' + i, i > 1 ? 'm' + (i - 1) : 'C', 40, { name: 'Back ' + i }]); } return world(N, r); };
const names = l => l.map(h => (h.bridge || h).under), sent = W => W.bodies.map(b => (b.exclude_locations || []).length);
(async () => {
  // ---------- the Route step ----------
  let W = grid(3); const trip = (list, more, o) => { W.bodies.length = 0; return F.tripRoads({ stops: [W.at(0, 0), W.at(10, 0)], rig: RIG, tolls: {}, options: { alternates: 0, ...o } }, io(W, { bridges: lows(W, more && more.low || []), rail: rails(W, list, more && more.fra), ...(more && more.io) })); };
  const raw = t => R.toRaw(t.routes[0], { sig: 's', found: t }), card = t => R.bridges(raw(t));
  let t = await trip([]); assert.ok(t.ok, JSON.stringify(t)); near(t.routes[0].miles, 10, .1); assert.equal(card(t).rail.checked, true); assert.deepEqual(card(t).rail.unknown, []);

  t = await trip([[5, 0, 0, 'US 9']]); assert.ok(t.ok); near(t.routes[0].miles, 12, .2, 'not known: around it'); assert.equal(t.routes.length, 1, 'the road under it isn’t offered'); assert.deepEqual(card(t).rail.avoided, ['Railroad bridge over US 9, height not known']); assert.deepEqual(card(t).rail.unknown, []);
  const spots = W.bodies.at(-1).exclude_locations, at = W.at(5, 0); assert.equal(spots.length, 2); spots.forEach(q => near(F.hav([q.lat, q.lon], [at.lat, at.lng]), 20, 2, 'before and after it'));
  t = await trip([[5, 0, 430, 'US 9']]); near(t.routes[0].miles, 10, .1, 'it fits with 3 in to spare'); assert.deepEqual(card(t).rail.avoided, []);
  t = await trip([[5, 0, 415, 'US 9']]); near(t.routes[0].miles, 12, .2, 'listed under the rig plus 3 in');

  // a street lengthwise beneath a train line (Broadway, Brooklyn): one entry, one look around
  const above = (W, name, x0, x1, y = 0) => { const pts = []; for (let x = x0; x <= x1 + 1e-9; x += .03) pts.push(W.at(x, y)); return Object.assign([], { along: require('../tools/gen-rail-bridges.js').packAlong([{ name, kind: 't', cm: null, pts }]) }); };
  t = await trip([], { fra: above(W, 'US 9', 4.4, 5.6) }); assert.ok(t.ok); near(t.routes[0].miles, 12, .2, 'around the whole stretch'); assert.deepEqual(card(t).rail.avoided, ['Train line above US 9, height not known']); assert.ok(W.bodies.length <= 3, 'asked ' + W.bodies.length + ' times'); assert.ok(W.bodies.at(-1).exclude_locations.length <= 8);
  { const keep = W; W = grid(0); t = await trip([], { fra: above(W, 'US 9', 4.4, 5.6) }); assert.ok(t.ok); near(t.routes[0].miles, 10, .1); assert.deepEqual(card(t).rail.unknown, ['Train line above US 9, height not known'], 'no other road: told once'); W = keep; }

  // interstate: unknown is allowed and counted, too low is not allowed there either
  W = grid(3, 'I 40', { cls: 'motorway' }); t = await trip([[5, 0, 0, 'I 40', 'mi']]); near(t.routes[0].miles, 10, .1); assert.equal(card(t).rail.interstate, 1); assert.deepEqual(card(t).rail.unknown, []);
  t = await trip([[5, 0, 0, 'Interstate Highway', '']]); near(t.routes[0].miles, 10, .1, 'the route’s own road name says interstate'); t = await trip([[5, 0, 380, 'I 40', 'mi']]); near(t.routes[0].miles, 12, .2);
  W = grid(3, 'US 75', { cls: 'motorway' }); t = await trip([[5, 0, 0, 'US 75', 'm']]); near(t.routes[0].miles, 12, .2, 'another freeway isn’t an interstate'); W = grid(3, 'I 40', { use: 'ramp' }); t = await trip([[5, 0, 0, '', 'r']]); near(t.routes[0].miles, 12, .2, 'nor is a ramp');

  // no way around: shown, with the bridge named; what can be avoided still is
  W = grid(0); t = await trip([[5, 0, 0, 'US 9']]); assert.ok(t.ok, JSON.stringify(t)); near(t.routes[0].miles, 10, .1); assert.deepEqual(card(t).rail.unknown, ['Railroad bridge over US 9, height not known']); assert.deepEqual(card(t).rail.avoided, []);
  t = await trip([[5, 0, 380, 'US 9']]); assert.equal(t.status, 'low-bridge', 'too low is never shown as a route'); assert.deepEqual(names(t.bridges), ['US 9']);
  W = grid(2); t = await trip([[5, 0, 0, 'US 9'], [9, 0, 0, 'US 9']]); assert.ok(t.ok); near(t.routes[0].miles, 12, .2, 'around the one that can be avoided'); assert.deepEqual(names(t.routes[0].rail.unknown), ['US 9']); near(t.routes[0].rail.unknown[0].d / 1609.344, 11, .2, 'the one by the end'); assert.equal(card(t).rail.avoided.length, 1);
  t = await trip([[5, 0, 0, 'US 9'], [5, 1, 0, 'Oak1 Street'], [5, 2, 0, 'Oak2 Street']]); assert.ok(t.ok); assert.equal(t.routes[0].rail.unknown.length, 1, 'every way has one'); assert.equal(card(t).rail.unknown.length, 1);
  W = grid(1); t = await trip([[5, 0, 0, 'US 9'], [4, .5, 0, 'Side 1', '', 0], [5, 1, 0, 'Oak1 Street'], [6, .5, 0, 'Back 1', '', 0]]); assert.ok(t.ok); near(t.routes[0].miles, 10, .1, 'one unknown bridge, not the detour with three'); assert.equal(t.routes[0].rail.unknown.length, 1); W = grid(2);
  // a way that is only known to be too low is never the way around an unknown one
  t = await trip([[5, 0, 0, 'US 9'], [5, 1, 380, 'Oak1 Street'], [5, 2, 380, 'Oak2 Street']]); assert.ok(t.ok, JSON.stringify(t)); assert.deepEqual(names(t.routes[0].rail.unknown), ['US 9']); near(t.routes[0].miles, 10, .1);
  t = await trip([[5, 0, 0, 'US 9'], [5, 1, 0, 'Oak1 Street']], { low: [[5, 2, 380, 'OAK2 ST', 'X ROAD']] }); assert.ok(t.ok); assert.equal(t.routes[0].rail.unknown.length, 1); assert.ok(t.routes[0].miles < 13);
  // too low must be avoided even when the unknown ones have closed the rest
  t = await trip([[5, 0, 380, 'US 9'], [5, 1, 0, 'Oak1 Street'], [5, 2, 0, 'Oak2 Street']]); assert.ok(t.ok, JSON.stringify(t)); assert.equal(t.routes[0].rail.unknown.length, 1); assert.ok(t.routes[0].miles > 11);

  // a street in two halves under the same bridge (Fillmore Street, Amarillo): with one half left out the router takes the other, 8 m beside it. That isn't the end of it
  const halves = far => { const N = { A: [0, 0], B: [4, 0], p: [4.01, .005], q: [5.99, .005], C: [6, 0], D: [10, 0] }, e = [['A', 'B', 50, { name: 'US 87' }], ['B', 'C', 50, { name: 'US 87' }], ['B', 'p', 50, { name: 'US 87' }], ['p', 'q', 49, { name: 'US 87' }], ['q', 'C', 50, { name: 'US 87' }], ['C', 'D', 50, { name: 'US 87' }]]; if (far) { N.n = [4, 1]; N.m = [6, 1]; e.push(['B', 'n', 40, { name: 'Side' }], ['n', 'm', 40, { name: 'Oak Street' }], ['m', 'C', 40, { name: 'Back' }]); } return world(N, e); };
  W = halves(true); t = await trip([[5, .0025, 380, 'US 87']]); assert.ok(t.ok, 'around both halves: ' + t.status); near(t.routes[0].miles, 12, .2);
  W = halves(false); t = await trip([[5, .0025, 380, 'US 87']]); assert.equal(t.status, 'low-bridge', 'both halves, and no other way');

  // a clean route is shown without the ones that have an unknown bridge
  W = grid(3); t = await trip([[5, 0, 0, 'US 9']], null, { alternates: 2 }); assert.ok(t.routes.length >= 1 && t.routes.every(r => !r.rail.unknown.length)); assert.ok(t.routes.every(r => r.miles > 11));

  // at most 50 spots, too low first
  const many = 30, N = { A: [0, 0], Z: [40, 0] }, roads = []; let prev = 'A'; for (let i = 0; i < many; i++) { const x = 1 + i * 1.25; N['a' + i] = [x, 0]; N['b' + i] = [x + 1, 0]; N['u' + i] = [x, .3]; N['v' + i] = [x + 1, .3]; roads.push([prev, 'a' + i, 50, { name: 'US 9' }], ['a' + i, 'b' + i, 50, { name: 'US 9' }], ['a' + i, 'u' + i, 40, { name: 'Up' }], ['u' + i, 'v' + i, 40, { name: 'Loop ' + i }], ['v' + i, 'b' + i, 40, { name: 'Down' }]); prev = 'b' + i; } roads.push([prev, 'Z', 50, { name: 'US 9' }]);
  W = world(N, roads); const line = Array.from({ length: many }, (_, i) => [1.5 + i * 1.25, 0, i % 3 ? 0 : 380, 'US 9']); W.bodies.length = 0;
  t = await F.tripRoads({ stops: [W.at(0, 0), W.at(40, 0)], rig: RIG, tolls: {}, options: { alternates: 0 } }, io(W, { bridges: lows(W, []), rail: rails(W, line) }));
  assert.ok(t.ok, t.status); assert.ok(Math.max(...sent(W)) === 50, sent(W).join()); assert.deepEqual(t.routes[0].rail.low, [], 'none that is too low'); assert.ok(t.routes[0].rail.unknown.length >= 5, 'the rest are named'); assert.equal(card(t).rail.crowded, true);
  const lowAt = line.filter(b => b[2]).map(b => W.at(b[0], 0)); assert.ok(lowAt.every(p => W.bodies.at(-1).exclude_locations.filter(q => F.hav([q.lat, q.lon], [p.lat, p.lng]) < 25).length === 2), 'every too-low one is in the last question');

  // the roads couldn't be read, or there is no list: never fine
  W = grid(3); t = await trip([[5, 0, 0, 'US 9']], { io: { trace: async () => null } }); assert.ok(t.ok); assert.equal(card(t).rail.checked, false); assert.equal(card(t).checked, false); assert.deepEqual(card(t).rail.near, ['Railroad bridge over US 9, height not known']);
  t = await trip([[5, 0, 0, 'US 9']], { io: { rail: null } }); assert.equal(card(t).rail.checked, false); const old = raw(t); delete old.truck.rail; assert.equal(R.bridges(old).rail.checked, false, 'a route saved before railroad bridges were looked at');
  t = await trip([], { fra: [[5, 0.01, 'US 9']] }); near(t.routes[0].miles, 10, .1, 'a rough place is never a reason to go around'); assert.equal(card(t).rail.near.length, 1);
  t = await trip([[5, 0, 0, 'US 9']], null, { bridgeMarginIn: 30 }); assert.equal(card(t).rail.partial, true, 'taller than the list goes');

  // ---------- fuel legs ----------
  W = grid(3); const leg = (list, more, o) => { W.bodies.length = 0; return F.planLeg({ from: { ...W.at(0, 0) }, fuel: [W.at(10, 0)], rig: RIG, rangeMi: 100, options: { alternates: 0, ...o }, ...(more && more.req) }, io(W, { bridges: lows(W, []), rail: rails(W, list), ...(more && more.io) })); }, said = r => JSON.stringify(F.describe(r));
  let r = await leg([[5, 0, 0, 'US 9']]); assert.ok(r.ok, r.status); near(r.miles, 12, .2); assert.equal(r.rail.avoided.length, 1); assert.deepEqual(r.rail.unknown, []); assert.match(said(r), /Kept off 1 railroad bridge/);
  W = grid(0); r = await leg([[5, 0, 0, 'US 9']]); assert.ok(r.ok, r.status); assert.deepEqual(names(r.rail.unknown), ['US 9']); assert.deepEqual(names(r.links[0].rail), ['US 9'], 'known on its link'); assert.match(said(r), /goes under a railroad bridge whose height isn’t known: Railroad bridge over US 9/);
  r = await leg([[5, 0, 380, 'US 9']]); assert.equal(r.status, 'low-bridge'); assert.match(said(r), /Railroad bridge over US 9, listed 12 ft 5 in/);
  // around it is too far for the fuel: the road stays, with the warning
  W = grid(1); r = await leg([[5, 0, 0, 'US 9']], { req: { rangeMi: 11 } }); assert.ok(r.ok, r.status); near(r.miles, 10, .2); assert.equal(r.rail.unknown.length, 1);
  W = grid(3); r = await leg([[5, 0, 0, 'US 9']], { io: { trace: async () => null } }); assert.ok(r.ok); assert.equal(r.rail.checked, false); assert.match(said(r), /railroad bridges weren’t checked/i);
  for (const x of [r, await leg([])]) assert.ok(!/\b(is|are) (clear|safe)\b|no railroad bridge/i.test(said(x)), said(x));

  // on planned roads: what the Route step settled stays, and is still named; only the ends are looked at again
  W = grid(3); const plan = async (list, d, y, fuelAt, settled = true) => { const found = await F.tripRoads({ stops: [W.at(0, 0), W.at(10, 0)], rig: RIG, tolls: {}, options: { alternates: 0 } }, io(W, { bridges: lows(W, []), rail: settled ? rails(W, []) : null })), g = R.guide([R.toRaw(found.routes[0], { sig: 's', found })], 10); W.bodies.length = 0;
    return F.planLeg({ from: { ...W.at(0, 0), d: 0 }, fuel: [{ ...W.at(fuelAt, y), d }], guide: g, rig: RIG, rangeMi: 100, options: { alternates: 0, joinMi: 1 } }, io(W, { bridges: lows(W, []), rail: rails(W, list) })); };
  r = await plan([[5, 0, 0, 'US 9']], 10, 0, 10); assert.ok(r.ok, r.status); near(r.miles, 10, .2, 'settled'); assert.equal(r.plan.followed, true); assert.equal(r.rail.unknown.length, 1);
  r = await plan([[5, 0, 0, 'US 9']], 10, 0, 10, false); assert.ok(r.ok, r.status); near(r.miles, 12, .2, 'a plan never checked for them is looked at whole'); assert.equal(r.plan.followed, false); assert.equal(r.plan.why, 'rail-bridge');
  // Google's own line under one by the stop, where the truck line isn't
  W = world({ A: [0, 0], B: [10, 0], C: [10, .1], E: [9.9, 0], G: [9.9, .1] }, [['A', 'E', 50, { name: 'US 9' }], ['E', 'B', 50, { name: 'US 9' }], ['B', 'C', 30, { name: 'Elm', oneWay: false }], ['E', 'G', 60, { name: 'Cut', carOnly: true }], ['G', 'C', 60, { name: 'Cut', carOnly: true }]]);
  r = await F.planLeg({ from: W.at(0, 0), fuel: [W.at(10, .1)], rig: RIG, rangeMi: 100, options: { alternates: 0, endFt: 2000, maxWaypoints: 0, probeWaypoints: 0 } }, io(W, { bridges: lows(W, []), rail: rails(W, [[9.9, .05, 0, 'Cut', '', 0]]) }));
  if (r.ok) assert.deepEqual(names(r.rail.unknown), ['Cut'], 'Google’s way in goes under it'); else assert.fail(r.status);
  r = await F.planLeg({ from: W.at(0, 0), fuel: [W.at(10, .1)], rig: RIG, rangeMi: 100, options: { alternates: 0, endFt: 2000, maxWaypoints: 0, probeWaypoints: 0 } }, io(W, { bridges: lows(W, []), rail: rails(W, [], Object.assign([], { along: require('../tools/gen-rail-bridges.js').packAlong([{ name: 'Cut', kind: 't', cm: null, pts: [.02, .05, .08].map(y => W.at(9.9, y)) }]) })) })); assert.ok(r.ok, r.status); assert.deepEqual(names(r.rail.unknown), ['Cut'], 'the same lengthwise beneath a line');
  console.log('truck-rail: ok');
})().catch(e => { console.error(e); process.exit(1); });
