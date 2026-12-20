// "Only stop when it's worth filling" (minfill.js, trip.js minFillMax): a minimum fill on every stop, both fill modes.
const assert = require('node:assert/strict'), fs = require('node:fs');
const T = require('../assets/web/trip.js'), M = require('../assets/web/minfill.js');

// ---- the setting ----
assert.deepEqual(M.opts({}), {}, 'off by default');
assert.deepEqual(M.opts({ minFillOn: true }), { minFill: { mode: 'gauge', value: 0.25, rulesWin: true } }, 'on: a quarter tank by default');
assert.deepEqual(M.opts({ minFillOn: true, minFillMode: 'gal', minFillGal: 8 }), { minFill: { mode: 'gal', value: 8, rulesWin: true } });
assert.deepEqual(M.opts({ minFillOn: true, minFillMode: 'pct', minFillPct: 'x' }), { minFill: { mode: 'pct', value: 50, rulesWin: true } }, 'a bad number = the default');
assert.equal(M.describe({ minFillOn: true, minFillGauge: 0.5 }), 'the tank is at 1/2 or below');
assert.equal(M.value({ minFillMode: 'pct', minFillPct: 120 }), 95, 'out of range: the nearest allowed');
assert.equal(M.value({ minFillMode: 'gal', minFillGal: '' }), 10, 'blank: the default');
assert.equal(M.describe({ minFillMode: 'gal', minFillGal: 8 }), 'at least 8 gal of the tank is empty');
assert.match(M.WARN, /severely limit/); assert.match(M.WARN, /every possible combination/);
assert.equal(T.minFillMax({ capGal: 20 }), Infinity);
assert.equal(T.minFillMax({ capGal: 20, minFill: { mode: 'gauge', value: 0.25 } }), 5);
assert.equal(T.minFillMax({ capGal: 20, minFill: { mode: 'gal', value: 8 } }), 12);
assert.equal(T.minFillMax({ capGal: 20, minFill: { mode: 'pct', value: 40 } }), 12);

// ---- the user's trip (Wichita Falls round trip, 1,155 mi, fill at every stop): Murphy at mile 5 fills 23.6 gal, then
// Valero at mile 13 adds 0.4 gal so the tank reaches Colorado Springs (mile 574) ----
const line = []; for (let i = 0; i <= 1200; i++) line.push({ lat: 35, lng: -100 + 20 * i / 1200 });
const totalMi = 1155, steps = [];
for (let k = 0; k < 20; k++) steps.push({ distanceMeters: totalMi / 20 * 1609.344, staticDuration: Math.round(totalMi / 20 / 65 * 3600) + 's' });
const mpg = 23.4, m = T.buildRoute({ distanceMeters: totalMi * 1609.344, duration: '62000s', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] }, { city: mpg, hwy: mpg, comb: mpg });
const at = (mi, price, id) => ({ id, d: mi, detourMi: 0.1, detourMin: 0.3, price });
const cands = () => [at(5, 2.64, 'murphy'), at(13, 2.76, 'valero'), at(480, 3.05, 'mid'), at(574, 2.44, 'loaf'), at(700, 2.95, 'pueblo'), at(939, 2.56, 'bucees'), at(1000, 2.85, 'vernon'), at(1151, 2.64, 'murphy2')];
const base = { model: m, capGal: 24.5, bufferGal: 10 / mpg, arriveGal: 10 / mpg, fillUp: true, stopPenalty: 0.75, timeValue: 0, stopMinutes: 8, startGal: 1.2 };
const plan = (o) => T.plan(Object.assign({ cands: cands() }, base, o));
const tiny = (p) => p.stops.find((s) => s.c.id === 'valero' && s.buyGal < 1);

let p = plan({});
assert.ok(p.ok && tiny(p), 'without the setting: the 0.4 gal top-up the user saw');
assert.ok(Math.abs(tiny(p).buyGal - 0.4) < 0.05);
assert.ok(tiny(plan({ fillUp: false })), 'Cheapest overall makes it too');

const rules = [{ mode: 'gauge', value: 0.25 }, { mode: 'gauge', value: 0.5 }, { mode: 'gal', value: 8 }, { mode: 'pct', value: 50 }];
for (const fillUp of [true, false]) for (const minFill of rules) {
  p = plan({ fillUp, minFill });
  const why = JSON.stringify({ fillUp, minFill, stops: p.stops && p.stops.map((s) => [s.c.id, +s.arriveGal.toFixed(1), +s.buyGal.toFixed(1)]) });
  assert.ok(p.ok && !p.minFillSkipped, 'a plan follows the rule: ' + why);
  assert.ok(!tiny(p), 'no 0.4 gal stop: ' + why);
  const most = T.minFillMax({ capGal: 24.5, minFill }), least = 24.5 - most;
  for (const s of p.stops) {
    assert.ok(s.arriveGal <= most + 1e-6, 'every stop arrives low enough: ' + why);
    assert.ok(s.buyGal >= least - 0.1 - 1e-6, 'and buys at least the empty space set: ' + why);
  }
}
// it still picks the cheapest combination that follows the rule (here: skip Murphy, fill at Valero from nearly empty)
p = plan({ minFill: { mode: 'gauge', value: 0.5 } });
assert.deepEqual(p.stops.map((s) => s.c.id), ['valero', 'loaf', 'bucees']);

// no plan can follow it: plan without it and say so
p = plan({ minFill: { mode: 'gauge', value: 0.05 } });
assert.ok(p.ok && p.minFillSkipped, 'falls back to an ordinary plan');
assert.ok(tiny(p), 'which is the plan without the setting');
const lite = plan({ minFill: { mode: 'gauge', value: 0.05 }, lite: true });
assert.ok(lite.ok && lite.minFillSkipped, 'lite sweeps report it too');

var club = (c) => Object.assign(c, { citgo: { bit: 1, cap: 30, ordinary: 0.03, extra: 0.1, price: c.price, period: '2026-12', kind: 'tuesday', normal: { steps: [] }, bonus: { steps: [] }, none: { steps: [] } } });
// ---- other fill rules override the minimum fill ("Let my other fill rules override this", on by default) ----
{ const q = (s) => s.stops.find((x) => x.c.id === 'murphy2'), mf = { mode: 'gauge', value: 0.25 };
  const won = plan({ fillUp: false, lastFull: true, minFill: mf });
  assert.ok(won.ok && q(won), 'Fill up near the end still plans its stop near the end');
  assert.ok(q(won).arriveGal > T.minFillMax({ capGal: 24.5, minFill: mf }), 'below the minimum fill');
  assert.deepEqual(q(won).minFillRule, { kind: 'fill', end: true, d: 1155 }, 'and the stop says why');
  assert.ok(won.stops.filter((s) => s.minFillRule).length === 1 && !tiny(won), 'only that stop; the 0.4 gal top-up stays gone');
  const off = plan({ fillUp: false, lastFull: true, minFill: Object.assign({ rulesWin: false }, mf) });
  assert.ok(off.ok && !q(off) && !off.stops.some((s) => s.minFillRule), 'override off: the rule gives way to the minimum fill');
  assert.deepEqual(off.rulesYielded, [{ kind: 'fill', end: true, d: 1155 }], 'and the Warnings know which rule');
  assert.equal(won.rulesYielded, null);
  const leg = plan({ fillUp: true, fullLegsAt: [960], minFill: mf });
  assert.ok(leg.ok && leg.stops.some((s) => s.minFillRule && s.minFillRule.kind === 'fill' && !s.minFillRule.end), 'a destination along the way set to fill gets its stop too');
  assert.match(M.stopNote({ kind: 'fill', end: true }), /^Below your minimum fill: you asked to fill up near the end\.$/);
  assert.match(M.yieldNote([{ kind: 'fill', end: false, d: 960 }], () => 'Denver'), /fill up before Denver/);
  assert.equal(M.opts({ minFillOn: true }).minFill.rulesWin, true, 'override on by default');
  assert.equal(M.opts({ minFillOn: true, minFillRulesWin: false }).minFill.rulesWin, false);
  assert.ok(require('../assets/web/tripprefs.js').TRIP_KEYS.includes('minFillRulesWin'));
  assert.match(M.html({ minFillOn: true }, String, 'mf'), /id="mfOver" checked/);
  // the Club CITGO rewards planner too (a Club station at Loaf 'N Jug): filling up there is worth more, so the end rule's
  // stop is Buc-ee's at mile 939 (the last stop before the end), let through below the minimum fill
  for (const fillUp of [true, false]) {
    const ro = (rulesWin) => Object.assign({ cands: cands().map((c) => c.id === 'loaf' ? club(c) : c) }, base, { fillUp, lastFull: true, refPrice: 2.64, minFill: Object.assign({ rulesWin }, mf) });
    const r = T.optimize(ro(true)), end = r.ok && r.stops.find((s) => s.minFillRule);
    assert.ok(r.ok && r.rewards, 'the rewards planner ran (fillUp ' + fillUp + ')');
    assert.ok(end && end.minFillRule.end && end.minFillRule.kind === 'fill' && end === r.stops[r.stops.length - 1], 'rewards planner: the end rule overrides (fillUp ' + fillUp + ')');
    assert.ok(end.arriveGal > T.minFillMax({ capGal: 24.5, minFill: mf }) + 1e-9, 'below the minimum fill');
    const off = T.optimize(ro(false));
    assert.ok(off.ok && !off.stops.some((s) => s.minFillRule), 'rewards planner, override off: no stop below the minimum fill (fillUp ' + fillUp + ')');
    assert.deepEqual(T.plan(ro(false)).rulesYielded, [{ kind: 'fill', end: true, d: 1155 }], 'and plan() names the rule that gave way');
  }
}
// ---- the Club CITGO rewards planner (optimizeRewards) follows the same rule ----
const clubCands = () => cands().map((c) => c.id === 'loaf' ? club(c) : c);
for (const fillUp of [true, false]) {
  const free = T.plan(Object.assign({ cands: clubCands() }, base, { fillUp }));
  assert.ok(free.ok && tiny(free), 'rewards planner, no setting: the tiny top-up (fillUp ' + fillUp + ')');
  const ruled = T.plan(Object.assign({ cands: clubCands() }, base, { fillUp, minFill: { mode: 'gal', value: 8 } }));
  assert.ok(ruled.ok && !ruled.minFillSkipped && !tiny(ruled), 'rewards planner follows the rule (fillUp ' + fillUp + ')');
  for (const s of ruled.stops) assert.ok(s.arriveGal <= 16.5 + 1e-6 && s.buyGal >= 7.9 - 1e-6, 'rewards planner stop ' + s.c.id);
}

// ---- wiring ----
const W = (f) => fs.readFileSync('assets/web/' + f, 'utf8');
const ui = W('tripui.js'), prefs = require('../assets/web/tripprefs.js'), pt = W('plannedtrip.js'), nav = W('settingsnav.js'), html = W('index.html');
for (const k of ['minFillOn', 'minFillMode', 'minFillGauge', 'minFillGal', 'minFillPct']) {
  assert.ok(prefs.TRIP_KEYS.includes(k), 'per trip: ' + k);
  assert.ok(pt.includes("'" + k + "'"), 'a plan made with another rule is not reused: ' + k);
}
assert.ok(html.indexOf('minfill.js') > html.indexOf('restrooms.js') && html.indexOf('minfill.js') < html.indexOf('tripui.js'));
assert.match(ui, /kd==='gas'&&window\.MinFill\?MinFill\.html\(t,esc,'tMf'\)/, 'Parameters (gas only)');
assert.match(ui, /MinFill\.bind\(\$\('tMfOn'\)\.closest\('\.card'\),S\.trip,[^\n]*'tMf',function\(title,body\)\{return A\.confirmDel\(/, 'Parameters asks before turning it on');
assert.match(ui, /delete opts\.minFill;if\(KIND\(\)==='gas'&&window\.MinFill\)Object\.assign\(opts,MinFill\.opts\(S\.trip\)\);/, 'every plan gets it or loses it');
assert.match(ui, /plan\.minFillSkipped && window\.MinFill\) notes\.push\(/, 'the fallback is explained');
// Trip defaults is your trip template (0.0.639): the same Parameters card in template mode, so it can't drift
assert.doesNotMatch(nav, /MinFill\.(html|bind)\(/, 'no separate Trip defaults copy of the minimum fill');
assert.match(nav, /__trip\.template\.open\(/, 'Trip defaults opens the template');

// the gauge option draws the dash gauge (fuelgauge.js), limited to 1/16..15/16, and stores sixteenths
global.window = global; window.FuelGauge = require('../assets/web/fuelgauge.js');
const dialHtml = M.html({ minFillOn: true, minFillGauge: 0.3 }, (s) => String(s), 'mf');
assert.match(dialHtml, /id="mfDial"><svg class="fg-svg"[^>]*aria-valuemin="1" aria-valuemax="15"[^>]*aria-valuenow="5"/, 'gauge mode shows the dial, needle snapped to 5/16');
assert.match(dialHtml, /data-mf="gauge" class="on"/);
assert.equal(M.value({ minFillGauge: 0.01 }), 1 / 16);
assert.match(W('minfill.js'), /root\.FuelGauge\.dial\(d\.querySelector\('svg'\)/, 'the needle drags');
assert.equal(typeof window.FuelGauge.dial, 'function');
console.log('minfill: no tiny top-ups with the rule on, in both fill modes and the rewards planner; falls back with a note');
