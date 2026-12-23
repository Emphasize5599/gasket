/* DEF on a finished diesel trip: how much it uses and where to refill (docs/DEF.md, docs/TOWING_RANGE.md). The sums are def.js.
 * No prices: the owner decided to go without them for now. Pure; also runs in Node. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, D = function () { return root.Def || (node ? require('./def.js') : null); };
  /** One station for def.js. s: {mi, name, detourMi, chain (Restrooms.chainOf), truck, def: its tags (Def.fromOsm)} */
  function station(s, m) {
    var tag = s.def || {}, has = tag.pump === true || tag.pump === false ? tag.pump : null;
    return { mi: s.mi, name: s.name, detourGal: (s.detourMi || 0) * m.cityGpm, def: { pump: has, likely: has == null && D().likely(s) } };
  }
  /**
   * o: {settings: car.def, dieselMpg: the vehicle's own mpg without a trailer, model: the plan's trip model,
   *   stops: the planned stops, nearby: other stations along the route within the detour limit; both as station() takes them}
   * -> null (nothing to show) or {need: true} or {gal, tone: 'ok' | 'warn', lines: []}
   * Refills use the cautious fuel figure range uses; the gallons shown are the expected ones.
   */
  function plan(o) {
    var m = o.model, share = m.load ? m.load.midGal / m.load.highGal : 1, all = o.nearby || [];
    var r = D().trip({ settings: o.settings, dieselMpg: o.dieselMpg, totalMi: m.totalMi, dieselTo: function (d) { return m.galTo(d); },
      stops: o.stops.map(function (s) { return station(s, m); }), nearby: all.map(function (s) { return station(s, m); }) });
    if (!r.ok) return r.reason === 'missing' ? { need: true } : null;
    var out = { gal: r.usedGal * share, tone: r.runsLow ? 'warn' : 'ok', lines: [] };
    if (!r.runsLow) { out.lines.push('Enough for the trip: at least ' + Math.floor(r.endPct) + '% left at the end.'); return out; }
    function name(at) { var s = at.stop != null ? o.stops[at.stop] : all[at.near]; return (at.stop != null ? 'Stop ' + (at.stop + 1) + ', ' : '') + s.name + ' (mile ' + Math.round(s.mi) + ')'; }
    r.fills.forEach(function (f, i) {
      var by = Math.floor(f.byMi), low = 'DEF gets low by mile ' + by;
      if (by <= 0 && f.stop == null && f.near == null) { out.lines.push('DEF is already low. Fill it before you leave.'); return; }
      if (f.stop == null && f.near == null) { out.lines.push((i ? 'Later, ' : '') + low + ', and no likely place to fill it was found before then. Call ahead to a truck stop or carry a jug.'); return; }
      out.lines.push((i ? 'Then fill' : 'Fill') + ' DEF at ' + name(f) + '. It gets low by mile ' + by + '.' + (f.stop == null ? ' This is an extra stop: none of your fuel stops before then is likely to have it.' : ''));
      out.lines.push(f.likely ? 'Probably has DEF at the truck pumps; check first.' : 'Listed as having DEF at the pump.');
      if (f.spare) out.lines.push('Next one to try: ' + name(f.spare) + '.');
      else if (f.likely) out.lines.push('It’s the only likely one before mile ' + by + ', so call ahead or carry a jug.');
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
