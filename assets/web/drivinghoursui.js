/* Truck drivers' hours on the trip's pages: the hours-left form in Timing, the Driving hours card in Stops and Departure, and
 * the button that puts the 10-hour stops and breaks into the trip as ordinary rest stops. The clocks and the choice of stops:
 * drivinghours.js. Assumptions: docs/DRIVING_HOURS.md. With the rules off nothing here shows, searches or changes a plan. */
(function (root) {
  'use strict';
  var DH = root.DrivingHours, MIN = 60000, WEEK = 'Your 60 hours in 7 days or 70 hours in 8 days can run out before these do. Gasket doesn’t count them, so check your log.', LOG = 'This is a plan, not a log. You keep your own log.', FULL = 'Gasket can’t know whether a lot is full.';
  var FIELDS = [['drive', 'Driving', 11], ['shift', 'Shift', 14], ['brk', 'Until your 30-minute break', 8]], LIMIT = { drive: '11 hours of driving', shift: '14-hour shift', 'break': '8 hours of driving without a break' };
  function span(m) { var neg = m < -0.5; m = Math.round(Math.abs(m)); var h = Math.floor(m / 60); return (neg ? '−' : '') + (h ? h + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min'); }
  function left(s) { return 'driving ' + span(s.drive) + ' · shift ' + span(s.shift) + ' · break due in ' + span(s.brk); }

  /** C: what tripui.js lends (see its DrivingHoursUI.init). */
  function init(A, C) {
    var esc = A.esc, T = root.Trip, search = null, held = new WeakMap(), adding = null, tried = null, failed = '', stations = [], learned = {}, fixed = null, unsettled = null;
    function car() { return C.car(); }
    function on() { return !!DH && C.allowed() && DH.rule(car()) === 'freight'; }
    function key() { var e = C.ends(); return JSON.stringify([car().id].concat(e.map(function (p) { return !p ? '' : Number.isFinite(+p.lat) && p.lat != null ? (+p.lat).toFixed(3) + ',' + (+p.lng).toFixed(3) : String(p.address || p.label || ''); }), C.day())); }
    /** What was typed for this trip, truck and day; hours for another one are never used. */
    function typed() { var h = C.trip().hoursLeft; return h && h.key === key() ? h : null; }
    function minutes(h, k) { var a = h[k + 'H'], b = h[k + 'M']; if ((a == null || a === '') && (b == null || b === '')) return ''; a = +(a || 0); b = +(b || 0); return a >= 0 && b >= 0 && b < 60 ? a * 60 + b : NaN; }
    function answer(h) { return h.fresh ? { fresh: true } : { drive: minutes(h, 'drive'), shift: minutes(h, 'shift'), brk: minutes(h, 'brk') }; }
    function state() { if (fixed) return fixed; var h = typed(); return h ? DH.start(answer(h), DH.settings(car()).check) : null; }

    // ---------- Timing ----------
    function need() { return on() && !state() ? { id: 'tHours', msg: 'How many hours do you have left when you leave? Fresh fills them in.' } : null; }
    function timingHtml() {
      if (!DH || !C.allowed()) return ''; var rule = DH.rule(car()); if (rule === 'none') return '';
      if (rule === 'ask') return '<div class="card" id="tHoursAsk"><h3>Driving hours</h3><p class="lead keep">Do you drive this under the US freight hours rules? They’re for commercial trucks, and pickups towing for work can count.</p><div class="hours-ask"><button type="button" class="btn tonal" data-hours-rule="freight">Yes, plan within them</button><button type="button" class="btn tonal" data-hours-rule="none">No</button></div></div>';
      var h = typed() || {}, set = DH.settings(car()), pick = h.fresh ? 'fresh' : h.key ? 'typed' : '', s = state();
      function row(f) { return '<div class="hours-row"><span>' + f[1] + '<small>up to ' + f[2] + ' h</small></span><label><input type="number" inputmode="numeric" min="0" max="' + f[2] + '" step="1" data-hours-f="' + f[0] + 'H" aria-label="' + f[1] + ', hours" value="' + esc(h[f[0] + 'H'] == null ? '' : h[f[0] + 'H']) + '"> h</label><label><input type="number" inputmode="numeric" min="0" max="59" step="1" data-hours-f="' + f[0] + 'M" aria-label="' + f[1] + ', minutes" value="' + esc(h[f[0] + 'M'] == null ? '' : h[f[0] + 'M']) + '"> min</label></div>'; }
      return '<div class="card" id="tHours"><h3>Hours left when you leave' + A.qBtn('US freight rules: 11 hours of driving, a 14-hour shift that breaks and loading don’t pause, and 30 minutes without driving after 8 hours of it. 10 hours off in a row starts all three over. Not for Alaska.') + '</h3><div class="seg2" role="group" aria-label="Hours left"><button type="button" data-hours-pick="fresh" class="' + (pick === 'fresh' ? 'on' : '') + '">Fresh after 10 hours off</button><button type="button" data-hours-pick="typed" class="' + (pick === 'typed' ? 'on' : '') + '">Type what’s left</button></div>' +
        (pick === 'typed' ? FIELDS.map(row).join('') : pick === 'fresh' ? '<p class="lead small keep">You leave with ' + left(s) + '.</p>' : '') +
        '<div class="grid2"><label class="nf"><span>Minutes to spare at the main stop</span><input type="number" inputmode="numeric" id="tHoursMargin" min="0" max="180" step="5" value="' + set.margin + '"></label><label class="nf"><span>Checks before driving (min)</span><input type="number" inputmode="numeric" id="tHoursCheck" min="0" max="180" step="5" value="' + set.check + '"></label></div>' +
        '<p class="lead small keep warn">' + WEEK + '</p><p class="lead small keep">' + LOG + '</p></div>';
    }
    var redraw = function () {};
    function bindTiming(host) {
      if (!host.dataset.hoursDay) { host.dataset.hoursDay = '1'; var was = key(); host.addEventListener('change', function () { setTimeout(function () { var now = key(); if (now !== was) { was = now; redraw(); } }, 0); }); }   // another day: asked again
      redraw = function () { var old = host.querySelector('#tHours,#tHoursAsk'); if (!old) return; var box = document.createElement('div'); box.innerHTML = timingHtml(); if (box.firstChild) old.replaceWith(box.firstChild); else old.remove(); if (A.qify) A.qify(host); bindTiming(host); C.gate(); };
      function put(h) { h.key = key(); C.trip().hoursLeft = h; changed(); }
      host.querySelectorAll('[data-hours-rule]').forEach(function (b) { b.onclick = function () { car().hoursRules = b.dataset.hoursRule; changed(); redraw(); }; });
      host.querySelectorAll('[data-hours-pick]').forEach(function (b) { b.onclick = function () { put(b.dataset.hoursPick === 'fresh' ? { fresh: true } : Object.assign({}, typed(), { fresh: false })); redraw(); }; });
      host.querySelectorAll('[data-hours-f]').forEach(function (i) { i.oninput = function () { var h = Object.assign({ fresh: false }, typed()); h[i.dataset.hoursF] = i.value; put(h); i.closest('.card').classList.remove('need'); C.gate(); }; });
      [['#tHoursMargin', 'hoursMargin', 'margin'], ['#tHoursCheck', 'hoursCheck', 'check']].forEach(function (x) { var i = host.querySelector(x[0]); if (i) i.onchange = function () { car()[x[1]] = i.value === '' ? null : +i.value; i.value = DH.settings(car())[x[2]]; car()[x[1]] = +i.value; changed(); redraw(); }; });
    }
    function changed() { held = new WeakMap(); tried = null; failed = ''; unsettled = null; C.save(); C.changed(); }

    // ---------- places ----------
    function points(m) { var out = []; for (var d = 0; d <= m.totalMi; d += 50) out.push(C.at(m, d)); return out; }
    /** Looked for once along a road; adding a rest stop moves the road by a street or two, not off it. */
    function covers(m) { return !!search && search.car === car().id && points(m).every(function (p) { return T.project(search.model, p).offset < 10; }); }
    function look(m) {
      if (covers(m)) return search.job; var mine = search = { model: m, car: car().id, sites: [], done: false, error: '', notes: [] };
      var one = function (kinds) { return { enabled: true, kinds: kinds, radius: 5, required: [], freeOnly: false }; }, off = { enabled: false };
      mine.job = C.search(m, { commercialTruck: true, deferPrices: true, sources: { ntad: one(['rest_area']), rvparky: one(['rest_area', 'services']), osm: off, ridb: off, campendium: off } }, { valid: function () { return search === mine; }, note: function (t) { mine.notes.push(t); } })
        .then(function (r) { mine.sites = r.sites.map(function (x) { return x.site; }); }, function (e) { mine.error = String(e && e.message || e); }).then(function () { mine.done = true; if (search === mine) { held = new WeakMap(); if (!adding) C.refresh(); } });
      return mine.job;
    }
    var spots = new WeakMap();
    function places(m) {
      var k = spots.get(m); if (k && k.search === search && k.done === (search && search.done) && k.stations === stations && k.learned === learned) return k.list;
      function on1(p) { var x = T.project(m, p); return { d: x.along, offset: x.offset }; }
      var rows = search && covers(m) ? search.sites.map(function (p) { return Object.assign({ site: p }, on1(p)); }) : [], st = stations.map(function (s) { return Object.assign({}, s, { d: on1(s).d }); });
      var list = DH.places(rows, st, root.RestPlaces.vehicleCheck, function (d) { var a = C.at(m, Math.max(0, d - 1)), b = C.at(m, Math.min(m.totalMi, d + 1)); return { lat: b.lat - a.lat, lng: (b.lng - a.lng) * Math.cos(a.lat * Math.PI / 180) }; });
      list.forEach(function (p) { if (learned[p.id] != null) p.detourMin = learned[p.id]; }); spots.set(m, { search: search, done: search && search.done, stations: stations, learned: learned, list: list }); return list;
    }

    // ---------- the trip as the clocks see it ----------
    function driver(m, rates) { return function (a, b) { var n = (m.timeTo(b) - m.timeTo(a)) / 60; (rates || []).forEach(function (r) { n += Math.max(0, Math.min(b, r.to) - Math.max(a, r.from)) * r.rate * 60; }); return Math.max(0, n); }; }
    function context(r) {
      var s = state(); if (!s) return null; var o = r.opts, p = r.plan, m = o.model, set = DH.settings(car()), stops = C.route().stops, ends = m.legEnds && m.legEnds.length ? m.legEnds : [m.totalMi], ev = [], late = [], due = C.deadlines();
      (p.stops || []).concat(r.top ? [r.top] : []).forEach(function (x) { ev.push({ id: x.c.station.id, d: x.c.d, kind: 'fuel', minutes: (o.stopMinutes == null ? 8 : o.stopMinutes) + T.serviceMinutes(x, o.fuelKind), detour: x.c.detourMin || 0, name: x.c.station.name }); });
      stops.slice(1).forEach(function (x, i) {
        var end = i === stops.length - 2, name = x.short || x.label || 'Stop ' + (i + 1), rest = x.rest; if (due[i]) late.push({ id: end ? 'end' : 'stop|' + (i + 1), d: ends[i], end: due[i].end, name: name }); if (end) return;
        var chosen = Math.max.apply(null, [(o.legDepartures || [])[i + 1], rest && !rest.pendingTiming ? rest.leaveAt : NaN].concat((o.waits || []).filter(function (w) { return Math.abs(w.d - ends[i]) < 0.001; }).map(function (w) { return w.at; })).filter(Number.isFinite));
        ev.push({ id: 'stop|' + (i + 1), index: i + 1, d: ends[i], kind: rest ? 'rest' : 'load', off: true, minutes: rest && rest.pendingTiming ? rest.minimumRest : 0, until: Number.isFinite(chosen) ? chosen : undefined, name: rest && rest.site ? rest.site.name : name, rest: rest || null });
      });
      return { state: s, depart: o.rewardDepartAt || C.departAt(), end: m.totalMi, model: m, drive: driver(m, o.drivingRates), margin: set.margin, check: set.check, events: ev, places: places(m), deadlines: late };
    }
    function alaska(m) { return points(m).some(function (p) { return p.lat > 51 && p.lng < -130; }); }
    function get(r) {
      if (!on() || !r || !r.plan || !r.plan.ok || !r.opts || !C.route()) return null; if (held.has(r)) return held.get(r); var h = null;
      if (r.cands) stations = r.cands.filter(C.truckStop).map(function (c) { return { id: c.station.id, name: c.station.name, lat: +c.station.lat, lng: +c.station.lng, detourMin: c.detourMin || 0 }; });
      try { if (alaska(r.opts.model)) h = { alaska: true }; else { var c = context(r); h = c ? { ctx: c, plan: DH.propose(c) } : { unknown: true }; } } catch (e) { h = { error: String(e && e.message || e) }; if (root.FLog) root.FLog.error('hours', 'Hours could not be planned', { error: h.error, stack: String(e && e.stack || '').slice(0, 600) }); }
      held.set(r, h); return h;
    }
    /** Before the trip's clock is worked out: fuel stops that are to last half an hour, so they count as the break. */
    function apply(r) { if (!r || !r.opts) return; held.delete(r); delete r.opts.holds; var h = get(r); if (h && h.plan && Object.keys(h.plan.holds).length) r.opts.holds = h.plan.holds; }
    /** For the time-window calendar and its searches: a fresh copy each time, because it's used up leg by leg. */
    function windowHours(first) { if (!on()) return null; var set = DH.settings(car()), s = first ? state() : DH.full(set.check); return s ? { state: { drive: s.drive, shift: s.shift, brk: s.brk }, margin: set.margin, check: set.check } : null; }

    // ---------- the card ----------
    function mile(d) { return 'mile ' + Math.round(d); }
    function gap(m) { return (m.kind === 'off' ? 'for 10 hours off before your ' + LIMIT[m.limit] + (m.limit === 'shift' ? ' ends' : ' run out') : 'for a 30-minute break before your ' + LIMIT['break'] + ' run out') + ', at about ' + mile(m.d); }
    function tag(p) { return !p || !p.unknown || !p.unknown.length ? '' : ' <span class="hours-unknown">' + esc(p.unknown.join(' and ')) + ' not known</span>'; }
    function passing(h, d) { var e = { id: 'pass', d: d, minutes: 0, kind: 'probe' }, w = DH.walk(h.ctx, h.plan.stops.map(function (s) { return s.event; }).concat(e), h.plan.holds); return w.rows.find(function (x) { return x.event === e; }); }
    function rowHtml(h, row) {
      var e = row.event, p = h.plan, c = h.ctx, s = p.stops.find(function (x) { return x.event === e; }), mine = e.rest && e.rest.hours, kind = s ? s.kind : mine ? mine.kind : null, title, note = '', long = row.minutes >= DH.RULES.freight.off - 0.01, half = row.minutes >= DH.RULES.freight.breakMinutes - 0.01;
      if (kind) title = (kind === 'off' ? '10-hour stop' : '30-minute break') + ' · ' + esc(e.name); else title = (e.kind === 'fuel' ? 'Fuel · ' : e.kind === 'rest' ? 'Rest · ' : '') + esc(e.name);
      if (!kind && long && e.off) note = 'Your ' + span(row.minutes) + ' here ' + (e.kind === 'load' ? 'count as time off if you’re free of all work.' : 'start your hours over.'); else if (!kind && half) note = (p.holds[e.id] ? 'Stay 30 min in one go here' : span(row.minutes) + ' here') + ': it counts as your break.';
      var h2 = '<li' + (kind ? ' class="hours-main"' : '') + ' data-hours-row="' + esc(kind || e.kind) + '"><b>' + title + '</b>' + (s ? ' <span class="hours-new">Suggested</span>' : '') + tag(s ? s.place : mine) + '<small>' + mile(e.d) + ' · arrive ' + esc(C.when(row.arrive, e.d)) + '</small><small>Left on arrival: ' + left(row.before) + '</small>' + (note ? '<small>' + note + '</small>' : '');
      if (kind === 'off') {
        var f = DH.first(row.before), b = s ? s.backup && { place: s.backup.place, d: s.backup.place.d } : mine.backup && { place: mine.backup, d: T.project(c.model, mine.backup).along };
        if (f.left < c.margin - 0.5) h2 += '<small class="warn">' + (f.left < 0 ? 'Past your limit by ' + span(-f.left) + '.' : 'Only ' + span(f.left) + ' to spare: Gasket found nothing suitable with ' + span(c.margin) + '.') + '</small>';
        if (s && s.later) h2 += '<small data-hours-later>' + esc(s.later.place.name) + ' is ' + span(s.later.gap) + ' further on, but leaves only ' + span(s.later.spare) + ' to spare.</small>';
        if (mine && !long) h2 += '<small class="warn">Only ' + span(row.minutes) + ' here now, so it doesn’t count as 10 hours off.</small>';
        if (b && b.d < e.d) { var at = passing(h, b.d), gap = (row.arrive - at.arrive) / MIN; h2 += '<div class="hours-backup" data-hours-backup><small><b>Backup: ' + esc(b.place.name) + '</b>' + tag(b.place) + ' · ' + mile(b.d) + ', about ' + span(gap) + ' earlier' + (gap < DH.BACKUP[0] - 5 || gap > DH.BACKUP[1] + 5 ? ' (nothing suitable 30 to 60 min before)' : '') + '</small><small>Decide before that exit, about ' + esc(C.when(at.arrive, b.d)) + '. As planned you’d reach ' + esc(e.name) + ' with ' + span(f.left) + ' to spare.</small></div>'; }
        else h2 += '<small class="warn" data-hours-backup="none">No suitable backup found before it.</small>';
      }
      return h2 + '</li>';
    }
    function html(r, where) {
      var h = get(r); if (!h) return ''; var q = A.qBtn('Planned on the drive times this trip uses, with traffic when it’s on. The 11-hour, 14-hour and 30-minute limits stop you driving; other work after them is allowed. Short-haul drivers may not need the break.'), foot = '<p class="lead small keep warn">' + WEEK + '</p><p class="lead small keep">' + FULL + ' ' + LOG + '</p>';
      var open = '<div class="card hours-card" id="' + (where === 'depart' ? 'tdHours' : 'tsHours') + '"><h3>Driving hours' + q + '</h3>';
      if (h.alaska) return open + '<div class="msg err">This trip goes through Alaska, which has its own driving hours. Gasket doesn’t plan them yet.</div></div>';
      if (h.unknown) return open + '<p class="lead keep">Say how many hours you have left, and Gasket plans your stops within them.</p>' + (where === 'depart' ? '' : '<button type="button" class="btn tonal" data-hours-timing>Enter hours left</button>') + '</div>';
      if (h.error) return open + '<div class="msg err">Your hours couldn’t be worked out: ' + esc(h.error) + '</div></div>';
      var p = h.plan, c = h.ctx, w = '', looking = search && !search.done && covers(r.opts.model), mine = ours().length, wait = looking && (p.stops.length || p.missing);
      if (wait) w += '<p class="lead small keep" role="status">Looking for more places a truck can stay…</p>';
      if (p.missing && !looking) w += '<div class="msg err" data-hours-missing>' + 'No suitable place ' + gap(p.missing) + '. Gasket doesn’t plan driving past that.' + (p.missing.kind === 'off' && p.missing.start && p.missing.d < 60 ? ' Consider taking your 10 hours before you leave.' : '') + '</div>';
      p.late.forEach(function (x) { w += '<div class="msg err" data-hours-late>Within these limits you’d reach ' + esc(x.name) + ' ' + esc(C.when(x.arrive, r.opts.model.totalMi)) + ', ' + span(x.minutes) + ' after your latest arrival.</div>'; });
      if (failed) w += '<div class="msg err">' + esc(failed) + '</div>'; if (unsettled === r) w += '<div class="msg err" data-hours-unsettled>Traffic or the road to a stop kept changing the plan, so it doesn’t fit yet. Check it again closer to leaving.</div>';
      if (search && search.done && (search.error || search.notes.length) && (p.stops.length || p.missing)) w += '<p class="lead small keep warn">Some places couldn’t be checked' + (search.error ? ' (' + esc(search.error) + ')' : '') + '. <button type="button" class="btn tonal sm" data-hours-look>Look again</button></p>';
      var n = p.stops.length, lead = n ? where === 'depart' ? 'These stops aren’t in your trip yet. Add them in Stops.' : 'Your hours need ' + (n === 1 ? 'one more stop' : n + ' more stops') + '. Each 10-hour stop is the last suitable place with ' + c.margin + ' min to spare.' : p.ok ? 'This trip fits your hours' + (p.tight ? ', with only ' + span(p.tight.left) + ' to spare at the end' : '') + '.' : '';
      return open + w + (lead ? '<p class="lead keep" data-hours-lead>' + lead + '</p>' : '') + '<p class="lead small keep">Leaving ' + esc(C.when(c.depart, 0)) + ' with ' + left(c.state) + '.</p><ol class="hours-list">' + p.rows.map(function (x) { return rowHtml(h, x); }).join('') + (p.missing ? '' : '<li data-hours-row="end"><b>' + esc(C.endName()) + '</b><small>arrive ' + esc(C.when(p.end.arrive, r.opts.model.totalMi)) + '</small><small>Left on arrival: ' + left(p.end.before) + '</small></li>') + '</ol>' +
        (where === 'depart' ? '' : (n ? '<button type="button" class="btn primary" data-hours-add' + (adding ? ' disabled' : '') + '>' + (n === 1 ? 'Add this stop' : 'Add these stops') + '</button>' : '') + (mine ? '<button type="button" class="btn tonal" data-hours-again' + (adding ? ' disabled' : '') + '>Plan the driving-hours stops again</button>' : '')) + foot + '</div>';
    }
    function bind(host, r) {
      var q = function (s, fn) { var b = host.querySelector(s); if (b) b.onclick = fn; }; q('[data-hours-add]', function () { add(false); }); q('[data-hours-again]', function () { add(true); }); q('[data-hours-look]', function () { search = null; held = new WeakMap(); C.refresh(); }); q('[data-hours-timing]', C.openTiming);
      var h = get(r); if (h && h.plan && (h.plan.stops.length || h.plan.missing) && root.__hoursAutoSearch !== false && !covers(r.opts.model)) look(r.opts.model);
    }
    /** Next on Stops adds the stops first; once that has failed for this plan, it goes on and the card says what's wrong. */
    function wants(r) { var h = !adding && get(r); return !!(h && h.plan && h.plan.stops.length && tried !== r); }

    // ---------- into the trip ----------
    function ours() { var rt = C.route(); return rt ? rt.stops.map(function (p, i) { return p.rest && p.rest.hours ? i : 0; }).filter(Boolean) : []; }
    async function clear() { var list = ours().reverse(); for (var i = 0; i < list.length; i++) await C.remove(list[i]); return list.length; }
    /** The trip's drive times read again for these stops' hours; null when traffic is off or didn't answer. */
    function reader(r) { var note = false; return async function (p) { if (note) return null; try { var m = await C.traffic(p.rows.filter(function (x) { return x.minutes + (x.event.detour || 0) > 0; }).map(function (x) { return { d: x.event.d, seconds: (x.minutes + (x.event.detour || 0)) * 60 }; })); return m ? driver(m, r.opts.drivingRates) : null; } catch (e) { note = true; if (root.FLog) root.FLog.warn('hours', 'Traffic not read for the stops', { error: String(e && e.message || e) }); return null; } }; }
    async function time() { var list = ours(); for (var i = 0; i < list.length; i++) { await C.prepare(list[i]); var rest = C.route().stops[list[i]].rest, q = C.state(), at = T.scheduleTimeline(q.opts, q.plan)[list[i] - 1].arrive; await C.setTime(list[i], { depart: Math.ceil((at + rest.minimumRest * MIN) / (5 * MIN)) * 5 * MIN }, {}, []); } }
    /** Rests whose stay came out shorter than planned (or, the first time, a quarter of an hour longer): only their leaving times need moving. */
    function mistimed(h, extra) { return h.plan.rows.some(function (x) { var r = x.event.rest; return r && r.hours && (x.minutes < r.minimumRest - 1 || x.minutes > r.minimumRest + extra); }); }
    async function add(again) {
      if (adding) return; var first = C.result(), end = root.Tasks ? root.Tasks.begin('hours', { text: 'Planning your driving-hours stops', priority: 20 }) : function () {}; failed = ''; unsettled = null; adding = true; fixed = state(); learned = {}; C.gate();
      try {
        if (!fixed) throw Error('Enter your hours left in Timing first.'); var m0 = first.opts.model; if (root.__hoursAutoSearch !== false) await look(m0); held = new WeakMap(); if (again) await clear(); var real = {};
        for (var round = 0, onlyTime = false; round < DH.ROUNDS; round++) {
          if (!onlyTime) {
            var r = C.state(), c = context(r), p = await DH.settle(c, reader(r)), list = p.stops.slice().reverse(); if (!list.length && !ours().length) { if (p.missing) throw Error('on the truck’s time with traffic, there’s no suitable place ' + gap(p.missing) + '.'); break; }
            for (var i = 0; i < list.length; i++) {
              var s = list[i], x = s.place, ends = C.model().legEnds || [C.model().totalMi], leg = ends.findIndex(function (d) { return x.d <= d; }), half = (s.event.detour || 0) * 30, b = s.backup && s.backup.place;
              var secs = C.roadSeconds(); await C.add(Object.assign({ kind: 'services' }, x.site, { id: x.id, name: x.name, lat: x.lat, lng: x.lng }), Math.max(0, leg), x.d, { minimumRest: s.event.minutes, maximumStay: s.kind === 'off' ? 1440 : 180, parkingCloses: null, chargeMinutes: 0, overlap: true, hours: { kind: s.kind, unknown: x.unknown, backup: b ? { id: b.id, name: b.name, lat: b.lat, lng: b.lng, unknown: b.unknown } : null } }, { outSeconds: half, backSeconds: half }); real[x.id] = Math.max(0, Math.min(60, (C.roadSeconds() - secs) / 60));
            }
          }
          // the fuel plan is made again with the stops in it, which can move an arrival: then their leaving times are set once more
          for (var pass = 0; ; pass++) { await time(); try { if (await C.commit() === false) throw Object.assign(Error('The stops are in your trip, but their times aren’t confirmed yet.'), { final: true }); break; } catch (e) { var now = C.result(); if (e.final || pass >= DH.ROUNDS - 1 || !now || !now.plan || !now.plan.restTimingInvalid) throw e; } }
          held = new WeakMap(); var h = get(C.result()); if (!h || !h.plan || h.plan.ok && !h.plan.stops.length && !mistimed(h, round ? Infinity : 15)) break;
          if (round === DH.ROUNDS - 1) { unsettled = C.result(); break; }
          onlyTime = mistimed(h, h.plan.ok && !h.plan.stops.length ? 15 : Infinity); if (onlyTime) continue;
          // the road to a stop took longer than guessed: use what it really was, and choose again
          learned = Object.assign({}, learned, real); await clear(); if (root.FLog) root.FLog.info('hours', 'Choosing the stops again', { round: round + 1 });
        }
      } catch (e) { failed = 'The stops couldn’t all be added: ' + String(e && e.message || e); if (root.FLog) root.FLog.warn('hours', failed, { stack: String(e && e.stack || '').slice(0, 800) }); A.toast(failed); }
      finally {
        var t = C.trip(); if (t.hoursLeft) t.hoursLeft.key = key(); fixed = null; adding = null; held = new WeakMap(); tried = C.result(); end(); C.save(); C.refresh();
      }
    }
    return { failedHtml: function () { return failed && on() ? '<div class="msg err">' + esc(failed) + '</div>' : ''; }, on: on, need: need, redraw: function () { redraw(); }, timingHtml: timingHtml, bindTiming: bindTiming, apply: apply, html: html, bind: bind, wants: wants, add: add, get: get, windowHours: windowHours, places: places, busy: function () { return !!adding; } };
  }
  /** The Garage editor's choice; '' for vehicles the rules have nothing to do with. */
  function garageHtml(c) {
    var plain = Object.assign({}, c, { hoursRules: null }); if (!DH || DH.rule(plain) === 'none' && c.hoursRules !== 'freight') return ''; var v = DH.rule(c);
    return '<label class="nf"><span>Driving hours rules<small>' + (v === 'ask' ? 'For trucks used commercially. Choose what applies to you.' : 'Trips plan your 10-hour stops and 30-minute breaks.') + '</small></span><select id="gHoursRules">' + (v === 'ask' ? '<option value="" selected>Choose…</option>' : '') + '<option value="freight"' + (v === 'freight' ? ' selected' : '') + '>US freight</option><option value="none"' + (v === 'none' ? ' selected' : '') + '>None</option></select></label>';
  }
  function garageBind(c, changed) { var e = document.getElementById('gHoursRules'); if (e) e.onchange = function () { if (e.value) c.hoursRules = e.value; else delete c.hoursRules; changed(); }; }
  root.DrivingHoursUI = { init: init, garageHtml: garageHtml, garageBind: garageBind };
})(window);
