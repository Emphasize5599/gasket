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
  if (c.def && c.def.useMode) assert.deepEqual(['usePct', 'tankGal', 'levelPct', 'lowPct'].filter(k => Def.valid(k, c.def[k]) == null), [], at + 'DEF');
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
const got = { mode: 'truck', miles: 25, toll: false, roads: ['I 87 North'], bridges: [], near: () => 5000 }, want = { mode: 'truck', miles: [24, 27], use: ['I 87'], avoid: ['Palisades'], bridgeWarning: false };
assert.deepEqual(compare(want, got), []); assert.deepEqual(compare({ mode: 'none' }, { mode: 'none' }), []);
for (const change of [{ mode: 'bus' }, { mode: 'none' }, { miles: 28 }, { roads: ['I 95'] }, { roads: ['I 87', 'Palisades Parkway'] }, { bridges: ['X'] }]) assert.equal(compare(want, Object.assign({}, got, change)).length, 1, JSON.stringify(change));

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
console.log('demo fleet: ' + cars.length + ' complete vehicles in ' + D.SETS.length + ' sets; only unedited older demos are updated');
