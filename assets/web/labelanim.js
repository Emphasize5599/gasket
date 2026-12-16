/* 0.0.594: the main map's price bubbles move like things, not like text (Libre build and any map without Google's
 * native map; on the Google build Google's markers do the same natively, GoogleMapHost). A bubble pops out of its
 * dot when it appears, shrinks back into it when it goes, glides when it moves to another side of its dot, and sways
 * a little afterwards, always rotating about the dot.
 * Leaflet places a tooltip with an inline translate; these animations are added on top of it (Web Animations
 * composite 'add'), so a map move during one still carries the bubble along. transform-origin is the dot, in the
 * bubble's own box. Off with reduced motion (Android: Remove animations), on html.gmap-on (Google's map draws the
 * bubbles; the page's own copies are pictured from their layout and must stay still), or without composite support. */
(function (root) {
  'use strict';
  var POP_MS = 240, SHRINK_MS = 180, SLIDE_MS = 280, SWAY_MS = 420, SWAY_DEG = 2.5, SWAY_DECAY = 120, SWAY_PERIOD = 340, STAGGER = 14, STAGGER_MAX = 240;
  var ok = null, batchAt = 0, batchN = 0;

  function supported() {
    if (ok !== null) return ok;
    ok = false;
    try {
      var d = root.document, el = d && d.body;
      if (el && typeof el.animate === 'function') {
        var a = el.animate([{ transform: 'none' }, { transform: 'none' }], { duration: 1, composite: 'add' });
        ok = !!(a.effect && a.effect.composite === 'add');
        a.cancel();
      }
    } catch (e) { ok = false; }
    return ok;
  }
  function on() {
    var d = root.document;
    if (!d || d.documentElement.classList.contains('gmap-on')) return false;
    if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return supported();
  }
  /** The bubble's center from its dot, from Leaflet's layout (not the animated look), and the dot in its own box.
   *  Leaflet's side tooltips sit a CSS margin away from their position; transform-origin counts from the box. */
  function geo(map, tip, el) {
    var pos = root.L.DomUtil.getPosition(el) || { x: 0, y: 0 }, a = map.latLngToLayerPoint(tip.getLatLng());
    var cs = root.getComputedStyle(el), x = pos.x + (parseFloat(cs.marginLeft) || 0), y = pos.y + (parseFloat(cs.marginTop) || 0);
    var w = el.offsetWidth, h = el.offsetHeight;
    return { cx: x + w / 2 - a.x, cy: y + h / 2 - a.y, ox: a.x - x, oy: a.y - y };
  }
  function stop(el) {
    el._gkAnim = (el._gkAnim || 0) + 1;
    (el._gkRuns || []).forEach(function (a) { try { a.cancel(); } catch (e) { } });
    el._gkRuns = [];
  }
  function run(el, frames, opt) {
    opt.composite = 'add';
    var a = el.animate(frames, opt);
    (el._gkRuns = el._gkRuns || []).push(a);
    return a;
  }
  function delay() {
    var now = Date.now();
    if (now - batchAt > 60) batchN = 0;
    batchAt = now;
    return Math.min(STAGGER_MAX, STAGGER * batchN++);
  }
  function sway(el, after) {
    var k = [], n = 14;
    for (var i = 0; i <= n; i++) {
      var t = SWAY_MS * i / n, deg = i === n ? 0 : SWAY_DEG * Math.exp(-t / SWAY_DECAY) * Math.sin(2 * Math.PI * t / SWAY_PERIOD);
      k.push({ transform: 'rotate(' + deg.toFixed(2) + 'deg)' });
    }
    run(el, k, { duration: SWAY_MS, delay: after, easing: 'linear' });
  }
  function origin(el, g) { el.style.transformOrigin = g.ox.toFixed(1) + 'px ' + g.oy.toFixed(1) + 'px'; }

  /** Before Labels.place moves or hides a bubble. */
  function before(map, tip, el) {
    var shown = !!tip._gkPlaced && el.style.visibility !== 'hidden' && !el._gkHiding;
    return { shown: shown, g: shown ? geo(map, tip, el) : null };
  }
  /** After it placed a bubble (shown). */
  function after(map, tip, el, prev) {
    tip._gkPlaced = true;
    if (el._gkHiding) { el._gkHiding = false; prev = { shown: false }; }
    var g = geo(map, tip, el);
    if (!prev || !prev.shown) {
      stop(el); origin(el, g);
      var d = delay();
      run(el, [{ transform: 'scale(0.05)' }, { transform: 'scale(1.08)', offset: 0.7 }, { transform: 'scale(1)' }],
        { duration: POP_MS, delay: d, easing: 'ease-out', fill: 'backwards' });
      sway(el, d + POP_MS);
      return 'pop';
    }
    var dx = prev.g.cx - g.cx, dy = prev.g.cy - g.cy;
    if (Math.hypot(dx, dy) <= 4) return '';
    stop(el); origin(el, g);
    run(el, [{ transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)' }, { transform: 'translate(0px,0px)' }],
      { duration: SLIDE_MS, easing: 'cubic-bezier(.2,.8,.2,1)' });
    sway(el, SLIDE_MS);
    return 'slide';
  }
  /** Shrink into the dot, then done() (hide or remove it). A bubble placed again meanwhile cancels the rest. */
  function hide(map, tip, el, done) {
    if (!on() || !tip._gkPlaced || el.style.visibility === 'hidden' || el._gkHiding || !el.isConnected) { done(); return; }
    var g = geo(map, tip, el);
    stop(el); origin(el, g);
    el._gkHiding = true;
    var token = el._gkAnim;
    var a = run(el, [{ transform: 'scale(1)' }, { transform: 'scale(0.05)' }], { duration: SHRINK_MS, easing: 'ease-in', fill: 'forwards' });
    // also on a timer: a page that draws no frames (in the background) still hides it on time
    var end = function () {
      if (el._gkAnim !== token) return;
      el._gkHiding = false;
      done();
      stop(el);
    };
    a.onfinish = end;
    setTimeout(end, SHRINK_MS + 60);
  }
  root.LabelAnim = { on: on, before: before, after: after, hide: hide, _geo: geo,
    POP_MS: POP_MS, SHRINK_MS: SHRINK_MS, SLIDE_MS: SLIDE_MS, SWAY_MS: SWAY_MS };
})(typeof window !== 'undefined' ? window : this);
