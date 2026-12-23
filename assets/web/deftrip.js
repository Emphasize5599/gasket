/* DEF on a finished diesel trip: how much it uses and where to refill (docs/DEF.md, docs/TOWING_RANGE.md). The sums are def.js.
 * No prices: the owner decided to go without them for now. Pure; also runs in Node. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, D = function () { return root.Def || (node ? require('./def.js') : null); };
  /**
   * o: {settings: car.def, dieselMpg: the vehicle's own mpg without a trailer, model: the plan's trip model,
   *   stops: [{mi, name, detourMi, truckStop: true when the brand usually has truck pumps}]}
   * -> null (nothing to show) or {need: true} or {gal, tone: 'ok' | 'warn', lines: []}
   * Refills use the cautious fuel figure range uses; the gallons shown are the expected ones.
   */
  function plan(o) {
    var m = o.model, share = m.load ? m.load.midGal / m.load.highGal : 1;
    var r = D().trip({ settings: o.settings, dieselMpg: o.dieselMpg, totalMi: m.totalMi, dieselTo: function (d) { return m.galTo(d); },
      stops: o.stops.map(function (s) { return { mi: s.mi, name: s.name, detourGal: (s.detourMi || 0) * m.cityGpm, def: null }; }) });
    if (!r.ok) return r.reason === 'missing' ? { need: true } : null;
    var out = { gal: r.usedGal * share, tone: r.runsLow ? 'warn' : 'ok', lines: [] };
    if (!r.runsLow) { out.lines.push('Enough for the trip: at least ' + Math.floor(r.endPct) + '% left at the end.'); return out; }
    r.fills.forEach(function (f, i) {
      var by = Math.floor(f.byMi); out.lines.push(by <= 0 ? 'DEF is already low. Fill it before you leave.' : (i ? 'Then fill it again by mile ' : 'Fill DEF by mile ') + by + '.');
      var maybe = f.unknown.map(function (k) { return { s: o.stops[k], n: k + 1 }; }).filter(function (x) { return x.s.truckStop && by > 0; });
      if (maybe.length) out.lines.push('Stop ' + maybe[maybe.length - 1].n + ', ' + maybe[maybe.length - 1].s.name + ' (mile ' + Math.round(maybe[maybe.length - 1].s.mi) + '), probably has it. Check first.');
      else if (by > 0) out.lines.push('Gasket doesn’t know of a planned stop before then that sells it. Look for a truck stop.');
    });
    return out;
  }
  function html(o, esc) {
    var x = plan(o); if (!x) return '';
    if (x.need) return '<p class="lead small keep" data-def-trip="need">Add your DEF use and tank level in Garage to see where to refill it.</p>';
    return '<div class="card def-trip" data-def-trip="' + x.tone + '"><h3>DEF: about ' + x.gal.toFixed(1) + ' gal</h3>' + x.lines.map(function (t) { return '<p class="lead keep">' + esc(t) + '</p>'; }).join('') + '</div>';
  }
  var api = { plan: plan, html: html };
  if (node) module.exports = api; else root.DefTrip = api;
})(typeof window === 'undefined' ? globalThis : window);
