// The app with a hooked trailer, a made-up truck router and Google, and two trips saved on car roads (for truck-roads*-ui).
// window.__v steers the router: status, mode ('ok', 'outside', 'down', 'none'), ban; it keeps every question in bodies.
const fs = require('node:fs'), path = require('node:path'), { pathToFileURL } = require('node:url');
module.exports = async (p, dark) => {
  p.setDefaultTimeout(+process.env.TRUCK_WAIT || 20000); await p.route(/^https?:\/\//, r => r.abort());
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href); await require('./onboarding-ui')(p); await p.evaluate(fs.readFileSync('tests/trip_mocks.js', 'utf8'));
  await p.evaluate(dark => {
    const A = __app, T = Trip, R = TruckRoute, MI = 1609.344, lng = mi => -92 + mi / 56.6; window.__opened = []; A.N.openUrl = u => __opened.push(u); if (dark) document.documentElement.dataset.theme = 'dark';
    // one straight road, or with `bend` (degrees north) a way around between 30% and 70%
    const line = (a, b, bend) => { const n = Math.max(2, Math.ceil(Math.abs(b.lon - a.lon) * 56.6 * 4)), o = []; for (let i = 0; i <= n; i++) { const f = i / n; o.push([a.lat + (b.lat - a.lat) * f + (bend || 0) * Math.max(0, Math.min(1, (f - 0.3) * 20, (0.7 - f) * 20)), a.lon + (b.lon - a.lon) * f]); } return o; }, miles = pts => R.measure(pts).length / MI;
    window.__v = { status: { ok: false, code: 'setup' }, bodies: [], mode: 'ok', ban: false };
    const trip = (L, bend) => { const legs = L.slice(1).map((x, i) => ({ shape: R.encode(line(L[i], x, bend)), summary: {}, maneuvers: [{ begin_shape_index: 0 }] })), m = legs.reduce((n, l) => n + miles(R.decode(l.shape)), 0); return { status: 0, units: 'miles', summary: { length: m, time: m * 60, has_toll: false }, legs }; };
    // what the truck map says about roads closed to trucks: __v.bans, or null for an app that doesn't say
    __v.bans = 'checked'; Companion.valhalla = async (s, what, body) => { const r = await answer(s, what, body); if (r.data && r.data.trip && __v.bans) r.data = Object.assign({ gasket: { truckBans: { state: __v.bans, date: __v.bans === 'checked' ? '2026-12-23' : null, message: null } } }, r.data); return r; };
    const answer = async (s, what, body) => {
      if (what === 'status') return __v.status;
      if (what === 'route') {
        __v.bodies.push(body); if (__v.mode === 'outside') return { ok: false, code: 'valhalla_area', error: 'Off the map' }; if (__v.mode === 'down') return { ok: false, code: 'network', error: 'No answer' };
        if (__v.mode === 'none' || __v.ban && body.date_time) return { ok: false, code: 'valhalla_error', error: 'No path', data: { error_code: 442, error: 'No path' } };
        const d = { trip: trip(body.locations) }; if (body.alternates) d.alternates = [{ trip: trip(body.locations, 0.12) }]; return { ok: true, data: d };
      }
      const pts = R.decode(body.encoded_polyline); return { ok: true, data: { units: 'miles', edges: [{ length: miles(pts), use: 'road', names: [pts.some(q => q[0] > 35.05) ? 'US 64' : 'US 70'], speed_limit: 55, toll: false, road_class: __v.small && !pts.some(q => q[0] > 35.05) ? 'tertiary' : 'primary', traversability: 'both', end_node: { intersecting_edges: [] } }] } };
    };
    Object.defineProperty(window, '__gmapsAnswer', { get() { const q = new URL(__gmapsUrl).searchParams, x = s => { const [a, b] = s.split(',').map(Number); return { lat: a, lon: b }; }; if (!q.get('origin')) return { routes: [{ via: 'I-40', pts: line({ lat: 35, lon: -92 }, { lat: 35, lon: lng(300) }), miles: 300, minutes: 280, tolls: false }] }; const P = [q.get('origin'), ...(q.get('waypoints') || '').split('|').filter(Boolean), q.get('destination')].map(x), pts = [].concat(...P.slice(1).map((b, i) => line(P[i], b))); return { routes: [{ via: 'I-40', pts, miles: miles(pts), minutes: 60, tolls: false }] }; } });
    A.S.companionUrl = 'https://umbrel.test:8421'; A.S.companionToken = 't';
    Object.assign(A.S.trip, { fuel: { mode: 'miles', miles: '150' }, milesLeft: '150', bufferMi: 15, bufferFloor: 15, maxDetourMin: 10, altCompare: false, tankPrice: '3.50', departNow: true, fillUp: true, topUpMi: 20, topUpMi20: true, arrivals: {}, restroomPrefer: false });
    A.S.limitLookup = false; Garage.speedFn = () => null; A.S.tripDefaults = TripPrefs.read(A.S);
    const c = Garage.car(); c.obs = { city: 33, hwy: 33 }; c.tires = Object.assign({}, c.tires, { towMode: true, rigs: { tr1: { weightLb: 9000, towMpg: 38, towMph: 65, towCityMpg: 29 } }, trailers: [{ id: 'tr1', name: 'Camper', shape: 'open', hooked: true, axles: 2, per: 2 }] });
    window.__rig = { heightIn: 162, widthIn: 102, lengthFt: 50, weightLb: 20000, hazmat: false, propane: false, missing: [], estimated: [] }; window.Rig = Object.assign({}, window.Rig, { of: () => __rig });
    const bs = [[35, 200, 380, 'CEDAR CREEK RD', 'COUNTY LINE RD']], open = LowBridges.open; LowBridges.open = () => { let la = 0; return open({ date: '2025-08-11', maxCm: 460, text: bs.map(b => { const l = Math.round(b[0] * 1e5), s = [(l - la).toString(36), Math.round(lng(b[1]) * 1e5).toString(36), b[2], 20, b[3], b[4]].join('|'); la = l; return s; }).join('~') }); };
    // railroad bridges: __rail([[mile, cm or 0 when not known, road, flags]]); none until a test asks
    const openRail = RailBridges.open, b36 = n => Math.round(n).toString(36), db = {}; window.__rail = list => { let la = 0; Object.assign(db, openRail({ date: '2026-12-22', maxCm: 460, state: '', fra: '', osm: list.concat([[3000, 0, 'Far Road']]).map(b => { const l = 35e5, s = [b36(l - la), b36(lng(b[0]) * 1e5), b[1] ? b36(b[1] / 0.254) : '', b[3] || '', b36(18), '0', b[2]].join('|'); la = l; return s; }).join('~') })); }; __rail([]); RailBridges.open = () => window.__noRail ? null : db;
    const pts = [{ lat: 35, lng: -92 }, { lat: 35, lng: lng(300) }], now = Date.now(), raw = { description: 'Highway', distanceMeters: 300 * MI, duration: '16600s', polyline: { encodedPolyline: T.encodePolyline(pts) }, legs: [{ distanceMeters: 300 * MI, duration: '16600s', steps: [] }] };
    const s = (id, mi, price, name, brand) => ({ id, name, address: 'Exit ' + mi + ', Somewhere, AR', brand, lat: 35.004, lng: lng(mi), prices: { regular: { price, updated: now } } });
    A.KV.put('trips', 'trip|old', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Away', ...pts[1] }] }, alts: [raw], altSel: 0, altSure: true, trip: { from: 'Home', to: 'Away', fuel: A.S.trip.fuel, altCompare: false }, stations: { kind: 'gas', official: [s('m100', 100, 2.9, 'Corner Exxon', 'exxon'), s('m110', 110, 3.1, 'Hilltop Shell', 'shell')], google: [{ k: 0, list: [] }] }, savedT: now });
    const half = k => ({ description: 'Highway', distanceMeters: 150 * MI, duration: '8300s', polyline: { encodedPolyline: T.encodePolyline([{ lat: 35, lng: lng(150 * k) }, { lat: 35, lng: lng(150 * k + 150) }]) }, legs: [{ distanceMeters: 150 * MI, duration: '8300s', steps: [] }] });
    A.KV.put('trips', 'trip|three', { route: { stops: [{ label: 'Home', ...pts[0] }, { label: 'Middle', lat: 35, lng: lng(150) }, { label: 'Away', ...pts[1] }], legs: [{ alts: [half(0)], sel: 0 }, { alts: [half(1)], sel: 0 }] }, alts: [T.joinRoutes([half(0), half(1)])], altSel: 0, altSure: true, trip: { from: 'Home', to: 'Away', via: ['Middle'], fuel: A.S.trip.fuel, altCompare: false }, stations: { kind: 'gas', official: [s('m100', 100, 2.9, 'Corner Exxon', 'exxon'), s('m110', 110, 3.1, 'Hilltop Shell', 'shell')], google: [{ k: 0, list: [] }] }, savedT: now });
    A.KV.put('trips', 'index', [{ id: 'old', title: 'Old fixture', t: now, mi: 300 }, { id: 'three', title: 'Three stops', t: now - 1, mi: 300 }]); A.save();
    StationStore.observe([s('m100', 100, 2.9, 'Corner Exxon', 'exxon'), s('m110', 110, 3.1, 'Hilltop Shell', 'shell')], 'gas', null);   // known by place, for roads not searched before
  }, dark);
};
