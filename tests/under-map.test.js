// Low bridges a truck passes beneath, placed on the map: tools/gen-under-map.js and check() in lowbridges.js. Rules: docs/UNDER_MAP.md.
const assert = require('node:assert/strict'), path = require('path'), root = path.join(__dirname, '..'), U = require('../tools/gen-under-map.js'), L = require('../assets/web/lowbridges.js'), T = require('../assets/web/truckroute.js');
const O = [40, -90], KY = 111132, KX = 111320 * Math.cos(40 * Math.PI / 180), at = (x, y) => [O[0] + y / KY, O[1] + x / KX]; let id = 1;
const way = (pts, t, h = 'secondary', k = 'h') => ({ id: id++, k, h, t, g: pts.map(p => at(...p)) }), ns = (x, t, h, k) => way([[x, -100], [x, 100]], t, h, k), ew = (y, t, h, k) => way([[-100, y], [100, y]], t, h, k), up = (t, l = 1) => ({ ...t, bridge: 'yes', layer: String(l) });
const b = (under, over, more = {}) => ({ lat: O[0], lng: O[1], under, over, ...more }), is = (x, ways, v, why) => { const m = U.match(x, ways); assert.equal(m.v, v, m.why + ' ' + JSON.stringify(m)); if (why) assert.match(m.why, why); return m; };
const i10 = up({ ref: 'I 10' });

// ---- what is certain ----
let m = is(b('ELM ST', 'IH 10 EB'), [ns(60, { name: 'Elm Street' }), ew(5, i10, 'motorway')], 'sure', /its road beneath its bridge/); assert.ok(m.off >= 59 && m.off <= 61 && m.fits, 'at the far end of the bridge'); assert.ok(m.brg < 2 || m.brg > 178);
is(b('ELM ST', 'IH 10 EB'), [ns(60, { name: 'Elm Street' }), ns(2, { name: 'Oak Street' }), ew(5, i10, 'motorway')], 'doubt', /nearer/);
is(b('ELM ST', 'IH 10 EB'), [ns(2, { name: 'Elm Street' }), ns(30, { name: 'Elm Street', ref: 'CR 9' }), ew(5, i10, 'motorway')], 'doubt', /two roads by that name/);
is(b('ELM ST', 'IH 10 EB'), [ns(2, { name: 'Elm Street' }), ew(0, { ref: 'I 10' }, 'motorway')], 'none');      // no bridge drawn there
is(b('COUNTY ROAD', 'IH 10 EB'), [ns(3, { name: 'Mill Lane' }), ew(0, i10, 'motorway')], 'sure', /only road/);
is(b('COUNTY ROAD', 'IH 10 EB'), [ns(3, { name: 'Mill Lane' }), ns(40, { name: 'Hill Lane' }), ew(0, i10, 'motorway')], 'doubt');
is(b('AMTRAK MAIN;CANAL STR.', 'FALLSINGTON AVENUE'), [ns(3, { name: 'Fallsington Avenue' }, 'unclassified'), ew(0, up({ name: 'Fallsington Avenue' }))], 'doubt', /name of the road on top/);      // a side road by the bridge's own name; the list means the railroad
is(b('COUNTY ROAD', 'IH 10 EB'), [ns(3, { name: 'Mill Lane' }, 'service'), ew(0, i10, 'motorway')], 'doubt');
// ---- another sort of road is never it ----
is(b('I-25 SERVICE ROAD', 'ELM ST'), [ns(0, { ref: 'I 25' }, 'motorway'), ew(0, up({ name: 'Elm Street' }))], 'none', /another sort/);
is(b('IH 45 NB RAMP', 'ELM ST'), [ns(0, { ref: 'I 45' }, 'motorway'), ew(0, up({ name: 'Elm Street' }))], 'none', /another sort/);
is(b('US 50', 'ELM ST'), [ns(0, { ref: 'US 60' }), ew(0, up({ name: 'Elm Street' }))], 'none', /another sort/);
assert.equal(U.fits(ns(0, { name: 'South Miami Avenue Road' }), 'MIAMI RIVER'), false, 'a river isn’t a road by its name'); assert.equal(U.fits(ns(0, { name: 'River Road' }), 'RIVER ROAD'), true); assert.equal(U.fits(ns(0, { name: 'Mill Creek Road' }), 'MILL CREEK RD'), true);
assert.equal(U.fits(ns(0, { ref: 'LA 429' }), 'LA429/NEW RIVER'), true); assert.equal(U.fits(ns(0, { ref: 'CR 463' }), 'PRAIRIE CRK/CR 463'), true);
for (const [names, text, fit] of [[{ ref: 'LA 745' }, 'LA 745 BOEUF BAYOU', true], [{ name: 'Hillabee Street' }, 'HILLABEE ST/NORFOLK R/R', true], [{ ref: 'I 95' }, 'NW 3RD AV - I-95NB', true], [{ name: 'North Wayside Drive', ref: 'US 90 Alt' }, 'US 90A SB', true], [{ ref: 'I 10', old_ref: 'US 80 (old AZ 86)' }, 'I 10; EB', true], [{ name: 'Old Mill Road' }, 'MILL RD', false], [{ name: 'Mill Road' }, 'OLD MILL RD', false], [{ name: 'Union Street' }, 'UNION PACIFIC RR', false]]) assert.equal(U.fits(ns(0, names), text), fit, text);
assert.equal(U.match(b('US 60', 'ELM ST', { clear: ['Oak Street'] }), [ns(0, { name: 'Oak Street' }), ew(0, up({ name: 'Elm Street' }))]).v, 'none');      // the list says there is more room there
// ---- the wrong way round: certain only for two ordinary roads alone ----
const swap = [ns(0, { ref: 'US 167' }, 'motorway'), ew(3, up({ ref: 'US 165 Bus' }))]; m = is(b('US 165', 'US0167'), swap, 'sure', /wrong way round/); assert.deepEqual(m.names, ['US 167']); assert.equal(m.fits, false);
is(b('US 165', 'US0167'), [...swap, ns(30, { name: 'Oak Street' })], 'doubt', /swapped/); is(b('RMP SR 20 TO SR 1', 'SR 1'), [ns(0, { ref: 'SR 1' }), ew(0, up({ ref: 'SR 20' }), 'motorway_link')], 'doubt'); is(b('US 40 UNDER US 41', 'US 40'), [ns(0, { ref: 'US 40' }), ew(0, up({ ref: 'US 41' })), ew(20, up({ ref: 'US 40' }), 'motorway_link')], 'doubt');

// ---- the list's part: by row, and only s and d ----
const row = (la, ln, cm, u, o) => [la.toString(36), ln.toString(36), cm, 20, u, o].join('|'), d = { maxCm: 460, text: [row(4000000, -9000000, 400, 'ELM ST', 'IH 10'), row(100, -9000000, 400, 'OAK ST', 'IH 10'), row(100, -9000000, 400, 'ASH ST', 'IH 10')].join('~') }, R = U.listed(d);
const kept = new Map([[U.key(R[0]), U.entry(R[0], { v: 'sure', fits: true, off: 5 })], [U.key(R[1]), U.entry(R[1], { v: 'sure', fits: true, off: 50, lat: 40.0015, lng: -90, brg: 0, names: ['Oak Street'], id: 1, why: 'x' })], [U.key(R[2]), U.entry(R[2], { v: 'doubt', fits: false, off: 5, lat: 40.002, lng: -90, brg: 90, names: ['Map|Road'], id: 1, why: 'x' })]]);
d.underMap = U.overlay(d, kept); const list = L.open(d).list; assert.equal(list[0].map, undefined); assert.ok(list[1].map.sure && Math.abs(list[1].map.lat - 40.0015) < 1e-9 && list[1].map.names === null); assert.equal(list[1].lat, 40.001, 'the row stays where its list has it'); assert.deepEqual([list[2].map.sure, list[2].map.names], [false, ['Map Road']]);

// ---- on a route ----
const n36 = x => Math.round(x * 1e5).toString(36), one = (under, over, map) => L.open({ maxCm: 460, text: [n36(O[0]), n36(O[1]), 400, 20, under, over].join('|'), underMap: map }), east = (m2, v = '', names = '') => ['0', '0', n36(m2 / KX), 0, names, v].join('|').replace(/\|+$/, '');
const go = (db, x, names, bridge) => { const line = T.measure([at(x, -400), at(x, 0), at(x, 400)]), r = L.check(db, line, [{ from: 0, to: line.length, names, bridge: !!bridge }], 419); return r.under.length ? 'avoid' : r.unsure.length ? 'warn' : r.over.length ? 'top' : 'silent'; };
assert.equal(go(one('ELM ST', 'IH 10', ''), 0, ['Oak Street']), 'warn'); assert.equal(go(one('ELM ST', 'IH 10', east(0, '', 'Oak Street')), 0, ['Oak Street']), 'avoid', 'the map knows the road by its other name');
assert.equal(go(one('ELM ST', 'IH 10', east(0, 'd', 'Oak Street')), 0, ['Oak Street']), 'warn', 'a doubtful one only warns'); assert.equal(go(one('US 165', 'US0167', ''), 0, ['US 167']), 'top'); assert.equal(go(one('US 165', 'US0167', east(0, 'd', 'US 167')), 0, ['US 167']), 'warn'); assert.equal(go(one('US 165', 'US0167', east(0, '', 'US 167')), 0, ['US 167']), 'avoid');
assert.equal(go(one('ELM ST', 'IH 10', east(80)), 0, ['Elm Street']), 'avoid', 'a place elsewhere on the map never quiets the list'); assert.equal(go(one('ELM ST', 'IH 10', east(80, 'd')), 0, ['Elm Street']), 'avoid');
assert.equal(go(one('FRONTAGE RD', 'ELM ST', east(0, '', 'I 10')), 0, ['I 10']), go(one('FRONTAGE RD', 'ELM ST', ''), 0, ['I 10']), 'the map adds nothing to the interstate beside a frontage road'); assert.notEqual(go(one('ELM ST', 'IH 10', east(0, '', 'Oak Street')), 0, ['Oak Street'], true), 'avoid', 'on a bridge itself');

// ---- the kept file and the app's list ----
// the 2026 federal file has the bridge 1.2 km away: what the map shows at the old place may only warn
{ const row = (id, la) => ({ STATE_CODE_001: '18', STRUCTURE_NUMBER_008: id + ' ', LATDD: la, LONGDD: -87.5 }), at = U.elsewhere([row('1', 38), row('2', 38.1), row('3', 38.2)], [{ s: 18, id: '1', la: 38.011, ln: -87.5, len: 100 }, { s: 18, id: '2', la: 38.1012, ln: -87.5, len: 100 }, { s: 18, id: '3', la: 38.2, ln: 87.5, len: 100 }]);
  assert.deepEqual([...at], ['38.00000,-87.50000']); assert.equal(U.unsure({ v: 'sure' }).v, 'doubt'); assert.equal(U.unsure({ v: 'none' }).v, 'none'); }
const own = require('../assets/web/lowbridges-data.js'), all = U.read(), rows = new Map(U.listed(own).map(x => [U.key(x), x])); assert.ok(all.size > 3500);
for (const [k, e] of all) { const q = rows.get(k); if (!q || e[1] === 'n' || e[1] === 'k') continue; assert.ok(Math.hypot((e[2] - q.lat) * KY, (e[3] - q.lng) * 111320 * Math.cos(q.lat * Math.PI / 180)) <= 121, k); if (e[1] === 's' && e[5] && !/wrong way/.test(e[7])) assert.ok(!(L.FRONT.test(k.split('|')[2]) && e[5].some(x => /^I \d+$/.test(x))), k + ': frontage road on the interstate'); }
assert.equal(own.underMap, U.overlay(own), 'built from tools/under-map.json');
console.log('under-map ok');
