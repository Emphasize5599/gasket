// "Only stop when it's worth filling" (owner, 0.0.632): a per-trip minimum fill so Gasket stops recommending tiny
// top-ups like 0.4 gal. With it on, every stop must arrive with the tank at or below a gauge level, or with at least
// N gallons / N % of it empty, and must buy at least that space (trip.js minFillMax). Settings live on S.trip
// (tripprefs.js: per trip, and in Settings → Trip defaults): minFillOn, minFillMode ('gauge' | 'gal' | 'pct'),
// minFillGauge (0..1), minFillGal, minFillPct. Gas only (the planner gets nothing for an EV).
// 0.0.633 (owner: "it needs to be relatively easy to override"): minFillRulesWin (on unless false) = "Let my other fill
// rules override this": the stop that "Fill up near the end" / "Extra to drive around there" asks for may be below the
// minimum fill (trip.js minFillRulesWin; the stop says why). Off: those rules give way and the Warnings say which.
(function (root) {
  'use strict';
  var GAUGES = [[0.125, '1/8'], [0.25, '1/4'], [0.375, '3/8'], [0.5, '1/2'], [0.625, '5/8'], [0.75, '3/4']];
  var DEF = { mode: 'gauge', gauge: 0.25, gal: 10, pct: 50 };
  var TITLE = 'Only stop when it\u2019s worth filling?';
  var WARN = 'This can severely limit your savings: Gasket can\u2019t top up a little at a cheap station to reach an even cheaper one. ' +
    'Some stops may look strange, but Gasket considers every possible combination of stations and picks the most efficient stops that follow your rule.';

  function mode(t) { var m = t && t.minFillMode; return m === 'gal' || m === 'pct' ? m : 'gauge'; }
  function num(v, lo, hi, d) { v = v === '' || v == null ? NaN : +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; }   // out of range: the nearest allowed; not a number: the default
  function gauge(t) { return Math.round(num(t && t.minFillGauge, 1 / 16, 15 / 16, DEF.gauge) * 16) / 16; }   // sixteenths, like the dash gauge
  function gal(t) { return num(t && t.minFillGal, 0.5, 200, DEF.gal); }
  function pct(t) { return num(t && t.minFillPct, 1, 95, DEF.pct); }
  function on(t) { return !!(t && t.minFillOn === true); }
  function rulesWin(t) { return !(t && t.minFillRulesWin === false); }
  function value(t) { var m = mode(t); return m === 'gal' ? gal(t) : m === 'pct' ? pct(t) : gauge(t); }
  function gaugeText(g) { for (var i = 0; i < GAUGES.length; i++) if (Math.abs(GAUGES[i][0] - g) < 1e-6) return GAUGES[i][1]; return Math.round(g * 16) + '/16'; }
  var MODES = [['gauge', 'Gauge'], ['gal', 'Gallons'], ['pct', 'Percent']];
  function gaugeRead(g) { return 'Stop when the gauge reads ' + gaugeText(g) + ' or lower'; }
  /** The dash gauge (fuelgauge.js), needle on the level; a select of eighths where it isn't loaded. */
  function gaugeHtml(p, g, esc) {
    var FG = root.FuelGauge;
    if (FG && FG.svg) return '<div class="fg-wrap mf-dial" id="' + p + 'Dial">' + FG.svg(Math.round(g * 16), 'Worth filling at this gauge level or lower: drag the needle', 1, 15) + '</div>' +
      '<div class="mf-read" id="' + p + 'GaugeRead" aria-live="polite">' + esc(gaugeRead(g)) + '</div>';
    return '<label class="nf"><span>At or below</span><select id="' + p + 'Gauge">' + GAUGES.map(function (x) { return '<option value="' + x[0] + '"' + (Math.abs(x[0] - g) < 1e-6 ? ' selected' : '') + '>' + esc(x[1]) + '</option>'; }).join('') + '</select></label>';
  }
  /** The planner's option (trip.js o.minFill), or {} when off. */
  function opts(t) { return on(t) ? { minFill: { mode: mode(t), value: value(t), rulesWin: rulesWin(t) } } : {}; }
  /** What a rule stop is for (trip.js stop.minFillRule {kind 'fill' | 'extra', end}), with the destination's name. */
  function asked(rule, name) {
    var at = rule.end ? 'near the end' : name ? 'before ' + name : 'before your next destination';
    return rule.kind === 'fill' ? 'fill up ' + at : 'extra miles to drive around ' + (rule.end ? 'at the end' : name || 'your next destination');
  }
  /** The note on a stop below the minimum fill because a rule asked for it. */
  function stopNote(rule, name) { return 'Below your minimum fill: you asked to ' + (rule.kind === 'fill' ? '' : 'have ') + asked(rule, name) + '.'; }
  /** Warnings when rules don't override (plan.rulesYielded): names(rule) gives the destination's name. */
  function yieldNote(rules, names) {
    var seen = {}, list = [];
    (rules || []).forEach(function (r) { var s = asked(r, names ? names(r) : ''); if (!seen[s]) { seen[s] = 1; list.push(s); } });
    if (!list.length) return '';
    return 'Your minimum fill kept Gasket from planning the stop you asked for (' + list.join('; ') + '). Turn on “Let my other fill rules override this” in Parameters to plan it.';
  }
  /** The rule in words, e.g. "the tank is at 1/4 or below". */
  function describe(t) {
    var m = mode(t);
    if (m === 'gal') return 'at least ' + gal(t) + ' gal of the tank is empty';
    if (m === 'pct') return 'at least ' + pct(t) + '% of the tank is empty';
    return 'the tank is at ' + gaugeText(gauge(t)) + ' or below';
  }

  /** The switch and its threshold, for a trip's Parameters and Settings → Trip defaults (ids get `prefix`). */
  function html(t, esc, prefix) {
    var p = prefix || 'mf', m = mode(t), o = on(t);
    return '<div class="field mf-field"><div class="lbl">Only stop when it\u2019s worth filling' +
      '<small>No small top-ups: every stop waits until the tank is low enough and fills at least that much.</small></div>' +
      '<label class="switch"><input type="checkbox" id="' + p + 'On"' + (o ? ' checked' : '') + '><span></span></label></div>' +
      '<div class="mf-rule' + (o ? '' : ' hidden') + '" id="' + p + 'Rule">' +
      '<div class="seg2 mf-modes" id="' + p + 'Mode" role="group" aria-label="Worth filling by">' + MODES.map(function (x) { return '<button type="button" data-mf="' + x[0] + '"' + (x[0] === m ? ' class="on"' : '') + '>' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="mf-box' + (m === 'gauge' ? '' : ' hidden') + '" id="' + p + 'GaugeBox">' + gaugeHtml(p, gauge(t), esc) + '</div>' +
      '<label class="nf' + (m === 'gal' ? '' : ' hidden') + '" id="' + p + 'GalBox"><span>Empty, at least (gal)</span><input type="number" id="' + p + 'Gal" min="0.5" max="200" step="0.5" inputmode="decimal" value="' + gal(t) + '"></label>' +
      '<label class="nf' + (m === 'pct' ? '' : ' hidden') + '" id="' + p + 'PctBox"><span>Empty, at least (%)</span><input type="number" id="' + p + 'Pct" min="1" max="95" step="1" inputmode="decimal" value="' + pct(t) + '"></label>' +
      '<div class="field mf-over"><div class="lbl">Let my other fill rules override this' +
      '<small>“Fill up near the end” and “Extra to drive around there” still get their stop, even below your minimum fill.</small></div>' +
      '<label class="switch"><input type="checkbox" id="' + p + 'Over"' + (rulesWin(t) ? ' checked' : '') + '><span></span></label></div>' +
      '</div>';
  }
  /** Wires html(): writes t.minFill* and calls changed(). Turning it on asks ask(TITLE, WARN) first (a Promise of
   *  true / false); no answer, or false, leaves it off. */
  function bind(host, t, changed, prefix, ask) {
    var p = prefix || 'mf', q = function (id) { return host.querySelector('#' + p + id); }, sw = q('On'), rule = q('Rule'), md = q('Mode');
    if (!sw || !rule || !md) return;
    var show = function () {
      rule.classList.toggle('hidden', !sw.checked);
      var cur = mode(t);
      Array.prototype.forEach.call(md.querySelectorAll('[data-mf]'), function (b) { b.classList.toggle('on', b.dataset.mf === cur); });
      ['gauge', 'gal', 'pct'].forEach(function (m) { var b = q(m === 'gauge' ? 'GaugeBox' : m === 'gal' ? 'GalBox' : 'PctBox'); if (b) b.classList.toggle('hidden', cur !== m); });
    };
    sw.onchange = function () {
      if (!sw.checked) { t.minFillOn = false; show(); changed(); return; }
      sw.checked = false;   // not on until the warning is accepted
      Promise.resolve(ask ? ask(TITLE, WARN) : true).then(function (yes) {
        if (!yes) return;
        sw.checked = true; t.minFillOn = true; if (!t.minFillMode) t.minFillMode = mode(t); show(); changed();
      });
    };
    md.onclick = function (e) { var b = e.target.closest('[data-mf]'); if (!b || b.dataset.mf === mode(t)) return; t.minFillMode = b.dataset.mf; show(); changed(); };
    var g = q('Gauge'), n = q('Gal'), c = q('Pct'), d = q('Dial'), rd = q('GaugeRead');
    if (g) g.onchange = function () { t.minFillGauge = gauge({ minFillGauge: g.value }); changed(); };
    if (d && root.FuelGauge && root.FuelGauge.dial) root.FuelGauge.dial(d.querySelector('svg'), function () { return Math.round(gauge(t) * 16); },
      function (n16) { t.minFillGauge = n16 / 16; if (rd) rd.textContent = gaugeRead(t.minFillGauge); changed(); }, 1, 15);
    if (n) n.onchange = function () { t.minFillGal = Math.round(gal({ minFillGal: n.value }) * 10) / 10; n.value = t.minFillGal; changed(); };
    if (c) c.onchange = function () { t.minFillPct = Math.round(pct({ minFillPct: c.value })); c.value = t.minFillPct; changed(); };
    var ov = q('Over'); if (ov) ov.onchange = function () { t.minFillRulesWin = ov.checked; changed(); };
    show();
  }
  var api = { GAUGES: GAUGES, DEF: DEF, TITLE: TITLE, WARN: WARN, on: on, rulesWin: rulesWin, mode: mode, value: value, opts: opts, stopNote: stopNote, yieldNote: yieldNote, describe: describe, html: html, bind: bind };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MinFill = api;
})(typeof window !== 'undefined' ? window : globalThis);
