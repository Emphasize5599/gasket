/* Station scouting: whether a fuel station's layout suits your rig (owner, 2026-12-21: "scout out the best prices like
 * normal, but there needs to be a step kind of like the rest stop step where the user can scout out the stations to see
 * if the layout would be good for their rig (automatically assumed good for known truck stop brands)").
 * An answer belongs to a station AND a rig (the trailers hooked up, or the vehicle alone), so a station that's fine for
 * the car stays usable without the camper. Stations nobody has looked at are "not reviewed", never "good"; a truck-stop
 * brand is assumed good, and says so. Answers live in settings (S.stationLayout), so they're backed up with them.
 * S.stationLayout = { rigKey: { name, list: [{ id, name, address, brand, lat, lng, v: 'good' | 'bad', t }] } }
 * Pure: runs in the page and in Node (tests). */
(function initStationScout(root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, Rooms = node ? require('./restrooms') : root.Restrooms;
  var SAME_MI = 0.05;

  function hooked(car) { var t = car && car.tires; return t && t.towMode ? (t.trailers || []).filter(function (x) { return x && x.hooked; }) : []; }
  /** The rig an answer is for: {key, name, towing}. Trailer ids are only unique within a vehicle, so the key has both. */
  function rig(car) {
    var tr = hooked(car), id = car && car.id || 'car';
    return { key: id + '|' + tr.map(function (x) { return x.id; }).sort().join('+'), towing: tr.length > 0,
      name: tr.length ? tr.map(function (x) { return x.name || 'Trailer'; }).join(' + ') : 'your vehicle alone' };
  }
  /** Is station scouting part of this trip? A hooked trailer turns it on; the trip's switch does without one. Fuel only. */
  function on(kind, car, trip) { return kind === 'gas' && (hooked(car).length > 0 || !!(trip && trip.stationScout === true)); }

  function miles(a, b) {
    var r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2), y = Math.sin((b.lng - a.lng) * r / 2);
    return 7917.5 * Math.asin(Math.min(1, Math.sqrt(x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y)));
  }
  function plain(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** The same station, also when another source lists it under another id. Unbranded neighbors need the same name. */
  function same(a, b) {
    if (!a || !b) return false;
    if (a.id && a.id === b.id) return true;
    if (![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite) || miles(a, b) >= SAME_MI) return false;
    var brand = a.brand && a.brand !== 'other' && a.brand === b.brand;
    return brand || !!plain(a.name) && plain(a.name) === plain(b.name);
  }

  function rows(S, key) { var r = S && S.stationLayout && S.stationLayout[key]; return r && Array.isArray(r.list) ? r.list : []; }
  /** Your answer for a station with this rig: 'good', 'bad' or null. */
  function answer(S, key, st) { var hit = rows(S, key).filter(function (e) { return same(e, st); })[0]; return hit ? hit.v : null; }
  /** A station's standing: {v: 'good' | 'bad' | 'none', why: 'you' | 'brand' | 'none', chain}. */
  function status(S, key, st) {
    var a = answer(S, key, st); if (a) return { v: a, why: 'you' };
    var k = Rooms ? Rooms.chainOf(st && st.name, st && st.website) : '', c = k && Rooms.CHAINS.filter(function (x) { return x.k === k; })[0];
    return c && c.truck ? { v: 'good', why: 'brand', chain: c.name } : { v: 'none', why: 'none' };
  }
  /** Records an answer (v null = take it back). */
  function set(S, r, st, v, now) {
    var all = S.stationLayout && typeof S.stationLayout === 'object' && !Array.isArray(S.stationLayout) ? S.stationLayout : {};
    var list = rows(S, r.key).filter(function (e) { return !same(e, st); });
    if (v === 'good' || v === 'bad') list = list.concat([{ id: st.id, name: st.name || '', address: st.address || '', brand: st.brand || '', lat: st.lat, lng: st.lng, v: v, t: now || Date.now() }]);
    all = Object.assign({}, all);
    if (list.length) all[r.key] = { name: r.name, list: list }; else delete all[r.key];
    S.stationLayout = all;
  }
  /** Ids of the candidates' stations you've ruled out for this rig: Trip.plan's skipStations. */
  function skip(S, key, cands) {
    var bad = rows(S, key).filter(function (e) { return e.v === 'bad'; }), out = {};
    if (bad.length) (cands || []).forEach(function (c) { var st = c && c.station; if (st && !out[st.id] && bad.some(function (e) { return same(e, st); })) out[st.id] = 1; });
    return Object.keys(out);
  }
  /** Adds answers from a data export; an answer already here wins. Anything malformed is left out. */
  function merge(S, incoming) {
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return 0;
    var n = 0;
    Object.keys(incoming).forEach(function (key) {
      var r = incoming[key]; if (key === '__proto__' || !r || !Array.isArray(r.list)) return;
      r.list.forEach(function (e) {
        if (!e || typeof e.id !== 'string' || !Number.isFinite(e.lat) || !Number.isFinite(e.lng) || e.v !== 'good' && e.v !== 'bad' || answer(S, key, e)) return;
        set(S, { key: key, name: String(r.name || '') }, { id: e.id, name: String(e.name || ''), address: String(e.address || ''), brand: String(e.brand || ''), lat: e.lat, lng: e.lng }, e.v, +e.t || undefined); n++;
      });
    });
    return n;
  }
  /** What changed between two plans of the same trip. a, b: {stops: [cand…], totals, minutes}. Money counts the fuel left
   *  in the tank at the end (totals.net), so a plan that just arrives fuller doesn't look dearer. */
  function change(a, b) {
    if (!a || !b) return null;
    var has = function (list, c) { return list.some(function (x) { return same(x.station, c.station); }); };
    return { out: a.stops.filter(function (c) { return !has(b.stops, c); }).map(function (c) { return c.station; }),
      in: b.stops.filter(function (c) { return !has(a.stops, c); }).map(function (c) { return c.station; }),
      cost: Math.round((b.totals.net - a.totals.net) * 100) / 100, minutes: Math.round(b.minutes - a.minutes) };
  }

  var api = { hooked: hooked, rig: rig, on: on, same: same, answer: answer, status: status, set: set, skip: skip, merge: merge, change: change };
  if (node) module.exports = api;
  root.StationScout = api;
})(typeof window !== 'undefined' ? window : globalThis);
