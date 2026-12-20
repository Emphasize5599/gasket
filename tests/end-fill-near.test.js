// "Fill up near the end" has to fill up near the end, in every plan (owner on 0.0.641: "filling up near the end did not
// work for this trip. gasket seemed to pick out the stops well, then seemingly after traffic was considered, it reverted
// to just 2 fuel stops"). Their trip: Wichita Falls → Colorado Springs → back, 1162 mi, the turnaround "Extra to drive
// around there" (50 mi), the end "Fill up near the end". The first plan's last stop was 11 mi from home; the automatic
// trip (shortest time, buffer 25 mi, detour 1 min, applied after the traffic forecasts) filled up at mile 691 and drove
// the last 471 mi on that: the rule only asked that the last stop before home fill the tank, and with time as the goal,
// gas left at the end is worth nothing. Stations near both ends come from that trip's log; mid-route ones from its plans.
const assert = require('assert/strict'), fs = require('fs');
const T = require('../assets/web/trip.js');

const totalMi = 1162, turn = 579, line = [], steps = [];
for (let i = 0; i <= 800; i++) line.push({ lat: 34 + 4.8 * i / 800, lng: -98.5 - 6 * i / 800 });
for (let k = 0; k < 20; k++) steps.push({ distanceMeters: totalMi / 20 * 1609.344, staticDuration: Math.round(totalMi / 20 / 66 * 3600) + 's' });
const m = T.buildRoute({ distanceMeters: totalMi * 1609.344, duration: Math.round(totalMi / 66 * 3600) + 's', polyline: { encodedPolyline: T.encodePolyline(line) }, legs: [{ steps }] }, { city: 19, hwy: 26, comb: 22 });
const gpm = m.combGpm;
// [name, mile, $/gal, detour min] from the log's "Candidates" line (the round trip passes the same stations at both ends)
const logged = [["Murphy USA",0,2.66,4.6],["Murphy USA",1154,2.66,4.6],["United Express",1,2.7,6.8],["United Express",1154,2.7,6.8],["Sam's Club Gas Station",0,2.73,5],["Sam's Club Gas Station",1154,2.73,4.9],["Phillips 66",0,2.9,2.7],["Phillips 66",1154,2.9,2.7],["Valero",0,2.76,3.6],["Valero",1154,2.76,3.7],["DK Gas Station",0,2.78,1.5],["DK Gas Station",1154,2.78,1.5],["DK Gas Station",0,2.83,1.3],["DK Gas Station",1154,2.83,1.5],["Valero",0,2.76,4.4],["Valero",1154,2.76,4.4],["Get 'n' Go",0,2.79,3.8],["Get 'n' Go",1154,2.79,3.8],["Flying J Travel Center",0,2.8,6.5],["Flying J Travel Center",1154,2.8,6.5],["Love's Travel Stop",0,2.76,8.7],["Love's Travel Stop",1154,2.76,8.7],["QuikTrip",3,2.76,3.7],["QuikTrip",1152,2.76,3.7],["CEFCO Travel Center",8,3,0.1],["CEFCO Travel Center",1146,3,0.1],["Murphy USA",4,2.64,1.4],["Murphy USA",1151,2.64,1.5],["Exxon",5,3.3,5.9],["Exxon",1150,3.3,6],["United Express",3,2.76,3],["United Express",1152,2.76,3],["DK Gas Station",8,2.8,0.2],["DK Gas Station",1146,2.8,0.1]];
const route = [["QuikTrip",220,2.6,0.6],["Love's Travel Stop",219,2.6,0.8],["Exxon",569,2.64,0.9],["Maverik",691,3.16,0.4],["Buc-ee's",938,2.56,0.9]];
for (let d = 40; d < 1130; d += 45) route.push(['Road station ' + d, d, 2.95, 0.5]);
const cands = () => logged.concat(route).map(([name, d, price, min], i) => { const p = m.pointAt(d); return { id: name + '@' + d + '#' + i, name, d, price, detourMin: min, detourMi: min * .5, lat: p.lat, lng: p.lng }; });
const fillNear = 20;   // the trip's Top-up within (topUpMi)
// the automatic trip's winning settings, as autoChoose / recommendationOpts build them (makeBaseOpts)
const auto = extra => T.plan(Object.assign({ model: m, cands: cands(), capGal: 24, startGal: 2, bufferGal: 25 * gpm, arriveGal: 25 * gpm, fillUp: true,
  stopPenalty: .25, detourPenalty: .25, maxDetourMin: 1, objective: 'time', stopMinutes: 3, timeValue: 0, fuelKind: 'gas',
  lastFull: true, extraAt: [{ d: turn, gal: 50 * gpm }], extraEndGal: 0, fillNearMi: fillNear, fillNearDetourMin: 7.5 }, extra));
const last = p => p.stops[p.stops.length - 1];
const show = p => JSON.stringify(p.stops.map(s => [s.c.name, s.c.d, Math.round(s.buyGal * 10) / 10]));

// ---- the owner's automatic trip: the last stop fills up within 20 mi of home ----
let p = auto({});
assert.ok(p.ok, 'plans');
assert.ok(totalMi - last(p).c.d <= fillNear, 'shortest time, detour 1 min: last stop near the end, not ' + (totalMi - last(p).c.d) + ' mi out: ' + show(p));
assert.ok(Math.abs(last(p).departGal - 24) < 1e-9, 'and it fills the tank');
assert.equal(p.fillNearSkipped, false);
// the same at lowest cost, and in the preview (sampled) pool sweeps plan on first
p = auto({ objective: null, refPrice: 2.7 });
assert.ok(p.ok && totalMi - last(p).c.d <= fillNear, 'lowest cost: ' + show(p));
{ const many = Object.assign({ model: m, capGal: 24, bufferGal: 25 * gpm, arriveGal: 25 * gpm, maxDetourMin: 1, lastFull: true, fillNearMi: fillNear, fillNearDetourMin: 7.5 },
    { cands: Array.from({ length: 400 }, (_, i) => ({ id: 'x' + i, d: i * totalMi / 400, price: 2.9, detourMin: 4, detourMi: 2 })) });
  const kept = T.previewCandidates(many);
  assert.ok(kept.some(c => c.d >= totalMi - fillNear), 'the sampled pool keeps stations near the end (4 min off the road, under your own 7.5)');
  assert.ok(!kept.some(c => c.d < totalMi - fillNear), 'other 4-minute detours stay out at this sweep\'s 1 min'); }

// ---- near-end stations count at your own max extra time, whatever detour a sweep tries ----
{ const only = cands().filter(c => c.d < 1130 || c.detourMin > 1);   // near the end, only stations 1.5+ min off the road
  p = auto({ cands: only });
  assert.ok(p.ok && totalMi - last(p).c.d <= fillNear && last(p).c.detourMin > 1, 'a 1.5-4.9 min station near the end is still used: ' + show(p));
  p = auto({ cands: only, fillNearDetourMin: 1 });
  assert.ok(p.ok && p.fillNearSkipped, 'past your own limit too: the old rule, and the plan says so'); }
assert.ok(T.detourOk({ maxDetourMin: 1, model: m, lastFull: true, fillNearMi: 20, fillNearDetourMin: 7.5 }, { d: 1150, detourMin: 6 }));
assert.ok(!T.detourOk({ maxDetourMin: 1, model: m, lastFull: true, fillNearMi: 20, fillNearDetourMin: 7.5 }, { d: 1100, detourMin: 6 }), 'only near the end');
assert.ok(!T.detourOk({ maxDetourMin: 1, model: m, lastFull: false, fillNearMi: 20, fillNearDetourMin: 7.5 }, { d: 1150, detourMin: 6 }), 'only when you fill up there');

// ---- no station that close: the last stop before home fills wherever it is (as before), with a note ----
p = auto({ cands: cands().filter(c => c.d < 1100) });
assert.ok(p.ok && p.fillNearSkipped === true && Math.abs(last(p).departGal - 24) < 1e-9, show(p));
// fillNearMi 0 (Top-up within 0) = the old rule
p = auto({ fillNearMi: 0 });
assert.ok(p.ok && !p.fillNearSkipped);

// ---- a destination along the way set to fill up near the end: the same (fullLegsAt) ----
p = auto({ lastFull: false, extraAt: null, fullLegsAt: [turn] });
{ const before = p.stops.filter(s => s.c.d < turn).pop();
  assert.ok(p.ok && before && turn - before.c.d <= fillNear && Math.abs(before.departGal - 24) < 1e-9, 'fills within 20 mi of Colorado Springs: ' + show(p)); }
// the Club CITGO (rewards) planner honours it too
{ const club = c => Object.assign(c, { citgo: { bit: 1, cap: 30, ordinary: 0.03, extra: 0.1, price: c.price, period: '2026-12', kind: 'tuesday', normal: { steps: [] }, bonus: { steps: [] }, none: { steps: [] } } });
  p = auto({ objective: null, refPrice: 2.7, cands: cands().map(c => c.d === 691 ? club(c) : c) });
  assert.ok(p.ok && p.rewards !== false && totalMi - last(p).c.d <= fillNear, 'rewards planner: ' + show(p)); }

// ---- the trip planner: every plan carries it, and a new reserve keeps the final destination's extra ----
const ui = fs.readFileSync('assets/web/tripui.js', 'utf8');
assert.match(ui, /fillNearMi: arr\.anyFill \? fillNearMi\(\) : 0, fillNearDetourMin: S\.trip\.maxDetourMin/, 'makeBaseOpts: every plan built from your settings');
assert.match(ui, /function setReserve\(o,gal\)\{o\.bufferGal=gal;o\.arriveGal=gal\+\(o\.extraEndGal\|\|0\);return o;\}/);
assert.doesNotMatch(ui, /bufferGal=o\.arriveGal=|o\.arriveGal=o\.bufferGal|o\.arriveGal = mi \* model\.combGpm/, 'no sweep or buffer change sets the arrival to the bare buffer (it dropped "Extra to drive around there")');
assert.equal((ui.match(/setReserve\(o, ?(x\.buffer|result\.bufMi|mi) ?\* ?m(odel)?\.combGpm\)/g) || []).length, 5, 'automatic and window sweeps, route comparisons, the buffer slider and its quick check');
assert.match(ui, /if \(plan\.ok && plan\.fillNearSkipped\) notes\.push\(FILL_FAR_NOTE\);/);
console.log('end-fill-near: ok');
