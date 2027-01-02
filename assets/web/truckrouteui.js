/* The truck route page (Departure step, when a trailer is hooked up): a route that fits the rig, as Google Maps links.
 * truckroute.js does the planning; this shows it. C:
 *   trip()      {key, name, start, stops:[…], routes…}: see tripui.js truckTrip; null when there is no plan
 *   google(url) Google's answer for a link       map(el, links, ends)   draws the route; returns a cleanup
 *   traffic()   what TruckDrive.traffic reads forecasts with, or null when traffic is off
 *   editRig()   opens Garage                     tolls()                the app's toll settings
 * Nothing is asked until the driver taps Find truck route. Results are kept per trip, stops, rig and settings. */
(function (root) {
  'use strict';
  var KEEP = 60 * 86400000, NS = 'truckroute';
  function create(A, C) {
    var esc = A.esc, job = null, made = new Map(), lists = root.RoadClosuresUI ? RoadClosuresUI.get(A) : null, shown = null, service = null, bridges = null, limits = null, shutList = null, fresh = null;
    function T() { return root.TruckRoute; }
    /** A bus on its own is routed as one. Towing, or carrying hazmat, it gets truck routes as before (docs/BUS_ROUTES.md). */
    function isBus(car) { var R = root.Rig; return !!(R && car && car.useKind === 'bus' && R.large && R.large(car) === 'straight' && !R.hooked(car).length && R.of(car).hazmat !== true); }
    function say(car, html) { return isBus(car) ? T().busWords(html) : html; }
    // rig.js comes from Garage; without it no height is known, and nothing is guessed
    function rigOf(car) { var R = root.Rig; if (R && isBus(car)) return Object.assign({}, R.of(car), { bus: true }); return R ? R.of(car) : { heightIn: null, widthIn: null, lengthFt: null, weightLb: null, hazmat: null, propane: null, missing: ['height'], estimated: [] }; }
    function top() { var v = +A.S.truckTopMph; return v >= 45 && v <= 80 ? v : 65; }
    function sig(t, rig) { var s = JSON.stringify(['rail', 'across', 'weights', 'closed', 'live', t.guide && t.guide.bans ? t.guide.bans.state : '', t.key, rig.heightIn, rig.widthIn, rig.lengthFt, rig.weightLb, rig.hazmat, top(), C.tolls()].concat(rig.bus ? ['bus'] : rig.semi ? ['semi'] : [], rig.axles ? ['axles', rig.axles] : [], ['axle limits', rig.trailerAxles || 0, rig.axlesSure ? 1 : 0], ['lengths', rig.kpraFt || 0, rig.trailerFt || 0])), h = 5381, g = 7; for (var i = 0; i < s.length; i++) { h = (h * 33 ^ s.charCodeAt(i)) >>> 0; g = (g * 31 + s.charCodeAt(i)) >>> 0; } return h.toString(36) + g.toString(36); }
    function load(k) { if (made.has(k)) return made.get(k); var v = A.KV.get(NS, k, KEEP), r = v && v.v; if (r && r.legs) { try { r.legs.forEach(function (l) { (l.links || []).forEach(function (x) { if (typeof x.pts === 'string') x.pts = T().decode(x.pts, 5); }); }); made.set(k, r); return r; } catch (e) { } } return null; }
    function store(k, r) {
      made.set(k, r); if (!r.ok) return;
      try { A.KV.put(NS, k, Object.assign({}, r, { legs: r.legs.map(function (l) { return Object.assign({}, l, { tried: [], links: l.links.map(function (x) { return Object.assign({}, x, { pts: T().encode(thin(x.pts), 5), low: null, googleLow: null, hills: x.hills && Object.assign({}, x.hills, { points: [] }) }); }) }); }) })); }
      catch (e) { if (root.FLog) FLog.warn('truck', 'Could not save the truck route', String(e)); }
    }
    function thin(pts) { var out = [pts[0]]; for (var i = 1; i < pts.length - 1; i++) if (T().hav(out[out.length - 1], pts[i]) > 40) out.push(pts[i]); out.push(pts[pts.length - 1]); return out; }

    function dur(min) { min = Math.round(min); var h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min'; }
    function mi(v) { return Math.round(v).toLocaleString() + ' mi'; }
    function ft(inches) { return Math.floor(inches / 12) + ' ft ' + Math.round(inches % 12) + ' in'; }
    function tile() {
      var t = C.trip(); if (!t) return '';
      var r = load(sig(t, rigOf(t.car))), going = job && job.key === sig(t, rigOf(t.car));
      return say(t.car, '<div class="card truck-tile" data-truck-tile><h3>Truck route</h3><p class="lead keep">' + (going ? '<span id="truckTileNow">' + esc(job.text) + '</span>' : r && r.ok ? '<b>' + mi(r.miles) + ' · ' + dur(r.minutes) + '</b> · ' + r.links + ' Google Maps link' + (r.links === 1 ? '' : 's') : lead(t) + (t.guide ? ' Make the Google Maps links for the truck roads in your plan. The other directions on this page are for a car.' : ' The other directions on this page are for a car. Get a route planned for your rig’s size.')) +
        '</p>' + (r && r.ok && !going && r.legs.some(function (l) { return lows(l).length || tracksOn(l).length || !railOk(l); }) ? '<p class="truck-low-note" data-truck-low-tile>' + (r.legs.some(function (l) { return lows(l).length || tracksOn(l).length; }) ? 'Possible low bridge on this route. Open it to see where.' : 'Railroad bridges weren’t checked on all of this route.') + '</p>' : '') + (r && r.ok && !going && r.legs.some(function (l) { return heavies(l).length; }) ? '<p class="truck-low-note" data-truck-heavy-tile>Your rig is probably too heavy for a bridge on this route. Open it to see where.</p>' : '') + (r && r.ok && !going && r.legs.some(function (l) { return longs(l).length; }) ? '<p class="truck-low-note" data-truck-long-tile>Your rig is too long for a road on this route. Open it to see where.</p>' : '') + (r && r.ok && !going && r.legs.some(function (l) { return shuts(l).length; }) ? '<p class="truck-low-note" data-truck-closed-tile>This route crosses a bridge listed as closed. Open it to see where.</p>' : '') + (r && r.ok && !going && banned(r).state !== 'checked' ? '<p class="truck-low-note" data-truck-bans-tile>Roads closed to trucks weren’t checked. Open it to see what to do.</p>' : '') + (r && r.ok && !going && apart(r) ? '<p class="truck-low-note" data-truck-apart-tile>The links’ miles don’t match your plan. Open it to update the plan.</p>' : '') + (r && r.ok && !going && old(r, t) ? '<p class="small" data-truck-old-tile>' + esc(old(r, t)) + '</p>' : '') + '<button type="button" class="btn tonal" data-truck-open>' + (going ? 'See progress' : r && r.ok ? 'Open truck route' : t.guide ? 'Make the truck links' : 'Plan a truck route') + '</button></div>');
    }
    function mount(host) { if (!host) return; host.innerHTML = tile(); var b = host.querySelector('[data-truck-open]'); if (b) b.onclick = open; }

    // ---------- when, and traffic ----------
    function zone(p) { var Z = root.PointZone; return Z && (Z.resolve(p) || Z.at(p)) || Intl.DateTimeFormat().resolvedOptions().timeZone; }      // the phone's own, when the place's isn't known
    function when(t, p) { return new Date(t).toLocaleString('en-US', { timeZone: zone(p), weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
    function traffic() { return C.traffic ? C.traffic() : null; }
    function delays(r) { return r.legs.reduce(function (n, l) { var q = l.ok && l.traffic; if (!q) return n; n.on = n.on || q.on; n.min += q.delayMin; n.known += q.knownMi; n.unknown += q.unknownMi; return n; }, { on: false, min: 0, known: 0, unknown: 0 }); }
    function delayText(r, t) {
      var q = delays(r), at = r.depart ? when(r.depart, t.start) : '';
      if (!q.on) return 'Drive time leaves out traffic and stops.' + (r.depart ? ' To add traffic, turn on Forecast traffic in the Timing step.' : '');
      if (!(q.known > 0)) return 'Traffic isn’t included: no forecast could be read for this route. Stops aren’t counted either.';
      return (q.min >= 1 ? 'Includes about ' + dur(q.min) + ' of traffic' : 'No traffic delay expected') + ', leaving ' + at + '.' + (q.unknown >= 1 ? ' Traffic isn’t known for ' + Math.round(q.unknown) + ' of the miles.' : '') + ' Stops aren’t counted.';
    }
    /** Why a saved route's time and truck hours no longer fit the trip, or ''. */
    function old(r, t) {
      if (!r.depart) return 'This route was found before Gasket checked departure times and traffic.';
      if (Math.abs((t.now ? Date.now() : t.depart) - r.depart) > (t.now ? 60 : 10) * 60000) return 'This was worked out for leaving ' + when(r.depart, t.start) + '. ' + (t.now ? 'Your trip is set to leave now.' : 'Your trip now leaves ' + when(t.depart, t.start) + '.');
      return !!traffic() !== !!r.traffic ? 'Forecast traffic was turned ' + (r.traffic ? 'off' : 'on') + ' after this route was found.' : '';
    }

    // ---------- why it can't start ----------
    var WHY = {
      setup: ['Set up your home companion first', 'Truck routes come from the Gasket Truck Routes app on your Umbrel. Close this trip, then add your companion in Settings → Home companion.'],
      not_installed: ['Install Gasket Truck Routes', 'Your companion is working, but the truck route app isn’t installed on your Umbrel, or it’s stopped. Install or start it, then try again.'],
      no_map: ['Pick a map area', 'Open Gasket Truck Routes on your Umbrel and choose the area you drive in. Then try again.'],
      building: ['The truck map is still being built', 'Your Umbrel is preparing the map. This can take hours for a large area.'],
      failed: ['The truck map didn’t build', 'Open Gasket Truck Routes on your Umbrel to see what went wrong.'],
      starting: ['Gasket Truck Routes is starting', 'Try again in a minute.'],
      old_companion: ['Update your home companion', 'Truck routes need a newer Gasket Companion on your Umbrel.'],
      auth: ['Your companion refused the token', 'Close this trip and check the token in Settings → Home companion.'],
      novpn: ['Turn on Tailscale', 'Your companion’s address needs Tailscale on this phone.'],
      network: ['Your home companion didn’t answer', 'Check that your Umbrel is on and this phone can reach it.']
    };
    async function check() {
      var r = await root.Companion.valhalla(A.S, 'status'), d = r.data || {}, state = r.ok ? d.state : String(r.code || 'network').replace(/^valhalla_/, '');
      if (r.ok && state === 'ready') return { ok: true, area: d.area && d.area.name || '', mapDate: d.mapDate || '', warning: typeof d.warning === 'string' ? d.warning : '' };
      if (state === 'timeout') state = 'network';
      return { ok: false, state: WHY[state] ? state : 'network', message: r.ok ? d.message : r.error, progress: d.progress || null };
    }
    function whyHtml(s) {
      var w = WHY[s.state], p = s.progress, pct = p && Number.isFinite(p.percent) ? Math.max(0, Math.min(100, Math.round(p.percent))) : null;
      return '<div class="card" role="status" data-truck-why="' + s.state + '"><h3>' + esc(w[0]) + '</h3><p class="lead keep">' + esc(w[1]) + '</p>' + (p && (p.step || pct != null) ? '<p class="small">' + esc(p.step || 'Working') + (pct != null ? ' · ' + pct + '%' : '') + '</p>' + (pct != null ? '<progress class="truck-prog" max="100" value="' + pct + '" aria-label="Map progress"></progress>' : '') : '') + '<button type="button" class="btn tonal" data-truck-again>Check again</button></div>';
    }

    // ---------- the rig ----------
    function lead(t) { return 'You’re ' + (t.towing ? 'towing' : 'driving') + ' <b>' + esc(t.name) + '</b>.'; }
    function rigHtml(t, rig) {
      var no = rig.heightIn == null, vehicle = no && t.towing && rig.missing.indexOf('vehicleHeight') >= 0 && rig.missing.indexOf('height') < 0, have = [], guess = [];
      var full = T().assumed(rig.bus); if (rig.heightIn) have.push(['Height', ft(rig.heightIn)]);
      [['widthIn', 'Width', ft], ['lengthFt', 'Length', function (v) { return v + ' ft'; }], ['weightLb', 'Weight', function (v) { return v.toLocaleString('en-US') + ' lb'; }]].forEach(function (x) { if (rig[x[0]]) have.push([x[1], x[2](rig[x[0]])]); else { have.push([x[1], x[2](full[x[0]]) + ' (assumed)']); guess.push(x[1].toLowerCase()); } });
      var h = '<div class="card truck-rig"><h3>' + esc(t.name) + '</h3>';
      if (no) return h + '<p class="lead keep" role="alert"><b>' + (vehicle ? 'Is your towing vehicle taller than the trailer?' : 'Add your rig’s height first.') + '</b> ' + (vehicle ? 'Answer that in Garage. The tallest part decides which bridges fit.' : 'Measure from the ground to the highest point, air conditioner and vents included. Gasket won’t guess it.') + '</p><button type="button" class="btn primary" data-truck-rig>Open Garage</button></div>';
      return h + '<dl class="truck-dims">' + have.map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>' + (guess.length ? '<p class="small">You didn’t enter ' + esc(guess.join(' or ')) + ', so a full-size ' + (rig.bus ? 'coach' : 'truck') + ' is assumed. That can rule out roads your ' + (rig.bus ? 'bus' : 'rig') + ' may use.</p>' : '') + '<button type="button" class="btn tonal sm" data-truck-rig>Change in Garage</button></div>';
    }
    function goHtml(old) {
      return '<div class="card"><div class="field"><label class="lbl" for="truckTop">Top speed<small>mph, the fastest you drive this rig. Used for drive time.</small></label><input class="in" id="truckTop" type="number" inputmode="numeric" min="45" max="80" step="1" value="' + top() + '"></div>' +
        '<button type="button" class="btn ' + (old ? 'tonal' : 'primary') + '" data-truck-go>' + (old ? 'Find it again' : 'Find truck route') + '</button>' + (old ? '' : '<p class="small">This can take a few minutes. It checks each leg in Google Maps. You can leave this page while it works.</p>') + '</div>';
    }

    // ---------- a bridge it probably goes under ----------
    /** The bridges a leg probably goes under; with a link number, those on that link (all of the leg's when it can't be told). */
    function lows(l, k) {
      var all = l && l.ok && l.bridges && l.bridges.likely || []; if (k == null || !all.length) return all;
      return l.links.some(function (x) { return x.likely && x.likely.length; }) ? l.links[k].likely || [] : all;
    }
    /** Railroad bridges on a leg whose height isn't known, and there was no way around; with a link number, that link's. */
    function tracksOn(l, k) { return l && l.ok ? (k == null ? l.rail && l.rail.unknown : l.links[k].rail) || [] : []; }
    function railOk(l) { return !l || !l.ok || !!(l.rail && l.rail.checked); }
    function lowLine(b, l) {
      if (b.cm == null) return '<b>' + esc(T().bridgeLabel(b).replace(/, height not known$/, '')) + '</b>: height not known. Your rig is <b>' + ft(l.rig.heightIn) + '</b>.';
      var need = l.rig.heightIn, H = root.LowBridges.height(b.cm), over = b.cm / 2.54 >= need;
      return '<b>' + esc((b.over || 'Bridge') + ' over ' + (b.under || 'a road')) + '</b>' + (b.across ? ', which you drive across' : '') + ': listed at <b>' + H + '</b>' + (b.across ? ' above its deck' + (b.laneCm ? ' at the lowest point, ' + root.LowBridges.height(b.laneCm) + ' in the best lane' : '') : '') + '. Your rig is <b>' + ft(need) + '</b>.' + (over ? ' That leaves less than the ' + l.bridges.marginIn + ' in to spare Gasket looks for.' : '');
    }
    /** Bridges a leg probably crosses that are posted for less than the rig weighs; with a link number, that link's. */
    function heavies(l, k) { return l && l.ok ? (k == null ? l.weights && l.weights.likely : l.links[k].heavy) || [] : []; }
    function heavyLine(b, l) {
      var W = root.BridgeWeights, guess = (l.rig.assumed || []).indexOf('weight') >= 0;
      return '<b>' + esc(W.name(b)) + '</b>, which you drive across: limit <b>' + esc(W.sign(b)) + '</b>' + (b.source ? ' (' + esc(b.source) + ')' : '') + '. ' + (guess ? 'You didn’t enter your rig’s weight, so Gasket assumes <b>' : 'Your rig is <b>') + W.pounds(l.rig.load.weightLb) + '</b>.' + (b.kindOf === 'axle' ? ' ' + esc(W.ESTIMATE) : '');
    }
    /** Bridges on a leg that are listed as closed; with a link number, that link's. */
    function shuts(l, k) { return l && l.ok ? (k == null ? l.closed && l.closed.on : l.links[k].closed) || [] : []; }
    function shutLine(b) { return '<b>' + esc(root.ClosedBridges.name(b)) + '</b>: listed as closed in the national bridge list' + (b.since ? ', status of ' + esc(b.since) : '') + '.'; }
    function shutHtml(r) {
      var rows = []; r.legs.forEach(function (l, i) { shuts(l).forEach(function (b) { rows.push('<li>Leg ' + (i + 1) + ': ' + shutLine(b) + '</li>'); }); });
      return rows.length ? '<div class="truck-low" role="alert" data-truck-closed><h3>This route crosses ' + (rows.length === 1 ? 'a bridge' : rows.length + ' bridges') + ' listed as closed</h3><ul class="truck-list">' + rows.join('') + '</ul><p>' + (rows.length === 1 ? 'It' : 'They') + ' may have reopened. Check before you drive.</p></div>' : '';
    }
    /** Roads on a leg the rig is too long for (lengthlimits.js), by law or, advised, by the state's advice; with a link number, that link's. */
    function longs(l, k, advised) { return (l && l.ok ? (k == null ? l.long && l.long.on : l.links[k].long) || [] : []).filter(function (b) { return b.no && !b.adv === !advised; }); }
    function longHtml(r) {
      var rows = []; r.legs.forEach(function (l, i) { longs(l).forEach(function (b) { rows.push('<li>Leg ' + (i + 1) + ': ' + esc(root.LengthLimits.label(b)) + '</li>'); }); });
      return rows.length ? '<div class="truck-low" role="alert" data-truck-long><h3>Your rig is too long for ' + (rows.length === 1 ? 'a road' : rows.length + ' roads') + ' on this route</h3><ul class="truck-list">' + rows.join('') + '</ul><p>Gasket found no good way around. Check the state’s rules before you drive.</p></div>' : '';
    }
    /** Roads on a leg that are reported closed, now or when the lists were last read (roadclosures.js); with a link number, that link's. */
    function lives(l, k) { return l && l.ok ? (k == null ? l.live && l.live.on : l.links[k].live) || [] : []; }
    function liveLine(b) { return '<b>' + esc(root.RoadClosures.name(b)) + '</b>' + esc(root.RoadClosures.label(b).slice(root.RoadClosures.name(b).length)) + '.'; }
    function liveHtml(r) {
      var rows = [], sure = false; r.legs.forEach(function (l, i) { lives(l).forEach(function (b) { sure = sure || !b.why.length; rows.push('<li>Leg ' + (i + 1) + ': ' + liveLine(b) + '</li>'); }); });
      return rows.length ? '<div class="truck-low" role="alert" data-truck-live="' + (sure ? 'closed' : 'maybe') + '"><h3>' + (sure ? 'Part of this route is reported closed' : rows.length === 1 ? 'A road on this route may be closed' : 'Roads on this route may be closed') + '</h3><ul class="truck-list">' + rows.join('') + '</ul><p>' + (sure && r.liveAt ? 'Tap Find it again to look for a way around.' : 'Check before you drive.') + '</p></div>' : '';
    }
    /** The lists are read again when the links are opened long after they were made. One look at a time. */
    var looking = null;
    function liveOld(r) { return !!lists && !!r && r.ok && r.legs.some(function (l) { return l.links.some(function (x) { return x.roads; }); }) && lists.old(Math.min.apply(null, r.legs.map(function (l) { return l.live && l.live.at || 0; }))); }
    function liveAgain(r) {
      if (looking && looking.r === r) return looking.job; var rig = rigOf(C.trip().car), me = looking = { r: r };
      return me.job = Promise.all(r.legs.map(async function (l) {
        var at = l.depart > Date.now() ? l.depart : null, got = await Promise.all(l.links.map(async function (x) { var y = await lists.again({ pts: x.pts, roads: x.roads, clock: { at: at || Date.now(), minutes: x.minutes, rests: false, slackMin: at ? l.minutes - x.minutes : l.minutes }, rig: rig }); if (y) x.live = y.on; return y; }));
        if (got.every(Boolean)) l.live = { checked: got.every(function (y) { return y.checked; }), at: Math.min.apply(null, got.map(function (y) { return y.at; })), states: root.RoadClosures.join(got.map(function (y) { return y.states; })), on: uniqBy([].concat.apply([], got.map(function (y) { return y.on; }))), limits: uniqBy([].concat.apply([], got.map(function (y) { return y.limits; }))), avoided: l.live && l.live.avoided || [] };
        return got.every(Boolean);
      })).catch(function (e) { if (root.FLog) FLog.warn('roads', 'Road closures could not be looked at again', String(e)); return [false]; }).then(function (all) { r.liveAt = Date.now(); r.liveFailed = !all.every(Boolean); setTimeout(function () { if (looking === me) looking = null; }, 5 * 60000); return !r.liveFailed; });
    }
    function uniqBy(a) { var seen = {}; return a.filter(function (b) { return !seen[b.id] && (seen[b.id] = 1); }); }
    function heavyHtml(r) {
      var rows = []; r.legs.forEach(function (l, i) { heavies(l).forEach(function (b) { rows.push('<li>Leg ' + (i + 1) + ': ' + heavyLine(b, l) + '</li>'); }); });
      return rows.length ? '<div class="truck-low" role="alert" data-truck-heavy><h3>Your rig is probably too heavy for ' + (rows.length === 1 ? 'a bridge' : rows.length + ' bridges') + ' on this route</h3><ul class="truck-list">' + rows.join('') + '</ul><p>Check the sign before you cross.</p></div>' : '';
    }
    function lowHtml(r) {
      var rows = [], met = []; r.legs.forEach(function (l, i) { lows(l).forEach(function (b) { met.push(b); rows.push('<li>Leg ' + (i + 1) + ': ' + lowLine(b, l) + '</li>'); }); });
      var rail = [], blind = []; r.legs.forEach(function (l, i) { tracksOn(l).forEach(function (b) { rail.push('<li>Leg ' + (i + 1) + ': ' + lowLine(b, l) + '</li>'); }); if (!railOk(l)) blind.push(i + 1); });
      var more = rail.length ? '<div class="truck-low" role="alert" data-truck-rail><h3>This route goes under ' + (rail.length === 1 ? 'a railroad bridge' : rail.length + ' railroad bridges') + ' with no known height</h3><ul class="truck-list">' + rail.join('') + '</ul><p>No way around was found. Check ' + (rail.length === 1 ? 'its height' : 'their heights') + ' before you drive.</p></div>' : '';
      if (blind.length) more += '<div class="truck-low" role="alert" data-truck-rail-unchecked><h3>Railroad bridges weren’t checked on ' + (blind.length === r.legs.length ? 'this route' : 'leg ' + blind.join(', ')) + '</h3><p>Gasket couldn’t read the roads or its bridge list. Tap Find it again to check.</p></div>';
      return liveHtml(r) + more + heavyHtml(r) + longHtml(r) + shutHtml(r) + (rows.length ? '<div class="truck-low" role="alert" data-truck-low><h3>This route probably ' + root.LowBridges.meets(met) + '</h3><ul class="truck-list">' + rows.join('') + '</ul><p>Check ' + (rows.length === 1 ? 'its height' : 'their heights') + ' before you drive.</p></div>' : '');
    }
    /** Were roads closed to trucks checked on every leg? {state, plan: the plan's own roads weren't, so new links alone don't help} */
    function banned(r) { return r.legs.filter(function (l) { return l.ok; }).reduce(function (w, l) { var b = l.bans || { state: 'old' }, x = T().worse(w, b); return Object.assign({}, x, { plan: !!(w && w.plan || b.plan) }); }, null); }
    function bansHtml(r) {
      var b = banned(r); if (!b) return ''; var w = root.TruckRoads.banWords(b, r.legs.some(function (l) { return l.rig && l.rig.bus; })); if (w.ok) return '<p class="small" data-truck-bans="checked">' + esc(w.text) + '</p>';
      return '<div class="truck-low" role="alert" data-truck-bans="' + w.state + '"><h3>' + esc(w.title) + '</h3><p>' + esc(b.plan ? w.text : w.text.replace('get the routes again', 'tap Find it again')) + '</p>' + (b.plan ? '<button type="button" class="btn tonal" data-truck-routes>Get routes again</button>' : '') + '</div>';
    }
    /** Ask before opening a link that probably goes under one. -> true to open it. Back or a tap outside is "Go back". */
    async function lowOk(l, k) {
      var shut = lives(l, k); if (shut.length && !await A.confirmDel({ always: true, three: true, title: shut.some(function (b) { return !b.why.length; }) ? 'Road reported closed' : 'Road may be closed', body: shut.slice(0, 4).map(function (b) { return '<p>' + liveLine(b) + '</p>'; }).join('') + '<p>Google Maps may know more. Check before you drive.</p>', no: 'Open anyway', action: 'Go back', goClass: 'primary' }).then(function (v) { return v === false; })) return false;
      var B = lows(l, k).concat(tracksOn(l, k)), H = heavies(l, k); if (H.length) return await A.confirmDel({ always: true, three: true, title: B.length ? 'Check these bridges' : H.length === 1 ? 'Possible weight limit' : 'Possible weight limits', body: H.map(function (b) { return '<p>' + heavyLine(b, l) + '</p>'; }).concat(B.map(function (b) { return '<p>' + lowLine(b, l) + '</p>'; })).join('') + '<p>Google Maps won’t warn you about ' + (B.length + H.length === 1 ? 'it' : 'them') + '.</p>', no: 'Open anyway', action: 'Go back', goClass: 'primary' }) === false;
      if (!B.length) return true;
      return await A.confirmDel({ always: true, three: true, title: B.length === 1 ? 'Possible low bridge' : 'Possible low bridges', body: B.map(function (b) { return '<p>' + lowLine(b, l) + '</p>'; }).join('') + '<p>Google Maps won’t warn you about ' + (B.length === 1 ? 'it' : 'them') + '.</p>', no: 'Open anyway', action: 'Go back', goClass: 'primary' }) === false;
    }

    // ---------- car directions while towing ----------
    /** Every control in the trip that opens car directions goes through here. Towing on a finished gas or diesel plan: ask
     *  each time, and Back or a tap outside does nothing. Any other trip: opens at once, as before. */
    function car(go) {
      var t = C.trip(); if (!t) { go(); return; }
      var r = load(sig(t, rigOf(t.car)));
      A.confirmDel({ always: true, three: true, title: 'These directions are for a car', body: '<p>' + lead(t) + ' They weren’t checked for your rig’s height, low bridges or ' + (isBus(t.car) ? 'bus' : 'truck') + ' bans.</p>', no: 'Use car directions', action: say(t.car, r && r.ok ? 'Open truck route' : 'Plan a truck route'), goClass: 'primary' })
        .then(function (v) { if (v === true) open(); else if (v === false) go(); });
    }

    // ---------- the answer ----------
    function list(a, cls) { return a.length ? '<ul class="truck-list ' + (cls || '') + '">' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : ''; }
    function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
    function resultHtml(r, t) {
      var said = r.legs.map(function (l) { return T().describe(l); }), bad = r.ok ? null : r.legs[r.legs.length - 1], h = lowHtml(r), n = 0, stale = old(r, t);
      if (r.liveFailed) h += '<div class="msg err" role="status" data-truck-live-old>Road closures couldn’t be read again. What’s here is from ' + esc(lists.when(Math.min.apply(null, r.legs.map(function (l) { return l.live && l.live.at || r.at; })))) + '.</div>';
      if (stale) h += '<div class="msg err" role="status" data-truck-old>' + esc(stale) + ' Tap Find it again for the right drive time' + (isBus(t.car) ? '' : ' and truck bans') + '.</div>';
      if (!r.ok) {
        var d = said[said.length - 1], k = r.legs.length;
        h += '<div class="msg err" role="alert" data-truck-fail="' + esc(bad.code && typeof bad.code === 'string' ? bad.code : bad.status) + '"><b>' + (r.total > 1 ? 'Leg ' + k + ': ' : '') + esc(d.title) + '</b>' + list(d.missing) + '</div>';
        if (k > 1) h += '<p class="small">The legs before it worked and are below. This isn’t a whole route yet.</p>';
      } else {
        var tolls = r.legs.some(function (l) { return l.tolls.has; }), cost = r.legs.reduce(function (s, l) { return s == null || l.tolls.cost == null ? null : s + l.tolls.cost; }, 0);
        h += '<div class="card truck-sum" data-truck-ok><dl class="truck-dims"><div><dt>Distance</dt><dd>' + mi(r.miles) + '</dd></div><div><dt>Drive time</dt><dd>' + dur(r.minutes) + '</dd></div><div><dt>Tolls</dt><dd>' + (!tolls ? 'None' : cost == null ? 'Yes, price unknown' : 'About $' + cost.toFixed(2)) + '</dd></div><div><dt>Links</dt><dd>' + r.links + '</dd></div></dl>' + '<p class="small" data-truck-traffic>' + (r.carMi ? 'The car route is ' + mi(r.carMi) + '. ' : '') + esc(delayText(r, t)) + '</p>' + '</div>';
      }
      var good = r.legs.filter(function (l) { return l.ok; });
      if (r.ok) h += planHtml(r);
      if (t.guide && t.planTop && t.planTop !== top()) h += '<p class="small" data-truck-plan-top>Your plan’s arrival times use a top speed of ' + t.planTop + ' mph. To change them, refresh the routes on the Route step.</p>';
      h += bansHtml(r);
      if (good.length) h += '<div class="truck-map" id="truckMap" role="img" aria-label="Map of the truck route"></div>';
      var watch = uniq([].concat.apply([], said.filter(function (d, i) { return r.legs[i].ok; }).map(function (d) { return d.cautions.filter(function (c) { return !/^This leg needs|^This route (probably )?(goes under|drives across|crosses|may use)|^Your rig is too long/.test(c); }); })));      // probable low bridges have their own alert
      var near = function (c) { return /^A (listed low|railroad) bridge|may have (a )?posted weight limit/.test(c); }; watch = watch.filter(near).concat(watch.filter(function (c) { return !near(c); }));
      if (good.length) { if (t.fuelLine) watch.push(t.fuelLine); if (r.propane !== false) watch.push('Some tunnels and ferries don’t allow propane. That isn’t checked.'); h += '<div class="card truck-watch"><h3>Watch for</h3>' + list(watch) + '</div>'; }
      if (good.length) h += '<h3 class="truck-h">Open these in order</h3><ol class="truck-legs">';
      r.legs.forEach(function (l, i) {
        if (!l.ok) return; var d = said[i];
        h += '<li class="card" data-truck-leg="' + i + '"><h4>' + (i + 1) + '. To ' + esc(l.fuel.label || 'the next stop') + '</h4><p>' + mi(l.miles) + ' · ' + dur(l.minutes) + (l.traffic && l.traffic.delayMin >= 1 ? ' (' + dur(l.traffic.delayMin) + ' of it traffic)' : '') + (l.last ? '' : ' · fuel stop') + '</p>' + (l.how === 'other-fuel-stop' ? '<p class="small"><b>This isn’t the fuel stop in your plan.</b> The truck route to ' + esc(l.planned || 'that one') + ' couldn’t be followed in Google Maps.</p>' : '') + (l.links.length > 1 ? '<p class="small">This leg has ' + l.links.length + ' links. Open the second when you reach ' + esc(l.links[0].to.label || 'the place where they meet') + '.</p>' : '');
        l.links.forEach(function (x, k) { n++; var s = x.stops.filter(function (q) { return q.added; }).length, own = x.stops.length - s;
          var Y = lives(l, k); if (Y.length) h += '<div class="truck-low" data-truck-live-leg="' + i + ':' + k + '"><b>' + (Y.some(function (b) { return !b.why.length; }) ? 'Reported closed' : 'May be closed') + '</b>' + Y.map(function (b) { return '<p>' + liveLine(b) + '</p>'; }).join('') + '</div>';
          var B = lows(l, k); if (B.length) h += '<div class="truck-low" data-truck-low-leg="' + i + ':' + k + '"><b>Probably ' + root.LowBridges.meets(B) + '</b>' + B.map(function (b) { return '<p>' + lowLine(b, l) + '</p>'; }).join('') + '</div>';
          var K = tracksOn(l, k); if (K.length) h += '<div class="truck-low" data-truck-rail-leg="' + i + ':' + k + '"><b>Goes under ' + (K.length === 1 ? 'a railroad bridge' : K.length + ' railroad bridges') + ' with no known height</b>' + K.map(function (b) { return '<p>' + lowLine(b, l) + '</p>'; }).join('') + '</div>';
          var V = heavies(l, k); if (V.length) h += '<div class="truck-low" data-truck-heavy-leg="' + i + ':' + k + '"><b>Probably too heavy for ' + (V.length === 1 ? 'a bridge' : V.length + ' bridges') + '</b>' + V.map(function (b) { return '<p>' + heavyLine(b, l) + '</p>'; }).join('') + '</div>';
          var G = longs(l, k); if (G.length) h += '<div class="truck-low" data-truck-long-leg="' + i + ':' + k + '"><b>Your rig is too long for ' + (G.length === 1 ? 'a road' : G.length + ' roads') + '</b>' + G.map(function (b) { return '<p>' + esc(root.LengthLimits.label(b)) + '.</p>'; }).join('') + '</div>';
          var Z = shuts(l, k); if (Z.length) h += '<div class="truck-low" data-truck-closed-leg="' + i + ':' + k + '"><b>Crosses ' + (Z.length === 1 ? 'a bridge' : Z.length + ' bridges') + ' listed as closed</b>' + Z.map(function (b) { return '<p>' + shutLine(b) + '</p>'; }).join('') + '</div>';
          h += '<button type="button" class="btn primary truck-link' + (r.opened && r.opened[i + ':' + k] ? ' done' : '') + '" data-truck-link="' + i + ':' + k + '">Open link ' + n + ' in Google Maps</button><p class="small">' + (s ? s + ' added stop' + (s === 1 ? '' : 's') + ' to hold the route. ' + (s === 1 ? 'It’s a point' : 'They’re points') + ' to drive past, not places to stop.' : 'No added stops needed.') + (own ? ' ' + own + ' of your own stops on the way.' : '') + '</p>'; });
        var hills = l.links.map(function (x) { return x.hills; }).filter(Boolean), facts = hills.length ? ['Steepest climb about ' + Math.round(Math.max.apply(null, hills.map(function (q) { return q.maxUp; }))) + '%, steepest descent about ' + Math.round(Math.max.apply(null, hills.map(function (q) { return q.maxDown; }))) + '%. Hills come from map height data and aren’t in your range.'] : ['Hills aren’t known for this leg.'];
        h += '<details class="truck-more"><summary>What was checked, and what isn’t known</summary><h5>Checked</h5>' + list(d.checked) + '<h5>Not known</h5>' + list(d.missing.concat(facts)) + '</details></li>';
      });
      return h + (good.length ? '</ol>' : '');
    }

    // ---------- finding it ----------
    var BUS_SLOW = ['OR', 'IN', 'AR'];      // states whose lower truck limit is kept for a bus (docs/BUS_ROUTES.md)
    var tracks = null, railDb = null, news = root.RoadData ? RoadData.get(A) : null;
    /** A downloaded list first (roaddata.js), then the one built in. */
    function newest(k) { return news ? news.ready(k) : Promise.resolve(); }
    if (news) news.onChange(function () { tracks = railDb = bridges = limits = shutList = null; });
    /** The railroad bridge list, opened once; null when it couldn't be read, and the route then counts as not checked. */
    function railList() {
      return tracks || (tracks = newest('rail').then(function () { return new Promise(function (ok) { if (root.RAIL_BRIDGES) return ok(); var s = document.createElement('script'); s.src = 'railbridges-data.js'; s.onload = s.onerror = function () { ok(); }; document.head.appendChild(s); }); })
        .then(function () { railDb = railDb || (root.RailBridges ? RailBridges.open(root.RAIL_BRIDGES) : null); if (!railDb) { tracks = null; if (root.FLog) FLog.warn('truck', 'Railroad bridge list could not be read'); } return railDb; }));
    }
    function data() { return bridges || (bridges = newest('low').then(function () { return new Promise(function (ok) { if (root.LOW_BRIDGES) return ok(root.LOW_BRIDGES); var s = document.createElement('script'); s.src = 'lowbridges-data.js'; s.onload = function () { ok(root.LOW_BRIDGES || null); }; s.onerror = function () { bridges = null; ok(null); }; document.head.appendChild(s); }); })); }
    /** Posted weight limits; null when the list couldn't be read, and the route then counts as not checked. */
    function limitList() { return limits || (limits = newest('weights').then(function () { return new Promise(function (ok) { if (root.BRIDGE_WEIGHTS) return ok(); var s = document.createElement('script'); s.src = 'bridgeweights-data.js'; s.onload = s.onerror = function () { ok(); }; document.head.appendChild(s); }); }).then(function () { if (!root.BRIDGE_WEIGHTS) { limits = null; if (root.FLog) FLog.warn('truck', 'Bridge weight limits could not be read'); } return root.BRIDGE_WEIGHTS; })); }
    /** Bridges listed as closed; null when the list couldn't be read, and the route then counts as not checked. */
    function closedList() { return shutList || (shutList = newest('closed').then(function () { return new Promise(function (ok) { if (root.CLOSED_BRIDGES) return ok(); var s = document.createElement('script'); s.src = 'closedbridges-data.js'; s.onload = s.onerror = function () { ok(); }; document.head.appendChild(s); }); }).then(function () { if (!root.CLOSED_BRIDGES) { shutList = null; if (root.FLog) FLog.warn('truck', 'Closed bridge list could not be read'); } return root.CLOSED_BRIDGES; })); }
    /** Roads with a length limit; null when the list couldn't be read, and the route then counts as not checked. */
    var longList = null;
    function lengthList() { return longList || (longList = new Promise(function (ok) { if (root.LENGTH_LIMITS) return ok(); var s = document.createElement('script'); s.src = 'lengthlimits-data.js'; s.onload = s.onerror = function () { ok(); }; document.head.appendChild(s); }).then(function () { if (!root.LENGTH_LIMITS) { longList = null; if (root.FLog) FLog.warn('truck', 'Length limits could not be read'); } return root.LENGTH_LIMITS; })); }
    /** What truckroute.js asks questions with. o: {signal(), valid, say(text), google, forecasts} */
    async function makeIo(rig, o) {
      var rails = await railList(), list = await data(), loads = await limitList(), shut = await closedList(), long = await lengthList(), db = list && root.LowBridges ? LowBridges.open(list) : null, heavy = !(rig.weightLb <= 26000), say = o.say || function () { }, bus = !!rig.bus;
      var truck = T().companionIo(function (kind, body) { return root.Companion.valhalla(A.S, kind, body, o.signal); });
      var io = {
        route: function (b) { say('asking for a ' + (bus ? 'bus' : 'truck') + ' route'); return truck.route(b); }, trace: function (b) { say('checking the roads'); return truck.trace(b); },
        zone: zone, bridges: db, weights: loads && root.BridgeWeights ? BridgeWeights.open(loads) : null, closed: shut && root.ClosedBridges ? ClosedBridges.open(shut) : null, lengths: long && root.LengthLimits ? LengthLimits.open(long) : null, rail: rails, live: lists && lists.io(), valid: o.valid, stateAt: root.Limits && Limits.stateAt,
        truckLimit: root.Limits && function (st, p, mph) { if (bus ? BUS_SLOW.indexOf(st) < 0 : !heavy && st !== 'CA') return mph; var kind = (p.names || []).some(function (n) { return /^I[ -]\d/.test(n); }) ? 'interstate' : ''; return Limits.truckLimit(st, kind, p.cls === 'motorway' && !kind ? 2 : 0, mph); }
      };
      return bus ? T().busIo(io) : io;
    }
    async function run(t, rig, key) {
      var me = job = { key: key, began: Date.now(), text: 'Starting…', stop: false, asked: 0, abort: typeof AbortController === 'function' ? new AbortController() : null }, valid = function () { return job === me && !me.stop; };
      var end = root.Tasks ? Tasks.begin('truck-route', { text: (rig.bus ? 'Finding a bus route' : 'Finding a truck route'), priority: 5 }) : function () { }, at = 0;
      function say(s) { if (!valid()) return; me.text = 'Leg ' + (at + 1) + ' of ' + t.legs.length + ' · ' + s; ['truckNow', 'truckTileNow'].forEach(function (id) { var e = document.getElementById(id); if (e) e.textContent = me.text; }); }
      paint(); if (C.changed) C.changed();
      try {
        var tolls = C.tolls(), reads = traffic(), depart = t.now ? Date.now() : t.depart, io = Object.assign(await makeIo(rig, { signal: me.abort && me.abort.signal, valid: valid, say: say }), {
          google: function (u) { me.asked++; say('comparing with Google Maps (' + me.asked + ')'); return C.google(u); },
          traffic: reads && Object.assign({}, reads, { avoid: { tolls: !T().tollsAllowed(tolls) }, forecast: function (m, t0, o) { say('checking traffic'); return reads.forecast(m, t0, o); } }),
          truckStops: function () { return t.truckStops; }
        });
        var r = await T().planTrip({ from: t.start, depart: depart, rig: rig, tolls: tolls, guide: t.guide || null, options: { topMph: top() }, next: function (from, i) { at = i; var l = t.legs[i]; return l ? t.leg(i, from) : null; } }, io);
        if (!valid()) return;
        r.legs.forEach(function (l, i) { l.planned = t.legs[i].to.label; l.planMi = t.legs[i].planMi; l.roadMi = t.legs[i].roadMi; l.fromId = i ? t.legs[i - 1].id : null; l.toId = t.legs[i].id || null; l.last = i === t.legs.length - 1; });
        r.total = t.legs.length; r.at = Date.now(); r.depart = depart; r.traffic = !!reads; r.propane = rig.propane; r.guided = !!t.guide; r.carMi = t.guide ? null : t.carMi; r.miles = sum(r, 'miles'); r.minutes = sum(r, 'minutes'); r.links = r.legs.reduce(function (n, l) { return n + (l.links || []).length; }, 0);
        if (root.FLog) FLog.info('truck', (rig.bus ? 'Bus' : 'Truck') + ' route ' + (r.ok ? 'found' : 'not found'), { legs: r.legs.length, status: r.status || 'ok', code: (r.legs[r.legs.length - 1] || {}).code || null, links: r.links, google: me.asked, bus: io.busCount || null, trafficMinutes: Math.round(delays(r).min), trafficUnknownMiles: Math.round(delays(r).unknown), trafficReason: (r.legs.find(function (l) { return l.traffic && l.traffic.reason; }) || { traffic: {} }).traffic.reason || null, seconds: Math.round((Date.now() - me.began) / 1000) });
        store(key, r); fresh = key;
      } catch (e) { if (root.FLog) FLog.warn('truck', 'Truck route failed', String(e && e.stack || e)); if (valid()) me.error = true; }
      finally { end(); if (job === me) { job = me.error ? { failed: key } : null; paint(); if (C.changed) C.changed(); } }
    }
    function sum(r, k) { return r.legs.reduce(function (n, l) { return n + (l.ok ? l[k] : 0); }, 0); }
    function cancel() { if (job && job.key) { job.stop = true; if (job.abort) job.abort.abort(); job = null; if (root.Tasks) Tasks.end && Tasks.end('truck-route'); paint(); if (C.changed) C.changed(); } }

    // ---------- the Route and Hazards steps (tripui.js) ----------
    function rigSig(car, tolls) { return root.TruckRoads.sig(rigOf(car), tolls); }
    var ready = null;      // one look at the companion for all the legs of one trip
    function readyNow() { if (!ready || Date.now() - ready.at > 20000) { ready = { at: Date.now(), job: check() }; ready.job.then(function (s) { if (!s.ok) ready = null; }, function () { ready = null; }); } return ready.job; }
    /** Truck routes between two of the trip's stops, in the planner's shape. o: {stops, car, tolls, local, valid}
     *  -> {ok:true, raws} or {ok:false, code, title, text}: what went wrong, in words. */
    async function roads(o) {
      var rig = rigOf(o.car), no = function (code, title, text) { return { ok: false, code: code, title: say(o.car, title), text: say(o.car, text) }; };
      if (rig.heightIn == null) { var vehicle = rig.missing.indexOf('vehicleHeight') >= 0 && rig.missing.indexOf('height') < 0; return no('missing-height', vehicle ? 'Is your towing vehicle taller than the trailer?' : 'Add your rig’s height first', vehicle ? 'Answer that in Garage. The tallest part decides which bridges fit.' : 'Measure from the ground to the highest point, air conditioner and vents included. Gasket won’t guess it.'); }
      var s = await readyNow(); if (!s.ok) return no(s.state, WHY[s.state][0], WHY[s.state][1]);
      var began = Date.now(), io = await makeIo(rig, { valid: o.valid }), found = await T().tripRoads({ stops: o.stops, rig: rig, tolls: o.tolls, options: { topMph: top(), backRoadMin: T().backMin(o.backRoadMin) }, most: root.TruckRoads.MOST, local: o.local || null, clock: o.clock || null }, io);
      if (root.FLog) FLog.info('truck', (rig.bus ? 'Bus' : 'Truck') + ' roads ' + (found.ok ? 'found' : 'not found'), { routes: (found.routes || []).length, status: found.status || 'ok', code: found.code || null, asked: found.requests && found.requests.valhalla, bus: io.busCount || null, seconds: Math.round((Date.now() - began) / 1000) });
      if (found.ok) { var sg = rigSig(o.car, o.tolls); return { ok: true, raws: found.routes.map(function (r) { return root.TruckRoads.toRaw(r, { sig: sg, local: o.local, topMph: top(), found: found, bus: rig.bus }); }) }; }
      if (found.status === 'router-unavailable') { ready = null; var c = String(found.code || 'network').replace(/^valhalla_/, ''); if (c === 'area') return no('area', 'The truck map doesn’t cover this trip', 'Open Gasket Truck Routes on your Umbrel and choose an area that covers the whole trip.'); if (c === 'timeout') c = 'network'; return WHY[c] ? no(c, WHY[c][0], WHY[c][1]) : no('router', 'The truck router couldn’t answer', 'Try again in a minute.'); }
      var F = { 'no-truck-route': ['No truck route', 'The router found no road your rig may use for this stretch.'], 'no-toll-free': ['No toll-free truck route', 'The only truck route uses a toll road, and your trip avoids tolls.'],
        'toll-limit': ['No truck route within your toll limit', found.unknown ? 'The truck toll isn’t known, so it can’t be checked against your limit.' : 'The truck routes cost more in tolls than your limit.'], 'closed-now': ['Closed to trucks at that hour', 'There is a truck route at other times. Try another departure time.'],
        'low-bridge': [(found.bridges || []).some(function (b) { return b.weight; }) ? 'A bridge your rig can’t use is in the way' : 'A listed low bridge is in the way', ((found.bridges || []).some(function (b) { return b.weight; }) ? T().wayBlocked(found.bridges).title + ': ' : 'Every truck route found goes under or across one: ') + (found.bridges || []).slice(0, 3).map(T().bridgeLabel).join('; ') + '.'], 'ends-away': ['Truck roads don’t reach a stop', 'The nearest road your rig may use is ' + (found.gapFt / 5280).toFixed(1) + ' mi from it.'] }[found.status];
      return F ? no(found.status, F[0], F[1]) : no(found.status, 'No truck route', 'Try again.');
    }
    /** Is this route open to the rig at that hour? -> true, false, or null when it couldn't be told. */
    async function hours(o) {
      var rig = rigOf(o.car), at = drive().local(o.at, zone(o.stops[0])), tolls = o.tolls;
      var r = await T().hours({ route: { pts: T().decode(o.raw.truck.shape, 6) }, stops: o.stops, rig: rig, local: at, tollFree: !T().tollsAllowed(tolls) || !o.raw.truck.hasToll, options: {} }, await makeIo(rig, { valid: o.valid })); return r.open;
    }
    function drive() { return root.TruckDrive; }
    function localAt(t, p) { return drive().local(t, zone(p)); }

    // ---------- the links against the plan ----------
    var LEFT = { 'rail-bridge': 'a railroad bridge with no known height is on them', 'closed-now': 'trucks seem to be banned from it at that hour', 'low-bridge': 'a listed low bridge is on the way to or from the fuel stop', 'closed-bridge': 'a bridge on them is listed as closed', 'closed-road': 'a road on them is reported closed', 'length-limit': 'your rig is too long for a road on them', 'google-low-bridge': 'Google Maps would take a listed low bridge', differs: 'Google Maps wouldn’t follow it', 'over-limit': 'it needs more stops than a link can hold', 'out-of-range': 'it’s too far for the fuel you’d have', tolls: 'it goes over your toll limit', 'google-shows-tolls': 'Google Maps would take a toll road' };
    function planRows(r) { return r.guided ? r.legs.filter(function (l) { return l.ok && l.planMi > 0; }) : []; }
    function apart(r) { return planRows(r).some(function (l) { return root.TruckRoads.against(l, { mi: l.planMi }).matters; }); }
    function planHtml(r) {
      var rows = planRows(r); if (!rows.length) return '';
      var left = [], far = [], sumPlan = rows.reduce(function (n, l) { return n + l.planMi; }, 0), total = rows.reduce(function (n, l) { return n + l.miles; }, 0);
      r.legs.forEach(function (l, i) { if (!l.ok || !(l.planMi > 0)) return; if (l.plan && !l.plan.followed) left.push('Leg ' + (i + 1) + ' leaves the roads in your plan' + (LEFT[l.plan.why] ? ': ' + LEFT[l.plan.why] : '') + '. Hazards on the new roads weren’t checked.'); var a = root.TruckRoads.against(l, { mi: l.planMi }); if (a.matters) far.push('Leg ' + (i + 1) + ' is ' + l.miles.toFixed(1) + ' mi. Your plan has ' + l.planMi.toFixed(1) + '.'); });
      if (!left.length && !far.length) return '<p class="small" data-truck-plan="same">These links follow the truck roads in your plan.</p>';
      var fix = far.length && rows.some(function (l) { return l.toId || l.fromId; });
      return '<div class="card truck-plan" role="status" data-truck-plan="' + (far.length ? 'apart' : 'left') + '"><h3>' + (far.length ? 'These links don’t match your plan’s miles' : 'Not all on your planned roads') + '</h3><ul class="truck-list">' + left.concat(far).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
        (far.length ? '<p>In all: ' + total.toFixed(1) + ' mi in the links, ' + sumPlan.toFixed(1) + ' in the plan. Your fuel, cost and arrival times use the plan’s miles' + (fix ? ' until you update it.' : '. No fuel stop is on this part, so go by the miles here.') + '</p>' : '') + (fix ? '<button type="button" class="btn primary" data-truck-update>Update plan</button>' : '') + '</div>';
    }

    // ---------- the page ----------
    function open() {
      service = null; var closed = false;
      var now = C.trip(); A.subPage(say(now && now.car, 'Truck route'), '<div id="truckPage"></div>', function (body) { shown = { body: body, map: null }; paint(); return function () { closed = true; if (shown && shown.map) shown.map(); shown = null; if (C.changed) C.changed(); }; });
      return closed;
    }
    function lookAgain() { service = 'asking'; paint(); check().then(function (s) { service = s; paint(); }); }
    function paint() {
      if (!shown) return; var el = shown.body.querySelector('#truckPage'), t = C.trip(); if (!el) return;
      if (shown.map) { shown.map(); shown.map = null; }
      if (!t) { el.innerHTML = '<div class="msg err">Plan your fuel stops first.</div>'; return; }
      var rig = rigOf(t.car), key = sig(t, rig), r = load(key), going = job && job.key === key, h = rigHtml(t, rig);
      if (rig.heightIn != null) {
        if (going) h = '<div class="card" role="status" aria-live="polite" data-truck-busy><h3>Finding a truck route</h3><p class="lead keep" id="truckNow">' + esc(job.text) + '</p><div class="truck-bar" aria-hidden="true"><i></i></div><p class="small">You can leave this page. It keeps working while Gasket is open.</p><button type="button" class="btn tonal" data-truck-cancel>Cancel</button></div>' + h;
        else if (job && job.failed === key) h += '<div class="msg err" role="alert" data-truck-fail="error">Something went wrong while planning. Try again.</div>' + goHtml(false);
        else if (r) { if (liveOld(r) && !looking) liveAgain(r).then(function () { if (made.get(key) === r) paint(); }); h = resultHtml(r, t) + h + goHtml(true); }
        else if (service == null) { service = 'asking'; check().then(function (s) { service = s; paint(); }); h += '<p class="lead" role="status">Checking your home companion…</p>'; }
        else if (service === 'asking') h += '<p class="lead" role="status">Checking your home companion…</p>';
        else h += service.ok ? (service.warning ? '<div class="msg err" role="status" data-truck-old-map>' + esc(service.warning) + '</div>' : '') + goHtml(false) + (service.area ? '<p class="small">Truck map: ' + esc(service.area) + (service.mapDate ? ', from ' + esc(new Date(service.mapDate).toLocaleDateString()) : '') + '.</p>' : '') : whyHtml(service);
      }
      el.innerHTML = say(t.car, h); var alarm = el.querySelector('[data-truck-low], [data-truck-rail]'); if (alarm && fresh === key) alarm.scrollIntoView({ block: 'center' }); if (alarm) fresh = null;
      function on(q, f) { el.querySelectorAll(q).forEach(function (b) { b.onclick = function () { f(b); }; }); }
      on('[data-truck-rig]', function () { root.__subClose && root.__subClose(true); C.editRig(); });
      on('[data-truck-update]', function (b) { b.disabled = true; var rows = planRows(r).map(function (l) { return { miles: l.miles, roadMi: l.roadMi, from: l.fromId, to: l.toId }; }); root.__subClose && root.__subClose(true); C.updatePlan(root.TruckRoads.detours(rows)); });
      on('[data-truck-routes]', function () { root.__subClose && root.__subClose(true); C.refreshRoutes(); });
      on('[data-truck-again]', lookAgain); on('[data-truck-cancel]', cancel);
      on('[data-truck-go]', async function (b) { b.disabled = true; var s = await check(); if (!shown) return; if (!s.ok) { service = s; made.delete(key); job = null; paint(); return; } job = null; var now = sig(t, rig); made.delete(now); run(t, rig, now); });
      on('[data-truck-link]', async function (b) { var p = b.dataset.truckLink.split(':'), l = r.legs[p[0]], x = l.links[p[1]]; r.opened = r.opened || {}; if (liveOld(r)) { b.disabled = true; await liveAgain(r); b.disabled = false; if (lives(l, +p[1]).some(function (q) { return !q.why.length; })) delete r.opened[b.dataset.truckLink]; } if (!r.opened[b.dataset.truckLink] && !await lowOk(l, +p[1])) return; r.opened[b.dataset.truckLink] = 1; b.classList.add('done'); A.N.openUrl(x.url); });
      var s = el.querySelector('#truckTop'); if (s) s.onchange = function () { var v = Math.round(+s.value); if (v >= 45 && v <= 80) { A.S.truckTopMph = v; A.save(); paint(); } else { s.value = top(); A.toast('Enter a top speed from 45 to 80 mph.'); } };
      var m = el.querySelector('#truckMap'); if (m) { var links = []; r.legs.forEach(function (l) { if (l.ok) links = links.concat(l.links); }); shown.map = C.map(m, links) || null; }
    }
    return { closures: lists, rigOf: rigOf, isBus: isBus, say: say, roads: roads, hours: hours, localAt: localAt, rigSig: rigSig, car: car, mount: mount, open: open, tile: tile, cancel: cancel, busy: function () { return !!(job && job.key); } };
  }
  var api = { create: create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TruckRouteUI = api;
})(typeof window === 'undefined' ? globalThis : window);
