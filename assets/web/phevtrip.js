/* Plug-in hybrid trip math (pure; Node + browser). TODO 3, 0.0.647.
 * The owner's rules:
 *  - The car does what it does by itself: battery first (charge-depleting) down to its floor, then hybrid
 *    (charge-sustaining) at csMpg. Gasket never tells the driver to switch modes.
 *  - Fuel stops are planned on the gas tank alone, as if the battery were empty (tripui feeds the planner csMpg):
 *    electric miles lower the cost, never stretch the gap between stops.
 *  - Electric range shrinks with highway speed, the trip's weather (AuxLoad, the EV heater model) and `blended`.
 *  - Only destination / overnight-stop charging: a full refill when the stay is at least charge240h, else a share
 *    in proportion to the stay. No charging stops along the way, no DC fast charging.
 *  - A Hold-mode tip (never in the plan or the totals) when a leg ends in city-like driving on gas.
 * Garage contract: car.phev = { evRangeMi, kwhPer100mi, usableKwh, blended, csMpg, charge240h }, any field null;
 * S.homeKwhPrice in $/kWh. No car.phev = a gas car, as before. */
(function initPhevTrip(root) {
  'use strict';
  var AUX = root && root.AuxLoad || (typeof module !== 'undefined' && module.exports ? require('./auxload.js') : null);
  // Fill-ins (labeled, not measured for any one car): when the car doesn't say
  var KWH_PER_MI = 0.33;      // a typical PHEV's EPA combined label
  var L2_KW = 6;              // what a Level 2 (240 V) plug puts in, per hour, if charge240h is unknown
  var BLENDED = 0.85;         // blended cars use some engine power while depleting: less battery-only range
  var CITY_MPH = 40;          // a stretch under this average is city-like
  var HOLD_MIN_SAVE = 0.2;    // smaller tips aren't worth a line
  var KWH_PRICE = 0.18;       // $/kWh only if S.homeKwhPrice is missing: Garage's own default
  function num(x) { x = x == null || x === '' ? NaN : +x; return Number.isFinite(x) && x > 0 ? x : null; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function lerp(x, xs, ys) { if (x <= xs[0]) return ys[0]; for (var i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[ys.length - 1]; }

  /** The car's plug-in facts, with fallbacks; null for a car without car.phev or without any battery size.
   *  Reads car.phev only (Garage's effective values). usableKwh is null unless the owner typed it (the EPA has no
   *  battery size): it is then evRangeMi × kwhPer100mi / 100. */
  function cfg(car) {
    var p = car && car.phev; if (!p || typeof p !== 'object') return null;
    var range = num(p.evRangeMi), usable = num(p.usableKwh), per = num(p.kwhPer100mi), kpm = per ? per / 100 : range && usable ? usable / range : KWH_PER_MI;
    if (!usable && range) usable = range * kpm;
    if (!range && usable) range = usable / kpm;
    if (!usable) return null;
    var h = num(p.charge240h);
    return { evRangeMi: range, usableKwh: usable, kwhPerMi: kpm, blended: p.blended === true, csMpg: num(p.csMpg), charge240h: h || usable / L2_KW,
      assumed: { kwhPerMi: !per && !(range && num(p.usableKwh)), charge240h: !h } };
  }
  function on(car) { return !!cfg(car); }
  /** Battery share at the start: 'full' (charged overnight, the default), 'part' (pct), 'empty'. */
  function startShare(trip) {
    var s = trip && trip.phevStart;
    if (s === 'empty') return 0;
    if (s === 'part') { var p = +trip.phevStartPct; return Number.isFinite(p) ? clamp(p, 0, 100) / 100 : .5; }
    return 1;
  }
  /** Speed factor on the label's kWh per mile (label ≈ 55 % city / 45 % highway): aero grows with speed. Fill-in. */
  function speedFactor(mph) { return lerp(+mph || 45, [25, 45, 55, 65, 75, 85], [.85, .92, 1, 1.15, 1.35, 1.55]); }
  /** Cabin heat or A/C above the mild baseline (AuxLoad, the EV model), as kWh per mile at this speed. */
  function auxPerMi(tC, mph, car) {
    if (!AUX || tC == null || !Number.isFinite(+tC)) return 0;
    var kw = Math.max(0, AUX.settled(+tC, { heatPump: !!(car && car.heatPump) }, 'mid') - AUX.settled(20, { heatPump: !!(car && car.heatPump) }, 'mid'));
    return kw / Math.max(10, +mph || 45);
  }
  /** kWh per mile while depleting, at a speed and temperature. */
  function kwhPerMi(c, mph, tC, car) { return (c.kwhPerMi * speedFactor(mph) + auxPerMi(tC, mph, car)) / (c.blended ? BLENDED : 1); }
  /** Electric range for a steady speed and temperature (shown to the driver). */
  function range(c, mph, tC, car) { return c.usableKwh / kwhPerMi(c, mph, tC, car); }
  /** Temperature (°C) at a mile and moment, from RouteWx points [{mi, hours: [[ms, °C], …]}]; null without data. */
  function tempAt(weather, mi, at) {
    if (!weather || !weather.length) return null;
    var best = null; weather.forEach(function (p) { if (p.hours && p.hours.length && (!best || Math.abs(p.mi - mi) < Math.abs(best.mi - mi))) best = p; });
    if (!best) return null;
    var h = best.hours, pick = h[0]; for (var i = 1; i < h.length; i++) if (Math.abs(h[i][0] - at) < Math.abs(pick[0] - at)) pick = h[i];
    return Number.isFinite(at) && Math.abs(pick[0] - at) > 6 * 3600000 ? null : pick[1];
  }
  /** Battery refill at a plug for a stay (hours; null = unknown, counted as overnight): share of the usable battery. */
  function refillShare(c, stayH) { if (stayH == null || !Number.isFinite(stayH)) return 1; return clamp(stayH / c.charge240h, 0, 1); }

  /**
   * Split the drive into battery and gas miles.
   * o: { segs: [{from, to, mph, gpm}] (the route model, gpm at csMpg), stops: [{mi, plug, stayH, label, end}] (each
   *   destination / rest stop, in order), start: battery share 0..1, temp(mi) → °C or null, car }
   * → { evMi, gasMi, kwh, gasGal, onlyGal (gas if the battery were empty), startKwh (the charge you leave with), legs: [{from, to, evMi, gasMi, kwh, gasGal,
   *    arriveShare, cityMi, cityGasMi, hwyEvMi, cityGpm, hwyGpm, cityKpm, hwyKpm}], refills: [{mi, label, kwh, share, assumed}] }
   */
  function split(c, o) {
    var segs = (o.segs || []).filter(function (s) { return s.to > s.from; }), stops = (o.stops || []).slice().sort(function (a, b) { return a.mi - b.mi; });
    var total = segs.length ? segs[segs.length - 1].to : 0, kwh = clamp(+o.start, 0, 1) * c.usableKwh, legs = [], refills = [], from = 0;
    var bounds = stops.filter(function (s) { return s.mi > 0 && s.mi < total; }).map(function (s) { return s.mi; }).concat([total]);
    bounds.forEach(function (to, li) {
      var leg = { from: from, to: to, evMi: 0, gasMi: 0, kwh: 0, gasGal: 0, pieces: [] };
      segs.forEach(function (s) {
        var a = Math.max(from, s.from), b = Math.min(to, s.to); if (b <= a) return;
        var len = b - a, t = o.temp ? o.temp((a + b) / 2) : null, kpm = kwhPerMi(c, s.mph, t, o.car), ev = Math.min(len, kwh / kpm);
        kwh = Math.max(0, kwh - ev * kpm); leg.evMi += ev; leg.kwh += ev * kpm; leg.gasMi += len - ev; leg.gasGal += (len - ev) * s.gpm;
        leg.pieces.push({ from: a, to: b, mph: s.mph, gpm: s.gpm, kpm: kpm, evMi: ev });
      });
      leg.arriveShare = kwh / c.usableKwh;
      Object.assign(leg, hold(leg));
      delete leg.pieces; legs.push(leg);
      var stop = stops.find(function (s) { return Math.abs(s.mi - to) < 1e-6; });
      if (stop && to < total && stop.plug) {
        var share = refillShare(c, stop.stayH), add = Math.min(c.usableKwh - kwh, share * c.usableKwh);
        kwh += add; refills.push({ mi: to, label: stop.label || '', kwh: add, share: share, assumed: stop.stayH == null });
      }
      from = to;
    });
    var out = { evMi: 0, gasMi: 0, kwh: 0, gasGal: 0, onlyGal: 0, startKwh: clamp(+o.start, 0, 1) * c.usableKwh, legs: legs, refills: refills };
    legs.forEach(function (l) { out.evMi += l.evMi; out.gasMi += l.gasMi; out.kwh += l.kwh; out.gasGal += l.gasGal; });
    segs.forEach(function (s) { out.onlyGal += (s.to - s.from) * s.gpm; });
    return out;
  }
  // The leg's last stretch: city-like pieces at its end (≤ 30 mi), and whether the battery was gone by then while
  // highway miles earlier in the leg ran on it (what Hold mode would swap).
  function hold(leg) {
    var city = 0, cityGas = 0, cg = 0, ck = 0, hwyEv = 0, hg = 0, hk = 0, hm = 0, i;
    for (i = leg.pieces.length - 1; i >= 0 && city < 30; i--) {
      var p = leg.pieces[i]; if (p.mph >= CITY_MPH) break;
      var len = Math.min(p.to - p.from, 30 - city), gas = Math.min(len, (p.to - p.from) - p.evMi);
      city += len; cityGas += Math.max(0, gas); cg += len * p.gpm; ck += len * p.kpm;
    }
    var cityFrom = leg.to - city;
    leg.pieces.forEach(function (p) { if (p.to <= cityFrom && p.mph >= CITY_MPH) { hwyEv += p.evMi; hm += p.to - p.from; hg += (p.to - p.from) * p.gpm; hk += (p.to - p.from) * p.kpm; } });
    return { cityMi: city, cityGasMi: cityGas, hwyEvMi: hwyEv, cityGpm: city ? cg / city : 0, cityKpm: city ? ck / city : 0, hwyGpm: hm ? hg / hm : 0, hwyKpm: hm ? hk / hm : 0 };
  }
  /** Hold-mode tips: [{leg, miles, save}] for legs ending in city driving on gas after highway battery miles. */
  function holdTips(sp, gasPrice, kwhPrice) {
    var out = []; if (!(gasPrice > 0)) return out; kwhPrice = kwhPrice > 0 ? kwhPrice : KWH_PRICE;
    sp.legs.forEach(function (l, i) {
      var mi = Math.min(l.cityGasMi, l.hwyEvMi); if (!(mi > 0.5)) return;
      var perMi = (l.cityGpm * gasPrice - l.cityKpm * kwhPrice) - (l.hwyGpm * gasPrice - l.hwyKpm * kwhPrice), save = mi * perMi;
      if (save >= HOLD_MIN_SAVE) out.push({ leg: i, miles: mi, save: save });
    });
    return out;
  }
  /** Cost split. gasPrice: $/gal the plan values gas at; kwhPrice: S.homeKwhPrice. Every kWh the battery spends is
   *  billed at the home rate, the charge you leave with too (it was bought at home before the trip). displaced: the gas
   *  the battery miles saved; per mile on the battery: elecPerMi vs gasPerMi; breakEven: the $/kWh where they match. */
  function cost(sp, gasPrice, kwhPrice) {
    var k = kwhPrice > 0 ? kwhPrice : KWH_PRICE, gas = sp.gasGal * gasPrice, elec = sp.kwh * k, only = sp.onlyGal * gasPrice, displaced = only - gas;
    return { gas: gas, electricity: elec, total: gas + elec, gasOnly: only, saved: only - gas - elec, kwhPrice: k, displaced: displaced,
      elecPerMi: sp.evMi > 0 ? elec / sp.evMi : null, gasPerMi: sp.evMi > 0 ? displaced / sp.evMi : null, breakEven: sp.kwh > 0 ? displaced / sp.kwh : null };
  }
  /** The car model the fuel planner uses: city/highway scaled so the combined mpg is csMpg (no csMpg = unchanged). */
  function gasModel(m, c) {
    if (!m || !c || !c.csMpg) return m;
    var comb = m.comb || 1 / (.55 / m.city + .45 / m.hwy), k = c.csMpg / comb;
    return Object.assign({}, m, { city: m.city * k, hwy: m.hwy * k, comb: c.csMpg });
  }
  var api = { cfg: cfg, on: on, startShare: startShare, speedFactor: speedFactor, auxPerMi: auxPerMi, kwhPerMi: kwhPerMi, range: range, tempAt: tempAt,
    refillShare: refillShare, split: split, holdTips: holdTips, cost: cost, gasModel: gasModel,
    KWH_PER_MI: KWH_PER_MI, L2_KW: L2_KW, BLENDED: BLENDED, CITY_MPH: CITY_MPH, KWH_PRICE: KWH_PRICE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PhevTrip = api;
})(typeof window !== 'undefined' ? window : this);
