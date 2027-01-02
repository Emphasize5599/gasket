// The demo vehicles (democars.js, docs/DEMO_FLEET.md): every one complete for the garage and the truck router, sets that cover
// them all, and an update that replaces only demos nobody edited.
const assert = require('node:assert/strict'), fs = require('node:fs');
globalThis.ClimateMath = require('../assets/web/climate.js').ClimateMath || require('../assets/web/climate.js');
require('../assets/web/democars.js');
const D = globalThis.DemoCars, R = require('../assets/web/rig.js'), Rig = R.Rig || R, T = require('../assets/web/tires.js'), M = T.TireMath || T;
const Def = require('../assets/web/def.js'), U = require('../assets/web/vehicleuse.js'), Use = U.VehicleUse || U, doc = fs.readFileSync('docs/DEMO_FLEET.md', 'utf8');
const cars = D.create(), by = Object.fromEntries(cars.map(c => [c.id, c]));

assert.deepEqual(D.SETS.flatMap(s => s.ids).sort(), cars.map(c => c.id).sort(), 'each demo is in exactly one set');
assert.deepEqual(D.create(D.STARTER).map(c => c.power), ['phev', 'diesel', 'ev', 'h2'], 'the walkthrough adds one of each fuel');
assert.equal(cars.find(c => c.power === 'ev').id, 'demo-tesla');
assert(!('tripDefaults' in D), 'demos carry no trip settings');

for (const c of cars) {
  const at = c.id + ': ', t = c.tires;
  assert(!c.vin, at + 'no VIN'); assert(+c.tank > 0, at + 'tank');
  assert(c.epa ? c.epaId && c.epa.city > 0 && c.epa.hwy > 0 : c.obs.city > 0 && c.obs.hwy > 0, at + 'a mileage');
  assert.deepEqual(Use.missing(c), [], at + 'nothing required is missing'); assert.deepEqual(M.missing(t), [], at + 'tires');
  assert(c.demoMpg && c.demoFeatures, at + 'says where its mileage comes from and what it is for');
  assert(doc.includes('`' + c.id + '`'), at + 'in docs/DEMO_FLEET.md');
  if (c.use === 'commercial') assert(Use.models(c.useKind, c.useType, c.make, c.year).some(m => m.value === c.model), at + 'is a vehicle NHTSA lists for that year');
  if (c.def && c.def.useMode) assert.deepEqual([c.def.useMode === 'mpg' ? 'useMpg' : 'usePct', 'tankGal', 'levelPct', 'lowPct'].filter(k => Def.valid(k, c.def[k]) == null), [], at + 'DEF');
  if (c.year < 2009) assert(!c.def, at + 'too old for DEF');
  const complete = (list, what) => { const r = Rig.of(c, list); assert.deepEqual(r.missing, [], at + what + ' has every size'); return r; };
  if (Rig.large(c)) complete([], 'on its own');
  for (const x of t.trailers || []) { const r = complete([x], x.name); assert(r.weightLb >= t.vehicleEmptyLb + x.weightLb, at + x.name + ': total weight covers both'); assert(r.lengthFt > x.geometry.lengthFt + 8, at + x.name + ': total length covers both'); }
  if (c.year && c.use === 'commercial' && Rig.hooked(c).length) assert(c.tires.vehicleEmptyLb, at + 'empty weight');
}
// the mix the router needs
const size = id => Rig.of(by[id]);
assert.deepEqual([size('demo-semi').heightIn, size('demo-semi').weightLb, size('demo-semi').lengthFt], [162, 80000, 72]);
assert(size('demo-daycab').heightIn <= 120 && size('demo-daycab').weightLb < 40000);
assert.deepEqual(cars.filter(c => Rig.of(c).hazmat).map(c => c.id), ['demo-tanker']);
assert.deepEqual(cars.filter(c => Rig.of(c).propane).map(c => c.id), ['demo-tundra', 'demo-classa', 'demo-classc']);
assert(size('demo-artic').lengthFt > 60 && size('demo-coach').lengthFt > 45);

// every towing demo gives a range, and a measured mileage comes back as it was measured
const W = require('../assets/web/towrange.js'), Tow = W.TowRange || W;
for (const c of cars) for (const x of c.tires.trailers || []) {
  const o = JSON.parse(JSON.stringify(c)); o.tires.trailers.forEach(t => { t.hooked = t.id === x.id; }); const e = c.epa || {}, rig = Rig.fuel(o);
  const p = Tow.load({ fuel: c.power, model: { city: c.obs.city || e.city, hwy: c.obs.hwy || e.hwy }, known: true, rig }); assert(p && !p.missing, c.id + ' with ' + x.name + ': ' + (p && p.missing));
  if (rig.hwyMpg) assert(Math.abs(Tow.highway(p).mid - rig.hwyMpg) < .3, x.name + ' at its measured mileage');
}

// the router trips (tools/demo-fleet-check.js runs them on a real router): each rig comes from its demo, and a wrong answer is noticed
const { question, compare, trips } = require('../tools/demo-fleet-check.js');
assert.equal(new Set(trips.map(t => t.id)).size, trips.length);
for (const t of trips) {
  assert(t.tests && t.expect.mode && [t.from, t.to].every(p => p.length === 2 && p[0] > 24 && p[0] < 50 && p[1] < -66), t.id);
  if (t.car === 'car') continue;
  const q = question(t), r = Rig.of(by[t.car]), o = q.body.costing_options.truck; assert(q.bus === (by[t.car].useKind === 'bus') && o.hazmat === r.hazmat, t.id);
  for (const [k, v, low] of [['height', r.heightIn * .0254, .015], ['length', r.lengthFt * .3048, .015], ['weight', r.weightLb * .00045359237, .015], ['width', r.widthIn * .0254, .015]]) assert(o[k] >= v - low - 1e-9 && o[k] < v + .011, t.id + ' ' + k);   // rounded as the signs are
  assert.equal(o.axle_count, r.semi ? 5 : undefined, t.id);
}
const got = { mode: 'truck', miles: 25, toll: false, roads: ['I 87 North'], bridges: [], weight: { kind: 'none', names: [] }, near: () => 5000 }, want = { mode: 'truck', miles: [24, 27], use: ['I 87'], avoid: ['Palisades'], bridgeWarning: false, weightLimit: 'none' };
assert.deepEqual(compare(want, got), []); assert.deepEqual(compare({ mode: 'none' }, { mode: 'none' }), []);
for (const change of [{ mode: 'bus' }, { mode: 'none' }, { miles: 28 }, { roads: ['I 95'] }, { roads: ['I 87', 'Palisades Parkway'] }, { bridges: ['X'] }, { weight: { kind: 'over', names: ['X'] } }]) assert.equal(compare(want, Object.assign({}, got, change)).length, 1, JSON.stringify(change));

// ---------- updating ----------
const old = () => JSON.parse(fs.readFileSync('tests/fixtures/demo-set-2.json', 'utf8'));   // as 0.0.673 saved them, after looking at each one
{
  const list = [{ id: 'mine', year: 2020, name: 'My car' }].concat(old()), mine = JSON.stringify(list[0]);
  list[2].recalls = { list: [1] }; list[2].planningPriority = 'time'; list[1].demoFuel = { mode: 'gauge', n16: 9 };
  assert.deepEqual(D.upgrade(list), D.STARTER);
  assert.equal(JSON.stringify(list[0]), mine); assert.deepEqual(list.map(c => c.id), ['mine'].concat(D.STARTER), 'same order');
  assert.equal(list[2].tires.trailers[0].weightLb, 29000); assert.deepEqual(list[2].recalls, { list: [1] }); assert.equal(list[2].planningPriority, 'time', 'its own trip choices stay');
  assert.equal(list[1].demoFuel.n16, 9); assert(list.slice(1).every(c => c.demoSet === D.VERSION && !('demoMaxDetourMin' in c)));
  assert.deepEqual(D.upgrade(list), [], 'only once');
}
const edits = { tank: c => { if (c.power === 'ev') c.plug = 'CCS'; else c.tank = 50; }, mileage: c => { c.obs = { city: 11, hwy: 16 }; }, nickname: c => { c.nick = 'Mine'; }, log: c => { c.entries.push({ id: 'e1', date: '2026-11-01', mpg: 40, kind: 'hwy' }); },
  tread: c => { c.tires.tread.miles = 1; }, corner: c => { c.tires.corners = Object.assign({}, c.tires.corners, { lf: { depth: 4, dot: '1122' } }); }, spare: c => { c.tires.spare = { kind: 'full' }; }, height: c => { c.tires.vehicleHeightIn = 70; },
  paint: c => { c.paint = { rgb: '#000000' }; }, climate: c => { c.climate.presets[0].fan = 99; }, 'removed preset': c => { c.climate.presets.pop(); }, VIN: c => { c.vin = 'x'; }, trailer: c => { c.tires.trailers = [{ id: 'mine', name: 'Mine', hooked: true, axles: 1, per: 2 }]; }, feature: c => { c.info.features = []; } };
for (const [what, change] of Object.entries(edits)) for (let i = 0; i < 4; i++) {
  const list = old(); change(list[i]); const kept = JSON.stringify(list[i]);
  assert.deepEqual(D.upgrade(list), D.STARTER.filter(id => id !== list[i].id), list[i].id + ' with an edited ' + what + ' is left alone');
  assert.equal(JSON.stringify(list[i]), kept);
}
{
  // 0.0.676's fifteen: all replaced when untouched, none of the new kinds of edit is lost
  const v3 = () => JSON.parse(fs.readFileSync('tests/fixtures/demo-set-3.json', 'utf8'));
  assert.equal(D.upgrade(v3()).length, 15);
  for (const [what, change] of Object.entries({ 'broken A/C': c => { c.climate.acBroken = true; }, 'a trailer tire model': c => { (c.tires.trailers || []).length ? c.tires.trailers[0].model = 'X' : c.nick = 'x'; }, 'an axle': c => { c.tires.corners = Object.assign({}, c.tires.corners, { axles: [{ dual: true }] }); }, 'a wear grade': c => { c.tires.utqg = { tw: 500 }; } })) { const l = v3(); l.forEach(change); assert.deepEqual(D.upgrade(l), [], what); }
}

{
  // 0.0.678 to 0.0.692's fifteen, after looking at every tire page: all replaced, and edits to spares or axles count as edits
  const v4 = () => JSON.parse(fs.readFileSync('tests/fixtures/demo-set-4.json', 'utf8')), hauling = c => (c.tires.trailers || [])[0];
  { const l = v4(); assert.equal(D.upgrade(l).length, 15); assert(l.every(c => c.demoSet === D.VERSION)); assert.equal(l.find(c => c.id === 'demo-semi').tires.spare.kind, 'full'); }
  for (const [what, change] of Object.entries({ 'a spare': c => { c.tires.spare = { kind: 'compact', location: 'rear' }; }, 'which axle the spare fits': c => { c.tires.spareAxle = 'rear'; }, 'another spare': c => { c.tires.extraSparesEnabled = true; c.tires.extraSpares = ['all']; } })) { const l = v4(); l.forEach(change); assert.deepEqual(D.upgrade(l), [], what); }
  for (const [what, change] of Object.entries({ 'a trailer spare': x => { x.spareKind = 'none'; }, 'a moved axle': x => { x.axlePositions = x.axlePositions.map(v => v - .1); }, 'more trailer spares': x => { x.extraSparesEnabled = true; x.extraSpares = ['rear', 'rear']; } })) { const l = v4(), n = l.filter(hauling).length; l.filter(hauling).forEach(c => change(hauling(c))); assert.equal(D.upgrade(l).length, 15 - n, what); }
}

{
  // 0.0.693's fifteen: all replaced; what they never had, typed in by a person, counts as an edit
  const v5 = () => JSON.parse(fs.readFileSync('tests/fixtures/demo-set-5.json', 'utf8'));
  { const l = v5(); assert.equal(D.upgrade(l).length, 15); assert.equal(l.find(c => c.id === 'demo-f650').tires.spare.kind, 'full'); assert.deepEqual(D.upgrade(l), []); }
  for (const [what, change] of Object.entries({ 'driving hours rules': c => { c.hoursRules = 'none'; }, 'a heat pump': c => { c.propulsion = { heatPump: false }; }, 'a slow-charging adapter': c => { c.acAdapter = false; }, 'gears': c => { c.info.transN = 5; }, 'a weather profile': c => { c.info.hazardProfile = 'low'; } })) { const l = v5(); l.forEach(change); assert.deepEqual(D.upgrade(l), [], what); }
}

{
  // 0.0.702's fifteen: all replaced; a wheelbase or kingpin distance a person typed counts as an edit
  const v6 = () => JSON.parse(fs.readFileSync('tests/fixtures/demo-set-6.json', 'utf8'));
  { const l = v6(); assert.equal(D.upgrade(l).length, 15); assert.deepEqual(D.upgrade(l), []); const r = Rig.of(l.find(c => c.id === 'demo-semi')); assert.deepEqual([r.kpraFt, r.trailerFt, r.wheelbaseIn], [40, 53, 233]); }
  { const l = v6(); l.forEach(c => { c.tires.wheelbaseIn = 150; }); assert.deepEqual(D.upgrade(l), []); }
  { const l = v6().filter(c => (c.tires.trailers || []).length); l.forEach(c => { c.tires.trailers[0].kingpinFt = 30; }); assert.deepEqual(D.upgrade(l), []); }
}

// ---------- what a person sees in the Garage and Route ----------
const DH = require('../assets/web/drivinghours.js'), PH = globalThis.PHEV || (require('../assets/web/phev.js'), globalThis.PHEV);
for (const c of cars) for (const e of c.entries) assert(/^(city|highway|mixed)$/.test(e.kind) && e.mpg > 0 && Date.parse(e.date) < Date.parse('2026-12-29') && e.date > c.year + '', c.id + ' log');
assert.deepEqual(cars.filter(c => c.entries.length).map(c => c.id), ['demo-prime', 'demo-tesla', 'demo-mirai']);
{ const mean = (c, k) => { const l = c.entries.filter(e => e.kind === k); return Math.round(l.reduce((a, e) => a + e.mpg, 0) / l.length * 10) / 10; }, m = by['demo-mirai']; assert.deepEqual([m.obs.city, m.obs.hwy], [mean(m, 'city'), mean(m, 'highway')], 'its mileage is what its log says'); }
assert.deepEqual(by['demo-prime'].phev, PH.effective(by['demo-prime'].phevEpa, by['demo-prime'].phevUser)); assert.equal(by['demo-prime'].phev.evRangeMi, 23);
assert.deepEqual(['demo-semi', 'demo-npr', 'demo-f650', 'demo-tundra', 'demo-ram3500', 'demo-coach'].map(id => DH.rule(by[id])), ['freight', 'freight', 'none', 'none', 'ask', 'none']);
{ const d = by['demo-coach'].def, r = Def.ratio(d, by['demo-coach'].obs.hwy); assert(d.useMode === 'mpg' && Def.valid('useMpg', d.useMpg) && r > .029 && r < .031, 'about 3%, entered the other way'); }
assert(!by['demo-prime'].climate.caps.wheelHeat && !by['demo-mirai'].climate.caps.seatCool && !by['demo-tesla'].climate.caps.sunroof, 'not on these versions');
for (const c of cars.filter(c => c.info.transN)) assert(/^(auto|amt)$/.test(c.info.trans), c.id);

// ---------- spares ----------
assert.deepEqual(cars.filter(c => !['full', 'compact'].includes(c.tires.spare.kind)).map(c => [c.id, c.tires.spare.kind]), [['demo-prime', 'kit'], ['demo-tesla', 'none'], ['demo-artic', 'none']]);
for (const c of cars) { const sp = c.tires.spare; if (/full|compact/.test(sp.kind)) assert(['inside', 'under', 'rear'].includes(sp.location) && M.dotOk(sp.dot), c.id + ': where its spare is, and its date'); for (const x of c.tires.trailers || []) assert(/^(full|compact)$/.test(x.spareKind) && x.spareAxle, x.id + ' has a spare'); }
assert.deepEqual(by['demo-ram3500'].tires.trailers.map(x => (x.extraSpares || []).length), [1, 0, 0]);
// where a trailer's axles are drawn doesn't move when its page is opened
for (const c of cars) for (const x of c.tires.trailers || []) { const was = x.axlePositions.slice(), y = JSON.parse(JSON.stringify(x)), h = D.hash(D.print(c)); M.normalizeTrailer(y, c.tires.corners); was.forEach((v, i) => assert(Math.abs(v - y.axlePositions[i]) < .004, x.id)); const d = JSON.parse(JSON.stringify(c)); d.tires.trailers.forEach(z => M.normalizeTrailer(z, d.tires.corners)); assert.equal(D.hash(D.print(d)), h, c.id + ' is still untouched'); }

// ---------- tires: nothing a person sees is blank ----------
for (const c of cars) {
  const t = c.tires, all = [t].concat(t.trailers || []), each = k => t.corners && t.corners[k] || {};
  for (const u of all) { assert(u.size && u.type && u.brand && u.model, c.id + ': ' + (u.name || 'its own') + ' tires'); assert.equal(M.normSize(u.size), u.size); if (!M.heavyType(u.type) && u.type !== 'Trailer' && !/^(235\/80R17|225\/75R16)$/.test(u.size)) assert(u.utqg && u.warrantyMi, c.id + ': grades and warranty of ' + u.model); }
  for (const p of M.positions({ towMode: true, corners: t.corners, trailers: (t.trailers || []).map(x => Object.assign({}, x, { hooked: true })) }).filter(p => p.trailer)) { const e = each(p.k); assert(+e.depth > 0 && M.dotOk(e.dot), c.id + ' ' + p.name); }
  if (t.corners && t.corners.split) for (const p of M.positions(t).filter(p => !p.trailer)) assert(M.depthAt(t, p) != null && M.dotOk(each(p.k).dot), c.id + ' ' + p.name); else assert(M.dotOk(t.tread.dot), c.id);
  const all2 = M.positions(t).filter(p => !p.trailer); for (const p of all2) { const d = M.depthAt(t, p, c.info.drive), nd = each(p.k).newDepth || t.newDepth; if (d != null) assert(d <= nd, c.id + ' ' + p.name + ': not deeper than new'); }
}
const wheels = id => M.positions(by[id].tires).filter(p => !p.trailer).length;
assert.deepEqual(['demo-semi', 'demo-coach', 'demo-artic', 'demo-npr', 'demo-tundra'].map(wheels), [10, 8, 10, 6, 4]);
assert.deepEqual(M.positions(by['demo-daycab'].tires).filter(p => /^r2/.test(p.k)).map(p => M.depthAt(by['demo-daycab'].tires, p)), [4, 3, 3, 4], 'a worn drive axle');

// ---------- air conditioning: broken on one vehicle in three sets, never fitted on one, working somewhere in every set ----------
const Cl = globalThis.ClimateMath; assert.deepEqual(cars.filter(c => c.climate.acBroken).map(c => c.id), ['demo-tundra', 'demo-npr', 'demo-classc']);
assert.deepEqual(cars.filter(c => !Cl.acAvailable(c)).map(c => c.id), ['demo-tundra', 'demo-npr', 'demo-artic', 'demo-classc']);
for (const s of D.SETS) assert(s.ids.some(id => Cl.acAvailable(by[id])), s.id); for (const c of cars) assert.equal(/air condition/i.test(c.demoFeatures), !Cl.acAvailable(c), c.id + ' says so');

// ---------- photos ----------
assert.deepEqual(cars.filter(c => !D.photo(c)).map(c => c.id), ['demo-classa', 'demo-classc'], 'no honest photo: the drawing');
for (const c of cars) { const p = D.photo(c); if (p) assert(/^https:\/\/thumb\.wikimedia\.org\//.test(p.url) && !/\?/.test(p.url) && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(p.page) && p.artist && p.license, c.id); }
assert.equal(D.photo(Object.assign({}, by['demo-semi'], { model: 'M2' })), null, 'only while it is still that vehicle');

console.log('demo fleet: ' + cars.length + ' complete vehicles in ' + D.SETS.length + ' sets; only unedited older demos are updated');
