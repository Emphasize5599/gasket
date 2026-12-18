// Per-trip preferences (owner after 0.0.626): a saved trip keeps its own settings, editing it never changes your
// defaults or another trip, a new trip starts from your defaults, and a shared trip carries its preferences.
const assert = require('assert'), fs = require('fs');
const P = require('../assets/web/tripprefs.js');

// ---- what's covered: everything Parameters writes, and the restroom / arrival / tank / speed / timing choices ----
for (const k of ['bufferMi', 'bufferFloor', 'minSave', 'maxDetourMin', 'fillUp', 'topUpMi', 'tankPrice', 'altCompare', 'altMinSave', 'avoid', 'costAvoidTolls',
  'restroomPrefer', 'restroomChains', 'restroomNear', 'restroomNearMi', 'arrive', 'fullLegs', 'fullEnd', 'evChargers', 'evNetworksOff', 'trafficPreset', 'restRoutes', 'priceReroute'])
  assert.ok(P.TRIP_KEYS.includes(k), k);
for (const k of ['speed', 'earlyDepartOn', 'earlyDepartMin', 'trafficEnergy', 'limitLookup', 'evPriceAgeHours', 'restSources', 'restDetourMin', 'hourlyHazardApproval'])
  assert.ok(P.TOP_KEYS.includes(k), k);
// every trip setting collectSafe() (Parameters / Route / Timing) writes is either a preference or the trip's own route/time
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8');
const collect = ui.slice(ui.indexOf('  function collectSafe() {'), ui.indexOf('  function collect() {'));
const written = [...new Set((collect.match(/\bt\.[a-zA-Z]+ ?=[^=]/g) || []).map(x => x.replace(/^t\.|\s?=.$/g, '')))];
const tripOwn = ['backAt', 'backAuto', 'depart', 'from', 'link', 'returnTrip', 'src', 'to', 'via'];
written.forEach(k => assert.ok(P.TRIP_KEYS.includes(k) || tripOwn.includes(k), 'Parameters writes ' + k + ' but it is neither saved with the trip nor the route'));
assert.ok(written.length >= 15, 'collectSafe parsed: ' + written.join(','));

// ---- read / apply ----
const cars = [{ id: 'me' }, { id: 'mom' }];
const S = { cars, carId: 'me', speed: { rule: 5 }, earlyDepartOn: true, trip: { bufferMi: 40, minSave: 1, restroomPrefer: false, from: 'Home', avoid: { tolls: false } } };
const mine = P.read(S);
assert.deepEqual(mine.trip, { bufferMi: 40, minSave: 1, restroomPrefer: false, avoid: { tolls: false } }, 'the route (from) is not a preference');
assert.deepEqual(mine.top, { speed: { rule: 5 }, earlyDepartOn: true }); assert.equal(mine.carId, 'me');
mine.trip.avoid.tolls = true; assert.equal(S.trip.avoid.tolls, false, 'a snapshot is a copy');
mine.trip.avoid.tolls = false;
const moms = { version: 1, trip: { bufferMi: 80, restroomPrefer: true, restroomChains: { pilot: false } }, top: { speed: { rule: 0 } }, carId: 'mom' };
P.apply(S, moms);
assert.equal(S.trip.bufferMi, 80); assert.equal(S.trip.minSave, undefined, 'an unset key in the trip is unset here too');
assert.equal(S.trip.from, 'Home', 'the route is left alone'); assert.equal(S.earlyDepartOn, undefined); assert.equal(S.carId, 'mom', 'the trip\'s car');
P.apply(S, { version: 1, trip: {}, top: {}, carId: 'gone' }); assert.equal(S.carId, 'mom', 'a car no longer in the garage isn\'t picked');
P.apply(S, mine); assert.deepEqual(P.read(S), Object.assign({}, mine), 'back to mine exactly');
P.apply(S, { trip: { bufferMi: 99 } }, true); assert.equal(S.trip.minSave, 1, 'partial keeps the rest'); assert.equal(S.trip.bufferMi, 99);

// ---- sharing: no tank price, no car; a file can't set unknown keys ----
const sh = P.share({ version: 1, trip: { bufferMi: 50, tankPrice: '3.10' }, top: { trafficEnergy: true }, carId: 'me' });
assert.deepEqual(sh, { version: 1, trip: { bufferMi: 50 }, top: { trafficEnergy: true } });
assert.deepEqual(P.fromShared({ trip: { bufferMi: 50, tankPrice: '9', apiKey: 'x', hereKey: 'y' }, top: { hereKey: 'z', earlyDepartMin: 30 } }), { version: 1, trip: { bufferMi: 50 }, top: { earlyDepartMin: 30 } });
assert.equal(P.fromShared('nonsense'), null);

// ---- the flow, with tripui's own functions: defaults held on entry, trips restore theirs, close puts defaults back ----
const grab = name => { const i = ui.indexOf('  function ' + name + '('); assert.ok(i > 0, name); return ui.slice(i, ui.indexOf('\n', i)); };
const win = { TripPrefs: P };
const make = new Function('window', 'S', 'TripPrefs', [grab('holdDefaults'), grab('releaseDefaults'), grab('savedPrefs'), 'return {holdDefaults, releaseDefaults, savedPrefs};'].join('\n'));
const S2 = { cars, carId: 'me', trip: { bufferMi: 40, restroomPrefer: false }, earlyDepartOn: false };
const fn = make(win, S2, P);
// open Mom's saved trip (saved with its own preferences)
fn.holdDefaults(); P.apply(S2, fn.savedPrefs({ prefs: moms, ownerVehicle: 'mom' }));
assert.equal(S2.trip.bufferMi, 80); assert.equal(S2.carId, 'mom');
S2.trip.bufferMi = 85;                                   // edit Mom's trip
const momSaved = P.read(S2);                             // saveTrip stores this
fn.releaseDefaults();                                    // close it
assert.equal(S2.trip.bufferMi, 40, 'my defaults are untouched'); assert.equal(S2.carId, 'me'); assert.equal(S2.trip.restroomPrefer, false);
// my own old trip (saved before per-trip preferences): my defaults, with its car
fn.holdDefaults(); P.apply(S2, fn.savedPrefs({ ownerVehicle: 'me', trip: { bufferMi: 85 } }));
assert.equal(S2.trip.bufferMi, 40, 'an old trip opens with the defaults, not whatever leaked into it'); fn.releaseDefaults();
// Mom's trip again: her edited settings
fn.holdDefaults(); P.apply(S2, fn.savedPrefs({ prefs: momSaved })); assert.equal(S2.trip.bufferMi, 85); assert.equal(S2.carId, 'mom'); fn.releaseDefaults();
// a second hold while a trip is open doesn't take the trip's settings as defaults
fn.holdDefaults(); S2.trip.bufferMi = 7; fn.holdDefaults(); fn.releaseDefaults(); assert.equal(S2.trip.bufferMi, 40);

// ---- wiring ----
const app = fs.readFileSync('assets/web/app.js', 'utf8'), html = fs.readFileSync('assets/web/index.html', 'utf8');
assert.ok(html.indexOf('tripprefs.js') > 0 && html.indexOf('tripprefs.js') < html.indexOf('tripui.js'));
assert.match(ui, /speed:VehicleCompare\.clone\(S\.speed\),prefs:window\.TripPrefs\?TripPrefs\.read\(S\):null,/, 'a saved trip stores its preferences');
assert.match(ui, /compareReset\(\);savedRestBrowsing=false;savedAdjustments=false;\r?\n    holdDefaults\(\);if\(window\.TripPrefs\)\{TripPrefs\.apply\(S,savedPrefs\(v\)\)/, 'opening a saved trip restores them first');
assert.match(ui, /compareReset\(\);\r?\n    holdDefaults\(\);if\(window\.TripPrefs&&S\.tripDefaults\)TripPrefs\.apply\(S,S\.tripDefaults\);   \/\/ a new trip starts from your defaults/);
assert.match(ui, /releaseDefaults\(\);   \/\/ outside a trip: your defaults again\r?\n    document\.body\.classList\.remove\('trip-on', 'trip-full'\); A\.save\(\);/, 'closing a trip');
assert.match(ui, /function openTrip\(st\) \{\r?\n    holdDefaults\(\);/);
assert.match(ui, /prefs: window\.TripPrefs \? TripPrefs\.share\(TripPrefs\.read\(S\)\) : undefined/, 'shared trips (.gasket and text) carry them');
assert.match(ui, /prefs: window\.TripPrefs \? TripPrefs\.fromShared\(j\.prefs\) : null/);
assert.match(ui, /if \(shared\.prefs && window\.TripPrefs\) TripPrefs\.apply\(S, shared\.prefs, true\)/, 'a shared trip opens with its preferences over yours');
assert.match(app, /if \(window\.TripPrefs && window\.__tripPrefsReady && !window\.__tripPrefsHeld\) S\.tripDefaults = TripPrefs\.read\(S\);/, 'Settings → Trip defaults keeps the defaults current');
// 0.0.627 CI (vehiclecompare-ui): picking another vehicle in Compare saves only the comparison, so the trip reopened with
// the vehicle planned last and the picked vehicle's dated plan asked to be planned again. The comparison save carries
// the shown vehicle's settings, except while a batch has another car in S.
const persist = ui.slice(ui.indexOf('  function comparePersist(){'), ui.indexOf("window.addEventListener('pagehide',comparePersistNow)"));
assert.match(persist, /prefs:window\.TripPrefs&&!queueWorking&&!queueSwitching&&compareEntries\.has\(S\.carId\)\?TripPrefs\.read\(S\):null/, 'the comparison save takes the shown vehicle\'s settings');
assert.match(persist, /if\(job\.prefs\)o\.v\.prefs=job\.prefs;A\.KV\.put\('trips','trip\|'\+job\.id,o\.v\)/, 'and stores them with the trip');
console.log('trip prefs: saved with each trip, defaults untouched by trips, new trips from defaults, shared trips carry them');
