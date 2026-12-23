/* Towing on a gas or diesel trip: which mileage counts, and saying so in plain words. The fuel calculation is loadfuel.js;
 * Trip.loaded (trip.js) is the one place a trip model gets it. Rules and numbered assumptions: docs/TOWING_RANGE.md.
 * Pure: no page, no network; also runs in Node. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, LF = function () { return root.LoadFuel || (node ? require('./loadfuel.js') : null); };
  var MISSING = { hwyMpg: 'your highway mpg while towing', weight: 'the total loaded weight', emptyWeight: 'your vehicle’s empty weight', shape: 'the trailer’s shape', height: 'the trailer’s height', vehicleClass: 'your vehicle’s type' };
  var EFFECTS = [['trailer', 'Trailer'], ['weight', 'Weight'], ['speed', 'Speed'], ['wind', 'Wind'], ['hills', 'Hills'], ['air', 'Air temperature and altitude']];
  var memo = new Map();
  function one(x) { return String(Math.round(x * 10) / 10); }
  function list(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || ''; }

  /**
   * o: {fuel: 'gas' | 'diesel', model: the car's mileage as Trip.buildRoute gets it ({city, hwy, adjustPct}), known: is that
   * mileage from the EPA or the driver (false = Gasket's fill-in), rig: Rig.fuel(car)}.
   * -> null (no trailer, or not gas or diesel), LoadFuel's profile, or {missing: [...]}. The same object for the same input,
   * so models can be cached by it; key tells two of them apart.
   */
  function load(o) {
    if (!o || !o.rig || !o.rig.towing || o.fuel !== 'gas' && o.fuel !== 'diesel' || !LF()) return null;
    var adj = (o.model.adjustPct || 100) / 100, key = JSON.stringify([o.fuel, o.model.city, o.model.hwy, adj, o.known !== false, o.rig]);
    if (memo.has(key)) return memo.get(key);
    var p = LF().profile({ fuel: o.fuel, cityMpg: o.known === false ? null : o.model.city * adj, hwyMpg: o.known === false ? null : o.model.hwy * adj, rig: o.rig });
    if (p && p.off) p = null; else if (!p.missing) LF().ratio(p, { mph: 65 });   // fills its cached reference now: the profile is part of cache keys
    if (p) p.key = key; if (memo.size > 30) memo.clear(); memo.set(key, p); return p;
  }
  function needText(miss) {
    var skip = miss.filter(function (k) { return k === 'emptyWeight' || k === 'height'; });   // only an estimate needs these
    return 'Gasket can’t plan fuel stops with your trailer yet. Add ' + list(miss.map(function (k) { return MISSING[k] || k; })) + '.' +
      (skip.length ? ' If you enter your own mpg while towing, you can leave out ' + list(skip.map(function (k) { return MISSING[k]; })) + '.' : '');
  }

  /** The car's mpg-by-speed curve (Garage.speedFn) as it is with the trailer, at the cautious figure range uses. */
  function speedFn(p) {
    return function (v) {
      var w = Math.max(0, Math.min(1, (v - 25) / 30)), known = (1 - w) * p.cityGpm + w * p.hwyGpm;
      return 1 / (known * LF().ratio(p, { mph: v }) * (1 + p.margin + LF().CONSTANTS.MARGIN.v.unknown));
    };
  }
  /** Highway miles per gallon with this trailer at the speed it's known for: {mid, high}; high is what range counts on. */
  function highway(p) { var f = 1 / speedFn(p)(p.refMph), k = 1 + p.margin + LF().CONSTANTS.MARGIN.v.unknown; return { mid: k / f, high: 1 / f }; }

  function notes(l) {
    var n = l.notes || [], out = [];
    if (n.indexOf('speedAssumed') >= 0) out.push('You didn’t say how fast you drove for that mileage, so Gasket took ' + LF().CONSTANTS.TOW_MPH_UNKNOWN.v + ' mph.');
    if (n.indexOf('heightAssumed') >= 0) out.push('The trailer’s height isn’t entered, so its wind drag is a typical one.');
    if (n.indexOf('widthAssumed') >= 0) out.push('The trailer’s width isn’t entered, so Gasket took ' + LF().CONSTANTS.WIDTH_IN.v + ' inches.');
    if (n.indexOf('cityEstimated') >= 0) out.push('City mileage with the trailer is worked out from your highway figure.');
    return out;
  }
  /** Where the mileage comes from. o: {name, ownMpg, ownMph, alone}. */
  function source(known, o) {
    return known === 'own' ? 'Based on your ' + one(o.ownMpg) + ' mpg' + (o.ownMph ? ' at ' + Math.round(o.ownMph) + ' mph' : '') + ' with ' + o.name + '.'
      : 'This is an estimate for ' + o.name + ', from your vehicle’s own mileage and the trailer’s shape, size and weight. For a more accurate plan, enter your own mpg while towing.';
  }
  function rangeText(share, own) { return 'Range and fuel stops count on ' + Math.round(share * 100) + '% more fuel than expected, ' + (own ? 'because wind and hills aren’t counted and trips vary.' : 'because this is an estimate and wind and hills aren’t counted.'); }
  /** A finished trip in words. l = model.load. -> {mpg, rangeMpg, alone, why: [], effects: [], range} */
  function words(l, m, o) {
    var mi = m.totalMi, effects = [];
    EFFECTS.forEach(function (x) { var g = l.parts[x[0]]; if (Math.abs(g) >= 0.05) effects.push(x[1] + ': ' + (g > 0 ? '+' : '−') + Math.abs(g).toFixed(1) + ' gal'); });
    return { mpg: one(mi / l.midGal), rangeMpg: one(mi / l.highGal), alone: o.alone ? one(o.alone) : null, why: [source(l.known, o)].concat(notes(l)), effects: effects, range: rangeText(l.highGal / l.midGal - 1, l.known === 'own') };
  }

  // ---------- cards ----------
  function tiles(a) { return '<div class="kpis' + (a.length === 2 ? ' two' : '') + '">' + a.map(function (x) { return '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>'; }).join('') + '</div>'; }
  function needHtml(miss, esc) { return '<div class="card tow-card" data-tow-need role="alert"><h3>Trailer mileage needed</h3><p class="lead keep">' + esc(needText(miss)) + '</p><button type="button" class="btn tonal" data-tow-edit>Add it in Garage</button></div>'; }
  /** Before planning (the fuel step). o also has tankGal and miles (the dash reading is in use). */
  function carHtml(p, o, esc) {
    if (p.missing) return needHtml(p.missing, esc);
    var h = highway(p), k = p.margin + LF().CONSTANTS.MARGIN.v.unknown;
    return '<div class="card tow-card" data-tow-card><h3>Towing ' + esc(o.name) + '</h3>' + tiles([['~' + one(h.mid), 'mpg highway'], ['~' + Math.round(o.tankGal * h.high), 'miles on a full tank']]) +
      '<p class="lead small keep">' + esc(source(p.known, o)) + (o.alone ? ' Without a trailer: about ' + one(o.alone) + ' mpg.' : '') + '</p><p class="lead small keep">' + esc(rangeText(k, p.known === 'own')) + ' Your buffer is kept on top.</p>' +
      '<p class="lead small keep"' + (o.miles ? '' : ' hidden') + ' data-tow-miles>Miles left are read as miles without the trailer. The gauge is more reliable while towing.</p>' +
      '<button type="button" class="btn tonal sm" data-tow-edit>Change towing mileage</button></div>';
  }
  /** On a finished plan. */
  function tripHtml(l, m, o, esc) {
    var w = words(l, m, o);
    return '<details class="card tow-card" data-tow-trip><summary><b>Towing: about ' + w.mpg + ' mpg</b><small>Stops are planned at ' + w.rangeMpg + ' mpg' + (w.alone ? '. Without a trailer: about ' + w.alone + ' on the highway' : '') + '</small></summary>' +
      w.why.concat([w.range]).map(function (t) { return '<p class="lead small keep">' + esc(t) + '</p>'; }).join('') +
      (w.effects.length ? '<p class="lead small keep">' + (l.known === 'own' ? 'Compared with that mileage: ' : 'What changes your fuel use: ') + esc(w.effects.join(' · ')) + '</p>' : '') + '</details>';
  }
  /** One line for the truck route page and the station check. */
  function line(l, m) { return 'Range counts your trailer: these stops are planned at about ' + one(m.totalMi / l.highGal) + ' mpg.'; }

  var api = { load: load, needText: needText, speedFn: speedFn, highway: highway, words: words, carHtml: carHtml, tripHtml: tripHtml, needHtml: needHtml, line: line, MISSING: MISSING };
  if (node) module.exports = api; else root.TowRange = api;
})(typeof window === 'undefined' ? globalThis : window);
