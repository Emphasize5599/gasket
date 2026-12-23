// Listed low bridges (lowbridges.js): which road is beneath, and the list Gasket ships.
const assert = require('assert'), path = require('path'), web = path.join(__dirname, '../assets/web');
const L = require(path.join(web, 'lowbridges.js')), T = require(path.join(web, 'truckroute.js')), data = require(path.join(web, 'lowbridges-data.js'));
const db = L.open(data); assert.equal(db.list.length, data.count); assert.ok(data.count > 18000); assert.match(data.date, /^20\d\d-/);
assert.ok(db.list.every(b => b.lat > 13 && b.lat < 72 && b.lng < -60 && b.lng > -180 && b.cm > 0 && b.cm < 460));
const arch = db.list.find(b => b.under === 'ARCH STREET' && Math.abs(b.lat - 34.749914) < 1e-4); assert.ok(arch); assert.equal(arch.cm, 426); assert.match(L.label(arch), /SH 10 .* over ARCH STREET, listed 13 ft 11 in/);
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
console.log('low-bridges: ok');
