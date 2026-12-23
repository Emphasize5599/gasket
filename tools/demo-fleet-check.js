'use strict';
// The router part of docs/DEMO_FLEET.md: the demo vehicles on short real trips, asked exactly as the phone asks (truckroute.js).
// usage: [TOKEN=…] node tools/demo-fleet-check.js <address> [case …]
//   with TOKEN: the companion (<address>/v1/valhalla/route). Without: a plain Valhalla (<address>/route), one question a second.
// Prints miles and the roads that matter, never the address or the token.
require('../assets/web/democars.js');
const T = require('../assets/web/truckroute.js'), Rig = require('../assets/web/rig.js');
const [base, ...only] = process.argv.slice(2), token = process.env.TOKEN, cars = Object.fromEntries(globalThis.DemoCars.create().map((c) => [c.id, c]));
// ours: needs the truck-only limits Gasket Truck Routes adds to its map (docs/VALHALLA_UMBREL.md); a plain Valhalla misses them
// miles: a longer trip went another way round
// want: 'off' = must not use the road, 'on' = should use it, 'none' = no route exists
const CASES = [
  { id: 'parkway', from: [40.8509, -73.9701], to: [41.0887, -74.0135], road: /Palisades/, runs: { car: 'on', 'demo-semi': 'off', 'demo-npr': 'off', 'demo-classc': 'off', 'demo-coach': 'off' } },
  { id: 'open', from: [34.7465, -92.2896], to: [35.1495, -90.0490], road: /I 40/, runs: { car: 'on', 'demo-semi': 'on', 'demo-tanker': 'on', 'demo-coach': 'on', 'demo-artic': 'on' } },
  { id: 'low-bridge', from: [36.0018, -78.9117], to: [35.9966, -78.9088], road: /Gregson/, spot: [35.99896, -78.91034], runs: { car: 'on', 'demo-npr': 'on', 'demo-f650': 'on', 'demo-semi': 'off', 'demo-daycab': 'on' } },
  { id: 'length', from: [36.9460, -121.7354], to: [37.0124, -121.6271], road: /CA 152/, miles: 14, ours: true, runs: { car: 'on', 'demo-npr': 'on', 'demo-classc': 'on', 'demo-semi': 'off', 'demo-coach': 'off', 'demo-artic': 'off' } },
  { id: 'truck-ban', from: [35.3229, -83.8074], to: [35.7565, -83.9705], road: /Cherohala/, runs: { car: 'off', 'demo-semi': 'on' } },
  { id: 'hazmat', from: [39.6296, -106.0713], to: [39.7061, -105.6975], road: /I 70/, spot: [39.6785, -105.9195], runs: { car: 'on', 'demo-semi': 'on', 'demo-tanker': 'off' } },
  { id: 'weight', from: [35.1836, -106.6760], to: [35.1745, -106.5860], road: /NM 423|Paseo del Norte/, ours: true, runs: { car: 'on', 'demo-npr': 'off', 'demo-semi': 'off' } },
  { id: 'tolls', from: [40.2732, -76.8867], to: [40.4406, -79.9959], road: /I 76|Pennsylvania Turnpike/, runs: { 'demo-semi': 'on' }, toll: true }
];
let last = 0;
async function ask(what, body) {
  if (!token) { const wait = last + 1200 - Date.now(); if (wait > 0) await new Promise((ok) => setTimeout(ok, wait)); last = Date.now(); }
  const r = await fetch(base.replace(/\/$/, '') + (token ? '/v1/valhalla/' : '/') + what, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'User-Agent': 'truck-route-check/1.0' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) });
  const data = await r.json().catch(() => null); if (!data) throw new Error('HTTP ' + r.status);
  return r.status === 200 ? { ok: true, data } : data.error_code != null ? { ok: false, code: 'valhalla_error', data } : { ok: false, code: data.code, error: data.error };
}
(async () => {
  let bad = 0;
  for (const c of CASES) {
    if (only.length && !only.includes(c.id)) continue;
    const stops = [c.from, c.to].map((p) => ({ lat: p[0], lng: p[1] }));
    for (const [who, want] of Object.entries(c.runs)) {
      let io = T.companionIo(ask), body, bus = null;
      if (who === 'car') { body = T.request(stops, {}, {}); body.costing = 'auto'; delete body.costing_options; }
      else { const car = cars[who], s = Rig.of(car), rig = T.rig(Object.assign({}, s, { bus: car.useKind === 'bus' })); if (rig.bus) io = bus = T.busIo(io); body = T.request(stops, rig.options, { tollFree: false }); }
      let json, said = '', why = ''; try { json = await io.route(body); } catch (e) { why = e.message || String(e); }
      const r = json && T.parse(json, stops)[0];
      if (r) {
        const names = [...new Set(json.trip.legs.flatMap((l) => l.maneuvers.filter((m) => m.length > .15).flatMap((m) => m.street_names || [])))];
        const near = c.spot && Math.min(...T.measure(r.pts).pts.map((q) => T.hav(c.spot, q)));
        said = c.spot ? (near < 120 ? 'on' : 'off') : names.some((n) => c.road.test(n)) && !(r.miles > c.miles) ? 'on' : 'off';
        why = r.miles.toFixed(1) + ' mi, ' + Math.round(r.minutes) + ' min' + (r.hasToll ? ', toll' : '') + (bus ? ', bus route ' + (bus.busCount.bus ? 'kept' : 'replaced by a truck route') : '') + '; ' + names.slice(0, 7).join(', ');
      } else said = 'none';
      const ok = said === want, known = !ok && c.ours && !token && want === 'off'; if (!ok && !known) bad++;
      console.log((ok ? 'ok   ' : known ? 'gap  ' : 'DIFF ') + (c.id + ' ' + who).padEnd(26) + ' ' + said.padEnd(5) + (ok ? '' : '(wanted ' + want + ') ') + why);
    }
  }
  console.log(bad ? bad + ' differ' : 'all as expected');
})().catch((e) => { console.error(String(e && e.message || e).replace(base, '<address>')); process.exit(1); });
