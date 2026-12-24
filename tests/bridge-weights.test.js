// Posted weight limits of bridges (bridgeweights.js, tools/gen-bridge-weights.js): which limit is this rig's, what is avoided and
// what is only told, the planner around it, and the list Gasket ships. docs/BRIDGE_WEIGHTS.md.
const assert = require('assert'), fs = require('fs'), path = require('path'), web = path.join(__dirname, '../assets/web');
const T = require(path.join(web, 'truckroute.js')), W = require(path.join(web, 'bridgeweights.js')), Rig = require(path.join(web, 'rig.js')), Roads = require(path.join(web, 'truckroads.js')), data = require(path.join(web, 'bridgeweights-data.js'));
const G = require('../tools/gen-bridge-weights.js'), { world, io } = require('./truck-world');
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, (m || '') + ' ' + a + ' vs ' + b);

// ---- which limit on the sign is this rig's ----
const B = (t2, t3, tc, more) => ({ t2, t3, tc, ...more }), semi = lb => ({ weightLb: lb, semi: true }), one = (lb, axles) => ({ weightLb: lb, axles }), tow = lb => ({ weightLb: lb, towing: true });
const of = (b, r) => { const l = W.limit(b, r); return l && [l.tons, l.kind, l.sure]; };
assert.deepEqual(of(B(15, 20, 36), semi(80000)), [36, 'semi', true], 'a tractor with its trailer: the combination limit');
assert.deepEqual(of(B(15, 20, 36), one(26000)), [15, 'two', true]); assert.deepEqual(of(B(15, 20, 36), one(33000)), [15, 'two', true], '33,000 lb: still two axles'); assert.deepEqual(of(B(15, 20, 36), one(33001)), [20, 'three', true]);
assert.deepEqual(of(B(15, 20, 36), one(30000, 3)), [20, 'three', true], 'the axles Garage knows come before the weight');
assert.deepEqual(of(B(15, 20, 36), tow(37900)), [36, 'combination', true], 'a pickup with its trailer: the whole weight against the combination limit');
assert.deepEqual(of(B(15, 20, null), tow(37900)), [15, 'single', false], 'only a single limit on the sign: not certain'); assert.equal(of(B(15, 20, null), semi(80000)), null, 'a limit for single trucks never stops a semi');
assert.equal(of(B(null, null, 36), one(50000)), null, 'nor the other way round'); assert.equal(of(B(null, 20, 36), one(26000)), null, 'blank stops nobody');
for (const r of [semi(80000), one(20000), tow(20000)]) assert.deepEqual(of(B(20, 20, 20), r), [20, 'all', true], 'one limit is for everyone');
// Garage says what it is
{ const rig = (car) => T.rig({ heightIn: 150, ...Rig.of(car), ...{ heightIn: 150 } }).load, tr = { id: 't', hooked: true, axles: 2, per: 4 };
  assert.deepEqual(rig({ largeVehicle: 'semi', tires: { towMode: true, corners: { axles: [{ dual: true }] }, trailers: [tr], rigs: { t: { weightLb: 78000 } } } }), { weightLb: 78000, semi: true, axles: 3 });
  assert.deepEqual(rig({ tires: { towMode: true, trailers: [tr], rigs: { t: { weightLb: 20000 } } } }), { weightLb: 20000, towing: true });
  assert.deepEqual(rig({ largeVehicle: 'straight', tires: { rigs: { '': { weightLb: 30001 } }, corners: { axles: [{}] } } }), { weightLb: 30001, axles: 3 }, 'not rounded'); assert.deepEqual(rig({ largeVehicle: 'straight', tires: { rigs: { '': { weightLb: 30001 } } } }), { weightLb: 30001 }); }

// ---- a small network: US 9 crosses SNAKE RIVER, Oak goes around it ----
const pack = (V, spots) => { let la = 0; return spots.map(s => ({ ...s, p: V.at(s.x, s.y || 0) })).sort((a, b) => a.p.lat - b.p.lat).map(b => { const l = Math.round(b.p.lat * 1e5), t = [(l - la).toString(36), Math.round(b.p.lng * 1e5).toString(36), 40, 'SNAKE RIVER', b.over || 'US 9'].concat(b.rated ? [b.rated] : [0, ...b.t, b.flag || '']).join('|'); la = l; return t; }).join('~'); };
const list = (V, spots) => W.open({ date: '2025-08-11', sources: [{ name: 'Test DOT', read: '2026-12-23' }], text: pack(V, spots.filter(s => !s.rated)), rated: pack(V, spots.filter(s => s.rated)) });
const river = () => world({ A: [0, 0], B: [4, 0], b: [4.98, 0], c: [5.01, 0], C: [6, 0], D: [10, 0], n: [4, 1], m: [6, 1] }, [['A', 'B', 50, { name: 'US 9' }], ['B', 'b', 50, { name: 'US 9' }], ['b', 'c', 50, { name: 'US 9', deck: true }], ['c', 'C', 50, { name: 'US 9' }], ['C', 'D', 50, { name: 'US 9' }], ['B', 'n', 40, { name: 'Side' }], ['n', 'm', 40, { name: 'Oak' }], ['m', 'C', 40, { name: 'Side' }]]);
const SEMI = { heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000, hazmat: false, semi: true }, BOX = { heightIn: 140, widthIn: 96, lengthFt: 26, weightLb: 25999, hazmat: false };
const at = 4.995, words = r => { const d = T.describe(r), s = JSON.stringify(d); assert.ok(!/\bsafe\b|guarantee|all clear/i.test(s), s); return d; };
async function leg(rig, spots, V = river()) { const r = await T.planLeg({ from: V.at(0, 0), fuel: [V.at(10, 0)], rig, rangeMi: 100, options: { alternates: 0 } }, io(V, spots && { weights: list(V, spots) })); r.V = V; return r; }
(async () => {
  // over the limit: around it, and told which sign
  let r = await leg(SEMI, [{ x: at, t: [15, 20, 36] }]); assert.ok(r.ok, r.status); near(r.miles, 12, .2, 'around'); assert.equal(r.weights.avoided.length, 1); assert.deepEqual(r.links.map(l => l.heavy.length), [0]);
  assert.match(JSON.stringify(words(r).checked), /for 80,000 lb: none is known to be posted for less.*Kept off 1 bridge with a weight limit below your rig’s weight: US 9 bridge over SNAKE RIVER, limit 36 tons \(72,000 lb\) for tractor-trailers\./);
  const mid = r.V.at(at, 0); r.V.bodies.filter(b => b.exclude_locations).pop().exclude_locations.forEach(p => near(T.hav([p.lat, p.lon], [mid.lat, mid.lng]), 20, 3, 'on the bridge itself'));
  // the box truck passes where the semi doesn't, and the reverse
  r = await leg(BOX, [{ x: at, t: [15, 20, 36] }]); near(r.miles, 10, .1); assert.equal(r.weights.avoided.length + r.weights.likely.length, 0, 'under its own limit: nothing to tell');
  r = await leg(BOX, [{ x: at, t: [10, '', 40] }]); near(r.miles, 12, .2); r = await leg(SEMI, [{ x: at, t: [10, '', 40] }]); near(r.miles, 10, .1, 'exactly at 40 tons passes');
  r = await leg({ ...SEMI, weightLb: 80001 }, [{ x: at, t: [10, '', 40] }]); near(r.miles, 12, .2, 'a pound over doesn’t: nothing is rounded');
  r = await leg(SEMI, [{ x: at, t: [10, '', '-'] }]); near(r.miles, 10, .1, 'no combination limit on the sign'); assert.equal(r.weights.likely.length, 0);
  // not certain: told, never a detour
  for (const [what, s, rig] of [['an old or unclear list', { t: [15, 20, 36], flag: 'w' }, SEMI], ['one beside it with another limit', { t: [15, 20, 36], flag: 't' }, SEMI], ['a single limit and a trailer', { t: [10, '', '-'] }, { ...BOX, towing: true }], ['a name that doesn’t fit', { t: [15, 20, 36], over: 'MILL RD' }, SEMI]]) {
    r = await leg(rig, [{ x: at, ...s }]); assert.ok(r.ok, what); near(r.miles, 10, .1, what); assert.equal(r.weights.avoided.length, 0, what); assert.deepEqual([r.weights.likely.length, r.links[0].heavy.length], [1, 1], what);
    const d = words(r); assert.match(JSON.stringify(d.cautions), /This route probably drives across a bridge your rig is too heavy for: .* limit \d+ tons/, what); assert.match(JSON.stringify(d.checked), /apart from the weight limit warning/); }
  // posted, tons not known
  r = await leg(SEMI, [{ x: at, rated: 21.8 }]); near(r.miles, 10, .1); assert.deepEqual([r.weights.maybe.length, r.weights.likely.length], [1, 0]); assert.match(JSON.stringify(words(r).cautions), /A bridge on this route may have a posted weight limit; the tons aren’t known: US 9 bridge over SNAKE RIVER\. Watch for the sign/); assert.ok(!/21\.8/.test(JSON.stringify(words(r))), 'a rating isn’t a sign');
  r = await leg(BOX, [{ x: at, rated: 21.8 }]); assert.equal(r.weights.maybe.length, 0, 'lighter than the rating: silent');
  // a road that passes near the bridge without crossing it
  r = await leg(SEMI, [{ x: at, y: .03, t: [15, 20, 36], over: 'MILL RD' }]); near(r.miles, 10, .1); assert.equal(r.weights.likely.length + r.weights.avoided.length, 0, 'beside the route: silent');
  // no way around, on the leg and on the Route step
  const stuck = () => { const V = river(); V.route = (q => async b => { const x = await q({ ...b, exclude_locations: undefined }); return b.exclude_locations && x.trip ? { error_code: 442, error: 'No path' } : x; })(V.route); return V; }, heavy = [{ x: at, t: [15, 20, 36] }];
  r = await leg(SEMI, heavy, stuck()); assert.equal(r.status, 'low-bridge'); assert.equal(words(r).title, 'Every truck route found has a bridge your rig is too heavy for'); assert.match(words(r).missing.join(), /Your rig is over the weight limit: US 9 bridge/);
  let V = stuck(); r = await T.tripRoads({ stops: [V.at(0, 0), V.at(10, 0)], rig: SEMI, options: { alternates: 0 } }, io(V, { weights: list(V, heavy) })); assert.equal(r.status, 'low-bridge'); assert.ok(r.bridges.every(b => b.weight));
  assert.match(T.wayBlocked([{ weight: true }, { cm: 380 }]).title, /can’t use/); assert.match(T.wayBlocked([{ cm: 380 }]).title, /has a low bridge on it/);
  // Google alone drives across it: that link isn't offered
  V = world({ A: [0, 0], B: [9.9, 0], D: [10, 0], E: [9.9, .05], F: [10, .05] }, [['A', 'B', 50, { name: 'US 9' }], ['B', 'D', 20, { name: 'Dock Road', truckOnly: true }], ['B', 'E', 60, { name: 'Alley Road', carOnly: true }], ['E', 'F', 60, { name: 'Alley Road', carOnly: true, deck: true }], ['F', 'D', 60, { name: 'Alley Road', carOnly: true }]]);
  const snap = async b => b.shape_match !== 'map_snap' ? V.trace(b) : { units: 'miles', edges: (() => { const L = T.measure(T.decode(b.encoded_polyline)).length / 1609.344; return [{ length: (L - .1) / 2, names: ['Alley Road'] }, { length: .1, names: ['Alley Road'], bridge: true }, { length: (L - .1) / 2, names: ['Alley Road'] }]; })() };
  r = await T.planLeg({ from: V.at(0, 0), fuel: [V.at(10, 0)], rig: SEMI, rangeMi: 100, options: { alternates: 0 } }, io(V, { trace: snap, weights: list(V, [{ x: 9.95, y: .05, t: [15, 20, 36], over: 'ALLEY ROAD' }]) })); assert.equal(r.reason, 'google-low-bridge', JSON.stringify(r.tried)); assert.match(words(r).missing.join(), /Google Maps takes a bridge your rig is too heavy for: ALLEY ROAD bridge/);

  // ---- the Route step keeps what was found; older routes count as not checked ----
  V = river(); r = await T.tripRoads({ stops: [V.at(0, 0), V.at(10, 0)], rig: SEMI, options: { alternates: 0 } }, io(V, { weights: list(V, heavy) })); assert.ok(r.ok); let raw = JSON.parse(JSON.stringify(Roads.toRaw(r.routes[0], { sig: 's', found: r }))), b = Roads.bridges(raw).weights;
  assert.deepEqual([b.checked, b.avoided, b.likely], [true, ['US 9 bridge over SNAKE RIVER, limit 36 tons (72,000 lb) for tractor-trailers'], []]);
  V = river(); r = await T.tripRoads({ stops: [V.at(0, 0), V.at(10, 0)], rig: SEMI, options: { alternates: 0 } }, io(V, { weights: list(V, [{ x: at, rated: 12 }]) })); b = Roads.bridges(Roads.toRaw(r.routes[0], { sig: 's', found: r })).weights; assert.deepEqual(b.maybe, ['US 9 bridge over SNAKE RIVER']);
  delete raw.truck.weights; assert.equal(Roads.bridges(raw).weights.checked, false); r = await leg(SEMI, null); assert.equal(r.weights, undefined); assert.match(words(r).missing.join(), /Posted bridge weight limits weren’t checked\./);
  V = river(); r = await T.tripRoads({ stops: [V.at(0, 0), V.at(10, 0)], rig: SEMI, options: { alternates: 0 } }, io(V, { trace: async () => ({}), weights: list(V, heavy) })); assert.equal(r.routes[0].loadSaid.checked, false, 'roads that couldn’t be read: not checked');
  assert.notEqual(Roads.sig({ ...SEMI, axles: 3 }), Roads.sig(SEMI)); assert.match(words(await leg({ ...SEMI, weightLb: null }, heavy)).checked.join(), /for the assumed 80,000 lb/);

  // ---- the generator ----
  const row = (k, x) => { const o = G.SOURCES[k].row(x); return o && [o.t2, o.t3, o.tc]; };
  assert.deepEqual(row('KY', { BR_KY_POSTCOMPLIANT: 'C', BR_KY_REQPST1: 23, BR_KY_REQPST2: 24, BR_KY_REQPST3: 27, BR_KY_REQPST4: 44 }), [23, 24, 44]); assert.deepEqual(row('KY', { BR_KY_POSTCOMPLIANT: 'C', BR_KY_GROSS: 10 }), [10, 10, 10]); assert.equal(row('KY', { BR_KY_POSTCOMPLIANT: 'U', BR_KY_GROSS: 10 }), null, 'the sign wasn’t seen to match');
  assert.deepEqual(row('PA', { POST_STATUS: 'P', POST_LIMIT_WEIGHT: 12.999999, POST_LIMIT_COMB: 23.9999981 }), [13, 13, 24]); assert.deepEqual(row('PA', { POST_STATUS: 'P', POST_LIMIT_WEIGHT: 9 }), [9, 9, 9]); assert.equal(row('PA', { POST_STATUS: 'B', POST_LIMIT_WEIGHT: 9 }), null, 'recommended, no sign yet');
  assert.deepEqual(row('IL', { SingleUnitLimit: 'LL', Combo3S2Limit: '41' }), [null, null, 41]); assert.deepEqual(row('WI', { CURRENTLOADPOSTING: '20 TON ONE LANE' }), [20, 20, 20]); for (const x of ['BRIDGE CLOSED', '15-20-30 TON', null]) assert.ok(!row('WI', { CURRENTLOADPOSTING: x }), String(x));
  assert.deepEqual(row('MN', { RECORD_DESC: 'A over B', VEHICLE_POSTED_CAPACITY: 14, SEMI_POSTED_CAPACITY: 24, _g: {} }), [14, 14, 24]); assert.deepEqual(row('MO', { line: 'K0932 US 54 PIKE MISSISSIPPI RVR, KCS RR 40' }), [40, 40, 40]);
  assert.deepEqual(['ILL 3', 'CSAH 5', 'CTH M', 'STH 35', 'K61 HWY'].map((s, i) => G.roadName(['17', '27', '55', '55', '20'][i], s)), ['IL 3', 'CSAH 5 / CR 5', 'CTH M / COUNTY M', 'WI 35', 'KS 61 HWY']);
  { const f = (no, lat, more) => ({ STATE_CODE_001: '42', STRUCTURE_NUMBER_008: String(no).padStart(15, '0'), RECORD_TYPE_005A: '1', LATDD: lat, LONGDD: -77, STRUCTURE_LEN_MT_049: 30, FACILITY_CARRIED_007: 'SR 30', FEATURES_DESC_006A: 'A CREEK', FUNCTIONAL_CLASS_026: '14', OPEN_CLOSED_POSTED_041: 'P', OPERATING_RATING_064: 15, ...more });
    const p = (no, lat, more) => ({ BRKEY: no, DEC_LAT: lat, DEC_LONG: -77, FACILITY: 'SR 0030', FEATINT: 'A CREEK', POST_STATUS: 'P', POST_LIMIT_WEIGHT: 20, ...more });
    let x = G.build([f(1, 40), f(2, 41), f(3, 41.0003, { OPEN_CLOSED_POSTED_041: 'A' }), f(4, 42), f(5, 42.0003), f(6, 43), f(7, 44, { FUNCTIONAL_CLASS_026: '07' }), f(8, 45, { FUNCTIONAL_CLASS_026: '11' }), f(9, 46), f(10, 46.0003, { FACILITY_CARRIED_007: 'ELM ST', OPEN_CLOSED_POSTED_041: 'A' })], { PA: [p(1, 40), p(2, 41), p(4, 42), p(5, 42.0003), p(9, 46), p(77, 47)] });
    assert.deepEqual(x.mine.map(o => [+o.no, o.twin, o.warn]), [[1, false, false], [2, true, false], [4, false, false], [5, false, false], [9, false, false]], 'a twin with no limit, twins with the same one, another road beside it');
    assert.deepEqual(x.maybe.map(o => [+o.no, o.rated]), [[6, 16.5]], 'unknown tons: main roads that aren’t freeways, rated under 20 metric tons'); assert.equal(x.count.PA.smallRoadOrUnmatched, 1);
    x = G.build([f(1, 40)], { PA: [p(1, 40), p(1, 40, { POST_LIMIT_WEIGHT: 12 })] }); assert.deepEqual([x.mine[0].t2, x.mine[0].warn], [12, true], 'listed twice with other tons'); }
  assert.deepEqual(row('GA', { STRUCTUREOPENPOSTEDCLOSED: 'P', H_MODIFIED_POSTING: 13, TYPE_3TANDEM_POSTING: 14, HS_MODIFIED_POSTING: 0, TYPE_3S2_POSTING: 23 }), [13, 14, 23]); assert.equal(row('GA', { STRUCTUREOPENPOSTEDCLOSED: 'K', H_MODIFIED_POSTING: 13 }), null, 'closed');
  { const ar = { Status: 'Active Bridge', SNBIPostingStatus: 'Weight Restricted', a25Actual: 25, a6Actual: 31, TruckTrailerActual: 41 }; assert.deepEqual(row('AR', ar), [25, 25, 41]); assert.deepEqual(row('AR', { ...ar, a25Actual: null, a6Actual: 34, TruckTrailerActual: null }), [null, 34, null], 'I-55: not for a semi'); assert.equal(row('AR', { ...ar, SNBIPostingStatus: 'Open (No Restrictions)' }), null); }
  { const nc = l => row('NC', { line: l }); assert.deepEqual(nc('6 BLADEN 080010 NC211B RESERVOIR 38 99 34.544 -78.803'), [38, 38, null], '99: no limit for combinations'); assert.ok(!nc('14 POLK 740027 US176 NORTH PACOLET RIVER 39 41 35.222 -82.309 CLOSED')); }
  { const or = s => row('OR', { _g: { x: -122, y: 45 }, BRIDGE_ID: '00357', ROUTE: 'OR-43', WEIGHT_RES: s });
    assert.deepEqual(or('18 Tons Type 3, 17 Tons SU4, 19 Tons SU5, SU6, & SU7, 28 Tons Type 3S2, and 35 Tons Type 3-3. 17 tons for 2-axle emergency vehicles'), [null, 18, 28]); assert.deepEqual(or('14 Tons for all vehicles'), [14, 14, 14]);
    for (const s of ['36 tons SU7, 33 tons for 3 axle emergency vehicles', 'All vehicles over 16 tons use right lane', '21,500 lbs. single axle, 43,000 lbs. tandem axle, Weight Table 3']) assert.deepEqual(or(s), [null, null, null], s); }
  assert.deepEqual([G.SOURCES.GA.key('049-5010-0'), G.SOURCES.NC.key('140014'), G.SOURCES.NY.key('106745A')], ['000000004950100', '000000000290014', '00000000106745A']); assert.deepEqual(['HWY 3', 'OR 99E(HWY 001E)', 'US101 (HWY 9)', 'HWY 77'].map(s => G.roadName('41', s)), ['OR 43', 'OR 99E', 'US101', ''], 'Oregon’s own highway numbers aren’t routes');
  { const f = { STATE_CODE_001: '36', STRUCTURE_NUMBER_008: '00000000106745A', RECORD_TYPE_005A: '1', LATDD: 40.8, LONGDD: -73.9, STRUCTURE_LEN_MT_049: 30, FACILITY_CARRIED_007: 'RTE I87', FEATURES_DESC_006A: 'RIVER', FUNCTIONAL_CLASS_026: '11', OPEN_CLOSED_POSTED_041: 'P', OPERATING_RATING_064: 15, YEAR_RECONSTRUCTED_106: 0 };
    assert.equal(G.build([f], { NY: [{ BIN: '106745A', Carried: 'I87 SB to E 153RD St', PostedLoadtons: 16, _g: { x: -73.9, y: 40.8 } }] }).mine[0].over, 'RAMP I87 SB TO E 153RD ST', 'a ramp’s limit isn’t the interstate’s'); }
  // the owner decided on 2026-12-23 which lists are in
  assert.deepEqual(Object.keys(G.SOURCES).filter(k => !G.SOURCES[k].on), []); assert.ok(G.SOURCES.MO.warn && G.SOURCES.KS.warn, 'an old list, and one whose limits aren’t explained, only warn');

  // ---- the list that ships ----
  assert.deepEqual(data.sources.map(s => s.name), Object.values(G.SOURCES).filter(s => s.on).map(s => s.name).concat('National Bridge Inventory 2026')); const db = W.open(data), known = db.list.filter(x => !x.rated); assert.ok(known.length > 4000 && known.length < 6000, String(known.length)); assert.ok(db.list.length - known.length > 300 && db.list.length - known.length < 700);
  assert.ok(known.every(x => x.source && [x.t2, x.t3, x.tc].some(t => t != null) && [x.t2, x.t3, x.tc].every(t => t == null || t >= 1 && t <= 80) && x.lat > 24 && x.lat < 72 && x.lng < -66 && x.lng > -170)); assert.ok(db.list.every(x => !x.rated || x.rated < 22.1)); assert.ok(fs.statSync(path.join(web, 'bridgeweights-data.js')).size < 300000);
  assert.ok(known.filter(x => /^(Kansas KDOT|Missouri MoDOT 2018)$/.test(x.source.name)).every(x => x.warn)); assert.ok(known.filter(x => x.source.name === 'Missouri MoDOT' && !x.warn).length > 80, 'the current Missouri list is avoided'); assert.ok(known.filter(x => /^Missouri/.test(x.source.name)).length > 80);
  { // Alabama: a line of its report; Louisiana: the sign as text; Virginia: one number, or two
    const row = (k, r) => { const x = G.SOURCES[k].row(r); return x && [x.t2, x.t3, x.tc, !!x.doubt]; }, al = s => row('AL', { line: s });
    assert.deepEqual(al('1      OAL0212 260000.75700  000928         30.0  22.0         --     --           30                 30        30     30     --  --       30'), [null, 30, 30, false]); assert.deepEqual(al('4      OAL0050 620004.87500  004389         38.9  23.4         --     --           28                 27        --     --     --  --       --'), [null, 27, null, false]); assert.ok(!al('       FEAT: BRANCH   LOCN: 3.3 MI NO ST CLAIR CO LN'));
    const la = (p, o = 'P') => row('LA', { PostedLoadLimit: p, OpenPostedClosed: o, _g: { x: -91, y: 30 } }); assert.deepEqual(la('15-25'), [15, 15, 25, false]); assert.deepEqual(la('05---'), [5, 5, 5, false]); assert.deepEqual(la('35-XX', 'A'), [35, 35, null, true]); assert.ok(!la('OTHER')); assert.ok(!la('-----')); assert.ok(!la('10-15', 'K'), 'closed');
    const va = (g, s, c) => row('VA', { ROUTE_COMMON_NAME: 'SC-786N (Albemarle County)', _g: { x: -78, y: 38 }, POST_CAPAC_STD: g, POST_CAPAC_SINGLE: s, POST_CAPAC_SEMI: c }); assert.deepEqual(va(0, 25, 40), [25, 25, 40, false]); assert.deepEqual(va(19, null, null), [19, 19, 19, false]); assert.equal(G.SOURCES.VA.row({ ROUTE_COMMON_NAME: 'SC-786N (Albemarle County)', _g: { x: -78, y: 38 } }).over, 'SC 786');
    for (const [n, c] of [['Louisiana DOTD', 400], ['Virginia VDOT', 150], ['Alabama ALDOT 2022', 3]]) assert.ok(known.filter(x => x.source.name === n).length > c, n); }
  { // Oklahoma: single, semi, truck with trailer; Texas: thousands of pounds, axle limits left out; Washington: words
    const ok = p => { const r = G.SOURCES.OK.row({ NBI_NO: '1', POSTED_WEI: p }); return r && [r.t2, r.t3, r.tc]; }, tx = (c, v) => { const r = G.SOURCES.TX.row({ BRKEY: 'none', RSTRCN_CD: c, LD_RSTRCN: v }); return r && [r.t2, r.t3, r.tc, r.doubt]; }, wa = (text, gvw) => G.washington({ text, gvw });
    assert.deepEqual(ok('151825'), [15, 15, 18]); assert.deepEqual(ok('15NANA'), [15, 15, null]); assert.deepEqual(ok('7NANA'), [7, 7, null]); for (const p of ['123456', 'NR', 'CLOSED', 'RN', '', null, '100']) assert.ok(!ok(p), String(p));
    assert.deepEqual(tx('9', '058'), [29, 29, 29, true]); for (const c of ['5', '6', '4', 'N', null]) assert.ok(!tx(c, '020'), 'not a gross limit');
    assert.deepEqual(wa('Hoquiam (Southerly Bridge)Truck- 25 tons. Truck/Semitrailer-36 tons. Truck/Trailer-40 tons.', null), { t2: 25, t3: 25, tc: 36 }); assert.deepEqual(wa('30,000 lb max GVW Weight limit. Legal axle', 30000), { t2: 15, t3: 15, tc: 15 });
    assert.deepEqual(wa('Legal Loads only, No permitted loads: Truck: 22 TONS; Truck/Semi-Trailer: 35 TONS; Truck/Trailer: 36 TONS. 4-AXLES Single Unit Truck: 21 TONS;', null), { t2: 22, t3: 22, tc: 35 });
    assert.equal(wa('No over legal axle weights. Legal loads only. Maximum weight 105,500.', 105500), null); assert.equal(wa('No over legal axle weights; 6 axle Single Unit truck is limited to 33 Tons', null), null);
    assert.ok(known.filter(x => x.source.name === 'Oklahoma ODOT').length > 1000 && known.filter(x => x.source.name === 'Texas TxDOT').length > 100 && known.some(x => x.source.name === 'Washington WSDOT')); } const index = fs.readFileSync(path.join(web, 'index.html'), 'utf8'); assert.ok(index.indexOf('"lowbridges.js"') < index.indexOf('"bridgeweights.js"') && index.indexOf('"bridgeweights.js"') < index.indexOf('"truckroute.js"')); assert.ok(!index.includes('bridgeweights-data'), 'loaded on demand');
  console.log('bridge-weights: ok');
})().catch(e => { console.error(e); process.exit(1); });
