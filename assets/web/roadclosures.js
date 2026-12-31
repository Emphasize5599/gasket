/* Published road closures against a route. Pure. Reading the lists: roadfeeds.js. Rules and doubts: docs/ROAD_UPDATES.md.
 *   avoid  the route's own road, in its direction, is closed for the whole time the rig could be there: go around, however far
 *   else   something about it isn't certain (why): keep the route and say so
 * A closure that is certainly on another road, for the other side, or over by then isn't mentioned.
 */
(function (root) {
  'use strict';
  var HOUR = 3600000, DAY = 24 * HOUR, MIN = 60000, CELL = 0.01, REACH = 35, MI = 1609.344;      // REACH: m between a closure's line and the route's
  function T() { return root.TruckRoute || require('./truckroute.js'); }
  function F() { return root.RoadFeeds || require('./roadfeeds.js'); }

  // ---------- is it the same road? ----------
  var STATE = 'A[KLRZ]|C[AOT]|DE|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY]';
  var WORDS = { STREET: 'ST', AVENUE: 'AVE', AV: 'AVE', ROAD: 'RD', DRIVE: 'DR', BOULEVARD: 'BLVD', LANE: 'LN', PARKWAY: 'PKWY', HIGHWAY: 'HWY', COURT: 'CT', PLACE: 'PL', TURNPIKE: 'TPKE', EXPRESSWAY: 'EXPY', FREEWAY: 'FWY', NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W', SAINT: 'ST', MOUNT: 'MT' };
  /** "I-94 EB" -> I94, "US 63" -> U63, "SH-36", "KS 36" -> S36, "RT OO", "MO OO" -> LOO, "Washington Street" -> WASHINGTON ST */
  function road(name) {
    var s = String(name || '').toUpperCase().replace(/[.'’]/g, '').replace(/[-_/,()]+/g, ' ').replace(/\b(NB|SB|EB|WB|(NORTH|SOUTH|EAST|WEST)BOUND|BUSINESS LOOP)\b/g, ' ').replace(/\s+/g, ' ').trim(), m;
    var bus = /\b(BUS|BUSINESS|BL|ALT|ALTERNATE|SPUR|BYP|BYPASS|TRUCK)\b/.exec(s); bus = bus ? bus[1].slice(0, 2) : ''; if (/\d/.test(s)) s = s.replace(/\b(BUS|BUSINESS|BL|ALT|ALTERNATE|SPUR|BYP|BYPASS|TRUCK)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if ((m = /^(?:I|IH|IS|INTERSTATE)(?: HWY| HIGHWAY)? ?0*(\d+)([NSEW]?)$/.exec(s))) return 'I' + m[1] + m[2] + bus;
    if ((m = /^(?:US|U S|USH|U)(?: HWY| HIGHWAY| ROUTE| RTE)? ?0*(\d+)([A-Z]?)$/.exec(s))) return 'U' + m[1] + m[2] + bus;
    if ((m = new RegExp('^(?:SR|SH|STH|S|SC|K|M|N|RT|RTE|ROUTE|HWY|HIGHWAY|STATE(?: HWY| HIGHWAY| ROAD| RD| ROUTE| RTE)?|' + STATE + ')(?: HWY| HIGHWAY| ROUTE| RTE| RT)? ?0*(\\d+)([A-Z]?)$').exec(s))) return 'S' + m[1] + m[2] + bus;
    if ((m = new RegExp('^(?:(?:RT|RTE|ROUTE|CTH|CO|COUNTY(?: HWY| ROAD)?|' + STATE + ') )?([A-Z]{1,2})$').exec(s))) return 'L' + m[1];
    return s.split(' ').map(function (w) { return WORDS[w] || w; }).join(' ');
  }
  /** true, false, or null when one of them has no name to go by */
  function named(a, b) {
    a = (a || []).map(road).filter(Boolean); b = (b || []).map(road).filter(Boolean); if (!a.length || !b.length) return null;
    return a.some(function (x) { return b.some(function (y) { if (x === y) return true; if (/\d/.test(x + y) || Math.min(x.length, y.length) < 6) return false; return (' ' + x + ' ').indexOf(' ' + y + ' ') >= 0 || (' ' + y + ' ').indexOf(' ' + x + ' ') >= 0; }); });
  }

  // ---------- where on the route? ----------
  function key(a, b) { return Math.floor(a / CELL) + ',' + Math.floor(b / CELL); }
  /** The route's stretches by where they are, so that thousands of closures can be looked up in it. */
  function grid(line) {
    var g = new Map(); for (var i = 1; i < line.pts.length; i++) {
      var p = line.pts[i - 1], q = line.pts[i], n = Math.max(1, Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) / CELL * 2)), last = '';
      for (var k = 0; k <= n; k++) { var s = key(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n); if (s === last) continue; last = s; var l = g.get(s); if (!l) g.set(s, l = []); if (l[l.length - 1] !== i) l.push(i); }
    } return g;
  }
  /** The nearest spot of the route within `most` meters: {d, off}, or null. A route that passes twice counts at its nearest. */
  function near(line, g, p, most) {
    var cy = Math.floor(p[0] / CELL), cx = Math.floor(p[1] / CELL), kx = Math.cos(p[0] * Math.PI / 180) * 111320, best = null;
    for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { var l = g.get((cy + a) + ',' + (cx + b)); if (l) for (var j = 0; j < l.length; j++) {
      var i = l[j], u = line.pts[i - 1], v = line.pts[i], x1 = (u[1] - p[1]) * kx, y1 = (u[0] - p[0]) * 110574, dx = (v[1] - u[1]) * kx, dy = (v[0] - u[0]) * 110574, L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0, off = Math.hypot(x1 + dx * t, y1 + dy * t);
      if (off <= most && (!best || off < best.off)) best = { off: off, d: line.cum[i - 1] + (line.cum[i] - line.cum[i - 1]) * t };
    } }
    return best;
  }
  function samples(pts) {
    var m = T().measure(pts), step = Math.max(25, m.length / 300), out = []; for (var d = 0; d < m.length; d += step) out.push(T().at(m, d)); out.push(pts[pts.length - 1]); return { pts: out, length: m.length };
  }
  /** The route's roads, kept small, for looking again later: 'end (m, base 36)|r (ramp) o (one way)|names' for each stretch. */
  function slim(pieces) {
    if (!pieces) return null; var out = [], last = ''; pieces.forEach(function (p) { var k = (/ramp|turn_channel/.test(p.use) ? 'r' : '') + (p.oneWay ? 'o' : '') + '|' + (p.names && p.names.length ? p.names : [p.name || '']).join(';').replace(/[|~]/g, ' '), e = Math.round(p.to).toString(36); if (k === last) out[out.length - 1] = e + '|' + k; else out.push(e + '|' + k); last = k; }); return out.join('~');
  }
  function fat(text) { if (!text) return null; var a = 0; return text.split('~').map(function (s) { var p = s.split('|'), b = parseInt(p[0], 36), o = { from: a, to: b, use: p[1].indexOf('r') >= 0 ? 'ramp' : 'road', oneWay: p[1].indexOf('o') >= 0, names: (p[2] || '').split(';').filter(Boolean) }; o.name = o.names[0] || ''; a = b; return o; }); }
  var AXIS = { N: [1, 0], S: [-1, 0], E: [0, 1], W: [0, -1] };
  /** Does the route run the way the sign says? 1 yes, -1 the other way, 0 can't tell (the road runs across that direction here). */
  function heading(line, a, b, dir) {
    if (!AXIS[dir]) return 0; var c = 0, wide = [800, 4000, 16000]; for (var i = 0; i < 3 && Math.abs(c) <= 0.4; i++) c = along(line, (a + b) / 2, Math.max(wide[i], (b - a) / 2), dir); return c > 0.4 ? 1 : c < -0.4 ? -1 : 0;      // I-80 East runs north for a while at the Nevada line
  }
  function along(line, mid, half, dir) {
    var p = T().at(line, mid - half), q = T().at(line, mid + half), y = (q[0] - p[0]) * 110574, x = (q[1] - p[1]) * 111320 * Math.cos(p[0] * Math.PI / 180), n = Math.hypot(x, y); if (n < 100) return 0;
    return (y * AXIS[dir][0] + x * AXIS[dir][1]) / n;
  }
  function between(pieces, a, b) { return pieces.filter(function (p) { return p.to > a && p.from < b; }); }
  /** -> null (not on this route) or {a, b: meters along it, why: [what isn't certain]} */
  function place(e, line, g, pieces) {
    var why = [], a, b, order = 0, point = e.geo === 'point';
    if (e.geo === 'line') {
      var s = samples(e.pts), hits = [], up = 0, down = 0, first = 0, end = 0; s.pts.forEach(function (p) { var h = near(line, g, p, REACH); if (h) { if (hits.length) h.d > hits[hits.length - 1].d ? up++ : down++; hits.push(h); } }); if (!hits.length) return null;
      var ds = hits.map(function (h) { return h.d; }).sort(function (x, y) { return x - y; }), step = s.length / Math.max(1, s.pts.length - 1), over = hits.length * step; a = ds[0]; b = ds[ds.length - 1];
      if (b - a > over * 1.5 + 500) why.push('place');      // in more than one place: the route leaves it and comes back, or passes twice
      if (s.length < 60) point = true;
      else { if (over < 250 && over < s.length * 0.5) return null;      // it only crosses the road, or turns off where the closure starts
        order = up > down * 3 ? 1 : down > up * 3 ? -1 : 0; }
    } else if (e.geo === 'ends') {
      var h1 = near(line, g, e.pts[0], REACH + 15), h2 = near(line, g, e.pts[1], REACH + 15); if (!h1 && !h2) return null;
      if (h1 && h2 && Math.abs(h1.d - h2.d) <= T().hav(e.pts[0], e.pts[1]) * 1.5 + 200) { a = Math.min(h1.d, h2.d); b = Math.max(h1.d, h2.d); order = h2.d > h1.d ? 1 : -1; if (b - a < 60) point = true; } else { a = b = (h1 || h2).d; point = true; }
    } else { var h = near(line, g, e.pts[0], REACH + 15); if (!h) return null; a = b = h.d; }
    if (point) why.push('extent');
    var on = pieces ? between(pieces, a - 5, b + 5) : null, real = on && on.filter(function (p) { return !/ramp|turn_channel/.test(p.use); }), same = real && named(e.roads, [].concat.apply([], real.map(function (p) { return p.names || [p.name]; })));
    if (!on) why.push('road'); else if (!real.length) return null;      // the route is on a ramp there; ramps closed are another matter
    else if (same === false) { if (point || e.geo === 'ends' || !/ /.test(road(e.roads[0])) || b - a < 250) return null; why.push('road'); } else if (same === null) why.push('road');
    // which side
    if (e.dir !== 'both') {
      var way = heading(line, a, b, e.dir), oneWay = !!real && real.every(function (p) { return p.oneWay; });
      if (way < 0 && order <= 0 || !way && order < 0 && !!e.dir) { if (oneWay || !real) return null; why.push('direction'); }      // on a two-way road a closure given for one side is often of both
      else if (!(way > 0 && (order >= 0 || e.dir))) why.push('direction');
    }
    return { a: a, b: b, why: why, road: same ? e.roads : null };
  }

  // ---------- when is the rig there? ----------
  /**
   * clock: {at: when this route starts (ms) or null, now, minutes: the whole route's, rests: false when stops for sleep are already counted, slackMin}.
   * -> {early, late}: the first and last moment the rig could be there. With no start time: any time in the next week.
   */
  function there(clock, share0, share1) {
    if (clock.at == null) return { early: clock.now, late: clock.now + 7 * DAY, open: true };
    var m0 = clock.minutes * share0, m1 = clock.minutes * share1, rest = clock.rests === false ? 0 : Math.floor(m1 / 480) * 12 * 60;
    return { early: clock.at + (m0 * 0.9 - 10) * MIN, late: clock.at + (m1 * 1.25 + 45 + rest + (clock.slackMin || 0)) * MIN };
  }
  /** -> null (not then) or [what isn't certain about the time] */
  function time(e, w, now) {
    var why = [], begun = e.began || e.start == null || e.start <= now, soon = e.type === 'incident' || e.type === 'weather', age = e.updated ? now - e.updated : null;
    if (e.start != null && !e.began && w.late < e.start) return null;
    if (e.end != null && w.early > e.end) { if (w.open || w.early - e.end > 2 * HOUR) return null; why.push('time'); }      // works often run over
    else if (e.start != null && !e.began && w.early < e.start || e.end != null && w.late > e.end) why.push('time');
    if (e.part) why.push('hours'); if (e.doubt) why.push('said');
    if (!begun && !e.startSure) why.push('planned');
    if (soon && e.end == null) { if (age != null && age > 2 * DAY) return null; if (w.early > now + 12 * HOUR) { if (e.type === 'incident') return null; why.push('time'); } else if (age == null || age > 6 * HOUR) why.push('old'); }
    else if (e.end == null && (age == null || age > 30 * DAY) && !e.began) why.push('old');
    return why;
  }

  // ---------- the check ----------
  function told(e, why, lim) { return { id: e.id, live: true, road: e.roads[0] || '', dir: e.dir, type: e.type, kind: e.kind, start: e.start, end: e.end, text: e.text.slice(0, 160), lat: e.pts[0][0], lng: e.pts[0][1], why: why.filter(function (x, i) { return why.indexOf(x) === i; }), limit: lim || null }; }
  function shortBy(lim, rig) { if (!lim || !rig) return null; var out = {}, any = false; [['widthIn', rig.widthIn], ['heightIn', rig.heightIn], ['lengthIn', rig.lengthFt && rig.lengthFt * 12], ['weightLb', rig.weightLb]].forEach(function (x) { if (lim[x[0]] && x[1] > lim[x[0]] + 1e-6) { out[x[0]] = lim[x[0]]; any = true; } }); return any ? out : null; }
  /** Spots of the route to keep off: inside the closure, never at its ends, where the way around joins. */
  function spots(line, a, b) {
    var L = b - a, n = Math.min(5, 1 + Math.floor(L / 1500)), out = []; if (L < 120) return [T().at(line, (a + b) / 2 - 20), T().at(line, (a + b) / 2 + 20)];
    for (var i = 0; i < n; i++) out.push(T().at(line, a + L * (i + 0.5) / n)); return out;
  }
  /**
   * lists: RoadFeeds.reader().look()'s lists. pieces: TruckRoute.roads() or null. rig: {heightIn, widthIn, lengthFt, weightLb}.
   * -> {on: [{bridge, d, avoid, sure, pts}], limits: [the same, for sizes and chains]}; `bridge` is the word TruckRoute uses for what a check found.
   */
  function check(lists, line, pieces, clock, rig) {
    var out = { on: [], limits: [] }, g = grid(line), now = clock.now, B = null; line.pts.forEach(function (p) { if (!B) B = [p[0], p[1], p[0], p[1]]; else { B[0] = Math.min(B[0], p[0]); B[1] = Math.min(B[1], p[1]); B[2] = Math.max(B[2], p[0]); B[3] = Math.max(B[3], p[1]); } });
    lists.forEach(function (l) { if (!l.ok || F().stale(l, now)) return; l.events.forEach(function (e) {
      if (e.side && e.kind !== 'chains') return; var lim = e.kind === 'limit' ? shortBy(e.limits, rig) : null; if (e.kind === 'limit' && !lim) return;
      if (e.pts.every(function (p) { return p[0] < B[0] - .01 || p[0] > B[2] + .01 || p[1] < B[1] - .01 || p[1] > B[3] + .01; }) && e.geo !== 'line') return;
      if (e.kind === 'closed' && e.end != null && e.end < now - 2 * HOUR) return;
      // nobody closes an interstate for weeks of road work: it's one side, a ramp, or the other lanes (I-80 in Lincoln, I-135 in Wichita)
      var long = e.type === 'work' && !e.began && e.kind === 'closed' && /^I\d/.test(road(e.roads[0])) && (e.end == null || e.end - (e.start || now) > 10 * DAY); if (long && e.geo === 'point') return;
      var p = place(e, line, g, pieces); if (!p) return; var L = line.length || 1, w = there(clock, p.a / L, p.b / L), t = time(e, w, now); if (!t) return;
      if (e.kind !== 'closed' && p.why.indexOf('road') >= 0) return; if (e.kind === 'chains' && w.early > now + 12 * HOUR) return;
      var why = p.why.concat(t, long ? ['said'] : []), sure = !why.length && e.kind === 'closed', h = { bridge: Object.assign(told(e, why, lim), { chains: e.chains || '', src: l.src.id, st: l.src.st[0] }), d: (p.a + p.b) / 2, a: p.a, b: p.b, avoid: sure, sure: sure, pts: sure ? spots(line, p.a, p.b) : [] };
      var into = e.kind === 'closed' ? out.on : out.limits, twin = into.find(function (x) { return x.a <= p.b + 300 && x.b >= p.a - 300 && named([x.bridge.road], [h.bridge.road]) !== false && x.bridge.chains === h.bridge.chains; });
      if (!twin) into.push(h); else if (sure && !twin.sure || !twin.sure && why.length < twin.bridge.why.length) into[into.indexOf(twin)] = h;      // two lists, or both sides, say the same: once, the surest
    }); });
    [out.on, out.limits].forEach(function (x) { x.sort(function (a, b) { return a.d - b.d; }); }); return out;
  }

  // ---------- for a route: which states, and ask ----------
  /** io: {reader, stateAt, now()}. look(line, pieces, clock, rig) -> check()'s answer with {checked, at, states}. */
  function open(io) {
    return { live: true, look: async function (line, pieces, clock, rig, wait) {
      var pts = [], states = [], n = Math.max(1, Math.ceil(line.length / 3000)), now = io.now ? io.now() : Date.now(); for (var i = 0; i <= n; i++) { var p = T().at(line, line.length * i / n), s = io.stateAt(p[0], p[1]); pts.push(p); if (s && states.indexOf(s) < 0) states.push(s); }
      var got = await io.reader.look(states, pts, wait), t = io.now ? io.now() : Date.now(), r = check(got.lists, line, pieces, Object.assign({}, clock, { now: t }), rig);
      return Object.assign(r, { checked: !!pieces && states.length > 0 && got.states.read.length > 0, at: got.lists.reduce(function (m, l) { return l.ok ? Math.min(m, l.read) : m; }, now), states: got.states });
    } };
  }

  // ---------- in words ----------
  var WAY = { N: ' northbound', S: ' southbound', E: ' eastbound', W: ' westbound' };
  var WHY = { place: 'whether it’s on your route isn’t certain', road: 'whether it’s your road isn’t certain', extent: 'how much of the road is closed isn’t given', direction: 'it may be only the other side of the road', time: 'it may be open when you get there', hours: 'it may be closed only part of the day', planned: 'it’s planned and hasn’t started', old: 'the report is old', said: 'the report reads as if some of the road is open' };
  function day(t) { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  function name(b) { return (b.road.replace(/ (NB|SB|EB|WB)$/, '') || 'A road') + (WAY[b.dir] || ''); }
  function until(b) { return b.end && b.end - Date.now() < 3 * 365 * DAY ? ' until about ' + day(b.end) : ''; }
  /** "I-70 westbound, reported closed until about Jan 6, 2027 (the state's own words)" */
  function label(b) {
    if (b.kind === 'chains') return name(b) + ': ' + (b.chains === 'TTA' ? 'trucks with trailers are being turned around' : b.chains === 'MAX' ? 'most chains required on all trucks' : 'chains required') + (b.text ? ' (' + b.text.split(':')[0] + ')' : '');
    if (b.kind === 'limit') return name(b) + ', road work: ' + sizes(b.limit) + until(b);
    return name(b) + ', reported closed' + until(b) + (b.text ? ' (' + b.text.slice(0, 90) + (b.text.length > 90 ? '…' : '') + ')' : '') + (b.why.length ? '; ' + b.why.slice(0, 2).map(function (w) { return WHY[w]; }).join(', and ') : '');
  }
  function ft(i) { var f = Math.floor(i / 12 + 1e-6), r = Math.round(i - f * 12); return f + ' ft' + (r ? ' ' + r + ' in' : ''); }
  function sizes(l) { var o = []; if (l.widthIn) o.push('width limit ' + ft(l.widthIn)); if (l.heightIn) o.push('height limit ' + ft(l.heightIn)); if (l.lengthIn) o.push('length limit ' + ft(l.lengthIn)); if (l.weightLb) o.push('weight limit ' + Math.round(l.weightLb).toLocaleString('en-US') + ' lb'); return o.join(', '); }
  var NAMES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'Washington, D.C.', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
  function list(sts) { var n = sts.map(function (s) { return NAMES[s] || s; }); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; }
  /** What was and wasn't looked at. s: {read, failed, none} -> [sentences] */
  function covered(s) {
    var o = []; if (!s) return ['Road closures weren’t looked for.']; if (s.read.length) o.push('Looked for closed roads in the lists of ' + list(s.read) + '. They’re mostly road work; a crash or storm may not be in them.');
    if (s.none.length) o.push('Gasket has no list of closed roads for ' + list(s.none) + '.'); if (s.failed.length) o.push('The list of closed roads for ' + list(s.failed) + ' couldn’t be read.'); if (!o.length) o.push('Road closures weren’t looked for.'); return o;
  }
  /** Two parts of a trip together: a state is read only when it was each time. */
  function join(all) { var o = { read: [], failed: [], none: [] }; ['failed', 'none', 'read'].forEach(function (k) { all.forEach(function (s) { (s && s[k] || []).forEach(function (x) { if (o.failed.indexOf(x) < 0 && o.none.indexOf(x) < 0 && o[k].indexOf(x) < 0) o[k].push(x); }); }); }); return o; }

  var api = { open: open, check: check, road: road, named: named, name: name, label: label, covered: covered, join: join, slim: slim, fat: fat, list: list, sizes: sizes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RoadClosures = api;
})(typeof window === 'undefined' ? globalThis : window);
