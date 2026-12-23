// A bus: the router's bus mode, with each answer checked for parkways closed to trucks and for bus-only roads (docs/BUS_ROUTES.md).
const assert = require('assert'), path = require('path');
const web = f => require(path.join(__dirname, '../assets/web', f)), T = web('truckroute.js'), K = web('truckroads.js'), Rig = web('rig.js'), VU = web('vehicleuse.js');
const RIG = { heightIn: 144, bus: true }, stops = [{ lat: 40, lng: -74 }, { lat: 40.2, lng: -74 }];

/** A router with a few whole routes. road: {name, cls, use, id, truck, car: may use it}; a route is a list of [road, miles]. */
function router(R, ways) {
  const asked = [], lines = new Map(); let lng = -74;
  const make = (key, costing) => {
    const list = ways[key], total = list.reduce((n, x) => n + x[1], 0), pts = [], x = lng; lng += 0.0005; let d = 0;
    list.forEach(([, mi]) => { const n = Math.max(1, Math.ceil(mi * 4)); for (let i = pts.length ? 1 : 0; i <= n; i++) pts.push([40 + (d + mi * i / n) / 69.05, x]); d += mi; });
    const shape = T.encode(pts); lines.set(x.toFixed(4), list);
    return { trip: { status: 0, units: 'miles', summary: { length: total, time: total * 60 }, legs: [{ shape, summary: {}, maneuvers: [{ begin_shape_index: 0 }] }] } };
  };
  return { asked, io: {
    route: async b => { asked.push(b); const k = R(b); if (!k) return { error_code: 442, error: 'No path' }; const [first, ...more] = [].concat(k), j = make(first); if (b.alternates) j.alternates = more.map(x => make(x)); return j; },
    trace: async b => {
      asked.push(b); const pts = T.decode(b.encoded_polyline), list = lines.get(pts[0][1].toFixed(4)), a = (pts[0][0] - 40) * 69.05, z = (pts[pts.length - 1][0] - 40) * 69.05, may = r => b.costing === 'bus' || r[b.costing === 'auto' ? 'car' : 'truck'] !== false, out = []; let d = 0;
      for (const [r, mi] of list) { const from = Math.max(a, d), to = Math.min(z, d + mi); d += mi; if (to - from < 1e-3) continue; if (!may(r)) { if (b.shape_match === 'edge_walk') return { error_code: 443, error: 'no exact match' }; continue; } out.push({ way_id: r.id, length: to - from, names: r.name ? [r.name] : undefined, road_class: r.cls, use: r.use || 'road', speed_limit: 55 }); }
      return { edges: out, units: 'miles' };
    } } };
}
const A = { name: 'US 1', cls: 'primary', id: 1 }, PKWY = { name: 'Taconic State Parkway', cls: 'trunk', id: 2, truck: false }, STREET = { name: 'Elm Street', cls: 'residential', id: 3, truck: false }, BUSWAY = { name: 'East Busway', cls: 'service_other', id: 4, truck: false, car: false },
  I35 = { name: 'I 35E', cls: 'motorway', id: 5, truck: false }, OPEN = { name: 'US 22', cls: 'trunk', id: 6 }, SLOW = { name: 'Pelham Parkway', cls: 'secondary', id: 7, truck: false };
const ask = async (R, ways, mode) => { const w = router(R, ways), io = T.busIo(w.io), j = await io.route(T.request(stops, T.rig(RIG).options, mode)); return { j, io, asked: w.asked, routes: w.asked.filter(b => b.locations), miles: j.trip && Math.round(j.trip.summary.length) }; };

(async () => {
  // ---- its size ----
  let r = T.rig(RIG); assert.deepEqual(r.options, { height: 3.66, width: 2.59, length: 13.72, weight: 24.49, hazmat: false }, '45 ft and 54,000 lb'); assert.deepEqual(r.assumed, ['width', 'length', 'weight', 'no hazmat']);
  assert.equal(T.rig({ heightIn: 144, bus: true, lengthFt: 60 }).options.length, 18.29, 'an articulated bus is as long as you say'); assert.equal(T.rig({ heightIn: 144 }).options.length, 21.34, 'a truck is still 70 ft');
  assert.equal(T.rig({ bus: true }).ok, false, 'its height is never assumed');

  // ---- an ordinary road: bus mode, and nothing asked in truck mode ----
  const plain = { bus: [[A, 12]], truck: [[A, 14]] }, pick = b => b.costing; let x = await ask(pick, plain);
  assert.equal(x.miles, 12); assert.deepEqual(x.routes.map(b => b.costing), ['bus']); assert.deepEqual(x.routes[0].costing_options, { bus: { height: 3.66, width: 2.59, length: 13.72, weight: 24.49 } }, 'all four sizes, no hazmat'); assert.deepEqual(x.io.busCount, { bus: 1, truck: 0, why: {} });
  x = await ask(pick, plain, { tollFree: true }); assert.equal(x.routes[0].costing_options.bus.exclude_tolls, true, 'still toll-free');

  // ---- closed to trucks: a parkway or freeway is kept closed, a street and an interstate aren't ----
  for (const [road, mi, want, note] of [[PKWY, 5, 20, 'a parkway'], [SLOW, 1, 20, 'a road called a parkway, whatever its class'], [STREET, 1, null, 'a street'], [I35, 5, null, 'an interstate'], [OPEN, 5, null, 'a freeway open to trucks'], [PKWY, 0.05, null, 'crossing one']]) {
    x = await ask(pick, { bus: [[A, 6], [road, mi], [A, 4]], truck: [[A, 20]] }); assert.equal(x.miles, want || Math.round(10 + mi), note); assert.deepEqual(x.routes.map(b => b.costing), want ? ['bus', 'truck'] : ['bus'], note);
    if (want) { assert.deepEqual(x.io.busCount.why, { 'closed-to-trucks': 1 }); assert.equal(x.routes[1].costing_options.truck.length, 13.72, 'the truck route is for the bus’s size'); }
  }
  const long = { bus: [...Array(40).fill([OPEN, 5]), [A, 10], [PKWY, 3]], truck: [[A, 230]] }; x = await ask(pick, long); assert.equal(x.miles, 230, 'found on a long route'); 
  assert.ok(x.asked.filter(b => b.shape_match === 'map_snap').every(b => T.measure(T.decode(b.encoded_polyline)).length < 200000), 'never more than the router matches at once');

  // ---- other choices: only the good ones stay ----
  x = await ask(b => b.costing === 'bus' ? ['bus', 'bad', 'good'] : 'truck', { bus: [[A, 12]], bad: [[A, 2], [PKWY, 9]], good: [[A, 15]], truck: [[A, 14]] }, { alternates: 2 }); assert.deepEqual(x.j.alternates.map(a => Math.round(a.trip.summary.length)), [15]);

  // ---- bus-only roads: asked again without them, and a stop beside one is moved to the street ----
  const lane = { bus: [[A, 5], [BUSWAY, 2], [A, 5]], around: [[A, 13]], truck: [[A, 20]] };
  x = await ask(b => b.costing === 'truck' ? 'truck' : b.exclude_locations ? 'around' : 'bus', lane); assert.equal(x.miles, 13); assert.deepEqual(x.routes.map(b => b.costing), ['bus', 'bus']); assert.equal(x.routes[1].exclude_locations.length, 1); assert.ok(Math.abs(x.routes[1].exclude_locations[0].lat - (40 + 6 / 69.05)) < 0.002, 'the middle of the busway');
  x = await ask(b => b.costing === 'truck' ? 'truck' : 'bus', lane); assert.equal(x.miles, 20, 'no way around in bus mode: truck roads'); assert.equal(x.routes.length, 5);
  x = await ask(b => b.costing === 'truck' ? 'truck' : b.locations[1].lat !== stops[1].lat ? 'street' : 'bus', { bus: [[A, 10], [BUSWAY, 0.1]], street: [[A, 10]], truck: [[A, 20]] }); assert.equal(x.miles, 10, 'the stop was on the busway'); assert.equal(x.routes[1].locations[0].lat, stops[0].lat); assert.equal(x.routes[1].exclude_locations, undefined);

  // ---- not checked is not good enough; a cancelled search stops ----
  let w = router(pick, plain); let io = T.busIo(Object.assign({}, w.io, { trace: async () => { throw Error('down'); } })); await io.route(T.request(stops, r.options)); assert.deepEqual(io.busCount, { bus: 0, truck: 1, why: { unchecked: 1 } });
  w = router(pick, plain); io = T.busIo(Object.assign({}, w.io, { trace: async () => { throw Object.assign(Error('x'), { code: 'cancelled' }); } })); await assert.rejects(io.route(T.request(stops, r.options)), /x/); assert.equal(w.asked.length, 1);
  x = await ask(b => b.costing === 'truck' ? 'truck' : null, plain); assert.equal(x.miles, 14); x = await ask(() => null, plain); assert.equal(x.j.error_code, 442, 'no road for either: the router’s own answer');
  w = router(pick, { bus: [[PKWY, 9]], truck: [[A, 14]] }); io = T.busIo(w.io); await io.route(Object.assign(T.request(stops, r.options), { date_time: { type: 3, value: '2026-12-23T08:00' } })); const b = w.asked.filter(q => q.locations); assert.ok(b[0].date_time && !b[1].date_time, 'hours when trucks are banned don’t bind a bus');

  // ---- the whole planner, through it ----
  w = router(pick, { bus: [[A, 8], [PKWY, 6]], truck: [[A, 14]] }); const to = { lat: 40 + 14 / 69.05, lng: -74 }, got = await T.tripRoads({ stops: [stops[0], to], rig: RIG, tolls: {} }, T.busIo(w.io)); assert.ok(got.ok, JSON.stringify(got)); assert.equal(got.rig.bus, true); assert.ok(got.routes.every(q => q.pieces.every(p => p.name === 'US 1')));

  // ---- a truck, motorhome or towing rig is asked for as before ----
  const t = T.request(stops, T.rig({ heightIn: 162 }).options); assert.equal(t.costing, 'truck'); assert.deepEqual(Object.keys(t.costing_options), ['truck']);

  // ---- saved routes: a bus's old ones no longer fit, everyone else's do ----
  const s = { heightIn: 144, widthIn: 102, lengthFt: 45, weightLb: 40000, hazmat: false }; assert.notEqual(K.sig(s, {}), K.sig({ ...s, bus: true }, {})); assert.equal(K.sig(s, {}), K.sig({ ...s, bus: undefined }, {}));

  // ---- a bus still counts as a straight truck for mileage and size ----
  const c = { use: 'commercial', useType: 'diesel' }; VU.setKind(c, 'bus'); assert.equal(c.largeVehicle, 'straight'); assert.equal(Rig.vehicleClass(c), 'straight'); assert.ok(Rig.needsTruckRoute(c));

  // ---- words ----
  assert.equal(T.busWords('Truck route: get truck routes from Gasket Truck Routes. <a data-truck-open class="truck-low">trucks</a>'), 'Bus route: get bus routes from Gasket Truck Routes. <a data-truck-open class="truck-low">trucks</a>');
  const bus = { truck: { bus: true, bans: { state: 'checked', date: 'x' } } }, tr = { truck: { bans: { state: 'checked', date: 'x' } } }; assert.match(K.bans([bus]).text, /parkways and freeways/); assert.doesNotMatch(K.bans([tr]).text, /bus/i);
  console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
