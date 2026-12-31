/* Low bridges from the US National Bridge Inventory (lowbridges-data.js), checked against a route. Pure.
 *
 * The list has a bridge's position, the clearance over the road beneath, and the names of what is beneath and on top. It
 * doesn't say where the lower road runs, and positions can be off. The route itself shows that: Valhalla names each piece
 * of road and says which are on a bridge. So for each listed bridge the route passes it is one of:
 *   under   the road's name is the one beneath            -> keep off it
 *   over    the road's name is the one on top, or the piece is a bridge
 *   unsure  it passes the spot, and neither can be told    -> say so; `likely` when it runs on right through the spot on the ground
 *
 * The second list (across: true) has bridges with little room above their own deck: through trusses, covered bridges. There it
 * is the other way round: it counts only when the route goes over that bridge (crossing(), docs/LOW_FRAMING.md). Both kinds
 * share the answer: `under` is every bridge to keep off, whichever way it is met.
 */
(function (root) {
  'use strict';
  var RAD = Math.PI / 180, CELL = 0.05;
  function open(d) {
    if (!d || !d.text) return null;
    var grid = new Map(), la = 0;
    function put(b) { var k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); return b; }
    var list = d.text.split('~').map(function (s, i) {
      var p = s.split('|'); la += parseInt(p[0], 36);
      return put({ id: i, lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, cm: +p[2], lenM: +p[3], under: p[4], over: p[5], clear: p[6] ? p[6].split(';') : null });
    });
    la = 0; if (d.across) list = list.concat(d.across.split('~').map(function (s, i) {
      var p = s.split('|'); la += parseInt(p[0], 36);
      return put({ id: list.length + i, across: true, lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, cm: +p[2], laneCm: +p[3] || null, lenM: +p[4], doubt: p[5] === '?', other: p[5] === '-', under: p[6], over: p[7] });
    }));
    return { list: list, grid: grid, date: d.date, maxCm: d.maxCm };
  }

  /** Route numbers in a name, as 'I30', 'US67', 'S161' (state) or 'C12' (county). */
  function numbers(s) {
    var out = [], re = /\b(INTERSTATE(?: (?:ROUTE|RTE|RT|HIGHWAY|HWY))?|FAI|IH|IR|I|U ?S ?(?:HIGHWAY|HGWY|HWY|ROUTE|RTE|RT|R|H)|U ?S|COUNTY ROAD|COUNTY RD|COUNTY HIGHWAY|COUNTY HWY|COUNTY ROUTE|COUNTY RTE|COUNTY TRUNK HIGHWAY|CO RD|CO ROAD|CO HWY|CSAH|CTH|CH|CR|FM|RM|STATE HIGHWAY|STATE HWY|STATE ROUTE|STATE ROAD|ST HWY|HIGHWAY|HWY|ROUTE|RTE|RT|[A-Z]{2}) ?0*(\d{1,4})\b(?! ?(?:ST|ND|RD|TH)\b)/g, m;
    while ((m = re.exec(s))) { var t = m[1].replace(/ /g, ''); if (t === 'IR') out.push('S' + +m[2]);      // an interstate in Ohio, an Indian route in Arizona
      out.push((/^(INTERSTATE.*|FAI|IH|IR|I)$/.test(t) ? 'I' : /^US/.test(t) ? 'US' : /^(CO|CR$|CH$|CSAH$|CTH$|FM$|RM$)/.test(t) && !/^CO$/.test(t) ? 'C' : 'S') + +m[2]); }
    return out;
  }
  var KIND = /\b(STREET|ST|ROAD|RD|AVENUE|AVE|AV|BOULEVARD|BLVD|DRIVE|DR|LANE|LN|PARKWAY|PKWY|HIGHWAY|HWY|COURT|CT|PLACE|PL|FREEWAY|FWY|EXPRESSWAY|EXPY|TURNPIKE|TPKE|PIKE|WAY|CIRCLE|CIR|TRAIL|TERRACE|NORTH|SOUTH|EAST|WEST|NORTHEAST|NORTHWEST|SOUTHEAST|SOUTHWEST|N|S|E|W|NE|NW|SE|SW|NB|SB|EB|WB)\b/g;
  function plain(s) { return String(s || '').toUpperCase().replace(/U\.\s?S\.?/g, 'US').replace(/[^A-Z0-9]+/g, ' ').replace(/\b(\d+) ?(?:ST|ND|RD|TH)\b/g, '$1TH').replace(/\b(\d+)(?= (?:STREET|AVENUE|AVE)\b)/g, '$1TH').trim(); }
  function core(s) { return s.replace(KIND, ' ').replace(/\s+/g, ' ').trim(); }
  /** Is any of a road's names in the inventory's text? */
  function named(names, text) {
    var t = plain(text), n = numbers(t), c = ' ' + core(t) + ' ';
    return (names || []).some(function (x) { var p = plain(x), k = numbers(p); if (k.length) return k.some(function (q) { return n.indexOf(q) >= 0; }); var q = core(p); return q.length > 2 && (c.indexOf(' ' + q + ' ') >= 0 || q.length > 5 && c.replace(/ /g, '').indexOf(q.replace(/ /g, '')) >= 0); });
  }

  /** needCm can be a function instead, saying which bridges count (bridgeweights.js).
   *  Listed bridges lower than needCm within reach of a line {pts, cum, length}, with where they are along it. */
  function near(db, line, needCm, reachM) {
    var counts = typeof needCm === 'function' ? needCm : function (q) { return q.cm < needCm; }; if (counts !== needCm) needCm = Math.round(needCm);      // the list has whole centimeters: 13'9" is 419 there and 419.1 in full, and was refused for that
    var out = new Map(), P = line.pts, reach = reachM || 200, seen = {};
    for (var i = 1; i < P.length; i++) {
      var a = P[i - 1], b = P[i], kx = 111320 * Math.cos(a[0] * RAD), ky = 110574, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, L2 = dx * dx + dy * dy, pad = 0.003;
      var y0 = Math.floor((Math.min(a[0], b[0]) - pad) / CELL), y1 = Math.floor((Math.max(a[0], b[0]) + pad) / CELL), x0 = Math.floor((Math.min(a[1], b[1]) - pad) / CELL), x1 = Math.floor((Math.max(a[1], b[1]) + pad) / CELL);
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var k = y + ',' + x, l = seen[k]; if (l === undefined) l = seen[k] = (db.grid.get(k) || []).filter(counts);
        for (var j = 0; j < l.length; j++) {
          var q = l[j], ex = (q.lng - a[1]) * kx, ey = (q.lat - a[0]) * ky, t = L2 ? Math.max(0, Math.min(1, (ex * dx + ey * dy) / L2)) : 0, off = Math.hypot(ex - dx * t, ey - dy * t);
          if (off > reach) continue; var at = line.cum[i - 1] + (line.cum[i] - line.cum[i - 1]) * t, h = out.get(q.id); if (!h) out.set(q.id, h = { bridge: q, passes: [] });
          var last = h.passes[h.passes.length - 1]; if (last && at - last.end < 600) { last.end = at; if (off < last.off) { last.off = off; last.d = at; } } else h.passes.push({ d: at, off: off, end: at });      // a route can pass the same bridge twice
        }
      }
    }
    return Array.from(out.values());
  }

  // meters from the listed point: ON = certainly this bridge if the name fits too, NEAR = it can still be, SPOT = no other bridge fits in there
  var ON = 15, NEAR = 30, SPOT = 8, WATER = /\b(RIVER|RIV|RVR|CREEK|CRK|BROOK|BRK|BRANCH|RUN|FORK|BAYOU|LAKE|CANAL|POND|STREAM|SLOUGH|DITCH|DRAIN|KILL|WASH|BAY|INLET|SWAMP)\b/, PART = /\b(OLD|SERVICE|SVC|FRONTAGE|FRTG|(ON|OFF)? ?RAMPS?|OFFRP|ONRP|RP|CONN|CONNECTOR|CONNCTR|CNNCTR)\b/;
  var OVER = /\b(CRK|CEEK|CR(?! ?\d)|CK|SPRINGS?|CHANNEL|OFLO|OVRFL|IRRIGATION|TRIB\w*|DRAINAGE|DRAW|GULCH|COULEE|LAGOON|LATERAL|RELIEF|OVERFLOW|SLU|PRONG|LICK|DAM|RR|RAILROAD|RAILWAY|RWY|BNSF|CSXT?|UPRR|NSRR|AMTRAK)\b/;      // beneath, and not a road either
  /**
   * A bridge with low framing above its own deck: does the route go over it? -> null (no), or {bridge, d, offM, sure, likely};
   * d is the middle of the deck, so leaving out a spot either side keeps the router off this bridge.
   *   sure    on a bridge at the listed point that has the listed road's name; or another name, but right on the point and as long as listed
   *   likely  the same a little farther off, or on along the listed road through the spot where the map marks no bridge
   *   else    unsure: a second bridge alongside, the other half of a divided road, or a listing in doubt,
   *           or a road through the very spot of a short bridge over water, with no bridge on the map and no name that fits
   *   spot    none of the names fits, but the route is right on the listed point and what is beneath is water or a railroad: a road there can only
   *           be on top. States and maps often name a road differently (docs/BRIDGE_WEIGHTS.md)
   * When the best lane is high enough and only the lowest point isn't: likely at most, because signs on trusses mostly go by
   * the lowest point; unsure when what is low isn't the bridge's own framing (other).
   */
  function crossing(b, line, pieces, p, needCm) {
    var half = Math.min(b.lenM / 2, 100), close = p.off <= 40 + Math.min(half, 60), hit = { bridge: b, d: p.d, offM: Math.round(p.off) };
    if (!pieces) return close ? hit : null;
    // OLD US 50 isn't US 50, and a ramp of I-84 isn't I-84
    function carries(names) { return named(names.concat(names.map(function (n) { return plain(n).replace(/\b(COVERED )?BRIDGE\b/, ''); })), b.over) && (!PART.test(plain(b.over)) || names.some(function (n) { return PART.test(plain(n)); })); }
    function gap(r) { return Math.max(0, r.from - p.d, p.d - r.to); }
    var run = null, runs = [], here; pieces.forEach(function (x) {      // a bridge can be several pieces of road
      if (!x.bridge) { run = null; return; } if (!run) runs.push(run = { from: x.from, names: [], twoWay: true });
      run.to = x.to; run.names = run.names.concat(x.names || []); if (x.oneWay) run.twoWay = false;
    });
    run = runs.filter(function (r) { return gap(r) <= 40 + half; }).sort(function (x, y) { return carries(y.names) - carries(x.names) || gap(x) - gap(y); })[0];
    here = run ? run.names : (pieces.find(function (x) { return x.to >= p.d; }) || pieces[pieces.length - 1]).names || [];
    // River Road over WALLOOMSAC RIVER isn't the road beneath
    var top = carries(here), water = WATER.test(plain(b.under)); if (!top && (!close || !water && named(here, b.under))) return null;      // too far off, or the road beneath
    hit.road = top;      // the listed road's name is on it
    hit.spot = !top && p.off <= SPOT && p.d > 30 && p.d < line.length - 30 && (water || OVER.test(plain(b.under)));
    if (run) {
      var long = run.to - run.from, cut = run.from < 1 || run.to > line.length - 1, fits = !cut && b.lenM > 0 && Math.abs(long - b.lenM) <= Math.max(12, b.lenM * 0.35);
      hit.d = cut && long > 200 ? p.d : (run.from + run.to) / 2;
      hit.sure = p.off <= (top ? ON : fits ? SPOT : -1); hit.likely = !hit.sure && (top ? p.off <= NEAR && run.twoWay : p.off <= (fits ? 2 * SPOT : cut ? SPOT : -1));
    } else {
      if (!close || p.d <= 30 || p.d >= line.length - 30 || !top && !(water && b.lenM <= 60 && p.off <= SPOT)) { if (!hit.spot) return null; hit.only = true; }      // only: nothing but the place speaks for it, which isn't enough for a height
      hit.likely = top && p.off <= ON;
    }
    if (b.laneCm >= needCm) { hit.likely = hit.likely || hit.sure; hit.sure = false; }
    if (b.doubt || b.other && b.laneCm >= needCm) hit.sure = hit.likely = false; return hit;
  }

  /** pieces: TruckRoute.roads() with names and bridge flags. -> {under:[{bridge,d}], over:[…], unsure:[…]} */
  function check(db, line, pieces, needCm) {
    var out = { under: [], over: [], unsure: [] };
    near(db, line, needCm).forEach(function (h) { h.passes.forEach(function (p) {
      var b = h.bridge, half = Math.min(b.lenM / 2, 100), close = p.off <= 40 + Math.min(half, 60), hit = { bridge: b, d: p.d, offM: Math.round(p.off) };
      if (p.off > 100 + half) return;
      if (b.across) { var x = crossing(b, line, pieces, p, Math.round(needCm)); if (x && !x.only) (x.sure ? out.under : out.unsure).push(x); return; }
      if (!pieces) { if (close) out.unsure.push(hit); return; }
      function on(d) { for (var i = 0; i < pieces.length; i++) if (pieces[i].to >= d) return pieces[i]; return pieces[pieces.length - 1]; }
      function names(d) { return on(d).names || []; }
      var here = names(p.d); if (b.clear && !named(here, b.under) && b.clear.some(function (c) { return named(here, c); })) return;      // the low height belongs to another road there
      var low = named(here, b.under), top = named(here, b.over), deck = pieces.some(function (x) { return x.bridge && x.to > p.d - 40 - half && x.from < p.d + 40 + half; });
      // it has to carry on along that road past the bridge; a turn just before it doesn't go under
      var through = named(names(Math.max(0, p.d - 90)), b.under) && named(names(Math.min(line.length, p.d + 90)), b.under) && p.d > 30 && p.d < line.length - 30;
      if (top && (!low || deck)) out.over.push(hit);
      else if (low && deck && close) out.unsure.push(hit);
      else if (low && through) out.under.push(hit);
      else if (deck && !low) { if (close) out.over.push(hit); }
      else if (close) {
        var a = names(Math.max(0, p.d - 90)), c = names(Math.min(line.length, p.d + 90)); hit.likely = p.off <= 30 && !deck && p.d > 30 && p.d < line.length - 30 && here.some(function (n) { return a.indexOf(n) >= 0 && c.indexOf(n) >= 0; });
        out.unsure.push(hit);
      }
    }); });
    // a height no road has is a mistake in the list: said, but it doesn't close the road
    out.unsure = out.unsure.concat(out.under.filter(function (h) { return typo(h.bridge); })); out.under = out.under.filter(function (h) { return !typo(h.bridge); });
    out.unsure.forEach(function (h) { if (typo(h.bridge)) h.likely = false; });
    return out;
  }
  function typo(b) { return !b.across && b.cm <= 152; }
  function height(cm) { var i = Math.floor(cm / 2.54 + 1e-6); return Math.floor(i / 12) + ' ft ' + i % 12 + ' in'; }
  function label(b) { if (b.across) return (b.over || 'A') + ' bridge' + (b.under ? ' over ' + b.under : '') + ', which you drive across, listed ' + room(b); return (b.over ? b.over + ' over ' : 'Bridge over ') + (b.under || 'a road') + (typo(b) ? ', real height not known (listed as ' + height(b.cm) + ', which can’t be right)' : ', listed ' + height(b.cm)); }

  /** The room above its own deck, in words. */
  function room(b) { return height(b.cm) + ' above its deck' + (b.laneCm ? ' at the lowest point, ' + height(b.laneCm) + ' in the best lane' : ''); }
  /** What a route does with these bridges: "goes under a low bridge", "drives across 2 bridges with low framing". */
  function meets(list) {
    var n = list.length, a = list.filter(function (b) { return b.across; }).length;
    return a === n && n ? 'drives across ' + (n === 1 ? 'a bridge' : n + ' bridges') + ' with low framing' : a ? 'goes under or across ' + n + ' low bridges' : 'goes under ' + (n === 1 ? 'a low bridge' : n + ' low bridges');
  }

  var api = { open: open, near: near, check: check, crossing: crossing, named: named, numbers: function (s) { return numbers(plain(s)); }, height: height, label: label, room: room, meets: meets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LowBridges = api;
})(typeof window === 'undefined' ? globalThis : window);
