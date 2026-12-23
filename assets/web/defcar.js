/* DEF settings in the car's diesel details (Garage → Edit → Details), stored in car.def; the calculation is def.js.
 * One hook in garage.js infoPanel: `if (window.DefCar) h += DefCar.html(c);` (docs/DEF.md). The fields are handled here by
 * delegation, so a redraw of the editor needs nothing more. Changes are saved without 'garagechange': DEF doesn't change
 * the route, the stops or the fuel, so it must not throw away a finished plan. Fires 'defchange' instead. */
(function (root) {
  'use strict';
  var FIRST_YEAR = 2009;   // the first model year sold in the US with DEF (docs/DEF.md); older diesels aren't asked
  function applies(c) { return !!c && c.power === 'diesel' && !(+c.year > 0 && +c.year < FIRST_YEAR); }
  function num(id, label, unit, v, o) {
    return '<label class="nf"><span>' + label + ' <small class="keep">' + unit + '</small></span><input type="number" inputmode="decimal" step="' + o.step + '" min="' + o.l[0] + '" max="' + o.l[1] + '" data-def="' + id + '" value="' +
      root.__app.esc(v == null ? '' : v) + '"' + (o.ph ? ' placeholder="' + o.ph + '"' : '') + '></label>';
  }
  function inner(c) {
    var A = root.__app, D = root.Def, s = c.def || {}, L = D.LIMITS, mpg = s.useMode === 'mpg';
    var h = '<div class="sub-h">DEF (diesel exhaust fluid)</div><label class="nf wide"><span>Does it use DEF?' + A.qBtn('Most US diesels since about 2010 do: look for a blue cap next to the fuel cap, or a DEF gauge. Some smaller diesels never did.') +
      '</span><select data-def="uses"><option value="">Not answered</option><option value="yes"' + (s.uses === true ? ' selected' : '') + '>Yes</option><option value="no"' + (s.uses === false ? ' selected' : '') + '>No</option></select></label>';
    if (s.uses !== true) return h;
    h += '<label class="nf wide"><span>How do you know your DEF use?' + A.qBtn(A.esc(D.HINT.text) + ' To measure yours, fill the DEF tank, drive, fill it again, and compare with the diesel you bought in between.') + '</span><select data-def="useMode"><option value="pct">Gallons per 100 gallons of diesel</option><option value="mpg"' + (mpg ? ' selected' : '') + '>Miles per gallon of DEF</option></select></label><div class="grid2">' +
      (mpg ? num('useMpg', 'DEF use', 'miles per gallon of DEF, not towing', s.useMpg, { l: L.useMpg, step: 1 }) : num('usePct', 'DEF use', 'gallons per 100 gallons of diesel', s.usePct, { l: L.usePct, step: 0.1 })) +
      num('tankGal', 'DEF tank', 'gallons', s.tankGal, { l: L.tankGal, step: 0.1 }) +
      num('levelPct', 'In the tank now', '% full', s.levelPct, { l: L.levelPct, step: 1 }) +
      num('lowPct', 'Refill before', '% left', s.lowPct, { l: L.lowPct, step: 1, ph: String(D.LOW_PCT) }) + '</div>';
    if (!mpg && D.valid('usePct', s.usePct) == null) h += '<p class="lead small keep">' + A.esc(D.HINT.text) + '</p>';
    var need = D.missing(s, 1);
    h += '<p class="lead small keep" data-def-need' + (need.length ? '' : ' hidden') + '>Trips leave DEF out until these are filled in.</p>';
    return h;
  }
  /** The card for a diesel, or '' for everything else. */
  function html(c) { return applies(c) && root.Def && root.__app ? '<div class="def-car" data-def-car="' + root.__app.esc(c.id) + '">' + inner(c) + '</div>' : ''; }
  function change(e) {
    var el = e.target, k = el && el.dataset && el.dataset.def, box = k && el.closest('[data-def-car]'); if (!box) return;
    var A = root.__app, c = A.S.cars.filter(function (x) { return x.id === box.dataset.defCar; })[0]; if (!c) return;
    var s = Object.assign({}, c.def), redraw = k === 'uses' || k === 'useMode';
    if (k === 'uses') { if (el.value) s.uses = el.value === 'yes'; else delete s.uses; }
    else if (k === 'useMode') s.useMode = el.value;
    else {
      var v = root.Def.valid(k, el.value), empty = String(el.value).trim() === '' && !(el.validity && el.validity.badInput);
      if (v == null && !empty) { el.value = s[k] == null ? '' : s[k]; return; }   // out of range: back to what was there
      if (empty) delete s[k]; else s[k] = v;
      if (k === 'levelPct') { if (empty) delete s.levelAt; else s.levelAt = Date.now(); }
    }
    c.def = s; A.save();
    if (redraw) box.innerHTML = inner(c); else { var n = box.querySelector('[data-def-need]'); if (n) n.hidden = !root.Def.missing(s, 1).length; }
    try { root.dispatchEvent(new CustomEvent('defchange', { detail: { car: c.id } })); } catch (x) { }
  }
  if (root.document) root.document.addEventListener('change', change);
  root.DefCar = { applies: applies, html: html, FIRST_YEAR: FIRST_YEAR };
})(window);
