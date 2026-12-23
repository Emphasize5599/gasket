// Per-trip preferences (owner after 0.0.626): a saved trip keeps its own settings, editing it never changes your
// defaults or another trip, a new trip starts from your defaults, and a shared trip carries its preferences.
const assert = require('assert'), fs = require('fs');
const P = require('../assets/web/tripprefs.js');

// ---- what's covered: everything Parameters writes, and the restroom / arrival / tank / speed / timing choices ----
for (const k of ['bufferMi', 'bufferFloor', 'minSave', 'maxDetourMin', 'fillUp', 'topUpMi', 'tankPrice', 'altCompare', 'altMinSave', 'avoid', 'costAvoidTolls',
  'restroomPrefer', 'restroomChains', 'restroomNear', 'restroomNearMi', 'arrive', 'fullLegs', 'fullEnd', 'evChargers', 'evNetworksOff', 'trafficPreset', 'restRoutes', 'priceReroute'])
  assert.ok(P.TRIP_KEYS.includes(k), k);
for (const k of ['speed', 'earlyDepartOn', 'earlyDepartMin', 'trafficEnergy', 'limitLookup', 'evPriceAgeHours', 'restSources', 'restDetourMin', 'hazardDecline'])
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
// The helpers run as tripui has them (route, queue state and the KV store stubbed).
const block = ui.slice(ui.indexOf('  function holdDefaults('), ui.indexOf('  // Consent is session state'));
const kv = {}, Akv = { KV: { get: (ns, k) => kv[k] ? { v: kv[k] } : null, put: (ns, k, v) => { kv[k] = JSON.parse(JSON.stringify(v)); return true; } } };
const make = new Function('window', 'S', 'TripPrefs', 'A', '$', 'var route=null,queueWorking=false,queueSwitching=false,busy=false;\n' + block +
  '\nreturn {holdDefaults, releaseDefaults, savedPrefs, keepTripPrefs, tripPrefsNow, releaseIfIdle, setRoute: r => { route = r; }, queue: q => { queueWorking = q; }, busy: b => { busy = b; }, later: () => { releaseAfterJob = true; }};');
const win = { TripPrefs: P };
const S2 = { cars, carId: 'me', trip: { bufferMi: 40, restroomPrefer: false }, earlyDepartOn: false }; S2.tripDefaults = P.read(S2);   // (tripui makes it at the first start)
let tripHidden = true; Akv.save = () => {};
const fn = make(win, S2, P, Akv, () => ({ classList: { contains: () => tripHidden } }));
const close = () => { fn.keepTripPrefs(); fn.releaseDefaults(); };   // closeTrip's order
// open Mom's saved trip (saved with its own preferences)
kv['trip|mom'] = { prefs: moms, ownerVehicle: 'mom' };
fn.holdDefaults(); fn.setRoute({ histId: 'mom' }); P.apply(S2, fn.savedPrefs(kv['trip|mom']));
assert.equal(S2.trip.bufferMi, 80); assert.equal(S2.carId, 'mom');
S2.trip.bufferMi = 85;                                   // edit Mom's trip, no new plan
close();
assert.equal(S2.trip.bufferMi, 40, 'my defaults are untouched'); assert.equal(S2.trip.restroomPrefer, false);
assert.equal(S2.carId, 'mom', 'the vehicle stays the one picked last (the Garage is only in the trip planner)');
assert.equal(kv['trip|mom'].prefs.trip.bufferMi, 85, 'closing keeps the edit with that trip, planned again or not');
// the search finishing after the close saves Mom's settings, not mine
assert.equal(fn.tripPrefsNow().trip.bufferMi, 85);
S2.carId = 'me';
// my own old trip (saved before per-trip preferences): my defaults, with its car
kv['trip|old'] = { ownerVehicle: 'me', trip: { bufferMi: 85 } };
fn.holdDefaults(); fn.setRoute({ histId: 'old' }); P.apply(S2, fn.savedPrefs(kv['trip|old']));
assert.equal(S2.trip.bufferMi, 40, 'an old trip opens with the defaults, not whatever leaked into it');
// opening Mom's trip from inside it keeps the old one's vehicle with the old one (route-memory-ui, 0.0.628 CI)
S2.carId = 'mom'; fn.keepTripPrefs(); assert.equal(kv['trip|old'].prefs.carId, 'mom');
S2.carId = 'me'; fn.keepTripPrefs(); assert.equal(kv['trip|old'].prefs.carId, 'me');
fn.setRoute({ histId: 'mom' }); P.apply(S2, fn.savedPrefs(kv['trip|mom'])); assert.equal(S2.trip.bufferMi, 85); assert.equal(S2.carId, 'mom');
close();
// a second hold while a trip is open doesn't take the trip's settings as defaults
fn.holdDefaults(); fn.setRoute({ histId: 'other' }); S2.trip.bufferMi = 7; fn.holdDefaults(); close(); assert.equal(S2.trip.bufferMi, 40);
// a trip with no route yet keeps its changes to itself: leaving it unsaved drops them (owner, 0.0.630: "Keep with the trip")
const carBefore = S2.carId; fn.holdDefaults(); fn.setRoute(null); S2.trip.bufferMi = 55; S2.carId = carBefore === 'me' ? 'mom' : 'me'; close();
assert.equal(S2.trip.bufferMi, 40, 'a blank trip\'s settings are not your defaults'); assert.equal(S2.tripDefaults.trip.bufferMi, 40);
assert.notEqual(S2.carId, carBefore, 'the car picked there is still your car (Garage rule)'); S2.carId = carBefore;
// a search left running in the background keeps the trip's settings until it ends (background-search, 0.0.629 CI)
fn.holdDefaults(); fn.setRoute({ histId: 'mom' }); S2.trip.bufferMi = 61; fn.busy(true); fn.keepTripPrefs(); fn.later();
fn.releaseIfIdle(); assert.equal(S2.trip.bufferMi, 61, 'still searching: the trip\'s settings stay');
fn.busy(false); fn.releaseIfIdle(); assert.equal(S2.trip.bufferMi, 40, 'search over, trip closed: your defaults'); assert.equal(kv['trip|mom'].prefs.trip.bufferMi, 61);
fn.holdDefaults(); S2.trip.bufferMi = 62; fn.busy(true); fn.later(); tripHidden = false; fn.busy(false); fn.releaseIfIdle();
assert.equal(S2.trip.bufferMi, 62, 'reopened before it ended: the trip keeps S'); tripHidden = true; close(); assert.equal(S2.trip.bufferMi, 40);
// mid-batch S is another car's: nothing kept
const momBefore = kv['trip|mom'].prefs.trip.bufferMi; fn.holdDefaults(); fn.setRoute({ histId: 'mom' }); S2.trip.bufferMi = 99; fn.queue(true); fn.keepTripPrefs(); fn.queue(false); assert.equal(kv['trip|mom'].prefs.trip.bufferMi, momBefore); close();

// ---- wiring ----
const app = fs.readFileSync('assets/web/app.js', 'utf8'), html = fs.readFileSync('assets/web/index.html', 'utf8');
assert.ok(html.indexOf('tripprefs.js') > 0 && html.indexOf('tripprefs.js') < html.indexOf('tripui.js'));
assert.match(ui, /speed:VehicleCompare\.clone\(S\.speed\),prefs:window\.TripPrefs\?tripPrefsNow\(\):null,/, 'a saved trip stores its preferences');
assert.match(ui, /compareReset\(\);savedRestBrowsing=false;savedAdjustments=false;\r?\n    holdDefaults\(\);if\(window\.TripPrefs\)\{TripPrefs\.apply\(S,savedPrefs\(v\)\)/, 'opening a saved trip restores them first');
assert.match(ui, /compareReset\(\);\r?\n    holdDefaults\(\);\r?\n    if\(window\.TripPrefs\)\{[^\n]*\n      TripPrefs\.apply\(S,TripPrefs\.prefsFor\(S,templateId\)\);/, 'a new trip starts from its template');
assert.match(ui, /keepTripPrefs\(\);if\(busy&&bgJob\)releaseAfterJob=true;else releaseDefaults\(\);   \/\/ outside a trip: your defaults again \(after a background search\)\r?\n    document\.body\.classList\.remove\('trip-on', 'trip-full'\); A\.save\(\);/, 'closing a trip');
assert.match(ui, /function openTrip\(st\) \{\r?\n    releaseAfterJob=false;[^\n]*\n    var resumed=window\.TripPrefs&&!window\.__tripPrefsHeld;holdDefaults\(\);\r?\n    if\(resumed&&parkedPrefs&&route&&parkedPrefs\.route===route\)TripPrefs\.apply\(S,parkedPrefs\.prefs\);/, 'Continue brings that trip\'s settings back');
assert.match(ui, /if \(busy\) return;\r?\n    keepTripPrefs\(\);\r?\n    resetAdjust\(\);/, 'opening another saved trip keeps the one you leave');
assert.match(ui, /function newTrip\(link,mode,templateId\) \{\r?\n    if \(jobBlocks\(\)\) return;\r?\n    keepTripPrefs\(\);/);
assert.match(ui, /prefs:window\.TripPrefs\?tripPrefsNow\(\):null,/);
assert.match(ui, /keepTripPrefs\(\);if\(busy&&bgJob\)releaseAfterJob=true;else releaseDefaults\(\);/, 'closing with a background search defers your defaults');
assert.match(ui, /clearScanPending\(\);busy = false; priceRefreshActive=false;progEnd\(\);releaseIfIdle\(\);/, 'and the search\'s end puts them back');
assert.match(ui, /prefs: window\.TripPrefs \? TripPrefs\.share\(TripPrefs\.read\(S\)\) : undefined/, 'shared trips (.gasket and text) carry them');
assert.match(ui, /prefs: window\.TripPrefs \? TripPrefs\.fromShared\(j\.prefs\) : null/);
assert.match(ui, /if \(shared\.prefs && window\.TripPrefs\) TripPrefs\.apply\(S, shared\.prefs, true\)/, 'a shared trip opens with its preferences over yours');
// a template changes only when you change it: nothing copies S into it but the first start (template-fixed-ui tries every way)
assert.doesNotMatch(app, /S\.tripDefaults ?= ?/); assert.equal(ui.match(/S\.tripDefaults ?=[^=]/g).length, 1); assert.match(app, /!window\.__tripPrefsHeld && !\$\('settings'\)\.classList\.contains\('hidden'\)\) TripPrefs\.settingsSaved\(S\);/, 'Settings’ own switches');
// 0.0.627 CI (vehiclecompare-ui): picking another vehicle in Compare saves only the comparison, so the trip reopened with
// the vehicle planned last and the picked vehicle's dated plan asked to be planned again. The comparison save carries
// the shown vehicle's settings, except while a batch has another car in S.
const persist = ui.slice(ui.indexOf('  function comparePersist(){'), ui.indexOf("window.addEventListener('pagehide',comparePersistNow)"));
assert.match(persist, /function comparePrefsNow\(id\)\{return !!\(window\.TripPrefs&&window\.__tripPrefsHeld&&!queueWorking&&!queueSwitching&&route&&route\.histId===id&&compareEntries\.has\(S\.carId\)\);\}/, 'the comparison save takes the shown vehicle\'s settings, read when written, only while that trip is open');
assert.match(persist, /if\(comparePrefsNow\(job\.id\)\)o\.v\.prefs=TripPrefs\.read\(S\);A\.KV\.put/, 'and stores them with the trip');
console.log('trip prefs: saved with each trip, defaults untouched by trips, new trips from defaults, shared trips carry them');
