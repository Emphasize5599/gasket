// Newer official numbers for listed bridges (tools/gen-bridge-updates.js, bridge-updates.json): what may change an old limit. docs/BRIDGE_UPDATES.md.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const { decide, signs, iowaSigns, build, SOURCES, STATE } = require('../tools/gen-bridge-updates.js'), L = require('../tools/gen-low-bridges.js'), G = require('../tools/gen-bridge-weights.js'), U = require('../tools/bridge-updates.json');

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
assert.deepEqual(signs([['3', 'G|D', '30|16'], ['3S2', 'G|D', '30|16'], ['3-3', 'D', '14']]), [30, 30, 30], 'several limits on one sign: the gross one'); assert.equal(signs([['EV2', 'G|A', '30|16']]), null);
assert.deepEqual(signs([['3', 'T|L', '20'], ['3S2', 'L|T', '30'], ['3-3', '|T', '28']]), [null, 20, 28], 'a lane limit has no number'); assert.equal(signs([['3', 'G|T', '20'], ['3S2', 'L', null]]), null, 'whose number is it?');
{ // Iowa's own trucks: S4 straight, 3S3A, 3S3B, S4S3 semis, S5-2 and 3-3 with a full trailer
  const t = (s4, semi, full, k = 'T') => [['3-3', k, full], ['3S2', null, null], ['3S3A', k, semi], ['3S3B', k, semi], ['S4', k, s4], ['S4S3', k, semi], ['S5-2', k, full], ['SU7', k, s4]];
  assert.deepEqual(iowaSigns(t('20', '30', '37')), [20, 30], 'South Chariton River: the semi’s 30, not the 37 of a truck with a full trailer'); assert.deepEqual(iowaSigns(t('10', '10', '10', 'G')), [10, 10]); assert.deepEqual(iowaSigns(t('15', null, null, null)), [15, 15], 'one number is for everyone'); assert.deepEqual(iowaSigns(t('32', null, null)), [32, null], 'a sign with truck shapes only limits what it shows');
  assert.deepEqual(iowaSigns(t('15', '15', '15', 'G|L')), [15, 15]); assert.equal(iowaSigns(t(null, null, null)), null); assert.equal(iowaSigns(t('0', '0', '0', 'G')), null, 'closed, not 0 tons');
  assert.ok(!U.weights.some(w => w[0] === '19') && Object.keys(U.iowa).length > 200); }
assert.equal(signs([['SU5', 'T', '15'], ['EV2', 'G', '15']]), null); assert.equal(signs([['3S2', 'S', '15'], ['3', null, '40'], ['3-3', 'G', '0']]), null, 'speed, no kind, no tons');

// one bridge through the whole comparison
const F = ['STATE_CODE_001', 'STRUCTURE_NUMBER_008', 'FEATURES_DESC_006A', 'FACILITY_CARRIED_007', 'YEAR_BUILT_027', 'STRUCTURE_TYPE_043B', 'VERT_CLR_UND_REF_054A', 'VERT_CLR_UND_054B', 'VERT_CLR_OVER_MT_053', 'DATE_OF_INSPECT_090', 'LATDD', 'LONGDD'], old = (no, m, more) => { const o = { STATE_CODE_001: '19', STRUCTURE_NUMBER_008: no, FEATURES_DESC_006A: 'ELM ST', FACILITY_CARRIED_007: 'US 9', YEAR_BUILT_027: 1960, STRUCTURE_TYPE_043B: '02', VERT_CLR_UND_REF_054A: 'H', VERT_CLR_UND_054B: m, VERT_CLR_OVER_MT_053: 99.99, DATE_OF_INSPECT_090: '0623', LATDD: 41, LONGDD: -93, ...more }; return F.map(k => o[k]); };
const neu = (id, ft, more) => ({ s: 19, id, la: 41, ln: -93, yb: 1960, ins: '20250701', ps: null, ep: [], wk: [], f: [['H01', 'C', 'US 9', '3', 99.9, 99.9], ['H02', 'B', 'ELM ST', '5', ft, ft]], ...more });
const run = (o, n) => build({ f: F, r: o }, n, { read: {} }, () => false).out;
assert.deepEqual(run([old('0012', 4.3)], [neu('12', 13)]).heights, [['N', 'u', '19', '0012', 430, 396, null, '20250701']], 'leading zeros don’t matter');
assert.equal(run([old('0012', 4.3)], [neu('12', 13, { la: 41.02 })]).heights.length, 0, 'the same number somewhere else is another bridge'); assert.equal(run([old('0012', 4.3)], []).heights.length, 0, 'missing from the new list: stays');
assert.deepEqual(run([old('A', 4.3)], [neu('B', 13, { pv: 'A' })]).heights.map(h => [h[3], h[5]]), [['A', 396]], 'renumbered'); assert.equal(run([old('A', 4.3)], [neu('B', 14.1)]).heights.length, 0, 'the same height at the same place under a new number isn’t added twice');
assert.equal(run([], [neu('B', 14.1)]).heights.length, 1);
assert.equal(run([old('0012', 4.3)], [neu('12', 13), neu('12', 16, { s: 20 })]).heights.length, 1, 'the same number in another state is another bridge'); assert.equal(run([old('0012', 4.3)], [neu('12', 13), neu('012', 15)]).heights.length, 0, 'twice in one state: which one it is can’t be told');
assert.deepEqual(run([old('A', 6)], [neu('B', 14.1, { pv: 'A', la: 41.2 })]).heights.map(h => h[3]), ['B'], 'its former number was another bridge’s somewhere else');
{ const deck = (lane, lo) => run([old('B', 5.2, { VERT_CLR_OVER_MT_053: 99.99 })], [neu('B', 16, { f: [['H01', 'C', 'I-40 EB', '1', lane, lo], ['H02', 'B', 'ADAMANA RD', '7', 14.3, 14.2]] })]).heights.filter(h => h[1] === 'a').length; assert.deepEqual([deck(99.9, 14.2), deck(14.2, 14.2), deck(99.9, 13)], [0, 1, 1], 'the road beneath’s height written down for the deck'); }

// the live state lists of 2026-12-24
{ const ia = (r, n, o) => build({ f: F, r: o || [old('0012', 4.3)] }, n || [neu('12', 14.1)], { read: { IA: '2026-12-24' }, IA: [].concat(r) }, () => false).out, row = (ft, more) => ({ BID01: '0012', BF01: 'H02', BF02: 'B', BF03: 'ELM ST', BH01: '5', BH12: ft, BH13: ft, ...more });
  assert.deepEqual(ia(row(13)).heights.map(h => [h[0], h[4], h[5]]), [['A', 430, 396]], 'lower counts'); assert.equal(ia(row(15)).heights.length, 0, 'higher is only noted'); assert.equal(ia(row(10.8, { BH01: '1', BH12: 18.8 })).heights.length, 0, 'the edge of an interstate');
  assert.equal(ia(row(13, { BID01: '99' })).heights.length, 0, 'a bridge the federal file doesn’t have'); const rail = neu('12', 14.1, { f: [['H01', 'C', 'US 9', '3', 99.9, 99.9], ['W01', 'B', 'MILL CREEK', null, null, null]] }); assert.equal(ia(row(13), [rail], [old('0012', 0)]).heights.length, 0, 'no road beneath');
  // Virginia writes 3 in less than it measured, Kansas 4 in: the same height
  const va = s => STATE.VA[1]({ FEDERAL_STRUCTURE_ID: '1', VERTICAL_CLEARANCE_UNDER: s }); assert.deepEqual([va("13' 10''").ft.toFixed(3), va("14'").ft, va(null).ft], ['13.833', 14, 0]); assert.equal(STATE.KS[1]({ VERT_CLEAR1: '14\'10"', VERT_CLEAR2: '14\'2"' }).ft.toFixed(3), '14.167');
  // Minnesota has a number for each direction; the lower one counts (US 10: 14.2 and 13.7 ft). Until 2027-01-02 only the first was read
  { const mn = (a, b) => { const r = STATE.MN[1]({ RECORD_DESC: 'US 10 under RAILROAD', SERVICE_CODE: 'H', BRIDGE_NUMBER: '6408', VERTICAL_CLR_RD1_FEET: a, VERTICAL_CLR_RD2_FEET: b }); return [r.ft, !!r.both]; }; assert.deepEqual([mn(14.2, 13.7), mn(13.7, 14.2), mn(14.2, null), mn(14.2, 0)], [[13.7, true], [13.7, true], [14.2, false], [14.2, false]]); }
  assert.ok(!STATE.UT[1]({ OWNER_NAME: 'NLIS: No Longer in Service' })); assert.ok(!STATE.LA[1]({ RefVerticalClearance: 'R', VerticalClearanceUnder: 14 }), 'over a railroad'); }

// Texas only fills gaps; Colorado's undated list doesn't lower a bridge the federal file calls clear, and its shoulder doesn't close I-25; a sign that was read counts
{ const at = (s, no, m, more) => old(no, m, { STATE_CODE_001: String(s), ...more }), fed = (s, id, ft) => neu(id, ft, { s }), go = (s, k, rows, o, n) => build({ f: F, r: o }, n, { read: { [k]: '2026-12-24' }, [k]: rows }, () => false).out;
  const tx = (no, ft, more) => ({ BRDG_ID: no, LAT_DD: 31, LONG_DD: -97, FEAT_INTSECTD: 'FM 9', FACLTY_CARRD_BY_STRUC: 'UP RR', INSPT_DT: '9/8/2024 12:00:00 AM', SRVS_TYPE_ON_BRDG: '2', REF_FEAT_MIN_VERT_CLRNC: 'H', MIN_VERT_UNDR_CLRNC_FT: ft, MIN_VERT_CLEAR_DECK_FT: 0, INV_RTE_FUNCL_CLASS: '07', ...more });
  const none = go(48, 'TX', [tx('T1', 13)], [], []); assert.deepEqual([none.heights, none.rail].flat().map(x => x[0]).filter((x, i, l) => l.indexOf(x) === i), ['T'], 'in no other list'); assert.equal(go(48, 'TX', [tx('T1', 13)], [at(48, 'T1', 4.3)], [fed(48, 'T1', 14.1)]).heights.length, 0, 'we have a height');
  assert.deepEqual([STATE.TX[1](tx('T1', 13)).date, !!STATE.TX[1](tx('T1', 0, { REF_FEAT_MIN_VERT_CLRNC: 'N', SRVS_TYPE_ON_BRDG: '3', MIN_VERT_CLEAR_DECK_FT: 9 }))], ['2024-09-08', false], 'a footbridge has no road on its deck');
  const co = (no, lo, hi, t) => ({ Bridge_Name: no, Feature_intersected: t || 'I 25 NBND over CO.RD 82', Highway_Type_and_Number: 'I-25', Minimum_Clearance__inches_: lo, Maximum_Clearance__inches_: hi, _x: -93, _y: 41 }), c = STATE.CO[1];
  assert.deepEqual([c(co('X', 150, 200)).u, c(co('X', 150, 200)).freeway, c(co('X', 150, 200, 'SPEER BLVD over I 25')).freeway, c(co('X', 150, 160, 'US 6 TUNNEL NO 1')).u], ['CO.RD 82', false, true, 'I 25']); assert.ok(!c(co('X', 150, 160, 'I 70 over CLEAR CREEK')));
  assert.deepEqual(go(8, 'CO', [co('X', 156, 156)], [at(8, 'X', 4.3)], [fed(8, 'X', 14.1)]).heights.map(h => [h[0], h[5]]), [['R', 396]]); assert.equal(go(8, 'CO', [co('X', 156, 156)], [at(8, 'X', 5)], [fed(8, 'X', 16.4)]).heights.length, 0, 'measured clear'); assert.equal(go(8, 'CO', [co('X', 156, 156)], [], [fed(8, 'Y', 16.1)]).heights.length, 0, 'the old bridge is gone'); assert.equal(go(8, 'CO', [co('X', 156, 156)], [at(8, 'X', 0)], [fed(8, 'X', 17.8)]).heights.length, 0, 'clear in the new file only'); assert.equal(go(8, 'CO', [co('T', 148, 162, 'US 6 TUNNEL NO 1')], [], []).heights.length, 1, 'tunnels aren’t in the federal file');
  assert.deepEqual(go(8, 'CO', [co('F-16-UA', 164, 164)], [at(8, 'F-16-UA', 4.49)], [fed(8, 'F-16-UA', 14.6)]).heights.map(h => [h[0], h[5]]), [['G', 426]], 'the sign, above the undated list'); assert.equal(go(8, 'CO', [co('X', 152, 200, 'SPEER BLVD over I 25')], [at(8, 'X', 4.5)], [fed(8, 'X', 14.8)]).heights.length, 0, 'the shoulder');
  assert.deepEqual(build({ f: F, r: [at(8, 'F-16-DA', 4.57)] }, [fed(8, 'F-16-DA', 15.7)], { read: {} }, () => false).out.heights.map(h => [h[0], h[5], h[7]]), [['G', 441, '2026-08']]); }

// the file in this folder: every change is sourced, dated and can be undone
assert.ok(U.heights.length > 1500 && U.rail.length > 300 && U.weights.length > 400); for (const h of U.heights) assert.ok(SOURCES[h[0]] && /^[ua]$/.test(h[1]) && h[5] >= 150 && h[5] !== h[4] && (h.length === 8 ? h[4] < 460 : h[5] < 460 && h[8] > 13), JSON.stringify(h));
assert.ok(Object.values(U.sources).every(s => s.date && /^https:/.test(s.link))); assert.ok(U.weights.every(w => !['29', '40', '51', '22'].includes(w[0])), 'own lists: Missouri, Oklahoma, Virginia, Louisiana');
assert.ok(U.rail.filter(r => r[0] === 'K').length > 80 && U.heights.some(h => h[0] === 'K'), 'Oklahoma’s own heights'); assert.deepEqual(U.heights.filter(h => h[0] === 'G').map(h => h[3] + ' ' + h[5]).sort(), ['D-20-G_MINOR 421', 'E-16-EO 441', 'E-16-EW 441', 'F-16-DA 441', 'F-16-UA 426', '0917157 411', '0917158 411', '0917159 411', '0917160 411', '0917161 411'].sort(), 'I-25 in Denver: 14 ft 6 in, open to a 13 ft 6 in truck; NJ 495: 13 ft 6 in over the left lane'); assert.ok(!U.heights.some(h => /^(C-22-AT|C-22-A|E-16-FK|E-16-FO|F-16-EK|F-16-EL|F-16-XR)$/.test(h[3]) && h[0] === 'R'), 'bridges that were replaced'); assert.ok(U.heights.some(h => h[3] === 'C-17-AT' && h[5] === 386), 'Johnstown: the sign says 12 ft 10 in, the federal file 14 ft 9 in'); assert.ok(U.heights.filter(h => h[0] === 'T').every(h => h[4] == null)); assert.ok(Object.keys(U.texas).length > 1000 && Object.values(U.texas).every(k => /^[oxn]$/.test(k)));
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
