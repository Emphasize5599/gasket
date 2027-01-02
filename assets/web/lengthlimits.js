/* State limits on how long a truck, its trailer or its kingpin distance may be on a road (lengthlimits-data.js), checked against
 * a route. Pure. Rules, sources and doubts: docs/TURNING_ROOM.md.
 *   open(data) -> db; check(db, line, pieces, facts) -> {checked, on: [{bridge, d, from, to, avoid, sure, pts}]}
 *   facts: {semi, rig, truck, lengthFt, trailerFt, kpraFt, trailers}; null = not known, and then nothing is ever forbidden, only told.
 * What the state forbids: go around however far (sure). What it advises against: go around when that costs little.
 * It counts only when the route runs along the road (ALONG meters or more) and the map gives the road the same number or name. */
(function (root) {
  'use strict';
  var CELL = 0.01, STEP = 20, NEAR = 30, ALONG = 100, GAP = 150, UNNAMED = 300, RAD = Math.PI / 180, TURN = Math.cos(35 * RAD);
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
    return { list: list, grid: grid, date: d.date };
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
  function check(db, line, pieces, f) {
    var out = { checked: !!pieces, on: [] }; if (!pieces) return out;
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
    done.sort(function (a, b) { return a.from - b.from; }).forEach(function (r) {
      var certain = r.sure * STEP >= ALONG; if (!certain && r.n * STEP < UNNAMED) return;
      var R = db.list[r.i], from = Math.max(r.from, STOP_M), to = Math.min(r.to, line.length - STOP_M), mid = (r.from + r.to) / 2, p = F().at(line, mid), local = r.from < LOCAL_M || r.to > line.length - LOCAL_M;
      verdicts(r.i).forEach(function (x) {
        if (x.rule.through && local) return; var no = x.v === 'break' && certain, pts = [];
        if (no && to - from > 60) { var n = Math.min(4, Math.max(1, Math.round((to - from) / 1500))); for (var k = 0; k <= n; k++) pts.push(F().at(line, from + 30 + (to - from - 60) * k / n)); }
        out.on.push({ bridge: { id: R.id + ':' + R.rules.indexOf(x.rule), long: true, state: R.state, road: R.road, say: x.rule.say, adv: !!x.rule.adv, no: no, need: x.v === 'unknown' ? x.need : [], mi: Math.round((r.to - r.from) / 160.9344) / 10, lat: p[0], lng: p[1] }, d: mid, from: r.from, to: r.to, avoid: no && pts.length > 0, sure: no && !x.rule.adv, pts: pts });
      });
    });
    return out;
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
  var api = { open: open, check: check, judge: judge, told: told, key: key, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LengthLimits = api;
})(typeof window === 'undefined' ? globalThis : window);
