// Listed low bridges (lowbridges.js): which road is beneath, and the list Gasket ships.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const L = require(path.join(web, 'lowbridges.js')), T = require(path.join(web, 'truckroute.js')), data = require(path.join(web, 'lowbridges-data.js'));
const db = L.open(data); assert.equal(db.list.length, data.count + data.acrossCount); assert.ok(data.count > 18000); assert.match(data.date, /^20\d\d-/);
assert.ok(db.list.every(b => b.lat > 13 && b.lat < 72 && b.lng < -60 && b.lng > -180 && b.cm > 0 && b.cm < 460));
const arch = db.list.find(b => b.under === 'ARCH STREET' && Math.abs(b.lat - 34.749914) < 1e-4); assert.ok(arch); assert.equal(arch.cm, 420, 'lowered by the 2026 federal file'); assert.match(L.label(arch), /SH 10 .* over ARCH STREET, listed 13 ft 9 in/);
// names
for (const [names, text, is] of [[['Geyer Springs Road'], 'GEYER SPRINGS ROAD', 1], [['AR 161'], 'SH 161', 1], [['I 30', 'US 67'], 'US 67 SB Log 10.89', 1], [['US 67'], 'SH 67', 0], [['AR 367'], 'SH 367 RR CREEK', 1], [['County Road 12'], 'CR 12 WHITE RIVER REL', 1], [['AR 12'], 'CR 12 WHITE RIVER REL', 0], [['East 2nd Avenue'], '2ND AVE', 1], [['I 40'], 'I-40', 1], [['US 412'], 'U.S. 412-SEC 1', 1], [['Main Street'], 'MAINTENANCE RD', 0], [['East 13th Street'], 'E 13 STREET', 1], [['Cathill Road'], 'CAT HILL ROAD', 1], [['East 3rd Street'], 'E 13 STREET', 0], [['Oak Street'], 'CLOAKROOM', 0], [['West Street'], 'NORTH ST', 0], [[], 'X', 0]]) assert.equal(L.named(names, text), !!is, names + ' / ' + text);
// a bridge at the middle of a 1 km road
const O = [35, -92], p = (x, y) => [O[0] + y / 110574, O[1] + x / (111320 * Math.cos(O[0] * Math.PI / 180))], road = (y, a = -500, b = 500) => T.measure([p(a, y), p(0, y), p(b, y)]);
const one = (more) => L.open({ date: '2025-01-01', maxCm: 460, text: [Math.round(O[0] * 1e5).toString(36), Math.round(O[1] * 1e5).toString(36), 380, 40, more?.u || 'ELM ST', more?.o || 'US 9'].join('|') });
const pc = (names, bridge) => [{ from: 0, to: 480, names }, { from: 480, to: 520, names, bridge }, { from: 520, to: 1000, names }], kind = (d, l, q, need = 420) => { const r = L.check(d, l, q, need); return Object.keys(r).filter(k => r[k].length).join(); };
assert.equal(kind(one(), road(0), pc(['Elm Street'])), 'under'); assert.equal(kind(one(), road(0), pc(['US 9'], true)), 'over'); assert.equal(kind(one(), road(0), pc(['Other Road'], true)), 'over');
assert.equal(kind(one(), road(0), pc(['Oak Street'])), 'unsure', 'a road with another name'); assert.equal(kind(one(), road(0), null), 'unsure', 'no road names');
assert.equal(kind(one(), road(80), pc(['Elm Street'])), 'under', 'the listed position is 80 m off'); assert.equal(kind(one(), road(90), pc(['Oak Street'])), '', 'another road 90 m away'); assert.equal(kind(one(), road(300), pc(['Elm Street'])), '');
assert.equal(kind(one(), road(0), pc(['Elm Street']), 370), '', 'high enough'); assert.equal(kind(one({ u: 'I-30 WB', o: 'I-30 EB' }), road(0), pc(['I 30'], true)), 'over');
assert.notEqual(kind(one(), road(0), [{ from: 0, to: 495, names: ['Elm Street'] }, { from: 495, to: 1000, names: ['Oak Street'] }]), 'under', 'turning off just before it');
const back = T.measure([p(-500, 0), p(900, 0), p(-500, 1)]); assert.equal(L.near(one(), back, 420)[0].passes.length, 2, 'out and back passes it twice');
// a bridge listed at exactly the height you need passes; the list's whole centimeters don't make it lower
for (let inches = 100; inches <= 180; inches++) { const at = L.open({ date: '2025-01-01', maxCm: 460, text: [Math.round(O[0] * 1e5).toString(36), Math.round(O[1] * 1e5).toString(36), Math.round(inches * 2.54), 40, 'ELM ST', 'US 9'].join('|') }); assert.equal(L.near(at, road(0), inches * 2.54).length, 0, inches + ' in'); assert.equal(L.near(at, road(0), (inches + 1) * 2.54).length, 1, inches + ' in is too low for one more'); }

// ---- bridges with low framing above their own deck: only a route that goes over one is hit (docs/LOW_FRAMING.md) ----
const own = db.list.filter(b => b.across); assert.equal(own.length, data.acrossCount); assert.ok(own.length > 2000); assert.ok(own.every((b, i) => b.id === data.count + i && b.cm >= 150 && (b.laneCm === null || b.laneCm > b.cm))); assert.ok(db.list.slice(0, data.count).every(b => !b.across));
const truss = (m = {}) => L.open({ date: '2025-01-01', maxCm: 460, text: '1|1|1|1||', across: [Math.round(O[0] * 1e5).toString(36), Math.round(O[1] * 1e5).toString(36), m.cm || 380, m.lane || '', m.len || 40, m.flag || '', m.u || 'SNAKE RIVER', m.o || 'MILL ROAD'].join('|') });
const hit = (d, l, q, need = 420) => { const r = L.check(d, l, q, need); assert.equal(r.over.length, 0); return r.under.length ? 'across' : r.unsure.length ? r.unsure[0].likely ? 'likely' : 'unsure' : ''; };
const mill = pc(['Mill Road'], true), oneWay = mill.map(x => ({ ...x, oneWay: true }));
assert.equal(hit(truss(), road(0), mill), 'across'); assert.equal(hit(truss(), road(-12), mill), 'across', 'the listed position is a little off');
// beneath it, or past it
assert.equal(hit(truss({ u: 'ELM ST' }), road(0), pc(['Elm Street'])), '', 'the road beneath'); assert.equal(hit(truss({ u: 'ELM ST' }), road(0), pc(['Elm Street'], true)), '', 'the road beneath, itself on a bridge there'); assert.equal(hit(truss({ len: 200 }), road(0), pc(['Shore Road'])), '', 'a road beneath a long bridge that the list doesn’t name'); assert.equal(hit(truss(), road(3), pc(['Shore Road'])), 'unsure', 'a short one over water has no room for a road beneath'); assert.equal(hit(truss({ u: 'WALLOOMSAC RIVER', o: 'C3008' }), road(3), pc(['River Road'], true)), 'across', 'River Road isn’t the river'); assert.equal(hit(truss(), road(90), pc(['Oak Street'], true)), '');
// another bridge alongside
assert.equal(hit(truss(), road(25), pc(['US 50'], true)), 'unsure', 'a new bridge beside it'); assert.equal(hit(truss({ o: 'OLD US 50' }), road(12), pc(['US 50'], true)), 'likely', 'the old road isn’t the new one, but this is close'); assert.equal(hit(truss({ o: 'OLD US 50' }), road(20), pc(['US 50'], true)), 'unsure'); assert.equal(hit(truss({ o: 'OLD US 50' }), road(3), pc(['Old US 50'], true)), 'across');
assert.equal(hit(truss(), road(25), oneWay), 'unsure', 'the other half of a divided road'); assert.equal(hit(truss(), road(5), oneWay), 'across'); assert.equal(hit(truss({ o: 'I-84 RAMP 202' }), road(3), [{ from: 0, to: 300, names: ['I 84'] }, { from: 300, to: 700, names: ['I 84'], bridge: true }, { from: 700, to: 1000, names: ['I 84'] }]), 'unsure', 'the highway isn’t its ramp');
// names that differ, as they often do on small roads: right on the point and as long as listed
assert.equal(hit(truss({ o: 'T-376 CTY BR. 20' }), road(3), mill), 'across'); assert.equal(hit(truss({ o: 'T-376 CTY BR. 20' }), road(12), mill), 'likely'); assert.equal(hit(truss({ o: 'T-376', len: 300 }), road(3), mill), 'unsure', 'not as long as listed');
assert.equal(hit(truss({ o: 'FREEPORT' }), road(3), pc(['Freeport Bridge'], true)), 'across');
// the map marks no bridge, or the roads weren't read
assert.equal(hit(truss(), road(3), pc(['Mill Road'])), 'likely'); assert.equal(hit(truss(), road(0), null), 'unsure');
// a listing in doubt, and a lane that is high enough though the edges aren't
assert.equal(hit(truss({ flag: '?' }), road(0), mill), 'unsure'); assert.equal(hit(truss({ lane: 420 }), road(0), mill), 'likely'); assert.equal(hit(truss({ lane: 420, flag: '-' }), road(0), mill), 'unsure', 'not its own framing'); assert.equal(hit(truss({ lane: 419, flag: '-' }), road(0), mill), 'across'); assert.equal(hit(truss({ lane: 419 }), road(0), mill), 'across');
// what is left out of the next question is on the deck, wherever along it the listed point is
{ const r = L.check(truss({ len: 200 }), road(0, -420, 580), [{ from: 0, to: 410, names: ['Mill Road'] }, { from: 410, to: 500, names: ['Mill Road'], bridge: true }, { from: 500, to: 610, names: ['Mill Road'], bridge: true }, { from: 610, to: 1000, names: ['Mill Road'] }], 420); assert.equal(r.under[0].d, 510); }
// exactly high enough passes
for (let inches = 100; inches <= 180; inches++) { const at = truss({ cm: Math.round(inches * 2.54) }); assert.equal(hit(at, road(0), mill, inches * 2.54), '', inches + ' in'); assert.equal(hit(at, road(0), mill, (inches + 1) * 2.54), 'across', inches + ' in'); }
// words
const [one1] = truss({ lane: 400 }).list.slice(1); assert.equal(L.label(one1), 'MILL ROAD bridge over SNAKE RIVER, which you drive across, listed 12 ft 5 in above its deck at the lowest point, 13 ft 1 in in the best lane');
assert.equal(L.meets([one1]), 'drives across a bridge with low framing'); assert.equal(L.meets([one1, one1]), 'drives across 2 bridges with low framing'); assert.equal(L.meets([arch]), 'goes under a low bridge'); assert.equal(L.meets([arch, arch]), 'goes under 2 low bridges'); assert.equal(L.meets([arch, one1]), 'goes under or across 2 low bridges');
// which rows of the inventory are used (tools/gen-low-bridges.js)
const { framing } = require('../tools/gen-low-bridges.js'), row = m => framing({ LATDD: 40, LONGDD: -80, STRUCTURE_TYPE_043B: '10', MIN_VERT_CLR_010: 99.99, VERT_CLR_OVER_MT_053: 3.5, ...m });
assert.deepEqual(row({}), { cm: 350, lane: null, doubt: false, other: false }); assert.deepEqual(row({ MIN_VERT_CLR_010: 4.5 }), { cm: 350, lane: 450, doubt: false, other: false }); assert.deepEqual(row({ MIN_VERT_CLR_010: 4.5, STRUCTURE_TYPE_043B: '02' }), { cm: 350, lane: 450, doubt: false, other: true }); assert.deepEqual(row({ MIN_VERT_CLR_010: 3.5, STRUCTURE_TYPE_043B: '02' }), { cm: 350, lane: null, doubt: false, other: false }); assert.equal(row({ STRUCTURE_TYPE_043B: '02' }).doubt, true);
for (const m of [{ VERT_CLR_OVER_MT_053: 0 }, { VERT_CLR_OVER_MT_053: 99.99 }, { VERT_CLR_OVER_MT_053: 4.6 }, { VERT_CLR_OVER_MT_053: 0.3 }, { STRUCTURE_TYPE_043B: '19' }, { LATDD: 0 }]) assert.ok(row(m).drop, JSON.stringify(m));
console.log('low-bridges: ok');
