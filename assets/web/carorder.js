/* Car order: the garage's order is the order of S.cars (every list of cars reads that array: the Garage, the trip's
 * Garage step, Compare, its batch list, the template summary). Reordering rewrites the array in place, so an existing
 * garage keeps its order on upgrade and nothing else (the selected car, a trip's car) changes.
 * CarOrder.move / apply / ids are pure (tests/carorder.test.js); CarOrder.open draws the "Car order" page. */
(function (root) {
  'use strict';
  function ids(cars) { return (cars || []).map(function (c) { return c && c.id; }).filter(function (id) { return id != null; }); }
  // a copy of list with the item at from moved to to (both clamped)
  function move(list, from, to) {
    var a = (list || []).slice(), n = a.length;
    if (!n) return a;
    from = Math.max(0, Math.min(n - 1, from | 0)); to = Math.max(0, Math.min(n - 1, to | 0));
    if (from === to) return a;
    var x = a.splice(from, 1)[0]; a.splice(to, 0, x); return a;
  }
  // cars in the order of order (ids); cars it doesn't name keep their place after the named ones; unknown ids are ignored
  function apply(cars, order) {
    var list = (cars || []).slice(), seen = {}, out = [];
    (order || []).forEach(function (id) {
      if (seen[id]) return;
      var c = list.filter(function (x) { return x && x.id === id; })[0];
      if (c) { seen[id] = true; out.push(c); }
    });
    list.forEach(function (c) { if (c && !seen[c.id]) out.push(c); });
    return out;
  }
  function same(a, b) { return ids(a).join('\u0001') === ids(b).join('\u0001'); }

  var GRIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-6 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>';
  var UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z"/></svg>';
  var DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z"/></svg>';

  /* opts: {cars, name(c), sub(c), onDone(ids)}. Done saves (onDone with the new ids), Cancel / Back leave the order alone.
   * Returns {close}. */
  function open(opts) {
    var A = root.__app, esc = A.esc, order = ids(opts.cars), byId = {};
    (opts.cars || []).forEach(function (c) { byId[c.id] = c; });
    var body = null, pg = null, closePage = null, drag = null, live = null;
    function draw(focusId, focusSel) {
      var n = order.length;
      body.innerHTML = '<p class="lead small keep">Drag a car by its handle, or use the arrows. This order is used everywhere Gasket lists your cars.</p>' +
        '<ol class="co-list" id="coList">' + order.map(function (id, i) {
          var c = byId[id], nm = opts.name(c), sb = opts.sub ? opts.sub(c) : '';
          return '<li class="co-row" data-co="' + esc(id) + '">' +
            '<span class="co-grip" data-co-grip aria-hidden="true">' + GRIP + '</span>' +
            '<span class="co-name"><b>' + esc(nm) + '</b>' + (sb ? '<small>' + esc(sb) + '</small>' : '') + '</span>' +
            '<button type="button" class="btn tonal sm co-mv" data-co-up aria-label="Move ' + esc(nm) + ' up"' + (i ? '' : ' disabled') + '>' + UP + '</button>' +
            '<button type="button" class="btn tonal sm co-mv" data-co-down aria-label="Move ' + esc(nm) + ' down"' + (i < n - 1 ? '' : ' disabled') + '>' + DOWN + '</button></li>';
        }).join('') + '</ol><p class="co-live" id="coLive" role="status" aria-live="polite"></p>';
      live = body.querySelector('#coLive');
      body.querySelectorAll('.co-row').forEach(function (row) {
        var id = row.dataset.co;
        row.querySelector('[data-co-up]').onclick = function () { step(id, -1, '[data-co-up]'); };
        row.querySelector('[data-co-down]').onclick = function () { step(id, 1, '[data-co-down]'); };
        row.querySelector('[data-co-grip]').addEventListener('pointerdown', function (e) { grab(e, row); });
      });
      if (focusId) {
        var r = body.querySelector('.co-row[data-co="' + cssId(focusId) + '"]'), b = r && r.querySelector(focusSel);
        if (b && b.disabled) b = r.querySelector(focusSel === '[data-co-up]' ? '[data-co-down]' : '[data-co-up]');
        if (b) b.focus();
      }
      pg.dataset.order = order.join(',');
    }
    function cssId(id) { return String(id).replace(/["\\]/g, '\\$&'); }
    function say(id) { if (live) live.textContent = opts.name(byId[id]) + ': position ' + (order.indexOf(id) + 1) + ' of ' + order.length; }
    function step(id, d, sel) { var i = order.indexOf(id); if (i < 0) return; order = move(order, i, i + d); draw(id, sel); say(id); }
    // drag: the row follows the finger; the others shift as it passes their middles; release puts it there
    function grab(e, row) {
      if (drag || e.button > 0) return;
      e.preventDefault();
      var list = body.querySelector('#coList'), rows = Array.prototype.slice.call(list.children), r0 = row.getBoundingClientRect();
      drag = { id: row.dataset.co, row: row, pid: e.pointerId, y0: e.clientY, from: rows.indexOf(row), to: rows.indexOf(row), h: r0.height + gap(rows),
        mids: rows.map(function (x) { var b = x.getBoundingClientRect(); return b.top + b.height / 2; }), rows: rows };
      row.classList.add('dragging'); list.classList.add('co-dragging');
      try { row.querySelector('[data-co-grip]').setPointerCapture(e.pointerId); } catch (x) { }
      document.addEventListener('pointermove', moveDrag); document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', cancelDrag);
    }
    function gap(rows) { if (rows.length < 2) return 0; return rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().bottom; }
    function moveDrag(e) {
      if (!drag || e.pointerId !== drag.pid) return;
      e.preventDefault();
      var dy = e.clientY - drag.y0, y = drag.mids[drag.from] + dy, to = drag.from, j;
      for (j = drag.from + 1; j < drag.mids.length; j++) if (y > drag.mids[j]) to = j;
      for (j = drag.from - 1; j >= 0; j--) if (y < drag.mids[j]) to = j;
      drag.to = to;
      drag.row.style.transform = 'translateY(' + dy + 'px)';
      drag.rows.forEach(function (x, j) {
        if (x === drag.row) return;
        var s = (j > drag.from && j <= to) ? -drag.h : (j < drag.from && j >= to) ? drag.h : 0;
        x.style.transform = s ? 'translateY(' + s + 'px)' : '';
      });
    }
    function stopListening() { document.removeEventListener('pointermove', moveDrag); document.removeEventListener('pointerup', endDrag); document.removeEventListener('pointercancel', cancelDrag); }
    function endDrag(e) { if (!drag || e.pointerId !== drag.pid) return; var d = drag; drag = null; stopListening(); order = move(order, d.from, d.to); draw(); if (d.from !== d.to) say(d.id); }
    function cancelDrag(e) { if (!drag || e.pointerId !== drag.pid) return; drag = null; stopListening(); draw(); }
    closePage = A.subPage('Car order', '', function (b) {
      body = b; pg = b.closest('.sub-page'); pg.classList.add('car-order');
      var nav = document.createElement('div'); nav.className = 'tp-nav sub-nav';
      nav.innerHTML = '<button type="button" class="btn tonal" id="coCancel">Cancel</button><button type="button" class="btn primary" id="coDone">Done</button>';
      pg.appendChild(nav);
      return function () { if (drag) { drag = null; stopListening(); } };
    });
    draw();
    function finish(save) { var o = order.slice(); closePage(true); if (save && opts.onDone) opts.onDone(o); else if (!save && opts.onCancel) opts.onCancel(); }
    pg.querySelector('#coDone').onclick = function () { finish(true); };
    pg.querySelector('#coCancel').onclick = function () { finish(false); };
    return { close: function () { finish(false); } };
  }
  root.CarOrder = { ids: ids, move: move, apply: apply, same: same, open: open };
})(typeof window !== 'undefined' ? window : globalThis);
