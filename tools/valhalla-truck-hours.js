'use strict';
// Truck bans by time of day, on a small made-up map: four straight roads near Montreal, each with a detour beside it.
// usage: node tools/valhalla-truck-hours.js map <folder>      writes the map (OSM XML), its outline and nothing else
//        node tools/valhalla-truck-hours.js <gateway address> drives it
const fs = require('fs'), path = require('path');
const ROADS = [
  { name: 'Delivery Road', lat: 45.50, tag: 'delivery @ (19:00-07:00)', shut: ['01:00', '23:30'], open: ['12:00', '18:30'] },
  { name: 'Axles Road', lat: 45.55, tag: 'delivery @ (axles>=5 AND 07:00-19:00)', shut: ['12:00'], open: ['01:00'] },
  { name: 'No Road', lat: 45.60, tag: 'no @ (19:00-07:00)', shut: ['01:00'], open: ['12:00'], closed: true },
  { name: 'Weight Road', lat: 45.65, tag: 'maxweight:hgv=5', always: true, shut: ['01:00', '12:00', null], open: [] }
];
// A bridge with one limit for single trucks and a higher one for tractor-trailers. In Canada the numbers are tonnes.
const BRIDGE = { name: 'Bridge Road', lat: 45.70 };
const X = { start: -73.600, from: -73.595, middle: -73.575, to: -73.555, end: -73.550 };

function map(dir) {
  let nodes = '', ways = '', n = 0, w = 0;
  const node = (lat, lon) => { nodes += `<node id="${++n}" version="1" lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>\n`; return n; };
  const way = (ids, tags) => { ways += `<way id="${++w}" version="1">${ids.map((i) => `<nd ref="${i}"/>`).join('')}${Object.entries(tags).map(([k, v]) => `<tag k="${k}" v="${v.replace(/>/g, '&gt;').replace(/</g, '&lt;')}"/>`).join('')}</way>\n`; };
  for (const r of ROADS) {
    const [a, b, m, c, d] = [X.start, X.from, X.middle, X.to, X.end].map((lon) => node(r.lat, lon)), up = [X.from, X.to].map((lon) => node(r.lat + 0.008, lon));
    way([a, b], { highway: 'primary', name: 'West' }); 
    if (r.always) { way([b, m], { highway: 'primary', name: r.name, 'maxweight:hgv': '5' }); way([m, c], { highway: 'primary', name: r.name }); } else way([b, m, c], { highway: 'primary', name: r.name, 'hgv:conditional': r.tag });
    way([c, d], { highway: 'primary', name: 'East' }); way([b, up[0], up[1], c], { highway: 'secondary', name: 'Detour' });
  }
  const [a, b, c, d] = [X.start, X.from, X.to, X.end].map((lon) => node(BRIDGE.lat, lon)), up = [X.from, X.to].map((lon) => node(BRIDGE.lat + 0.008, lon));
  way([a, b], { highway: 'primary', name: 'West' }); way([b, c], { highway: 'primary', name: BRIDGE.name, maxweight: '25 st', 'maxweight:hgv_articulated': '40 st' });
  way([c, d], { highway: 'primary', name: 'East' }); way([b, up[0], up[1], c], { highway: 'secondary', name: 'Detour' });
  fs.writeFileSync(path.join(dir, 'map.osm'), `<?xml version="1.0"?>\n<osm version="0.6">\n${nodes}${ways}</osm>\n`);
  fs.writeFileSync(path.join(dir, 'map.poly'), 'map\n1\n  -74 45\n  -73 45\n  -73 46\n  -74 46\n  -74 45\nEND\nEND\n');
}

async function drive(base) {
  const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return r.json(); };
  const RIG = { costing: 'truck', costing_options: { truck: { height: 4.11, width: 2.59, length: 21.34, weight: 36.28, axle_count: 5 } } }, bad = [];
  const used = async (road, lon, time, vehicle) => {
    const r = await post('/route', Object.assign({ locations: [{ lat: road.lat, lon: X.start + 0.001 }, { lat: road.lat, lon }] }, vehicle, time ? { date_time: { type: 3, value: '2026-12-30T' + time } } : {}));
    if (!r.trip) return r.error || 'no route';
    const t = await post('/trace_attributes', Object.assign({ encoded_polyline: r.trip.legs[0].shape, shape_match: 'edge_walk', filters: { action: 'include', attributes: ['edge.names'] } }, vehicle));
    return t.edges.some((e) => (e.names || []).includes(road.name));
  };
  const want = async (road, what, lon, time, vehicle, expected) => {
    const got = await used(road, lon, time, vehicle), ok = got === expected;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${road.tag} | ${what}, ${time || 'no time'}: ${got === true ? 'on it' : got === false ? 'goes around' : got}`);
    if (!ok) bad.push(road.tag + ' ' + time);
  };
  for (const r of ROADS) {
    for (const t of r.shut) await want(r, 'through, during the ban', X.end - 0.001, t, RIG, false);
    for (const t of r.open) await want(r, 'through, outside the ban', X.end - 0.001, t, RIG, true);
    if (!r.closed) for (const t of [r.shut[0], r.always ? r.shut[1] : r.open[0]]) await want(r, 'a delivery on the road', X.middle, t, RIG, true);
    await want(r, 'a car, during the ban', X.end - 0.001, r.shut[0], { costing: 'auto' }, true);
    if (!r.always) await want(r, 'through', X.end - 0.001, null, RIG, true);
  }
  // the app sends axle_count only for a tractor with its trailer; the gateway fills in the rest (server.js)
  const rig = (weight, semi) => ({ costing: 'truck', costing_options: { truck: Object.assign({ height: 3.6, width: 2.59, length: 12, weight }, semi ? { axle_count: 5 } : {}) } }), bus = (weight) => ({ costing: 'bus', costing_options: { bus: { height: 3.6, width: 2.59, length: 13.72, weight } } });
  BRIDGE.tag = 'maxweight=25 st, 40 st for tractor-trailers';
  for (const [what, v, on] of [['a tractor-trailer of 36.28 t', rig(36.28, true), true], ['one of 41 t', rig(41, true), false], ['a single truck of 20 t', rig(20), true], ['one of 30 t', rig(30), false], ['one of 36.28 t that does not say', rig(36.28), false], ['a bus of 24 t', bus(24), true], ['a bus of 26 t', bus(26), false], ['a car', { costing: 'auto' }, true]]) await want(BRIDGE, what, X.end - 0.001, null, v, on);
  if (bad.length) { console.error('FAILED: ' + bad.join('; ')); process.exit(1); }
  console.log('truck hours passed');
}
if (process.argv[2] === 'map') map(process.argv[3]); else drive(process.argv[2]).catch((e) => { console.error(e); process.exit(1); });
