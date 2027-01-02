/* State limits on how long a truck, its trailer or its kingpin distance may be on a road (lengthlimits-data.js), checked against
 * a route. Pure. Rules, sources and doubts: docs/TURNING_ROOM.md.
 *   open(data) -> db; check(db, line, pieces, facts) -> {checked, on: [{bridge, d, from, to, avoid, sure, hard, pts}], gaps: [{state, road, mi}]}
 *     with db.zones, the cities where a long semi may use only some roads, as more hits
 *   unlisted(line, pieces, db) -> [{from, to}]: stretches, away from the ends, on roads without an interstate, US or state number that
 *     the map doesn't mark as open to long trucks either (db.marked, by way id)
 *   facts: {semi, rig, truck, lengthFt, trailerFt, kpraFt, trailers}; null = not known, and then nothing is ever forbidden, only told.
 * What the state forbids: go around however far (sure). What it advises against: go around when that costs little.
 * It counts only when the route runs along the road (ALONG meters or more) and the map gives the road the same number or name. */
(function (root) {
  'use strict';
  var CELL = 0.01, STEP = 20, NEAR = 30, ALONG = 100, TOUCH = 200, GAP = 150, UNNAMED = 300, RAD = Math.PI / 180, TURN = Math.cos(35 * RAD);
  // TOUCH: a route that meets a listed road for less than this, at a junction or its end, gets the warning but isn't sent around
  var END_M = 3 * 1609.344;      // near a stop some local road is needed in any case
  var STOP_M = 1609.344, LOCAL_M = 2 * 1609.344;      // the first and last mile stay free for reaching the stop; a limit for through traffic isn't for who stops within two
  function F() { return root.TruckRoute || require('./truckroute.js'); }
  function low() { return root.LowBridges || require('./lowbridges.js'); }
  function cell(y, x) { return Math.floor(y / CELL) * 100000 + Math.floor(x / CELL); }
  function open(d) {
    if (!d || !d.roads || !d.rules) return null;
    var grid = new Map(), list = d.roads.map(function (r, i) { return { id: 'len' + i, state: r[0], road: r[1], nums: r[2] ? r[2].split(' ') : [], name: r[3], rules: r[4].map(function (k) { return d.rules[k]; }) }; });
    function put(k, s) { var l = grid.get(k); if (!l) grid.set(k, [s]); else if (l[l.length - 1] !== s) l.push(s); }
    d.roads.forEach(function (r, i) { r[5].forEach(function (e) { var p = F().decode(e, 5); for (var j = 1; j < p.length; j++) {
      var a = p[j - 1], b = p[j], s = { i: i, a: a, b: b }, n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / (CELL / 2)) || 1;
      for (var k = 0; k <= n; k++) { var y = a[0] + (b[0] - a[0]) * k / n, x = a[1] + (b[1] - a[1]) * k / n; for (var u = -1; u < 2; u++) for (var v = -1; v < 2; v++) put(cell(y + u * CELL / 2, x + v * CELL / 2), s); }
    } }); });
    var at = 0, marked = new Set((d.marked || '').split(' ').filter(Boolean).map(function (x) { return at += parseInt(x, 36); }));      // ways the map marks as open to long trucks: each id as the step from the one before
    var zones = (d.zones || []).map(function (z, i) { var rings = z.rings.map(function (e) { return F().decode(e, 5); }), all = [].concat.apply([], rings), y = all.map(function (p) { return p[0]; }), x = all.map(function (p) { return p[1]; }); return { id: 'zone' + i, state: z.state, name: z.name, rings: rings, box: [Math.min.apply(null, y), Math.min.apply(null, x), Math.max.apply(null, y), Math.max.apply(null, x)], free: z.free || [], rules: z.rules }; });
    return { list: list, grid: grid, zones: zones, marked: marked, date: d.date, gaps: (d.gaps || []).map(function (g) { return { state: g[0], nums: g[1].split(' '), rule: d.rules[g[2]] }; }) };
  }
  /** 'ok', 'break' or 'unknown' for one rule. need: what isn't known. */
  function judge(rule, f) {
    var who = rule.who === 'semi' ? f.semi : rule.who === 'truck' ? f.truck : rule.who === 'rig' ? f.rig || f.truck : true; if (!who) return { v: 'ok' };
    if (rule.who === 'semi' && f.trailers > 1 && rule.ok.length) return { v: 'unknown', need: ['doubles'] };      // two trailers have limits of their own, which the lists don't give here
    var need = [], open = false, ok = rule.ok.some(function (o) {
      var miss = [], over = false;
      [['len', f.lengthFt, 'length'], ['trailer', f.trailerFt, 'trailer'], ['kpra', f.kpraFt, 'kpra']].forEach(function (x) { if (o[x[0]] == null) return;
        if (x[1] != null) { if (x[1] > o[x[0]] + 1e-9) over = true; }
        else if (x[0] === 'len' && f.trailerFt != null && f.trailerFt >= o.len || x[0] === 'kpra' && f.trailerFt != null && f.trailerFt <= o.kpra) { if (x[0] === 'len') over = true; }      // the whole is longer than its trailer, and the kingpin distance shorter
        else miss.push(x[2]); });
      if (over) return false; if (miss.length) { open = true; need = need.concat(miss.filter(function (m) { return need.indexOf(m) < 0; })); return false; } return true;
    });
    return ok ? { v: 'ok' } : open ? { v: 'unknown', need: need } : { v: 'break' };
  }
  /** Is this road one of the names the map gives the piece? true, false, or null when the map gives it no number to go by. */
  function same(r, names) {
    var n = []; names.forEach(function (x) { n = n.concat(low().numbers(x)); }); if (r.nums.some(function (q) { return n.indexOf(q) >= 0; })) return true;
    if (r.name && low().named(names, r.name)) return true; return n.length ? false : null;
  }
  /** A state's list says nothing about a road without a state, US or interstate number, and that isn't a yes: it may be a county road
   *  closed to long trucks. Motorways and trunk roads count as open without one; SR 600 and up are Virginia's and North Carolina's
   *  secondary roads. */
  // two letters and a number are a state road only with a state's letters: "Great Southern Overland Stage Route of 1849" is county road S2
  var NO_STATE = /\b(?!(?:A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CDR]|T[NX]|UT|V[AT]|W[AIVY]|US|I[HR]|C[HR]|[FR]M|RT)\b)[A-Z]{2} ?\d+\b/g;
  function numbered(p) {
    if (/^(motorway|trunk)$/.test(p.cls || '')) return true;
    return [].concat(p.names || [], p.name || []).some(function (x) { return !/^\s*(SR|State Route|State Road) ?-?(\d{4}|[6-9]\d\d)\b/i.test(x) && low().numbers(String(x).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').replace(NO_STATE, ' ')).some(function (n) { return n.charAt(0) !== 'C'; }); });
  }
  function unlisted(line, pieces, db) {
    var out = [], last = null; (pieces || []).forEach(function (p) {
      var a = Math.max(p.from, END_M), b = Math.min(p.to, line.length - END_M); if (b <= a || /ramp|turn_channel|ferry/.test(p.use || '') || numbered(p) || db && db.marked.has(p.way)) return;
      if (last && a - last.to < GAP) last.to = b; else out.push(last = { from: a, to: b });
    }); return out;
  }
  /** A road such a rig usually can't get round at all: a limit on the kingpin distance alone, nothing longer than so many feet, or no semis. */
  function hard(rule) { return !rule.adv && (rule.who === 'any' || !rule.ok.length || rule.ok.every(function (o) { return o.kpra != null && o.len == null && o.trailer == null; })); }
  // California without its neighbours: NV 88 goes on where CA 88 ends. Good to about a mile.
  var BORDER = { CA: [[42.01, -124.6], [42.01, -120], [39, -120], [35, -114.63], [34.3, -114.13], [33.4, -114.72], [32.72, -114.72], [32.53, -117.3], [33, -121], [40, -125]] };
  function inside(st, p) { return !!BORDER[st] && within(BORDER[st], p); }
  function within(b, p) { var on = false; for (var i = 0, j = b.length - 1; i < b.length; j = i++) if ((b[i][0] > p[0]) !== (b[j][0] > p[0]) && p[1] < (b[j][1] - b[i][1]) * (p[0] - b[i][0]) / (b[j][0] - b[i][0]) + b[i][1]) on = !on; return on; }
  /** State highways the state's own list leaves out, on a route of a rig that the usual limit could stop. */
  function missing(db, line, pieces, f, spots) {
    var m = new Map(); (db.gaps || []).forEach(function (g) {
      if (judge(g.rule, f).v === 'ok') return; pieces.forEach(function (p) {
        if (/ramp|ferry/.test(p.use || '')) return; var n = null; [].concat(p.names || [], p.name || []).forEach(function (x) { var k = new RegExp('^(?:' + g.state + '|SR|State (?:Highway|Route)|Highway|Route)[ -]?(\\d+)$', 'i').exec(String(x).trim()); if (k && g.nums.indexOf(k[1]) >= 0) n = k[1]; });
        if (n && inside(g.state, F().at(line, (p.from + p.to) / 2))) { var k = g.state + '-' + n; m.set(k, (m.get(k) || 0) + p.to - p.from); if (spots) spots.push({ from: p.from, to: p.to, fast: /^(motorway|trunk)$/.test(p.cls || '') }); }
      }); });
    return Array.from(m).filter(function (x) { return x[1] >= ALONG; }).map(function (x) { return { state: x[0].slice(0, 2), road: x[0], mi: Math.round(x[1] / 160.9344) / 10 }; });
  }
  function boxed(b, p) { return p[0] >= b[0] && p[1] >= b[1] && p[0] <= b[2] && p[1] <= b[3]; }
  /** Cities where a long semi may use only some roads (db.zones): every stretch inside on another road, for each rule the rig breaks.
   *  rule.open: [{num, box}], 'I*' = any interstate, box = only that part of the road. Ramps belong to the road they serve.
   *  home: the trip starts or ends in such a stretch, so no way is open all along. */
  function zoned(db, line, pieces, f) {
    var out = [], len = line.length; (db.zones || []).forEach(function (z) {
      if (!line.pts.some(function (p) { return p[0] > z.box[0] - .05 && p[0] < z.box[2] + .05 && p[1] > z.box[1] - .05 && p[1] < z.box[3] + .05; })) return;
      var broke = false; z.rules.forEach(function (rule, k) {
        var x = judge(rule, f); if (x.v === 'ok' || broke) return; if (x.v === 'break') broke = true; var runs = [], r = null;      // the stricter rule comes first and says it all
        pieces.forEach(function (p) {
          if (/ramp|ferry|turn_channel/.test(p.use || '')) return; var n = []; [].concat(p.names || [], p.name || []).forEach(function (s) { n = n.concat(low().numbers(s)); });
          var open = rule.open.filter(function (o) { return o.num === 'I*' ? n.some(function (q) { return /^I\d/.test(q); }) : n.indexOf(o.num) >= 0; }); if (open.some(function (o) { return !o.box; })) return;
          for (var d = p.from, e; d < p.to; d = e) { e = Math.min(p.to, d + 50); var q = F().at(line, (d + e) / 2); if (!boxed(z.box, q) || !z.rings.some(function (b) { return within(b, q); }) || z.free.some(function (b) { return boxed(b, q); }) || open.some(function (o) { return boxed(o.box, q); })) continue; if (r && d - r.to < UNNAMED) r.to = e; else runs.push(r = { from: d, to: e }); }
        });
        runs.forEach(function (r) {
          if (r.to - r.from < ALONG) return; var from = Math.max(r.from, STOP_M), to = Math.min(r.to, len - STOP_M), no = x.v === 'break', pts = [], mid = (r.from + r.to) / 2, p = F().at(line, mid);
          if (no && to - from > TOUCH) for (var n = Math.min(4, Math.max(1, Math.round((to - from) / 1500))), i = 0; i <= n; i++) pts.push(F().at(line, from + 30 + (to - from - 60) * i / n));
          out.push({ bridge: { id: z.id + ':' + k, long: true, state: z.state, road: z.name, say: rule.say, adv: false, no: no, need: no ? [] : x.need, mi: Math.round((r.to - r.from) / 160.9344) / 10, lat: p[0], lng: p[1] }, d: mid, from: r.from, to: r.to, avoid: pts.length > 0, sure: no, hard: false, home: pts.length > 0 && (r.from < STOP_M || r.to > len - STOP_M), pts: pts });
        });
      });
    }); return out;
  }
  function check(db, line, pieces, f) {
    var out = { checked: !!pieces, on: [], gaps: [] }; if (!pieces) return out; out.unchecked = []; out.gaps = missing(db, line, pieces, f, out.unchecked);      // unchecked: where those highways are, for a way around
    var P = line.pts, C = line.cum, run = new Map(), done = [], verdict = new Map(), names = new Map(), j = 0;
    function verdicts(i) { var v = verdict.get(i); if (!v) verdict.set(i, v = db.list[i].rules.map(function (r) { return Object.assign({ rule: r }, judge(r, f)); }).filter(function (x) { return x.v !== 'ok'; })); return v; }
    function named(i, k) { var key = i + '|' + k, v = names.get(key); if (v === undefined) names.set(key, v = same(db.list[i], [].concat(pieces[k].names || [], pieces[k].name || []))); return v; }
    for (var q = 1; q < P.length; q++) {
      var a = P[q - 1], b = P[q], L = C[q] - C[q - 1]; if (!(L > 0)) continue; var kx = 111320 * Math.cos(a[0] * RAD), ky = 110574, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, D = Math.hypot(dx, dy) || 1;
      for (var d = Math.ceil(C[q - 1] / STEP) * STEP; d < C[q]; d += STEP) {
        var t = (d - C[q - 1]) / L, y = a[0] + (b[0] - a[0]) * t, x = a[1] + (b[1] - a[1]) * t, l = db.grid.get(cell(y, x)); if (!l) continue;
        while (j < pieces.length - 1 && pieces[j].to < d) j++; if (/ramp|ferry/.test(pieces[j].use || '')) continue; var hit = {};
        for (var k = 0; k < l.length; k++) {
          var s = l[k]; if (hit[s.i] || !verdicts(s.i).length) continue; var ex = (s.b[1] - s.a[1]) * kx, ey = (s.b[0] - s.a[0]) * ky, px = (x - s.a[1]) * kx, py = (y - s.a[0]) * ky, E = ex * ex + ey * ey; if (!E) continue;
          var w = Math.max(0, Math.min(1, (px * ex + py * ey) / E)); if (Math.hypot(px - ex * w, py - ey * w) > NEAR || Math.abs(dx * ex + dy * ey) / (D * Math.sqrt(E)) < TURN) continue;
          var is = named(s.i, j); if (is === false) continue; hit[s.i] = true; var r = run.get(s.i);
          if (r && d - r.to > GAP) { done.push(r); r = null; } if (!r) run.set(s.i, r = { i: s.i, from: d, to: d, sure: 0, n: 0 }); r.to = d; r.n++; if (is) r.sure++;
        }
      }
    }
    run.forEach(function (r) { done.push(r); });
    done.sort(function (a, b) { return a.from - b.from; });
    // who starts or stops on a road is no through traffic on the rest of it, small gaps in the state's line included
    function home(list, near, gap) { var last = new Map(); list.forEach(function (r) { var o = last.get(r.i); if (near(r) || o && gap(o, r) < LOCAL_M) { r.local = true; last.set(r.i, r); } }); }
    home(done, function (r) { return r.from < LOCAL_M; }, function (o, r) { return r.from - o.to; }); home(done.slice().reverse(), function (r) { return r.to > line.length - LOCAL_M; }, function (o, r) { return o.from - r.to; });
    done.forEach(function (r) {
      var certain = r.sure * STEP >= ALONG; if (!certain && r.n * STEP < UNNAMED) return;
      var R = db.list[r.i], from = Math.max(r.from, STOP_M), to = Math.min(r.to, line.length - STOP_M), mid = (r.from + r.to) / 2, p = F().at(line, mid), local = !!r.local;
      verdicts(r.i).forEach(function (x) {
        if (x.rule.through && local) return; var no = x.v === 'break' && certain, pts = [];
        if (no && to - from > TOUCH) { var n = Math.min(4, Math.max(1, Math.round((to - from) / 1500))); for (var k = 0; k <= n; k++) pts.push(F().at(line, from + 30 + (to - from - 60) * k / n)); }
        out.on.push({ bridge: { id: R.id + ':' + R.rules.indexOf(x.rule), long: true, state: R.state, road: R.road, say: x.rule.say, adv: !!x.rule.adv, no: no, need: x.v === 'unknown' ? x.need : [], mi: Math.round((r.to - r.from) / 160.9344) / 10, lat: p[0], lng: p[1] }, d: mid, from: r.from, to: r.to, avoid: no && pts.length > 0, sure: no && !x.rule.adv, hard: no && hard(x.rule), pts: pts });
      });
    });
    out.on = out.on.concat(zoned(db, line, pieces, f)); return out;
  }
  /** One of each, with the miles of all its stretches; what the rig breaks first. */
  /** One road with one limit is one line, however many pieces the state's list has. */
  function key(b) { return b.state + '|' + b.road + '|' + b.say; }
  function told(hits) {
    var m = new Map(); hits.forEach(function (h) { var k = key(h.bridge), b = m.get(k); if (!b) m.set(k, Object.assign({}, h.bridge)); else { b.mi = Math.round((b.mi + h.bridge.mi) * 10) / 10; if (h.bridge.no && !b.no) { b.no = true; b.need = []; } } });
    function rank(b) { return b.no && !b.adv ? 0 : b.no ? 1 : 2; } return Array.from(m.values()).sort(function (a, b) { return rank(a) - rank(b); });
  }
  var NEED = { length: 'your total length', trailer: 'the trailer’s length', kpra: 'the distance from kingpin to rear axle', doubles: 'the limit for two trailers' };
  function label(b) { return b.road + ': ' + b.say + (b.need && b.need.length ? '. Gasket doesn’t know ' + b.need.map(function (k) { return NEED[k]; }).join(' or ') : ''); }
  var api = { open: open, check: check, judge: judge, told: told, key: key, label: label, unlisted: unlisted, numbered: numbered };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LengthLimits = api;
})(typeof window === 'undefined' ? globalThis : window);
