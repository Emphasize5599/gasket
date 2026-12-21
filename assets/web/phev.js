/* Plug-in hybrids (TODO 3, Garage side). Pure: tests/phev.test.js feeds it real fueleconomy.gov records.
 *
 * Data contract for trip planning (car.phev; any field may be null = unknown, the planner falls back):
 *   evRangeMi    electric miles on a full battery (EPA rangeA, or your number)
 *   kwhPer100mi  electricity while driving on the battery, kWh per 100 mi from the wall (EPA combE; charging losses included)
 *   usableKwh    usable battery (your number; the EPA doesn't publish battery sizes)
 *   blended      true = the engine can start while the battery still has charge (EPA phevBlended), false = all-electric
 *   csMpg        gas mileage once the battery is used up (EPA comb08, the charge-sustaining test)
 *   charge240h   hours for a full charge at 240 V (EPA charge240)
 * Kept on the car: car.phevEpa (what the EPA says; replaced on every EPA match), car.phevUser {usableKwh, evRangeMi}
 * (your overrides; kept through VIN / EPA refreshes of the same car), car.phev (what trips use: the two merged; only
 * set once the car is set up as a plug-in hybrid, never silently). No DC fast charging fields: not wanted. */
(function (root) {
  'use strict';
  var FIELDS = ['evRangeMi', 'kwhPer100mi', 'usableKwh', 'blended', 'csMpg', 'charge240h'];
  function num(x) { if (x == null || x === '') return null; var n = +x; return Number.isFinite(n) && n > 0 ? n : null; }
  // (the EPA files the Lamborghini Revuelto and Temerario under "Hybrid", with a 240 V charging time: they plug in)
  function isPhev(v) { return !!v && (/plug-?in/i.test(String(v.atvType || '')) || /^hybrid$/i.test(String(v.atvType || '')) && +v.charge240 > 0); }
  /* The EPA list's plug-in hybrids (phevlist-data.js): fueleconomy.gov's own menus don't say which vehicles plug in.
   * known(year, make, model): 'all' = every version of that model year plugs in, 'some' = only some do, '' = none known.
   * knownId(id): that EPA version plugs in. Vehicles newer than the list aren't known. */
  var byModel = null, byId = null;
  function index() {
    if (byModel) return; byModel = {}; byId = {};
    var rows = root.PHEV_ROWS || {};
    Object.keys(rows).forEach(function (k) { rows[k].forEach(function (r) { byModel[Math.abs(r[0]) + '|' + k.toLowerCase()] = r[0] < 0 ? 'some' : 'all'; r.slice(1).forEach(function (id) { byId[id] = true; }); }); });
  }
  function known(year, make, model) { index(); return byModel[[+year, make, model].join('|').toLowerCase()] || ''; }
  function knownId(id) { index(); return !!byId[String(id)]; }
  /** Makes with a known plug-in hybrid that year (a make can have nothing else: Karma, Polestar 1). */
  function makeKnown(year, make) { index(); var a = +year + '|' + String(make).toLowerCase() + '|'; return Object.keys(byModel).some(function (k) { return k.indexOf(a) === 0; }); }
  // a fueleconomy.gov vehicle record (web service or the archived CSV: every value may be a string) -> the EPA's fields
  function fromEpa(v) {
    if (!isPhev(v)) return null;
    var b = String(v.phevBlended == null ? '' : v.phevBlended).toLowerCase();
    return {
      evRangeMi: num(v.rangeA),
      kwhPer100mi: num(v.combE),
      usableKwh: null,
      blended: b === 'true' ? true : b === 'false' ? false : null,
      csMpg: num(v.comb08),
      charge240h: num(v.charge240)
    };
  }
  // your overrides: only the battery and the electric range, positive numbers; anything else is dropped
  function cleanUser(u) {
    var o = {}; if (!u) return o;
    var k = num(u.usableKwh), r = num(u.evRangeMi);
    if (k != null && k <= 200) o.usableKwh = Math.round(k * 10) / 10;
    if (r != null && r <= 500) o.evRangeMi = Math.round(r);
    return o;
  }
  function effective(epa, user) {
    var out = {}, e = epa || {}, u = cleanUser(user);
    FIELDS.forEach(function (k) { out[k] = e[k] == null ? null : e[k]; });
    if (u.usableKwh != null) out.usableKwh = u.usableKwh;
    if (u.evRangeMi != null) out.evRangeMi = u.evRangeMi;
    return out;
  }
  /* After an EPA match (VIN or menus): record what the EPA says and keep the car's overrides.
   * setUp: the car is (or is being added as) a plug-in hybrid. Returns 'set' | 'offer' | 'none'.
   * Never sets car.phev on a car that wasn't set up: that's the offer (accept() does it). */
  function applyRecord(car, v, opts) {
    var o = opts || {}, epa = fromEpa(v);
    if (o.newIdentity) delete car.phevUser;     // a different car: its overrides don't carry over
    if (!epa) { delete car.phevEpa; delete car.phev; return 'none'; }
    car.phevEpa = epa;
    if (o.setUp || car.phev) { car.phev = effective(epa, car.phevUser); return 'set'; }
    return offerable(car) ? 'offer' : 'none';
  }
  // a saved car the EPA calls a plug-in hybrid, not set up as one, and the offer not turned down for this EPA version
  function offerable(car) { return !!(car && car.phevEpa && !car.phev && !(car.phevDeclined != null && String(car.phevDeclined) === String(car.epaId || ''))); }
  function accept(car) { if (!car || !car.phevEpa && car.addMode !== 'custom') return false; car.phev = effective(car.phevEpa, car.phevUser); delete car.phevDeclined; return true; }
  function decline(car) { if (car) car.phevDeclined = String(car.epaId || ''); }
  // one override changed (blank = back to the EPA's)
  function setUser(car, key, value) {
    if (key !== 'usableKwh' && key !== 'evRangeMi') return;
    var u = Object.assign({}, car.phevUser); u[key] = value; u = cleanUser(u);
    if (Object.keys(u).length) car.phevUser = u; else delete car.phevUser;
    if (car.phev) car.phev = effective(car.phevEpa, car.phevUser);
  }
  // rough battery energy the EPA numbers imply (wall energy for the electric range: a hint, never stored as usableKwh)
  function impliedKwh(epa) { return epa && epa.evRangeMi && epa.kwhPer100mi ? Math.round(epa.evRangeMi * epa.kwhPer100mi / 10) / 10 : null; }
  root.PHEV = { FIELDS: FIELDS, isPhev: isPhev, known: known, knownId: knownId, makeKnown: makeKnown, fromEpa: fromEpa, effective: effective, cleanUser: cleanUser, applyRecord: applyRecord,
    offerable: offerable, accept: accept, decline: decline, setUser: setUser, impliedKwh: impliedKwh };
})(typeof window !== 'undefined' ? window : globalThis);
