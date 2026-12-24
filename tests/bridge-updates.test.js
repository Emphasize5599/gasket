// Newer official numbers for listed bridges (tools/gen-bridge-updates.js, bridge-updates.json): what may change an old limit. docs/BRIDGE_UPDATES.md.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const { decide, signs, build, SOURCES, STATE } = require('../tools/gen-bridge-updates.js'), L = require('../tools/gen-low-bridges.js'), G = require('../tools/gen-bridge-weights.js'), U = require('../tools/bridge-updates.json');

// lower counts, whenever it was measured
assert.deepEqual(decide(420, { cm: 400, lane: 400 }), { now: 400 }); assert.deepEqual(decide(420, { cm: 416 }), {}, 'tenths of a foot: the same');
// higher only when measured later, everywhere beneath, and by a believable step or with work on the bridge
assert.deepEqual(decide(420, { cm: 440, later: true }), { now: 440 }); assert.ok(decide(420, { cm: 440 }).keep); assert.ok(decide(420, { cm: 440, later: true, open: true }).keep);
assert.ok(decide(420, { cm: 500, later: true }).keep); assert.deepEqual(decide(420, { cm: 500, later: true, worked: true }), { now: 500 });
assert.ok(decide(420, { cm: 30 }).keep, 'a typing mistake'); assert.ok(decide(386, { cm: 238, lane: 481 }).keep, 'the low point is off the lane'); assert.deepEqual(decide(386, { cm: 340, lane: 350 }), { now: 340 });
// New York's new numbers are whole feet: 14 ft may be 14 ft 8 in
assert.deepEqual(decide(447, { cm: 426, whole: true }), {}); assert.deepEqual(decide(447, { cm: 396, whole: true }), { now: 396 });
// not in the older list
assert.deepEqual(decide(null, { cm: 420, lane: 430 }), { now: 420 }); assert.deepEqual(decide(9999, { cm: 470 }), {}); assert.ok(decide(520, { cm: 420, lane: 500 }).keep);
// a shoulder doesn't close an interstate
assert.ok(decide(424, { cm: 399, lane: 463, freeway: true }).keep); assert.deepEqual(decide(424, { cm: 399, lane: 410, freeway: true }), { now: 399 }); assert.ok(decide(9999, { cm: 411, lane: 411, freeway: true }).keep);

// tons: a semi only gets a combination's limit, emergency vehicles and SU trucks never count
assert.deepEqual(signs([['3', 'T', '20'], ['3S2', 'T', '30'], ['3-3', 'T', '28'], ['SU4', 'T', '15'], ['EV3', 'T', '9']]), [null, 20, 28]);
assert.deepEqual(signs([['3', 'G', '15'], ['3S2', 'G', '15'], ['EV2', 'G', '15']]), [15, 15, 15], 'one gross limit is for everyone'); assert.deepEqual(signs([['3', 'T', '20']]), [null, 20, null]);
assert.equal(signs([['SU5', 'T', '15'], ['EV2', 'G', '15']]), null); assert.equal(signs([['3S2', 'S', '15'], ['3', null, '40'], ['3-3', 'G', '0']]), null, 'speed, no kind, no tons');

// one bridge through the whole comparison
const F = ['STATE_CODE_001', 'STRUCTURE_NUMBER_008', 'FEATURES_DESC_006A', 'FACILITY_CARRIED_007', 'YEAR_BUILT_027', 'STRUCTURE_TYPE_043B', 'VERT_CLR_UND_REF_054A', 'VERT_CLR_UND_054B', 'VERT_CLR_OVER_MT_053', 'DATE_OF_INSPECT_090', 'LATDD', 'LONGDD'], old = (no, m, more) => { const o = { STATE_CODE_001: '19', STRUCTURE_NUMBER_008: no, FEATURES_DESC_006A: 'ELM ST', FACILITY_CARRIED_007: 'US 9', YEAR_BUILT_027: 1960, STRUCTURE_TYPE_043B: '02', VERT_CLR_UND_REF_054A: 'H', VERT_CLR_UND_054B: m, VERT_CLR_OVER_MT_053: 99.99, DATE_OF_INSPECT_090: '0623', LATDD: 41, LONGDD: -93, ...more }; return F.map(k => o[k]); };
const neu = (id, ft, more) => ({ s: 19, id, la: 41, ln: -93, yb: 1960, ins: '20250701', ps: null, ep: [], wk: [], f: [['H01', 'C', 'US 9', '3', 99.9, 99.9], ['H02', 'B', 'ELM ST', '5', ft, ft]], ...more });
const run = (o, n) => build({ f: F, r: o }, n, { read: {} }, () => false).out;
assert.deepEqual(run([old('0012', 4.3)], [neu('12', 13)]).heights, [['N', 'u', '19', '0012', 430, 396, null, '20250701']], 'leading zeros don’t matter');
assert.equal(run([old('0012', 4.3)], [neu('12', 13, { la: 41.02 })]).heights.length, 0, 'the same number somewhere else is another bridge'); assert.equal(run([old('0012', 4.3)], []).heights.length, 0, 'missing from the new list: stays');
assert.deepEqual(run([old('A', 4.3)], [neu('B', 13, { pv: 'A' })]).heights.map(h => [h[3], h[5]]), [['A', 396]], 'renumbered'); assert.equal(run([old('A', 4.3)], [neu('B', 14.1)]).heights.length, 0, 'the same height at the same place under a new number isn’t added twice');
assert.equal(run([], [neu('B', 14.1)]).heights.length, 1);

// the live state lists of 2026-12-24
{ const ia = (r, n, o) => build({ f: F, r: o || [old('0012', 4.3)] }, n || [neu('12', 14.1)], { read: { IA: '2026-12-24' }, IA: [].concat(r) }, () => false).out, row = (ft, more) => ({ BID01: '0012', BF01: 'H02', BF02: 'B', BF03: 'ELM ST', BH01: '5', BH12: ft, BH13: ft, ...more });
  assert.deepEqual(ia(row(13)).heights.map(h => [h[0], h[4], h[5]]), [['A', 430, 396]], 'lower counts'); assert.equal(ia(row(15)).heights.length, 0, 'higher is only noted'); assert.equal(ia(row(10.8, { BH01: '1', BH12: 18.8 })).heights.length, 0, 'the edge of an interstate');
  assert.equal(ia(row(13, { BID01: '99' })).heights.length, 0, 'a bridge the federal file doesn’t have'); const rail = neu('12', 14.1, { f: [['H01', 'C', 'US 9', '3', 99.9, 99.9], ['W01', 'B', 'MILL CREEK', null, null, null]] }); assert.equal(ia(row(13), [rail], [old('0012', 0)]).heights.length, 0, 'no road beneath');
  // Virginia writes 3 in less than it measured, Kansas 4 in: the same height
  const va = s => STATE.VA[1]({ FEDERAL_STRUCTURE_ID: '1', VERTICAL_CLEARANCE_UNDER: s }); assert.deepEqual([va("13' 10''").ft.toFixed(3), va("14'").ft, va(null).ft], ['13.833', 14, 0]); assert.equal(STATE.KS[1]({ VERT_CLEAR1: '14\'10"', VERT_CLEAR2: '14\'2"' }).ft.toFixed(3), '14.167');
  assert.ok(!STATE.UT[1]({ OWNER_NAME: 'NLIS: No Longer in Service' })); assert.ok(!STATE.LA[1]({ RefVerticalClearance: 'R', VerticalClearanceUnder: 14 }), 'over a railroad'); }

// the file in this folder: every change is sourced, dated and can be undone
assert.ok(U.heights.length > 1500 && U.rail.length > 300 && U.weights.length > 400); for (const h of U.heights) assert.ok(SOURCES[h[0]] && /^[ua]$/.test(h[1]) && h[5] >= 150 && h[5] !== h[4] && (h.length === 8 ? h[4] < 460 : h[5] < 460 && h[8] > 13), JSON.stringify(h));
assert.ok(Object.values(U.sources).every(s => s.date && /^https:/.test(s.link))); assert.ok(U.weights.every(w => !['29', '40', '51', '22'].includes(w[0])), 'own lists: Missouri, Oklahoma, Virginia, Louisiana');
assert.ok(U.rail.filter(r => r[0] === 'K').length > 80 && U.heights.some(h => h[0] === 'K'), 'Oklahoma’s own heights'); assert.ok(Object.keys(U.texas).length > 1000 && Object.values(U.texas).every(k => /^[ox]$/.test(k)));
const row = (no, m) => ({ STATE_CODE_001: '19', STRUCTURE_NUMBER_008: no, VERT_CLR_UND_054B: m }), rows = [row('1', 4.3), row('2', 4.4)], C = [['N', 'u', '19', '1', 430, 396, null, ''], ['N', 'u', '19', '2', 431, 396, null, ''], ['N', 'u', '19', '3', null, 410, null, '', 41, -93, 10, 'ELM ST', 'US 9']];
assert.deepEqual(L.update(rows, 'u', C), { changed: 1, added: 1, off: 1 }); assert.deepEqual(rows.map(r => r.VERT_CLR_UND_054B), [3.96, 4.4, 4.1], 'made for another number: nothing changes');
// weights: a state's own list comes first
{ const f = { STATE_CODE_001: '21', STRUCTURE_NUMBER_008: 'X1', RECORD_TYPE_005A: '1', LATDD: 37, LONGDD: -85, FACILITY_CARRIED_007: 'KY 9', FEATURES_DESC_006A: 'RIVER', FUNCTIONAL_CLASS_026: '06', OPEN_CLOSED_POSTED_041: 'P', OPERATING_RATING_064: 15 }, own = { BR_KY_POSTCOMPLIANT: 'C', BR_KY_GROSS: 10, BR_BRIDGEID: 'X1', BR_KY_LATDD: 37, BR_KY_LONDD: -85, BR_FACILITYCARRIED: 'KY 9' }, us = { weights: [['21', 'X1', '', null, 20, 30, 37, -85, 9, 'RIVER', 'KY 9']], open: [] };
  assert.deepEqual(G.build([f], { KY: [own] }, us).mine.map(b => [b.src, b.tc]), [['KY', 10]]); assert.deepEqual(G.build([f], {}, us).mine.map(b => [b.src, b.t2, b.tc]), [['US', null, 30]]);
  assert.equal(G.build([f], {}).maybe.length, 1); assert.equal(G.build([f], {}, { weights: [], open: [['21', 'X1', '']] }).maybe.length, 0, 'no longer posted'); }
// Missouri: the 2018 list gives way to MoDOT's newer numbers and to new bridges, and everything only warns
{ const f = (no, u, la) => ({ STATE_CODE_001: '29', STRUCTURE_NUMBER_008: no, RECORD_TYPE_005A: '1', LATDD: la, LONGDD: -93, FACILITY_CARRIED_007: 'MO 39 S', FEATURES_DESC_006A: u, FUNCTIONAL_CLASS_026: '07', OPEN_CLOSED_POSTED_041: 'P', OPERATING_RATING_064: 30 }), fed = [f('11', 'CEDAR CR', 37), f('12', 'ROCK CR', 37.1), f('13', 'MILL CR', 37.2)];
  const lists = { MO26: [{ STRUCTURE_ID: 11, ROUTE: 'MO 39', FEATURE: 'CEDAR CR', POSTING_CATEGORY: '32', _g: { x: -93, y: 37 } }, { STRUCTURE_ID: 12, ROUTE: 'MO 39', FEATURE: 'ROCK CR', POSTING_CATEGORY: 'CLOSED', _g: { x: -93, y: 37.1 } }], MO: ['X0190 MO 39 CEDAR CR 34', 'X0191 MO 39 ROCK CR 35', 'X0192 MO 39 MILL CR 36'].map(line => ({ line })) };
  const l = G.build(fed, lists, { weights: [], open: [], replaced: [['29', '13', '2025', '99']] }).mine; assert.deepEqual(l.map(b => [b.src, b.tc, b.warn]), [['MO26', 32, false], ['MO', 35, true]]); }
console.log('bridge-updates: ok');
