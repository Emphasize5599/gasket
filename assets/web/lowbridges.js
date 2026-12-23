/* Low bridges from the US National Bridge Inventory (lowbridges-data.js), checked against a route. Pure.
 *
 * The list has a bridge's position, the clearance over the road beneath, and the names of what is beneath and on top. It
 * doesn't say where the lower road runs, and positions can be off. The route itself shows that: Valhalla names each piece
 * of road and says which are on a bridge. So for each listed bridge the route passes it is one of:
 *   under   the road's name is the one beneath            -> keep off it
 *   over    the road's name is the one on top, or the piece is a bridge
 *   unsure  it passes the spot, and neither can be told    -> say so; `likely` when it runs on right through the spot on the ground
 */
(function (root) {
  'use strict';
  var RAD = Math.PI / 180, CELL = 0.05;
  function open(d) {
    if (!d || !d.text) return null;
    var grid = new Map(), la = 0, list = d.text.split('~').map(function (s, i) {
      var p = s.split('|'); la += parseInt(p[0], 36);
      var b = { id: i, lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, cm: +p[2], lenM: +p[3], under: p[4], over: p[5] }, k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); return b;
    });
    return { list: list, grid: grid, date: d.date, maxCm: d.maxCm };
  }

  /** Route numbers in a name, as 'I30', 'US67', 'S161' (state) or 'C12' (county). */
  function numbers(s) {
    var out = [], re = /\b(INTERSTATE|IH|I|U ?S ?HWY|U ?S|COUNTY ROAD|COUNTY RD|CO RD|CO ROAD|CR|FM|RM|STATE HIGHWAY|STATE HWY|STATE ROUTE|STATE ROAD|ST HWY|HIGHWAY|HWY|ROUTE|RTE|RT|[A-Z]{2}) ?(\d{1,4})\b(?! ?(?:ST|ND|RD|TH)\b)/g, m;
    while ((m = re.exec(s))) { var t = m[1].replace(/ /g, ''); out.push((/^I/.test(t) && /^(INTERSTATE|IH|I)$/.test(t) ? 'I' : /^US/.test(t) ? 'US' : /^(CO|CR$|FM$|RM$)/.test(t) && !/^CO$/.test(t) ? 'C' : 'S') + +m[2]); }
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

  /** Listed bridges lower than needCm within reach of a line {pts, cum, length}, with where they are along it. */
  function near(db, line, needCm, reachM) {
    needCm = Math.round(needCm);      // the list has whole centimeters: 13'9" is 419 there and 419.1 in full, and was refused for that
    var out = new Map(), P = line.pts, reach = reachM || 200, seen = {};
    for (var i = 1; i < P.length; i++) {
      var a = P[i - 1], b = P[i], kx = 111320 * Math.cos(a[0] * RAD), ky = 110574, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, L2 = dx * dx + dy * dy, pad = 0.003;
      var y0 = Math.floor((Math.min(a[0], b[0]) - pad) / CELL), y1 = Math.floor((Math.max(a[0], b[0]) + pad) / CELL), x0 = Math.floor((Math.min(a[1], b[1]) - pad) / CELL), x1 = Math.floor((Math.max(a[1], b[1]) + pad) / CELL);
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var k = y + ',' + x, l = seen[k]; if (l === undefined) l = seen[k] = (db.grid.get(k) || []).filter(function (q) { return q.cm < needCm; });
        for (var j = 0; j < l.length; j++) {
          var q = l[j], ex = (q.lng - a[1]) * kx, ey = (q.lat - a[0]) * ky, t = L2 ? Math.max(0, Math.min(1, (ex * dx + ey * dy) / L2)) : 0, off = Math.hypot(ex - dx * t, ey - dy * t);
          if (off > reach) continue; var at = line.cum[i - 1] + (line.cum[i] - line.cum[i - 1]) * t, h = out.get(q.id); if (!h) out.set(q.id, h = { bridge: q, passes: [] });
          var last = h.passes[h.passes.length - 1]; if (last && at - last.end < 600) { last.end = at; if (off < last.off) { last.off = off; last.d = at; } } else h.passes.push({ d: at, off: off, end: at });      // a route can pass the same bridge twice
        }
      }
    }
    return Array.from(out.values());
  }

  /** pieces: TruckRoute.roads() with names and bridge flags. -> {under:[{bridge,d}], over:[…], unsure:[…]} */
  function check(db, line, pieces, needCm) {
    var out = { under: [], over: [], unsure: [] };
    near(db, line, needCm).forEach(function (h) { h.passes.forEach(function (p) {
      var b = h.bridge, half = Math.min(b.lenM / 2, 100), close = p.off <= 40 + Math.min(half, 60), hit = { bridge: b, d: p.d, offM: Math.round(p.off) };
      if (p.off > 100 + half) return;
      if (!pieces) { if (close) out.unsure.push(hit); return; }
      function on(d) { for (var i = 0; i < pieces.length; i++) if (pieces[i].to >= d) return pieces[i]; return pieces[pieces.length - 1]; }
      function names(d) { return on(d).names || []; }
      var here = names(p.d), low = named(here, b.under), top = named(here, b.over), deck = pieces.some(function (x) { return x.bridge && x.to > p.d - 40 - half && x.from < p.d + 40 + half; });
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
    return out;
  }
  function height(cm) { var i = Math.floor(cm / 2.54 + 1e-6); return Math.floor(i / 12) + ' ft ' + i % 12 + ' in'; }
  function label(b) { return (b.over ? b.over + ' over ' : 'Bridge over ') + (b.under || 'a road') + ', listed ' + height(b.cm); }

  var api = { open: open, near: near, check: check, named: named, numbers: function (s) { return numbers(plain(s)); }, height: height, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LowBridges = api;
})(typeof window === 'undefined' ? globalThis : window);
