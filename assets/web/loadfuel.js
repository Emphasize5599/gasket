/* How speed, wind, hills, weight and a trailer change gas and diesel use. Pure: no network, no page; also runs in Node.
 *
 * It never predicts mileage by itself. A known mileage is multiplied by load(here) / load(where it was measured), so the
 * ratio is exactly 1 at the reference. Method, evidence and how to correct it: docs/TOWING_FUEL_DESIGN.md and
 * docs/LOAD_FUEL.md. Every number is in C below. grade: A measured or a published rule, B worked out by us from a
 * published test, C reported by owners or a weak source, X our assumption. */
(function (root) {
  'use strict';
  var C = {
    // ---- air ----
    CAR_CDA: { v: 0.80, grade: 'A', src: 'EPA 2024 test-car file: 491 cars, median 0.89 m2 with, 0.73 without, the mph-proportional part', wrong: 'Speed and wind effects for a car without its own EPA figures scale with it.' },
    PICKUP_CDA: { v: 1.40, grade: 'A', src: 'EPA 2024 test-car file: 76 half-ton pickups, C 0.0354 lbf/mph2 = 1.31 m2, plus some of B; SwRI Ram 2500 1.505', wrong: 'As above, and the trailer’s share of the total.' },
    DUALLY_CDA: { v: 1.70, grade: 'X', src: 'SwRI Ram 2500 1.505 m2 (DOT HS 812 146) plus about 13% for the wide rear body; no dually was found measured', wrong: 'Too low = trailer penalty too high when estimating from empty mileage.' },
    MOTORHOME_CDA: { v: 4.6, grade: 'X', src: 'about 8 x 11 ft at a drag coefficient of 0.55; nothing published found', wrong: 'Speed and wind effects for motorhomes scale with it.' },
    STRAIGHT_CDA: { v: 5.4, grade: 'X', src: 'about 8 x 12.5 ft at 0.58; nothing read for this class', wrong: 'Speed and wind effects for box trucks scale with it.' },
    // whole tractor and trailer, straight ahead
    SEMI_CDA: { v: { van: 5.95, cargo: 5.95, tank: 6.25, flatbed: 5.15, open: 5.15, bare: 4.8 }, grade: 'A', src: '40 CFR 1037.520 table 5, middle bin: high-roof sleeper with van 5.95, mid-roof 6.25 (with a tank), low-roof 5.15 (with a flatbed). bare (no trailer) is our assumption', wrong: 'Bins run 3.9 to 7.15: a modern fairinged truck is 20-30% lower, so speed and wind are overstated for it.' },
    // added by a trailer behind a car or pickup: m2 = low + k x (its height x width - the vehicle's), or typical when its size is unknown
    TRAILER: { v: {
      camper:     { low: 0, k: 0.55, typical: 2.0, boxy: true },
      fifthwheel: { low: 0, k: 0.55, typical: 2.6, boxy: true },
      cargo:      { low: 0.3, k: 0.55, typical: 2.3, boxy: true },
      van:        { low: 0.3, k: 0.55, typical: 3.0, boxy: true },
      open:       { low: 0.5, k: 0, typical: 0.5 },
      flatbed:    { low: 0.5, k: 0, typical: 0.5 },
      boat:       { low: 0.7, k: 0, typical: 0.7 },
      tank:       { low: 0.3, k: 0.45, typical: 1.5 } },
      grade: 'B / C / X', src: 'camper B: Volvo V70 with Bailey caravan (about +1.9 to 2.0 m2, k about 0.6) and Car and Driver’s 29 ft camper behind two electric trucks (about +2.3 and +2.5, with battery sizes from memory). cargo B: flat plywood wall on a flatbed, +2.3 m2. open B: the same flatbed empty +0.3, with a car on it +0.7, with a pickup +1.1. boat C: one owner’s report. fifthwheel, van and tank X: camper’s and cargo’s k carried over', wrong: 'The largest unknown for an estimated towing mileage. The driver’s own mpg with the trailer replaces it.' },
    BOX: { v: { car: 2.64, pickup: 3.97, dually: 4.95, motorhome: 8.2, straight: 9.3 }, grade: 'X', src: 'overall height x width in m2 of a Volvo V70 (the caravan test), and typical outside sizes for the others', wrong: 'Shifts which part of a trailer counts as sticking out.' },
    WIDTH_IN: { v: 102, grade: 'X', src: 'the widest an ordinary US trailer may be, used when the height is known and the width isn’t, so a guess never understates drag', wrong: 'For an 84 in camper: fuel about 15% high when estimated from empty mileage, about 2% with the driver’s own (more on hills).' },
    // drag against the angle the air comes from, degrees: compared with straight ahead
    YAW_BOX: { v: [[0, 1], [3, 1.04], [6, 1.15], [9, 1.28], [12, 1.37]], grade: 'A for a semi with a van, X for campers and cargo', src: 'NRC LTR-AL-2015-0272, read off a chart; flat past 12 degrees', wrong: 'Side wind effect. Probably low past 12 degrees.' },
    YAW_LOW: { v: [[0, 1], [3, 1.02], [6, 1.06], [9, 1.11], [12, 1.15]], grade: 'X', src: 'shaped on “3 m/s of wind changes car drag by up to 10%” (Fontaras 2017); used for cars, pickups, open, boat, flatbed and tank', wrong: 'Side wind effect without a tall trailer; small.' },
    WIND_ROUGH_M: { v: 0.03, grade: 'X', src: 'open grassland roughness in the standard logarithmic wind profile, from the forecast’s 10 m down to half the vehicle’s height', wrong: 'Trees, cuts and traffic shelter more than this, so wind is probably overstated.' },
    HALF_M: { v: { car: 0.75, pickup: 0.95, dually: 1.0, motorhome: 1.7, straight: 1.9, semi: 2.05 }, grade: 'X', src: 'half the typical height; half the rig’s own height when known', wrong: 'Small: 1 to 2 m changes the wind by 20%.' },
    // ---- weight ----
    CRR: { v: { car: 0.0095, pickup: 0.0085, dually: 0.0090, motorhome: 0.0080, straight: 0.0070, semi: 0.0055 }, grade: 'A car and pickup, X others', src: 'EPA test-car file: median A / test weight 0.0098 cars, 0.0076 trucks, plus half of B; heavy-truck tires 0.0055 is typical', wrong: 'Weight effect on flat road.' },
    CRR_TRAILER: { v: 0.0090, grade: 'X', src: 'ordinary trailer tires; no measured set found', wrong: 'Weight effect of a loaded trailer on flat road.' },
    EMPTY_LB: { v: { car: 3900, pickup: 5500, dually: 8200, motorhome: 18000, straight: 15000, semi: 18000 }, grade: 'A car and pickup (EPA median test weight), X others', src: 'a car, pickup or dually with no weight entered and no trailer. While towing on the driver’s own mpg it only splits the weight between vehicle and trailer tires. An estimate from empty mileage, and a motorhome, box truck or semi, need the real weight', wrong: 'Hills for a car, pickup or dually with no weight entered; under 0.1% while towing.' },
    STOP_ACCEL: { v: 0.12, grade: 'X', src: 'm/s2: energy to get back up to speed per mile of town driving. Chosen so 10% less mass saves about 3.5-5% in town (Argonne measured 3.5%)', wrong: 'Weight effect in town only.' },
    // ---- engine ----  slope: work out per unit of extra fuel. Friction is fuel burned whatever the load: per hour (kW of fuel) and per meter (N, J/m of fuel).
    ENGINE: { v: {
      car:       { gas: [0.38, 5.5, 225], diesel: [0.43, 4.5, 185] },
      pickup:    { gas: [0.38, 11, 420], diesel: [0.43, 9, 350] },
      dually:    { gas: [0.37, 15, 560], diesel: [0.43, 14, 520] },
      motorhome: { gas: [0.37, 18, 650], diesel: [0.43, 15, 550] },
      straight:  { gas: [0.37, 18, 650], diesel: [0.43, 15, 550] },
      semi:      { gas: [0.37, 24, 900], diesel: [0.46, 20, 750] } },
      grade: 'X', src: 'typical engine figures. The even split between per hour and per mile matches measured car and Class 8 speed data better than all per hour (docs/LOAD_FUEL.md)', wrong: 'More friction = every effect smaller.' },
    DRIVELINE: { v: 0.93, grade: 'X', src: 'typical gears and axle', wrong: 'Cancels out except downhill.' },
    ACCESSORY_KW: { v: { car: 0.5, pickup: 0.8, dually: 1.2, motorhome: 2, straight: 2, semi: 3 }, grade: 'X', src: 'alternator, pumps and fan, no A/C', wrong: 'Small.' },
    // least fuel, gallons an hour, going downhill
    FLOOR_GPH: { v: { car: 0.25, pickup: 0.4, dually: 0.5, motorhome: 0.6, straight: 0.6, semi: 0.8 }, grade: 'A semi (DOE idling report), B car (Argonne idle tests, 0.16-0.39), X others', src: 'warm idle. An engine that cuts its fuel in gear burns less, so this errs toward too much', wrong: 'Hill cost: with no fuel at all downhill, steep round trips would cost a little less.' },
    // ---- the rest ----
    LABEL_MPH: { v: 61, grade: 'B', src: 'Propulsion.LABEL_MPH: steady speed that matches the EPA highway rating, chosen on the cautious side', wrong: '4 mph = about 5% on highway fuel.' },
    TOW_MPH_UNKNOWN: { v: 61, grade: 'X', src: 'coordinator’s decision: a towing mpg given without its speed is taken at the EPA figure’s 61 mph, marked speedAssumed, with a 15% margin. A low reference makes faster driving look dearer, so it errs toward stopping sooner', wrong: 'If it was really measured at 65, fuel at 65 and up reads about 7% high; if at 55, about 9% low, which the 15% margin covers.' },
    MARGIN: { v: { own: 0.10, ownNoSpeed: 0.15, estimate: 0.25, unknown: 0.05 }, grade: 'X', src: 'TOWING_FUEL_DESIGN.md', wrong: 'Range and reserve while towing.' }
  };
  var KM = 0.44704, LB = 4.4482216, G = 9.80665, FT = 0.3048, IN = 0.0254, MI = 1609.344, RHO0 = 1.225;
  var J_GAL = { gas: 120.3e6, diesel: 135.5e6 };      // lower heating value of a US gallon (DOE fuel properties); only sets the floor
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function curve(t, x) { for (var i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return t[t.length - 1][1]; }
  /** Air density, kg/m3: standard pressure at the elevation, and the actual temperature. */
  function density(tempF, elevFt) { var h = clamp((elevFt || 0) * FT, -500, 6000), t = tempF == null ? 288.15 - 0.0065 * h : (tempF - 32) / 1.8 + 273.15; return 101325 * Math.pow(1 - 2.25577e-5 * h, 5.25588) / (287.05 * t); }
  var STD = density(59, 0);
  function pos(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? x : null; }

  /** Trailer drag added behind a car or pickup, m2. */
  function trailerCdA(shape, cls, heightIn, widthIn) {
    var t = C.TRAILER.v[shape]; if (!t) return null; if (!pos(heightIn) || !t.k) return t.typical;
    return t.low + t.k * Math.max(0, heightIn * (pos(widthIn) || C.WIDTH_IN.v) * IN * IN - C.BOX.v[cls]);
  }
  /** One physical state of the vehicle: what load() needs besides the road and the weather. */
  function body(cls, fuel, lb, emptyLb, shape, add, rl) {
    var semi = cls === 'semi', own = semi ? 0 : rl ? rl.c * LB / (0.5 * RHO0 * KM * KM) : C[cls.toUpperCase() + '_CDA'].v, S = C.SEMI_CDA.v, t = shape && C.TRAILER.v[shape];
    return { lb: lb, carLb: Math.min(lb, emptyLb), cda: semi ? (shape ? S[shape] || S.van : S.bare) : own + (add || 0),
      yaw: semi ? !shape || shape === 'van' || shape === 'cargo' : !!(t && t.boxy) || cls === 'motorhome' || cls === 'straight',
      crr: C.CRR.v[cls], crrT: semi ? C.CRR.v.semi : C.CRR_TRAILER.v, rl: rl || null, e: C.ENGINE.v[cls][fuel], acc: C.ACCESSORY_KW.v[cls] * 1000, floor: C.FLOOR_GPH.v[cls] * J_GAL[fuel] / 3600 };
  }
  /** Fuel energy per meter. c: {mph, grade (percent), headMph, crossMph (both at the vehicle), rho}. */
  function load(b, c) {
    var mph = Math.max(5, c.mph), v = mph * KM, a = v + (c.headMph || 0) * KM, x = Math.abs(c.crossMph || 0) * KM, th = Math.atan((c.grade || 0) / 100), w = b.lb * LB;
    var air = 0.5 * c.rho * b.cda * (x ? curve(b.yaw ? C.YAW_BOX.v : C.YAW_LOW.v, Math.atan2(x, Math.abs(a)) * 57.29578) * (a * a + x * x) : a * a); if (a < 0) air = -air;
    var roll = (b.rl ? (b.rl.a + b.rl.b * mph) * LB * b.carLb / b.rl.lb : b.crr * b.carLb * LB) + b.crrT * (b.lb - b.carLb) * LB;
    var town = 1 - clamp((mph - 25) / 30, 0, 1), wheel = air + roll * Math.cos(th) + w * Math.sin(th) + (town ? town * C.STOP_ACCEL.v * w / G : 0);
    // Downhill the wheels turn the engine: driveline losses help hold the car back instead of costing fuel.
    return Math.max(b.floor / v, ((wheel >= 0 ? wheel / C.DRIVELINE.v : wheel * C.DRIVELINE.v) + b.acc / v) / b.e[0] + b.e[1] * 1000 / v + b.e[2]);
  }

  /**
   * What is known about the vehicle -> a profile, or {missing: [...]}.
   * fuel 'gas' | 'diesel'; cityMpg, hwyMpg: its mileage without a trailer; hwyMph: the speed that was at (left out = EPA);
   * rig: Rig.fuel(); roadLoad: {a, b, c, lb} EPA coefficients and test weight; ev / off: gives {off: true}, nothing changes.
   */
  function profile(o) {
    o = o || {}; var r = o.rig || {}, towing = !!r.towing;
    if (o.off || o.fuel !== 'gas' && o.fuel !== 'diesel') return { off: true };
    var cls = C.CRR.v[r.vehicleClass] ? r.vehicleClass : null, miss = [], notes = [];
    if (!cls) { if (towing) miss.push('vehicleClass'); else { cls = 'car'; notes.push('classAssumed'); } }
    if (towing && !C.TRAILER.v[r.shape]) miss.push('shape');
    var own = towing && pos(r.hwyMpg), hwy = own || pos(o.hwyMpg), city = pos(own ? r.cityMpg : o.cityMpg), now = pos(r.weightLb), was = own ? pos(r.mpgWeightLb) : null, empty = pos(r.emptyLb);
    // Required where it changes the answer a lot; the names are Rig.fuel's. Measured effects: docs/LOAD_FUEL.md.
    var boxy = towing && cls !== 'semi' && C.TRAILER.v[r.shape] && C.TRAILER.v[r.shape].k > 0, big = cls === 'motorhome' || cls === 'straight' || cls === 'semi';
    if (!hwy) miss.push('hwyMpg');
    if (!now && (towing || big)) miss.push('weight');
    if (towing && !own && !empty) miss.push('emptyWeight');
    if (boxy && !own && !pos(r.heightIn)) miss.push('height');
    if (miss.length) return { missing: miss };
    var rl = o.roadLoad && pos(o.roadLoad.a) && pos(o.roadLoad.c) && pos(o.roadLoad.lb) ? { a: o.roadLoad.a, b: +o.roadLoad.b || 0, c: o.roadLoad.c, lb: o.roadLoad.lb } : null;
    if (!empty) { if (towing) notes.push('emptyWeightAssumed'); empty = rl ? rl.lb : C.EMPTY_LB.v[cls]; if (now) empty = Math.min(empty, now); }
    if (!now) { now = empty; notes.push('weightAssumed'); }
    var shape = towing ? r.shape : null, add = towing && cls !== 'semi' ? trailerCdA(shape, cls, r.heightIn, r.widthIn) : 0, mph = pos(own ? r.hwyMph : o.hwyMph);
    if (!mph) { mph = own ? C.TOW_MPH_UNKNOWN.v : C.LABEL_MPH.v; if (own) notes.push('speedAssumed'); }
    if (boxy && !pos(r.heightIn)) notes.push('heightAssumed'); else if (boxy && !pos(r.widthIn)) notes.push('widthAssumed');
    var here = body(cls, o.fuel, now, empty, shape, add, rl), ref = own ? body(cls, o.fuel, was || now, empty, shape, add, rl) : towing ? body(cls, o.fuel, empty, empty, null, 0, rl) : here;
    var half = towing && pos(r.heightIn) ? r.heightIn * IN / 2 : C.HALF_M.v[cls], z = C.WIND_ROUGH_M.v;
    var p = { towing: towing, known: own ? 'own' : towing ? 'estimate' : 'car', fuel: o.fuel, vehicleClass: cls, shape: shape, refMph: mph, here: here, ref: ref,
      windShare: Math.log(half / z) / Math.log(10 / z), massKg: now * 0.45359237, hwyGpm: 1 / hwy, notes: notes, margin: !towing ? 0 : C.MARGIN.v[!own ? 'estimate' : notes.indexOf('speedAssumed') >= 0 ? 'ownNoSpeed' : 'own'] };
    // The driver's city mpg with this trailer, else worked out from the highway one.
    if (own && !city) { notes.push('cityEstimated'); city = hwy * load(ref, calm(mph)) / load(ref, calm(25)); }
    p.cityGpm = 1 / (city || hwy); return p;
  }
  function calm(mph) { return { mph: mph, grade: 0, headMph: 0, crossMph: 0, rho: STD }; }

  /**
   * Fuel per mile here / fuel per mile of the known mileage. Wind is at the vehicle's own height.
   * The app's city-highway blend already covers speed up to 55 mph. So the speed effect uses at least 55 (or the speed the
   * mileage was measured at, when that is lower), and fades out with
   * the highway share of that blend; every other effect is worked out at the real speed.
   */
  function ratio(p, c) {
    c = c || {}; var mph = pos(c.mph) || p.refMph; if (!p.here) return 1;
    return raw(p, p.here, { mph: mph, grade: c.grade || 0, headMph: c.headMph || 0, crossMph: c.crossMph || 0, rho: density(c.tempF == null ? 59 : c.tempF, c.elevFt || 0) }, true);
  }
  function speedFactor(p, mph) { var share = clamp((mph - 25) / 30, 0, 1); if (!share) return 1; return 1 + share * (load(p.ref, calm(Math.max(Math.min(55, p.refMph), mph))) / (p.refLoad || (p.refLoad = load(p.ref, calm(p.refMph)))) - 1); }
  function raw(p, b, c, speed) { return load(b, c) / load(p.ref, calm(c.mph)) * (speed ? speedFactor(p, c.mph) : 1); }

  var EFFECTS = ['trailer', 'speed', 'wind', 'hills', 'weight', 'air'];
  /**
   * A trip model with the conditions in it. conditions: {hills: [{from, to, grade, elevFt, known}], wind: [{from, to, headMph,
   * crossMph, tempF, known}]} in route miles, wind as forecast (10 m). -> the same model when there is nothing to do, else a new
   * one with load: {lowGal, midGal, highGal, baseGal, parts, otherGal, unknownMi, known, notes}. high(model) is for range.
   */
  function apply(model, p, conditions, o) {
    if (!model || !p || p.off || p.missing || !model.segs || !model.segs.length) return model;
    var T = root.Trip || (typeof module !== 'undefined' && module.exports ? require('./trip.js') : null), cond = conditions || {}, hills = cond.hills || [], wind = cond.wind || [], keep = o && o.stepMi || 1;
    var full = p.here, noTrailer = full, noWeight = full, out = [], sum = { mid: 0, high: 0, base: 0 }, less = {}, unk = { hills: 0, wind: 0, either: 0 }, hi = 0, wi = 0;
    EFFECTS.forEach(function (k) { less[k] = 0; });
    if (p.known === 'estimate') { noTrailer = Object.assign({}, p.ref, { lb: full.lb, carLb: full.carLb }); noWeight = Object.assign({}, full, { lb: p.ref.lb, carLb: p.ref.carLb }); }
    else if (p.ref.lb !== full.lb) noWeight = Object.assign({}, full, { lb: p.ref.lb, carLb: p.ref.carLb });
    model.segs.forEach(function (s) {
      var at = s.from, mph = s.mph > 0 ? s.mph : 55, w = clamp((mph - 25) / 30, 0, 1), known = s.gpm, t = s.to > s.from ? (s.t1 - s.t0) / (s.to - s.from) : 0, piece = null;
      if (p.towing) known = s.gpm * ((1 - w) * p.cityGpm + w * p.hwyGpm) / ((1 - w) * model.cityGpm + w * model.hwyGpm);      // the car's mileage out, the rig's in; congestion's extra share stays
      var sf = speedFactor(p, mph), ref = load(p.ref, calm(mph)), k = known / ref;
      function flush() { if (piece) { piece.gpm = piece.g / (piece.to - piece.from); piece.gpmHigh = piece.h / (piece.to - piece.from); piece.t0 = s.t0 + (piece.from - s.from) * t; piece.t1 = piece.to >= s.to - 1e-9 ? s.t1 : s.t0 + (piece.to - s.from) * t; delete piece.g; delete piece.h; out.push(piece); piece = null; } }
      while (at < s.to - 1e-9) {
        while (hi < hills.length && hills[hi].to <= at + 1e-9) hi++; while (wi < wind.length && wind[wi].to <= at + 1e-9) wi++;
        var h = hills[hi], q = wind[wi], end = s.to, inH = h && h.from <= at + 1e-9, inW = q && q.from <= at + 1e-9;
        if (h) end = Math.min(end, inH ? h.to : h.from); if (q) end = Math.min(end, inW ? q.to : q.from);
        var len = end - at, okH = !!inH && h.known !== false, okW = !!inW && q.known !== false, grade = okH ? h.grade : 0, elev = inH && h.elevFt || 0, temp = okW && q.tempF != null ? q.tempF : 59, f = p.windShare;
        var c = { mph: mph, grade: grade, headMph: okW ? q.headMph * f : 0, crossMph: okW ? q.crossMph * f : 0, rho: density(temp, elev) }, all = load(full, c), g = k * sf * all * len, still;
        if (!okH) unk.hills += len; if (!okW) unk.wind += len; if (!okH || !okW) unk.either += len;
        var high = g * (1 + (p.towing ? p.margin + (okH && okW ? 0 : C.MARGIN.v.unknown) : 0));
        // Take one effect away at a time. What's left over is how much they feed each other.
        less.speed += k * (sf - 1) * all * len;
        if (noTrailer !== full) less.trailer += g - k * sf * load(noTrailer, c) * len;
        if (noWeight !== full) less.weight += g - k * sf * load(noWeight, c) * len;
        if (c.headMph || c.crossMph) { still = Object.assign({}, c, { headMph: 0, crossMph: 0 }); less.wind += g - k * sf * load(full, still) * len; }
        if (grade) less.hills += g - k * sf * load(full, Object.assign({}, c, { grade: 0 })) * len;
        if (c.rho !== STD) less.air += g - k * sf * load(full, Object.assign({}, c, { rho: STD })) * len;
        sum.mid += g; sum.high += high; sum.base += known * len;
        if (!piece) piece = Object.assign({}, s, { from: at, to: end, g: 0, h: 0 }); piece.g += g; piece.h += high; piece.to = end; at = end;
        if (piece.to - piece.from >= keep - 1e-9) flush();
      }
      flush();
    });
    var town = p.towing ? p.cityGpm * raw(p, full, calm(25), false) : model.cityGpm, hw = p.towing ? p.hwyGpm * raw(p, full, calm(p.refMph), false) : model.hwyGpm, m = p.margin;
    var next = T.restoreModel(Object.assign({}, model, { segs: out, cityGpm: town, hwyGpm: hw, combGpm: p.towing ? 0.55 * town + 0.45 * hw : model.combGpm }));
    if (model._lim) next._lim = model._lim;
    next.load = { lowGal: sum.mid * (1 - m), midGal: sum.mid, highGal: sum.high, baseGal: sum.base, parts: less, otherGal: sum.mid - sum.base - EFFECTS.reduce(function (n, k) { return n + less[k]; }, 0), unknownMi: unk.either, unknown: { hills: unk.hills, wind: unk.wind }, known: p.known, margin: m, notes: p.notes.slice() };
    return next;
  }
  /** The model to check range, reserve and stops with: the high figure while towing, the same model otherwise. */
  function high(model) {
    if (!model || !model.load || !(model.load.margin > 0)) return model;
    var T = root.Trip || (typeof module !== 'undefined' && module.exports ? require('./trip.js') : null), k = 1 + model.load.margin;
    var next = T.restoreModel(Object.assign({}, model, { segs: model.segs.map(function (s) { return Object.assign({}, s, { gpm: s.gpmHigh }); }), cityGpm: model.cityGpm * k, hwyGpm: model.hwyGpm * k, combGpm: model.combGpm * k }));
    if (model._lim) next._lim = model._lim; next.load = model.load; return next;
  }

  var api = { profile: profile, load: load, calm: calm, ratio: ratio, apply: apply, high: high, trailerCdA: trailerCdA, density: density, CONSTANTS: C, EFFECTS: EFFECTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LoadFuel = api;
})(typeof window === 'undefined' ? globalThis : window);
