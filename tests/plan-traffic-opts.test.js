// 0.0.615 (owner): with exact-time planning and energy estimates on, the fuel stops were planned before the traffic.
// planAsync only forecasts traffic (route, then around the chosen stops) when the options carry _trafficRaw, which is
// hidden (not enumerable) so it stays out of keys and copies. Automatic planning's final plan copied its options with
// Object.assign and lost it, so the applied stops came from a traffic-free model. keepTrafficRaw puts it back.
// Also checks the EPA list's status-bar task and the companion check's Open / Done icons (same release).
const assert = require('node:assert/strict'), fs = require('node:fs');
const trip = fs.readFileSync('assets/web/tripui.js', 'utf8');

const src = /function keepTrafficRaw\(o,from\)\{[^\n]*\}/.exec(trip);
assert(src, 'tripui defines keepTrafficRaw');
const keepTrafficRaw = new Function(src[0] + '; return keepTrafficRaw;')();
const opts = { lite: true, cands: [1] }, raw = { description: 'Route 1' };
Object.defineProperty(opts, '_trafficRaw', { value: raw });
const lost = Object.assign({}, opts, { lite: false });
assert.equal(lost._trafficRaw, undefined, 'a plain copy loses the route (the 0.0.614 bug)');
const kept = keepTrafficRaw(Object.assign({}, opts, { lite: false }), opts);
assert.equal(kept._trafficRaw, raw, 'the copy plans with traffic again');
assert.equal(Object.keys(kept).includes('_trafficRaw'), false, 'still hidden from keys and JSON');
assert.equal(keepTrafficRaw({}, {})._trafficRaw, undefined, 'nothing invented when the source has none');

// planAsync's gate is unchanged: traffic needs _trafficRaw and a non-lite plan.
assert.match(trip, /if\(traffic&&traffic\.enabled\(\)&&opts\._trafficRaw&&!opts\._trafficExternal&&!opts\.lite&&!opts\.legDepartures\)await forecast\(\[\]\);/);
// every copy that is planned in full keeps it
assert.match(trip, /best\.autoOpts=Object\.assign\(\{\},best\.opts,\{lite:false[^\n]*\n[^\n]*\n[^\n]*\n\s*keepTrafficRaw\(best\.autoOpts,best\.opts\);/, 'automatic planning\'s applied plan');
assert.match(trip, /var oEst = keepTrafficRaw\(Object\.assign\(\{\}, opts,/, 'the unpriced-station retry');
assert.match(trip, /updatedOpts=keepTrafficRaw\(Object\.assign\(\{\},r\.opts,\{cands:updatedCands\}\),r\.opts\)/, 'the re-plan after new stations');

// Hazards (exact time): A / B beside the route like the window maps, clear of the trip sheet
assert.match(trip, /placeRouteEndpoints\(map, hzEnds, hzEndRoads, \[\{ x: 0, y: sz\.y - cover/);
assert.match(trip, /function placeRouteEndpoints\(map,marks,roads,avoid\)/);

// EPA saved list: a status-bar task while it is fetched, ended even when it fails
const garage = fs.readFileSync('assets/web/garage.js', 'utf8');
assert.match(garage, /Tasks\.begin\('epa-archive',\{text:'Reading the EPA\\u2019s saved vehicle list/);
assert.match(garage, /try\{a=await call\('epaArchive', typedPath\(path,t\)\);\}finally\{if\(end\)end\(\);\}/);

// Companion check: Open has the external-link icon, then Done has a check mark
const app = fs.readFileSync('assets/web/app.js', 'utf8');
assert.match(app, /checkHome=companionCheck\(key,home\);checkButton\('open',!!checkHome\);/);
assert.match(app, /checkButton\('done', true\); if \(N\.openUrl\) N\.openUrl\(checkHome\)/);
assert.match(app, /open:'<svg[^']*M14 3v2h3\.59/);
assert.match(app, /done:'<svg[^']*M9 16\.17/);
console.log('Plans keep their traffic route; Hazards badges, EPA list task and companion check icons wired');
