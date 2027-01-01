(function () {
  'use strict';
  var last = null, lastText = '', failed = false, doneOpen = false;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function n(x) { return Number(x).toLocaleString('en-US'); }
  function ago(ms) {
    var s = Math.max(0, Math.round(ms / 1000)); if (s < 60) return 'less than a minute ago';
    var m = Math.round(s / 60); if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
    var h = Math.round(m / 60); if (h < 48) return h + (h === 1 ? ' hour ago' : ' hours ago'); return Math.round(h / 24) + ' days ago';
  }
  function bar(done, of, label) {
    var t = el('div', 'track'), f = el('div', 'fill'), pct = of ? Math.min(100, done / of * 100) : 0;
    t.setAttribute('role', 'progressbar'); t.setAttribute('aria-label', label); t.setAttribute('aria-valuemin', '0'); t.setAttribute('aria-valuemax', String(of)); t.setAttribute('aria-valuenow', String(done));
    f.style.width = pct + '%'; if (!done) f.style.display = 'none'; t.appendChild(f); return t;
  }
  function item(title, num, detail, done, of) {
    var li = el('li'), r = el('div', 'row'); r.appendChild(el('h3', '', title)); if (num) r.appendChild(el('span', 'num', num)); li.appendChild(r);
    if (of) li.appendChild(bar(done, of, title)); if (detail) li.appendChild(el('p', 'detail', detail)); return li;
  }
  function task(t) { return item(t.title, t.of ? n(t.n) + ' of ' + n(t.of) : t.state === 'done' ? t.when || '' : '', t.detail, t.n, t.of); }
  function fill(id, title, note, items) {
    var s = $(id); s.textContent = ''; if (!items.length) return;
    s.appendChild(el('h2', '', title)); if (note) s.appendChild(el('p', 'note', note)); var u = el('ul'); items.forEach(function (x) { u.appendChild(x); }); s.appendChild(u);
  }
  function live() {
    var p = $('live'); if (!last) { p.textContent = failed ? 'The status can’t be read right now. Trying again every 30 seconds.' : 'Loading…'; return; }
    var age = Date.now() - Date.parse(last.beat), on = age < 12 * 60000 && !failed; p.textContent = ''; p.appendChild(el('span', 'dot' + (on ? ' on' : '')));
    p.appendChild(document.createTextNode(failed ? 'Can’t reach the site right now. Showing what was read before. Last change ' + ago(Date.now() - Date.parse(last.changed)) + '.'
      : on ? 'Live. Last change ' + ago(Date.now() - Date.parse(last.changed)) + '.' : 'Paused: the computer that does this work is off or idle. Last update ' + ago(age) + '.'));
  }
  function draw() {
    var T = last.tasks, by = function (s) { return T.filter(function (t) { return t.state === s; }); }, now = by('now'), you = by('you'), next = by('next'), later = by('later'), done = by('done');
    var s = $('sum'); s.textContent = ''; s.appendChild(el('p', 'sumline', (now.length + next.length) + ' things left before US bridges count as done: ' + now.length + ' in progress and ' + next.length + ' not started. ' + you.length + (you.length === 1 ? ' needs' : ' need') + ' you.'));
    fill('now', 'In progress', '', now.map(task)); fill('you', 'Needs you', '', you.map(task));
    fill('tests', 'Test on the route server', last.testNote, last.tests.map(function (t) {
      var d = t.done ? n(t.silent) + ' passed without a word so far, ' + n(t.checked) + ' of them explained on the map.' : 'Not started in this round.';
      return item(t.name, n(t.done) + ' of ' + n(t.total), d + ' Last round: ' + n(t.before) + ' without a word.', t.done, t.total);
    }));
    fill('next', 'Still to do', 'In the order they’re planned.', next.map(task)); fill('later', 'Later', 'Not needed before US bridges count as done.', later.map(task));
    var D = $('done'); D.textContent = ''; var d = el('details'); d.open = doneOpen; d.addEventListener('toggle', function () { doneOpen = d.open; }); d.appendChild(el('summary', '', 'Done (' + done.length + ')')); var u = el('ul'); done.forEach(function (t) { u.appendChild(task(t)); }); d.appendChild(u); D.appendChild(d);
  }
  function load() {
    fetch('status.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); }).then(function (j) {
      failed = false; last = j; var x = JSON.stringify([j.tasks, j.tests, j.testNote]); if (x !== lastText) { lastText = x; draw(); } live();
    }).catch(function () { failed = true; live(); });
  }
  load(); setInterval(function () { if (!document.hidden) load(); }, 30000); setInterval(live, 10000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
