/* Truck drivers' hours for US freight (49 CFR part 395): the clocks, and where the trip's 10-hour stops and 30-minute breaks
 * go. A plan, not a log: the driver types in what is left and keeps their own log. Every number and assumption, and what the
 * rules say word for word: docs/DRIVING_HOURS.md.
 * Pure: runs in the page and in Node (tests/driving-hours.test.js). The pages are in drivinghoursui.js and tripui.js.
 *
 * State: minutes left before driving must stop. {drive, shift, brk}. Split sleeper time, the 60/70 hours, buses and other
 * countries aren't here yet; a rule set of their own goes next to `freight` in RULES. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports, MIN = 60000;
  /** 395.3(a): 11 h driving, a 14 h shift that nothing pauses, 30 min without driving after 8 h of it, 10 h off in a row. */
  var RULES = { freight: { drive: 660, shift: 840, breakAfter: 480, breakMinutes: 30, off: 600 } };
  // Ours, not the law's (docs/DRIVING_HOURS.md has the reasons)
  var MARGIN = 15;                    // minutes to spare at the main stop, unless the driver sets another
  var CHECK = 15;                     // minutes of work before driving after 10 h off, unless the driver sets another
  var BACKUP = [30, 60];              // the backup stop is best this many minutes before the main one
  var SIMILAR = 20;                   // a place known to take trucks is preferred to a later unknown one within this many minutes
  var LATER = 60;                     // say so when a legal place with less to spare is more than this many minutes further on
  var NEAR = 3;                       // miles from the route a place may be, in a straight line
  var ACCESS = { bend: 1.4, mph: 30, fixed: 1 };   // the drive to a place whose detour isn't known: straight line x bend, plus a minute each way
  var ROUNDS = 3;                     // times the stops are placed again on newer traffic before saying it doesn't settle
  var EPS = 1e-6;

  // ---------- who and what is left ----------
  function rig() { return root.Rig || (node ? require('./rig.js') : null); }
  /**
   * 'freight' | 'none' | 'ask'. What the driver chose wins. A semi is freight; a box truck, a commercial pickup or van and a
   * pickup or dually with a trailer are asked, because the rules depend on what the truck is used for. Everything else: none.
   */
  function rule(car) {
    if (!car) return 'none'; if (car.hoursRules === 'freight' || car.hoursRules === 'none') return car.hoursRules;
    var R = rig(), cls = R.large(car), tow = R.hooked(car);
    if (cls === 'motorhome' || car.useKind === 'bus') return 'none'; if (cls === 'semi') return 'freight'; if (cls === 'straight') return 'ask';
    if (car.use === 'commercial' && car.useKind === 'light') return 'ask'; if (!tow.length) return 'none';
    var truck = ['pickup', 'dually'].indexOf(R.vehicleClass(car)) >= 0 || car.type === 'pickup' || car.type === 'truck', lb = R.of(car, tow).weightLb;
    return truck && (lb == null || lb >= 10001) ? 'ask' : 'none';
  }
  function minutes(v, lo, hi, d) { v = v === '' || v == null ? NaN : +v; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; }
  function settings(car) { return { margin: minutes(car && car.hoursMargin, 0, 180, MARGIN), check: minutes(car && car.hoursCheck, 0, 180, CHECK) }; }
  /** The clocks after 10 hours off, once the checks before driving are done. */
  function full(check, r) { r = r || RULES.freight; return { drive: r.drive, shift: r.shift - (check || 0), brk: r.breakAfter }; }
  /** What was typed in, as the clocks at the moment of leaving; null when it's incomplete. typed: {fresh, drive, shift, brk} */
  function start(typed, check) {
    if (!typed) return null; if (typed.fresh) return full(check);
    var r = RULES.freight, s = { drive: minutes(typed.drive, 0, r.drive, NaN), shift: minutes(typed.shift, 0, r.shift, NaN), brk: minutes(typed.brk, 0, r.breakAfter, NaN) };
    return Number.isFinite(s.drive + s.shift + s.brk) ? s : null;
  }
  function copy(s) { return { drive: s.drive, shift: s.shift, brk: s.brk }; }
  function driven(s, m) { s.drive -= m; s.shift -= m; s.brk -= m; return s; }
  /** Time without driving. off: free of all work, so 10 h of it starts over. The shift runs on through anything shorter. */
  function stopped(s, m, off, check) {
    var r = RULES.freight; if (off && m >= r.off - EPS) return Object.assign(s, full(check));
    s.shift -= m; if (m >= r.breakMinutes - EPS) s.brk = r.breakAfter; return s;
  }
  /** The clock that runs out first: {limit: 'drive' | 'shift' | 'break', left}. */
  function first(s) { var l = Math.min(s.drive, s.shift, s.brk); return { limit: s.drive <= l ? 'drive' : s.shift <= l ? 'shift' : 'break', left: l }; }

  // ---------- the trip, minute by minute ----------
  /**
   * o: {state, depart (ms), end (mile), drive(a, b) -> minutes, check, margin, events, places, deadlines}
   * events, the stops the trip already has: {id, d, kind: 'fuel' | 'load' | 'rest', minutes, until, detour, off, name}. `detour`
   * is minutes of driving off the route and back; `until`: not left before then; `off`: may count as time off duty.
   * -> {rows: [{event, arrive, depart, minutes, before, after}], end: {arrive, before}, over: the first row past a limit}
   */
  function walk(o, added, holds) {
    var s = copy(o.state), pos = 0, clock = o.depart, carry = 0, rows = [], over = null;
    var list = (o.events || []).concat(added || []).map(function (e, i) { return [e, i]; }).sort(function (a, b) { return a[0].d - b[0].d || a[1] - b[1]; });
    function go(to, more) { var m = Math.max(0, o.drive(pos, to)) + carry + more; driven(s, m); clock += m * MIN; pos = to; carry = 0; }
    list.forEach(function (x) {
      var e = x[0], half = (e.detour || 0) / 2; go(e.d, half); carry = half;
      var before = copy(s), arrive = clock, m = Math.max(e.minutes || 0, holds && holds[e.id] || 0); if (Number.isFinite(e.until)) m = Math.max(m, (e.until - clock) / MIN);
      stopped(s, m, e.off, o.check); clock += m * MIN;
      var row = { event: e, arrive: arrive, depart: clock, minutes: m, before: before, after: copy(s) }; rows.push(row); if (!over && first(before).left < -EPS) over = row;
    });
    go(o.end, 0); var end = { arrive: clock, before: copy(s) }; if (!over && first(s).left < -EPS) over = end;
    return { rows: rows, end: end, over: over };
  }
  function rowOf(w, e) { return w.rows.find(function (r) { return r.event === e; }); }
  /** Each place as if the 10 h (or the break) were taken there: {place, arrive, spare, limit}. */
  function tries(o, added, holds, from, to, kind) {
    return (o.places || []).filter(function (p) { return p.d > from + 0.5 && p.d < o.end - 0.5 && p.d <= to + EPS && (kind !== 'off' || p.long !== false); }).map(function (p) {
      var e = event(o, p, kind), r = rowOf(walk(o, added.concat(e), holds), e), f = first(r.before); return { place: p, arrive: r.arrive, spare: f.left, limit: f.limit };
    }).sort(function (a, b) { return a.arrive - b.arrive; });
  }
  function event(o, p, kind) {
    var here = (o.events || []).some(function (e) { return e.kind === 'fuel' && e.id === p.id; });      // you're already there for fuel
    return { id: 'hours|' + p.id, d: p.d, kind: kind, hours: kind, minutes: kind === 'off' ? RULES.freight.off + (o.check || 0) : RULES.freight.breakMinutes, off: kind === 'off', detour: here ? 0 : p.detourMin || 0, name: p.name, place: p };
  }
  /** The last one, or one known to take trucks if it's reached at nearly the same time. */
  function last(list) { var z = list[list.length - 1], k = list.filter(function (x) { return x.place.known; }).pop(); return k && z.arrive - k.arrive <= SIMILAR * MIN ? k : z; }
  /** 30 to 60 minutes before the main stop, or as near to that as there is a place. */
  function backup(list, arrive) {
    var best = null; list.forEach(function (x) {
      var gap = (arrive - x.arrive) / MIN; if (gap < 5 || x.spare < -EPS) return;
      var score = Math.max(BACKUP[0] - gap, gap - BACKUP[1], 0) + (x.place.known ? 0 : SIMILAR) + Math.abs(gap - (BACKUP[0] + BACKUP[1]) / 2) / 1000;
      if (!best || score < best.score) best = { place: x.place, arrive: x.arrive, gap: gap, score: score };
    }); return best && { place: best.place, arrive: best.arrive, gap: best.gap };
  }
  /** Which mile a clock reaches zero at, between two miles. */
  function runsOut(o, added, holds, from, to, pick) {
    var lo = from, hi = to; for (var i = 0; i < 24; i++) { var mid = (lo + hi) / 2, e = { d: mid, minutes: 0, kind: 'probe' }; if (pick(rowOf(walk(o, added.concat(e), holds), e).before) >= 0) lo = mid; else hi = mid; } return lo;
  }
  /**
   * The stops the limits need, on top of the ones the trip has. Never past a limit: what can't be placed is in `missing`.
   * -> {rows, end, stops: [{event, main, backup, spare, limit, why}], holds: {eventId: minutes}, missing: {kind, d, limit, start},
   *     tight, late, ok}
   */
  function propose(o) {
    o = Object.assign({ margin: MARGIN, check: 0, events: [], places: [] }, o); var added = [], holds = {}, info = new Map(), missing = null, r = RULES.freight;
    for (var n = 0; n < 80; n++) {
      var w = walk(o, added, holds); if (!w.over) break;
      var at = w.over === w.end ? w.rows.length : w.rows.indexOf(w.over), to = w.over === w.end ? o.end : w.over.event.d, b = w.over.before, from = 0, since = 0, i;
      for (i = 0; i < at; i++) { if (w.rows[i].event.off && w.rows[i].minutes >= r.off - EPS) from = since = w.rows[i].event.d; else if (w.rows[i].minutes >= r.breakMinutes - EPS) since = w.rows[i].event.d; }
      var offAt = Math.min(b.drive, b.shift) < -EPS ? runsOut(o, added, holds, from, to, function (s) { return Math.min(s.drive, s.shift); }) : Infinity, brkAt = b.brk < -EPS ? runsOut(o, added, holds, since, to, function (s) { return s.brk; }) : Infinity;
      var rest = brkAt < offAt;
      if (rest && offAt < Infinity) {      // a break that buys less driving than it takes isn't worth it: stop for the 10 h instead
        var probe = { d: brkAt, minutes: 0, kind: 'probe' }, left = rowOf(walk(o, added.concat(probe), holds), probe).before; if (Math.min(left.drive, left.shift - r.breakMinutes) - o.margin < r.breakMinutes) rest = false;
      }
      if (rest) {
        // the driving still to come before the next 10 hours off, or the end
        var ahead = function (row) {
          var k = w.rows.indexOf(row), m = 0, p = row.event.d; for (var q = k + 1; q <= w.rows.length; q++) { var x = w.rows[q]; m += o.drive(p, x ? x.event.d : o.end); if (!x) break; p = x.event.d; if (x.event.off && x.minutes >= r.off - EPS) break; }
          return Math.min(m, row.after.drive, row.after.shift - Math.max(0, r.breakMinutes - row.minutes));
        };
        var pumps = w.rows.slice(0, at + 1).filter(function (x) { return x.event && x.event.kind === 'fuel' && x.event.d > since && x.minutes < r.breakMinutes && x.before.brk >= -EPS && ahead(x) <= r.breakAfter - o.margin; });
        var good = pumps.filter(function (x) { return x.before.brk >= o.margin; }), pump = (good.length ? good : pumps).pop(); if (pump) { holds[pump.event.id] = r.breakMinutes; continue; }
      }
      var kind = rest ? 'break' : 'off', all = tries(o, added, holds, rest ? since : from, Math.min(to, o.end), kind), fine = all.filter(function (x) { return x.spare >= o.margin - EPS; }), legal = all.filter(function (x) { return x.spare >= -EPS; });
      if (!legal.length) { var f = first(b); missing = { kind: kind, d: Math.min(offAt, brkAt), limit: rest ? 'break' : f.limit === 'break' ? 'shift' : f.limit, start: from === 0 }; break; }
      var pick = fine.length ? last(fine) : legal[legal.length - 1], e = event(o, pick.place, kind);
      if (!rest) { added = added.filter(function (x) { return x.d < e.d; }); Object.keys(holds).forEach(function (id) { var h = (o.events || []).find(function (x) { return x.id === id; }); if (h && h.d > e.d) delete holds[id]; }); }
      var lastLegal = legal[legal.length - 1]; info.set(e, { why: fine.length ? null : 'margin', later: !rest && fine.length && lastLegal.arrive - pick.arrive > LATER * MIN ? { place: lastLegal.place, spare: lastLegal.spare, gap: (lastLegal.arrive - pick.arrive) / MIN } : null, backup: rest ? null : backup(all, pick.arrive) }); added.push(e);
    }
    var z = walk(o, added, holds), end = first(z.end.before);
    var stops = added.slice().sort(function (a, b) { return a.d - b.d; }).map(function (e) { var row = rowOf(z, e), f = first(row.before), x = info.get(e); return { event: e, kind: e.kind, place: e.place, row: row, spare: f.left, limit: f.limit, why: x.why, later: x.later, backup: x.backup }; });
    var late = (o.deadlines || []).map(function (x) { var row = x.d >= o.end - 0.01 ? z.end : z.rows.find(function (q) { return q.event.id === x.id; }); return row && row.arrive > x.end + MIN ? { name: x.name, arrive: row.arrive, end: x.end, minutes: (row.arrive - x.end) / MIN } : null; }).filter(Boolean);
    return { rows: z.rows, end: z.end, stops: stops, holds: holds, missing: missing, over: z.over, tight: !z.over && end.left < o.margin ? end : null, late: late, ok: !z.over && !missing };
  }
  /** A 10-hour stop the trip already has: how much there is to spare, and the backup before it. */
  function chosen(o, row) {
    var i = (o.events || []).indexOf(row.event), before = o.events.slice(0, i), off = before.filter(function (e) { return e.off && Math.max(e.minutes || 0, 0) >= RULES.freight.off - EPS; }).pop(), f = first(row.before);
    var all = tries(Object.assign({}, o, { events: before.concat(o.events.slice(i + 1)) }), [], null, off ? off.d : 0, row.event.d - 0.5, 'off'); return { spare: f.left, limit: f.limit, backup: backup(all, row.arrive) };
  }
  function same(a, b) { function k(p) { return JSON.stringify([p.stops.map(function (s) { return s.event.id; }), Object.keys(p.holds).sort(), !!p.missing]); } return k(a) === k(b); }
  /**
   * The stops on the truck's own time with traffic, which depends on when you're where, which depends on the stops: placed
   * again on what `read` finds until they stay, at most ROUNDS times. read(plan) -> drive(a, b), or null when there is no
   * traffic to read. -> the plan with settled: true, or false when the last two still differed.
   */
  async function settle(o, read) {
    var p = propose(o); for (var i = 0; i < ROUNDS; i++) { var drive = await read(p); if (!drive) return Object.assign(p, { settled: true, rounds: i }); var q = propose(Object.assign({}, o, { drive: drive })); if (same(p, q)) return Object.assign(q, { settled: true, rounds: i + 1 }); p = q; }
    return Object.assign(p, { settled: false, rounds: ROUNDS });
  }

  // ---------- where a truck may stop ----------
  var CHAIN = /\b(love'?s|pilot|flying\s*j|petro\b|travel\s*centers? of america|ta (?:travel|express)|sapp bros|road ranger|bosselman|roady'?s|ambest)/i, STOP = /\btruck\s*-?\s*(?:stop|plaza|parking|center)|\btravel\s*(?:stop|plaza|center)|\btruckstop/i;
  /**
   * A rest place from restplaces.js: null when a truck can't stay there 10 h, else {known, unknown: [...]}. Only truck stops and
   * rest areas: a campground or a store's lot isn't a truck stop just because nothing says trucks are banned. check:
   * RestPlaces.vehicleCheck.
   */
  function suits(p, check) {
    if (!p || p.closed === true || p.truckSpaces === 0 || !check(p, { commercialTruck: true, overnight: true }).ok) return null;
    var name = String(p.name || ''), named = CHAIN.test(name) || STOP.test(name), kind = p.kind === 'rest_area' || p.kind === 'services' || p.kind === 'weigh_station';
    if (!kind && !(named && p.kind !== 'campground') && p.hgvAccess !== true) return null; if (p.stayMinutes != null && p.stayMinutes < RULES.freight.breakMinutes) return null;
    var known = named || p.truckSpaces > 0 || p.hgvAccess === true; return { known: known, long: p.stayMinutes == null || p.stayMinutes >= RULES.freight.off + CHECK, unknown: (known ? [] : ['truck parking']).concat(p.stayMinutes == null ? ['stay limit'] : []) };
  }
  /** A fuel station that is a truck stop: by its chain (Restrooms.chainOf) or because its name says so. */
  function truckStop(name, chain) { return /^(loves|pilot|ta)$/.test(chain || '') || STOP.test(name || ''); }
  /** false for a rest area on the other side of the road. heading: {lat, lng}, which way the route goes there. */
  function thisSide(dir, h) {
    if (!dir || !h) return true; var x = { N: h.lat, S: -h.lat, E: h.lng, W: -h.lng }[dir], long = Math.max(Math.abs(h.lat), Math.abs(h.lng)); return x == null || !(long > 0) || x / long > -0.3;
  }
  /**
   * rows: [{site, d, offset}] from RestPlaces; stations: [{id, name, lat, lng, d, detourMin}] of truck stop chains, whose
   * detours are worked out already. One list, in route order; a place in both is listed once.
   */
  function places(rows, stations, check, heading) {
    var out = (stations || []).map(function (s) { return Object.assign({ known: true, long: true, unknown: ['stay limit'], kind: 'services' }, s); });
    (rows || []).forEach(function (x) {
      var p = x.site, s = suits(p, check); if (!s || x.offset > NEAR || !thisSide(p.direction, heading && heading(x.d))) return;
      if (out.some(function (y) { return Math.abs(y.d - x.d) < 1 && Math.hypot((y.lat - p.lat) * 69, (y.lng - p.lng) * 69 * Math.cos(p.lat * Math.PI / 180)) < 0.3; })) return;
      out.push({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, d: x.d, kind: p.kind, known: s.known, long: s.long, unknown: s.unknown, spaces: p.truckSpaces || null, detourMin: 2 * (x.offset * ACCESS.bend / ACCESS.mph * 60 + ACCESS.fixed), about: true, site: p });
    });
    return out.sort(function (a, b) { return a.d - b.d; });
  }

  // ---------- the time-window calendar (windowschedule.js) ----------
  /**
   * A leg's parts ({kind: drive | fuel | charge | rest, minutes}) with the 10-hour stops and breaks they need, before any place is
   * known. h: {state, margin, check}; its state is left as it is at the end of the leg, for the next one.
   */
  function insert(parts, h) {
    var out = [], s = h.state, r = RULES.freight;
    parts.forEach(function (p) {
      if (p.kind !== 'drive') { out.push(p); stopped(s, p.minutes, p.kind === 'rest', h.check); return; }
      var left = p.minutes;
      for (var n = 0; left > EPS && n < 60; n++) {
        var f = first(s); if (left <= f.left + EPS) { out.push({ kind: 'drive', minutes: left }); driven(s, left); break; }
        var room = Math.max(0, f.left - h.margin); if (room > 0) { out.push({ kind: 'drive', minutes: room }); driven(s, room); left -= room; }
        var off = f.limit !== 'break' || Math.min(s.drive, s.shift - r.breakMinutes) - h.margin < r.breakMinutes, m = off ? r.off + h.check : r.breakMinutes;
        out.push({ kind: 'rest', minutes: m, hours: off ? 'off' : 'break' }); stopped(s, m, off, h.check);
      }
    });
    return out;
  }

  var api = { RULES: RULES, MARGIN: MARGIN, CHECK: CHECK, BACKUP: BACKUP, SIMILAR: SIMILAR, NEAR: NEAR, ACCESS: ACCESS, ROUNDS: ROUNDS, rule: rule, settings: settings, full: full, start: start, driven: driven, stopped: stopped, first: first, walk: walk,
    propose: propose, chosen: chosen, settle: settle, suits: suits, truckStop: truckStop, thisSide: thisSide, places: places, insert: insert };
  if (node) module.exports = api; else root.DrivingHours = api;
})(typeof window === 'undefined' ? globalThis : window);
