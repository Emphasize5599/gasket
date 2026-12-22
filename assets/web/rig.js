/* The size of the whole rig (towing vehicle and the trailers hooked to it), for truck routes. Pure; also runs in Node.
 *
 *   Rig.of(car, hookedTrailers) -> {heightIn, widthIn, lengthFt, weightLb, hazmat, propane, missing: [...], estimated: [...]}
 *
 * hookedTrailers left out = the ones hooked up in tow mode. null always means unknown: nothing is guessed, and the 12 x 6 ft a
 * new trailer is drawn at is never reported. missing: 'height' (a trailer's isn't entered), 'vehicleHeight' (whether the
 * towing vehicle is taller isn't answered; heightIn is null until it is), 'width', 'length', 'weight', 'hazmat', 'propane'.
 * estimated: 'width' when it comes from the trailer's body, which leaves out tires and the towing vehicle.
 *
 * Stored with the car's tires, beside the trailers, so they are saved, exported and imported together:
 *   trailer.heightIn (ground to the highest point), trailer.weightLb (loaded)
 *   tires.vehicleHeightIn (the towing vehicle's own height)
 *   tires.rigs[key(trailers)] = {lengthFt, weightLb, widthIn, vehicleUnderIn, hazmat, propane}: the combination as measured or
 *   weighed; another set of trailers has its own. vehicleUnderIn = "the towing vehicle is no taller than this". */
(function (root) {
  'use strict';
  // What a field accepts. Oversize loads are out of scope; anything outside is treated as not entered.
  var LIMITS = { heightIn: [12, 192], widthIn: [36, 144], lengthFt: [8, 200], weightLb: [100, 200000] };
  var FULL_WIDTH = 102;   // in; the widest an ordinary US rig may be, so nothing else on it is wider than a body this wide
  function valid(field, v) { var l = LIMITS[field]; v = typeof v === 'number' ? v : NaN; return v >= l[0] && v <= l[1] ? v : null; }
  function hooked(car) { var t = car && car.tires; return t && t.towMode ? (t.trailers || []).filter(function (x) { return x && x.hooked; }) : []; }
  /** Which combination: the trailers' ids, in any order. */
  function key(trailers) { return (trailers || []).map(function (x) { return x.id; }).sort().join('+'); }
  function combo(car, trailers) { var r = car && car.tires && car.tires.rigs; return r && Object.prototype.hasOwnProperty.call(r, key(trailers)) && r[key(trailers)] || {}; }
  /** Set one answer about a combination; null or undefined takes it out. */
  function setCombo(car, trailers, field, v) {
    var t = car.tires = car.tires || {}, k = key(trailers), r = Object.assign({}, combo(car, trailers));
    if (v == null) delete r[field]; else r[field] = v;
    t.rigs = t.rigs || {}; if (Object.keys(r).length) t.rigs[k] = r; else delete t.rigs[k];
    if (!Object.keys(t.rigs).length) delete t.rigs;
  }
  /** A deleted trailer takes the combinations it was part of with it. */
  function forget(tires, id) {
    if (!tires || !tires.rigs) return;
    Object.keys(tires.rigs).forEach(function (k) { if (k.split('+').indexOf(id) >= 0) delete tires.rigs[k]; });
    if (!Object.keys(tires.rigs).length) delete tires.rigs;
  }
  function sum(list) { return list.reduce(function (n, x) { return n + (x || 0); }, 0); }
  function of(car, trailers) {
    trailers = trailers || hooked(car);
    var t = car && car.tires || {}, c = combo(car, trailers), out = { heightIn: null, widthIn: null, lengthFt: null, weightLb: null, hazmat: null, propane: null, missing: [], estimated: [] };
    // height: the tallest part, once every part is known
    var tall = trailers.map(function (x) { return valid('heightIn', x.heightIn); }), top = Math.max.apply(null, tall.concat(0)), own = valid('heightIn', t.vehicleHeightIn), under = valid('heightIn', c.vehicleUnderIn);
    var trailersKnown = tall.every(function (h) { return h != null; }), vehicleKnown = own != null || trailers.length > 0 && under != null && trailersKnown && top >= under;
    if (!trailersKnown) out.missing.push('height');
    if (!vehicleKnown) out.missing.push('vehicleHeight');
    if (trailersKnown && vehicleKnown) out.heightIn = Math.max(top, own || 0);
    // width: what you measured, or a full-width body (nothing else on an ordinary rig is wider)
    var body = trailers.map(function (x) { var g = x.geometry || {}, l = +g.leftFt, r = g.symmetric !== false ? l : +g.rightFt; return l > 0 && r > 0 ? Math.round((l + r) * 12) : 0; }), wide = Math.max.apply(null, body.concat(0));
    out.widthIn = valid('widthIn', c.widthIn);
    if (out.widthIn != null && out.widthIn < wide && wide >= FULL_WIDTH) out.widthIn = null;   // narrower than its own body: one of them is wrong
    if (out.widthIn == null && c.widthIn == null && wide >= FULL_WIDTH && valid('widthIn', wide) != null) { out.widthIn = wide; out.estimated.push('width'); }
    if (out.widthIn == null) out.missing.push('width');
    // length and weight: the whole combination, never less than the trailers alone
    var len = valid('lengthFt', c.lengthFt), weight = valid('weightLb', c.weightLb);
    out.lengthFt = len != null && len > sum(trailers.map(function (x) { return x.geometry && +x.geometry.lengthFt > 0 ? +x.geometry.lengthFt : 0; })) ? len : null;
    out.weightLb = weight != null && weight > sum(trailers.map(function (x) { return valid('weightLb', x.weightLb); })) ? weight : null;
    if (out.lengthFt == null) out.missing.push('length');
    if (out.weightLb == null) out.missing.push('weight');
    ['hazmat', 'propane'].forEach(function (k) { if (typeof c[k] === 'boolean') out[k] = c[k]; else out.missing.push(k); });
    return out;
  }
  /** 162 -> "13 ft 6 in" */
  function feet(inches) { return inches > 0 ? Math.floor(inches / 12) + ' ft ' + (inches % 12) + ' in' : ''; }
  /** Typed feet and inches -> {in} (a part inch counts as a whole one: never shorter than it is), {empty} or {error}. */
  function parse(ft, inch) {
    ft = String(ft == null ? '' : ft).trim(); inch = String(inch == null ? '' : inch).trim();
    if (!ft && !inch) return { empty: true };
    if (!/^\d+$/.test(ft)) return { error: ft ? 'Enter whole feet, then the inches.' : 'Enter the feet too.' };
    if (!inch) return { error: 'Add the inches (0 if there are none).' };
    if (!/^\d+(\.\d+)?$/.test(inch) || +inch >= 12) return { error: 'Inches go from 0 to 11.' };
    var v = Math.ceil(+ft * 12 + +inch);
    return valid('heightIn', v) == null ? { error: 'Enter a height between ' + feet(LIMITS.heightIn[0]) + ' and ' + feet(LIMITS.heightIn[1]) + '.' } : { 'in': v };
  }
  var api = { of: of, hooked: hooked, key: key, combo: combo, setCombo: setCombo, forget: forget, valid: valid, feet: feet, parse: parse, LIMITS: LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Rig = api;
})(typeof window === 'undefined' ? globalThis : window);
