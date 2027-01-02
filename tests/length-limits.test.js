// Length, trailer and kingpin limits of states (lengthlimits.js, tools/gen-length-limits.js): who they are for, what is gone around,
// what is only told, and the list Gasket ships. docs/TURNING_ROOM.md.
const assert = require('assert'), fs = require('fs'), path = require('path'), web = path.join(__dirname, '../assets/web');
const T = require(path.join(web, 'truckroute.js')), L = require(path.join(web, 'lengthlimits.js')), Roads = require(path.join(web, 'truckroads.js')), Rig = require(path.join(web, 'rig.js')), data = require(path.join(web, 'lengthlimits-data.js'));
const G = require('../tools/gen-length-limits.js'), { world, io } = require('./truck-world');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b), plain = x => JSON.parse(JSON.stringify(x));

// ---- one rule against one rig ----
const semi = (ok, more) => ({ who: 'semi', ok, say: 's', ...more }), F = { semi: true, rig: true, truck: true, trailers: 1, lengthFt: 72, trailerFt: 53, kpraFt: 40 }, v = (rule, f) => L.judge(rule, { ...F, ...f }).v;
assert.equal(v(semi([{ kpra: 40 }])), 'ok', 'exactly at the limit'); assert.equal(v(semi([{ kpra: 38 }])), 'break'); assert.equal(v(semi([{ kpra: 38 }]), { kpraFt: null }), 'unknown', 'never guessed');
assert.equal(v(semi([{ kpra: 38 }]), { kpraFt: null, trailerFt: 36 }), 'ok', 'a kingpin distance is never longer than its trailer'); assert.equal(v(semi([{ len: 40 }]), { lengthFt: null }), 'break', 'the whole is longer than its trailer'); assert.equal(v(semi([{ len: 65 }]), { lengthFt: null }), 'unknown');
assert.equal(v(semi([{ trailer: 48 }, { trailer: 53, len: 65 }])), 'break'); assert.equal(v(semi([{ trailer: 48 }, { trailer: 53, len: 65 }]), { trailerFt: 48 }), 'ok'); assert.equal(v(semi([{ trailer: 48 }, { trailer: 53, len: 65 }]), { lengthFt: 64 }), 'ok');
assert.equal(v(semi([])), 'break'); assert.equal(v(semi([]), { semi: false }), 'ok', 'a pickup with a camper'); assert.equal(v(semi([{ len: 65 }]), { trailers: 2 }), 'unknown', 'two trailers have their own limits');
assert.equal(v({ who: 'any', ok: [{ len: 39 }] }, { semi: false, rig: false, truck: false, lengthFt: 40 }), 'break'); assert.equal(v({ who: 'truck', ok: [{ len: 35 }] }, { semi: false, truck: false, lengthFt: 50 }), 'ok', 'a camper isn’t a truck'); assert.equal(v({ who: 'rig', ok: [{ len: 45 }] }, { semi: false, truck: false, lengthFt: 50 }), 'break');

// ---- the measurements ----
const car = (king, more) => ({ largeVehicle: 'semi', tires: { towMode: true, vehicleHeightIn: 150, trailers: [{ id: 'a', hooked: true, heightIn: 162, axles: 2, geometry: { lengthFt: 53, leftFt: 4.25, symmetric: true }, kingpinFt: king }], rigs: { a: { lengthFt: 72 } }, ...more } });
assert.deepEqual([Rig.of(car(40.5)).kpraFt, Rig.of(car(40.5)).trailerFt], [40.5, 53], 'not rounded'); for (const bad of [undefined, 'x', 0, 54, 99]) assert.ok(!('kpraFt' in Rig.of(car(bad))), 'not entered or impossible: left out, ' + bad);
{ const c = car(40, { wheelbaseIn: 233.5 }); assert.equal(Rig.of(c).wheelbaseIn, 233.5); Rig.newVehicle(c); assert.ok(!('wheelbaseIn' in Rig.of(c)), 'another vehicle, another wheelbase'); assert.equal(Rig.of(c).kpraFt, 40, 'the trailer stays as it is'); }
{ const c = car(5); c.tires.trailers[0].geometry = { lengthFt: 12, leftFt: 3, symmetric: true }; assert.ok(!('trailerFt' in Rig.of(c)), 'the size a new trailer is drawn at is no measurement'); }
const S = r => Roads.sig(r, {}), base = Rig.of(car()); assert.equal(S(base), S({ ...base, trailerFt: undefined }), 'routes saved before stay good'); assert.notEqual(S(Rig.of(car(40))), S(Rig.of(car(38)))); 
assert.equal(T.rig({ heightIn: 162, semi: true }).long.lengthFt, null, 'the 70 ft assumed for the router never counts here');

// a truck that starts or stops on a road isn't through traffic on the rest of it either, also past a gap in the state's line (NC-106 at Highlands, 2027-01-01)
{ const at = (a, b) => { const p = []; for (let m = a; m <= b + 1e-9; m += .1) p.push([35 + m / 69, -83]); return p; }, rule = { ...semi([{ trailer: 48 }]), through: true };
  const on = (parts, more) => { const line = T.measure(at(0, 20)), db = L.open({ date: 'x', rules: [{ ...rule, ...more }], roads: [['NC', 'US-9', 'U9 US9 9', '', [0], parts.map(p => T.encode(at(...p), 5))]] }); return L.check(db, line, [{ from: 0, to: line.length, names: ['US 9'], name: 'US 9', cls: 'primary' }], F).on.length; };
  assert.equal(on([[0, 4], [4.5, 9]]), 0, 'from the start, past a gap'); assert.equal(on([[11, 15], [15.5, 20]]), 0, 'to the end, past a gap'); assert.equal(on([[5, 9]]), 1, 'through traffic'); assert.equal(on([[0, 3], [9, 12]]), 1, 'the same number again, 6 miles on'); assert.equal(on([[0, 4], [4.5, 9]], { through: false }), 2, 'a limit for everybody'); }

// ---- on a route: US 9 has a limit from mile 3 to 7; Oak goes around it ----
const town = (y = 1, side) => world({ A: [0, 0], B: [3, 0], C: [7, 0], D: [10, 0], n: [3, y], m: [7, y] }, [['A', 'B', 50, { name: 'US 9' }], ['B', 'C', 50, { name: 'US 9' }], ['C', 'D', 50, { name: 'US 9' }], ['B', 'n', 40, { name: side ? 'Side' : 'US 8', cls: side }], ['n', 'm', 40, { name: side ? 'Oak' : 'US 8', cls: side }], ['m', 'C', 40, { name: side ? 'Side' : 'US 8', cls: side }]]);
const list = (V, rule, road) => { const p = (x, y = 0) => { const q = V.at(x, y); return [q.lat, q.lng]; }, [r, n, name, pts] = road || ['US-9', 'US9', '', [p(3), p(5), p(7)]]; return L.open(plain({ date: '2027-01-02', ...G.build([{ st: 'CA', roads: [{ road: r, num: n, name }], rules: [].concat(rule), geometry: { type: 'LineString', coordinates: pts.map(x => [x[1], x[0]]) } }]) })); };
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 72, weightLb: 80000, hazmat: false, semi: true, truck: true, trailerAxles: [2], trailerFt: 53, kpraFt: 40 };
const trip = (V, lengths, rig, more) => T.tripRoads({ stops: [V.at(0, 0), V.at(10, 0)], rig: { ...RIG, ...rig }, options: { alternates: 0, ...more } }, io(V, { lengths })), leg = (V, lengths, rig) => T.planLeg({ from: V.at(0, 0), fuel: [V.at(10, 0)], rig: { ...RIG, ...rig }, rangeMi: 400, options: { alternates: 0 } }, io(V, { lengths }));
const law = semi([{ kpra: 38 }], { say: 'no trailers with more than 38 ft from kingpin to rear axle' }), advice = { ...law, adv: true }, no = x => x.longSaid.on.filter(b => b.no).length;
(async () => {
  let V, r;
  V = town(); r = await trip(V, list(V, law)); assert.ok(r.ok); near(r.routes[0].miles, 12, .2, 'forbidden: around'); assert.equal(r.routes.length, 1); assert.deepEqual([no(r.routes[0]), r.routes[0].longSaid.avoided.length], [0, 1]);
  V = town(20); r = await trip(V, list(V, law)); near(r.routes[0].miles, 50, .5, 'however far'); V = town(20); r = await trip(V, list(V, advice)); near(r.routes[0].miles, 10, .1, 'advice: not that far'); assert.equal(no(r.routes[0]), 1);
  V = town(); r = await trip(V, list(V, advice)); near(r.routes[0].miles, 12, .2, 'advice: around when it costs little'); assert.ok(r.routes.some(x => Math.abs(x.miles - 10) < .1), 'and the road itself is still offered');
  V = town(); r = await trip(V, list(V, law), { kpraFt: 38 }); near(r.routes[0].miles, 10, .1, 'within the limit'); assert.equal(r.routes[0].longSaid.on.length, 0);
  V = town(); r = await trip(V, list(V, law), { kpraFt: null }); near(r.routes[0].miles, 10, .1, 'not entered: never a detour'); { const b = r.routes[0].longSaid.on[0]; assert.deepEqual([b.no, b.need], [false, ['kpra']]); assert.match(T.bridgeLabel(b), /^US-9: no trailers with more than 38 ft from kingpin to rear axle\. Gasket doesn’t know the distance from kingpin to rear axle$/); }
  V = town(1, 'residential'); r = await trip(V, list(V, law)); near(r.routes[0].miles, 10, .1, 'miles of back roads are no way around for a long truck'); assert.equal(no(r.routes[0]), 1);
  // no way around: the route stays, with a strong warning
  V = town(); { const q = V.route; V.route = async b => b.exclude_locations ? { error_code: 442, error: 'No path' } : q(b); } r = await trip(V, list(V, law)); assert.ok(r.ok); assert.equal(no(r.routes[0]), 1);
  { const raw = plain(Roads.toRaw(r.routes[0], { sig: 's', found: r })), b = Roads.bridges(raw).long; assert.deepEqual([b.checked, b.no.length, b.advised.length, b.maybe.length], [true, 1, 0, 0]); delete raw.truck.long; assert.equal(Roads.bridges(raw).long.checked, false, 'an older route wasn’t checked'); }
  // the road has another name, or is only crossed or beside it
  for (const road of [V => ['US-10', 'US10', '', [3, 5, 7].map(x => { const p = V.at(x, 0); return [p.lat, p.lng]; })], V => ['US-9', 'US9', '', [-2, 0, 2].map(y => { const p = V.at(5, y); return [p.lat, p.lng]; })], V => ['US-9', 'US9', '', [3, 7].map(x => { const p = V.at(x, .04); return [p.lat, p.lng]; })]]) { V = town(); r = await trip(V, list(V, law, road(V))); near(r.routes[0].miles, 10, .1); assert.equal(r.routes[0].longSaid.on.length, 0); }
  // reaching a stop on it: nothing to go around in the last mile, and a limit for through traffic isn't for a truck that stops there
  const ends = V => ['US-9', 'US9', '', [9.2, 10].map(x => { const p = V.at(x, 0); return [p.lat, p.lng]; })]; V = town(); r = await trip(V, list(V, law, ends(V))); near(r.routes[0].miles, 10, .1); assert.equal(no(r.routes[0]), 1); V = town(); r = await trip(V, list(V, { ...law, through: true }, ends(V))); assert.equal(r.routes[0].longSaid.on.length, 0); V = town(); r = await trip(V, list(V, { ...law, through: true })); near(r.routes[0].miles, 12, .2, 'through');
  // the fuel legs: the same, and on the link
  V = town(); r = await leg(V, list(V, law)); assert.ok(r.ok, r.status); near(r.miles, 12, .2); assert.equal(r.long.avoided.length, 1); assert.ok(JSON.stringify(T.describe(r)).includes('Went around 1 road with a length limit: US-9: no trailers'));
  V = town(20); r = await leg(V, list(V, advice)); assert.equal(r.links[0].long.length, 1); assert.ok(T.describe(r).cautions.some(x => /^The state advises against a road on this route for your rig: US-9/.test(x))); V = town(); r = await leg(V, null); assert.ok(T.describe(r).missing.some(x => /^Length limits weren’t checked/.test(x)));
  // an unreadable road list never counts as checked
  V = town(); V.trace = async () => null; r = await trip(V, list(V, law)); assert.equal(r.routes[0].longSaid.checked, false);

  { const h = (id, no) => ({ bridge: { id, state: 'CA', road: 'CA-49', say: 'x', no, need: no ? [] : ['kpra'], mi: 1.5 } }); assert.deepEqual(L.told([h('a', false), h('b', true)]).map(b => [b.mi, b.no, b.need]), [[3, true, []]], 'one road with one limit is said once'); }

  // ---- the generator ----
  const ca = p => { const x = G.california({ RT: '108', DESIG: 'A', KPRA: '<30', ...p }); return x && x.rules.map(r => (r.adv ? 'adv ' : '') + r.who + JSON.stringify(r.ok)).join(); };
  assert.equal(ca({}), 'semi[{"len":65,"kpra":40}],adv semi[{"kpra":30}]'); assert.equal(ca({ COMMENT: 'Trucks with kingpin to rear axle (KPRA) over 38 feet prohibited.  Otherwise route is Advisory 30.' }), 'semi[{"kpra":38}],semi[{"len":65,"kpra":40}],adv semi[{"kpra":30}]'); assert.equal(ca({ DESIG: 'CL', KPRA: '40 ' }), 'semi[{"len":65,"kpra":40}]'); for (const DESIG of ['NN', 'TA']) assert.equal(ca({ DESIG, KPRA: '' }), null); assert.equal(ca({ DESIG: '', KPRA: '', COMMENT: 'Temporary restriction.  No vehicles over 45 feet due to landslide.' }), null); assert.equal(ca({ DESIG: '', KPRA: '', COMMENT: 'No vehicles over 39 feet - Per CVC' }), 'any[{"len":39}]');
  const nc = DESCRIPTIO => { const x = G.carolina({ ROUTE: 30000194, DESCRIPTIO }); return x && x.roads[0].num + ' ' + x.rules.map(r => (r.through ? 'through' : 'all') + JSON.stringify(r.ok)).join(); };
  assert.equal(nc('No truck tractors with trailers between A and B.'), 'S194 all[]'); assert.equal(nc('No through truck tractors with trailers longer than 30 feet, and no truck tractors with trailers longer than 48 feet, between A and B.'), 'S194 through[{"trailer":30}],all[{"trailer":48}]'); assert.equal(nc('No through trucks with trailers longer than 30 feet between A. (To be in effect only while US 25-70 is closed)'), null); assert.equal(nc('No trucks with a gross vehicle weight in excess of 20,000 pounds'), null);
  assert.deepEqual([20000064, 30000194, 40003038041].map(c => G.ncRoad(c).road), ['US-64', 'NC-194', 'SR 3038']);
  assert.throws(() => G.virginia({ TRUCKZONE_TYPE_CD: 16, TRUCKZONE_TYPE_DSC: 'something else', RTE_COMMON_NM: 'VA-6E' }), /changed/, 'a code that changes its meaning stops the run');

  { const a = [[35, -92], [35.1, -92]], b = [[35.1, -92], [35.2, -92]]; assert.deepEqual(G.join([a, b, a, b.slice().reverse()]), [[...a, ...b]], 'a line the state sends twice counts once'); }

  // ---- the list that ships ----
  const db = L.open(data), n = s => data.roads.filter(x => x[0] === s).length; assert.ok(n('CA') > 150 && n('OR') > 90 && n('VA') > 90 && n('NC') > 70, ['CA', 'OR', 'VA', 'NC'].map(n).join()); assert.ok(JSON.stringify(data).length < 450000); assert.ok(data.rules.every(x => x.say && Array.isArray(x.ok)));
  // CA-108 over Sonora Pass: 38 ft from kingpin to rear axle is the law there, and the map doesn't have it
  const king = data.rules.findIndex(x => !x.adv && x.ok.length === 1 && x.ok[0].kpra === 38), road = data.roads.find(x => x[4].includes(king)); assert.equal(road[1], 'CA-108');
  const pts = T.decode(road[5][0], 5), line = T.measure(pts), pieces = [{ from: 0, to: line.length, name: 'CA 108', names: ['CA 108', 'Sonora Pass Road'], use: 'road' }]; near(line.length / 1609.344, 9.8, .5);
  const said = f => L.check(db, line, pieces, { ...F, ...f }).on.filter(h => h.bridge.road === 'CA-108' && !h.bridge.adv); assert.deepEqual(said({ lengthFt: 64 }).map(h => [h.bridge.say, h.sure, h.pts.length > 1]), [['no trailers with more than 38 ft from kingpin to rear axle', true, true]]); assert.equal(said({ lengthFt: 64, kpraFt: 37.9 }).length, 0); assert.equal(said({ lengthFt: 64, kpraFt: null })[0].avoid, false); assert.equal(said({}).length, 2, 'a 72 ft rig breaks the 65 ft limit too'); assert.equal(said({ semi: false, rig: true, truck: false }).length, 0);
  const index = fs.readFileSync(path.join(web, 'index.html'), 'utf8'); assert.ok(index.indexOf('"lengthlimits.js"') > 0 && index.indexOf('"lengthlimits.js"') < index.indexOf('"truckroute.js"')); assert.ok(!index.includes('lengthlimits-data'), 'loaded on demand'); assert.ok(/'lengthlimits-data\.js'/.test(fs.readFileSync(path.join(web, 'truckrouteui.js'), 'utf8')));
  console.log('length-limits: ok');
})().catch(e => { console.error(e); process.exit(1); });
