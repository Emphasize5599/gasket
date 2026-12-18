/* Station chains known for good restrooms (GasBuddy's restroom ratings: Buc-ee's first nationally; QuikTrip, Wawa,
 * Sheetz, Kwik Trip and Maverik top several states) plus the big truck-stop chains. A trip can prefer them: a stop
 * elsewhere costs PENALTY dollars (or PENALTY_MIN minutes when planning for time) in the planner, so one of these
 * wins whenever it's within the max extra time, and the cheapest station is used where none is.
 * Pure parts (chainOf, prefer) also run in Node. */
(function initRestrooms(root) {
  var CHAINS = [
    { k: 'bucees', name: "Buc-ee's", re: /\bbuc-?ee'?s\b/, host: /(^|\.)buc-?ees\.com$/ },
    { k: 'quiktrip', name: 'QuikTrip', re: /\bquik ?trip\b|^qt\b/, host: /(^|\.)quiktrip\.com$/ },
    { k: 'wawa', name: 'Wawa', re: /\bwawa\b/, host: /(^|\.)wawa\.com$/ },
    { k: 'sheetz', name: 'Sheetz', re: /\bsheetz\b/, host: /(^|\.)sheetz\.com$/ },
    { k: 'kwiktrip', name: 'Kwik Trip / Kwik Star', re: /\bkwik ?(trip|star)\b/, host: /(^|\.)kwik(trip|star)\.com$/ },
    { k: 'maverik', name: 'Maverik', re: /\bmaverik\b/, host: /(^|\.)maverik\.com$/ },
    { k: 'loves', name: "Love's Travel Stops", truck: true, re: /^love'?s( #?\d+)?$|\blove'?s (travel|country)\b/, host: /(^|\.)loves\.com$/ },
    { k: 'pilot', name: 'Pilot / Flying J', truck: true, re: /^pilot( #?\d+)?$|\bpilot (travel|flying)\b|\bflying ?j\b/, host: /(^|\.)pilotflyingj\.com$/ },
    { k: 'ta', name: 'TA / Petro', truck: true, re: /^ta\b|\bta (travel|express)\b|\btravel ?cent(er|re)s? of america\b|^petro( #?\d+)?$|\bpetro (stopping|travel)\b/, host: /(^|\.)ta-petro\.com$/ }
  ];
  var PENALTY = 25, PENALTY_MIN = 20;
  // Owner (0.0.625): near where you just left or are about to arrive you've used, or are about to use, a restroom there,
  // so within NEAR_MI of the trip's start or a destination the cheapest station wins (no brand preference).
  var NEAR_MI = 20;
  // Owner (0.0.626): a switch for it (t.restroomNear, on unless false, so 0.0.625 behavior stays) with the miles under it.
  // 0.0.625's "0 turns this off" is read as the switch off.
  /** Whether the cheapest station wins near the start and destinations. */
  function nearOn(t) { return !!t && t.restroomNear !== false && t.restroomNearMi !== 0; }
  /** The miles for the field: t.restroomNearMi when set, else NEAR_MI. */
  function nearField(t) { var v = t && t.restroomNearMi; return +v > 0 ? Math.min(200, +v) : NEAR_MI; }
  /** Miles around a start or destination where brands don't matter (0 = the switch is off). */
  function nearMi(t) { return nearOn(t) ? nearField(t) : 0; }

  /** The chain key for a station's name / website, or '' when it isn't one of CHAINS. */
  function chainOf(name, website) {
    var n = String(name || '').toLowerCase().replace(/[’`]/g, "'").trim();
    for (var i = 0; i < CHAINS.length; i++) if (CHAINS[i].re.test(n)) return CHAINS[i].k;
    var host = String(website || '').toLowerCase().replace(/^[a-z]+:\/\//, '').split('/')[0].replace(/^www\./, '');
    if (host) for (var j = 0; j < CHAINS.length; j++) if (CHAINS[j].host.test(host)) return CHAINS[j].k;
    return '';
  }
  /** Planner options for a trip's settings: {preferChains, preferPenalty, preferMinutes, preferFreeAt, preferFreeMi}, or {}
   *  when off. t.restroomChains holds only the chains you unticked ({key: false}); every chain starts ticked.
   *  ends: route miles of the start and each destination (no rest stops); a stop within nearMi(t) of one has no penalty. */
  function prefer(t, ends) {
    if (!t || !t.restroomPrefer) return {};
    var off = t.restroomChains || {}, on = {}, any = false;
    CHAINS.forEach(function (c) { if (off[c.k] !== false) { on[c.k] = true; any = true; } });
    if (!any) return {};
    var out = { preferChains: on, preferPenalty: PENALTY, preferMinutes: PENALTY_MIN }, mi = nearMi(t);
    if (mi > 0 && ends && ends.length) { out.preferFreeAt = ends.filter(function (d) { return Number.isFinite(d); }); out.preferFreeMi = mi; }
    return out;
  }
  function name(k) { for (var i = 0; i < CHAINS.length; i++) if (CHAINS[i].k === k) return CHAINS[i].name; return ''; }

  /** The switch and chain list, for a trip's Parameters and Settings → Trip defaults (ids get `prefix`). */
  function html(t, esc, prefix) {
    var p = prefix || 'rr', off = (t && t.restroomChains) || {}, on = !!(t && t.restroomPrefer);
    var n = CHAINS.filter(function (c) { return off[c.k] !== false; }).length;
    return '<div class="field rr-field"><div class="lbl">Prefer stations known for good restrooms' +
      '<small>Picks one of these brands when it\'s within your max extra time, otherwise the cheapest station.</small></div>' +
      '<label class="switch"><input type="checkbox" id="' + p + 'Prefer"' + (on ? ' checked' : '') + '><span></span></label></div>' +
      '<details class="rr-chains' + (on ? '' : ' hidden') + '" id="' + p + 'Chains"><summary>Brands <small>' + n + ' of ' + CHAINS.length + ' chosen</small></summary>' +
      '<p class="lead small keep">Restroom reputations come from GasBuddy\'s restroom ratings; truck stops add showers and room to park. Your own experience may differ.</p>' +
      CHAINS.map(function (c) {
        return '<label class="nf chk"><input type="checkbox" data-rr="' + c.k + '"' + (off[c.k] !== false ? ' checked' : '') + '><span>' + esc(c.name) + (c.truck ? ' <small>truck stop</small>' : '') + '</span></label>';
      }).join('') + '</details>' +
      // only with the preference on; the miles only with this switch on
      '<div class="field rr-near-sw' + (on ? '' : ' hidden') + '" id="' + p + 'NearSwBox"><div class="lbl">Use the cheapest station near your start or destination' +
      '<small>You just used a restroom there, or soon will.</small></div>' +
      '<label class="switch"><input type="checkbox" id="' + p + 'NearOn"' + (nearOn(t) ? ' checked' : '') + '><span></span></label></div>' +
      '<label class="nf rr-near' + (on && nearOn(t) ? '' : ' hidden') + '" id="' + p + 'NearBox"><span>Within (miles)</span>' +
      '<input type="number" id="' + p + 'Near" min="1" max="200" step="1" inputmode="decimal" value="' + nearField(t) + '"></label>';
  }
  /** Wires html(): writes t.restroomPrefer / t.restroomChains and calls changed(). At least one brand stays ticked. */
  function bind(host, t, changed, prefix) {
    var p = prefix || 'rr', sw = host.querySelector('#' + p + 'Prefer'), box = host.querySelector('#' + p + 'Chains');
    if (!sw || !box) return;
    var count = function () {
      var n = box.querySelectorAll('input[data-rr]:checked').length, s = box.querySelector('summary small');
      if (s) s.textContent = n + ' of ' + CHAINS.length + ' chosen';
    };
    var near = host.querySelector('#' + p + 'Near'), nearBox = host.querySelector('#' + p + 'NearBox'), nearSw = host.querySelector('#' + p + 'NearOn'), nearSwBox = host.querySelector('#' + p + 'NearSwBox');
    var show = function () { box.classList.toggle('hidden', !sw.checked); if (nearSwBox) nearSwBox.classList.toggle('hidden', !sw.checked); if (nearBox) nearBox.classList.toggle('hidden', !(sw.checked && nearSw && nearSw.checked)); };
    sw.onchange = function () { t.restroomPrefer = sw.checked; show(); changed(); };
    if (nearSw) nearSw.onchange = function () { t.restroomNear = nearSw.checked; if (nearSw.checked && t.restroomNearMi === 0) { t.restroomNearMi = NEAR_MI; if (near) near.value = NEAR_MI; } show(); changed(); };
    if (near) near.onchange = function () { var v = parseFloat(near.value); t.restroomNearMi = Number.isFinite(v) && v > 0 ? Math.min(200, Math.round(v * 10) / 10) : NEAR_MI; near.value = t.restroomNearMi; changed(); };
    Array.prototype.forEach.call(box.querySelectorAll('input[data-rr]'), function (cb) {
      cb.onchange = function () {
        if (!cb.checked && !box.querySelector('input[data-rr]:checked')) { cb.checked = true; return; }
        var off = Object.assign({}, t.restroomChains || {});
        if (cb.checked) delete off[cb.dataset.rr]; else off[cb.dataset.rr] = false;
        t.restroomChains = off; count(); changed();
      };
    });
  }
  var api = { CHAINS: CHAINS, PENALTY: PENALTY, PENALTY_MIN: PENALTY_MIN, NEAR_MI: NEAR_MI, nearMi: nearMi, nearOn: nearOn, nearField: nearField, chainOf: chainOf, prefer: prefer, name: name, html: html, bind: bind };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Restrooms = api;
})(typeof window !== 'undefined' ? window : globalThis);
