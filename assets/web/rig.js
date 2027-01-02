/* The size of the whole rig (towing vehicle and the trailers hooked to it), for truck routes. Pure; also runs in Node.
 *
 *   Rig.of(car, hookedTrailers) -> {heightIn, widthIn, lengthFt, weightLb, hazmat, propane, missing: [...], estimated: [...], semi, towing, truck, axles, trailerAxles: [...], axlesSure, trailerFt, kpraFt, wheelbaseIn}
 *
 * hookedTrailers left out = the ones hooked up in tow mode. null always means unknown: nothing is guessed, and the 12 x 6 ft a
 * new trailer is drawn at is never reported. missing: 'height' (a trailer's isn't entered), 'vehicleHeight' (whether the
 * towing vehicle is taller isn't answered; heightIn is null until it is), 'width', 'length', 'weight', 'hazmat', 'propane'.
 * estimated: 'width' when it comes from the trailer's body, which leaves out tires and the towing vehicle.
 *
 * Stored with the car's tires, beside the trailers, so they are saved, exported and imported together:
 *   trailer.heightIn (ground to the highest point), trailer.weightLb (loaded), trailer.shape (SHAPES)
 *   tires.vehicleHeightIn (the vehicle's own height), tires.vehicleEmptyLb (its weight with no trailer and no load)
 *   trailer.kingpinFt: kingpin (or hitch) to the center of the trailer's last axle, as California measures it; tires.wheelbaseIn: the vehicle's front axle to the
 *   center of its rear axles. Both optional and never filled in or assumed: left out of Rig.of when not entered (docs/TURNING_ROOM.md)
 *   tires.rigs[''] is the vehicle on its own: a motorhome, box truck or tractor without a trailer
 *   car.largeVehicle: 'motorhome', 'straight' or 'semi'; 'no' = not one, whatever the VIN says
 *   tires.rigs[key(trailers)] = {lengthFt, weightLb, widthIn, vehicleUnderIn, hazmat, propane}: the combination as measured or
 *   weighed; another set of trailers has its own. vehicleUnderIn = "the towing vehicle is no taller than this".
 *   Towing mileage, also per combination: towMpg (highway) at towMph, towCityMpg, towMpgWeightLb (the weight it was measured at).
 *
 *   Rig.fuel(car, trailers) -> what the towing fuel estimate starts from (docs/TOWING_FUEL_DESIGN.md, docs/TOWING_MILEAGE.md):
 *   {towing, hwyMpg, hwyMph, cityMpg, mpgWeightLb, weightLb, emptyLb, shape, heightIn, widthIn, vehicleClass, missing: [...]}
 *   Rig.needsTruckRoute(car): a trailer is hooked up, or it's a large vehicle. */
(function (root) {
  'use strict';
  // What a field accepts. Oversize loads are out of scope; anything outside is treated as not entered.
  var LIMITS = { heightIn: [12, 192], widthIn: [36, 144], lengthFt: [8, 200], weightLb: [100, 200000],
    // US mpg while towing: a loaded semi on a bad day is near 3, and nothing pulling a trailer gets 40. mph: the speed it was measured at.
    kingpinFt: [5, 60], wheelbaseIn: [60, 400],
    towMpg: [2, 40], towCityMpg: [1, 40], towMph: [35, 85], vehicleEmptyLb: [1000, 60000] };
  var SHAPES = ['van', 'camper', 'fifthwheel', 'cargo', 'open', 'boat', 'flatbed', 'tank'], LARGE = ['motorhome', 'straight', 'semi'];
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
  /** The car became another vehicle: its own size goes, and what was measured with it in front of a trailer. The trailers stay,
   *  and so does what's loaded on them (hazmat, propane): dropping a "yes" there would be the unsafe way round. */
  function newVehicle(car) {
    delete car.largeVehicle; var t = car.tires; if (!t) return;
    delete t.vehicleHeightIn; delete t.vehicleEmptyLb; delete t.wheelbaseIn;
    Object.keys(t.rigs || {}).forEach(function (k) { var keep = {}; if (k) ['hazmat', 'propane'].forEach(function (f) { if (typeof t.rigs[k][f] === 'boolean') keep[f] = t.rigs[k][f]; }); if (Object.keys(keep).length) t.rigs[k] = keep; else delete t.rigs[k]; });
    if (t.rigs && !Object.keys(t.rigs).length) delete t.rigs;
  }
  /** The same vehicle runs on another fuel: only its mileage while towing is out of date. */
  function forgetMileage(car) {
    var r = car.tires && car.tires.rigs || {}; Object.keys(r).forEach(function (k) { ['towMpg', 'towMph', 'towCityMpg', 'towMpgWeightLb'].forEach(function (f) { delete r[k][f]; }); if (!Object.keys(r[k]).length) delete r[k]; });
    if (car.tires && car.tires.rigs && !Object.keys(r).length) delete car.tires.rigs;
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
    if (trailers.length && large(car) === 'semi') out.semi = true;      // a tractor with its trailer: bridges often allow it more weight
    else if (trailers.length) out.towing = true;
    if (large(car) === 'semi' || large(car) === 'straight' && car.useKind !== 'bus') out.truck = true;
    // for length limits and tight turns: the one trailer's body and its kingpin distance, and the vehicle's wheelbase
    if (trailers.length === 1) { var g1 = trailers[0].geometry || {}, drawn = +g1.lengthFt === 12 && +g1.leftFt === 3 && (g1.symmetric !== false || +g1.rightFt === 3), king = valid('kingpinFt', trailers[0].kingpinFt); if (+g1.lengthFt > 0 && !drawn && !trailers[0].geometryNote) out.trailerFt = +g1.lengthFt; if (king != null && !(out.trailerFt && king > out.trailerFt + (large(car) === 'semi' ? 0 : 15))) out.kpraFt = king; }      // 15 ft: a gooseneck or a long tongue reaches past the body
    if (valid('wheelbaseIn', t.wheelbaseIn) != null) out.wheelbaseIn = t.wheelbaseIn;
    var more = t.corners && t.corners.axles; if (Array.isArray(more) && more.length) out.axles = 2 + Math.min(2, more.length);      // the vehicle's own, when it was said that it has more than two
    if (trailers.length) out.trailerAxles = trailers.map(function (x) { return Math.max(1, Math.min(3, Math.round(+x.axles) || 1)); });
    // are these numbers known? A pickup or car has two axles. A truck, motorhome or tractor drawn with two may just not have been answered, and so may a trailer that still has the one axle it starts with.
    if ((out.axles || !large(car)) && trailers.every(function (x) { return +x.axles > 1 || +x.per > 2 || !!x.size; })) out.axlesSure = true;
    ['hazmat', 'propane'].forEach(function (k) { if (typeof c[k] === 'boolean') out[k] = c[k]; else out.missing.push(k); });
    return out;
  }
  /** 'motorhome', 'straight' (box truck and the like), 'semi' or null. Your answer; without one, a VIN that says so outright. */
  function large(car) {
    var v = car && car.largeVehicle, body = String(car && car.info && car.info.body || '');
    if (v) return LARGE.indexOf(v) >= 0 ? v : null;
    return /truck[- ]tractor/i.test(body) ? 'semi' : /motor ?home/i.test(body) ? 'motorhome' : null;
  }
  function needsTruckRoute(car) { return !!large(car) || hooked(car).length > 0; }
  function vehicleClass(car) {
    if (!car) return null; var i = car.info || {}, c = car.tires && car.tires.corners || {}, big = large(car); if (big) return big;
    if (i.drw === 'yes' || c.dually === true && i.drw !== 'no') return 'dually';
    var body = [i.body, car.epa && car.epa.vclass].filter(Boolean).join(' ');
    return /pickup/i.test(body) || !body && car.type === 'truck' ? 'pickup' : 'car';
  }
  /** The trailer's body width when it's known: a new trailer's 6 ft is only what it's drawn at. */
  function bodyWidth(x) {
    var g = x.geometry || {}, l = +g.leftFt, r = g.symmetric !== false ? l : +g.rightFt; if (!(l > 0 && r > 0)) return 0;
    return l === 3 && r === 3 && (+g.lengthFt === 12 || x.geometryNote) ? 0 : Math.round((l + r) * 12);
  }
  /** Nothing here is worked out from physics; null = unknown. Needs of the estimate that aren't known are in missing (towing only):
   *  hwyMpg, hwyMph, weight, emptyWeight, shape, height, width. City mpg and the weight at the time are extras, never missing. */
  function fuel(car, trailers) {
    trailers = trailers || hooked(car);
    var t = car && car.tires || {}, c = combo(car, trailers), all = of(car, trailers), towing = trailers.length > 0;
    var out = { towing: towing, hwyMpg: towing ? valid('towMpg', c.towMpg) : null, hwyMph: towing ? valid('towMph', c.towMph) : null, cityMpg: towing ? valid('towCityMpg', c.towCityMpg) : null, mpgWeightLb: towing ? valid('weightLb', c.towMpgWeightLb) : null,
      weightLb: all.weightLb, emptyLb: valid('vehicleEmptyLb', t.vehicleEmptyLb), shape: null, heightIn: all.heightIn, widthIn: all.widthIn, vehicleClass: vehicleClass(car), missing: [] };
    if (!towing) return out;
    // the air only needs the tallest known part, so an unanswered towing vehicle doesn't hide the trailer's height (a bridge check does need it)
    var tall = trailers.map(function (x) { return valid('heightIn', x.heightIn); });
    if (out.heightIn == null && tall.every(function (h) { return h != null; })) out.heightIn = Math.max.apply(null, tall.concat(valid('heightIn', t.vehicleHeightIn) || 0));
    if (out.widthIn == null) out.widthIn = valid('widthIn', Math.max.apply(null, trailers.map(bodyWidth)));
    // two trailers of different shapes: the taller one's, once both heights are known
    var shapes = trailers.map(function (x) { return SHAPES.indexOf(x.shape) >= 0 ? x.shape : null; });
    if (shapes.every(function (s) { return s && s === shapes[0]; })) out.shape = shapes[0];
    else if (shapes.every(Boolean) && tall.every(function (h) { return h != null; })) out.shape = shapes[tall.indexOf(Math.max.apply(null, tall))];
    [['hwyMpg', 'hwyMpg'], ['hwyMph', 'hwyMph'], ['weightLb', 'weight'], ['emptyLb', 'emptyWeight'], ['shape', 'shape'], ['heightIn', 'height'], ['widthIn', 'width']].forEach(function (k) { if (out[k[0]] == null) out.missing.push(k[1]); });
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
  var api = { of: of, fuel: fuel, large: large, needsTruckRoute: needsTruckRoute, vehicleClass: vehicleClass, SHAPES: SHAPES, hooked: hooked, key: key, combo: combo, setCombo: setCombo, forget: forget, newVehicle: newVehicle, forgetMileage: forgetMileage, valid: valid, feet: feet, parse: parse, LIMITS: LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Rig = api;
})(typeof window === 'undefined' ? globalThis : window);
