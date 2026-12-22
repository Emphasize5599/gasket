/* The Stations step: look over each planned fuel stop from above and from the street, and say whether your rig fits.
 * The pictures, live map and links are the rest-stop lists' own (siteviews.js); the rules are in stationscout.js;
 * tripui.js supplies the plan and replans when a station is ruled out.
 * C: { views, data(): {rig, kind, stops, rejected, ok, busy, change, undo, dip, reachMi, reason}, mark(st, v), undo(), search() } */
(function (root) {
  'use strict';
  function create(A, C) {
    var esc = A.esc, views = C.views, host = null, shown = [];
    views.changed(function (p) { update(p); });
    function money(v) { return '$' + Math.abs(v).toFixed(2); }
    /** Why a station has the mark it has, in the row and in the plan's stop card. */
    function label(s) { return s.why === 'brand' ? 'Truck stop brand, assumed good' : s.v === 'good' ? 'You marked it good' : s.v === 'bad' ? 'You ruled it out' : 'Not reviewed'; }
    function place(st) { return { name: st.name || 'Station', lat: st.lat, lng: st.lng }; }
    function mapsUrl(st) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([st.name, st.address].filter(Boolean).join(' ') || st.lat + ',' + st.lng) + (/^ChIJ[-\w]+$/.test(st.id || '') ? '&query_place_id=' + st.id : ''); }
    function fact(name, value) { return '<div class="rest-fact"><span>' + name + '</span><b>' + value + '</b></div>'; }
    function changeText(ch) {
      var names = function (l) { return l.map(function (st) { return esc(st.name || 'a station'); }).join(', '); };
      var cost = Math.abs(ch.cost) < 0.01 ? 'about the same cost' : 'about ' + money(ch.cost) + (ch.cost > 0 ? ' more' : ' less');
      var time = !ch.minutes ? 'about the same time' : Math.abs(ch.minutes) + ' min ' + (ch.minutes > 0 ? 'longer' : 'shorter');
      return '<b>' + (ch.in.length ? 'New: ' + names(ch.in) : 'No new station needed') + '</b><p>' + (ch.out.length ? 'Instead of ' + names(ch.out) + '. ' : '') + 'The trip is ' + cost + ' and ' + time + '.</p>';
    }
    function rowHtml(x, k, busy) {
      var st = x.station, p = place(st), s = x.status, off = busy ? ' disabled' : '';
      var btn = function (v, text) { return '<button type="button" class="btn tonal' + (s.why === 'you' && s.v === v ? ' on' : '') + '" data-scout-mark="' + v + '" aria-pressed="' + (s.why === 'you' && s.v === v) + '" aria-label="' + esc(text + ': ' + p.name) + '"' + off + '>' + text + '</button>'; };
      return '<div class="rest-row"><span class="nn">' + (k + 1) + '</span><div class="nl-a rest-name"><div class="rest-heading"><div class="rest-head-col"><div class="rest-text"><b>' + esc(p.name) + '</b><small>' + esc([x.brand, st.address].filter(Boolean).join(' · ')) + '</small></div>' +
        '<span class="scout-mark ' + (s.v === 'good' ? 'good' : 'none') + '">' + label(s) + '</span><span class="rest-cap">' + views.caption(p) + '</span></div></div>' +
        '<div class="rest-views">' + views.preview(p, k) + '</div><div class="rest-row-actions"><span class="rest-links">' + views.links(p, mapsUrl(st)) + '</span></div>' +
        '<div class="rest-facts">' + fact('Route mile', x.mile) + fact(x.est ? 'Price (est.)' : 'Price', x.price) + fact(x.top ? 'Top up' : 'Buy', x.buy) + fact('Detour', x.detour) + '</div>' +
        '<div class="scout-seg" role="group" aria-label="Does your rig fit at ' + esc(p.name) + '?">' + btn('good', 'Good for my rig') + btn('bad', 'Won\u2019t work') + '</div></div></div>';
    }
    /** Stations ruled out along this route, each with a way back. */
    function rejectedHtml(list, busy) {
      return '<ul class="scout-out">' + list.map(function (x, i) { return '<li><span><b>' + esc(x.station.name || 'Station') + '</b><small>' + esc(['Mile ' + x.mile, x.station.address].filter(Boolean).join(' · ')) + '</small></span><button type="button" class="btn tonal sm" data-scout-restore="' + i + '"' + (busy ? ' disabled' : '') + '>Use it again</button></li>'; }).join('') + '</ul>';
    }
    /** When nothing works without them. Also on Stops, when an earlier answer rules out a new trip's plan. */
    function failHtml(d) {
      return '<div class="card scout-fail" role="alert"><h3>No plan works without the stations you ruled out</h3><p class="lead keep">' +
        (d.reason ? esc(d.reason) : d.reachMi > 0 ? 'The stations left can\u2019t get you past mile ' + Math.round(d.reachMi) + ' with your buffer and max extra time.' : 'None of the stations left is in reach with your buffer and max extra time.') +
        ' Put one back, or look for more stations. You can also change the buffer or max extra time in Parameters.</p>' + rejectedHtml(d.rejected, d.busy) +
        (d.undo && !d.busy ? '<button type="button" class="btn tonal" data-scout-undo>Undo my last answer</button>' : '') +
        '<button type="button" class="btn tonal" data-scout-search' + (d.busy ? ' disabled' : '') + '>Look for more stations</button></div>';
    }
    function bindShared(el, d) {
      el.querySelectorAll('[data-scout-restore]').forEach(function (b) { b.onclick = function () { C.mark(d.rejected[+b.dataset.scoutRestore].station, null); }; });
      el.querySelectorAll('[data-scout-undo]').forEach(function (b) { b.onclick = function () { C.undo(); }; });
      el.querySelectorAll('[data-scout-search]').forEach(function (b) { b.onclick = function () { C.search(); }; });
    }
    function html(d) {
      var open = d.stops.filter(function (x) { return x.status.v === 'none'; }).length;
      var h = '<div class="card scout-head"><h3>Does your rig fit?</h3><p class="lead keep">Look at each fuel stop from above and from the street, then mark it. Answers are kept for this rig: <b>' + esc(d.rig.name) + '</b>.</p>' +
        (d.rig.towing ? '<div class="note" data-scout-tow>Range and fuel use don\u2019t include towing yet. Towing uses more fuel, so these stops may be too far apart. Plan to fill up sooner.</div>' : '') + '</div>';
      if (d.busy) h += '<div class="card" role="status" data-scout-busy><b>Planning without that station…</b><p class="lead small keep">Using the stations and prices Gasket already has.</p></div>';
      else if (d.change) h += '<div class="card scout-change" role="status">' + changeText(d.change) + (d.undo ? '<button type="button" class="btn tonal sm" data-scout-undo>Undo</button>' : '') + '</div>';
      if (d.dip && d.ok) h += '<div class="note" data-scout-dip>You\u2019d reach the first stop below your buffer with these stations.</div>';
      if (!d.ok) return h + (d.rejected.length ? failHtml(d) : '<div class="msg err">No plan works yet. Go back to Stops.</div>');
      h += d.stops.length ? '<p class="scout-count">' + (open ? open + ' of ' + d.stops.length + ' not reviewed' : 'All ' + d.stops.length + ' marked good') + '</p><ol class="nlist rest-list scout-list">' + d.stops.map(function (x, k) { return '<li data-scout-row="' + k + '">' + rowHtml(x, k, d.busy) + '</li>'; }).join('') + '</ol>' : '<div class="msg ok">This trip needs no fuel stop.</div>';
      if (d.rejected.length) h += '<details class="card scout-rejected"><summary>Ruled out on this route (' + d.rejected.length + ')</summary>' + rejectedHtml(d.rejected, d.busy) + '</details>';
      return h;
    }
    function bindRow(el) {
      var k = +el.dataset.scoutRow, x = shown[k]; if (!x) return;
      el.querySelectorAll('.rest-external').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); A.N.openUrl(a.href); }; });
      el.querySelectorAll('.rest-preview').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); views.openLive(el, k, place(x.station), a.href, restoreRow); }; });
      el.querySelectorAll('[data-rest-view-retry]').forEach(function (b) { b.onclick = function () { views.imagery.retry(place(x.station)); load(x); update(place(x.station)); }; });
    }
    function restoreRow(el) { var x = shown[+el.dataset.scoutRow], h = x && el.querySelector('.rest-views'); if (h) { h.innerHTML = views.preview(place(x.station), +el.dataset.scoutRow); bindRow(el); } }
    function load(x) { var mine = host; views.load(place(x.station), function () { return host === mine && mine.isConnected && !mine.closest('.hidden'); }, update); }
    /** A picture or link arrived: redraw just that part of the station's rows. */
    function update(p) {
      if (!host || !host.isConnected) return;
      host.querySelectorAll('[data-scout-row]').forEach(function (el) {
        var x = shown[+el.dataset.scoutRow]; if (!x || x.station.lat !== p.lat || x.station.lng !== p.lng) return;
        var q = place(x.station), box = el.querySelector('.rest-views');
        if (!views.liveIn(box)) box.innerHTML = views.preview(q, +el.dataset.scoutRow);
        el.querySelector('.rest-cap').innerHTML = views.caption(q); el.querySelector('.rest-links').innerHTML = views.links(q, mapsUrl(x.station));
        bindRow(el);
      });
    }
    function render(el) {
      var d = C.data(), list = el.querySelector('.scout-rejected'), wasOpen = !!(list && list.open);
      host = el;
      views.keepLive(el, 'data-scout-row', function () { shown = d.stops; el.innerHTML = html(d); });
      if (wasOpen && el.querySelector('.scout-rejected')) el.querySelector('.scout-rejected').open = true;
      el.querySelectorAll('[data-scout-row]').forEach(function (row) {
        bindRow(row); var x = shown[+row.dataset.scoutRow];
        row.querySelectorAll('[data-scout-mark]').forEach(function (b) { b.onclick = function () { var v = b.dataset.scoutMark; if (v === 'bad') views.closeLive(); C.mark(x.station, x.status.why === 'you' && x.status.v === v ? null : v); }; });
      });
      bindShared(el, d); shown.forEach(load);
    }
    return { render: render, label: label, failHtml: failHtml, bindFail: bindShared };
  }
  /** The switch in Parameters' fuel stops. A hooked trailer turns the step on by itself. */
  function settingHtml(t, rig, sw, esc) {
    var what = 'Adds a step after Stops where you look over each station and rule out the ones that won\u2019t work. Gasket then plans around them.';
    return '<div class="field"><div class="lbl">Check that stations fit your rig<small>' + (rig && rig.towing ? 'On, because you\u2019re towing ' + esc(rig.name) + '. ' : '') + what + '</small></div>' + (rig && rig.towing ? '' : sw('tScout', t.stationScout === true)) + '</div>';
  }
  root.StationScoutUI = { create: create, settingHtml: settingHtml };
})(window);
