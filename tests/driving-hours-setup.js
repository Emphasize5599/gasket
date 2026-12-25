// The truck-roads fixture with a semi, a 900-mile trip ('long', a mile a minute on the truck router), fuel stations on the way,
// and rest areas and truck stops in the saved inventories (for driving-hours-ui). Nothing is read from the internet.
module.exports = async (p, dark) => {
  await require('./truck-roads-setup')(p, dark);
  await p.evaluate(() => {
    const A = __app, T = Trip, MI = 1609.344, lng = mi => -92 + mi / 56.6, now = Date.now(), c = Garage.car();
    __v.status = { ok: true, data: { state: 'ready' } }; c.largeVehicle = 'semi'; c.tires = Object.assign({}, c.tires, { towMode: false, trailers: [] }); c.tank = 60; c.obs = { city: 8, hwy: 8 }; A.S.googleTraffic = false; A.S.hereTraffic = false; A.S.trip.trafficForecast = false;
    A.S.trip.restroomPrefer = false; A.S.trip.fuel = { mode: 'pct', pct: '100' }; window.PointZone = { resolve: () => 'America/Chicago' };
    const pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(900) }], raw = { description: 'Highway', distanceMeters: 900 * MI, duration: '54000s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 900 * MI, duration: '54000s', steps: [] }] };
    const s = (mi, price, name, brand) => ({ id: 'm' + mi, name, address: 'Exit ' + mi + ', Somewhere, AR', brand, lat: 35.004, lng: lng(mi), prices: { regular: { price, updated: now } } });
    // all Exxon: the only brand the made-up station search answers for
    window.__stations = [s(90, 3, 'Corner Exxon', 'exxon'), s(420, 2.8, 'Exxon Travel Plaza', 'exxon'), s(560, 3.4, 'Ridge Truck Stop Exxon', 'exxon'), s(760, 2.9, 'Hilltop Exxon', 'exxon')];
    A.KV.put('trips', 'trip|long', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Dock', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { from: 'Home', to: 'Dock', fuel: { mode: 'pct', pct: '100' }, altCompare: false }, stations: { kind: 'gas', official: __stations, google: [{ k: 0, list: [] }] }, savedT: now });
    A.KV.put('trips', 'index', [{ id: 'long', title: 'Long haul', t: now, mi: 900 }]); StationStore.observe(__stations, 'gas', null);
    const area = (id, mi, name, more) => Object.assign({ id, name, lat: 35.003, lng: lng(mi), kind: 'rest_area', vehicles: {}, amenities: {}, source: 'USDOT/BTS NTAD', checkedAt: now }, more);
    window.__places = [area('ntad:0', 250, 'Creek Rest Area', { truckSpaces: 9 }), area('ntad:1', 512, 'Prairie Rest Area', { truckSpaces: 12 }), area('ntad:2', 595, 'Valley Rest Area', { truckSpaces: 30 }), area('ntad:3', 632, 'Summit Rest Area', { truckSpaces: 18 }), area('ntad:4', 640, 'Car Park Rest Area', { truckSpaces: 0 })];
    A.KV.put('restplaces', 'national', __places); const fetch = A.N.fetchJson; window.__rv = 0; A.N.fetchJson = (id, u) => { if (/rvparky/.test(u)) { __rv++; onNativeResult(id, { body: JSON.stringify({ locations: [] }) }); } else fetch(id, u); };
    A.save();
  });
};
