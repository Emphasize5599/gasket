'use strict';
// Roads closed to trucks by a truck-only weight limit, on a real New Mexico map. Used by tools/valhalla-truck-bans.sh.
// usage: node tools/valhalla-truck-bans.js <address of the gateway> [show]   (show = print only, to compare another server)
const base = process.argv[2], show = process.argv[3] === 'show';
const RIG = { costing: 'truck', costing_options: { truck: { height: 4.12, width: 2.59, length: 21.34, weight: 36.28, axle_count: 5 } } };
const LIGHT = { costing: 'truck', costing_options: { truck: { height: 2.2, width: 2.1, length: 6, weight: 2.7, axle_load: 1.5, axle_count: 2 } } };
const PASEO_LIGHT = { costing: 'truck', costing_options: { truck: { height: 2.2, width: 2.1, length: 6, weight: 4.5, axle_load: 2.5, axle_count: 2 } } };
const CAR = { costing: 'auto' };
// Albuquerque, tags read 2026-12-22: Paseo del Norte Northwest (NM 423, motorway) maxweight:hgv=5 st, except about its last
// half mile; the Northeast part has no limit. Tramway Boulevard (NM 556) 3 st.
const WEST = [35.1836, -106.6760], EAST = [35.1745, -106.5860];
const SOUTH = [35.0995, -106.5126], NORTH = [35.1395, -106.4826], ON_TRAMWAY = [35.1410, -106.4980], ON_PASEO = [35.1823, -106.6480];

async function post(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'gasket-valhalla-check' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (show) await new Promise((ok) => setTimeout(ok, 1100));
  return { status: r.status, data };
}
async function trip(name, from, to, vehicle, ref) {
  const r = await post('/route', Object.assign({ locations: [from, to].map(([lat, lon]) => ({ lat, lon })), units: 'miles' }, vehicle));
  if (r.status !== 200) { console.log(`${name}: no route, ${r.data.error_code} ${r.data.error}`); return { none: true, on: 0 }; }
  const t = await post('/trace_attributes', Object.assign({ encoded_polyline: r.data.trip.legs[0].shape, shape_match: 'edge_walk', filters: { action: 'include', attributes: ['edge.names', 'edge.length'] } }, vehicle));
  const miles = (t.data.edges || []).filter((e) => (e.names || []).some((n) => ref.test(n))).reduce((s, e) => s + e.length, 0) * (t.data.units === 'miles' ? 1 : 0.621371);
  const s = r.data.trip.summary;
  console.log(`${name}: ${s.length.toFixed(1)} mi, ${Math.round(s.time / 60)} min, ${miles.toFixed(2)} mi on it`);
  return { on: miles };
}
(async () => {
  const P = /Paseo del Norte Boulevard Northwest/, T = /NM 556|Tramway/, bad = [];
  const want = (ok, what) => { if (!ok) bad.push(what); };
  want((await trip('Paseo del Norte, car', WEST, EAST, CAR, P)).on > 2, 'a car still uses Paseo del Norte');
  want((await trip('Paseo del Norte, 4.5 t', WEST, EAST, PASEO_LIGHT, P)).on > 2, 'a vehicle under the limit still uses Paseo del Norte');
  const a = await trip('Paseo del Norte, 80,000 lb', WEST, EAST, RIG, P);
  want(!a.none && a.on < 0.7, 'the rig stays off Paseo del Norte');
  want((await trip('Tramway, car', NORTH, SOUTH, CAR, T)).on > 1, 'a car still uses Tramway');
  want((await trip('Tramway, 2.7 t', NORTH, SOUTH, LIGHT, T)).on > 1, 'a vehicle under the limit still uses Tramway');
  const b = await trip('Tramway, 80,000 lb', NORTH, SOUTH, RIG, T);
  want(!b.none && b.on < 0.1, 'the rig stays off Tramway');
  // A time in the request turns on bans by time of day. Type 3 keeps the limits above; type 1 is only shown.
  const at = (type) => Object.assign({ date_time: { type, value: '2026-12-29T12:00' } }, RIG);
  const d = await trip('Tramway, 80,000 lb, at noon (type 3)', NORTH, SOUTH, at(3), T);
  want(!d.none && d.on < 0.1, 'the rig stays off Tramway with a fixed time');
  await trip('Tramway, 80,000 lb, leaving at noon (type 1, no expectation)', NORTH, SOUTH, at(1), T);
  want(!(await trip('Delivery on Tramway, 80,000 lb', WEST, ON_TRAMWAY, RIG, T)).none, 'a delivery on Tramway gets a route');
  want(!(await trip('Pickup on Tramway, 80,000 lb', ON_TRAMWAY, WEST, RIG, T)).none, 'a pickup on Tramway gets a route');
  const c = await trip('Starting on Paseo del Norte itself, 80,000 lb', ON_PASEO, EAST, RIG, P);
  want(!c.none, 'a rig already on Paseo del Norte gets a route');
  if (bad.length && !show) { console.error('FAILED: ' + bad.join('; ')); process.exit(1); }
  console.log(show ? 'would fail: ' + (bad.join('; ') || 'nothing') : 'truck bans passed');
})();
