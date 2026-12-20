// Your trip template (0.0.639, owner: "a way for the user to make a default trip template … convert [Settings → Trip
// defaults] to a template walkthrough … they won't put a route in but they can configure most things without it").
// Settings opens the trip planner's own steps in template mode; saving writes S.tripDefaults, which new trips start
// from. The page itself is checked in trip-template-ui.test.js; this checks the parts that run without a browser.
const assert = require('assert/strict'), fs = require('fs');
const P = require('../assets/web/tripprefs.js'), Arr = require('../assets/web/arrivals.js'), Pricing = require('../assets/web/pricing.js');
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8'), nav = fs.readFileSync('assets/web/settingsnav.js', 'utf8');

// ---- the template is the trip planner's own steps, minus whatever needs a route ----
assert.match(ui, /TPL_STEPS=\[ST_GARAGE,ST_ROUTE,ST_PARAMS,ST_TIMING\]/, 'Garage, Route options, Parameters and Timing');
assert.match(ui, /function visibleSteps\(\)\{if\(tmpl\)return TPL_STEPS;/, 'no Advisory, Hazards, Adjustments, Stops, Compare or Departure');
assert.match(ui, /function stepHtml\(k\) \{ var h = stepHtml0\(k\); return tmpl \? tplHead\(\) \+ h : h; \}/, 'the real step markup, under a Template banner');
assert.match(ui, /if \(tmpl\) return;   \/\/ the template has no route to read or fetch/, 'Route never looks a route up');
assert.match(ui, /\(last\?'Save template':'Next'\)/, 'the last step saves the template');
assert.match(ui, /var edited=TripPrefs\.read\(S\);S\.tripDefaults=t0\.defaults;if\(save\)TripPrefs\.store\(S,t0\.id,edited\);/, 'saving writes the template (the default\'s: your defaults); Cancel keeps them');
assert.match(ui, /if\(tmpl\)\{closeTemplate\(false\);return;\}/, 'closing the template saves nothing');
// Settings → Trip defaults: the template entry, not a second form that could drift from the trip's own
['prefBuffer', 'prefMinSave', 'prefDetour', 'prefAltSave', "'prefRr'", "'prefMf'"].forEach(id => assert.ok(!nav.includes(id), 'Settings no longer has ' + id));
assert.match(nav, /\(isDef\?' id="tplEdit"':''\)\+\(later\?' disabled data-after-setup="1"':''\)\+'><span><b>'\+\(many\?[^\n]*:'Edit trip template'\)/, 'during setup the entries wait (disabled); one template reads Edit trip template');
// setup's Trip defaults shortcut removes #onboarding while Settings is open: its own flag is what says setup is running
assert.match(nav, /function inSetup\(\)\{return !!\(window\.__onboardingSettings\|\|document\.getElementById\('onboarding'\)\);\}/);
assert.match(fs.readFileSync('assets/web/onboarding.js', 'utf8'), /function configure\(group,target\)\{read\(\);window\.__onboardingSettings=true;pg\.remove\(\);/, 'onboarding.js sets the flag and removes its page');
assert.match(nav, /id="tplReset"[^\n]*>Reset '\+\(many\?'default ':''\)\+'to Gasket\\u2019s defaults/);

// ---- Reset to Gasket's defaults = what a new install starts with ----
const factory = ui.match(/S\.trip = Object\.assign\((\{[\s\S]*?\}), S\.trip \|\| \{\}\);/)[1];
const fresh = Function('return ' + factory)();
for (const k of Object.keys(P.FACTORY_TRIP)) assert.deepEqual(P.FACTORY_TRIP[k], fresh[k], 'factory ' + k + ' matches tripui.js');
for (const k of Object.keys(fresh)) assert.ok(k in P.FACTORY_TRIP || !P.TRIP_KEYS.includes(k), 'tripui.js starts ' + k + ' but Reset leaves it out');
assert.match(fs.readFileSync('assets/web/garage.js', 'utf8'), /S\.speed = Object\.assign\(\{ min: 55, max: 84, price: '' \}, S\.speed \|\| \{\}\);/);
assert.deepEqual(P.FACTORY_SPEED, { min: 55, max: 84, price: '' });
const g = P.gasket(Pricing.DEFAULTS, 'mine');
assert.equal(g.carId, 'mine', 'a reset keeps your vehicle');
assert.equal(g.trip.topUpMi20, true, 'and is not migrated again');
assert.equal(g.top.trafficEnergy, true, 'Gasket\'s top-level defaults too (traffic energy is on by default)');
assert.equal(g.top.evPriceAgeHours, 24);
const S0 = { carId: 'mine', cars: [{ id: 'mine' }], speed: { min: 60, max: 90, price: '', rule: 5 }, trafficEnergy: false, earlyDepartOn: true,
  trip: { bufferMi: 70, fillUp: true, restroomPrefer: true, arrivalDefaults: { end: { mode: 'fill' } }, from: 'Home' } };
P.apply(S0, g);
assert.equal(S0.trip.bufferMi, 40); assert.equal(S0.trip.fillUp, false); assert.equal(S0.trip.restroomPrefer, undefined); assert.equal(S0.trip.arrivalDefaults, undefined);
assert.deepEqual(S0.speed, { min: 55, max: 84, price: '' }); assert.equal(S0.trafficEnergy, true); assert.equal(S0.earlyDepartOn, undefined);
assert.equal(S0.trip.from, 'Home', 'a reset never touches the trip\'s route');

// ---- arrival choices: the template's choice for any destination that has none of its own ----
assert.ok(P.TRIP_KEYS.includes('arrivalDefaults'), 'saved with your defaults and with each trip');
assert.match(fs.readFileSync('assets/web/plannedtrip.js', 'utf8'), /'arrivalDefaults'/, 'and part of a plan\'s settings');
const stops = [{ address: 'Home' }, { address: 'Grandma' }, { address: 'Beach' }], items = Arr.list(stops);
const tpl = { arrivalDefaults: { leg: { mode: 'extra', extraMi: 30 }, end: { mode: 'fill', extraMi: 20 } } };
assert.deepEqual(items.map(it => Arr.mode(tpl, it)), ['extra', 'fill']);
assert.deepEqual(items.map(it => Arr.extraMi(tpl, it)), [30, 20]);
const own = Object.assign({ arrivals: { grandma: { mode: 'keep' } } }, tpl);
assert.equal(Arr.mode(own, items[0]), 'keep', 'a destination\'s own choice wins');
assert.equal(Arr.mode({ fullEnd: true }, items[1]), 'fill', 'no template: the old fullEnd still counts');
assert.equal(Arr.mode({ fullEnd: true, arrivalDefaults: { end: { mode: 'keep' } } }, items[1]), 'keep', 'the template is newer than fullEnd');
assert.equal(Arr.mode({ arrivalDefaults: { end: { mode: 'bogus' } } }, items[1]), 'keep', 'an unknown mode is ignored');
const settled = JSON.parse(JSON.stringify(tpl)); Arr.settle(settled, stops);
assert.deepEqual(settled.arrivals, { grandma: { mode: 'extra' }, end: { mode: 'fill' } }, 'a trip settles the template\'s choice into its own');
assert.equal(Arr.extraMi(settled, items[0]), 30, 'and its distance');
const o = Arr.opts(tpl, stops, [100, 300], 0.03);
assert.equal(o.lastFull, true, 'the plan fills up near the end'); assert.ok(o.extraAt, 'and drives 30 more around Grandma');

// ---- old Trip defaults migrate with no loss; saved trips keep their own ----
const old = { version: 1, trip: { bufferMi: 33, minSave: 2.5, maxDetourMin: 7.5, altMinSave: 4, fullEnd: true, restroomPrefer: true, restroomChains: { pilot: false },
  minFillOn: true, minFillMode: 'gal', minFillGal: 6, topUpMi20: true }, top: { speed: { min: 60, max: 80, price: '' }, trafficEnergy: false, earlyDepartMin: 15 }, carId: 'mine' };
const S1 = { carId: 'mine', cars: [{ id: 'mine' }], speed: {}, trip: {} };
P.apply(S1, old);
assert.deepEqual(P.read(S1), Object.assign({}, old, { version: P.VERSION }), 'the template starts from your old defaults exactly');
assert.equal(Arr.mode(S1.trip, items[1]), 'fill', 'and your old "fill up at the end" still counts');
S1.trip.arrivalDefaults = { leg: { mode: 'extra', extraMi: 25 } }; const mine = P.read(S1);
const saved = { version: 1, trip: { bufferMi: 77, fillUp: false }, top: {}, carId: 'mine' };
P.apply(S1, saved);
assert.equal(S1.trip.bufferMi, 77); assert.equal(S1.trip.arrivalDefaults, undefined, 'a saved trip doesn\'t pick up the template\'s arrival choices');
assert.equal(Arr.mode(S1.trip, items[0]), 'keep');
P.apply(S1, mine);
assert.deepEqual(S1.trip.arrivalDefaults, { leg: { mode: 'extra', extraMi: 25 } }, 'a new trip does');
console.log('trip-template: ok');
