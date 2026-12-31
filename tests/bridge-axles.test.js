// Limits for single trucks with four axles, for semis by their axles, and on an axle or a tandem (bridgeweights.js, tools/gen-bridge-weights.js):
// what is certain, what is only likely with a usual load, and where the numbers come from. docs/BRIDGE_WEIGHTS.md.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const T = require(path.join(web, 'truckroute.js')), W = require(path.join(web, 'bridgeweights.js')), Rig = require(path.join(web, 'rig.js')), Roads = require(path.join(web, 'truckroads.js')), data = require(path.join(web, 'bridgeweights-data.js'));
const G = require('../tools/gen-bridge-weights.js'), U = require('../tools/gen-bridge-updates.js'), { world, io } = require('./truck-world');
const B = x => ({ t2: null, t3: null, t4: null, tc: null, a: null, d: null, ...x }), known = { axlesSure: true };
const semi = (lb, x) => ({ weightLb: lb, semi: true, axles: 3, trailerAxles: [2], ...known, ...x }), one = (lb, axles, x) => ({ weightLb: lb, axles, ...known, ...x });
/** 'over', 'likely' or nothing */
const axle = (b, r) => { const x = W.axle(B(b), r); return x && (x.sure ? 'over' : 'likely'); };

// ---- a tandem limit ----
// five axles: 20,000 lb at most in front and two tandems. 17 tons = the legal 34,000 lb each
for (const [lb, says] of [[88001, 'likely'], [88000, 'over'], [80000, 'over'], [68001, 'over'], [68000, 'likely'], [60001, 'likely'], [60000, null], [35000, null]]) assert.equal(axle({ d: 12 }, semi(lb)), says, 'loaded semi, 24,000 lb on a tandem: ' + lb);
assert.equal(axle({ d: 14 }, semi(80000)), 'over', '20,000 + 2 x 28,000 = 76,000'); assert.equal(axle({ d: 15 }, semi(80000)), 'likely', 'exactly what it could carry, but not with a usual load'); assert.equal(axle({ d: 17 }, semi(80000)), null, 'a legal semi passes the legal limit');
assert.equal(axle({ d: 12 }, semi(80000, { axlesSure: undefined })), 'likely', 'axles not known: never certain'); assert.equal(axle({ d: 12 }, { weightLb: 80000, semi: true }), 'likely', 'nothing known: three on the tractor and two on the trailer');
assert.equal(axle({ d: 12 }, { weightLb: 30000, semi: true }), null, 'an empty one');
// a dump truck with four axles: one in front, three behind = a tandem and one more
assert.equal(axle({ d: 10 }, one(60001, 4)), 'over', '20,000 + 20,000 + 20,000'); assert.equal(axle({ d: 10 }, one(60000, 4)), 'likely'); assert.equal(axle({ d: 10 }, one(45001, 4)), 'likely', 'two thirds of what is behind'); assert.equal(axle({ d: 10 }, one(45000, 4)), null, 'exactly at the limit passes');
assert.equal(axle({ d: 10 }, one(26000, 2)), null, 'no tandem, no tandem limit'); assert.equal(axle({ d: 10 }, one(40001, 2)), 'likely', 'more than two axles may carry: there must be more of them, and nothing is certain');
// ---- a limit on a single axle ----
assert.equal(axle({ a: 5 }, one(20001, 2)), 'over', 'alone on the sign: every axle, 2 x 10,000'); assert.equal(axle({ a: 5 }, one(20000, 2)), 'likely', 'two thirds are behind'); assert.equal(axle({ a: 5 }, one(15000, 2)), null, 'exactly 10,000 behind');
assert.equal(axle({ a: 8 }, semi(80000)), 'likely', '5 x 16,000 lb would do, but the tandems carry 17,000 an axle'); assert.equal(axle({ a: 8 }, semi(80001)), 'over'); assert.equal(axle({ a: 8 }, semi(76000)), null, '12,000 and 4 x 16,000: exactly at the limit');
// with both on the sign, the single one is for axles that stand alone
assert.equal(axle({ a: 7, d: 9 }, semi(50001)), 'over', '14,000 + 2 x 18,000'); assert.equal(axle({ a: 7, d: 9 }, semi(48001)), 'likely'); assert.equal(axle({ a: 7, d: 9 }, semi(48000)), null); assert.equal(axle({ a: 7, d: 9 }, one(28001, 2)), 'over');
// a pickup with a trailer, and a car
const tow = (lb, axles, x) => ({ weightLb: lb, towing: true, trailerAxles: [axles], ...known, ...x });
assert.equal(axle({ d: 7 }, tow(24000, 2)), null); assert.equal(axle({ a: 5, d: 5 }, tow(26001, 2)), 'likely'); assert.equal(axle({ a: 5, d: 5 }, tow(30001, 2)), 'over', '2 x 10,000 in front, 10,000 on the trailer’s two'); assert.equal(axle({ a: 5, d: 5 }, tow(18000, 2)), null);
assert.equal(axle({}, semi(80000)), null, 'no axle limit on the sign');

// ---- four axles, and semis by their axles ----
const of = (b, r) => { const l = W.limit(B(b), r); return l && [l.tons, l.kind, l.sure]; }, four = { t2: 20, t3: 20, t4: 25, tc: 36 };
assert.deepEqual(of(four, one(48000, 4)), [25, 'four', true], 'a 4-axle dump truck: its own number'); assert.deepEqual(of(four, one(48000, 3)), [20, 'twothree', true]); assert.deepEqual(of(four, semi(80000)), [36, 'semi', true]);
assert.deepEqual(of({ t4: 23 }, one(48000, 4)), [23, 'four', true], 'only for four axles'); for (const r of [one(48000, 3), one(30000, 2), semi(80000)]) assert.equal(of({ t4: 23 }, r), null, 'nobody else');
assert.deepEqual(of({ t2: 22, t3: 22, t4: 21, tc: 35 }, { weightLb: 43000 }), [21, 'four', false], 'axles not known and heavy enough for four: a warning'); assert.deepEqual(of({ t2: 22, t3: 22, t4: 21, tc: 35 }, { weightLb: 44001 }), [22, 'twothree', true], 'over the one for three as well: as before'); assert.deepEqual(of({ t2: 15, t3: 20, t4: 20, tc: 36 }, one(48000, 4)), [20, 'three', true], 'no number of its own');
const byAxles = { t2: 20, t3: 20, t4: 20, tc: 33, semis: [null, 33, 37] };
assert.deepEqual(of(byAxles, semi(70000)), [37, 'semi5', true]); assert.deepEqual(of(byAxles, semi(70000, { trailerAxles: [1] })), [33, 'semi4', true]); assert.deepEqual(of(byAxles, semi(70000, { axles: undefined, trailerAxles: [1] })), [33, 'semi', true], 'three axles, no number: the lowest'); assert.deepEqual(of(byAxles, semi(70000, { axlesSure: undefined })), [33, 'semi', true], 'not known: the lowest, as before');

// ---- the words ----
const said = (b, r) => { const l = W.over(B(b), r); return W.sign({ kindOf: l.kind, tons: l.tons, a: l.a, d: l.d }); };
assert.equal(said({ d: 12 }, semi(80000)), '24,000 lb on a tandem axle'); assert.equal(said({ a: 7, d: 9 }, semi(80000)), '14,000 lb on a single axle and 18,000 lb on a tandem axle'); assert.equal(said({ a: 8 }, semi(80001)), '16,000 lb on each axle'); assert.equal(said({ a: 5, d: 5 }, semi(80000)), '10,000 lb on a single axle or on a tandem axle');
assert.equal(said({ tc: 30, d: 12 }, semi(80000)), '30 tons (60,000 lb) for tractor-trailers', 'the whole weight first'); assert.equal(said({ tc: 40, d: 12 }, semi(80000)), '24,000 lb on a tandem axle'); assert.equal(said(four, one(50001, 4)), '25 tons (50,000 lb) for single trucks with four or more axles'); assert.match(W.ESTIMATE, /estimates the weight on each axle from the rig’s whole weight and its number of axles/);

// ---- from Garage to the check ----
const load = car => T.rig({ ...Rig.of(car), heightIn: 150 }).load, tr = x => ({ id: 't', hooked: true, axles: 2, per: 4, ...x }), rig = (vehicle, trailer, lb, axles) => load({ largeVehicle: vehicle, tires: { towMode: !!trailer, corners: { axles: axles || [] }, trailers: trailer ? [trailer] : [], rigs: { [trailer ? 't' : '']: { weightLb: lb } } } });
assert.deepEqual(rig('semi', tr(), 80000, [{}]), { weightLb: 80000, semi: true, axles: 3, trailerAxles: [2], axlesSure: true });
assert.equal(rig('semi', tr(), 80000).axlesSure, undefined, 'a tractor drawn with two axles: nobody said'); assert.equal(rig('straight', null, 50000).axlesSure, undefined); assert.equal(rig('straight', null, 50000, [{}, {}]).axles, 4);
assert.equal(rig(undefined, tr({ axles: 1, per: 2 }), 9000).axlesSure, undefined, 'the one axle every trailer starts with'); assert.equal(rig(undefined, tr({ axles: 1, per: 2, size: 'ST205/75R15' }), 9000).axlesSure, true, 'its tires are entered'); assert.deepEqual(rig(undefined, tr({ axles: 3, per: 2 }), 9000).trailerAxles, [3]);
assert.equal(T.rig({ heightIn: 162, semi: true, trailerAxles: [2], axles: 3, axlesSure: true }).load.axlesSure, undefined, 'an assumed weight is never certain');
{ const S = { heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000, semi: true, axles: 3 }, s = x => Roads.sig({ ...S, ...x }); assert.equal(new Set([s({}), s({ trailerAxles: [2] }), s({ trailerAxles: [3] }), s({ trailerAxles: [2], axlesSure: true })]).size, 4, 'other axles: saved truck roads are asked again'); }

// ---- on a road: US 9 crosses SNAKE RIVER, Oak goes around it ----
const river = () => world({ A: [0, 0], B: [4, 0], b: [4.98, 0], c: [5.01, 0], C: [6, 0], D: [10, 0], n: [4, 1], m: [6, 1] }, [['A', 'B', 50, { name: 'US 9' }], ['B', 'b', 50, { name: 'US 9' }], ['b', 'c', 50, { name: 'US 9', deck: true }], ['c', 'C', 50, { name: 'US 9' }], ['C', 'D', 50, { name: 'US 9' }], ['B', 'n', 40, { name: 'Side' }], ['n', 'm', 40, { name: 'Oak' }], ['m', 'C', 40, { name: 'Side' }]]);
const leg = async (r, limits) => { const V = river(), p = V.at(4.995, 0), db = W.open({ date: '2025-08-11', sources: [{ name: 'Test DOT', read: '2026-12-31' }], text: [Math.round(p.lat * 1e5).toString(36), Math.round(p.lng * 1e5).toString(36), 40, 'SNAKE RIVER', 'US 9', 0].concat(limits).join('|'), rated: '' });
  const x = await T.planLeg({ from: V.at(0, 0), fuel: [V.at(10, 0)], rig: { heightIn: 162, widthIn: 102, lengthFt: 60, hazmat: false, ...r }, rangeMi: 100, options: { alternates: 0 } }, io(V, { weights: db })); assert.ok(x.ok, x.status); return { miles: Math.round(x.miles), avoided: x.weights.avoided, likely: x.weights.likely, words: JSON.stringify(T.describe(x)) }; };
(async () => {
  const D12 = ['', '-', '-', '', '', '', 12];
  let r = await leg(semi(80000), D12); assert.deepEqual([r.miles, r.avoided.length, r.likely.length], [12, 1, 0], 'a loaded semi goes around'); assert.match(r.words, /a weight limit your rig is over: US 9 bridge over SNAKE RIVER, limit 24,000 lb on a tandem axle/);
  r = await leg(semi(65000), D12); assert.deepEqual([r.miles, r.avoided.length, r.likely.length], [10, 0, 1], 'likely: told, no detour'); assert.match(r.words, /limit 24,000 lb on a tandem axle\. Check the sign before you cross\. Gasket estimates the weight on each axle/);
  r = await leg(semi(35000), D12); assert.deepEqual([r.miles, r.likely.length], [10, 0], 'a light one'); assert.ok(!/estimates/.test(r.words));
  r = await leg(semi(80000, { axlesSure: undefined }), D12); assert.deepEqual([r.miles, r.likely.length], [10, 1], 'axles not known'); r = await leg(semi(80000), [...D12, '', 'x']); assert.deepEqual([r.miles, r.likely.length], [10, 1], 'a limit in doubt');
  const only4 = ['', '-', '-', '', 23]; r = await leg(one(46001, 4), only4); assert.deepEqual([r.miles, r.avoided.length], [12, 1], 'a 4-axle dump truck'); r = await leg(one(46000, 4), only4); assert.deepEqual([r.miles, r.likely.length], [10, 0], 'exactly at the limit'); r = await leg(semi(80000), only4); assert.deepEqual([r.miles, r.likely.length], [10, 0]);

  // ---- the lists ----
  const X = ep => U.beyond(ep), g = l => [['3', l[0], l[1]]];
  assert.deepEqual(X(g(['G|A|D', '34|10|14'])), { g: [34, null, null], a: null, d: 14 }, 'the legal 10 and 17 tons limit nobody'); assert.equal(X(g(['A|D', '10|17'])), null); assert.equal(X(g(['G|A|D', '10|17|34'])), null, 'codes and tons out of step'); assert.deepEqual(X(g(['A|D', '8|8'])), { g: [null, null, null], a: 8, d: 8 });
  assert.equal(X([['EV2', 'A', '5'], ['SU5', 'G', '20'], ['HL93', 'A', '6']]), null, 'emergency vehicles, longer trucks and ratings'); assert.deepEqual(X([['3', 'G', '20'], ['SU4', 'G', '22']]).g, [20, null, 22]);
  // TxDOT's one number, with the federal file's by kind: [3, combination, SU4, single axle, tandem]
  const tx = (...x) => { const l = G.texas(...x); return l && [l.t2, l.t3, l.t4, l.tc, l.a, l.d, l.doubt].map(v => v || null); };
  assert.deepEqual(tx('5', 21, 'o', [null, null, null, null, 10]), [null, null, null, null, null, 10.5, null], 'a tandem limit, with its half ton'); assert.deepEqual(tx('6', 15, 'o', [null, null, null, 7, 7]).slice(4), [7.5, 7.5, null], 'axle or tandem'); assert.deepEqual(tx('5', 28, 'o', [null, null, null, null, 12]).slice(4), [null, 12, true], 'they disagree: the lower, only a warning');
  assert.deepEqual(tx('3', 31, 'o', [null, null, 15, null, 10]), [null, null, 15.5, null, null, 10, null], 'SH 92: only for four axles or more'); assert.deepEqual(tx('3', 80, 'o', [29, 40, 40, null, null]), [40, 40, 40, 40, null, null, null].map((v, i) => i < 2 ? 29 : v), 'US 380: the number is the combination’s'); assert.deepEqual(tx('3', 58, 'o'), [29, 29, null, 29, null, null, null], 'nothing more known'); assert.equal(tx('5', 34, 'o'), null, 'the legal tandem');
  const S = (k, r) => { const o = G.SOURCES[k].row(r); return o && [o.t3, o.t4, o.tc, o.s || null]; }, p = 'Special_Ratings___Postings___';
  assert.deepEqual(S('KY', { BR_KY_POSTCOMPLIANT: 'C', BR_KY_REQPST1: 23, BR_KY_REQPST2: 24, BR_KY_REQPST3: 27, BR_KY_REQPST4: 44 }).slice(0, 3), [24, 27, 44]); assert.deepEqual(S('DE', { BRIDGE_OPER_STATUS: 'P', _g: { x: -99, y: 41 }, WT_3AXLE_SU: 21, WT_4AXLE_SU: 24, WT_4AXLE_SEMI: 33, WT_5AXLE_SEMI: 37 }), [21, 24, 33, [null, 33, 37]]); assert.deepEqual(S('IL', { SingleUnitLimit: '20', Combo3S1Limit: '30', Combo3S2Limit: '34' }), [20, undefined, 34, [30, 30, 34]]);
  assert.deepEqual(S('WV', { NBI_41__Structure_Open__Posted_: 'P', _g: { x: -99, y: 41 }, [p + 'T3']: '17', [p + 'SU']: '18', [p + 'HS']: '20' }).slice(0, 3), [17, 18, 20]); const mt = (n, v) => S('MT', { post_stat: 'Posted for load', _g: { x: -99, y: 41 }, shv_no_axles: n, shv_post: v }).slice(0, 2); assert.deepEqual(mt('4-7', 25), [null, 25]); assert.deepEqual(mt('2-7', 12), [12, 12]); assert.deepEqual(mt('5-7', 30), [null, null]);
  assert.equal(S('OR', { _g: { x: -99, y: 41 }, BRIDGE_ID: '1', WEIGHT_RES: '18 Tons Type 3, 17 Tons SU4, 19 Tons SU5' })[1], 17); assert.equal(S('OR', { _g: { x: -99, y: 41 }, BRIDGE_ID: '1', WEIGHT_RES: '20 tons SU4 SU5 SU6 & SU7' })[1], 20); assert.equal(S('OR', { _g: { x: -99, y: 41 }, BRIDGE_ID: '1', WEIGHT_RES: '36 tons SU7' })[1], null); assert.equal(G.washington({ text: '4 axle Single Unit truck is limited to 26 Tons; 5 axle Single Unit truck is limited to 28 Tons' }).t4, 26);
  assert.deepEqual(G.extra({ t3: 20, t4: 20 }), [], 'nothing to write where nothing is new'); assert.deepEqual(G.extra({ t3: null, t4: null, d: 12, soft: true }), ['', '', 12, '', 'x']);

  // ---- the list that ships ----
  const db = W.open(data).list.filter(b => !b.rated), at = (la, ln) => db.find(b => Math.abs(b.lat - la) < .003 && Math.abs(b.lng - ln) < .003), n = f => db.filter(f).length;
  const jones = at(34.834058, -81.679156); assert.deepEqual([jones.t2, jones.t3, jones.t4, jones.tc, jones.warn], [8, 8, 8, 8, false], 'SC 18, Jonesville'); const ms = at(34.698, -88.2205); assert.deepEqual([ms.a, ms.d, ms.tc], [7, 9, null], 'MS 25, Cripple Deer Creek'); assert.equal(at(43.2832, -123.3554).t4, 23, 'OR 99, Winchester'); assert.equal(at(33.2867, -96.0158).d, 12, 'FM 512, as on its sign');
  assert.ok(n(b => b.t4 !== b.t3) > 500 && n(b => b.a != null || b.d != null) > 120 && n(b => b.semis) > 15); assert.ok(db.every(b => (b.d == null || b.d < 17) && (b.a == null || b.a < 10) && (b.a == null || b.d == null || b.a <= b.d)), 'no legal limit, no codes out of step');
  console.log('PASS bridge-axles: tandem and single axle limits, four axles, semis by axles, Garage to route, the lists');
})().catch(e => { console.error(e); process.exit(1); });
