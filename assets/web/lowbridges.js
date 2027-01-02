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
  /**
   * Where the listed bridges are on the map (tools/gen-bridge-map.js, docs/BRIDGE_MAP.md; © OpenStreetMap contributors, ODbL): number of the bridge in its list (steps) |
   * latitude and longitude from the listed point (1e-5 degrees) | which way the road runs, degrees 0-179 | the map's names for it, - when it has none, empty when the listed name fits | d: doubtful.
   * -> Map(number -> {lat, lng, brg, names, sure})
   */
  function mapped(text) {
    var out = new Map(), i = 0; if (text) text.split('~').forEach(function (s) { var p = s.split('|'); i += parseInt(p[0], 36); out.set(i, { lat: parseInt(p[1] || '0', 36) / 1e5, lng: parseInt(p[2] || '0', 36) / 1e5, brg: +p[3] || 0, names: p[4] === '-' ? [] : p[4] ? p[4].split(';') : null, sure: p[5] !== 'd' }); });
    return out;
  }
  /** Puts a bridge where the map has it. A doubtful one stays where its list says, and the map's place is one more to look at. */
  function place(b, m) { if (!m) return b; b.map = { lat: b.lat + m.lat, lng: b.lng + m.lng, brg: m.brg, names: m.names, sure: m.sure }; if (m.sure) { b.lat = +b.map.lat.toFixed(5); b.lng = +b.map.lng.toFixed(5); } return b; }
  function open(d) {
    if (!d || !d.text) return null;
    var grid = new Map(), la = 0, A = mapped(d.acrossMap), N = mapped(d.underMap);
    function put(b) { var k = Math.floor(b.lat / CELL) + ',' + Math.floor(b.lng / CELL), l = grid.get(k); if (l) l.push(b); else grid.set(k, [b]); return b; }
    var list = d.text.split('~').map(function (s, i) {
      var p = s.split('|'); la += parseInt(p[0], 36);
      var m = N.get(i), b = { id: i, lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, cm: +p[2], lenM: +p[3], under: p[4], over: p[5], clear: p[6] ? p[6].split(';') : null };
      if (m) b.map = { lat: b.lat + m.lat, lng: b.lng + m.lng, brg: m.brg, names: m.names, sure: m.sure }; return put(b);      // the row's own place stays: the listed bridge is there, the road beneath can be at its far end
    });
    la = 0; if (d.across) list = list.concat(d.across.split('~').map(function (s, i) {
      var p = s.split('|'); la += parseInt(p[0], 36);
      return put(place({ id: list.length + i, across: true, lat: la / 1e5, lng: parseInt(p[1], 36) / 1e5, cm: +p[2], laneCm: +p[3] || null, lenM: +p[4], doubt: p[5] === '?', other: p[5] === '-', under: p[6], over: p[7] }, A.get(i)));
    }));
    return { list: list, grid: grid, date: d.date, maxCm: d.maxCm };
  }

  /** Route numbers in a name, as 'I30', 'US67', 'S161' (state) or 'C12' (county). */
  function numbers(s) {
    var out = [], re = /\b(INTERSTATE(?: (?:ROUTE|RTE|RT|HIGHWAY|HWY))?|FAI|IH|IR|I|U ?S ?(?:HIGHWAY|HGWY|HWY|ROUTE|RTE|RT|R|H)|U ?S|COUNTY ROAD|COUNTY RD|COUNTY HIGHWAY|COUNTY HWY|COUNTY ROUTE|COUNTY RTE|COUNTY TRUNK HIGHWAY|CO RD|CO ROAD|CO HWY|CSAH|CTH|CH|CR|FM|RM|STATE HIGHWAY|STATE HWY|STATE ROUTE|STATE ROAD|ST HWY|HIGHWAY|HWY|ROUTE|RTE|RT|[A-Z]{2}) ?0*(\d{1,4})\b(?! ?(?:ST|ND|RD|TH)\b(?! ?\d))/g, m;      // 173 ST 173 is two numbers of a road, not 173rd Street
    while ((m = re.exec(s))) { var t = m[1].replace(/ /g, ''); if (t === 'IR') out.push('S' + +m[2]);      // an interstate in Ohio, an Indian route in Arizona
      out.push((/^(INTERSTATE.*|FAI|IH|IR|I)$/.test(t) ? 'I' : /^US/.test(t) ? 'US' : /^(CO|CR$|CH$|CSAH$|CTH$|FM$|RM$)/.test(t) && !/^CO$/.test(t) ? 'C' : 'S') + +m[2]); }
    return out;
  }
  var KIND = /\b(STREET|ST|ROAD|RD|AVENUE|AVE|AV|BOULEVARD|BLVD|DRIVE|DR|LANE|LN|PARKWAY|PKWY|HIGHWAY|HWY|COURT|CT|PLACE|PL|FREEWAY|FWY|EXPRESSWAY|EXPY|TURNPIKE|TPKE|PIKE|WAY|CIRCLE|CIR|TRAIL|TERRACE|TER|TPK|STR|RDWY|ROADWAY|BLV|BVD|PKY|TRL|TR|EXPWY|EXWY|EXT|NORTH|SOUTH|EAST|WEST|NORTHEAST|NORTHWEST|SOUTHEAST|SOUTHWEST|N|S|E|W|NE|NW|SE|SW|NB|SB|EB|WB)\b/g;
  // the lists cut words short, each in its own way; a number behind it means a road (CR 12, MT 3)
  var SHORT = { CRK: 'CREEK', CK: 'CREEK', CR: 'CREEK', RIV: 'RIVER', RVR: 'RIVER', RV: 'RIVER', FK: 'FORK', FKS: 'FORKS', HL: 'HILL', HLS: 'HILLS', HTS: 'HEIGHTS', MT: 'MOUNT', MTN: 'MOUNTAIN', FT: 'FORT', SPG: 'SPRING', SPGS: 'SPRINGS', SPRG: 'SPRING', SPRGS: 'SPRINGS', VLY: 'VALLEY', VLLY: 'VALLEY', CTR: 'CENTER', CNTR: 'CENTER', CEN: 'CENTER', SCH: 'SCHOOL', LK: 'LAKE', LKS: 'LAKES', LNDG: 'LANDING', LDG: 'LANDING', PT: 'POINT', ISL: 'ISLAND', FRY: 'FERRY', FY: 'FERRY', LTL: 'LITTLE', LIL: 'LITTLE', CEM: 'CEMETERY', HOL: 'HOLLOW', HLW: 'HOLLOW', HOLW: 'HOLLOW', RDG: 'RIDGE', BYU: 'BAYOU', BYO: 'BAYOU', CYN: 'CANYON', CNYN: 'CANYON', GRV: 'GROVE', JCT: 'JUNCTION', BRG: 'BRIDGE', BRDG: 'BRIDGE', BRDGE: 'BRIDGE', CHUR: 'CHURCH', CHRCH: 'CHURCH', MDW: 'MEADOW', MDWS: 'MEADOWS', ML: 'MILL', MLS: 'MILLS', PRK: 'PARK', FRM: 'FARM', FLD: 'FIELD', GDN: 'GARDEN', TWN: 'TOWN', BCH: 'BEACH', CHPL: 'CHAPEL', MEM: 'MEMORIAL', MLK: 'MARTIN LUTHER KING', JFK: 'JOHN F KENNEDY', SAINT: 'ST' };
  'ZERO ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN ELEVEN TWELVE'.split(' ').forEach(function (w, i) { if (i) SHORT[w] = String(i); });
  'FIRST SECOND THIRD FOURTH FIFTH SIXTH SEVENTH EIGHTH NINTH TENTH ELEVENTH TWELFTH'.split(' ').forEach(function (w, i) { SHORT[w] = i + 1 + 'TH'; });
  function whole(s) { return s.replace(/\bCH(?= (?:RD|ROAD)\b)/g, 'CHURCH').replace(/\b([A-Z]{2,8})\b(?! ?\d)/g, function (x) { return Object.prototype.hasOwnProperty.call(SHORT, x) ? SHORT[x] : x; }); }
  function plain(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/U\.\s?S\.?/g, 'US').replace(/[^A-Z0-9]+/g, ' ').replace(/\b(\d+) ?(?:ST|ND|RD|TH)\b(?! ?\d)/g, '$1TH').replace(/\b(\d+)(?= (?:STREET|AVENUE|AVE)\b)/g, '$1TH').trim(); }
  function core(s) { return whole(s).replace(KIND, ' ').replace(/\b([A-Z]{4,})S\b/g, '$1').replace(/\s+/g, ' ').trim(); }      // OFFUTT is the map's Offutts
  /** Is any of a road's names in the inventory's text? */
  function named(names, text) {
    var t = plain(text), n = numbers(t), c = ' ' + core(t) + ' ', whole = String(text || '').split(' / ').map(plain);
    return (names || []).some(function (x) { var p = plain(x), k = numbers(p); if (p.length > 3 && whole.indexOf(p) >= 0) return true;      // word for word: MO E, Road C and Southwest 80 Road have too little left without ROAD and the like
      if (k.length) return k.some(function (q) { return n.indexOf(q) >= 0; }); var q = core(p); return q.length > 2 && (c.indexOf(' ' + q + ' ') >= 0 || q.length > 5 && c.replace(/ /g, '').indexOf(q.replace(/ /g, '')) >= 0); });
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
  // a road beside a highway: IH 20 NFR, IH 610 NBFR. FR 148 is a forest road
  var FRONT = /\b(SERVICE|SERV|SVC|FRONTAGE|FRTG|FRNTG|FEEDER|(?:[NSEW]B?)? ?FR(?! ?\d))\b/, BIG = /^I \d+$/;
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
   *   Where the bridge's place is known on the map (b.map, docs/BRIDGE_MAP.md), place, direction and the map's own name decide: sure on that road, and
   *   nothing on another one. A doubtful place only ever adds a likely.
   * When the best lane is high enough and only the lowest point isn't: likely at most, because signs on trusses mostly go by
   * the lowest point; unsure when what is low isn't the bridge's own framing (other).
   */
  function crossing(b, line, pieces, p, needCm) {
    var half = Math.min(b.lenM / 2, 100), close = p.off <= 40 + Math.min(half, 60), hit = { bridge: b, d: p.d, offM: Math.round(p.off) };
    if (!pieces) return close ? hit : null;
    // OLD US 50 isn't US 50, and a ramp of I-84 isn't I-84
    var front = FRONT.test(plain(b.over)); function onBig(names) { return front && names.some(function (n) { return BIG.test(n); }); }      // on the interstate, not on the road beside it
    function carries(names) { return !onBig(names) && named(names.concat(names.map(function (n) { return plain(n).replace(/\b(COVERED )?BRIDGE\b/, ''); })), b.over) && (!PART.test(plain(b.over)) && !front || names.some(function (n) { return PART.test(plain(n)) || FRONT.test(plain(n)); })); }
    function gap(r) { return Math.max(0, r.from - p.d, p.d - r.to); }
    var run = null, runs = [], here; pieces.forEach(function (x) {      // a bridge can be several pieces of road
      if (!x.bridge) { run = null; return; } if (!run) runs.push(run = { from: x.from, names: [], twoWay: true });
      run.to = x.to; run.names = run.names.concat(x.names || []); if (x.oneWay) run.twoWay = false;
    });
    run = runs.filter(function (r) { return gap(r) <= 40 + half; }).sort(function (x, y) { return carries(y.names) - carries(x.names) || gap(x) - gap(y); })[0];
    here = run ? run.names : (pieces.find(function (x) { return x.to >= p.d; }) || pieces[pieces.length - 1]).names || [];
    var m = b.map, q = m && (m.sure ? p : passes(line, m, p.d)), on = q && turn(way(line, q.d), m.brg) <= 35;
    // the same road as on the map: a name in common, or none on both
    function same(names) { return !onBig(names) && (m.names && !m.names.length ? !names.length : named(names, (m.names || []).join(' / ')) || !m.names && carries(names)); }
    if (q) {
      var at = pieces.find(function (x) { return x.to >= q.d; }) || pieces[pieces.length - 1], there = run && m.sure ? run.names : at.names || [], mine = same(there) || carries(there);
      if (on && mine && q.off <= ON && !(q.d <= 1 || q.d >= line.length - 1)) {
        hit.road = true; hit.offM = Math.round(q.off); hit.d = run && m.sure && run.from >= 1 && run.to <= line.length - 1 ? (run.from + run.to) / 2 : q.d; hit.sure = m.sure; hit.likely = !m.sure; if (m.sure) return rated(); var mapHit = hit; hit = { bridge: b, d: p.d, offM: Math.round(p.off) };
      } else if (m.sure && (!mine || !on && (!there.length || q.off <= ON))) { if (!on && !(mine && there.length) || q.off > (mine ? ON : SPOT)) return null; hit.likely = true; hit.sure = false; return rated(); }      // right there by another name, or on that road where it bends: say so. Else it is known to be another road
    }
    var usual = byList();
    // the router's map can have the road a few meters beside where it is now. One way, it could be the other half of a divided road
    if (m && m.sure && !usual && on && mine && there.length && q.off > ON && q.off <= NEAR && !at.oneWay && q.d > 1 && q.d < line.length - 1) { hit = { bridge: b, d: q.d, offM: Math.round(q.off), road: true, sure: false, likely: true }; return rated(); }
    return mapHit && !(usual && (usual.sure || usual.likely)) ? (hit = mapHit, rated()) : usual;
    function rated() { if (b.laneCm >= needCm) { hit.likely = hit.likely || hit.sure; hit.sure = false; } if (b.doubt || b.other && b.laneCm >= needCm) hit.sure = hit.likely = false; return hit; }
    function byList() {
    // River Road over WALLOOMSAC RIVER isn't the road beneath
    var top = carries(here), water = WATER.test(plain(b.under)); if (!top && (!close || !water && named(here, b.under))) return null;      // too far off, or the road beneath
    hit.road = top;      // the listed road's name is on it
    if (!top && p.off <= SPOT && /FERRY/.test(plain(b.over)) && pieces.some(function (x) { return /ferry/.test(x.use || '') && x.to >= p.d - 30 && x.from <= p.d + 30; })) { hit.likely = true; return rated(); }      // the ramp onto a ferry, which has a name of its own on the map
    // on a bridge without a name, right by a listed ramp: maps rarely name ramps, and can draw several as one long bridge (WV 6)
    hit.spot = !top && p.off <= SPOT && p.d > 30 && p.d < line.length - 30 && (water || OVER.test(plain(b.under)) || !!run && gap(run) === 0 && !here.length && /\bRAMPS?\b/.test(plain(b.over)));
    if (run) {
      var long = run.to - run.from, cut = run.from < 1 || run.to > line.length - 1, fits = !cut && b.lenM > 0 && Math.abs(long - b.lenM) <= Math.max(12, b.lenM * 0.35);
      hit.d = cut && long > 200 ? p.d : (run.from + run.to) / 2;
      hit.sure = p.off <= (top ? ON : fits ? SPOT : -1); hit.likely = !hit.sure && (top ? p.off <= NEAR && run.twoWay : p.off <= (fits ? 2 * SPOT : cut ? SPOT : -1));
    } else {
      if (!close || p.d <= 30 || p.d >= line.length - 30 || !top && !(water && b.lenM <= 60 && p.off <= SPOT)) { if (!hit.spot) return null; hit.only = true; }      // only: nothing but the place speaks for it, which isn't enough for a height
      hit.likely = top && p.off <= ON;
    }
    return rated();
    }
  }
  function turn(a, b) { var d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); }
  /** Which way a line runs at a distance along it, 0-179 degrees, over 20 m. */
  function way(line, d) { var a = spotAt(line, d - 10), b = spotAt(line, d + 10); return (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * RAD), b[0] - a[0]) / RAD + 360) % 180; }
  function spotAt(line, d) { var P = line.pts, C = line.cum, i = 1; d = Math.max(0, Math.min(line.length, d)); while (i < P.length - 1 && C[i] < d) i++; var t = C[i] > C[i - 1] ? (d - C[i - 1]) / (C[i] - C[i - 1]) : 0; return [P[i - 1][0] + t * (P[i][0] - P[i - 1][0]), P[i - 1][1] + t * (P[i][1] - P[i - 1][1])]; }
  /** A bridge whose place on the map is in doubt (b.map, not sure): is the route within offM meters of the listed point, runs along the doubtful match, and is on that same road? Not on a freeway, and not on the road beneath. */
  function doubtful(b, line, pieces, p, offM) {
    var m = b.map; if (!m || m.sure || p.off > offM || p.d <= 1 || p.d >= line.length - 1 || turn(way(line, p.d), m.brg) > 35) return false;
    var x = pieces.find(function (x) { return x.to >= p.d; }) || pieces[pieces.length - 1], N = x.names || [], own = named(N, b.over);
    if (/^(motorway|trunk)$/.test(x.cls || '') || !own && !WATER.test(plain(b.under)) && named(N, b.under)) return false;
    return m.names ? m.names.length ? own || named(N, m.names.join(' / ')) : !N.length || own : own;      // names null: the map has the listed name; none: a road without one
  }
  /** Where a line comes nearest to a place, within 400 m along it of a known pass. */
  function passes(line, m, d) {
    var best = { d: d, off: 1e9 }, P = line.pts, kx = 111320 * Math.cos(m.lat * RAD);
    for (var i = 1; i < P.length; i++) { if (line.cum[i] < d - 400 || line.cum[i - 1] > d + 400) continue; var a = P[i - 1], b = P[i], dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * 110574, ex = (m.lng - a[1]) * kx, ey = (m.lat - a[0]) * 110574, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, (ex * dx + ey * dy) / L2)) : 0, off = Math.hypot(ex - dx * t, ey - dy * t); if (off < best.off) best = { d: line.cum[i - 1] + (line.cum[i] - line.cum[i - 1]) * t, off: off }; }
    return best;
  }

  /** The road that runs beneath a bridge is known on the map (b.map, docs/UNDER_MAP.md): is the route on it, right there? -> {bridge, d, offM, sure} or null, which says nothing. */
  function beneath(b, line, pieces, p) {
    var m = b.map, q = passes(line, m, p.d); if (q.off > 15 || q.d <= 1 || q.d >= line.length - 1 || turn(way(line, q.d), m.brg) > 35) return null;
    var at = pieces.find(function (x) { return x.to >= q.d; }) || pieces[pieces.length - 1], N = at.names || [], own = named(N, b.under); if (!(m.names ? m.names.length ? named(N, m.names.join(' / ')) : !N.length : own)) return null;
    if (FRONT.test(plain(b.under)) && N.some(function (n) { return BIG.test(n); }) || !own && b.clear && b.clear.some(function (c) { return named(N, c); })) return null;      // the interstate beside the frontage road; or a road there that has more room
    return { bridge: b, d: q.d, offM: Math.round(q.off), sure: m.sure && !at.bridge };      // on a bridge itself there: it could be the one on top
  }
  /** pieces: TruckRoute.roads() with names and bridge flags. -> {under:[{bridge,d}], over:[…], unsure:[…]} */
  function check(db, line, pieces, needCm) {
    var out = { under: [], over: [], unsure: [] };
    near(db, line, needCm).forEach(function (h) { h.passes.forEach(function (p) {
      var m = !h.bridge.across && h.bridge.map && pieces ? beneath(h.bridge, line, pieces, p) : null, n = out.under.length + out.unsure.length;
      if (m && m.sure) { out.under.push(m); return; } byList(h, p); if (m && n === out.under.length + out.unsure.length) out.unsure.push(m);      // in doubt the map only adds a warning
    }); });
    function byList(h, p) {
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
    }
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

  var api = { open: open, near: near, check: check, crossing: crossing, mapped: mapped, place: place, passes: passes, doubtful: doubtful, numbers: function (s) { return numbers(plain(s)); }, named: named, FRONT: FRONT, height: height, label: label, room: room, meets: meets };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LowBridges = api;
})(typeof window === 'undefined' ? globalThis : window);
