// Several trip templates (owner: "the ability to add multiple templates. There will be a template selected by default,
// but when the user selects a planning mode, there should be a popup with a dropdown that lists their different
// templates if they have more than the default"). tripprefs.js keeps them; the default's settings stay S.tripDefaults.
const assert = require('assert/strict'), fs = require('fs');
const P = require('../assets/web/tripprefs.js');
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8');
const snap = (buffer, carId) => ({ version: P.VERSION, trip: { bufferMi: buffer }, top: {}, carId: carId || 'a' });

// ---- your one template from before becomes "My template", nothing lost ----
const S = { cars: [{ id: 'a' }, { id: 'b' }], carId: 'a', trip: { bufferMi: 33 }, tripDefaults: snap(33) };
const old = JSON.stringify(S.tripDefaults);
assert.deepEqual(P.templates(S), [{ id: 'default', name: 'My template' }]);
assert.equal(S.tripTemplateId, 'default'); assert.equal(JSON.stringify(S.tripDefaults), old, 'your defaults are the default template, untouched');
assert.equal(P.prefsOf(S, 'default'), S.tripDefaults, 'the default\'s settings are S.tripDefaults itself');
const bare = { trip: { bufferMi: 12 }, carId: 'a' }; P.templates(bare);
assert.equal(bare.tripDefaults.trip.bufferMi, 12, 'no defaults yet: made from S');

// ---- add, rename, store ----
const road = P.add(S, '  Road   trip  ');
assert.equal(P.template(S, road).name, 'Road trip', 'names are tidied');
assert.deepEqual(P.prefsOf(S, road), S.tripDefaults, 'a new template starts as a copy of the default');
assert.notEqual(P.prefsOf(S, road), S.tripDefaults, '(a copy, not the same object)');
assert.ok(P.store(S, road, snap(90, 'b')));
assert.equal(P.prefsOf(S, road).trip.bufferMi, 90); assert.equal(S.tripDefaults.trip.bufferMi, 33, 'storing another template leaves your defaults');
assert.ok(P.store(S, 'default', snap(44)));
assert.equal(S.tripDefaults.trip.bufferMi, 44, 'the default\'s settings go to S.tripDefaults');
assert.equal(P.template(S, 'default').prefs, undefined);
assert.equal(P.add(S, ''), S.tripTemplates[2].id); assert.equal(S.tripTemplates[2].name, 'Template 3', 'an empty name gets one');
assert.ok(P.rename(S, road, 'Long haul')); assert.equal(P.template(S, road).name, 'Long haul');
assert.equal(P.rename(S, road, '   '), false, 'a blank name is refused');
assert.equal(P.template(S, P.add(S, 'x'.repeat(80))).name.length, P.NAME_MAX);
assert.equal(P.prefsOf(S, 'nope'), S.tripDefaults, 'an unknown template: your default');

// ---- the default can change; it always exists ----
assert.ok(P.setDefault(S, road));
assert.equal(S.tripTemplateId, road); assert.equal(S.tripDefaults.trip.bufferMi, 90, 'its settings become your defaults');
assert.equal(P.template(S, road).prefs, undefined); assert.equal(P.prefsOf(S, 'default').trip.bufferMi, 44, 'the old default keeps its own');
assert.equal(P.setDefault(S, road), false);
assert.equal(P.remove(S, road), false, 'the default can\'t be deleted');
assert.ok(P.remove(S, 'default')); assert.equal(P.template(S, 'default'), null);
const ids = S.tripTemplates.map(t => t.id); ids.filter(id => id !== road).forEach(id => assert.ok(P.remove(S, id)));
assert.deepEqual(S.tripTemplates.map(t => t.id), [road], 'down to the default');
// a damaged list repairs itself
const D = { trip: {}, carId: 'a', tripDefaults: snap(40), tripTemplates: [null, { id: 'k', name: 5 }], tripTemplateId: 'gone' };
assert.deepEqual(P.templates(D).map(t => [t.id, t.name]), [['k', '5']]); assert.equal(D.tripTemplateId, 'k');

// ---- applying a template to a new trip is TripPrefs.apply: its car when it's still in the garage ----
const T = { cars: [{ id: 'a' }, { id: 'b' }], carId: 'a', trip: {} };
P.apply(T, snap(90, 'b')); assert.equal(T.carId, 'b'); assert.equal(T.trip.bufferMi, 90);
P.apply(T, snap(50, 'sold')); assert.equal(T.carId, 'b', 'a car no longer in the garage isn\'t picked');

// ---- the trip planner: the planning mode asks which template only when you have more than one ----
assert.match(ui, /var l=TripPrefs\.templates\(S\);if\(l\.length<2\)return Promise\.resolve\(S\.tripTemplateId\);/, 'one template: no popup');
assert.match(ui, /var start=function\(mode\)\{if\(jobBlocks\(\)\)return;pickTemplate\(\)\.then\(function\(id\)\{if\(id==null\|\|jobBlocks\(\)\)return;closePicker\(\);newTrip\(null,mode,id\);\}\);\};/, 'Basic and Advanced both ask; Cancel starts nothing');
assert.match(ui, /function newTrip\(link,mode,templateId\)/);
assert.match(ui, /TripPrefs\.apply\(S,TripPrefs\.prefsFor\(S,templateId\)\);/, 'a picked template goes into the new trip');
assert.match(ui, /TripPrefs\.apply\(S,TripPrefs\.prefsFor\(S,tp\.id\)\);/, 'the template editor opens the template you picked');
// ---- a template changes only when you change it; which vehicle a trip starts with ----
{
  const cars = [{ id: 'a' }, { id: 'b' }, { id: 'c' }], one = { cars, carId: 'b', trip: {}, tripDefaults: snap(40) }; one.tripDefaults.carId = 'a'; P.upgrade(one);
  assert.equal(P.prefsFor(one, 'default').carId, 'b', 'never saved, as far as anyone can tell: the vehicle picked last'); assert.equal(one.tripDefaults.carId, 'a', 'and nothing is written');
  P.prefsFor(one).trip.bufferMi = 1; assert.equal(one.tripDefaults.trip.bufferMi, 40, 'a copy');
  const x = P.add(one, 'X'); assert.equal(P.prefsOf(one, x).carId, 'b', 'a new one takes the vehicle you have now'); one.carId = 'c'; assert.equal(P.prefsFor(one, x).carId, 'b'); assert.equal(P.prefsFor(one, 'gone').carId, 'c');
  P.setDefault(one, x); assert.deepEqual([P.prefsFor(one, x).carId, P.prefsFor(one, 'default').carId], ['b', 'c'], 'each keeps its own from then on');
  P.reset(one, {}); one.carId = 'a'; assert.equal(P.prefsFor(one, x).carId, 'a', 'reset: the vehicle picked last');
  P.store(one, x, Object.assign(snap(50), { carId: 'b' })); assert.equal(P.prefsFor(one, x).carId, 'b', 'saved: its own'); P.upgrade(one); assert.equal(P.own(one, P.template(one, x)), true);
  const two = { cars, carId: 'c', trip: {}, tripDefaults: Object.assign(snap(40), { carId: 'a' }), tripTemplates: [{ id: 'default', name: 'Mine' }, { id: 'r', name: 'R', prefs: snap(90) }], tripTemplateId: 'default' }, was = JSON.stringify([two.tripDefaults, two.tripTemplates[1]]);
  P.upgrade(two); assert.equal(P.prefsFor(two, 'default').carId, 'a', 'several from before: the default keeps its vehicle'); assert.equal(JSON.stringify([two.tripDefaults, two.tripTemplates[1]]), was, 'settings untouched by the update');
  // Settings' switches: only the key you changed; saving Settings as it is changes nothing
  const st = { cars, carId: 'a', trip: { bufferMi: 7 }, tripDefaults: snap(40) }; P.settingsOpened(st); Object.assign(st, { limitLookup: true, earlyDepartMin: 20, evPriceAgeHours: 24, earlyDepartOn: false }); const b = JSON.stringify(st.tripDefaults); assert.deepEqual(P.settingsSaved(st), []); assert.equal(JSON.stringify(st.tripDefaults), b);
  st.limitLookup = false; st.speed = { max: 1 }; assert.deepEqual(P.settingsSaved(st), ['limitLookup']); assert.equal(st.tripDefaults.top.limitLookup, false); assert.equal(st.tripDefaults.trip.bufferMi, 40); assert.deepEqual(P.settingsSaved(st), []);
}
console.log('trip-templates: ok');
