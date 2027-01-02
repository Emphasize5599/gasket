/* US railroad bridges over roads (railbridges-data.js), checked against a truck route. Pure. Sources and limits: docs/RAIL_BRIDGES.md.
 *
 * The owner's rule (2026-12-22) for each bridge, with needCm = the rig plus its margin, as in lowbridges.js:
 *   fits      a height is known and the rig fits         -> allowed
 *   low       a height is known and the rig doesn't fit  -> avoid
 *   unknown   no height, road isn't an interstate        -> avoid
 *   allowed   no height, road is an interstate           -> allowed
 * Only bridges where the railroad is over the road are listed. A bridge from the map (OpenStreetMap) sits on the road's own
 * line, so place and direction tell whether a route goes under it. A bridge known only from the federal crossing
 * list (b.approx) has a rough place and no height: it is never a reason to avoid a road, only something to look at.
 */
(function (root) {
  'use strict';
  var RAD = Math.PI / 180, CELL = 0.05, low = root.LowBridges || (typeof require === 'function' ? require('./lowbridges.js') : null);
  function rows(text, make) { var la = 0; return text ? text.split('~').map(function (s) { var p = s.split('|'); la += parseInt(p[0], 36); return make(p, la / 1e5, parseInt(p[1], 36) / 1e5); }) : []; }
  var FROM = { i: 'Illinois DOT', w: 'Washington State DOT', m: 'Missouri DOT', d: 'Indiana DOT', c: 'Colorado DOT', k: 'Kansas DOT', t: 'Connecticut DOT', o: 'Ohio DOT', e: 'Minnesota DOT', b: 'District of Columbia', h: 'Oklahoma DOT', x: 'Texas DOT', f: 'Public notices and news', u: 'No height sign; the state signs 15 ft or less', g: 'Height sign, read in Google Street View', y: 'No height sign seen; one is required with less than 1 ft over the legal truck height', n: 'National Bridge Inventory',
    ID: 'Idaho Transportation Department', NV: 'Nevada DOT', OR: 'Oregon DOT', SF: 'City of San Francisco', BP: 'Caltrans, as listed by the City of Buena Park',
    DE: 'Delaware DOT', NH: 'New Hampshire DOT', ME: 'Maine DOT', PA: 'Pennsylvania DOT', MA: 'Massachusetts DOT', UT: 'Utah DOT', NM: 'New Mexico DOT', KSS: 'Kansas DOT', LN: 'Lancaster County, Nebraska', WY: 'Wyoming DOT' }, MAP = 'OpenStreetMap', FRA = 'FRA crossing inventory';
  function open(d) {
    if (!d || !d.osm) return null;
    var grid = new Map(), at = new Map(), list = rows(d.osm, function (p, lat, lng) {
      var f = p[3], b = { lat: lat, lng: lng, cm: p[2] ? parseInt(p[2], 36) * 0.254 : null, interstate: f.indexOf('i') >= 0, freeway: f.indexOf('m') >= 0, ramp: f.indexOf('r') >= 0, service: f.indexOf('s') >= 0, kind: f.indexOf('t') >= 0 ? 'transit' : f.indexOf('a') >= 0 ? 'old' : 'rail', brg: parseInt(p[4], 36) * 5, lenM: parseInt(p[5], 36), under: p[6], source: MAP, approx: false };
      at.set(p[0] && lat.toFixed(5) + ',' + lng.toFixed(5), b); return b;
    });
    // state and federal heights: the lower one counts
    rows(d.state, function (p, lat, lng) { var b = at.get(lat.toFixed(5) + ',' + lng.toFixed(5)), cm = parseInt(p[2], 36) * 0.254; if (b && (b.cm == null || cm < b.cm)) { b.cm = cm; b.source = FROM[p[3]] || ''; } });
    rows(d.fra, function (p, lat, lng) { list.push({ lat: lat, lng: lng, cm: null, interstate: false, freeway: false, ramp: false, service: false, kind: 'rail', brg: null, lenM: 0, under: p[2], alt: p[3] || '', source: FRA, approx: true }); });
    list.forEach(function (b, i) { b.id = 'r' + i; b.over = b.kind === 'transit' ? 'Train line' : b.kind === 'old' ? 'Old railroad' : 'Railroad'; var k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); });
    // streets that run lengthwise beneath a line (Broadway in Brooklyn): one entry each, and a spot every 50 m or so to find it by
    var along = d.along ? d.along.split('~').map(function (s, i) {
      var p = s.split('|'), n = p[3].split(','), la = 0, ln = 0, pts = [], kind = p[1].indexOf('t') >= 0 ? 'transit' : p[1].indexOf('a') >= 0 ? 'old' : 'rail'; for (var j = 0; j < n.length; j += 2) pts.push([(la += parseInt(n[j], 36)) / 1e5, (ln += parseInt(n[j + 1], 36)) / 1e5]);
      var S = { id: 's' + i, lat: pts[pts.length >> 1][0], lng: pts[pts.length >> 1][1], cm: p[2] ? parseInt(p[2], 36) * 0.254 : null, interstate: p[1].indexOf('i') >= 0, kind: kind, lenM: 0, under: p[0], source: MAP, approx: false, lengthwise: true, over: kind === 'transit' ? 'Train line' : kind === 'old' ? 'Old railroad' : 'Railroad' };
      pts.forEach(function (q, j) { var a = pts[Math.max(0, j - 1)], z = pts[Math.min(pts.length - 1, j + 1)], k = Math.floor(q[0] / CELL) + ',' + Math.floor(q[1] / CELL), b = { id: S.id + '.' + j, stretch: S, lat: q[0], lng: q[1], brg: (Math.atan2((z[1] - a[1]) * Math.cos(q[0] * RAD), z[0] - a[0]) / RAD + 360) % 180, cm: S.cm, interstate: S.interstate, kind: kind, lenM: 0, under: S.under, source: MAP, approx: false, over: S.over }, l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); });
      return S;
    }) : [];
    return { list: list, along: along, grid: grid, date: d.date, maxCm: d.maxCm };
  }

  function verdict(b, needCm, interstate) { return b.cm != null ? b.cm < needCm - 0.01 ? 'low' : 'fits' : b.interstate || interstate ? 'allowed' : 'unknown'; }

  /** Bridges within reachM of a line {pts, cum, length}: [{bridge, d, off, along}], along = degrees between route and road. */
  function near(db, line, reachM) {
    var out = [], last = new Map(), P = line.pts, reach = reachM || 60, pad = 0.0015;
    for (var i = 1; i < P.length; i++) {
      var a = P[i - 1], b = P[i], kx = 111320 * Math.cos(a[0] * RAD), ky = 110574, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, L2 = dx * dx + dy * dy;
      var y0 = Math.min(a[0], b[0]) - pad, y1 = Math.max(a[0], b[0]) + pad, x0 = Math.min(a[1], b[1]) - pad * 2, x1 = Math.max(a[1], b[1]) + pad * 2;
      for (var y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) for (var x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) {
        var l = db.grid.get(y + ',' + x) || [];
        for (var j = 0; j < l.length; j++) {
          var q = l[j]; if (q.lat < y0 || q.lat > y1 || q.lng < x0 || q.lng > x1) continue;
          var ex = (q.lng - a[1]) * kx, ey = (q.lat - a[0]) * ky, t = L2 ? Math.max(0, Math.min(1, (ex * dx + ey * dy) / L2)) : 0, off = Math.hypot(ex - dx * t, ey - dy * t); if (off > reach) continue;
          var d = line.cum[i - 1] + (line.cum[i] - line.cum[i - 1]) * t, turn = q.brg == null || !L2 ? 0 : Math.abs(((Math.atan2(dx, dy) / RAD - q.brg) % 180 + 270) % 180 - 90), h = last.get(q.id);
          if (h && d - h.end < 400) { h.end = d; if (Math.abs(off - h.off) < 0.05 && Math.abs(d - h.d) < 0.05) h.corner = Math.min(turn, h.along) <= 35 && Math.abs(turn - h.along) > 45; else if (off < h.off) { h.off = off; h.d = d; h.along = turn; h.corner = false; } } else { h = { bridge: q, d: d, end: d, off: off, along: turn }; last.set(q.id, h); out.push(h); }     // a route can pass the same bridge twice
        }
      }
    }
    return out;
  }

  /**
   * pieces: TruckRoute.roads() with names and bridge flags, or null.
   * -> { avoid, allowed, unsure }, each [{bridge, d, offM, why}]. avoid: why 'low' or 'unknown'. allowed: interstate, height unknown.
   * unsure: can't tell which road the route is on there, or the place is only roughly known.
   */
  function pieceAt(pieces, d) { for (var i = 0; i < pieces.length; i++) if (pieces[i].to >= d) return pieces[i]; return pieces[pieces.length - 1]; }
  function check(db, line, pieces, needCm) {
    var out = { avoid: [], allowed: [], unsure: [] };
    near(db, line).forEach(function (h) {
      var b = h.bridge, here = null; if (pieces) for (var i = 0; i < pieces.length; i++) if (pieces[i].to >= h.d || i === pieces.length - 1) { here = pieces[i]; break; }
      var names = here && here.names || [], inter = !!here && !/ramp/.test(here.use || '') && names.some(function (n) { return /^I[ -]?\d/.test(n); }), v = verdict(b, needCm, inter), hit = { bridge: b, d: h.d, offM: Math.round(h.off), why: v }; if (v === 'fits') return;
      var text = b.under + (b.alt ? ' / ' + b.alt : ''), same = names.length && b.under ? low.named(names, text) : null;
      // the place is only roughly known. A road the map has no name for may be that one, unless the list gives a highway's number (the map would have it) or a path, or the
      // route takes a road of that name right beside it
      if (b.approx) { if (v !== 'allowed' && (same || here && !names.length && h.off <= 9 && !/ramp/.test(here.use || '') && !/\b(PATH|TRAIL|PED|PEDESTRIAN|WALK)/i.test(text.replace(/PublicPath/, 'PATH')) && !low.numbers(text).some(function (n) { return !/^C/.test(n); }) && !pieces.some(function (p) { return p.to > h.d - 60 && p.from < h.d + 60 && p.names && p.names.length && low.named(p.names, text); }))) out.unsure.push(hit); return; }
      // An angle means crossing that road, not being on it. But when the route keeps to a road of that name for 20 m on both sides, the road only bends
      // there (East Clearfield Street, Philadelphia). On it on one side only, right at the spot: it turns the corner under the tracks, so it's told and not avoided.
      // the nearest spot is a corner of the route, and only one of the two roads there runs the bridge's way: the bridge can be just behind the corner. Told, not avoided
      if (h.corner && h.off > 5) { if ((h.off <= 12 && same !== false || h.off <= 20 && same) && v !== 'allowed' && !(here && here.bridge)) out.unsure.push(hit); return; }
      if (h.along > 35) { var on = function (d) { var p = pieceAt(pieces, d); return !!p && !!p.names && low.named(p.names, text); }; if (!same || h.off > 5 || !on(h.d - 20) || !on(h.d + 20)) { if (same && h.off <= 5 && v !== 'allowed') out.unsure.push(hit); return; } }
      var deck = !!here && here.bridge;                                 // the route is itself on a bridge here: maybe over the railroad
      if (h.off <= 12 && !deck && (same !== false || h.off <= 4) || h.off <= 30 && same && !deck) out[v === 'allowed' ? 'allowed' : 'avoid'].push(hit);
      else if (v !== 'allowed' && (h.off <= 12 || h.off <= 25 && same == null)) out.unsure.push(hit);
    });
    // all spots of one street in a row are one bridge to tell about; ds = where they are along the route
    Object.keys(out).forEach(function (k) { var last = new Map(); out[k] = out[k].filter(function (h) {
      var S = h.bridge.stretch, o = S && last.get(S.id); if (!S) return true; if (o && h.d - o.ds[o.ds.length - 1] < 200) { o.ds.push(h.d); o.d = (o.ds[0] + h.d) / 2; o.offM = Math.min(o.offM, h.offM); return false; }
      h.bridge = S; h.ds = [h.d]; last.set(S.id, h); return true;
    }); });
    return out;
  }

  /** Two spots on the route's road, one before the bridge and one after, for the router's exclude_locations. Lengthwise beneath a line: up to eight on the part the route drives. */
  function spots(line, hit, at) { var n = hit.ds && Math.min(8, hit.ds.length), few = []; if (n) { for (var i = 0; i < n; i++) few.push(at(line, hit.ds[n > 1 ? Math.round(i * (hit.ds.length - 1) / (n - 1)) : 0])); return few; } var m = 20 + hit.bridge.lenM / 2; return [hit.d - m, hit.d + m].filter(function (d) { return d > 0 && d < line.length; }).map(function (d) { return at(line, d); }); }
  function label(b) { return b.over + (b.lengthwise ? ' above ' : ' bridge over ') + (b.under || 'a road') + ', ' + (b.cm == null ? 'height not known' : 'listed ' + low.height(b.cm)); }

  var api = { open: open, near: near, check: check, verdict: verdict, spots: spots, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RailBridges = api;
})(typeof window === 'undefined' ? globalThis : window);
