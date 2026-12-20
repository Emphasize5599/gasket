// Daytime rests (0.0.646, TODO 75): where rests go, when the windows allow them, the Timing dropdown's modes and how
// saved plans map to them. Owner: "make a new dropdown option with [daytime rests] … then add another dropdown menu option
// that has all the overnight rest and daytime rest stuff"; Hours I won't leave stays (moved under Advanced).
const assert = require('node:assert/strict'), fs = require('node:fs');
const DR = require('../assets/web/daytimerest');
globalThis.Overnight = require('../assets/web/overnight');
const WS = require('../assets/web/windowschedule');
const MIN = 60000, H = 60 * MIN, T0 = Date.UTC(2026, 11, 22, 14);   // 8 AM Central

// settings
assert.deepEqual(DR.defaults(), { on: false, every: 240, minutes: 45 });
assert.deepEqual(DR.defaults({ on: true, every: 30, minutes: 999 }), { on: true, every: 240, minutes: 45 }, 'out of range: defaults');
assert.equal(DR.validate({ on: true, every: 30, minutes: 45 }) != null, true);
assert.equal(DR.validate({ on: true, every: 180, minutes: 30 }), null);
assert.equal(DR.validate({ on: false, every: 1 }), null, 'off: nothing to check');

// modes: five choices, planningMode stays windows/overnight so every overnight path is unchanged
const modes = ['fixed', 'windows', 'daytime', 'overnight', 'both'];
for (const m of modes) { const p = DR.setMode({ enabled: false }, m); assert.equal(DR.mode(p), m, m + ' round trip'); }
assert.equal(DR.setMode({}, 'daytime').planningMode, 'windows'); assert.equal(DR.setMode({}, 'both').planningMode, 'overnight');
// saved trips and templates from before: no daytime key → the same mode as before; Hours I won't leave untouched
const old = [{ enabled: true, planningMode: 'windows', noLeave: [{ from: '22:00', to: '06:00', night: '' }] }, { enabled: true, planningMode: 'overnight', overnight: { start: '21:00' } }, { enabled: true }, { enabled: false, planningMode: 'overnight' }, null];
assert.deepEqual(old.map(DR.mode), ['windows', 'overnight', 'windows', 'fixed', 'fixed']);
const kept = DR.setMode(JSON.parse(JSON.stringify(old[0])), 'daytime');
assert.deepEqual(kept.noLeave, old[0].noLeave, 'switching modes keeps your hours');
const back = DR.setMode(DR.setMode({ enabled: true, daytime: { on: true, every: 180, minutes: 30 } }, 'windows'), 'daytime');
assert.deepEqual(back.daytime, { on: true, every: 180, minutes: 30 }, 'turning daytime rests off and on keeps your lengths');

// where rests go: after every 4 h of driving, none in the last 30 min of a leg
assert.deepEqual(DR.points(239, {}), []); assert.deepEqual(DR.points(269, {}), []); assert.deepEqual(DR.points(271, {}), [240]);
assert.deepEqual(DR.points(600, { every: 180 }), [180, 360, 540]);
const drive = m => ({ kind: 'drive', minutes: m });
let parts = DR.insert([drive(200), { kind: 'fuel', minutes: 15 }, drive(400)], T0, { on: true }, Infinity);
assert.deepEqual(parts.map(p => p.kind + ':' + Math.round(p.minutes)), ['drive:200', 'fuel:15', 'drive:40', 'rest:45', 'drive:240', 'rest:45', 'drive:120'], 'a fuel stop is not a rest; rests by driving time');
assert.equal(parts.filter(p => p.daytime).length, 2);
// a rest that would miss the latest arrival is left out (the rests are optional), and counted
const tight = T0 + (600 + 15 + 45) * MIN;   // room for one rest only
parts = DR.insert([drive(200), { kind: 'fuel', minutes: 15 }, drive(400)], T0, { on: true }, tight);
assert.equal(parts.filter(p => p.daytime).length, 1); assert.equal(parts.dropped, 1);
assert.ok(T0 + parts.reduce((n, p) => n + p.minutes, 0) * MIN <= tight, 'arrives by the latest arrival');

// when each rest can be reached from your windows (the arrival-time uncertainty shown on Stops)
let w = DR.windowsFor(600, 0, { start: T0, end: T0 + 2 * H }, { start: 0, end: T0 + 12 * H }, { on: true });
assert.equal(w.length, 2);
assert.equal(w[0].earliest, T0 + 240 * MIN, 'leave at the earliest, drive 4 h');
// latest = the sooner of: leave at the latest and drive there; or still reach the destination (12 h) after this rest,
// the 6 h of driving left and the rest after it
assert.equal(w[0].latest, Math.min(T0 + 2 * H + 240 * MIN, T0 + 12 * H - (45 + 360 + 45) * MIN), 'first rest: the arrival bound');
assert.equal(w[1].earliest, T0 + (480 + 45) * MIN);
assert.equal(w[1].latest, Math.min(T0 + 2 * H + (480 + 45) * MIN, T0 + 12 * H - (45 + 120) * MIN), 'still reach the destination by the latest arrival');
assert.equal(DR.windowsFor(600, 0, { start: T0, end: T0 + 2 * H }, { end: T0 + 24 * H }, { on: true })[0].latest, T0 + 2 * H + 240 * MIN, 'a wide arrival window: leave at the latest, drive 4 h');
assert.ok(w.every(x => x.fits));
w = DR.windowsFor(600, 0, { start: T0, end: T0 }, { end: T0 + 600 * MIN + 30 * MIN }, { on: true });
assert.deepEqual(w.map(x => x.fits), [false, false], 'no slack: no time for a 45-minute rest');

// the window planner's rest timeline: daytime only (no nightly rules) and together with nightly rests
const leg = { zone: 'America/Chicago', point: { lat: 35, lng: -97 }, daytime: { on: true } };
parts = WS.restParts([drive(600)], T0, leg, null, Infinity, []);
assert.deepEqual(parts.map(p => p.kind), ['drive', 'rest', 'drive', 'rest', 'drive'], 'daytime rests without overnight planning');
assert.deepEqual(WS.restParts([drive(600)], T0, { zone: 'America/Chicago' }, null, Infinity, []).map(p => p.kind), ['drive'], 'no daytime rests: unchanged');
const both = WS.restParts([drive(1500)], T0, leg, Overnight.defaults({}), Infinity, []);
assert.ok(both.some(p => p.kind === 'rest' && p.daytime) && both.some(p => p.kind === 'rest' && p.night), 'overnight + daytime: both kinds');

// wiring
const wp = fs.readFileSync('assets/web/windowplanning.js', 'utf8'), ui = fs.readFileSync('assets/web/tripui.js', 'utf8'), html = fs.readFileSync('assets/web/index.html', 'utf8');
assert.match(wp, /\['fixed','Use exact times'\],\['windows','Choose within time windows'\],\['daytime','Daytime rests'\],\['overnight','Overnight rests'\],\['both','Overnight \+ daytime rests'\]/);
assert.match(wp, /<details class="disclosure-tile" id="twAdvanced"><summary>Advanced[\s\S]{0,200}id="twNoLeave"[\s\S]{0,700}id="twNlAdd">Add hours<\/button><\/div><\/details>/, 'Hours I won\u2019t leave under a collapsed Advanced tile');
assert.match(wp, /next\.noLeave=nlRead\(\)/, 'saved rules are still read and kept');
assert.match(ui, /daytime:day,deadline:arrivals\[i\]/, 'planned timeline carries daytime rests with the leg deadline');
assert.match(ui, /function daytimeTile\(\)/); assert.match(ui, /daytimeTile\(\)\+restUI\.tile\(\)/);
assert.ok(html.indexOf('daytimerest.js') > 0 && html.indexOf('daytimerest.js') < html.indexOf('windowschedule.js'), 'loaded before the schedule');
console.log('daytimerest: ok');
