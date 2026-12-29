/* How big to draw a vehicle in the tires tile, and where its axles and trailers go, all in feet. For the drawing only: a typical
 * size is never saved, never shown as the vehicle's own, and never reaches truck routes or limits. Pure; also runs in Node.
 * Where every typical size comes from: docs/TIRE_ESTIMATES.md.
 *
 *   VehicleSize.of(car, trailers) -> {kind, lengthFt, widthFt, frontAxle, rearAxles: [ft from the front], cabFt, from: 'yours' | 'demo' | 'trailer' | 'typical'}
 *   VehicleSize.place(car, trailers) -> {vehicle, trailers: [{top, over}], totalFt}; trailers = [{lengthFt, shape}] as hooked up */
(function (root) {
  'use strict';
  // length, width, middle of the front axle, middle of the rear axle (or of a pair of them); all feet
  var TYPICAL = {
    small: [12.6, 5.5, 2.5, 10.5], compact: [15.2, 5.85, 3, 11.9], midsize: [16, 6.05, 3.1, 12.35], large: [17.2, 6.4, 3.2, 13.2],
    suvSmall: [15.1, 6.1, 3.1, 11.9], suv: [16.2, 6.35, 3.2, 12.6], suvLarge: [17.6, 6.75, 3.2, 13.3], minivan: [17, 6.55, 3.3, 13.3], van: [19.6, 6.8, 3.4, 15.7],
    pickupSmall: [17.8, 6.4, 3, 14], pickup: [19.3, 6.8, 3.1, 15.4], dually: [21.7, 8, 3.2, 17.3],
    daycab: [23.5, 8.5, 4.3, 19.2], sleeper: [28.3, 8.5, 4.3, 24], box: [21, 8, 3.7, 16.2], box26: [35, 8.5, 3.4, 26.5],
    bus: [40, 8.5, 7.2, 30.5], coach: [45.5, 8.5, 6.3, 32.8], artic: [60.7, 8.5, 7.9, 26.9], classa: [32, 8.4, 4.2, 21.7], classc: [28, 8.4, 2.7, 19.5]
  };
  var CAB = { daycab: 10.6, sleeper: 14.8, box: 6.4, box26: 9, classc: 3.4 }, TANDEM = 4.33;   // nose to the back of the cab; between two rear axles
  function rim(size) { var m = /R(\d{2}(?:\.5)?)/.exec(String(size || '').toUpperCase()); return m ? +m[1] : 0; }
  function own(c) { var r = c && c.tires && c.tires.rigs; r = r && Object.prototype.hasOwnProperty.call(r, '') && r[''] || {}; return { l: r.lengthFt >= 8 && r.lengthFt <= 200 ? +r.lengthFt : 0, w: r.widthIn >= 36 && r.widthIn <= 144 ? r.widthIn / 12 : 0 }; }
  function kind(c) {
    c = c || {}; var t = c.tires || {}, C = t.corners || {}, i = c.info || {}, big = root.Rig ? root.Rig.large(c) : c.largeVehicle, L = own(c).l, wheel = rim(t.size), extra = (C.axles || []).length;
    if (c.useKind === 'bus') return L > 50 ? 'artic' : extra || L > 43 ? 'coach' : 'bus';
    if (big === 'semi') return L && L < 25.5 ? 'daycab' : 'sleeper';
    if (big === 'motorhome') return wheel && wheel < 19 ? 'classc' : 'classa';
    if (big === 'straight') return wheel >= 22 || L > 28 ? 'box26' : 'box';
    var s = [i.body, c.epa && c.epa.vclass].filter(Boolean).join(' ').toLowerCase();
    if (/pickup/.test(s) || !s && c.type === 'truck') return C.dually || i.drw === 'yes' ? 'dually' : /small pickup/.test(s) ? 'pickupSmall' : 'pickup';
    if (/minivan/.test(s)) return 'minivan';
    if (/\bvans?\b/.test(s)) return 'van';
    if (/sport utility|\bsuv\b|crossover/.test(s) || !s && c.type === 'suv') return /small sport/.test(s) ? 'suvSmall' : /standard sport/.test(s) ? 'suvLarge' : 'suv';
    return /two.?seater|mini-?compact|subcompact/.test(s) ? 'small' : /mid-?size/.test(s) ? 'midsize' : /compact|small station/.test(s) ? 'compact' : /large/.test(s) ? 'large' : 'midsize';
  }
  /** A trailer that rests on the vehicle (semi, fifth wheel), so the two overlap. */
  function rests(k, tr) { return k === 'daycab' || k === 'sleeper' || !!tr && tr.shape === 'fifthwheel'; }
  /** Bumper to the back of the hooked-up trailer, when it was measured and there's only one trailer. */
  function combined(c, list) {
    var r = c && c.tires && c.tires.rigs, k = list.length === 1 && list[0].id; r = k && r && Object.prototype.hasOwnProperty.call(r, k) && r[k] || {};
    return r.lengthFt >= 8 && r.lengthFt <= 200 ? +r.lengthFt : 0;
  }
  function of(c, trailers) {
    var k = kind(c), T = TYPICAL[k], mine = own(c), demo = root.DemoCars && root.DemoCars.size && root.DemoCars.size(c), list = trailers || [], all = combined(c, list), L = T[0], W = mine.w || T[1], from = 'typical', front = T[2], rear = T[3];
    if (mine.l) { L = mine.l; from = 'yours'; }
    else if (demo) { L = demo.lengthFt; W = mine.w || demo.widthFt; front = demo.frontAxle; rear = demo.rearAxle; from = 'demo'; }
    else if (all && !rests(k, list[0])) {      // the whole rig less the trailer and a 3 ft tongue: used only when it's a believable length for this kind
      var guess = all - list[0].lengthFt - 3; if (Math.abs(guess / T[0] - 1) <= .13) { L = guess; from = 'trailer'; }
    }
    if (!demo || mine.l) { if (k === 'daycab' || k === 'sleeper') rear = L - (T[0] - T[3]); else { front = Math.min(T[2] * L / T[0], T[2] * 1.15); rear = T[3] * L / T[0]; } }
    var more = Math.min(2, (c && c.tires && c.tires.corners && c.tires.corners.axles || []).length), rears = [rear];
    if (k === 'artic' && more) rears = [L * .443, L * .86].concat(more > 1 ? [L * .86 + TANDEM] : []);
    else if (k === 'coach') for (var i = 1; i <= more; i++) rears.push(rear + (TANDEM - .4) * i);
    else if (more) rears = more === 1 ? [rear - TANDEM / 2, rear + TANDEM / 2] : [rear - TANDEM, rear, rear + TANDEM];
    return { kind: k, lengthFt: L, widthFt: W, frontAxle: front, rearAxles: rears, cabFt: CAB[k] ? Math.min(CAB[k], L * .6) : 0, from: from };
  }
  function place(c, trailers) {
    var list = trailers || [], v = of(c, list), all = combined(c, list), y = v.lengthFt, end = y, mid = v.rearAxles.reduce(function (a, b) { return a + b; }, 0) / v.rearAxles.length, out = [];
    list.forEach(function (tr, i) {
      var on = !i && rests(v.kind, tr), gap = i || !all ? null : all - v.lengthFt - tr.lengthFt;
      // what was measured, if it can be true; else a 3 ft tongue, or a nose reaching a little past the axle that carries it
      if (gap != null && gap <= -3 && gap >= -14 && tr.lengthFt > 16) on = true; else if (!(gap >= 1 && gap <= 10) || on) gap = on ? mid - 3 - v.lengthFt : 3;
      y = end + gap; out.push({ top: y, over: on, hitch: on ? Math.max(y + 1, mid) : null }); end = y + tr.lengthFt;
    });
    return { vehicle: v, trailers: out, totalFt: Math.max(end, v.lengthFt) };
  }
  var api = { TYPICAL: TYPICAL, kind: kind, of: of, place: place };
  root.VehicleSize = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);
