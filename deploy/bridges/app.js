(function () {
  'use strict';
  var last = null, seen = '', failed = false, open = {}, spots = [], NS = 'http://www.w3.org/2000/svg';
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; for (var i = 3; i < arguments.length; i++) if (arguments[i]) e.appendChild(arguments[i]); return e; }
  function svg(tag, o) { var e = document.createElementNS(NS, tag); for (var k in o) e.setAttribute(k, o[k]); for (var i = 2; i < arguments.length; i++) e.appendChild(arguments[i]); return e; }
  function n(x) { return Number(x).toLocaleString('en-US'); }
  function pct(a, b) { var p = b ? a / b * 100 : 0; return (p > 0 && p < 1 ? '<1' : p < 100 && p > 99 ? '99' : Math.round(p)) + '%'; }
  function help(title, text) { var b = el('button', 'qi', null, el('span', '', '?')); b.type = 'button'; b.setAttribute('aria-label', 'About ' + title); b.onclick = function (e) { e.preventDefault(); var d = $('help'); d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text; d.showModal(); }; return b; }
  function tile(cls, title, text) { var t = el('section', 'tile ' + cls); if (title) t.appendChild(el('h2', '', title)); if (text) t.appendChild(help(title, text)); return t; }
  function key(list) { var k = el('div', 'key'); list.forEach(function (x) { k.appendChild(el('span', '', null, el('i', x[0]), document.createTextNode(x[1]))); }); return k; }
  var ICON = {      // 24 x 24
    weak: 'M9 7a3 3 0 1 1 6 0M6 7h12l2.5 13h-17zM9.5 14h5', low: 'M2 6h20M4 6v14M20 6v14M12 20v-9M9 14l3-3 3 3', shut: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M7 12h10',
    rail: 'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2M5 10h14M8.5 13.5h.01M15.5 13.5h.01M8 17l-3 4M16 17l3 4', nohgt: 'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2M10 8a2 2 0 1 1 2.6 2c-.5.2-.6.5-.6 1M12 13.5h.01M8 17l-3 4M16 17l3 4',
    trips: 'M6 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M8.5 18.5H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5' };
  var WHY = { nohgt: 'Railroad bridges whose height nobody has published. Trucks are kept away from them, except on interstates.', trips: 'Real-length trips with each demo truck, bus and camper, such as Los Angeles to New York.' };
  function ring(t) {
    var s = tile('ring'), C = 2 * Math.PI * 44, p = t.total ? t.done / t.total : 0, left = t.silent - t.checked, g = svg('svg', { class: 'r', viewBox: '0 0 104 104', role: 'img', 'aria-label': t.name + ': ' + n(t.done) + ' of ' + n(t.total) + ' tested' }, svg('circle', { class: 'track', cx: 52, cy: 52, r: 44 }));
    if (t.done) g.appendChild(svg('circle', { class: 'arc' + (t.done >= t.total ? ' all' : ''), cx: 52, cy: 52, r: 44, transform: 'rotate(-90 52 52)', 'stroke-dasharray': Math.max(.5, p * C) + ' ' + C }));
    g.appendChild(svg('path', { class: 'ico', d: ICON[t.id], transform: 'translate(38 20) scale(1.17)' })); var x = svg('text', { class: 'pct', x: 52, y: 73 }); x.textContent = pct(t.done, t.total); g.appendChild(x);
    hover(g, n(t.done) + ' of ' + n(t.total)); s.appendChild(g); s.appendChild(el('b', '', t.name)); if (WHY[t.id]) s.appendChild(help(t.name, WHY[t.id])); if (left > 0) { var b = el('span', 'badge', n(left)); b.setAttribute('aria-label', left + ' to check'); s.appendChild(b); } return s;
  }
  // the lower 48 in Albers' projection; Alaska, Hawaii and Puerto Rico below
  function albers(la, ln, p1, p2, la0, ln0) { var R = Math.PI / 180, s1 = Math.sin(p1 * R), m = (s1 + Math.sin(p2 * R)) / 2, c = Math.cos(p1 * R) * Math.cos(p1 * R) + 2 * m * s1, r = Math.sqrt(c - 2 * m * Math.sin(la * R)) / m, r0 = Math.sqrt(c - 2 * m * Math.sin(la0 * R)) / m, th = m * (ln - ln0) * R; return [r * Math.sin(th), r0 - r * Math.cos(th)]; }
  function place(la, ln) {
    var p; if (la > 50) { p = albers(la, ln > 0 ? ln - 360 : ln, 55, 65, 60, -152); return [.13 + p[0] * .36, .545 - p[1] * .36, .6]; }
    if (ln < -140) { p = albers(la, ln, 8, 18, 20.5, -157); return [.32 + p[0] * 1.1, .575 - p[1] * 1.1, .8]; } if (la < 20) { p = albers(la, ln, 8, 18, 18.2, -66.4); return [.93 + p[0] * 1.3, .585 - p[1] * 1.3, .8]; }
    p = albers(la, ln, 29.5, 45.5, 38, -96); return [.5 + p[0] * 1.19, .29 - p[1] * 1.19, 1];
  }
  function paint() {
    var c = $('map'); if (!c || !last) return; var w = c.clientWidth, h = c.clientHeight, d = window.devicePixelRatio || 1, g = c.getContext('2d'), s = getComputedStyle(document.documentElement), col = function (v) { return s.getPropertyValue(v).trim(); }, M = last.map, wait = col('--wait'), acc = col('--accent'), yel = col('--yellow');
    c.width = w * d; c.height = h * d; g.scale(d, d); spots = [];
    for (var i = 0; i < M.length; i += 5) { var q = place(M[i] / 2 + .25, M[i + 1] / 2 + .25), r = w / 620 * (1.95 + 1.1 * Math.min(1, Math.sqrt(M[i + 2] / 60))) * q[2] * (w < 500 ? 1.35 : 1.2); spots.push({ x: q[0] * w, y: q[1] * w, r: r, all: M[i + 2], did: M[i + 3], bad: M[i + 4] }); }
    spots.sort(function (a, b) { return (a.bad > 0) - (b.bad > 0); }).forEach(function (p) { g.globalAlpha = 1; g.fillStyle = p.bad ? yel : wait; g.beginPath(); g.arc(p.x, p.y, p.r * (p.bad ? 1.25 : 1), 0, 7); g.fill(); if (!p.bad && p.did) { g.globalAlpha = .35 + .65 * p.did / p.all; g.fillStyle = acc; g.fill(); } });
  }
  function tip(text, x, y) { var t = $('tip'); if (!text) { t.hidden = true; return; } t.textContent = text; t.hidden = false; t.style.left = Math.max(6, Math.min(innerWidth - t.offsetWidth - 6, x - t.offsetWidth / 2)) + 'px'; t.style.top = Math.max(6, y - t.offsetHeight - 14) + 'px'; }
  function hover(e, text) { e.addEventListener('pointermove', function (v) { tip(text, v.clientX, v.clientY); }); e.addEventListener('pointerdown', function (v) { tip(text, v.clientX, v.clientY); }); e.addEventListener('pointerleave', function () { tip(); }); return e; }
  function mapTile() {
    var t = tile('wide mapt', 'Tested', 'Each dot is an area with bridges that could stop a big truck. A short truck trip is sent across every bridge, and Gasket has to warn about it or go around it.\n\nGray: not tested yet.\nBlue: tested, and fine or explained.\nYellow: passed without a warning and not explained yet.'), c = el('canvas'); c.id = 'map'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Map of the US: ' + n(last.done) + ' of ' + n(last.total) + ' bridges tested');
    function at(v) { var b = c.getBoundingClientRect(), x = v.clientX - b.left, y = v.clientY - b.top, best = null, d = 14; spots.forEach(function (p) { var q = Math.hypot(p.x - x, p.y - y); if (q < d) { d = q; best = p; } }); tip(best && n(best.did) + ' of ' + n(best.all) + ' tested' + (best.bad ? ', ' + n(best.bad) + ' to check' : ''), v.clientX, v.clientY); }
    c.addEventListener('pointermove', at); c.addEventListener('pointerdown', at); c.addEventListener('pointerleave', function () { tip(); });
    t.appendChild(el('div', 'big', pct(last.done, last.total), el('small', '', ' of ' + n(last.total)))); t.appendChild(c); t.appendChild(key([['c-wait', 'Waiting'], ['c-acc', 'Tested'], ['c-yel', 'To check']])); return t;
  }
  var KIND = { done: ['c-save', 'Done'], now: ['c-acc', 'Doing'], you: ['c-yel', 'Needs you'], next: ['c-ring', 'To do'], later: ['c-hollow', 'Later'] };
  function by(s) { return last.tasks.filter(function (t) { return t.state === s; }); }
  function leftTile() {
    var t = tile('wide', 'Left to do', 'One dot for each job. The lists below have the same colors.\n\nThe number counts what has to be finished before US bridges are done. Jobs for later aren’t in it.'), d = el('div', 'dots'), left = by('now').length + by('you').length + by('next').length; d.setAttribute('role', 'img'); d.setAttribute('aria-label', left + ' jobs left, ' + by('done').length + ' done');
    ['done', 'now', 'you', 'next'].forEach(function (s) { by(s).forEach(function (x) { d.appendChild(hover(el('i', KIND[s][0]), x.title)); }); }); t.appendChild(el('div', 'big', n(left))); t.appendChild(d); return t;
  }
  function silentTile() {
    var s = last.silent, t = tile('wide', 'No warning', 'Bridges a truck passed without a word from Gasket. “Before” is the last round, for the same bridges that are tested so far in this one.\n\nNot each one is a mistake: often the truck was on another road. Each gets checked on the map.'), m = Math.max(s.before, s.now, 1);
    if (!last.done) { t.appendChild(el('p', 'none', 'Starts with the test')); return t; } var b = el('div', 'bars'); [['Before', s.before, 'c-wait'], ['Now', s.now, 'c-yel']].forEach(function (x) { var u = el('u', x[2]); u.style.width = x[1] / m * 75 + '%'; b.appendChild(el('span', '', x[0])); b.appendChild(el('div', '', null, u, el('b', '', n(x[1])))); }); t.appendChild(b); return t;
  }
  function splitTile(title, text, parts, label) {
    var t = tile('wide', title, text), all = parts.reduce(function (a, p) { return a + p[2]; }, 0), s = el('div', 'split'); parts.forEach(function (p) { if (!p[2]) return; var i = el('i', p[0]); i.style.flex = p[2] + ' 1 0'; s.appendChild(hover(i, p[1] + ': ' + n(p[2]))); }); s.setAttribute('role', 'img'); s.setAttribute('aria-label', parts.map(function (p) { return p[1] + ' ' + n(p[2]); }).join(', '));
    t.appendChild(el('div', 'big', pct(parts[0][2], all), label ? el('small', '', ' ' + label) : null)); t.appendChild(s); t.appendChild(key(parts.map(function (p) { return [p[0], p[1]]; }))); return t;
  }
  function fold(s) {
    var l = by(s), d = el('details', 'fold'), ol = el('ol', 'nlist'); if (!l.length) return null; d.open = !!open[s]; d.addEventListener('toggle', function () { open[s] = d.open; }); d.appendChild(el('summary', '', null, el('i', KIND[s][0]), el('span', '', KIND[s][1]), el('span', 'n', l.length)));
    l.forEach(function (t, i) { var b = el('div', 'nl', t.title), li = el('li', '', null, el('span', 'nn', i + 1), b); if (t.of) { var f = el('i'), m = el('div', 'mini', null, f); f.style.width = Math.min(100, t.n / t.of * 100) + '%'; hover(m, n(t.n) + ' of ' + n(t.of)); b.appendChild(m); } var text = [t.detail, t.of ? n(t.n) + ' of ' + n(t.of) + '.' : '', t.when ? 'Done: ' + t.when : ''].filter(Boolean).join('\n\n'); if (text) li.appendChild(help(t.title, text)); ol.appendChild(li); }); d.appendChild(ol); return d;
  }
  function draw() {
    var g = $('grid'), c = last.tasks.find(function (t) { return t.id === 'compare'; }), m = last.match; g.textContent = ''; g.appendChild(mapTile()); g.appendChild(leftTile()); g.appendChild(silentTile()); last.tests.forEach(function (t) { g.appendChild(ring(t)); });
    g.appendChild(splitTile('On the right road', 'Listed bridges matched to their real place on the map. Certain ones can send a truck around. Doubtful ones only warn.', [['c-acc', 'Certain', m.sure], ['c-yel', 'Doubtful', m.doubt], ['c-wait', 'Not found', m.none]]));
    if (c && c.of) g.appendChild(splitTile('Low bridges on the map', 'Low road bridges whose listed place was compared with the map.', [['c-acc', 'Compared', c.n], ['c-wait', 'Waiting', c.of - c.n]])); if (g.lastChild && window.matchMedia('(min-width:760px)').matches) { var w = g.querySelectorAll('.tile'), a = w[w.length - 1], b = c && c.of ? w[w.length - 2] : null; if (b) a.style.gridColumn = b.style.gridColumn = 'span 3'; }
    var f = $('folds'); f.textContent = ''; ['now', 'you', 'next', 'later', 'done'].forEach(function (s) { var x = fold(s); if (x) f.appendChild(x); }); paint();
  }
  function live() {
    var p = $('live'), age = last ? Date.now() - Date.parse(last.beat) : 0, on = last && !failed && age < 12 * 60000, m = Math.round(age / 60000); p.className = on ? 'on' : ''; p.textContent = '';
    p.appendChild(el('i')); p.appendChild(document.createTextNode(on ? 'Live' : failed ? 'No connection' : last ? 'Paused ' + (m < 60 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days') : 'Loading'));
  }
  function load() {
    fetch('status.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); }).then(function (j) { failed = false; var x = JSON.stringify([j.tasks, j.tests, j.map, j.match]); last = j; if (x !== seen) { seen = x; draw(); } live(); }).catch(function () { failed = true; live(); });
  }
  live(); load(); setInterval(function () { if (!document.hidden) load(); }, 20000); setInterval(live, 10000); document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  var wide = innerWidth; addEventListener('resize', function () { if (innerWidth !== wide && last) { wide = innerWidth; draw(); } }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint); addEventListener('scroll', function () { tip(); }, { passive: true });
})();
