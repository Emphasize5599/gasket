/* How long a truck route takes, and its hills. Pure.
 *
 * Time: each piece at the posted limit or the rig's own top speed, whichever is lower. Where the limit isn't known, the
 * usual speed for that kind of road in that state (OpenStreetMapSpeeds, MIT), marked as an estimate. Valhalla's own
 * times aren't used: it ignores posted limits on many highways. Its delay for turns and crossings is.
 */
(function (root) {
  'use strict';
  var MI = 1609.344, TOP = 65, CLASS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'service_other'];
  // 5 mph steps, base 36: rural, suburban, urban; each 8 road classes then ramps off the first 5
  var USUAL = {MD: 'db87643176664c866532197655b544432195554', DC: '43333222-----97443221755358543322163443', PR: 'c855432186444b744432166554a644332176564', TN: 'db987531a6666c8776331a6655c7554321b6653', AR: 'eca86531b7777d8766331a7677c9654331b8666', NH: 'db77643175555c855532198654c-444221--859', SD: 'ecb8653176666d766433198678-5454221-----', CT: 'da77633176555c855532197545b533322187766', GA: 'eca8743176666d9776331a6454c7554221a9355', MN: 'eca8753186666c8765331a6555c855533198656', FL: 'eba873317a655da776321a8655c8665321a7545', NY: 'd988753177665c7555321865449633322154433', ID: 'eda8653179555d6665321b2545c-654221da741', WV: 'dc87643176655c855532186655c9544321c9685', VI: '-4454321-----b8443321------------------', WI: 'eca8753197777d8665431b6775c7665321a4766', TX: 'edb8643189888d8775321a9988c8664321a9886', ND: 'eeb8763265676c7665332a5766b8664231---26', PA: 'da87653176554c756532176544a644322184444', HI: 'c9865332-6843b754432176764-------------', NM: 'eca7643166654d766433186964d6754231b465-', OK: 'eda8753166666d977543196765c766433196766', CO: 'eba7653177654d8765321a6543c8654321a5543', OR: 'dba8642165554c866432197444b8543221a4545', MO: 'dda8753174665d9665331a4443c755432196444', MA: 'd977632177655c855532186654b433322183343', WA: 'db97643167565c865532196554c854422194553', NJ: 'da87643166654c866532176554b844422166443', AZ: 'ecb8643165665d7775321c6565d7675321b7665', KY: 'eb986531a6566d8666331a6768c6554431a7657', NV: 'eda7643156564d8765321b7554d7666321a8554', US: 'dc98753176666c866532197654c755432196554', AK: 'db97633155345c766433245463-8655122-----', MI: 'ebb8753197777d9776431b6776d766532197776', KS: 'edc8753166556d9665331a7565c7665331b5554', RI: 'ca77542147674b955432183754a744422187445', UT: 'eca8643177655d9765321a4653d7655221b585-', NE: 'edc8753155766d8765331a7754c7554231b8653', NC: 'db987431b6666d8766321a5555b754432186554', ME: 'd988753168766c755542189557b-44--21--4--', IA: 'dda8753177777c8665331a5665c7554331a7866', SC: 'eba8743177656c8766331a765599653221-----', DE: 'db88632166555c876532177544c7433321c9543', AL: 'ecb876319b666da776431b6775cb655331a9775', LA: 'eca87531ab787d8765331a7867c855532196655', IN: 'db98753166766c8666331a7766c7554221a6874', IL: 'db98753195664c876533197644b754432185543', MT: 'ebb8753158555c766533185466d5554331-----', WY: 'eab8653147765d766533195564-7555131-----', OH: 'db98753177666d7666431a6555c655432196666', GU: 'b9753331--------43331------------------', MP: 'ba864321-----ba864321------------------', MS: 'edb87531b8766d8766331a7767---34-3------', CA: 'cc97643166555c766532195554c655432195544', AS: '--3-2-13-----54332221------------------', VT: 'da77653158555c744332197531-------------', VA: 'db98743187665c866532187764c755432196654'};
  /** The usual speed for a piece whose limit isn't known. density: Valhalla's 0-15, how built-up it is. */
  function usual(piece, state) {
    var row = USUAL[state] || USUAL.US, n = piece.density == null ? 0 : piece.density > 10 ? 2 : piece.density > 5 ? 1 : 0, c = CLASS.indexOf(piece.cls); if (c < 0) c = 5;
    function pick(r) { var i = n * 13 + (piece.use === 'ramp' ? 8 + Math.min(c, 4) : c), v = parseInt(r[i], 36); return v * 5; }
    return pick(row) || pick(USUAL.US) || 25;
  }
  /**
   * pieces: TruckRoute.roads(). o: {topMph, stateAt(d) -> 'AR'}. -> {minutes, topMph, knownMi, estimatedMi, segs}
   * Streets with lights and stops are never driven at the limit from end to end: built-up roads below 50 mph count at
   * `town` of it (an estimate, still too quick in big cities: docs/TRUCK_ROUTES_AND_WIND.md).
   */
  function time(pieces, o) {
    o = o || {}; if (!pieces || !pieces.length) return null;
    var top = o.topMph > 0 ? o.topMph : TOP, town = o.town || 0.8, sec = 0, known = 0, guess = 0, segs = [];
    pieces.forEach(function (p) {
      var m = p.to - p.from, has = p.limit != null, mph = has ? p.limit : usual(p, o.stateAt ? o.stateAt((p.from + p.to) / 2) : null);
      if (has && p.use === 'ramp') mph = Math.min(mph, 45);
      if (has && mph < 50 && p.density > 5 && p.use !== 'ramp') mph *= town;
      if (o.truckLimit && o.stateAt) { var st = o.stateAt((p.from + p.to) / 2); if (st) mph = Math.min(mph, o.truckLimit(st, p, has ? p.limit : mph)); }      // states with a lower limit for trucks
      mph = Math.min(mph, top); sec += m / MI / mph * 3600 + (p.delay || 0); if (has) known += m / MI; else guess += m / MI;
      var last = segs[segs.length - 1]; if (last && last.mph === mph && last.known === has) last.toMi = p.to / MI; else segs.push({ fromMi: p.from / MI, toMi: p.to / MI, mph: mph, known: has });
    });
    return { minutes: sec / 60, topMph: top, knownMi: known, estimatedMi: guess, segs: segs };
  }

  // ---------- traffic ----------
  /**
   * Every number here is ours to change. QUIET_HOUR: the hour whose forecast counts as an empty road (Google's own times are
   * lowest around then; measured on three city trips, docs/TRUCK_ROUTES_AND_WIND.md). If it's too busy an hour, delays come
   * out too short.
   * When the truck's road is jammed, Google's forecast between two points takes another road and says nothing about ours.
   * WEAK: a piece known for less of its length than this is read again in pieces of SPLIT_MI, at most SPLIT_MOST more a link
   * (more pieces: more of it known, more questions).
   */
  var TRAFFIC = { QUIET_HOUR: 3, WEAK: 0.8, SPLIT_MI: 5, SPLIT_MOST: 20 };
  function wallSeconds(t, zone) {
    var v = {}; new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).forEach(function (p) { v[p.type] = p.value; });
    return Date.UTC(+v.year, +v.month - 1, +v.day, +v.hour % 24, +v.minute, +v.second) / 1000;
  }
  /** The clock on the wall there, as Valhalla wants it: 2027-01-13T17:00. */
  function local(t, zone) { return new Date(wallSeconds(t, zone) * 1000).toISOString().slice(0, 16); }
  /** The next quiet hour there, so it is never in the past. */
  function quiet(t, zone) { var day = 86400, s = wallSeconds(t, zone) % day; return Math.floor((t + ((TRAFFIC.QUIET_HOUR * 3600 - s + day) % day) * 1000) / 60000) * 60000; }
  /** A link's truck line as a trip model, at the truck's own times, for the forecast readers. */
  function model(link) {
    var T = root.Trip || (typeof require === 'function' ? require('./trip.js') : null), pts = [], cum = [];
    link.pts.forEach(function (p) { var q = { lat: p[0], lng: p[1] }, d = pts.length ? T.hav(pts[pts.length - 1], q) : 0; if (pts.length && !(d > 0)) return; cum.push(pts.length ? cum[cum.length - 1] + d : 0); pts.push(q); });
    var total = cum[cum.length - 1]; if (!(total > 0)) return null;
    var S = link.time && link.time.segs || [], long = S.length ? S[S.length - 1].toMi : 0, all = S.reduce(function (n, s) { return n + (s.toMi - s.fromMi) / s.mph; }, 0), t = 0, sec = link.minutes * 60, segs = [];
    if (!(long > 0) || !(all > 0)) segs = [{ from: 0, to: total, t0: 0, t1: sec, mph: total / sec * 3600, gpm: 0 }];
    else S.forEach(function (s, i) { var dt = (s.toMi - s.fromMi) / s.mph / all * sec; if (!(s.toMi > s.fromMi)) return; segs.push({ from: s.fromMi / long * total, to: i === S.length - 1 ? total : s.toMi / long * total, t0: t, t1: t += dt, mph: s.mph, gpm: 0 }); });
    return T.restoreModel({ pts: pts, cum: cum, segs: segs, totalMi: total, durationSec: sec, legEnds: [total], cityGpm: 0, hwyGpm: 0, combGpm: 0 });
  }
  /** Seconds one set of rows is slower than another, where both are real forecasts: [{from, to, sec}]. */
  function slower(busy, empty) {
    var out = [], j = 0; busy = busy.filter(function (r) { return r.forecast !== false && r.to > r.from; }); empty = empty.filter(function (r) { return r.forecast !== false && r.to > r.from; });
    busy.forEach(function (b) {
      while (j < empty.length && empty[j].to <= b.from) j++;
      for (var k = j; k < empty.length && empty[k].from < b.to; k++) { var a = Math.max(b.from, empty[k].from), z = Math.min(b.to, empty[k].to); if (z > a) out.push({ from: a, to: z, sec: (z - a) * (b.seconds / (b.to - b.from) - empty[k].seconds / (empty[k].to - empty[k].from)) }); }
    });
    return out;
  }
  /** The forecast along a link, read again more closely where it followed other roads. */
  async function forecast(io, m, clock, points, held) {
    var best = null, error = null;
    for (var round = 0; round < 2; round++) {
      var p = null; try { p = await io.forecast(m, clock, { stops: points.map(function (d) { return { d: d, seconds: 0 }; }), waits: held, avoid: io.avoid, valid: io.valid }); } catch (e) { if (io.valid && !io.valid()) throw e; error = e; if (!e.details) break; }
      if (p && (!best || p.coverage > best.coverage)) best = p;
      if (io.ownQuiet) break;
      var ends = [0].concat(points, m.totalMi), weak = p ? p.legs : ends.slice(1).map(function (d, i) { return { from: ends[i], to: d, coverage: 0 }; });
      weak = weak.filter(function (l) { return !(l.coverage >= TRAFFIC.WEAK) && l.to - l.from > TRAFFIC.SPLIT_MI / 2; }); if (!weak.length) break;
      var long = weak.reduce(function (n, l) { return n + l.to - l.from; }, 0), step = Math.max(TRAFFIC.SPLIT_MI, long / TRAFFIC.SPLIT_MOST), more = [];
      weak.forEach(function (l) { var n = Math.max(2, Math.round((l.to - l.from) / step)); for (var k = 1; k < n; k++) more.push(l.from + (l.to - l.from) * k / n); });
      points = points.concat(more).sort(function (a, b) { return a - b; });
    }
    if (!best) throw error; return best;
  }
  /**
   * What traffic adds to a leg: the forecast at the hour the rig is on each stretch, minus the same source's quiet time for
   * that stretch. The forecast is for cars, so only the difference is used, added to the truck's own time.
   * links: TruckRoute links. depart: ms. waits: [{lat, lng, at}], places on the way you don't leave before a set time.
   * io: {forecast(model, ms, {stops, waits, avoid, valid}), ownQuiet: the rows' baseSeconds are the source's own empty-road
   * time (HERE), avoid, zone(point), valid()}; null when traffic is off. -> {on, delayMin, knownMi, unknownMi, arrive, reason}
   */
  async function traffic(links, depart, waits, io) {
    var F = root.Traffic || (typeof require === 'function' ? require('./traffic.js') : null), clock = depart, known = 0, miles = 0, delay = 0, reason = null;
    for (var i = 0; i < links.length; i++) {
      var link = links[i], m = model(link), parts = [], held = []; if (!m) continue; miles += m.totalMi;
      var long = Math.max.apply(null, link.stops.map(function (s) { return s.mile; }).concat(link.truckMi || 0, 0)) || m.totalMi;
      function spot(s) { return Math.min(m.totalMi, s.mile / long * m.totalMi); }
      (waits || []).forEach(function (w) { var s = link.stops.find(function (s) { return s.lat === w.lat && s.lng === w.lng; }), end = link.to && link.to.lat === w.lat && link.to.lng === w.lng; if (s || end) held.push({ d: s ? spot(s) : m.totalMi, at: w.at }); });
      if (io) try {
        // the added stops are where Google has to be held to the truck's roads, so its forecast is read between them
        var p = await forecast(io, m, clock, link.stops.map(spot).filter(function (d) { return d > 0.05 && d < m.totalMi - 0.05; }), held);
        if (io.ownQuiet) parts = slower(p.rows, p.rows.map(function (r) { return Object.assign({}, r, { seconds: r.baseSeconds }); }));
        else (await Promise.all(p.legs.map(async function (l) {
          var cut = F.slice(m, l.from, l.to), t = quiet(clock, io.zone(cut.pts[0])), q; if (!(l.coverage > 0)) return [];
          try { q = await forecast(io, cut, t, [], []); } catch (e) { if (io.valid && !io.valid()) throw e; reason = reason || String(e && e.message || e); return []; }
          return slower(p.rows, q.rows.map(function (r) { return Object.assign({}, r, { from: r.from + l.from, to: r.to + l.from }); }));
        }))).forEach(function (x) { parts = parts.concat(x); });
      } catch (e) { if (io.valid && !io.valid()) throw e; reason = reason || String(e && e.message || e); parts = []; }
      var sum = parts.reduce(function (n, x) { return n + x.sec; }, 0), share = sum > 0 ? 1 : 0;      // never quicker than the quiet time
      parts.forEach(function (x) { known += x.to - x.from; }); delay += sum * share;
      held.sort(function (a, b) { return a.d - b.d; }).forEach(function (w) { clock = Math.max(clock, w.at - at(w.d)); }); clock += at(m.totalMi);
      function at(d) { return (m.timeTo(d) + share * parts.reduce(function (n, x) { return n + x.sec * Math.max(0, Math.min(1, (d - x.from) / (x.to - x.from))); }, 0)) * 1000; }
    }
    return { on: !!io, delayMin: delay / 60, knownMi: Math.min(known, miles), unknownMi: Math.max(0, miles - known), arrive: clock, reason: reason };
  }

  // ---------- hills ----------
  /** The steepest a road of a class is built, near enough; past it the height data is wrong (it sees the hill a cut goes
   *  through and the valley a bridge crosses). */
  var STEEP = { motorway: 7, trunk: 9, primary: 11, secondary: 13, tertiary: 15 };
  /**
   * heights: feet or meters, every `every` meters along the route (perFt: true when in feet). -> {points:[{mi, ft, grade}], climbFt,
   * dropFt, maxUp, maxDown, fixedMi, rawMax}. grade is percent, over a quarter mile. fixedMi: how much had to be corrected.
   */
  function hills(heights, every, lengthM, pieces, perFt) {
    if (!Array.isArray(heights) || heights.length < 3 || !(every > 0) || !(lengthM > 0)) return null;
    var step = 50, n = Math.max(2, Math.round(lengthM / step)), z = new Float64Array(n + 1), cap = new Float64Array(n + 1), bad = new Uint8Array(n + 1), i, j, k = perFt ? 0.3048 : 1, pi = 0, scale = lengthM / n; step = scale;
    var raw = 0, H = heights.map(function (h) { return Number.isFinite(h) && h > -500 && h < 9000 / k ? h * k : null; });
    for (i = 0; i < H.length; i++) if (H[i] == null) { var a = i - 1, b = i + 1; while (b < H.length && H[b] == null) b++; H[i] = a >= 0 && b < H.length ? H[a] + (H[b] - H[a]) / (b - a) : a >= 0 ? H[a] : b < H.length ? H[b] : 0; }
    for (i = 1; i < H.length; i++) if (i < H.length - 1 || lengthM > every) raw = Math.max(raw, Math.abs(H[i] - H[i - 1]) / every * 100);
    for (i = 0; i <= n; i++) {
      var d = i * step, x = Math.min(H.length - 1, d / every), f = Math.floor(x); z[i] = H[f] + ((H[f + 1] == null ? H[f] : H[f + 1]) - H[f]) * (x - f); cap[i] = 15;
      if (pieces) { while (pi < pieces.length - 1 && pieces[pi].to < d) pi++; cap[i] = pieces[pi].use === 'ramp' ? 10 : STEEP[pieces[pi].cls] || 18; if (pieces[pi].bridge || pieces[pi].tunnel) bad[i] = 1; }
    }
    function bridge() {      // straight across everything marked
      for (var i = 0; i <= n; i++) if (bad[i]) { var a = i - 1, b = i; while (b <= n && bad[b]) b++; for (var q = i; q < b; q++) z[q] = a < 0 ? (b <= n ? z[b] : z[q]) : b > n ? z[a] : z[a] + (z[b] - z[a]) * (q - a) / (b - a); i = b; }
    }
    bridge();
    // single-point spikes, then what is still too steep: widen the stretch until a real road fits through it
    var w = Math.max(1, Math.round(100 / step)), m = new Float64Array(n + 1);
    for (i = 0; i <= n; i++) { var l = []; for (j = Math.max(0, i - w); j <= Math.min(n, i + w); j++) l.push(z[j]); l.sort(function (a, b) { return a - b; }); m[i] = i && i < n ? l[l.length >> 1] : z[i]; } z = m;
    var fixed = new Uint8Array(n + 1), span = Math.max(1, Math.round(200 / step));
    for (var round = 0; round < 40; round++) {
      var any = false; bad.fill(0);
      for (i = 0; i + span <= n; i++) if (Math.abs(z[i + span] - z[i]) / (span * step) * 100 > Math.min(cap[i], cap[i + span]) + 0.01) { any = true; for (j = Math.max(1, i - round); j < Math.min(n, i + span + round); j++) bad[j] = fixed[j] = 1; }
      if (!any) break; bridge();
    }
    var r = Math.max(1, Math.round(120 / step)), s = new Float64Array(n + 1); for (i = 0; i <= n; i++) { var t = 0, c = 0, q = Math.min(r, i, n - i); for (j = i - q; j <= i + q; j++) { t += z[j]; c++; } s[i] = t / c; } z = s;
    var half = Math.max(1, Math.round(200 / step)), out = [], up = 0, down = 0, climb = 0, drop = 0, every2 = Math.max(1, Math.round(100 / step)), turn = z[0], way = 0;
    for (i = 0; i <= n; i++) {
      if (Math.abs(z[i] - turn) >= 3 || i === n) { if (z[i] > turn) climb += z[i] - turn; else drop += turn - z[i]; turn = z[i]; }      // 10 ft or more: smaller wiggles are noise
      if (i % every2 && i !== n) continue; var a0 = Math.max(0, i - half), b0 = Math.min(n, i + half), g = (z[b0] - z[a0]) / ((b0 - a0) * step) * 100; up = Math.max(up, g); down = Math.min(down, g);
      out.push({ mi: i * step / MI, ft: Math.round(z[i] / 0.3048), grade: Math.round(g * 10) / 10 });
    }
    return { points: out, climbFt: Math.round(climb / 0.3048), dropFt: Math.round(drop / 0.3048), maxUp: Math.round(up * 10) / 10, maxDown: Math.round(-down * 10) / 10, fixedMi: fixed.reduce(function (n, x) { return n + x; }, 0) * step / MI, rawMax: Math.round(raw * 10) / 10 };
  }

  var api = { TOP: TOP, TRAFFIC: TRAFFIC, usual: usual, time: time, local: local, quiet: quiet, traffic: traffic, hills: hills };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TruckDrive = api;
})(typeof window === 'undefined' ? globalThis : window);
