/* Your cars: EPA numbers (read-only), observed mileage (+ a log with typical speed), tank / battery size, what the car
 * is (powertrain, engine, transmission, drivetrain, tires), and the best-cruising-speed card. Recalls and engine advice are in Advisory (advisory.js).
 * Gas, hybrid, plug-in hybrid, electric and hydrogen fuel-cell cars: an EV's "tank" is its usable battery (kWh) and its
 * mileage is mi/kWh; a fuel-cell car's is its hydrogen tank (kg) and mi/kg. The trip planner works in those units.
 * Loaded after tripui.js; the trip setup page calls Garage.render(...). */
(function () {
  'use strict';
  var A = window.__app, S = A.S, N = A.N, P = A.P, $ = A.$, esc = A.esc, SP = window.Speed;
  var LG = window.FLog || { info: function () {}, debug: function () {}, warn: function () {}, error: function () {} };
  var EPA = 'https://www.fueleconomy.gov/ws/rest/vehicle/';
  var VPIC = 'https://vpic.nhtsa.dot.gov/api/vehicles/';
  function vehicleLabel(c,text){return window.VehicleNames?VehicleNames.display(c,text):String(text||'');}

  // Tank sizes we could confirm from manufacturer spec sheets (no free API publishes tank capacity —
  // fueleconomy.gov and NHTSA's vPIC don't have it). Anything else: type it from the owner's manual.
  // Fuel-cell cars: hydrogen tank in kg.
  var TANKS = [
    { make: /^toyota$/i, model: /^corolla hybrid$/i, from: 2020, to: 2022, gal: 11.4, src: 'Toyota spec' },
    { make: /^toyota$/i, model: /^venza/i, from: 2009, to: 2015, gal: 17.7, src: 'Toyota spec' },
    { make: /^toyota$/i, model: /^mirai/i, from: 2016, to: 2020, gal: 5.0, src: 'Toyota spec' },
    { make: /^toyota$/i, model: /^mirai/i, from: 2021, to: 2030, gal: 5.6, src: 'Toyota spec' },
    { make: /^hyundai$/i, model: /^nexo/i, from: 2019, to: 2030, gal: 6.33, src: 'Hyundai spec' },
    { make: /^honda$/i, model: /^clarity.*fuel/i, from: 2017, to: 2021, gal: 5.46, src: 'Honda spec' },
    { make: /^honda$/i, model: /^cr-v.*fcev/i, from: 2025, to: 2030, gal: 4.3, src: 'Honda spec' }
  ];
  function tankFor(c) {
    var t = TANKS.filter(function (x) { return x.make.test(c.make || '') && x.model.test(c.model || '') && c.year >= x.from && c.year <= x.to; })[0];
    return t || null;
  }
  // U.S. DOT benefit-cost guidance (2026 update, 2024 dollars): value of time for intercity personal trips.

  // ---------- what a car is ----------
  var POWER = { gas: 'Gas engine', diesel: 'Diesel engine', hybrid: 'Hybrid', phev: 'Plug-in hybrid', ev: 'Electric (EV)', h2: 'Hydrogen fuel cell' };
  var ASP = { na: 'Naturally aspirated', turbo: 'Turbocharged', twinturbo: 'Twin-turbo', super: 'Supercharged', both: 'Turbo + supercharged' };
  var TRANS = { auto: 'Automatic', manual: 'Manual', cvt: 'CVT', ecvt: 'eCVT (hybrid)', dct: 'Dual-clutch (DCT)', amt: 'Automated manual', single: 'Single-speed (electric)' };
  var DRIVE = { fwd: 'Front-wheel drive', rwd: 'Rear-wheel drive', awd: 'All-wheel drive', aawd: 'Adaptive AWD (on demand)', '4wd': '4WD (part-time)', '4wdf': '4WD (full-time)' };
  // What a car has, in plain words. key: the name stored on the car (kept for older saves and Advisory); one: only one of a
  // group can be true; for: which powertrains it applies to (engine = anything that burns fuel).
  var FEATURES = [
    { key: 'Active grille shutters', label: 'Active grille shutters', for: 'any',
      q: 'Flaps behind the front grille that close at highway speed so air slips around the car instead of through it, and open when the engine needs cooling. They save a little fuel at speed. You can often see them through the lower grille.' },
    { key: 'Atkinson cycle', label: 'Atkinson-cycle engine', for: 'engine',
      q: 'An engine that holds its intake valves open a little longer, trading some power for efficiency. Common in hybrids, where the electric motor makes up the power.' },
    { key: 'Cylinder deactivation', label: 'Cylinder shut-off (cylinder deactivation)', for: 'engine',
      q: 'When cruising gently, the engine switches off some cylinders to save gas (cylinder deactivation; names include Active Fuel Management, Dynamic Fuel Management, Multi-Displacement System, Variable Cylinder Management). See Advisory for why you might turn it off.' },
    { key: 'Direct injection', label: 'Direct fuel injection (GDI)', for: 'engine',
      q: 'Fuel is sprayed straight into each cylinder. It\'s efficient and powerful. Over many miles, carbon can build up on the intake valves, because fuel no longer washes over them. Engines that also have port injection avoid most of that. (Gasoline direct injection.)' },
    { key: 'Port injection', label: 'Port fuel injection', for: 'engine',
      q: 'Fuel is sprayed into the intake just before each cylinder, where it also keeps the intake valves clean. Some engines have both port and direct injection (dual injection).' },
    { key: 'DOHC', label: 'Camshafts: two per cylinder row (DOHC)', for: 'engine', one: 'cam',
      q: 'The parts that open the valves (camshafts) sit on top of the engine, two per row of cylinders: one for the intake valves and one for the exhaust. Most modern engines are built this way (dual overhead cam).' },
    { key: 'SOHC', label: 'Camshafts: one per cylinder row (SOHC)', for: 'engine', one: 'cam',
      q: 'One camshaft on top of each row of cylinders opens both the intake and exhaust valves (single overhead cam).' },
    { key: 'Pushrod', label: 'Camshafts: one, low in the engine (pushrod, OHV)', for: 'engine', one: 'cam',
      q: 'The camshaft sits low in the engine and opens the valves through long rods. It\'s compact and simple, and common in American V8s (overhead valve).' },
    { key: 'Variable valve timing', label: 'Variable valve timing', for: 'engine',
      q: 'The engine changes when its valves open as it runs, for better power and economy across speeds. Nearly every engine since the 2000s has it.' },
    { key: 'Start-stop', label: 'Engine stop at red lights (start-stop)', for: 'engine',
      q: 'The engine shuts off when the car stops and restarts when you go (automatic start-stop). In a hybrid the engine stopping is part of normal hybrid driving. See Advisory about turning it off on a regular gas car.' },
    { key: 'Regenerative braking', label: 'Regenerative braking', for: 'electric',
      q: 'When you slow down, the electric motor works as a generator and puts energy back in the battery instead of wasting it as brake heat. Your brake pads also last much longer.' },
    { key: 'Heat pump', label: 'Heat pump for cabin heat', for: 'electric',
      q: 'Heats the cabin by moving heat in from outside, like a home heat pump. It uses much less battery than a plain electric heater, which helps winter range.' },
    { key: 'Eco mode', label: 'Eco driving mode', for: 'any',
      q: 'A button or setting that softens the gas pedal and eases off the air conditioning to save fuel. Using it is up to you; it doesn\'t affect the engine\'s life.' }
  ];
  var FEATS = FEATURES.map(function (f) { return f.key; });
  function featApplies(f, c) {
    var p = c.power || 'gas', burns = p !== 'ev', electric = p !== 'gas' && p !== 'diesel';
    return f.for === 'any' || (f.for === 'engine' && burns && p !== 'h2') || (f.for === 'electric' && electric);
  }
  // plain words for the tiles (the stored values stay the same codes)
  var POWER_PLAIN = { gas: 'Gas engine', diesel: 'Diesel engine', hybrid: 'Hybrid (gas + electric)', phev: 'Plug-in hybrid', ev: 'Fully electric', h2: 'Hydrogen fuel cell' };
  var ASP_PLAIN = { na: 'No turbocharger (naturally aspirated)', turbo: 'Turbocharger', twinturbo: 'Two turbochargers (twin-turbo)', super: 'Supercharger', both: 'Turbocharger and supercharger' };
  var DRIVE_PLAIN = { fwd: 'Front-wheel drive (FWD)', rwd: 'Rear-wheel drive (RWD)', awd: 'All-wheel drive (AWD)', aawd: 'All-wheel drive when needed (AWD)', '4wd': 'Part-time four-wheel drive (4WD)', '4wdf': 'Full-time four-wheel drive (4WD)' };
  function transPlain(i) {
    var n = +i.transN || 0;
    return { auto: 'Automatic' + (n ? ', ' + n + ' speeds' : ''), manual: 'Manual' + (n ? ', ' + n + ' speeds' : ''), cvt: 'Automatic, no fixed gears (CVT)', ecvt: 'Hybrid automatic (eCVT)',
      dct: 'Dual-clutch automatic' + (n ? ', ' + n + ' speeds' : '') + ' (DCT)', amt: 'Automated manual' + (n ? ', ' + n + ' speeds' : ''), single: 'Single speed' }[i.trans] || '';
  }
  /** "1.8L Inline 4 Cyl (2ZR-FXE)" -> "1.8-liter 4-cylinder" (+ the engine code for the (?)). */
  function enginePlain(c) {
    var e = String((c.info || {}).engine || ''), m, code = (m = /\(([^)]+)\)/.exec(e)) ? m[1] : '';
    if (kind(c) === 'ev' || /motor/i.test(e)) return { text: e.replace(/\s*\([^)]*\)/, '') || 'Electric motor', code: code };
    var l = (m = /([\d.]+)\s*L/i.exec(e)) ? m[1] : '', cyl = (m = /(?:Inline|Flat|V|W)?\s*(\d+)\s*Cyl|V(\d+)\b|Inline (\d+)|Flat (\d+)/i.exec(e)) ? (m[1] || m[2] || m[3] || m[4]) : '';
    var shape = /\bV\d|V-?shaped|\bV\s*\d/i.test(e) ? ' V' : /flat|opposed|boxer/i.test(e) ? ' flat' : '';
    var t = l ? l + '-liter' + (cyl ? (shape === ' V' ? ' V' + cyl : ' ' + cyl + '-cylinder' + (shape === ' flat' ? ' (flat)' : '')) : '') : e.replace(/\s*\([^)]*\)/, '');
    return { text: t, code: code };
  }
  var TIRES = { allseason: 'All-season', touring: 'Touring (all-season)', lrr: 'Low rolling resistance (eco)', performance: 'Summer / performance', allterrain: 'All-terrain', mud: 'Mud-terrain', winter: 'Winter', allweather: 'All-weather (3PMSF)' };
  var PLUGS = { CCS: 'CCS (Combo 1)', NACS: 'NACS (Tesla)', CHADEMO: 'CHAdeMO' };
  var UNITS = {
    gas: { unit: 'gal', per: 'mpg', cap: 'Tank size (gal)', econ: 'Fuel economy (MPG)', fuelWord: 'Gas', price: '$/gal' },
    ev: { unit: 'kWh', per: 'mi/kWh', cap: 'Usable battery (kWh)', econ: 'Efficiency (mi/kWh)', fuelWord: 'Charge', price: '$/kWh' },
    h2: { unit: 'kg', per: 'mi/kg', cap: 'Hydrogen tank (kg)', econ: 'Fuel economy (mi/kg)', fuelWord: 'Hydrogen', price: '$/kg' }
  };
  var DIESEL_UNITS = Object.assign({}, UNITS.gas, { fuelWord: 'Diesel' });
  function kind(c) { c = c || car(); return c && c.power === 'ev' ? 'ev' : c && c.power === 'h2' ? 'h2' : 'gas'; }
  function units(c) { c=c||car();return c.power==='diesel'?DIESEL_UNITS:UNITS[kind(c)]; }
  function unit() { return units().unit; }
  /** The plugs (station-finder names) this EV can use, counting an adapter it carries. */
  function plugs(c) {
    c = c || car(); var p = c.plug || 'CCS', out = { CCS: ['J1772COMBO'], NACS: ['TESLA'], CHADEMO: ['CHADEMO'] }[p] || ['J1772COMBO'];
    if (c.adapter && p === 'CCS') out = out.concat(['TESLA']);
    if (c.adapter && p === 'NACS') out = out.concat(['J1772COMBO']);
    return out;
  }
  /** Miles on a full tank / charge at highway mileage (yours if you've logged it, else the EPA's). */
  function rangeHwy(c) { c = c || car(); return obsHwy(c) > 0 && +c.tank > 0 ? obsHwy(c) * +c.tank : 0; }
  /** Miles on a full tank / charge as trip plans count them: combined mileage (yours where logged) on the same energy
   *  basis as the tank (an EV pack's usable kWh uses battery-side efficiency), so with EPA numbers it matches EPA's range. */
  function rangeFull(c) { c = c || car(); var m = carModel(c).comb; return m > 0 && +c.tank > 0 ? m * +c.tank : 0; }
  function rangeTile(c) {
    var r = rangeFull(c), U = units(c), ev = kind(c) === 'ev', mine = +c.obs.hwy > 0 || +c.obs.city > 0;
    if (!(r > 0)) return '';
    var q = '<b>Range</b>: how far a full ' + (ev ? 'charge' : 'tank') + ' goes in mixed driving: ' + r2(+c.tank) + ' ' + U.unit + (c.tankSrc ? ' (' + esc(c.tankSrc) + ')' : '') + ' at ' + (mine ? 'your logged mileage' : 'the EPA combined rating') + '.' +
      (ev && c.epa && c.epa.range > 0 ? ' The EPA rates this car at ' + c.epa.range + ' mi.' + (!mine && r < c.epa.range * .95 ? ' This is lower because the EPA measures energy at the wall plug, charging losses included, and Gasket counts the battery capacity here against those figures. That errs on the safe side; pick the car\'s battery pack under Energy & charging estimates for the exact match.' : '') : '') +
      ' Steady highway driving at 70+ mph goes less far; trip plans work out each road\'s speed and the weather' + (ev ? ', and charge each stop only as much as the trip needs (usually below 80%, where charging slows), so stops come well before this' : '') + '.';
    return '<div class="rng"><b>' + Math.round(r) + A.qBtn(q) + '</b><span>Range, mi</span></div>';
  }
  /** Miles on a full tank / charge, from your mileage (or the EPA's) and the tank size. */
  function rangeMi(c) { c = c || car(); var m = obsHwy(c) && obsCity(c) ? harm(obsCity(c), obsHwy(c)) : 0; return m > 0 && +c.tank > 0 ? m * +c.tank : (c.epa && +c.epa.range) || 0; }

  // ---------- data ----------
  /** Adds demo vehicles (ids; none given = the setup walkthrough's four). Trip settings and templates are never touched. */
  function installDemo(ids){var added=0;DemoCars.create(ids||DemoCars.STARTER).forEach(function(c){if(S.cars.some(function(x){return x.id===c.id;}))return;S.cars.push(c);added++;});if(!S.carId&&S.cars.length)S.carId=S.cars[0].id;if(added){LG.info('car','Demo vehicles added',{added:added});changed();draw();}return added;}
  function addDuallyDemo(){return installDemo(['demo-ram3500']);}
  function isDemo(c){return !!c&&c.demoMileage===true&&/^demo-/.test(c.id);}
  /** Removes demo vehicles only (ids; none given = all of them). The caller asks first. */
  function removeDemo(ids){
    var before=S.cars.length;S.cars=S.cars.filter(function(c){return !(isDemo(c)&&(!ids||ids.indexOf(c.id)>=0));});var gone=before-S.cars.length;if(!gone)return 0;
    if(!S.cars.some(function(c){return c.id===S.carId;})){S.carId=S.cars.length?S.cars[0].id:'';editing=false;editSnap=null;}
    LG.info('car','Demo vehicles removed',{removed:gone});draw();changed();return gone;
  }
  // demos an older version added: the ones nobody edited get today's data, once every script is loaded (they need climate.js)
  document.addEventListener('DOMContentLoaded',function(){var done=window.DemoCars?DemoCars.upgrade(S.cars):[];if(done.length){LG.info('car','Demo vehicles updated',{cars:done});save();}});
  function seedInfo(id) {
    if (id === 'corolla20') return { engine: '1.8L Inline 4 Cyl (2ZR-FXE)', asp: 'na', trans: 'ecvt', drive: 'fwd', features: ['Atkinson cycle', 'Port injection', 'Variable valve timing', 'DOHC', 'Regenerative braking'] };
    if (id === 'venza12') return { engine: '3.5L V6 (2GR-FE)', asp: 'na', trans: 'auto', transN: 6, drive: 'fwd', features: ['Port injection', 'Variable valve timing', 'DOHC'] };
    return {};
  }
  if (!Array.isArray(S.cars)) {
    S.cars = [];
    var old = S.car;
    if (old && old.name) {     // keep a car set up in an earlier version
      S.cars.unshift({ id: 'c' + Date.now(), name: old.name, epa: { city: old.city, hwy: old.hwy, comb: old.comb, fuel: old.epaFuel || '' },
        type: 'car', grade: old.grade || '', tank: old.tank, tankSrc: 'you entered it',
        obs: old.adjustPct && old.adjustPct !== 100 ? { city: r1(old.city * old.adjustPct / 100), hwy: r1(old.hwy * old.adjustPct / 100) } : {}, entries: [] });
    }
    S.carId = S.cars.length?S.cars[0].id:'';
  }
  // cars saved before 3.25: powertrain, trim and the details tile
  S.cars.forEach(function (c) {
    // Upgrade only the old demo's forced default, never a later user choice.
    if(c.demoSet===1){c.demoSet=2;if(c.picMode==='doodle')c.picMode='';}
    // 0.0.150: the demo trailers' tires got their type (for the fuel rating), only where none was picked
    if(c.id==='demo-ram3500'&&c.tires&&!c.demoTrailerTypes){c.demoTrailerTypes=1;(c.tires.trailers||[]).forEach(function(tr){if(/^demo-/.test(tr.id)&&!tr.type)tr.type='Trailer';});Object.keys(c.tires.corners||{}).forEach(function(k){var x=c.tires.corners[k];if(/^demo-cargo:/.test(k)&&x&&!x.type&&!x.model)x.type='Trailer';});}
    c.obs = c.obs || {}; c.entries = c.entries || [];
    if (!c.power) c.power = /electric/i.test(c.epa && c.epa.fuel || '') ? 'ev' : /hydrogen/i.test(c.epa && c.epa.fuel || '') ? 'h2' : c.type === 'hybrid' ? 'hybrid' : 'gas';
    if(c.power==='gas'&&(c.grade==='diesel'||/diesel/i.test(c.epa&&c.epa.fuel||'')))c.power='diesel';
    if (c.trim == null) c.trim = '';
    else c.trim = String(c.trim).replace(/\s*\b(?:End\s*:\s*)?GASKET DONE\b\.?\s*$/i, '').trim();   // 0.0.418: a trim list caught Brave's completion marker
    if (!c.info) c.info = seedInfo(c.id);
    // 0.0.51: where each detail came from (vin / epa: confirmed; user: you set it)
    if (!c.info.src) c.info.src = {};
    if (!c.info.featSrc) c.info.featSrc = {};
    // 0.0.53: the tire fields moved to their own card
    if (!c.tires && (c.info.tireType || c.info.tire)) c.tires = { type: TIRES[c.info.tireType] || '', model: c.info.tire || '', tread: { mode: 'miles', miles: '', rotated: '' } };
  });
  S.speed = Object.assign({ min: 55, max: 84, price: '' }, S.speed || {});

  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }
  var emptyCar={id:'',name:'',type:'car',power:'gas',obs:{},entries:[],info:{},epa:null};
  function car() { return S.cars.filter(function (c) { return c.id === S.carId; })[0] || S.cars[0] || emptyCar; }
  function addCar(){var previous=S.carId,nc={id:'c'+Date.now(),addMode:'fuel',name:'',trim:'',type:'car',power:'gas',grade:'',tank:'',tankSrc:'',obs:{},entries:[],epa:null,info:{}};S.cars.push(nc);S.carId=nc.id;editing=true;editSnap={id:nc.id,before:JSON.stringify(nc),previous:previous,isNew:true};draw();changed();}
  function harm(city, hwy) { return 1 / (0.55 / city + 0.45 / hwy); }
  function obsCity(c) { return +c.obs.city > 0 ? +c.obs.city : (c.epa && c.epa.city) || 0; }
  function obsHwy(c) { return +c.obs.hwy > 0 ? +c.obs.hwy : (c.epa && c.epa.hwy) || 0; }
  function hasEpa(c) { return c.epa && c.epa.city > 0 && c.epa.hwy > 0; }
  function pctOf(c) { return hasEpa(c) ? Math.round(harm(obsCity(c), obsHwy(c)) / harm(c.epa.city, c.epa.hwy) * 100) : 100; }
  /** What the trip planner uses: your observed numbers where you have them, else the EPA's (miles per gal / kWh / kg). */
  function carModel(c) {
    c=c||car();var k = kind(c), city = obsCity(c) || (k === 'ev' ? 3.5 : k === 'h2' ? 65 : 25), hwy = obsHwy(c) || (k === 'ev' ? 3.0 : k === 'h2' ? 60 : 33);
    var comb = hasEpa(c) && c.epa.comb ? c.epa.comb * harm(city, hwy) / harm(c.epa.city, c.epa.hwy) : harm(city, hwy);
    // EPA label kWh are measured at the wall (charging losses included); a pack's published usable kWh is measured at
    // the battery. With the battery-side usable capacity, put EPA efficiencies on the same basis using the label's own
    // range: usable / (range × kWh per mile) = battery kWh per wall kWh. Observed (typed) efficiencies are left as entered.
    var b = k === 'ev' ? batteryBasis(c) : 1;
    if (b !== 1) { if (!(+c.obs.city > 0)) city /= b; if (!(+c.obs.hwy > 0)) hwy /= b; if (!(+c.obs.city > 0) && !(+c.obs.hwy > 0)) comb /= b; else comb = harm(city, hwy); }
    // 0.0.424: the tires on the car against the factory tires the EPA rating was measured on (only for efficiencies
    // that come from the EPA: your own logged ones were driven on your tires already).
    var tr = tireEffect(c), typedC = +(c.obs || {}).city > 0, typedH = +(c.obs || {}).hwy > 0, tc = typedC ? 1 : tr.city, th = typedH ? 1 : tr.hwy;
    if (tc !== 1 || th !== 1) { city *= tc; hwy *= th; comb = typedC || typedH ? harm(city, hwy) : comb * tr.comb; }
    return { city: city, hwy: hwy, comb: comb, adjustPct: 100, kind: k, batteryBasis: b, tires: tr };
  }
  /** Mileage multipliers for the car's tires: {ratio (rolling resistance vs factory), city, hwy, comb} (all 1 when the
   *  tires aren't known). Gas, hybrid and hydrogen: fuel use changes by 0.10 (city) / 0.18 (highway) × the rolling
   *  resistance change (TRB SR 286). EVs: the change goes into the road-load rolling term (A) of the car's EPA coast-down
   *  curve (else a typical EV's), so it counts for more at low speed, where rolling is a bigger share. */
  var tireMemo = { key: null, v: null };
  function tireEffect(c) {
    var none = { ratio: 1, city: 1, hwy: 1, comb: 1, known: false };
    if (!c || !c.tires || !window.Tires || !Tires.rr || !window.TireMath) return none;
    var k = kind(c), key = k + '|' + JSON.stringify(c.tires) + '|' + ((c.info || {}).drive || '') + '|' + (c.year || '') + '|' + (c.model || '');
    if (tireMemo.key === key) return tireMemo.v;
    var r = null; try { r = Tires.rr(c); } catch (e) { r = null; }
    var out = none;
    if (r && r.ratio > 0 && Math.abs(r.ratio - 1) > 1e-6) {
      if (k === 'ev') {
        var rl = (c.entryMode !== 'custom' && window.RoadLoad && RoadLoad.forCar(c)) || (window.Propulsion && Propulsion.ROAD_MEDIAN) || { a: 28.73, b: 0.2653, c: 0.02015 };
        var per = function (a, v) { return ((a + rl.b * v + rl.c * v * v) * 4.44822 * v * 0.44704 / 1000 / 0.85 + 1.2) / v; };
        var city = per(rl.a, 25) / per(rl.a * r.ratio, 25), hwy = per(rl.a, 61) / per(rl.a * r.ratio, 61);
        out = { ratio: r.ratio, city: city, hwy: hwy, comb: 1 / (0.55 / city + 0.45 / hwy), known: true, n: r.n, of: r.of };
      } else { var m = TireMath.rrMileage(r.ratio); out = { ratio: r.ratio, city: m.city, hwy: m.hwy, comb: m.comb, known: true, n: r.n, of: r.of }; }
    }
    tireMemo = { key: key, v: out };
    return out;
  }
  /** EV energy-model inputs: the car's EPA road-load (coast-down) coefficients, and whether its efficiencies are the EPA
   *  label's (referenced to 65 mph in Propulsion) rather than typed observations (referenced to the route speed). */
  function evEnergy(c){c=c||car();if(kind(c)!=='ev')return {};var rl=c.entryMode!=='custom'&&window.RoadLoad?RoadLoad.forCar(c):null,tr=tireEffect(c);
    if(tr.known&&!rl&&window.Propulsion)rl=Object.assign({typical:true},Propulsion.ROAD_MEDIAN);
    return {roadLoad:rl?{a:rl.a*(tr.known?tr.ratio:1),b:rl.b,c:rl.c,typical:!!rl.typical}:null,labelAnchor:hasEpa(c)&&!(+(c.obs||{}).hwy>0)};}
  /** Battery kWh delivered per wall kWh implied by the EPA label for this car's established pack; 1 when not applicable. */
  function batteryBasis(c){var cc=c&&c.addMode!=='custom'&&kind(c)==='ev'&&window.ChargeCurve?ChargeCurve.selected(c):null;if(!cc||!cc.pack||!(cc.usable>0)||+c.tank!==cc.usable||!c.epa||!(c.epa.range>0)||!c.epa.kwh||!(c.epa.kwh.comb>0))return 1;
    var r=cc.usable/(c.epa.range*c.epa.kwh.comb/100);return r>=.75&&r<=1?r:1;}
  function grade() { var k = kind(); return k === 'ev' ? 'electric' : k === 'h2' ? 'hydrogen' : car().grade || S.grade || 'regular'; }
  function tank() { return +car().tank || (kind() === 'ev' ? 60 : kind() === 'h2' ? 5.6 : 14); }
  function save() { A.save(); }
  function fmtPer(v) { return kind() === 'gas' ? Math.round(v) : (Math.round(v * 10) / 10).toFixed(1); }

  // ---------- page ----------
  var host = null, speedHost = null, onChange = function () {}, editing = false, call = null, epaOpen = false,editSnap=null;
  var epaPending=new WeakSet(),epaEpoch=new WeakMap();
  // 0.0.655 (owner, 2025 RAV4 PHEV): the editor can be rebuilt while a pick is loading (another page opened over it and
  // closed): it used to come back from the car's saved identity (none yet for a new car), with blank menus, and the
  // record that then arrived was dropped without a word. The picks not yet applied are kept here: [year, make, model,
  // EPA id, engine / transmission label], so a rebuilt editor shows them and refills its menus.
  var epaPicks=new WeakMap();
  function notePicks(c){var v=['eYear','eMake','eModel','eOpt'].map(function(id){var el=$(id);return el?el.value:'';});if(!v[0]){epaPicks.delete(c);return;}var o=$('eOpt');v.push(o&&o.selectedOptions[0]&&o.value?o.selectedOptions[0].text:'');epaPicks.set(c,v);}
  function epaInvalidate(c){epaEpoch.set(c,(epaEpoch.get(c)||0)+1);epaPending.delete(c);if(typeof epaPicks!=='undefined')epaPicks.delete(c);if(epaBusy.delete(c))drawEpaBusy(c);}   // another type / VIN / identity: the kept picks go too
  function editorOk(c){return !!c&&Number.isFinite(Number(c.tank))&&Number(c.tank)>0&&identityOk(c)&&trimOk(c)&&!VehicleUse.missing(c).length&&(!c.addMode||kind(c)!=='ev'||!!ChargeCurve.selected(c));}
  /** Trim is required (it can change the tank size), except for a custom car known only by its name. */
  function trimNeeded(c){return !!c&&!VehicleUse.commercial(c)&&!(c.entryMode==='custom'&&!(c.year&&c.make&&c.model));}
  function trimOk(c){return !trimNeeded(c)||c.noTrim===true||!!String(c.trim||'').trim();}
  /** 0.0.356 (owner): some cars really have no trim; a checkbox above the trim menu says so (the tank / DC lookups then ask without one). */
  function setNoTrim(c,on){on=!!on;if(!!c.noTrim===on)return;if(on){c.noTrim=true;delete trimOther[c.id];}else delete c.noTrim;var had=String(c.trim||'');c.trim='';LG.info('car','No trim '+(on?'checked':'unchecked'));
    if(kind(c)==='gas'&&(had||c.tankSrc!=='you entered it')){c.tank='';c.tankSrc='';c.tankLookup=null;}
    if(kind(c)==='ev'&&c.dcKwSrc!=='you entered it'){c.dcKw='';c.dcKwSrc='';c.dcKwLookup=null;}
    draw();changed();if(on&&kind(c)==='gas'&&tankKey(c))tankFind(c,false);if(on&&kind(c)==='ev'&&tankKey(c))dcFind(c,false);}
  function identityOk(c){
    if(!c)return false;
    if(VehicleUse.commercial(c)&&c.useType)return !!(c.year&&c.make&&c.model);
    if(c.entryMode==='custom')return !!(c.year&&c.make&&c.model||String(c.name||'').trim()||String(c.nick||'').trim());
    if(!c.year||!c.make||!c.model||!c.epaId||!hasEpa(c)||epaPending.has(c)||matching)return false;
    if(editing&&ed&&ed.pg.isConnected){var ids=['eYear','eMake','eModel','eOpt'],want=[c.year,c.make,c.model,c.epaId];return ids.every(function(id,i){var el=$(id);return el&&el.value&&String(el.value).toLowerCase()===String(want[i]).toLowerCase();});}
    return true;
  }
  function editorGate(c){if(car()!==c)return;var b=$('gSave');if(b)b.disabled=!editorOk(c);}
  // the VIN is the car's identity: dots like a password until you tap the eye
  var vinShown = false;
  var EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.3 2 2 3.3l3.1 3.1C3.4 7.8 2.2 9.8 1.5 12c1.2 2.7 5 7 10.5 7 1.8 0 3.4-.4 4.8-1.2l3.9 3.9 1.3-1.3L3.3 2zM12 16.5A4.5 4.5 0 0 1 7.5 12c0-.8.2-1.6.6-2.2l1.5 1.5c-.1.2-.1.5-.1.7a2.5 2.5 0 0 0 3.2 2.4l1.5 1.5c-.7.4-1.4.6-2.2.6zm10.5-4.5c-.7-1.6-2.2-3.7-4.4-5.2A11 11 0 0 0 12 5c-1.3 0-2.6.2-3.7.6l2.1 2.1c.5-.1 1-.2 1.6-.2a4.5 4.5 0 0 1 4.5 4.5c0 .6-.1 1.1-.3 1.6l2.9 2.9c1.6-1.3 2.8-2.9 3.4-4.5z"/></svg>';
  var epaStay = null;   // the car whose EPA lookup you have open: it stays open across redraws until you close it
  function render(carEl, speedEl, changed, nativeCall) {
    host = carEl; onChange = changed || onChange; call = nativeCall || call;
    if (speedEl && speedEl !== host && speedEl.parentNode) speedEl.remove();   // the speed card lives inside the garage now
    draw();
  }
  function changed() { save(); onChange(); drawSpeed(); try { window.dispatchEvent(new Event('garagechange')); } catch (e) { } }

  var drawing = false;
  // 0.0.357: a redraw while a finger is down replaces the button under it, so the tap is lost (a typed trim's blur
  // redrew the editor under "This car has no trim"; Brave / photo answers landing mid-tap did the same to Remove).
  // Wait for the tap to finish (its click, or 400 ms after the finger lifts; 1.5 s at most) and redraw then.
  // Lines in the editor that come and go (what's loading, the EPA note) move what's below them: they wait too (afterTap).
  // A touch's click comes a little after the finger lifts: until it does (400 ms at most) the tap isn't finished either (lifted).
  // window.__tapMax, __tapGap (tests): a slow test machine can hold its press longer than a person does.
  var ptrDown = 0, tapWait = null, tapSince = 0, lifted = 0;
  function tapMax() { return window.__tapMax || 1500; }
  function tapDone() { if (ptrDown || !tapWait) return; var t = tapWait; tapWait = null; clearTimeout(t.timer); setTimeout(function () { if (t.draw) draw(); t.fns.forEach(function (f) { f(); }); }, 0); }
  function tapGap() { return window.__tapGap || 400; }
  function tapping() { return ptrDown ? Date.now() - tapSince < tapMax() : !!lifted && Date.now() - lifted < tapGap(); }
  function tapHold() { return tapWait || (tapWait = { fns: [], timer: setTimeout(function () { ptrDown = 0; tapDone(); }, Math.max(0, ptrDown ? tapMax() - (Date.now() - tapSince) : tapGap() - (Date.now() - lifted))) }); }
  function afterTap(fn) { if (tapping()) tapHold().fns.push(fn); else fn(); }
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', function () { ptrDown++; tapSince = Date.now(); lifted = 0; }, true);
    ['pointerup', 'pointercancel'].forEach(function (k) { document.addEventListener(k, function (e) { ptrDown = Math.max(0, ptrDown - 1); lifted = !ptrDown && k === 'pointerup' && e.pointerType === 'touch' ? Date.now() : 0; if (!ptrDown && tapWait) { clearTimeout(tapWait.timer); tapWait.timer = setTimeout(tapDone, tapGap()); } }, true); });
    document.addEventListener('click', function () { lifted = 0; }, true);   // first, so what the click itself draws isn't held back
    document.addEventListener('click', function () { if (!ptrDown && tapWait) setTimeout(tapDone, 0); });
  }
  function draw() {
    if (tapping() && host && host.isConnected) { tapHold().draw = true; return; }
    if(window.VisualDiagnostics)VisualDiagnostics.redraw('garage');
    if (matching) { drawLater = true; return; }   // a VIN match is filling the pickers: redraw once it's done
    if (!host || !host.isConnected || drawing) return;
    drawing = true;
    // Moving a live EPA grid out and back in restarts CSS animations unless the transient
    // class is removed first. Keep its persistent error outline, never replay its blink.
    if(ed&&ed.body)ed.body.querySelectorAll('.vin-lookup-pulse').forEach(function(el){el.classList.remove('vin-lookup-pulse');});
    // A photo or lookup can finish between a details click and its queued toggle event.
    // Preserve the live element's state before replacing the Garage markup.
    if($('gObs'))obsOpen=$('gObs').open;
    if($('gInfo'))infoOpen=$('gInfo').open;
    if($('gTires'))tiresOpen=$('gTires').open;
    if($('gClimate'))climOpen=$('gClimate').open;
    // the year / make / model / engine pickers you (or a VIN) already filled: kept as they are, not emptied and filled
    // again one by one (each step waits on the EPA, so the boxes flickered and could end up half-filled)
    // (also a filled year list with nothing picked yet: rebuilding it emptied the menu and asked the EPA again)
    var grid = $('eYear') && ($('eYear').value || $('eYear').dataset.epaMenu === '1') && $('eYear').closest('.epa-grid'), keepFor = S.carId;
    var typed = vinTyped(), half = halfTyped();
    try { settle(host); if (ed && ed.body) settle(ed.body); draw0(); } finally { drawing = false; }
    if (typed) typed(); half();
    if (vinNote && vinNote.id === S.carId && vinNote.vin === car().vin && $('gUse') && !VehicleUse.commercial(car())) vMsg(vinNote.html);
    var fresh = grid && keepFor === S.carId && $('eYear') && $('eYear').closest('.epa-grid');
    if (fresh) fresh.replaceWith(grid);
    if(editing&&!matching)bindEpa(car());
    syncVinUi(car());
    editorGate(car());
  }
  /** The VIN box's text is only saved by Look up. A redraw (a photo, a recall or tire answer) keeps what you typed, where you
   *  were in it, and why its lookup failed. Text that was drawn, not typed, isn't kept: that VIN may be off the car by now. */
  /** Every other box: what you're in the middle of typing isn't saved until you leave the box, and a lookup's answer redraws
   *  the editor whenever it lands. The text, the cursor and the saving on leaving are kept. (0.0.674: a tank size typed while
   *  Brave was still asked about it was lost, and Save stayed off.) The charging curve's boxes have no id, only their percentage.
   *  A new mileage log entry is saved by its button, so all of it is kept until then, also the boxes you've left. */
  if (typeof document !== 'undefined') {
    document.addEventListener('input', function (e) { if (e.target && e.target.tagName === 'INPUT') e.target.__typing = true; }, true);
    // a redraw takes the focus out of the box, which would save the half-typed text ("1" of 18.5): not that change
    document.addEventListener('change', function (e) { if (!e.target) return; if (e.target.__held) { e.stopImmediatePropagation(); return; } e.target.__typing = false; }, true);
  }
  var LOG_ENTRY = ['lMpg', 'lKind', 'lSpeed', 'lDate'];
  function halfTyped() {
    var id = S.carId, list = [];
    LOG_ENTRY.forEach(function (k) { var el = $(k), first = el && (el.options ? el.options[0].value : el.defaultValue); if (el && !el.__typing && document.activeElement !== el && el.value !== first) list.push({ el: el, at: '#' + k, v: el.value, entry: true }); });
    [host, ed && ed.body].forEach(function (box) { if (box) box.querySelectorAll('input[id], [data-dc-pct]').forEach(function (el) {
      var on = document.activeElement === el; if (!el.__typing && !on || el.id === 'gVin' || !/^(text|number|date)$/.test(el.type)) return;
      el.__held = true; var a = null, b = null; try { a = el.selectionStart; b = el.selectionEnd; } catch (e) { }
      list.push({ el: el, at: el.id ? '#' + el.id : '[data-dc-pct="' + el.dataset.dcPct + '"]', v: el.value, typed: el.__typing, on: on, a: a, b: b });
    }); });
    return function () {
      list.forEach(function (x) { if (x.el.isConnected) x.el.__held = false; });   // a box the redraw didn't replace saves again
      if (S.carId === id) list.forEach(function (x) {
        var el = document.querySelector(x.at); if (!el || el.disabled || el.readOnly) return;
        if (x.entry) { el.value = x.v; return; }
        // the browser only reports a change typed into this very box: say it on leaving
        if (x.typed) { el.value = x.v; el.__typing = true; el.addEventListener('blur', function () { if (el.__typing && el.isConnected) el.dispatchEvent(new Event('change', { bubbles: true })); }, { once: true }); }
        if (x.on) { el.focus({ preventScroll: true }); if (x.a != null) try { el.setSelectionRange(x.a, x.b); } catch (e) { } }
      });
    };
  }
  var vinNote = null;   // "this VIN is a semi: choose Commercial", kept through redraws while it's true
  function vinTyped() {
    var el = $('gVin'), id = S.carId; if (!el || !editing || el.value === el.defaultValue) return null;
    var v = el.value, on = document.activeElement === el, a = el.selectionStart, b = el.selectionEnd, m = $('vMsg'), html = m ? m.innerHTML : '', err = !!m && m.classList.contains('err');
    return function () {
      var now = $('gVin'), c = car(); if (!now || S.carId !== id) return;
      if (!c.vin || v.trim().toUpperCase() !== c.vin) { now.value = v; if (html) vMsg(html, err); }
      if (on) { now.focus({ preventScroll: true }); try { now.setSelectionRange(a, b); } catch (e) { } }
    };
  }
  // Your car (the buttons; details behind Edit), best cruising speed, fuel economy, observed mileage, about this car.
  var obsOpen = false, infoOpen = false, tiresOpen = false, climOpen = false;
  var EPA_Q = {
    city: '<b>EPA city</b>: a lab test of stop-and-go driving — about 11 miles averaging 21 mph (top speed 56), with frequent stops and idling. Since 2008 it\'s adjusted for A/C, cold starts and harder acceleration.',
    hwy: '<b>EPA highway</b>: a lab test of rural and interstate driving — about 10 miles averaging 48 mph (top speed 60), no stops. Steady 70+ mph cruising uses more than this.',
    comb: '<b>EPA combined</b>: 55% city and 45% highway. Trip plans start from these numbers, then use your logged mileage and the speeds on your route. Source: fueleconomy.gov.',
    ev: ' The EPA rates EVs in kWh per 100 miles (from the wall, so charging losses count): 100 ÷ that = miles per kWh. Cold weather, heat and speed change it a lot more than on a gas car.',
    h2: ' For fuel-cell cars the EPA\'s MPGe is miles per kg of hydrogen (1 kg holds about the energy of a gallon of gas).'
  };
  function draw0() {
    if(!S.cars.length){editing=false;drawEditor(null);host.innerHTML='<div class="card g-car"><h3>Your vehicles</h3><p class="lead small keep">No vehicles yet. Add your own vehicle to start planning a trip.</p><button type="button" class="btn primary" data-car="+">Add your first vehicle</button></div>';host.querySelector('[data-car="+"]').onclick=addCar;speedHost=null;return;}
    var c = car(), U = units(c), k = kind(c);
    if(editing&&(!editSnap||editSnap.id!==c.id))editSnap={id:c.id,before:JSON.stringify(c),previous:S.carId};
    // the car's editor is its own submenu: the tile keeps the picture (its ids live in one place at a time)
    var h = '<div class="card g-car"><div class="g-top"><h3>Your car</h3>' +
      // in the heading's row, at its right (owner), each button as wide as its words: Edit car, Reorder cars (2+ cars) and + Add car
      '<div class="g-edit-row' + (S.cars.length > 1 ? '' : ' solo') + '"><button type="button" class="btn tonal sm" id="gEdit">Edit car</button>' + (S.cars.length > 1 ? '<button type="button" class="btn tonal sm" id="gOrder">Reorder cars</button>' : '') + '<button type="button" class="btn primary sm g-add" data-car="+">+ Add car</button></div></div>' + (editing ? '' : carousel(c));
    h += '<section class="g-econ g-car-section"><h4>' + U.econ + '</h4>';
    if (hasEpa(c)) {
      var kwh = k === 'ev' && c.epa.kwh, tile = function (v, label, q, w) { return '<div><b>' + fmtPer(v) + A.qBtn(q + (EPA_Q[k] || '') + (kwh && kwh[w] ? ' EPA label: ' + kwh[w] + ' kWh per 100 mi.' : '')) + '</b><span>' + label + '</span></div>'; };
      h += '<div class="epa-tiles">' + tile(c.epa.city, 'City', EPA_Q.city, 'city') + tile(c.epa.hwy, 'Highway', EPA_Q.hwy, 'hwy') +
        tile(c.epa.comb || harm(c.epa.city, c.epa.hwy), 'Combined', EPA_Q.comb, 'comb') + rangeTile(c) + '</div>';
    } else h += '<p class="lead small keep">No EPA rating. Enter your observed mileage below.</p>';
    if (c.phev) h += '<p class="lead small keep phev-line" id="gPhevLine">' + esc(phevMsg(c.phev)) + '</p>';
    else if (PHEV.offerable(c)) h += phevOffer('tile');
    h += '</section><details class="g-obs g-info g-car-section" id="gInfo"' + (infoOpen ? ' open' : '') + '><summary>About this car<button type="button" class="btn tonal sm sum-edit" id="gInfoEdit">Edit</button></summary>' + infoView(c);
    if(c.demoMileage)h += '<p class="lead small keep demo-data-note" style="color:var(--warn)">A demo vehicle, not yours: don’t plan a real drive with its size, weight or mileage.</p>'+(c.demoMpg?'<p class="lead small keep">Mileage: '+esc(c.demoMpg)+'</p>':'');
    if(c.demoFeatures)h+='<p class="lead small keep">Good for trying: '+esc(c.demoFeatures)+'</p>';
    h += '</details></div><div class="card spd" id="tSpeed"></div>';
    h += '<details class="card g-obs" id="gObs"' + (obsOpen ? ' open' : '') + '><summary>Observed mileage</summary>' + obsPanel(c) + '</details>';
    h += '<details class="card g-obs g-tires" id="gTires"' + (tiresOpen ? ' open' : '') + '><summary><span>Tires<small id="gTiresLine">' + (window.Tires ? Tires.summaryHtml(c) : '') + '</small></span></summary><div id="gTiresIn"></div></details>';
    h += '<details class="card g-obs g-clim" id="gClimate"' + (climOpen ? ' open' : '') + '><summary><span>Climate control</span></summary><div id="gClimIn"></div></details>';
    host.innerHTML = h;
    drawEditor(c);
    restoreEMsg();
    speedHost = $('tSpeed');
    $('gObs').addEventListener('toggle', function () { if(this.isConnected)obsOpen = this.open; });
    if ($('tEpa')) $('tEpa').addEventListener('toggle', function () { if(this.isConnected)epaStay = this.open ? c.id : null; });
    $('gInfo').addEventListener('toggle', function () { if(this.isConnected)infoOpen = this.open; });
    $('gTires').addEventListener('toggle', function () { if(this.isConnected)tiresOpen = this.open; });
    $('gClimate').addEventListener('toggle', function () { if(this.isConnected)climOpen = this.open; });
    if (window.Climate) Climate.render($('gClimIn'), function () { try { window.dispatchEvent(new Event('garagechange')); } catch (e) { } });
    if (window.Tires) Tires.render($('gTiresIn'), call, function () { var l = $('gTiresLine'); if (l) l.innerHTML = Tires.summaryHtml(c); try { window.dispatchEvent(new Event('garagechange')); } catch (e) { } });
    bind(c);
    drawSpeed();
    setTimeout(function () { tankAuto(car()); dcAuto(car()); }, 0);
  }
  // ---------- the tank size, from Brave Search's AI answer ----------
  // A gas or hybrid car with no tank size gets it looked up once, in the hidden window: Brave Search with its AI answer,
  // "<year make model trim> fuel tank capacity in gallons?". The number fills the box (marked as Brave's answer, to
  // check). On failure, offer the real Brave verification page and read the answer after the user's check.
  // A known capacity can still be entered without a search.
  // ---------- trims: a list to pick from (Brave Search's answer, plus Fuel API's when its key is set) ----------
  var trimMem = {}, trimOther = {}, TRIM_DAYS = 30, TRIM_V = 'v6|';   // v6: drop lists whose last trim kept a full stop; v5: drop lists that caught Brave's "End: GASKET DONE." marker
  // 0.0.653 (owner, 2025 RAV4 PHEV): the trims were asked as soon as the model was picked, then the EPA record made the car
  // a "…PHEV Hybrid" (tankKey's Hybrid) and the answer was filed under the other name: no menu until No trim went on and
  // off. A model's trims don't depend on its engine, so the key is just year / make / model.
  function trimKey(c) { return c && c.year && c.make && c.model ? [c.year, c.make, TrimMath.modelName(c.model)].join(' ').replace(/\s+/g, ' ').trim() : ''; }
  /** A new car before its engine / transmission is picked has no model yet: its trims come from the picked menus. */
  function trimCar(c) {
    if (!c || c.model || c.entryMode === 'custom' || !editing || car() !== c) return c;
    var y = $('eYear'), mk = $('eMake'), md = $('eModel');
    return y && mk && md && y.value && mk.value && md.value ? Object.assign({}, c, { year: +y.value, make: mk.value, model: md.value }) : c;
  }
  function trimUrl(c) {
    var w = trimKey(c).split(' '), q = function () { return 'What are all the trim levels of the ' + w.join(' ') + '? Answer with "Trims:" then each trim name, separated by commas.'; };
    while (w.length > 3 && (q().split(/\s+/).length > 50 || q().length > 400)) w.pop();   // Brave's query limits (see tires.js braveFit)
    return BraveLookup.url(q());
  }
  /** What's known about this model's trims: {list, busy, failed}, from memory or the KV cache. */
  function trimState(c) {
    var k = trimKey(c); if (!k) return null;
    if (!trimMem[k]) { try { var o = A.KV.get('trims', TRIM_V + k); if (o && o.v && Date.now() - o.v.t < (o.v.failed ? 6 * 3600e3 : TRIM_DAYS * 864e5)) trimMem[k] = o.v; } catch (e) { } }
    return trimMem[k] || null;
  }
  function trimList(c) {
    var st = trimState(c), vin = (c.vinHints || {}).trim || '';
    return TrimMath.merge(TrimMath.merge(st && st.list, vin ? [vin] : []).map(function(t){return vehicleLabel(c,t);}));
  }
  async function trimFind(c) {
    var k = trimKey(c); if (!k || !call || !N.siteRead || matching) return;
    var st = trimState(c); if (st) return;
    trimMem[k] = { busy: true, list: [], t: Date.now() };
    c=Object.assign({},c); // queued work must keep the identity it was keyed for
    setTimeout(function () { if (trimKey(trimCar(car())) === k) drawIdle(); }, 0);   // the bar in the trim box (this starts during a redraw)
    LG.info('car', 'Asking Brave Search for the trims', k);
    var ask = function () { return BraveLookup.read({url:trimUrl(c),kind:'trims',year:c.year,make:c.make,model:TrimMath.modelName(c.model)},{call:call,label:'trim',valid:function(r){return !!(r&&!r.blocked&&!r.error&&TrimMath.parse(r.text,c).length);},current:function(){return !window.__erasing&&car()&&car().id===c.id&&(trimKey(car())===k||$('eModel')&&$('eModel').value===c.model&&$('eYear').value===String(c.year)&&$('eMake').value===c.make);}}); };
    var r = await Promise.all([braveSerial(ask,{label:'trim'}), Promise.resolve().then(function(){return window.CarPics && CarPics.trims ? CarPics.trims(c) : [];}).catch(function(){return [];})]);
    var brave = r[0] && r[0].text ? TrimMath.parse(r[0].text, c) : [], list = TrimMath.merge(r[1], brave);
    var v = { list: list, t: Date.now(), failed: !list.length };
    trimMem[k] = v; try { A.KV.put('trims', TRIM_V + k, v); } catch (e) { }
    LG.info('car', list.length ? 'Trims: ' + list.length + ' (' + (r[1].length ? 'Fuel API' + (brave.length ? ' + ' : '') : '') + (brave.length ? 'Brave Search' : '') + ')' : 'No trim list', list.length ? list.join(', ') : (r[0] && (r[0].error || (r[0].blocked ? 'a check on Brave Search\'s page' : ''))) || 'no reply before the reader deadline');
    if (trimKey(trimCar(car())) === k) drawIdle();
  }
  /** A lookup's redraw: not while you're typing in the editor (it would replace the box); once you leave it. */
  function drawIdle() {
    var ae = document.activeElement;
    if (ae && ed && ed.body && ed.body.contains(ae) && /^(INPUT|TEXTAREA)$/.test(ae.tagName)) { ae.addEventListener('blur', function () { setTimeout(draw, 0); }, { once: true }); return; }
    draw();
  }
  /** A trim chosen or typed: a different trim can have a different tank, so the box empties and Brave is asked again. */
  function setTrim(c, v) {
    v = String(v || '').trim(); if (v === String(c.trim || '')) return;
    if (vinTrim(c)) return;   // the VIN named it
    c.trim = v; LG.info('car', 'Trim ' + (v ? 'set' : 'cleared'));
    if (kind(c) === 'gas') { c.tank = ''; c.tankSrc = ''; c.tankLookup = null; }
    if (kind(c) === 'ev' && c.dcKwSrc !== 'you entered it') { c.dcKw = ''; c.dcKwSrc = ''; c.dcKwLookup = null; }   // trims can charge at different rates
    draw(); changed();
    if (kind(c) === 'gas' && v && tankKey(c)) tankFind(c, false);
    if (kind(c) === 'ev' && v && tankKey(c)) dcFind(c, false);
  }
  function vinTrim(c) { return c.trimSrc === 'vin' && !!c.vin && !!c.trim; }
  // NHTSA can't name most Toyota / Lexus trims (Prius "One/Two", Sienna "E grade"), gives choices for some Kias
  // ("FE, LXS") and option codes for some Subarus ("Premium +BSD"). The makers' own parts stores decode the VIN, asked from
  // the store's own page (siteRead toyotaparts / lexusparts / subaruparts / kiaparts, assets/oemvin_worker.js). Subaru's
  // Kia's, Mazda's and Audi's run on another platform (store 'simplepart'): its answer is vehicle descriptions
  // (TrimMath.descTrim). Only asked when NHTSA gives no clean trim: it's a fallback.
  // Once per VIN a session; a failure or disagreeing answers leave the trim menu as it was.
  var oemAsked = {};
  var OEM = {
    toyota: { key: 'toyotaparts', url: 'https://autoparts.toyota.com/', label: 'Toyota' },
    lexus: { key: 'lexusparts', url: 'https://parts.lexus.com/', label: 'Lexus' },
    subaru: { key: 'subaruparts', url: 'https://parts.subaru.com/', label: 'Subaru', store: 'simplepart' },
    kia: { key: 'kiaparts', url: 'https://parts.kia.com/', label: 'Kia', store: 'simplepart' },
    // Mazda's store answered BASE for two CX-5 Grand Tourings: its Base is a placeholder, never a trim
    mazda: { key: 'mazdaparts', url: 'https://parts.mazdausa.com/', label: 'Mazda', store: 'simplepart', generic: /^base$/i },
    audi: { key: 'audiparts', url: 'https://parts.audiusa.com/', label: 'Audi', store: 'simplepart' }
  };
  function oemBrand(c) { var m = String(c.make || ''); return /^lexus$/i.test(m) ? 'lexus' : /^(toyota|scion)$/i.test(m) ? 'toyota' : /^subaru$/i.test(m) ? 'subaru' : /^kia$/i.test(m) ? 'kia' : /^mazda$/i.test(m) ? 'mazda' : /^audi$/i.test(m) ? 'audi' : ''; }
  async function oemTrim(c, vin) {
    var brand = oemBrand(c); if (!brand || vinTrim(c) || !call || !N.siteRead || oemAsked[vin]) return;
    oemAsked[vin] = true;
    var o = OEM[brand], r;
    try { r = await call('siteRead', o.key, JSON.stringify({ url: o.url, vin: vin, store: o.store, bg: true })); } catch (e) { r = { error: String(e && e.message || e) }; }
    r = r || {};
    var trims, n;
    if (o.store) {
      var ds = r.descriptions || []; n = ds.length;
      trims = ds.map(function (d) { var x = TrimMath.descTrim(d, c.year, trimList(c)); return o.generic && o.generic.test(x) ? '' : x; });
      if (trims.some(function (x) { return !x; })) trims = [];
    } else {
      var recs = (r.records || []).filter(function (x) { return !c.year || !x.year || +x.year === +c.year; }); n = (r.records || []).length;
      trims = recs.map(function (x) { return TrimMath.oemGrade(x.grade, brand, trimList(c)); }).filter(Boolean);
    }
    var t = trims.length && trims.every(function (x) { return x === trims[0]; }) ? trims[0] : '';
    LG.info('car', 'Parts catalog trim', { brand: brand, records: n, found: !!t, blocked: !!r.blocked, error: r.error || null, answer: o.store ? (r.descriptions || [])[0] || null : ((r.records || [])[0] || {}).grade || null });
    if (r.blocked) { delete oemAsked[vin]; return; }
    if (!t || c.vin !== vin || vinTrim(c) || S.cars.indexOf(c) < 0) return;
    if (t !== String(c.trim || '')) setTrim(c, t);
    c.trimSrc = 'vin'; c.trimBy = brand; delete c.noTrim;
    changed(); draw();
  }
  function trimHtml(c) {
    if (vinTrim(c)) return '<label class="nf wide"><span>Trim<small>' + (c.trimBy && OEM[c.trimBy] ? 'from your VIN (' + OEM[c.trimBy].label + ' parts catalog)' : 'from your VIN') + '</small></span><input type="text" id="gTrim" value="' + esc(vehicleLabel(c, c.trim)) + '" readonly disabled aria-readonly="true"></label>';
    var tc = trimCar(c), st = trimState(tc), list = trimList(tc), have = TrimMath.find(list, vehicleLabel(c,c.trim)), other = trimOther[c.id] || (!!c.trim && !have);
    var none = '<label class="nf chk wide no-trim"><input type="checkbox" id="gNoTrim"' + (c.noTrim ? ' checked' : '') + '><span>This car has no trim<small>some models come in only one version</small></span></label>';
    if (c.noTrim) return none;
    var hint = st && st.busy ? 'looking up this model\'s trims…' : list.length ? 'pick yours: it can change the tank size' : 'can change the tank size';
    var h = none + '<label class="nf wide"><span>Trim' + (trimNeeded(c) ? '<span class="req" aria-label="required">*</span>' : '') + '<small>' + hint + '</small></span>';
    if (st && st.busy && !list.length) return h + '<select id="gTrimSel" disabled><option>Looking up trims…</option></select>' + '</label>' + BraveLookup.progress('Asking Brave Search for this model\'s trims','trims') +
      '<label class="nf wide"><span>Or type it<small>if you know it</small></span><input type="text" id="gTrim" maxlength="24" value="' + esc(c.trim || '') + '"></label>';
    if (list.length) {
      h += '<select id="gTrimSel"><option value=""' + (!have && !other ? ' selected' : '') + '>Choose your trim</option>' +
        list.map(function (t) { return '<option' + (t === have && !other ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') +
        '<option value="__other"' + (other ? ' selected' : '') + '>Other (type it)</option></select></label>';
      if (!other) return h;
      h += '<label class="nf wide"><span>Your trim<small>as on your registration or the badge, like “' + esc((c.year || 2020) + ' ' + String(c.model || 'Corolla').replace(DRV_SUFFIX, '').trim()) + ' Two”</small></span>';
    }
    return h + '<input type="text" id="gTrim" maxlength="24" value="' + esc(c.trim || '') + '"></label>' + (st&&st.failed?'<button type="button" class="btn tonal sm" id="gTrimRetry">Retry trim lookup</button>':'');
  }
  var tankBusy = {}, TANK_SRC = 'from Brave Search\'s AI answer · check your owner\'s manual';
  // the hidden Brave Search page reads one question at a time (the tank size here, the spare in Tires)
  // {label, low}: low = nobody is waiting on it (the spare), so the tank and the trims go first; a low one also waits a
  // moment for them (picking a trim asks about both). Waiting questions are listed in the status bar.
  var braveQ = [], braveOn = false, braveTimer = 0, braveN = 0, BRAVE_GRACE = 250;
  function braveSerial(fn, o) {
    return new Promise(function (ok, no) {
      var j = { fn: fn, ok: ok, no: no, low: !!(o && o.low), label: o && o.label, at: Date.now(), id: 'brave-next-' + (++braveN) };
      braveQ.push(j); braveNext(); braveRows();
    });
  }
  // Only behind a question that's running: one just waiting its moment would flash by (and move the page under a finger).
  function braveRows() { if (braveOn && window.Tasks) braveQ.forEach(function (j) { if (j.label && !j.row) { j.row = true; Tasks.upsert(j.id, { text: 'Brave AI \u00b7 ' + j.label, state: 'pending', quiet: true }); } }); }
  function braveNext() {
    clearTimeout(braveTimer); if (braveOn || !braveQ.length) return;
    var i = braveQ.findIndex(function (j) { return !j.low; });
    if (i < 0) { var wait = braveQ[0].at + BRAVE_GRACE - Date.now(); if (wait > 0) { braveTimer = setTimeout(braveNext, wait); return; } i = 0; }
    var j = braveQ.splice(i, 1)[0]; braveOn = true; if (j.row) Tasks.remove(j.id); braveRows();
    var next = function () { braveOn = false; braveNext(); };
    Promise.resolve().then(j.fn).then(function (r) { j.ok(r); next(); }, function (e) { j.no(e); next(); });
  }
  /** A car being edited whose required trim isn't chosen yet: questions that name the trim wait for it. */
  function trimPending(c) { return !!(editing && editSnap && c && editSnap.id === c.id && !trimOk(c)); }
  /** The car as a search names it: the model's own name (the EPA's "base model" drops words that matter, like Hybrid in
   *  "Corolla Hybrid" -> "Corolla"), with Hybrid / Plug-in added when the name doesn't say so. */
  function tankKey(c) {
    if (!(c && c.year && c.make && c.model)) return '';
    var m = TrimMath.modelName(c.model);
    if (c.power === 'phev' || /plug-?in|prime|phev|energi/i.test(m)) { if (c.power === 'phev' && !/hybrid|plug-?in|prime|phev|energi/i.test(m)) m += ' Plug-in Hybrid'; }
    else if ((c.power === 'hybrid' || c.type === 'hybrid') && !/hybrid/i.test(m)) m += ' Hybrid';
    return [c.year, c.make, m, c.trim || ''].join(' ').replace(/\s+/g, ' ').trim();
  }
  function tankUrl(c) { return BraveLookup.url(tankKey(c) + ' fuel tank capacity in gallons?'); }
  function tankAuto(c) {
    // an earlier answer too small for the car (0.0.198 and before took a "4 gallons left" as a 2020 Sienna's tank)
    if (c && c.tankSrc === TANK_SRC && +c.tank > 0 && +c.tank < tankMin(c)) {
      LG.warn('car', 'Saved tank size from Brave too small for this car: ' + c.tank + ' gal (cleared)');
      c.tankLookup = Object.assign({}, c.tankLookup, { failed: true, odd: true, gal: c.tank }); c.tank = ''; c.tankSrc = ''; save();
    }
    if (!c || +c.tank > 0 || kind(c) !== 'gas' || VehicleUse.commercial(c) || !call || !N.siteRead || tankBusy[c.id] || matching) return;   // a commercial truck's tanks are a choice, not a spec
    var key = tankKey(c); if (!key || !trimOk(c)) return;   // the trim can change the tank: wait for it
    var L = c.tankLookup; if (L && L.key === key && (!L.failed || Date.now() - L.t < 6 * 3600e3)) return;   // once per car (a failure: again after 6 h)
    tankFind(c, false);
  }
  /** The smallest tank Brave's answer may give this car: plug-in hybrids can be tiny (a few gallons), others aren't
   *  under 7 (the smallest US gas cars have ~9). Below = a reserve / warning-light figure, never filled in. */
  function tankMin(c) { return c.power === 'phev' ? 2 : 7; }
  // what Brave's answer said, quoted around the number (the spare's "Brave Search says" box, for the tank)
  async function tankFind(c, shown) {
    var key = tankKey(c); if (!key || tankBusy[c.id] || !trimOk(c)) return;
    tankBusy[c.id] = true; draw();
    LG.info('car', 'Asking Brave Search for the tank size' + (shown ? ' (shown to you)' : ''), key);
    var url=tankUrl(c),ask = function () {return BraveLookup.read({url:url,year:c.year},{call:call,shown:shown,label:'tank capacity',valid:function(r){return !!(r&&!r.blocked&&!r.error&&r.gal>=4&&r.gal<=45);},current:function(){return !window.__erasing&&car()&&car().id===c.id&&tankKey(c)===key;}});};
    var r = await braveSerial(ask, { label: 'tank capacity' });
    tankBusy[c.id] = false;
    if (tankKey(c) !== key) { LG.info('car', 'Tank answer was for another trim: asking again'); if (!(+c.tank > 0)) tankFind(c, shown); return; }
    if (r && r.gal >= 4 && r.gal <= 45 && c.tankSrc !== 'you entered it' && r.gal < tankMin(c)) {
      // too small for this car (a reserve or warning-light figure read as the tank): shown, not filled in
      c.tankLookup = { key: key, t: Date.now(), failed: true, odd: true, gal: r.gal, text: r.text || '', src: r.src || '' }; save();
      LG.warn('car', 'Tank answer too small for this car: ' + r.gal + ' gal (not filled in)', r.text || '');
    } else if (r && r.gal >= 4 && r.gal <= 45 && c.tankSrc !== 'you entered it') {
      c.tank = r2(r.gal); c.tankSrc = TANK_SRC; c.tankLookup = { key: key, t: Date.now(), gal: r.gal, text: r.text || '', src: r.src || '' };
      LG.info('car', 'Tank size from Brave Search' + (r.src === 'results' ? '\'s results (no AI answer)' : r.src === 'ai' ? '\'s AI answer' : '') + ': ' + r.gal + ' gal', r.text || '');
      changed();
    } else if (!(r && r.closed)) {
      c.tankLookup = { key: key, t: Date.now(), failed: true }; save();
      LG.warn('car', 'Tank size lookup got no answer', r ? (r.blocked ? 'a check on Brave Search\'s page' : r.error || '') : 'no reply before the reader deadline');
    }
    draw();
  }
  // ---------- an EV's fastest DC charging rate, from Brave Search's AI answer (the EPA and NHTSA don't publish it) ----------
  // Optional (blank = 150 kW), so it's only filled in when the box is empty and never over a number you typed.
  var dcBusy = {}, DC_SRC = 'from Brave Search\'s AI answer · check the maker\'s specs';
  /** Which energy-vs-speed curve the trip planner uses for this EV. */
  function speedCurveNote(c){var rl=c.entryMode!=='custom'&&window.RoadLoad?RoadLoad.forCar(c):null,obs=+(c.obs||{}).hwy>0;
    return '<p class="lead small" id="gSpeedCurve">Speed curve: '+(rl?esc(rl.label)+' for this model':'a typical EV\u2019s (no EPA road-load test for this model)')+'. '+
      (obs?'Your recorded highway efficiency is taken at the route\u2019s speed.':hasEpa(c)?'The EPA highway rating is taken at '+(window.Propulsion?Propulsion.LABEL_MPH:61)+' mph, on the cautious side: most cars match it nearer 65 mph.':'')+'</p>';}
  /** The fastest-DC box (and its Brave lookup) matters when no established or typed curve sets the peak. */
  function peakWanted(c){if(!c||kind(c)!=='ev')return false;var cc=ChargeCurve.selected(c);return !c.addMode&&!cc||!!(cc&&cc.estimated&&cc.src!=='user');}
  function dcUrl(c) { return BraveLookup.url(tankKey(c) + ' maximum DC fast charging rate in kW?'); }
  function dcAuto(c) {
    if (!c || !peakWanted(c) || +c.dcKw > 0 || !call || !N.siteRead || dcBusy[c.id] || matching) return;
    var key = tankKey(c); if (!key || !trimOk(c)) return;   // the trim can change it: wait for it
    var L = c.dcKwLookup; if (L && L.key === key && (!L.failed || Date.now() - L.t < 6 * 3600e3)) return;   // once per car (a failure: again after 6 h)
    dcFind(c, false);
  }
  async function dcFind(c, shown) {
    var key = tankKey(c); if (!key || dcBusy[c.id] || !trimOk(c) || !window.EvSpecs) return;
    dcBusy[c.id] = true; draw();
    LG.info('car', 'Asking Brave Search for the fastest DC charging rate' + (shown ? ' (shown to you)' : ''), key);
    var read = function (r) { return r && !r.blocked && !r.error && r.text ? EvSpecs.parseDcKw(r.text) : null; };
    var ask = function () { return BraveLookup.read({ url: dcUrl(c), kind: 'dckw' }, { call: call, shown: shown, label: 'DC charging rate', valid: function (r) { return !!read(r); }, current: function () { return !window.__erasing && car() && car().id === c.id && tankKey(c) === key; } }); };
    var r = await braveSerial(ask, { label: 'DC charging rate' }), f = read(r);
    dcBusy[c.id] = false;
    if (tankKey(c) !== key) { LG.info('car', 'DC charging answer was for another trim: asking again'); if (!(+c.dcKw > 0)) dcFind(c, shown); return; }
    if (f && c.dcKwSrc !== 'you entered it') {
      c.dcKw = f.kw; c.dcKwSrc = DC_SRC; c.dcKwLookup = { key: key, t: Date.now(), kw: f.kw, text: f.text, src: r.src || '' };
      LG.info('car', 'Fastest DC charging from Brave Search' + (r.src === 'results' ? '\'s results (no AI answer)' : '') + ': ' + f.kw + ' kW', f.text);
      changed();
    } else if (!(r && r.closed)) {
      c.dcKwLookup = { key: key, t: Date.now(), failed: true }; save();
      LG.warn('car', 'DC charging rate lookup got no answer', r ? (r.blocked ? 'a check on Brave Search\'s page' : r.error || 'no kW figure in the answer') : 'no reply before the reader deadline');
    }
    draw();
  }
  /**
   * What the trip planner still needs from the car, top to bottom: the EPA lookup (or your own city + highway mileage),
   * then the tank / battery size. Opens the editor so the missing field is on screen -> {el, kind: 'box'|'pick', msg} or null.
   */
  /** Is the car ready for a trip (mileage and tank size), without pointing at anything? */
  function needsNaturalGas(c){return /^(?:natural gas|cng|lng|liquefied natural gas|compressed natural gas)$/i.test(String(c&&c.epa&&c.epa.fuel||'').trim());}
  function ok(c) { c=c||car();return !!S.cars.length && !!c && !needsNaturalGas(c) && (c.id!==S.carId||!matching) && (hasEpa(c) || (+(c.obs || {}).city > 0 && +(c.obs || {}).hwy > 0)) && +c.tank > 0 && (kind(c)!=='ev'||!!ChargeCurve.selected(c)); }
  function need() {
    if(!S.cars.length)return {el:host&&host.querySelector('[data-car="+"]'),kind:'pick',msg:'Add your vehicle before planning a trip.'};
    if(needsNaturalGas(car()))return {el:host&&host.querySelector('#gEdit'),kind:'pick',msg:'Gasket does not have natural gas station coverage for trip planning.'};
    var c = car(), mpgOk = hasEpa(c) || (+c.obs.city > 0 && +c.obs.hwy > 0), tankOk = +c.tank > 0, k = kind(c);
    if(mpgOk&&tankOk&&k==='ev'&&!ChargeCurve.selected(c)){
      if(!editing&&host){editing=true;draw();}
      var energy=$('gEnergy');if(energy)energy.open=true;
      var curveField=$('gDcPackName')&&!c.dcPackName?$('gDcPackName'):document.querySelector('#gDcCurve [data-dc-pct]:invalid');
      return {el:curveField||$('gDcPack')||$('gManualCurve'),kind:curveField?'box':'pick',msg:'Select an established profile or complete your custom charging curve.'};
    }
    if (mpgOk && tankOk) {
      // tires that aren't all the same, not all filled in: fill them in, or discard the tire changes
      return null;      // tires aren't needed to go on (Advice warns about missing details)
    }
    if (!mpgOk && !editing && host) { editing = true; epaOpen = true; draw(); epaOpen = false; }
    if (!mpgOk) {
      if(c.entryMode==='custom'){var observed=document.getElementById('gObs');if(observed)observed.open=true;return {el:document.getElementById('oCity'),kind:'box',msg:'Enter your observed city and highway mileage.'};}
      var d = document.getElementById('tEpa'); if (d && !d.open) d.open = true;
      var sel = ['eYear', 'eMake', 'eModel', 'eOpt'].map(function (id) { return document.getElementById(id); }).filter(function (e) { return e && !e.value; })[0];
      return { el: sel || d, kind: 'pick', msg: 'Look up your car so trips know its ' + (k === 'gas' ? 'mileage' : 'efficiency') + '.' };
    }
    if (!editing && host) { editing = true; draw(); }
    return { el: document.getElementById('gTank'), kind: 'box', msg: k === 'ev' ? 'Enter your usable battery size.' : k === 'h2' ? 'Enter your hydrogen tank size.' : 'Enter your tank size.' };
  }
  /** "2020 Corolla Hybrid LE": year, model and (when you gave one) trim. */
  // The Edit car / Reorder cars / + Add car buttons, at the right of the "Your car" heading's row (owner), each as wide
  // as its words. They get smaller (side padding 8 -> 6 px, then the words 14 -> 11.5 px, half a pixel at a time) only
  // when heading and buttons don't fit with 8 px to spare; past that they go on their own line under the heading,
  // right-aligned at the size that line allows (.below). Measured with the phone's own font, and again when the row's
  // width, the heading or a button changes size (rotation, text size); the fit always starts from the top, so it settles.
  var editRowObs = typeof ResizeObserver === 'function' ? new ResizeObserver(function (es) { var rows = []; es.forEach(function (e) { if (!e.target.isConnected) { editRowObs.unobserve(e.target); return; } var t = e.target.closest('.g-top'), r = t && t.querySelector('.g-edit-row'); if (r && rows.indexOf(r) < 0) rows.push(r); }); rows.forEach(function (r) { fitEditRow(r, true); }); }) : null;
  function fitEditRow(row, measured) {
    var top = row && row.closest('.g-top'), head = top && top.querySelector('h3'); if (!head) return;
    if (!measured && editRowObs) [top, head].concat([].slice.call(row.querySelectorAll('.btn'))).forEach(function (el) { editRowObs.observe(el); });
    var w = top.clientWidth; if (!w) return;
    var bs = [].slice.call(row.querySelectorAll('.btn')), gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    var steps = [[14, 8]]; for (var f = 14; f >= 11.5; f -= 0.5) steps.push([f, 6]);
    var fits = function (room) {
      return steps.some(function (st) {
        row.style.setProperty('--g-row-fs', st[0] + 'px'); row.style.setProperty('--g-row-pad', st[1] + 'px');
        return bs.reduce(function (n, x) { return n + x.offsetWidth; }, 0) + gap * (bs.length - 1) <= room;
      });
    };
    top.classList.remove('below');
    if (!fits(w - head.offsetWidth - 8)) { top.classList.add('below'); fits(w - 8); }
  }
  // Edit car order: Done rewrites S.cars in place (every list of cars reads it); the selected car never changes
  function openOrder() {
    if (!window.CarOrder || S.cars.length < 2) return;
    CarOrder.open({ cars: S.cars.slice(), name: shortName, sub: function (x) { return x.nick && x.year && x.model ? autoName(x) : ''; },
      onDone: function (ids) {
        var next = CarOrder.apply(S.cars, ids);
        if (CarOrder.same(next, S.cars)) return;
        S.cars.splice.apply(S.cars, [0, S.cars.length].concat(next));
        LG.info('car', 'Car order changed', { cars: S.cars.length });
        draw(); changed();
      } });
  }
  function shortName(x) {
    if(VehicleUse.commercial(x)&&!x.nick&&x.year&&x.model)return [x.year,x.make,x.model].join(' ')+(x.demoMileage?' (demo)':'');
    if(x.addMode==='custom'&&!VehicleUse.commercial(x))return (x.nick||(x.year&&x.model?autoName(x):x.name)||'New car')+' (Custom)';
    if (x.nick) return x.nick + (x.demoMileage ? ' (demo)' : '');
    if (x.year && x.model) return autoName(x) + (x.demoMileage ? ' (demo)' : '');
    return x.name || 'New car';
  }
  function autoName(x) { var model=vehicleLabel(x,x.model).replace(/\s+(2WD|4WD|FWD|AWD|RWD)$/i,''),trim=vehicleLabel(x,x.trim);return x.year+' '+model+(trim&&(' '+model.toLowerCase()+' ').indexOf(' '+trim.toLowerCase()+' ')<0?' '+trim:''); }
  function opts(map, cur, blank) {
    return (blank != null ? '<option value="">' + blank + '</option>' : '') + Object.keys(map).map(function (k) { return '<option value="' + esc(k) + '"' + (cur === k ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join('');
  }
  // ---------- your cars, one at a time: its picture, swipe or the arrows for the next ----------
  var slideIn = 0;
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z"/></svg>';
  var PAINTS = [['White', '#f4f4f2'], ['Black', '#1b1c1f'], ['Silver', '#c9ccd0'], ['Gray', '#6d7178'], ['Red', '#a3161c'], ['Blue', '#1d3f8f'], ['Green', '#2f5d3a'],
    ['Brown', '#5a3d2b'], ['Beige', '#cdbb98'], ['Gold', '#b8953f'], ['Orange', '#d4631c'], ['Yellow', '#e3b81f']];
  /** Nothing to look a picture up by yet (a new car): say so, rather than a stand-in drawing it might think it must change. */
  function noIdentity(c) { return !(c.year && c.make && c.model) && c.picMode !== 'doodle' && !(window.CarPics && CarPics.src(c)); }
  var PIC_TIP = 'A VIN or year / make / model lookup will get a picture for you. Feel free to change it if you want something different.';
  function picHtml(c) {
    var src = window.CarPics && CarPics.src(c);
    if (src) return '<img src="' + src + '" alt="' + esc(shortName(c)) + '">';
    if (noIdentity(c)) return '<div class="tipbox gc-tip"><div><b>Tip:</b> ' + PIC_TIP + '</div></div>';
    return (window.CarPics ? CarPics.drawing(c) : '') + (window.CarPics && CarPics.pending(c) ? '<div class="gc-ld">' + A.ldBar('Finding a picture') + '</div>' : '');
  }
  function carousel(c, inEditor) {
    var i = S.cars.indexOf(c), n = S.cars.length, many = n > 1;
    var sub = subHtml(c);
    if (inEditor && noIdentity(c)) return '<div class="tipbox gc-tip" id="gcPic"><div><b>Tip:</b> ' + PIC_TIP + '</div></div>' + imgActions(c);
    if (inEditor) return '<div class="gc gc-solo" id="gCars"><div class="gc-stage" id="gcStage"><div class="gc-slide carchip on"><div class="gc-photo-row" id="gcPhotoRow"><button type="button" class="btn tonal gc-rotate hidden" id="gcRotateLeft" aria-label="Rotate vehicle left" title="Previous available Fuel API view">'+ARROW+'</button><div class="gc-pic" id="gcPic">' + picHtml(c) + '</div><button type="button" class="btn tonal gc-rotate next hidden" id="gcRotateRight" aria-label="Rotate vehicle right" title="Next available Fuel API view">'+ARROW+'</button></div>' +
      '<b class="gc-name">' + esc(shortName(c)) + '</b><small class="gc-sub" id="gcSub">' + sub + '</small></div></div></div>' + imgActions(c);
    function imgActions(c) { return '<div class="gc-image-actions"><span><button type="button" class="gc-recreate" id="gcRecreate">Recreate with ChatGPT</button>'+A.qBtn('Mainly used for recreating watermarked images and removing image backgrounds.')+'</span>' +
      '<button type="button" class="gc-recreate" id="gcUseGenerated">Search online / browse files</button>' +
      '<button type="button" class="gc-recreate gc-original" id="gcOriginal"' + (window.CarPics && CarPics.hasOverride(c) ? '' : ' disabled') + '>Revert to original</button></div>'; }
    var h = '<div class="gc" id="gCars"><button type="button" class="gc-nav prev" id="gcPrev" aria-label="Previous car"' + (many ? '' : ' disabled') + '>' + ARROW + '</button>' +
      '<div class="gc-stage" id="gcStage" tabindex="0" aria-roledescription="carousel" aria-label="Your cars: swipe or use the arrow keys">' +
      '<div class="gc-slide carchip on' + (slideIn ? (slideIn > 0 ? ' in-r' : ' in-l') : '') + '"><div class="gc-pic" id="gcPic">' + picHtml(c) + '</div>' +
      '<b class="gc-name">' + esc(shortName(c)) + '</b>' + '<small class="gc-sub" id="gcSub">' + sub + '</small>' +
      '</div></div>' +
      '<button type="button" class="gc-nav next" id="gcNext" aria-label="Next car"' + (many ? '' : ' disabled') + '>' + ARROW + '</button></div>';
    if (many) h += '<div class="gc-dots">' + S.cars.map(function (x, j) { return '<button type="button" class="gc-dot' + (j === i ? ' on' : '') + '" data-car="' + esc(x.id) + '" aria-label="' + esc(shortName(x)) + '"></button>'; }).join('') + '</div>';
    slideIn = 0;
    return h;
  }
  /** Next / previous car (wraps around), with the slide sliding. */
  function go(d) {
    var n = S.cars.length; if (n < 2) return;
    var i = S.cars.indexOf(car()), nx = S.cars[(i + d + n) % n], sl = host.querySelector('.gc-slide');
    if (sl) sl.classList.add(d > 0 ? 'out-l' : 'out-r');
    setTimeout(function () { S.carId = nx.id; editing = false; slideIn = d; LG.info('car', 'Selected ' + shortName(nx)); draw(); changed(); }, sl ? 140 : 0);
  }
  function bindCarousel(c) {
    if (!$('gcStage')) return;
    syncRotation(c);
    if ($('gcPrev')) { $('gcPrev').onclick = function () { go(-1); }; $('gcNext').onclick = function () { go(1); }; }
    var st = $('gcStage'), x0 = null, y0 = 0, sl = st.querySelector('.gc-slide');
    if (!$('gcPrev')) st = document.createElement('div');      // the editor's picture: no swiping to another car
    st.onkeydown = function (e) { if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } };
    st.addEventListener('pointerdown', function (e) { if (S.cars.length < 2) return; x0 = e.clientX; y0 = e.clientY; });
    st.addEventListener('pointermove', function (e) { if (x0 == null) return; var dx = e.clientX - x0; if (Math.abs(dx) > Math.abs(e.clientY - y0)) sl.style.transform = 'translateX(' + Math.max(-60, Math.min(60, dx * 0.5)) + 'px)'; });
    var end = function (e) { if (x0 == null) return; var dx = e.clientX - x0; x0 = null; sl.style.transform = ''; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - y0)) go(dx < 0 ? 1 : -1); };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', function () { x0 = null; sl.style.transform = ''; });
    bindSub();
    var recreate = $('gcRecreate');
    if (recreate) recreate.onclick = function () { if (window.CarPics && CarPics.recreate) CarPics.recreate(c); };
    var useGenerated = $('gcUseGenerated');
    if (useGenerated) useGenerated.onclick = function () { if (window.CarPics && CarPics.choose) CarPics.choose(c); };
    var original = $('gcOriginal');
    if (original) original.onclick = function () {
      if (window.CarPics && CarPics.clearGenerated) CarPics.clearGenerated(c);
      draw();
    };
    if (window.CarPics) { CarPics.ensure(c); if (CarPics.looking(c)) { var gs = $('gcSub'); if (gs) { gs.innerHTML = subHtml(c); bindSub(); } } var n = S.cars.length, i = S.cars.indexOf(c); if (n > 1) { CarPics.ensure(S.cars[(i + 1) % n]); CarPics.ensure(S.cars[(i - 1 + n) % n]); } }
  }
  function syncRotation(c){var row=$('gcPhotoRow');if(!row)return;var CP=window.CarPics,available=CP&&CP.angles&&CP.angles(c).length>1;row.classList.toggle('can-rotate',!!available);['Left','Right'].forEach(function(side){var b=$('gcRotate'+side);if(!b)return;b.classList.toggle('hidden',!available);b.disabled=!!(CP&&CP.pending(c));b.onclick=async function(){b.disabled=true;try{await CP.rotate(c,side==='Left'?-1:1);}finally{syncRotation(c);}};});}
  // a picture came in: put it in place (no redraw)
  window.addEventListener('carpic', function (e) {
    var c = car(); if (!c || e.detail !== c.id || !host) return;
    var p = document.getElementById('gcPic'); if (p && p.classList.contains('gc-tip')) { draw(); return; } if (p) p.innerHTML = picHtml(c);
    try { syncRotation(c); } catch (err) { LG.error('car', 'Car picture controls failed: ' + err.message, String(err.stack || '').slice(0, 1200)); }
    var originalButton = document.getElementById('gcOriginal');
    if (originalButton && window.CarPics) originalButton.disabled = !CarPics.hasOverride(c);
    var s = document.getElementById('gcSub'); if (s) { s.innerHTML = subHtml(c); bindSub(); }
    var pp = document.getElementById('gPaints'); if (pp && editing) { pp.outerHTML = paintHtml(c); bindPaints(c); }
  });
  /** The line under the picture: the doodle's color, or who took the photo (a Commons photo links to its page and license). */
  function subHtml(c) {
    if (window.CarPics && CarPics.looking(c) && !CarPics.src(c)) return 'Looking for a photo\u2026';
    var cr = window.CarPics ? CarPics.credit(c) : { text: '' };
    var col = c.paint && c.paint.name && (c.picMode === 'doodle' || (window.CarPics && CarPics.which(c, CarPics.hasKey()) === 'fuel' && c.paint.code)) ? esc(c.paint.name) + ' · ' : '';
    return col + (cr.url ? '<a href="#" data-url="' + esc(cr.url) + '">' + esc(cr.text) + '</a>' : esc(cr.text));
  }
  function bindSub() { var s = document.getElementById('gcSub'); if (s) s.querySelectorAll('a[data-url]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); if (N.openUrl) N.openUrl(a.dataset.url); }; }); }
  /**
   * Photo (NHTSA, else Wikimedia Commons; with a Fuel API key, your trim's factory colors, each shown by Fuel API) or Doodle
   * (the app's drawing, in the color you pick).
   */
  function paintHtml(c) {
    var CP = window.CarPics, doodle = c.picMode === 'doodle', cur = c.paint || {}, key = CP && CP.hasKey(), cols = CP && !doodle ? CP.colors(c) : [], f = c.pic && c.pic.fuel;
    var hint = doodle ? 'The app\'s drawing of your car\'s body style, in your color.' : cols.length ? 'NHTSA\'s photo, or pick one of your trim\'s factory colors to see it in that color (Fuel API).' :
      key && f && f.fail ? 'NHTSA\'s photo, or one from Wikimedia Commons. Fuel API has no pictures of this car.' : key ? 'NHTSA\'s photo, or one from Wikimedia Commons. Loading your trim\'s colors…' :
      'NHTSA\'s photo of the model, or one from Wikimedia Commons. For your own color, switch to Doodle, or add a Fuel API key in Settings.';
    var h = '<div class="nf wide" id="gPaints"><span>Picture<small>' + hint + '</small></span>' +
      '<div class="seg2 gc-mode" id="gPicMode"><button type="button" data-pm="photo" class="' + (doodle ? '' : 'on') + '">Photo</button><button type="button" data-pm="doodle" class="' + (doodle ? 'on' : '') + '">Doodle</button></div>';
    var sw = function (name, rgb, code, on) { return '<button type="button" class="gc-paint' + (on ? ' on' : '') + '" data-paint="' + esc(name) + '" data-code="' + esc(code || '') + '" data-rgb="' + esc(rgb) + '" style="background:' + esc(rgb) + '" aria-label="' + esc(name) + '" title="' + esc(name) + '"></button>'; };
    if (doodle) h += '<div class="gc-paints">' + PAINTS.map(function (x) { return sw(x[0], x[1], '', cur.name === x[0]); }).join('') + '</div>';
    else if (cols.length) h += '<div class="gc-paints"><button type="button" class="gc-orig' + (CP.which(c, true) !== 'fuel' ? ' on' : '') + '" data-orig="1">As photographed</button>' +
      cols.map(function (x) { return sw(x.name, x.rgb || '#999', x.code, cur.code === x.code); }).join('') + '</div>';
    else if (key && CP.busyColors(c)) h += A.ldBar('Loading colors');
    if (cur.name && (doodle || (cols.length && cur.code))) h += '<small class="gc-paint-name">' + esc(cur.name) + '</small>';
    return h + '</div>';
  }
  function bindPaints(c) {
    if (window.CarPics) CarPics.loadColors(c);        // the trim's factory colors: asked for only while you're here (needs a key)
    document.querySelectorAll('#gPicMode [data-pm]').forEach(function (b) {
      b.onclick = function () { c.picMode = b.dataset.pm === 'doodle' ? 'doodle' : ''; LG.info('car', 'Picture: ' + (c.picMode || 'photo')); save(); draw(); if (window.CarPics) CarPics.ensure(c); };
    });
    document.querySelectorAll('#gPaints [data-paint]').forEach(function (b) {
      b.onclick = function () { c.paint = { name: b.dataset.paint, code: b.dataset.code || '', rgb: b.dataset.rgb }; LG.info('car', 'Color: ' + c.paint.name); save(); draw(); if (window.CarPics) CarPics.ensure(c); };
    });
    var o = document.querySelector('#gPaints [data-orig]');
    if (o) o.onclick = function () { if (c.paint) c.paint.code = ''; LG.info('car', 'Picture: as photographed'); save(); draw(); };
  }
  var EV_MODE_NOTE={phev:'Plug-in hybrids the EPA lists: Gasket fills in the electric range, kWh per 100 mi and the gas mileage once the battery is used up. You can set the usable battery and range for an older battery.',ev:'EVs with an established charging curve and the EPA\u2019s road-load test: trips and charging times are the most accurate.',
    evEff:'EVs with the EPA\u2019s road-load test but no established charging curve: trip energy is accurate, charging times are estimates.',
    evNone:'EVs with neither: trip energy and charging times are estimates.',
    custom:'Every EPA vehicle is listed. An EV here uses its EPA efficiency; charging times come from the curve you enter and are estimates.'};
  function evAdd(m){return m==='ev'||m==='evEff'||m==='evNone';}
  // ---------- the two menus a new vehicle starts with (vehicleuse.js) ----------
  // Each choice keeps its own answers while the editor is open: a look at another category and back loses nothing. What isn't
  // tied to a category (name, VIN, picture; tank and mileage in the same units) comes along to a category you haven't been to.
  var modeDrafts=new WeakMap(),NOT_CUSTOM=['epa','epaId','epaBase','epaOption','dcPack','dcCurve','dcPackName','dcResearchPack'];
  function switchMode(c,mode){
    var from=VehicleUse.mode(c);if(from===mode||!editSnap)return;
    var kept=modeDrafts.get(editSnap)||{},old=JSON.parse(JSON.stringify(c)),vinBox=$('gVin'),vin=vinBox?vinBox.value.trim():'',com=/^c-/.test(mode),wasCom=VehicleUse.commercial(old);
    kept[from]={car:old,picks:epaPicks.get(c)};modeDrafts.set(editSnap,kept);
    epaInvalidate(c);vinStates.delete(c);manualPackDrafts.delete(c);VehicleUse.forget(c);
    if($('eYear')){$('eYear').value='';delete $('eYear').dataset.epaMenu;}   // each type lists its own menus: don't keep the previous type's filled grid
    var back=kept[mode],next;
    if(back)next=JSON.parse(JSON.stringify(back.car));
    else if(mode==='custom'||com){
      // the same vehicle, described another way: what it is stays. An EPA one isn't a commercial one, unless its VIN said what it is.
      next=JSON.parse(JSON.stringify(old));NOT_CUSTOM.forEach(function(k){delete next[k];});['use','useType','useKind'].forEach(function(k){if(!com)delete next[k];});
      if(com&&!wasCom&&!old.vin&&old.epaId){['year','make','model','vpicModel','catalog'].forEach(function(k){delete next[k];});next.name=old.nick||'';next.trim='';next.info={};}
      if(com){delete next.noTrim;if(!wasCom&&!old.vin)next.power='';}   // "gas" was only where a new car starts: asked, not assumed
      else if(wasCom&&!next.power)next.power='gas';
      if(wasCom&&!com){delete next.largeVehicle;delete next.commercialTruck;}
    }else{
      next=JSON.parse(editSnap.before);next.power=evAdd(mode)?'ev':mode==='phev'?'phev':'gas';delete next.use;
      ['nick','pic','picMode','paint','customPic'].forEach(function(k){if(old[k]!=null)next[k]=old[k];});if(!(old.year&&old.model)&&old.name)next.name=old.name;
      if(kind(old)===kind(next)){if(old.tankSrc==='you entered it'){next.tank=old.tank;next.tankSrc=old.tankSrc;}next.obs=old.obs||{};next.entries=old.entries||[];}
    }
    if(old.nick)next.nick=old.nick;else delete next.nick;
    Object.keys(c).forEach(function(k){delete c[k];});Object.assign(c,next);
    if(com){c.use='commercial';c.addMode='custom';c.entryMode='custom';c.type='truck';var t=mode.slice(2);if(t==='custom')delete c.useType;else c.useType=t;
      if(!back){if(t==='ev')useFuel(c,'ev');else if(t==='fuel'&&c.power!=='diesel'&&c.power!=='gas')useFuel(c,'');
        var seen=c.useKind||VehicleUse.kindOf(c.info&&c.info.body);if(VehicleUse.kindsFor(t).indexOf(seen)<0)seen='';VehicleUse.setKind(c,seen);}
    }else{c.addMode=mode;if(!back)c.entryMode=mode==='custom'&&wasCom?'custom':'epa';}
    if(back&&back.picks)epaPicks.set(c,back.picks);
    draw();changed();
    if(vin&&$('gVin')&&!$('gVin').value)$('gVin').value=vin;   // typed or looked up before: one tap on Look up reads it for this category
    if(mode==='phev'&&window.EpaList&&EpaList.supported()&&!EpaList.ready())EpaList.offerDownload('phev').then(function(got){if(!got||car()!==c||c.addMode!=='phev'||!$('eYear'))return;$('eYear').value='';delete $('eYear').dataset.epaMenu;draw();});
  }
  /** The fuel of a vehicle no list gives one for. Other units: its tank and mileage don't mean anything now. */
  function useFuel(c,power){
    var was=vehicleWas(c),k=kind(c);c.power=power;c.grade=power==='diesel'?'diesel':power==='gas'?(c.grade&&c.grade!=='diesel'?c.grade:'regular'):'';
    vehicleChanged(c,was,false);if(kind(c)!==k){c.tank='';c.tankSrc='';c.obs={};}
  }
  function bindUse(c){
    if($('gUseKind'))$('gUseKind').onchange=function(){VehicleUse.setKind(c,this.value);VehicleUse.forget(c);changed();draw();};
    if($('gUseFuel'))$('gUseFuel').onchange=function(){useFuel(c,this.value);changed();draw();};
    [['gUseCity','city'],['gUseHwy','hwy']].forEach(function(x){var el=$(x[0]);if(el)el.onchange=function(){var v=parseFloat(this.value);if(v>0)c.obs[x[1]]=r2(v);else delete c.obs[x[1]];changed();editorGate(c);};});
    if($('nYear'))VehicleUse.bindTile(c,function(p,v,fuel){
      var was=vehicleWas(c);
      if(!v){if(c.model){['model','catalog','vpicModel'].forEach(function(k){delete c[k];});changed();editorGate(c);}return;}
      if(p.was&&(p.was.year!==v.year||p.was.make!==v.make||p.was.model!==v.model)){vehicleChanged(c,was,true);detachVin(c);}
      p.was={year:v.year,make:v.make,model:v.model};Object.assign(c,v,{vpicModel:v.model,name:[v.year,v.make,v.model].join(' ')});
      // the only fuel NHTSA has for it is filled in; one we filled in goes again with the next model
      if(c.useType==='fuel'){if(fuel&&(!c.power||p.filled===c.power)){useFuel(c,fuel);p.filled=fuel;}else if(!fuel&&p.filled&&p.filled===c.power){useFuel(c,'');p.filled='';}}
      LG.info('car','Vehicle picked from NHTSA',{year:v.year,make:v.make,model:v.model,kind:c.useKind,fuel:fuel||null});changed();draw();
    });
  }
  function editPanel(c) {
    var k = kind(c), U = units(c);
    var auto = c.typeAuto ? ' (from the EPA: ' + SP.TYPES[c.typeAuto].label.toLowerCase() + ')' : '';
    var h = '<div class="g-edit">';
    var custom=c.entryMode==='custom',adding=editSnap&&editSnap.isNew&&editSnap.id===c.id;
    var com=VehicleUse.commercial(c);
    if(adding)h+=VehicleUse.menus(c,EV_MODE_NOTE);
    if(com)h+=VehicleUse.kindHtml(c);
    h += '<label class="nf wide"><span>Name<small>what Gasket calls this car · blank = ' + esc(c.year && c.model ? autoName(c) : 'year, make and model') + '</small></span><input type="text" id="gName" maxlength="40" placeholder="' + esc(c.year && c.model ? autoName(c) : 'e.g. My car') + '" value="' + esc(c.nick || (c.year && c.model ? '' : c.name || '')) + '"></label>';
    // one menu: the VIN first (worth the trouble: exact version, open recalls, factory tires; outlined in green until the
    // car has one), then year / make / model, which a VIN lookup fills in
    var recVin = !c.vin;
    h += '<div class="vin-row' + (recVin ? ' rec' : '') + '"><label class="nf"><span>VIN' + (recVin ? '<span class="rec-tag">Recommended</span>' : '') + '<small>NHTSA decodes available vehicle details free, checks open recalls and helps find factory tire sizes. EPA mileage may need an engine / transmission choice. 17 characters — on your insurance card, registration, or the driver-side dashboard (through the windshield)</small></span>' +
        '<span class="vin-box"><input type="text" id="gVin" class="' + (vinShown ? '' : 'masked') + '" maxlength="20" autocapitalize="characters" autocomplete="off" spellcheck="false" value="' + esc(c.vin || '') + '">' +
        '<button type="button" class="vin-eye" id="gVinEye" aria-label="' + (vinShown ? 'Hide' : 'Show') + ' the VIN" aria-pressed="' + vinShown + '">' + (vinShown ? EYE_OFF : EYE) + '</button></span></label>' +
        (window.VinScan ? '<button type="button" class="btn primary sm vin-scan-btn" id="gVinScan" aria-label="Scan the VIN barcode">' + VinScan.icon + '</button>' : '') +
        '<button class="btn primary sm" id="gVinGo">Look up</button></div><div class="epa-msg" id="vMsg"></div>';
    // only where both answers are possible: an EPA vehicle picked under a type, and every commercial one, has just one
    if(!com&&(!c.addMode||c.addMode==='custom'))h += '<div class="nf wide entry-from"><span>'+(k==='ev'&&!c.addMode?'Mileage comes from':'Details come from')+'</span></div><div class="seg2" id="gEntryMode" aria-label="'+(k==='ev'?'Driving efficiency source':'Vehicle data source')+'"><button type="button" data-entry="epa" aria-pressed="'+(!custom)+'" class="'+(!custom?'on':'')+'">'+(k==='ev'&&!c.addMode?'The EPA':'The EPA\u2019s list')+'</button><button type="button" data-entry="custom" aria-pressed="'+custom+'" class="'+(custom?'on':'')+'">'+(k==='ev'&&!c.addMode?'My own numbers':'My own entries')+'</button></div>';
    // one tile for who the car is, down to the trim (folded once it's all known; never while the required trim is missing)
    var ymmTitle = 'Year / make / model / trim';
    // its toggle event comes a task later: a redraw before it folded the tile you just opened (read it live instead)
    var yOld = $('tEpa'); if (yOld && yOld.isConnected && !yOld.hasAttribute('data-forced')) epaStay = yOld.open ? c.id : (epaStay === c.id ? null : epaStay);
    var yFold = hasEpa(c) && !epaOpen && epaStay !== c.id, yForced = yFold && !trimOk(c);
    if(com&&c.useType)h += VehicleUse.tile(c);
    else if(!custom)h += '<details class="epa ymm" id="tEpa"' + (yFold && !yForced ? '' : ' open') + (yForced ? ' data-forced' : '') + '><summary>' + ymmTitle + (hasEpa(c) && c.year ? '' : '<small>no VIN? pick your car here</small>') + '</summary>' +
      '<div id="vinLookupLoading" role="status"></div><div class="epa-grid">'+[['eYear','Year'],['eMake','Make'],['eModel','Model'],['eOpt','Engine / transmission']].map(function(x,i){var pk=!(c.epaId&&hasEpa(c))&&epaPicks.get(c),value=c.epaId&&hasEpa(c)?[c.year,c.make,c.model,c.epaId][i]:pk?pk[i]||'':'',label=i===3?(pk?pk[4]:c.epaOption)||'Saved EPA selection':i===2?vehicleLabel(pk?{year:pk[0],make:pk[1],model:value}:c,value):value;return '<label class="nf"><span>'+x[1]+'<span class="req" aria-label="required">*</span></span><select id="'+x[0]+'" aria-label="'+x[1]+'" required'+(x[0]==='eYear'&&value?' data-saved-epa="1"':'')+(x[0]==='eYear'||value?'':' disabled')+'><option value="">'+x[1]+'</option>'+(value?'<option selected value="'+esc(value)+'">'+esc(label)+'</option>':'')+'</select></label>';}).join('')+'</div>' +
      '<div id="epaLoading" role="status">' + epaBusyHtml(c) + '</div><div class="epa-msg" id="eMsg"></div>' + trimHtml(c) + '</details>';
    if(custom&&!com)h += '<button type="button" class="btn tonal sm" id="gCatalog">Browse vehicles (NHTSA)</button>';
    if(custom&&!com)h+='<button type="button" class="btn tonal sm" id="gBuildCustom">Build completely custom vehicle</button>';
    if (custom&&!(com&&c.useType)) h += '<details class="epa ymm" id="gCustom" open><summary>'+(com?'Year / make / model':ymmTitle+'<small>Changing identity clears the previous EPA match and VIN association.</small>')+'</summary>' +
      '<div class="grid2"><label class="nf"><span>Year</span><input id="gCustomYear" type="number" inputmode="numeric" step="1" min="1886" max="9999" value="'+esc(c.year||'')+'"></label>' +
      '<label class="nf"><span>Make</span><input id="gCustomMake" type="text" value="'+esc(c.make||'')+'"></label></div>' +
      '<label class="nf wide"><span>Model</span><input id="gCustomModel" type="text" value="'+esc(c.model||'')+'"></label>' +
      (com?'<p class="lead small keep">You can also use just a name.</p>':trimHtml(c) + '<p class="lead small keep">These are your entries, not EPA ratings. Set the tank size, speed curve and observed city/highway mileage below. You can also use just a name.</p>')+'</details>';
    if(com)h+=VehicleUse.mileageHtml(c,U.per);
    h += paintHtml(c);
    h += carousel(c, true);
    syncUsable(c);var packCap=builtInPack(c),packFixed=!!(packCap&&packCap.usable>0);var tankFindable = k === 'gas' && !com && !!tankKey(c), tankLocked = !trimOk(c);   // the trim can change it: pick that first
    h += '<div class="grid2 g-pair"><label class="nf"><span>' + U.cap + '<span class="req" aria-label="required">*</span><small>' + esc(tankLocked ? 'choose your trim first' : packFixed ? 'usable capacity of '+packCap.label : packCap ? 'no published usable capacity for this pack: enter yours' : com && k !== 'ev' ? 'all the vehicle’s tanks together' : c.tankSrc || (k === 'ev' ? 'what the car can use, not the gross pack' : 'from your owner\'s manual')) + '</small></span>' +
      '<span class="tk-join' + (tankFindable ? ' has-find' : '') + '"><input type="number" inputmode="decimal" step="0.1" min="0.1" required id="gTank" value="' + esc(c.tank || '') + '"' + (tankLocked || packFixed ? ' disabled' : '') + '>' +
      (tankFindable ? '<button type="button" class="btn primary sm tk-find" id="gTankFind" aria-label="Look the tank size up again"' + (tankBusy[c.id] || tankLocked ? ' disabled' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg></button>' : '') + '</span></label>';
    // under the row, so the two boxes stay level
    var TL = c.tankLookup, seeBtn = '<button type="button" class="btn tonal sm" id="gTankSee">See Brave\'s answer</button>';
    var tkExtra = tankLocked ? '' : tankFindable && tankBusy[c.id] ? BraveLookup.progress('Asking Brave Search','tank') :
      tankFindable && TL && TL.odd && !(+c.tank > 0) ? '<div class="tz-guess tk-guess">Brave Search\'s answer says <b>' + TL.gal + ' gal</b>, too small for this car, so it wasn\'t filled in. Enter the capacity from your owner\'s manual.' + '<div class="tz-gbtns">' + seeBtn + '</div></div>' :
      tankFindable && TL && TL.failed && !(+c.tank > 0) ? '<small class="tk-fail">No answer yet. <a href="#" id="gTankShow">Complete Brave verification</a>, or enter a known capacity.</small>' :
      TL && TL.gal && !TL.failed && !TL.ok && c.tankSrc === TANK_SRC && +c.tank === r2(TL.gal) ? '<div class="tz-guess tk-guess">Brave Search says: <b>' + TL.gal + ' gal</b>.' + '<div class="tz-gbtns"><button type="button" class="btn tonal sm" id="gTankYes">That\'s right</button>' + seeBtn + '</div></div>' : '';
    var legacyPeak = peakWanted(c);
    var dcFindable = legacyPeak && !!tankKey(c), DL = c.dcKwLookup, dcSee = '<button type="button" class="btn tonal sm" id="gDcSee">See Brave\'s answer</button>';
    if (k === 'ev') tkExtra += tankLocked || !dcFindable ? '' : dcBusy[c.id] ? BraveLookup.progress('Asking Brave Search for the DC charging rate','dckw') :
      DL && DL.failed && !(+c.dcKw > 0) ? '<small class="tk-fail dc-fail">No DC charging rate yet. <a href="#" id="gDcShow">Complete Brave verification</a>, or leave it blank (150 kW).</small>' :
      DL && DL.kw && !DL.ok && c.dcKwSrc === DC_SRC && +c.dcKw === DL.kw ? '<div class="tz-guess tk-guess dc-guess">Brave Search says the fastest DC charging is <b>' + DL.kw + ' kW</b>.<div class="tz-gbtns"><button type="button" class="btn tonal sm" id="gDcYes">That\'s right</button>' + dcSee + '</div></div>' : '';
    if (k === 'ev') h += (legacyPeak?'<label class="nf"><span>Fastest DC charging (kW)<small>' + esc(tankLocked ? 'choose your trim first' : c.dcKwSrc || 'the car\'s peak · blank = 150') + '</small></span>' +
      '<span class="tk-join' + (dcFindable ? ' has-find' : '') + '"><input type="number" inputmode="numeric" step="1" id="gDcKw" value="' + esc(c.dcKw || '') + '">' +
      (dcFindable ? '<button type="button" class="btn primary sm tk-find" id="gDcFind" aria-label="Look the DC charging rate up again"' + (dcBusy[c.id] || tankLocked ? ' disabled' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg></button>' : '') + '</span></label>':'') + '</div>' +
      '<div class="grid2"><label class="nf"><span>Charge port</span><select id="gPlug">' + opts(PLUGS, c.plug || 'CCS') + '</select></label>' +
      '<label class="nf chk"><span>I carry an adapter<small>' + ((c.plug || 'CCS') === 'NACS' ? 'NACS → CCS: CCS fast chargers too' : (c.plug || 'CCS') === 'CCS' ? 'CCS → NACS: Tesla Superchargers open to other cars too' : 'no common adapter') + '</small></span><input type="checkbox" id="gAdapter"' + (c.adapter ? ' checked' : '') + '></label></div>';
    else if(com) h += '</div>';
    else h += '<label class="nf"><span>Speed curve<small>how its mileage drops at higher speeds' + esc(auto) + '</small></span><select id="gType"' + (k === 'h2' ? ' disabled' : '') + '>' + Object.keys(SP.TYPES).map(function (t) {
      return '<option value="' + t + '"' + ((c.type || 'car') === t ? ' selected' : '') + '>' + SP.TYPES[t].label + '</option>'; }).join('') + '</select></label></div>';
    h += tkExtra;   // 0.0.653 (owner): Brave's tank answer and its buttons right under the tank box, above Commercial truck
    h += '<label class="nf chk"><span>Weigh stations as rest stops<small>For commercial trucks: include weigh facilities in rest-stop searches.</small></span><input type="checkbox" id="gCommercialTruck"' + (c.commercialTruck === true ? ' checked' : '') + '></label>' + RigUI.vehicleHtml(c, com) + (window.DrivingHoursUI ? DrivingHoursUI.garageHtml(c) : '');
    // engine, transmission, drive, fuel and features: changed here (the Garage page's About this car only shows them)
    if(k==='ev'){
      var ep=c.propulsion||{};
      var eOld=$('gEnergy');if(eOld)energyOpen=eOld.open;   // kept open across redraws (typing a curve value redraws)
      h+='<details class="card ed-details" id="gEnergy"'+(energyOpen?' open':'')+'><summary>Energy & charging estimates</summary><p class="lead small">Your installed pack sets fast-charging times. EPA or your recorded efficiency estimates driving range.</p>'+speedCurveNote(c)+(ep.profile==='tum-m3-lfp'?'<label class="nf chk"><span>Use saved CATL LFP thermal model<small>Applies to temperature effects for the measured 2020 Model 3 SR+.</small></span><input type="checkbox" id="gLegacyThermal" checked></label>':'')+'<label class="nf chk"><span>Heat pump fitted</span><input type="checkbox" id="gHeatPump"'+(ep.heatPump?' checked':'')+'></label><label class="nf chk"><span>Precondition before fast charging (estimated)</span><input type="checkbox" id="gPrecondition"'+(ep.precondition?' checked':'')+'></label>'+curveHtml(c)+'</details>';
    }
    h += phevSection(c);
    var dOld = $('gDetails'); if (dOld) detOpen = dOld.open;   // its toggle event comes a task later: a redraw before it would close it
    h += '<details class="card g-obs ed-details" id="gDetails"' + (detOpen ? ' open' : '') + '><summary><span>Details<small>engine, transmission, drive, fuel, features</small></span></summary>' + infoPanel(c) + '</details>' + (S.cars.length > 1 || !(editSnap && editSnap.isNew) ? '<button class="btn tonal danger" id="gRemove">Remove this car</button>' : '') + '</div>';
    return h;
  }
  // ---------- plug-in hybrids (phev.js): car.phev is what trips use; the EPA's numbers plus your battery / range ----------
  function phevMsg(p){return 'Plug-in hybrid: '+(p.evRangeMi?p.evRangeMi+' mi on the battery':'electric range unknown')+(p.kwhPer100mi?', '+p.kwhPer100mi+' kWh per 100 mi':'')+(p.usableKwh?', '+p.usableKwh+' kWh usable':'')+(p.csMpg?', '+p.csMpg+' mpg on gas once it\u2019s used up':'')+'.';}
  function phevOffer(where){return '<div class="phev-offer" data-phev-offer="'+where+'"><p class="lead small keep"><b>The EPA lists this car as a plug-in hybrid.</b> Set it up as one so trips can use its electric miles? Nothing changes until you do.</p><div class="phev-btns"><button type="button" class="btn primary sm" data-phev="yes">Set up as plug-in hybrid</button><button type="button" class="btn tonal sm" data-phev="no">Not now</button></div></div>';}
  var PHEV_Q={range:'How far it goes on electricity alone from a full charge. Older batteries hold less: enter what yours gets now. Blank = the EPA\u2019s number.',
    usable:'The part of the battery the car actually uses (smaller than the battery\u2019s full size). The EPA doesn\u2019t publish it: it\u2019s on spec sheets and owner forums. For an older battery, enter what it holds now. Blank = unknown; trips then use the electric range.',
    kwh:'Electricity per 100 miles on the battery, from the EPA. It counts charging losses, so it\u2019s what you pay for at home.',
    cs:'Gas mileage once the battery is used up (the EPA\u2019s charge-sustaining test). Trips use it after the electric miles.',
    blended:'In a blended plug-in hybrid the engine can start even with charge left (hard acceleration, high speed, heat or cold). An all-electric one drives on the battery until it runs low.'};
  function phevSection(c){
    var custom=c.addMode==='custom'&&c.power==='phev';
    if(!c.phev&&!custom)return PHEV.offerable(c)?'<div class="card ed-details phev-card" id="gPhev"><h4>Plug-in hybrid</h4>'+phevOffer('editor')+'</div>':'';
    if(!c.phev)PHEV.accept(c);
    var e=c.phevEpa||{},u=c.phevUser||{},t=function(v,unit,label,q){return '<div><b>'+(v==null?'—':v+(unit?' '+unit:''))+A.qBtn(q)+'</b><span>'+label+'</span></div>';},imp=PHEV.impliedKwh(e);
    var h='<div class="card ed-details phev-card" id="gPhev"><h4>Plug-in hybrid battery</h4>';
    if(c.phevEpa)h+='<div class="epa-tiles phev-tiles">'+t(e.evRangeMi,'mi','Electric range (EPA)',PHEV_Q.range)+t(e.kwhPer100mi,'','kWh per 100 mi',PHEV_Q.kwh)+t(e.csMpg,'mpg','On gas, battery used up',PHEV_Q.cs)+t(e.charge240h,'h','Full charge at 240 V','From the EPA: hours to charge an empty battery on a 240 V (Level 2) charger.')+'</div>'+
      (e.blended!=null?'<p class="lead small keep">'+(e.blended?'Blended: the engine can start before the battery runs out.':'All-electric until the battery runs low.')+A.qBtn(PHEV_Q.blended)+'</p>':'');
    else h+='<p class="lead small keep">No EPA record for this car: enter its electric range and usable battery.</p>';
    h+='<div class="grid2"><label class="nf"><span>Electric range<small>miles. '+PHEV_Q.range+'</small></span><input type="number" inputmode="decimal" id="gPhevRange" min="1" max="500" step="1" placeholder="'+(e.evRangeMi||'')+'" value="'+(u.evRangeMi||'')+'"></label>'+
      '<label class="nf"><span>Usable battery<small>kWh. '+PHEV_Q.usable+'</small></span><input type="number" inputmode="decimal" id="gPhevUsable" min="0.5" max="200" step="0.1" placeholder="'+(imp?'about '+imp:'kWh')+'" value="'+(u.usableKwh||'')+'"></label></div>'+
      '<p class="lead small keep">Your numbers stay when the VIN or EPA lookup is run again.'+(imp?' The EPA\u2019s numbers work out to about '+imp+' kWh from the wall for the full electric range.':'')+'</p></div>';
    return h;
  }
  function phevBind(c){
    document.querySelectorAll('[data-phev]').forEach(function(b){b.onclick=function(){if(b.dataset.phev==='yes'){PHEV.accept(c);LG.info('car','Set up as a plug-in hybrid',{id:c.epaId});}else{PHEV.decline(c);LG.info('car','Plug-in hybrid setup declined',{id:c.epaId});}draw();changed();};});
    [['gPhevRange','evRangeMi'],['gPhevUsable','usableKwh']].forEach(function(f){var el=$(f[0]);if(el)el.onchange=function(){PHEV.setUser(c,f[1],this.value);draw();changed();};});
  }
  // a saved car the EPA matched as a plug-in hybrid before Gasket kept its plug-in numbers: read its EPA record once
  var phevAsked={};
  function phevCheck(c){
    if(!c||c.power!=='phev'||!c.epaId||c.phevEpa||c.addMode==='custom'||phevAsked[c.id+'|'+c.epaId])return;
    var id=c.epaId;phevAsked[c.id+'|'+id]=true;
    epaGet(encodeURIComponent(id)).then(function(body){if(String(c.epaId)!==String(id)||S.cars.indexOf(c)<0)return;var v=JSON.parse(body);if(PHEV.applyRecord(c,v,{setUp:false})==='none')return;LG.info('car','Saved car is an EPA plug-in hybrid',{id:id,offer:PHEV.offerable(c)});draw();save();}).catch(function(e){LG.debug('car','Plug-in hybrid check failed',{message:e.message});});
  }
  // ---------- the DC charging curve (chargecurve.js): what the planner charges by, editable ----------
  function curveSvg(points){
    var pk=Math.max(1,ChargeCurve.peak(points)),xy=function(p){return (p[0]*2.8+10).toFixed(1)+','+(90-p[1]/pk*76).toFixed(1);};
    return '<svg class="dc-curve-svg" viewBox="0 0 300 104" role="img" aria-label="Charging power falls from '+Math.round(pk)+' kW as the battery fills"><path class="dc-axis" d="M10 14V90H290"/>'+
      '<polyline class="dc-line" points="'+points.map(xy).join(' ')+'"/><text x="10" y="102">0%</text><text x="150" y="102" text-anchor="middle">50%</text><text x="290" y="102" text-anchor="end">100%</text><text x="14" y="11">'+Math.round(pk)+' kW</text></svg>';
  }
  // An established pack sets the usable capacity from that pack; the EPA range estimate or a VIN's gross pack × 92% never stands in for it.
  var PACK_USABLE='usable capacity of the selected pack';
  function builtInPack(c){var cc=kind(c)==='ev'&&c.addMode!=='custom'?ChargeCurve.selected(c):null;return cc&&cc.pack?cc:null;}
  function syncUsable(c){var cc=builtInPack(c);if(!cc)return;
    if(cc.usable>0){if(+c.tank!==cc.usable||c.tankSrc!==PACK_USABLE){c.tank=cc.usable;c.tankSrc=PACK_USABLE;}}
    else if(c.tankSrc===PACK_USABLE||/^(estimated|VIN:)/.test(c.tankSrc||'')){c.tank='';c.tankSrc='';}}
  var manualPackDrafts=new WeakMap();
  function curveHtml(c){
    var cc=ChargeCurve.selected(c),research=ChargeCurve.installedResearch(c);
    var catalog=c.addMode==='custom'?[]:ChargeCurve.packs(c);
    var automatic=c.addMode==='ev'&&!c.dcPack&&catalog.length===1;
    var manual=c.dcPack==='manual'||!!(research&&!research.points)||c.addMode==='custom'&&!cc;
    var draft=manualPackDrafts.get(c),showEditor=manual||!!draft||!!(cc&&c.dcCurve);
    var rows=draft||(cc?cc.points:ChargeCurve.EDIT_AT.map(function(p){return [p,''];}));
    var choices=catalog.map(function(p){return '<option value="'+esc(p.id)+'"'+(c.dcPack===p.id||automatic?' selected':'')+'>'+esc(p.label)+'</option>';}).join('');
    return '<div class="dc-curve" id="gDcCurve">'+
      (choices?'<label class="nf"><span>Battery pack</span><select id="gDcPack"><option value="">Select your pack</option>'+choices+'</select></label>':'')+
      (cc?'<div class="dc-curve-h"><b>DC charging curve</b><small>'+esc(cc.label)+'</small></div>'+curveSvg(cc.points)+(cc.source?'<a href="'+esc(cc.source)+'" target="_blank" rel="noopener">Review measured source</a>':''):'')+
      (!showEditor?(cc?'<button type="button" class="btn tonal sm" id="gEditCurve">Edit charging curve</button>':!choices?'<p class="lead small">No established charging profile for this vehicle.</p>':''):'')+
      (!cc&&!manual&&c.addMode!=='ev'?'<button type="button" class="btn tonal sm" id="gManualCurve">Enter charging curve</button>':'')+
      (showEditor?(manual&&!research?'<label class="nf"><span>Profile name</span><input id="gDcPackName" required value="'+esc(c.dcPackName||'')+'"></label>':'')+
      '<p class="lead small">Enter DC charging power in kW at each battery percentage.</p><div class="dc-curve-grid">'+rows.map(function(r){return '<label class="nf"><span>'+r[0]+'%</span><input type="number" inputmode="decimal" min="1" max="1000" step="any" required data-dc-pct="'+r[0]+'" aria-label="kW at '+r[0]+'% charge" value="'+r[1]+'"></label>';}).join('')+'</div>'+
      (!manual?'<button type="button" class="btn tonal sm" id="gResetCurve">Restore original curve</button>':''):'')+'</div>';
  }
  function bindCurve(c){
    var host=$('gDcCurve');if(!host)return;
    var select=$('gDcPack');
    if(select)select.onchange=function(){
      delete c.dcCurve;delete c.dcPackName;delete c.dcResearchPack;manualPackDrafts.delete(c);
      c.dcPack=this.value;changed();draw();
    };
    if($('gManualCurve'))$('gManualCurve').onclick=function(){c.dcPack='manual';changed();draw();};
    if($('gEditCurve'))$('gEditCurve').onclick=function(){manualPackDrafts.set(c,ChargeCurve.selected(c).points);draw();};
    if($('gResetCurve'))$('gResetCurve').onclick=function(){delete c.dcCurve;manualPackDrafts.delete(c);changed();draw();};
    var name=$('gDcPackName');
    if(name)name.onchange=function(){c.dcPack='manual';c.dcPackName=this.value.trim();changed();editorGate(c);};
    host.querySelectorAll('[data-dc-pct]').forEach(function(el){el.onchange=function(){
      if(!host.isConnected)return;
      if(c.addMode==='custom'&&!c.dcPack)c.dcPack='manual';
      var rows=Array.from(host.querySelectorAll('[data-dc-pct]')).map(function(input){return [+input.dataset.dcPct,input.value];});
      manualPackDrafts.set(c,rows);
      var curve=ChargeCurve.clean(rows);
      if(curve&&curve.length===rows.length)c.dcCurve=curve;
      else if(c.dcPack==='manual'||ChargeCurve.installedResearch(c)&&!ChargeCurve.installedResearch(c).points)delete c.dcCurve;
      changed();editorGate(c);
    };});
  }
  function infoLine(c) {
    var i = c.info || {}, bits = [POWER_PLAIN[c.power] || '', enginePlain(c).text, i.drive ? DRIVE_PLAIN[i.drive] || '' : ''].filter(Boolean);
    return bits.length ? bits.join(' · ') : 'engine, transmission, features, tires';
  }
  // ---------- versions of a model (the EPA's options for the year / make / model, with its 2WD / AWD siblings) ----------
  var DRV_SUFFIX = /\s+(2WD|4WD|AWD|FWD|RWD|4x4)$/i;
  function isCustom(c) { return !c.epaId && !c.vin; }
  function baseOf(c) { return String(c.epaBase || c.model || '').replace(DRV_SUFFIX, '').trim(); }
  function variantKey(c) { return c.year && c.make && baseOf(c) ? c.year + '|' + c.make + '|' + baseOf(c) : ''; }
  /** "Auto (S6), 6 cyl, 3.5 L, Turbo" (+ the model's drive suffix) -> its parts. */
  function parseOpt(text, model) {
    var t = String(text || ''), m;
    var p = { displ: (m = /([\d.]+)\s*L\b/.exec(t)) ? m[1] : '', cyl: (m = /(\d+)\s*cyl/i.exec(t)) ? m[1] : '',
      trans: /variable gear|\bAV\b|AV-S\d|CVT/i.test(t) ? 'cvt' : /\(AM/i.test(t) ? 'dct' : /^auto/i.test(t) ? 'auto' : /^man/i.test(t) ? 'manual' : '',
      n: (m = /\((?:S|A|AM-S|AM|M|AV-S)(\d+)\)/i.exec(t)) ? +m[1] : 0,
      asp: /turbo/i.test(t) ? 'turbo' : /super/i.test(t) ? 'super' : 'na' };
    var dm = DRV_SUFFIX.exec(model || '');
    p.drive = dm ? ({ '2WD': '2wd', FWD: 'fwd', RWD: 'rwd', AWD: 'awd', '4WD': '4wd', '4X4': '4wd' }[dm[1].toUpperCase()] || '') : '';
    return p;
  }
  function variantText(p) {
    return [p.displ ? p.displ + '-liter' + (p.cyl ? ' ' + p.cyl + '-cylinder' : '') + (p.asp && p.asp !== 'na' ? ', ' + ASP_PLAIN[p.asp].toLowerCase() : '') : '',
      p.trans ? transPlain({ trans: p.trans, transN: p.n }).toLowerCase() : '',
      p.drive ? (p.drive === '2wd' ? 'two-wheel drive' : (DRIVE_PLAIN[p.drive] || '').toLowerCase()) : ''].filter(Boolean).join(' · ');
  }
  function variantList(c) { return c.variants && c.variants.key === variantKey(c) && c.variants.list ? c.variants.list.filter(function (v) { return v.id === String(c.epaId) || PHEV.knownId(v.id) === (c.power === 'phev'); }) : []; }   // a gas car's versions leave out the plug-in one of the same name, and the other way round
  /** Which details differ between this model's versions (nothing when the VIN says which one it is). */
  function varies(c) {
    var l = variantList(c), out = {};
    if (c.vin || l.length < 2) return out;
    ['displ', 'cyl', 'asp', 'trans', 'n', 'drive'].forEach(function (k) { var seen = {}; l.forEach(function (x) { seen[x.p[k]] = 1; }); if (Object.keys(seen).length > 1) out[k] = true; });
    return { engine: out.displ || out.cyl, asp: out.asp, trans: out.trans || out.n, drive: out.drive };
  }
  var variantBusy = {};
  async function loadVariants(c) {
    var key = variantKey(c); if (!key || !call || variantBusy[key]) return;
    variantBusy[key] = true;
    try {
      var base = baseOf(c), list = [];
      var models = items(await epaGet('menu/model?year=' + encodeURIComponent(c.year) + '&make=' + encodeURIComponent(c.make),null)).map(function (x) { return String(x.value); })
        .filter(function (m) { return m.replace(DRV_SUFFIX, '').trim() === base; });
      for (var j = 0; j < models.length; j++) {
        items(await epaGet('menu/options?year=' + encodeURIComponent(c.year) + '&make=' + encodeURIComponent(c.make) + '&model=' + encodeURIComponent(models[j]),null))
          .forEach(function (x) { list.push({ id: String(x.value), text: x.text, model: models[j], p: parseOpt(x.text, models[j]) }); });
      }
      c.variants = { key: key, t: Date.now(), list: list };
      LG.info('car', 'Versions of ' + shortName(c) + ': ' + list.length);
      save();
    } catch (e) { LG.warn('car', 'Versions', String(e.message || e)); c.variants = { key: key, t: Date.now(), list: [], error: true }; }
    variantBusy[key] = false;
    if (car() === c) draw();
  }
  async function pickVariant(c, id) {
    var x = variantList(c).filter(function (v) { return v.id === id; })[0];
    verOpen = false;
    if (!x || id === c.epaId) { draw(); return; }
    try {
      var v = JSON.parse(await epaGet(encodeURIComponent(id)));
      var r = applyEpa(c, v, id, x.text, true);
      if (r.error) { A.toast && A.toast(r.error); draw(); return; }
      LG.info('car', 'Version picked: ' + x.text);
      draw(); changed();
    } catch (e) { A.toast && A.toast('Couldn\'t reach the EPA: ' + (e.message || e)); draw(); }
  }

  // ---------- about this car ----------
  var verOpen = false, featOpen = false, detOpen = false, energyOpen = false;
  var TILE_Q = {
    power: 'What makes the car go: a <b>gas engine</b>; a <b>diesel engine</b>; a <b>hybrid</b>, with a gas engine and an electric motor that share the work and charge themselves; a <b>plug-in hybrid</b>, which also charges from the wall; <b>fully electric</b>; or a <b>hydrogen fuel cell</b>, which makes electricity from hydrogen.',
    engine: 'The engine\'s size is the total space inside its cylinders, in liters. Bigger engines and more cylinders usually mean more power and more fuel used.',
    asp: 'How air gets into the engine. With <b>no turbocharger</b>, the engine breathes on its own. A <b>turbocharger</b> uses exhaust to push in extra air, so a small engine makes big-engine power; a <b>supercharger</b> does the same, driven by the engine.',
    trans: 'How the engine\'s power reaches the wheels. An <b>automatic</b> shifts gears for you. One with <b>no fixed gears</b> changes smoothly instead (a continuously variable transmission). A <b>hybrid automatic</b> blends the engine and motor (power-split). <b>Dual-clutch</b> automatics shift very quickly.',
    drive: 'Which wheels the engine turns. <b>Front-wheel drive</b> is the most efficient. <b>All-wheel</b> and <b>four-wheel drive</b> help on snow, mud and dirt but use a little more fuel. Part-time four-wheel drive should only be on for loose or slippery ground.'
  };
  function tile(key, label, value, q, dd, missing) {
    var v = value ? esc(value) : '<span class="ac-none">Not known</span>';
    return '<div class="ac-tile' + (missing ? ' miss' : '') + '"><div class="ac-k">' + esc(label) + (q ? A.qBtn(q) : '') + '</div>' +
      (missing ? missing : dd ? '<button type="button" class="ac-v ac-dd" data-ver="' + key + '" aria-label="' + esc(label) + ': pick your version">' + v + '<i aria-hidden="true">▾</i></button>' : '<div class="ac-v">' + v + '</div>') + '</div>';
  }
  function plainOpts(map, cur) { return '<option value="">Pick…</option>' + Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join(''); }
  function tilesPanel(c) {
    var i = c.info || {}, k = kind(c), V = varies(c), list = variantList(c), en = enginePlain(c);
    if (!c.vin && variantKey(c) && (!c.variants || c.variants.key !== variantKey(c) || Date.now() - c.variants.t > 30 * 864e5)) loadVariants(c);
    var gasLike = c.power !== 'ev' && c.power !== 'h2';
    // a detail the records don't have: you can fill it in (a little menu in the tile)
    var miss = function (key, map) { return i[key] ? '' : '<select class="ac-set" data-set="' + key + '" aria-label="Set it">' + plainOpts(map, '') + '</select>'; };
    var h = '<div class="ac-tiles">' +
      tile('power', 'Powertrain', POWER_PLAIN[c.power] || '', TILE_Q.power) +
      tile('engine', k === 'ev' ? 'Motor' : k === 'h2' ? 'Fuel cell' : 'Engine', en.text, TILE_Q.engine + (en.code ? ' Engine code: <b>' + esc(en.code) + '</b>.' : ''), V.engine) +
      (gasLike ? tile('asp', 'Air intake', ASP_PLAIN[i.asp] || '', TILE_Q.asp, V.asp, miss('asp', ASP_PLAIN)) : '') +
      tile('trans', 'Transmission', transPlain(i), TILE_Q.trans, V.trans, i.trans ? '' : miss('trans', { auto: 'Automatic', manual: 'Manual', cvt: 'Automatic, no fixed gears (CVT)', ecvt: 'Hybrid automatic (eCVT)', dct: 'Dual-clutch automatic (DCT)', amt: 'Automated manual', single: 'Single speed' })) +
      tile('drive', 'Drivetrain', DRIVE_PLAIN[i.drive] || '', TILE_Q.drive, V.drive, miss('drive', DRIVE_PLAIN)) +
      '</div>';
    if (verOpen && list.length > 1 && !c.vin) {
      h += '<div class="ac-vers" id="gVers"><div class="sub-h">Which version is yours?</div><p class="lead small keep">The EPA lists ' + list.length + ' for the ' + esc(c.year + ' ' + c.make + ' ' + baseOf(c)) + '. Your owner\'s manual or window sticker says which. Adding your VIN settles it for good.</p>' +
        list.map(function (x) { return '<button type="button" data-vid="' + esc(x.id) + '" class="' + (x.id === c.epaId ? 'on' : '') + '">' + esc(variantText(x.p) || x.text) + '</button>'; }).join('') + '</div>';
    }
    return h;
  }
  function customPanel(c) {
    var i = c.info || {}, k = kind(c), gasLike = k === 'gas';
    return '<div class="lead small keep">A car you built yourself: set each part.</div>' +
      '<div class="grid2"><label class="nf"><span>Powertrain</span><select id="gPower"'+(c.addMode&&c.addMode!=='custom'||VehicleUse.commercial(c)?' disabled':'')+'>' + opts(POWER_PLAIN, c.power || 'gas') + '</select></label>' +
      '<label class="nf wide"><span>' + (k === 'ev' ? 'Motor(s)' : k === 'h2' ? 'Fuel cell / motor' : 'Engine') + '<small>' + (k === 'ev' ? 'e.g. Dual motor, 250 kW' : k === 'h2' ? 'e.g. 128 kW fuel cell, 134 kW motor' : 'e.g. 2.0L 4-cylinder, 6.0L V8') + '</small></span><input type="text" id="gEngine" maxlength="60" value="' + esc(i.engine || '') + '"></label></div>' +
      '<div class="grid2">' + (gasLike || c.power === 'hybrid' || c.power === 'phev' ? '<label class="nf"><span>Air intake</span><select id="gAsp">' + opts(ASP_PLAIN, i.asp, '—') + '</select></label>' : '') +
      '<label class="nf"><span>Transmission</span><select id="gTrans">' + opts({ auto: 'Automatic', manual: 'Manual', cvt: 'Automatic, no fixed gears (CVT)', ecvt: 'Hybrid automatic (eCVT)', dct: 'Dual-clutch automatic (DCT)', amt: 'Automated manual', single: 'Single speed' }, i.trans, '—') + '</select></label>' +
      (/^(auto|manual|dct|amt)$/.test(i.trans || '') ? '<label class="nf"><span>Speeds</span><input type="number" inputmode="numeric" min="2" max="12" step="1" id="gTransN" value="' + esc(i.transN || '') + '"></label>' : '') +
      '<label class="nf"><span>Drivetrain</span><select id="gDrive">' + opts(DRIVE_PLAIN, i.drive, '—') + '</select></label></div>';
  }
  function featPanel(c) {
    var i = c.info || {}, on = i.features || [], fs = i.featSrc || {};
    var fl = FEATURES.filter(function (f) { return featApplies(f, c); }).sort(function (a, b) { return a.label.localeCompare(b.label); });
    var n = fl.filter(function (f) { return on.indexOf(f.key) >= 0; }).length;
    return '<details class="ac-feats" id="gFeats"' + (featOpen ? ' open' : '') + '><summary><span>Features ' + A.qBtn('Checked ones marked "from your VIN" or "from the EPA" are confirmed. Check anything else your car has: Advisory uses this list.') + '</span></summary>' +
      '<button type="button" class="btn tonal" id="gAskFeatures">Ask Brave about unchecked features</button><p id="gFeatureStatus" role="status"></p><div class="ac-flist">' + fl.map(function (f) {
        var chk = on.indexOf(f.key) >= 0, conf = chk && (fs[f.key] === 'vin' || fs[f.key] === 'epa');
        return '<div class="ac-f"><label><input type="checkbox" data-feat="' + esc(f.key) + '"' + (chk ? ' checked' : '') + '><span>' + esc(f.label) +
          (fs[f.key]==='brave'?'<small>Suggested by Brave</small>':conf ? '<small>' + (fs[f.key] === 'vin' ? 'from your VIN' : 'from the EPA') + '</small>' : '') + '</span></label>' + A.qBtn(f.q) + '</div>';
      }).join('') + '</div></details>';
  }
  /** The Garage page's About this car: what's known, to read. Changing it is in Edit (the Details section). */
  function infoView(c) {
    var i = c.info || {}, k = kind(c), en = enginePlain(c), gasLike = c.power !== 'ev' && c.power !== 'h2';
    var h = '<div class="ac-tiles">' + tile('power', 'Powertrain', POWER_PLAIN[c.power] || '', TILE_Q.power) +
      tile('engine', k === 'ev' ? 'Motor' : k === 'h2' ? 'Fuel cell' : 'Engine', en.text, TILE_Q.engine + (en.code ? ' Engine code: <b>' + esc(en.code) + '</b>.' : '')) +
      (gasLike ? tile('asp', 'Air intake', ASP_PLAIN[i.asp] || '', TILE_Q.asp) : '') +
      tile('trans', 'Transmission', transPlain(i), TILE_Q.trans) + tile('drive', 'Drivetrain', DRIVE_PLAIN[i.drive] || '', TILE_Q.drive);
    if (k === 'gas') h += tile('grade', 'Fuel you buy', (P.GRADES[c.grade || 'regular'] || {}).label || c.grade || 'Regular', '');
    h += '</div>';
    var fs = i.featSrc || {}, on = (i.features || []).filter(function (x) { return FEATURES.some(function (f) { return f.key === x && featApplies(f, c); }); });
    h += '<div class="ac-fview"><div class="sub-h">Features</div>' + (on.length ? '<ul>' + on.map(function (x) { var f = FEATURES.filter(function (y) { return y.key === x; })[0]; return '<li>' + esc(f.label) + (fs[x] === 'vin' ? ' <small>from your VIN</small>' : fs[x] === 'epa' ? ' <small>from the EPA</small>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="lead small keep">None listed.</p>') + '</div>';
    return h;
  }
  function infoPanel(c) {
    var i = c.info || {}, k = kind(c);
    var fuel = k === 'ev' ? '' : k === 'h2' ? '' :
      '<label class="nf"><span>Fuel you buy<small>' + esc(c.epa && c.epa.fuel ? 'EPA: ' + c.epa.fuel : '&nbsp;') + '</small></span><select id="gGrade">' + (c.power==='diesel'?['diesel']:Object.keys(P.GRADES).filter(function(g){return g!=='diesel';})).map(function (g) { return '<option value="' + g + '"' + ((c.grade || 'regular') === g ? ' selected' : '') + '>' + P.GRADES[g].label + (g === 'diesel' ? '' : ' gasoline') + '</option>'; }).join('') + '</select></label>';
    var h = '';
    h += isCustom(c) ? customPanel(c) : tilesPanel(c);
    if (fuel) h += '<div class="grid2">' + fuel + '</div>';
    if (window.DefCar) h += DefCar.html(c);
    h += featPanel(c);
    h += '<label class="nf wide"><span>Weather-risk vehicle profile'+A.qBtn('Auto uses the EPA vehicle class or NHTSA body class as a high-profile estimate, not a ground-clearance measurement. Choose Low-riding for a sports car or lowered vehicle; override Auto for modified vehicles. No profile makes driving into floodwater safe.')+'</span><select id="gHazardProfile">'+opts({auto:'Auto (vehicle class)',normal:'Standard profile',low:'Low-riding',tall:'Tall / large vehicle'},i.hazardProfile||'auto',null)+'</select></label>';
    return h;
  }
  function obsPanel(c) {
    var hw = avg(c, 'highway'), ct = avg(c, 'city'), per = units(c).per;
    var help = '<b>What your car really gets.</b> Trip plans use the City and Highway numbers here (blank = the EPA\'s; % of EPA scales both). ' +
      'Every entry in your log counts too: the ones with a speed tune how your mileage changes with speed on each road of a trip, and “Use these” sets City and Highway from your log\'s averages.';
    var h = '<div class="obs-row"><div class="grid3">' +
      '<label class="nf"><span>City ' + per + '</span><input type="number" inputmode="decimal" step="0.1" id="oCity" placeholder="' + esc(hasEpa(c) ? fmtPer(c.epa.city) : '') + '" value="' + esc(c.obs.city || '') + '"></label>' +
      '<label class="nf"><span>Highway ' + per + '</span><input type="number" inputmode="decimal" step="0.1" id="oHwy" placeholder="' + esc(hasEpa(c) ? fmtPer(c.epa.hwy) : '') + '" value="' + esc(c.obs.hwy || '') + '"></label>' +
      '<label class="nf"><span>% of EPA</span><input type="number" inputmode="decimal" step="1" id="oPct" value="' + pctOf(c) + '"' + (hasEpa(c) ? '' : ' disabled') + '></label></div>' + A.qBtn(help) + '</div>';
    if (hw || ct) h += '<div class="lead small keep">Your log averages ' + [ct ? ct.mpg.toFixed(1) + ' city (' + ct.n + ')' : '', hw ? hw.mpg.toFixed(1) + ' highway (' + hw.n + ')' : ''].filter(Boolean).join(' · ') +
      '. <a href="#" id="oUseLog">Use these</a></div>';
    // adding an entry: its own menu
    h += '<details class="log-add" id="oAdd"' + (addOpen ? ' open' : '') + '><summary>Log mileage</summary><div class="grid2">' +
      '<label class="nf"><span>' + per + '<span class="req" aria-label="required">*</span></span><input type="number" inputmode="decimal" step="0.1" id="lMpg"></label>' +
      '<label class="nf"><span>Driving</span><select id="lKind"><option value="highway">Highway</option><option value="city">City</option><option value="mixed">Mixed</option></select></label>' +
      '<label class="nf"><span>Typical speed<small>mph you held · optional · tunes the cruising-speed curve</small></span><input type="number" inputmode="numeric" step="1" id="lSpeed"></label>' +
      '<label class="nf"><span>Date</span><input type="date" id="lDate" value="' + today() + '" max="' + today() + '"></label></div>' +
      '<button class="btn tonal" id="lAdd">Add to the log</button></details>';
    // the log: a table you can sort by any column and filter
    if (!c.entries.length) return h + '<div class="lead small keep">No logged mileage yet. Log a tank or a stretch of driving above — add the speed you held to calibrate the cruising-speed card.</div>';
    var F = logView.f;
    h += '<details class="log-filt" id="oFilt"' + (logView.open ? ' open' : '') + '><summary>Filter <small id="oCount"></small></summary>' +
      '<div class="lf-row"><span>' + per + '</span><input type="number" inputmode="decimal" data-lf="mpgLo" placeholder="from" value="' + esc(F.mpgLo) + '"><i>–</i><input type="number" inputmode="decimal" data-lf="mpgHi" placeholder="to" value="' + esc(F.mpgHi) + '"></div>' +
      '<div class="lf-row"><span>mph</span><input type="number" inputmode="numeric" data-lf="mphLo" placeholder="from" value="' + esc(F.mphLo) + '"><i>–</i><input type="number" inputmode="numeric" data-lf="mphHi" placeholder="to" value="' + esc(F.mphHi) + '"></div>' +
      '<div class="lf-row"><span>Dates</span><input type="date" data-lf="dLo" value="' + esc(F.dLo) + '"><i>–</i><input type="date" data-lf="dHi" value="' + esc(F.dHi) + '"></div>' +
      '<div class="chips mini lf-kinds">' + ['city', 'highway', 'mixed'].map(function (k) { return '<button type="button" data-lk="' + k + '" class="' + (F.kinds[k] === false ? '' : 'on') + '">' + KIND_NAME[k] + '</button>'; }).join('') +
      '<button type="button" class="lf-clear" id="oFiltClear">Clear</button></div></details>';
    return h + '<div class="log-list" id="oLog">' + logTable(c) + '</div>';
  }
  var KIND_NAME = { city: 'City', highway: 'Highway', mixed: 'Mixed' };
  var addOpen = false;
  var logView = { sort: 'date', dir: -1, open: false, f: { mpgLo: '', mpgHi: '', mphLo: '', mphHi: '', dLo: '', dHi: '', kinds: {} } };
  function logRows(c) {
    var F = logView.f, n = function (v) { return v === '' || v == null ? null : +v; };
    var rows = c.entries.filter(function (e) {
      var m = +e.mpg, sp = e.speed ? +e.speed : null;
      if (n(F.mpgLo) != null && m < n(F.mpgLo)) return false;
      if (n(F.mpgHi) != null && m > n(F.mpgHi)) return false;
      if (n(F.mphLo) != null && !(sp != null && sp >= n(F.mphLo))) return false;
      if (n(F.mphHi) != null && !(sp != null && sp <= n(F.mphHi))) return false;
      if (F.dLo && String(e.date) < F.dLo) return false;
      if (F.dHi && String(e.date) > F.dHi) return false;
      return F.kinds[e.kind] !== false;
    });
    var key = logView.sort, dir = logView.dir;
    var val = function (e) { return key === 'mpg' ? +e.mpg : key === 'speed' ? (e.speed ? +e.speed : -1) : key === 'kind' ? String(e.kind) : String(e.date) + e.id; };
    return rows.sort(function (a, b) { var x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * dir; });
  }
  function logTable(c) {
    var rows = logRows(c), per = units(c).per;
    var th = function (k, label) { return '<th><button type="button" data-sort="' + k + '" class="' + (logView.sort === k ? 'on' : '') + '">' + label + (logView.sort === k ? (logView.dir > 0 ? ' ▲' : ' ▼') : '') + '</button></th>'; };
    var h = '<table class="log-tbl"><thead><tr>' + th('date', 'Date') + th('mpg', per) + th('kind', 'Driving') + th('speed', 'mph') + '<th></th></tr></thead><tbody>';
    h += rows.map(function (e) {
      return '<tr class="log-row"><td>' + esc(fmtShort(e.date)) + '<small class="log-time">'+esc(loggedTime(e))+'</small></td><td><b>' + (+e.mpg).toFixed(1) + '</b></td><td>' + esc(KIND_NAME[e.kind] || e.kind) + '</td><td>' + (e.speed ? e.speed : '—') + '</td>' +
        '<td><button class="x sm" data-del="' + esc(e.id) + '" aria-label="Delete entry">✕</button></td></tr>';
    }).join('');
    if (!rows.length) h += '<tr><td colspan="5" class="lf-none">No entries match the filter.</td></tr>';
    return h + '</tbody></table>';
  }
  function fmtShort(d) { try { var p = String(d).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' }); } catch (e) { return d; } }
  function loggedTime(e){
    var legacy=/^e(\d{13})$/.exec(String(e.id||'')),at=Number(e.loggedAt)||(legacy?Number(legacy[1]):0);
    if(!Number.isFinite(at)||at<1e12||at>Date.now()+864e5)return 'Time not recorded';
    var d=new Date(at),day=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
    return 'Logged '+(day!==e.date?fmtShort(day)+' · ':'')+d.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  }
  /** Sorting, filtering and deleting in the log (the table alone is redrawn, so the filter boxes keep your typing). */
  function bindLog(c) {
    var box = $('oLog'); if (!box) return;
    var redo = function () { box.innerHTML = logTable(c); count(); };
    var count = function () { var el = $('oCount'), n = logRows(c).length; if (el) el.textContent = n === c.entries.length ? '· ' + n + ' entr' + (n === 1 ? 'y' : 'ies') : '· ' + n + ' of ' + c.entries.length; };
    count();
    box.onclick = function (ev) {
      var s = ev.target.closest('[data-sort]');
      if (s) { var k = s.dataset.sort; if (logView.sort === k) logView.dir = -logView.dir; else { logView.sort = k; logView.dir = k === 'kind' ? 1 : -1; } redo(); return; }
      var b = ev.target.closest('[data-del]'); if (!b) return;
      var e0 = c.entries.filter(function (e) { return e.id === b.dataset.del; })[0]; if (!e0) return;
      ask({ title: 'Delete this mileage entry?', body: esc((+e0.mpg).toFixed(1) + ' ' + units(c).per + ', ' + e0.kind + ' · ' + fmtDate(e0.date)), action: 'Delete' }).then(function (ok) {
        if (!ok) return; c.entries = c.entries.filter(function (e) { return e !== e0; }); draw(); changed();
      });
    };
    host.querySelectorAll('[data-lf]').forEach(function (i) { i.oninput = function () { logView.f[i.dataset.lf] = i.value; redo(); }; });
    host.querySelectorAll('[data-lk]').forEach(function (b) { b.onclick = function () { var k = b.dataset.lk; logView.f.kinds[k] = logView.f.kinds[k] === false; b.classList.toggle('on', logView.f.kinds[k] !== false); redo(); }; });
    if ($('oFiltClear')) $('oFiltClear').onclick = function () { logView.f = { mpgLo: '', mpgHi: '', mphLo: '', mphHi: '', dLo: '', dHi: '', kinds: {} }; draw(); };
    if ($('oFilt')) $('oFilt').addEventListener('toggle', function () { logView.open = $('oFilt').open; });
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function fmtDate(d) { try { var p = String(d).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); } catch (e) { return d; } }
  function avg(c, kind) {
    var es = c.entries.filter(function (e) { return e.kind === kind && +e.mpg > 0; });
    if (!es.length) return null;
    return { mpg: es.reduce(function (a, e) { return a + +e.mpg; }, 0) / es.length, n: es.length };
  }
  function ask(o) { return A.confirmDel ? A.confirmDel(o) : Promise.resolve(true); }
  function removeCar(c) {
    return ask({ title: 'Remove ' + shortName(c) + '?', body: 'Its mileage log and details go with it.', action: 'Remove' }).then(function (ok) {
      if (!ok) return;
      S.cars = S.cars.filter(function (x) { return x !== c; });
      if (!S.cars.some(function (x) { return x.id === S.carId; })) { S.carId = S.cars.length ? S.cars[0].id : ''; editing = false; editSnap = null; }   // the only car: the garage is empty again
      LG.info('car', 'Removed ' + shortName(c));
      var ext = !!externalEditDone; if (ext) { editing = false; editSnap = null; vinStates.delete(c); }
      draw(); changed();
      if (ext) finishExternalEdit(false, { removed: c.id });   // opened from the comparison: it drops this vehicle
    });
  }

  // ---------- the car's editor: a submenu with Discard changes / Save at the bottom ----------
  var ed = null;     // {pg, body, close}
  function drawEditor(c) {
    if (!editing) { if (ed) { var e0 = ed; ed = null; e0.closing = true; e0.close(); } return; }
    if (!ed || !ed.pg.isConnected) {
      ed = null;
      if (document.querySelector('.sub-page')) return;      // a page opened from it is up: the editor comes back when it closes
      var e = {}, close = A.subPage('Edit your car', '', function (b) {
        e.body = b; e.pg = b.closest('.sub-page'); e.pg.classList.add('car-edit');
        var nav = document.createElement('div'); nav.className = 'tp-nav sub-nav';
        nav.innerHTML = '<button class="btn tonal discard" id="gDiscard">Discard changes</button><button class="btn primary" id="gSave">Save</button>';
        e.pg.appendChild(nav);
        return function () {
          if (ed === e) ed = null;
          // another page opened over it (NHTSA's list, a picture): the editor comes back when that one closes
          if (!e.closing && editing) { var mo = new MutationObserver(function () { if (!document.querySelector('.sub-page')) { mo.disconnect(); if (editing) draw(); } }); mo.observe(document.body, { childList: true }); }
        };
      });
      e.close = close; ed = e;
      var back = function () { if (editorOk(car())) saveEdit(car()); else discardEdit(car()); };
      e.pg.querySelector('.sub-back').onclick = back;
      window.__subClose = function () { if (ed === e && !e.closing) back(); else close(); };
      // another subPage opening calls __subClose first: that must close this page, not save it
      var sp = A.subPage; A.subPage = function () { if (ed === e && !e.closing) { A.subPage = sp; close(); } else A.subPage = sp; return sp.apply(this, arguments); };
    }
    settle(ed.body);
    var sc = ed.body.scrollTop;
    ed.body.innerHTML = editPanel(c);
    ed.body.scrollTop = sc;
    $('gSave').disabled = !editorOk(c);
    if (A.qify) A.qify(ed.body);
  }
  var externalEditDone=null;
  function finishExternalEdit(saved,info){var cb=externalEditDone;externalEditDone=null;if(cb)cb(saved,info);}
  function saveEdit(c) {
    if (!editorOk(c)) { var n = !identityOk(c)?$('gName'):!trimOk(c)?$('gTrim'):$('gTank'); if (n) { n.classList.remove('pulse'); void n.offsetWidth; n.classList.add('pulse'); n.focus(); } return; }
    vinStates.delete(c);VehicleUse.forget(c);editSnap = null; editing = false; LG.info('car', 'Saved ' + shortName(c)); draw(); changed();finishExternalEdit(true);
  }
  function discardEdit(c) {
    A.confirmDiscard().then(function(ok){if(!ok||!editSnap||editSnap.id!==c.id)return;var snap=editSnap;if(snap.isNew){S.cars=S.cars.filter(function(x){return x.id!==c.id;});S.carId=S.cars.some(function(x){return x.id===snap.previous;})?snap.previous:S.cars.length?S.cars[0].id:'';}else{Object.keys(c).forEach(function(k){delete c[k];});Object.assign(c,JSON.parse(snap.before));}vinStates.delete(c);VehicleUse.forget(c);editSnap=null;editing=false;draw();changed();finishExternalEdit(false);});
  }
  function bind(c) {
    syncVinUi(c);
    if(ed&&ed.body){ed.body.querySelectorAll('details').forEach(function(d){d.addEventListener('toggle',function(){syncVinUi(c);});});}
    if($('gInfo'))$('gInfo').addEventListener('toggle',function(){syncVinUi(c);});
    // a picture problem must never leave the editor's buttons unbound (0.0.360: a failed Fuel API answer threw here)
    try { bindCarousel(c); } catch (e) { LG.error('car', 'Car picture controls failed: ' + e.message, String(e.stack || '').slice(0, 1200)); }
    if (editing && ed) bindPaints(c);
    host.querySelectorAll('[data-car]').forEach(function (b) {
      b.onclick = function () {
        if (b.dataset.car === '+') {
          addCar();return;
        } else { S.carId = b.dataset.car; editing = false; }
        LG.info('car', 'Selected ' + shortName(car()));
        draw(); changed();
      };
    });
    host.querySelectorAll('[data-rmcar]').forEach(function (b) {
      b.onclick = function (e) { e.stopPropagation(); var x = S.cars.filter(function (y) { return y.id === b.dataset.rmcar; })[0]; if (x) removeCar(x); };
    });
    phevBind(c); phevCheck(c);
    $('gEdit').onclick = function () { if (!editing) editSnap = { id: c.id, before: JSON.stringify(c), previous: S.carId }; editing = true; draw(); };
    if ($('gOrder')) $('gOrder').onclick = openOrder;
    fitEditRow(host.querySelector('.g-edit-row'));
    if($('gDiscard'))$('gDiscard').onclick=function(){discardEdit(c);};
    if ($('gSave')) $('gSave').onclick = function () { saveEdit(c); };
    if (editing && ed) {
      if ($('gVinGo')) {
        $('gVinGo').onclick = function () { lookupVin(c, $('gVin').value); };
        $('gVinEye').onclick = function () {
          vinShown = !vinShown; $('gVin').classList.toggle('masked', !vinShown);
          this.innerHTML = vinShown ? EYE_OFF : EYE; this.setAttribute('aria-label', (vinShown ? 'Hide' : 'Show') + ' the VIN'); this.setAttribute('aria-pressed', String(vinShown));
        };
        $('gVin').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); lookupVin(c, this.value); } };
        // the barcode on the door jamb / windshield label: read it, put it in the box and look it up
        if ($('gVinScan')) $('gVinScan').onclick = function () { VinScan.open().then(function (vin) { if (!vin || !$('gVin')) return; $('gVin').value = vin; lookupVin(c, vin); }); };
      }
      if ($('gName')) $('gName').onchange = function () { var v = this.value.trim(); c.nick = v; if (!(c.year && c.model)) c.name = v; if (!v) delete c.nick; draw(); changed(); };
      if($('gCatalog'))$('gCatalog').onclick=function(){openCatalog(c);};
      if($('gUse'))$('gUse').onchange=function(){switchMode(c,this.value==='commercial'?'c-fuel':'fuel');};
      if($('gAddMode'))$('gAddMode').onchange=function(){switchMode(c,this.value);};
      if(VehicleUse.commercial(c))bindUse(c);
      if($('gBuildCustom'))$('gBuildCustom').onclick=function(){openCustom(c);};
      document.querySelectorAll('[data-entry]').forEach(function(b){b.onclick=function(){c.entryMode=b.dataset.entry;draw();save();};});
      if($('gName'))$('gName').oninput=function(){if($('gSave'))$('gSave').disabled=!editorOk(Object.assign({},c,{nick:this.value.trim(),name:this.value.trim()||c.name}));};
      ['Year','Make','Model'].forEach(function(part){var el=$('gCustom'+part);if(!el)return;el.onchange=function(){var v=this.value.trim(),key=part.toLowerCase();if(part==='Year'){var n=Number(v);v=v&&Number.isInteger(n)&&n>=1886&&n<=9999?n:'';}if(c[key]!==v){var was=vehicleWas(c),old=String(c[key]||'').toLowerCase();if(old&&old!==String(v).toLowerCase())vehicleChanged(c,was,true);epaInvalidate(c);detachVin(c);delete c.epaId;delete c.epaBase;delete c.epa;delete c.vpicModel;delete c.catalog;}c[key]=v;if(VehicleUse.commercial(c)&&c.year&&c.make&&c.model)c.name=[c.year,c.make,c.model].join(' ');draw();if($('gCustom'))$('gCustom').open=true;changed();};});
      if ($('gTrim')) {
        $('gTrim').oninput = function () { if ($('gSave')) $('gSave').disabled = !editorOk(Object.assign({}, c, { trim: this.value.trim() })); };
        $('gTrim').onchange = function () { setTrim(c, this.value); };
      }
      if ($('gNoTrim')) $('gNoTrim').onchange = function () { setNoTrim(c, this.checked); };
      if ($('gTrimSel')) $('gTrimSel').onchange = function () {
        if (this.value === '__other') { trimOther[c.id] = true; draw(); if ($('gTrim')) $('gTrim').focus(); return; }
        delete trimOther[c.id]; setTrim(c, this.value);
      };
      if (!c.noTrim && !VehicleUse.commercial(c) && trimKey(trimCar(c)) && !trimState(trimCar(c))) trimFind(trimCar(c));
      if($('gTrimRetry'))$('gTrimRetry').onclick=function(){var key=trimKey(trimCar(c));delete trimMem[key];A.KV.put('trims',TRIM_V+key,null);trimFind(trimCar(c));};
      $('gTank').onchange = function () { var v = parseFloat(this.value); c.tank = v > 0 ? r2(v) : ''; c.tankSrc = v > 0 ? 'you entered it' : ''; changed(); draw(); };
      if ($('gTankFind')) $('gTankFind').onclick = function () { if (c.tankSrc === 'you entered it') c.tankSrc = ''; tankFind(c, false); };
      if ($('gTankShow')) $('gTankShow').onclick = function (e) { e.preventDefault(); tankFind(c, true); };
      // Brave's tank answer, like the spare's: confirm it, or open Brave's page to read it yourself
      if ($('gTankYes')) $('gTankYes').onclick = function () { c.tankLookup.ok = true; c.tankSrc = 'from Brave Search · you confirmed it'; LG.info('car', 'Tank size confirmed: ' + c.tank + ' gal'); changed(); draw(); };
      if ($('gTankSee')) $('gTankSee').onclick = function () { tankFind(c, true); };
      if ($('gCommercialTruck')) $('gCommercialTruck').onchange = function () { if(this.checked)c.commercialTruck=true;else delete c.commercialTruck;changed(); };
      RigUI.bindVehicle(ed.body, c, changed, draw); if (window.DrivingHoursUI) DrivingHoursUI.garageBind(c, changed);
      if ($('gType')) $('gType').onchange = function () { c.type = this.value; changed(); draw(); };
      if ($('gDcKw')) $('gDcKw').onchange = function () { var v = parseFloat(this.value); c.dcKw = v > 0 ? Math.round(v) : ''; c.dcKwSrc = c.dcKw ? 'you entered it' : ''; changed(); draw(); };
      if ($('gDcFind')) $('gDcFind').onclick = function () { if (c.dcKwSrc === 'you entered it') c.dcKwSrc = ''; dcFind(c, false); };
      if ($('gDcShow')) $('gDcShow').onclick = function (e) { e.preventDefault(); dcFind(c, true); };
      if ($('gDcYes')) $('gDcYes').onclick = function () { c.dcKwLookup.ok = true; c.dcKwSrc = 'from Brave Search · you confirmed it'; LG.info('car', 'DC charging rate confirmed: ' + c.dcKw + ' kW'); changed(); draw(); };
      if ($('gDcSee')) $('gDcSee').onclick = function () { dcFind(c, true); };
      bindCurve(c);
      ['gLegacyThermal','gHeatPump','gPrecondition'].forEach(function(id){var el=$(id);if(!el)return;el.onchange=function(){var p=c.propulsion=c.propulsion||{};if(id==='gLegacyThermal'){delete p.profile;changed();draw();return;}else p[id==='gHeatPump'?'heatPump':'precondition']=this.checked;changed();};});
      if ($('gPlug')) $('gPlug').onchange = function () { c.plug = this.value; changed(); draw(); };
      if ($('gAdapter')) $('gAdapter').onchange = function () { c.adapter = this.checked; changed(); };
      if($('tEpa'))$('tEpa').addEventListener('toggle', function () { if (!this.isConnected || !$('eYear')) return; if (this.open && !matching && ($('eYear').options.length < 2||$('eYear').dataset.savedEpa==='1')) { if (hasEpa(c) && c.year || epaPicks.has(c)) epaPreset(c); else epaYears(c); } });
      // (a VIN match fills them itself; a redraw that kept the filled pickers has nothing to fill)
      setTimeout(function () { if ($('tEpa') && $('tEpa').open && !matching && $('eYear') && ($('eYear').options.length < 2||$('eYear').dataset.savedEpa==='1')) { if (hasEpa(c) && c.year || epaPicks.has(c)) epaPreset(c); else epaYears(c); } }, 0);
      if ($('gRemove')) $('gRemove').onclick = function () { removeCar(c); };
    }
    // about this car
    var info = c.info = c.info || {};
    var setI = function (id, k2, num) { var el = $(id); if (el) el.onchange = function () { var v = this.value.trim(); info[k2] = num ? (parseInt(v, 10) || '') : v;if(v)clearVinField(c,id); save(); if (id === 'gTrans') draw(); else updInfoLine(c); }; };
    setI('gEngine', 'engine'); setI('gAsp', 'asp'); setI('gTrans', 'trans'); setI('gTransN', 'transN', true); setI('gDrive', 'drive'); 
    if($('gHazardProfile'))$('gHazardProfile').onchange=function(){info.hazardProfile=this.value;changed();};
    if ($('gGrade')) $('gGrade').onchange = function () { c.grade = this.value; changed(); };
    if ($('gPower')) $('gPower').onchange = function () {
      var was = kind(c),before=vehicleWas(c),oldPower=c.power;c.power = this.value;vehicleChanged(c,before,false);
      if (c.power === 'phev' && !c.phev) PHEV.accept(c); else if (c.power !== 'phev') delete c.phev;
      if(c.power==='diesel')c.grade='diesel';else if(c.grade==='diesel')c.grade='regular';
      if(oldPower!==c.power&&c.epa&&/diesel/i.test(c.epa.fuel||'')!==(c.power==='diesel')){c.epa=null;delete c.epaId;delete c.epaBase;}
      if (kind(c) !== was) {    // different units: the old tank size and mileage don't mean anything now
        LG.info('car', 'Powertrain ' + POWER[c.power]);
        c.tank = ''; c.tankSrc = ''; c.obs = {};
        if (kind(c) === 'gas' && /electric|hydrogen/i.test(c.epa && c.epa.fuel || '')) c.epa = null;
        if (kind(c) !== 'gas' && !/electric|hydrogen/i.test(c.epa && c.epa.fuel || '')) c.epa = null;
        editing = true;
      }
      if (c.power === 'hybrid' && c.type !== 'hybrid') c.type = 'hybrid';
      draw(); changed();
    };
    // a part you set yourself (custom car, or a detail the records don't have)
    var markUser = function (k2) { info.src = Object.assign({}, info.src); info.src[k2] = 'user'; };
    ['gEngine', 'gAsp', 'gTrans', 'gDrive'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('change', function () { markUser({ gEngine: 'engine', gAsp: 'asp', gTrans: 'trans', gDrive: 'drive' }[id]); }); });
    // the editable details live in the editor; the Garage page only reads them
    var both = function (sel) { var out = Array.prototype.slice.call(host.querySelectorAll(sel)); if (ed && ed.body) out = out.concat(Array.prototype.slice.call(ed.body.querySelectorAll(sel))); return out; };
    if ($('gInfoEdit')) $('gInfoEdit').onclick = function (e) { if (e) { e.preventDefault(); e.stopPropagation(); } if (!editing) editSnap = { id: c.id, before: JSON.stringify(c), previous: S.carId }; editing = true; detOpen = true; draw(); setTimeout(function () { var d = $('gDetails'); if (d) d.scrollIntoView({ block: 'start' }); }, 50); };
    if ($('gDetails')) $('gDetails').addEventListener('toggle', function () { detOpen = this.open; });
    if ($('gEnergy')) $('gEnergy').addEventListener('toggle', function () { if (this.isConnected) energyOpen = this.open; });
    both('[data-set]').forEach(function (sel) {
      sel.onchange = function () { if (!this.value) return; info[this.dataset.set] = this.value; markUser(this.dataset.set); save(); draw(); };
    });
    // versions: the ▾ on a tile opens the list; picking one loads it from the EPA
    both('[data-ver]').forEach(function (b) { b.onclick = function () { verOpen = !verOpen; draw(); if (verOpen && $('gVers')) $('gVers').scrollIntoView({ block: 'nearest' }); }; });
    both('[data-vid]').forEach(function (b) { b.onclick = function () { pickVariant(c, b.dataset.vid); }; });
    // features: a checklist; confirmed ones (from the VIN or the EPA) ask before they're unchecked; one camshaft layout only
    if ($('gFeats')) $('gFeats').addEventListener('toggle', function () { featOpen = this.open; });
    var askFeatures=$('gAskFeatures');
    if(askFeatures)askFeatures.onclick=async function(){
      var signature=tankKey(c),info=c.info||(c.info={}),features=(info.features||[]).slice(),sources=Object.assign({},info.featSrc);
      if(!c.year||!c.make||!c.model){A.toast('Enter your year, make and model first.');return;}
      var pending=FEATURES.filter(function(f){return featApplies(f,c)&&!sources[f.key]&&!features.includes(f.key);});
      if(!pending.length){A.toast('No unchecked features to look up.');return;}
      var panel=askFeatures.closest('#gFeats'),status=$('gFeatureStatus'),next=0,done=0,answers=[],blocked=false;
      function current(){return panel.isConnected&&editing&&tankKey(c)===signature;}
      askFeatures.disabled=true;
      async function reader(lane){
        while(!blocked&&next<pending.length&&current()){
          var f=pending[next++],url=BraveLookup.url('Does the US '+signature+' have '+f.label+'? Reply yes, no, or unknown only. End: GASKET DONE.');
          var r=await call('siteRead','bravefeature'+lane,JSON.stringify({url:url,kind:'feature',bg:true,aiOnly:true})).catch(function(){return {};});
          if(r&&r.blocked)blocked=true;
          var yes=r&&!r.error&&!r.blocked&&/^\s*yes[.!]?\s*(?:GASKET DONE\.?)?\s*$/i.test(r.text||'');
          if(yes)answers.push(f);
          if(current())status.textContent=(++done)+' / '+pending.length+' checked';
        }
      }
      await Promise.all([reader(1),reader(2),reader(3)]);
      if(!current())return;
      var accepted=answers.filter(function(f){return !f.one||!FEATURES.some(function(other){return other.key!==f.key&&other.one===f.one&&(features.includes(other.key)||answers.includes(other));});});
      accepted.forEach(function(f){features.push(f.key);sources[f.key]='brave';});
      info.features=features;info.featSrc=sources;featOpen=true;save();draw();
      A.toast(blocked?'Brave asked for verification. Review any suggestions and try again later.':accepted.length+' features suggested by Brave. Review them before saving.');
    };
    both('[data-feat]').forEach(function (cb) {
      cb.onchange = function () {
        var f = cb.dataset.feat, fs = info.featSrc = Object.assign({}, info.featSrc), l = (info.features || []).slice(), def = FEATURES.filter(function (o) { return o.key === f; })[0] || {};
        var done = function () { info.features = l; save(); draw(); try { window.dispatchEvent(new Event('garagechange')); } catch (e) { } };
        if (cb.checked) {
          var rivals = def.one ? l.filter(function (x) { var o = FEATURES.filter(function (y) { return y.key === x; })[0]; return o && o.one === def.one && x !== f; }) : [];
          var add = function () {
            l = l.filter(function (x) { if (rivals.indexOf(x) >= 0) { delete fs[x]; return false; } return true; });
            if (l.indexOf(f) < 0) l.push(f); fs[f] = 'user'; done();
          };
          var sure = rivals.filter(function (x) { return fs[x] === 'vin' || fs[x] === 'epa'; })[0];
          if (!sure) { add(); return; }
          cb.checked = false;     // a car has only one of these, and the records say it's the other
          var sd = FEATURES.filter(function (o) { return o.key === sure; })[0] || {};
          A.confirmDel({ always: true, title: 'Switch to “' + (def.label || f) + '”?', body: 'Your car\'s ' + (fs[sure] === 'vin' ? 'VIN record' : 'EPA record') + ' says it has “' + esc(sd.label || sure) + '”, and a car has only one of these.', action: 'Switch' })
            .then(function (ok) { if (ok) add(); });
          return;
        }
        var drop = function () { l = l.filter(function (x) { return x !== f; }); delete fs[f]; done(); };
        if (fs[f] === 'vin' || fs[f] === 'epa') {
          cb.checked = true;
          A.confirmDel({ always: true, title: 'Uncheck “' + (def.label || f) + '”?', body: 'Your car\'s ' + (fs[f] === 'vin' ? 'VIN record' : 'EPA record') + ' says it has this. Uncheck it only if you\'re sure yours doesn\'t.', action: 'Uncheck' })
            .then(function (ok) { if (ok) drop(); });
        } else drop();
      };
    });
    // observed mileage <-> % of EPA
    var oc = $('oCity'), oh = $('oHwy'), op = $('oPct');
    var fromNums = function () {
      c.obs.city = parseFloat(oc.value) > 0 ? r1(parseFloat(oc.value)) : null;
      c.obs.hwy = parseFloat(oh.value) > 0 ? r1(parseFloat(oh.value)) : null;
      op.value = pctOf(c); changedSoon();
    };
    oc.oninput = oh.oninput = fromNums;
    op.oninput = function () {
      var p = parseFloat(op.value); if (!(p > 0) || !hasEpa(c)) return;
      c.obs.city = p === 100 ? null : r1(c.epa.city * p / 100); c.obs.hwy = p === 100 ? null : r1(c.epa.hwy * p / 100);
      oc.value = c.obs.city || ''; oh.value = c.obs.hwy || ''; changedSoon();
    };
    if ($('oUseLog')) $('oUseLog').onclick = function (e) {
      e.preventDefault(); var hw = avg(c, 'highway'), ct = avg(c, 'city');
      if (ct) c.obs.city = r1(ct.mpg); if (hw) c.obs.hwy = r1(hw.mpg); draw(); changed();
    };
    bindLog(c);
    if ($('oAdd')) $('oAdd').addEventListener('toggle', function () { addOpen = $('oAdd').open; });
    $('lAdd').onclick = function () {
      var mpg = parseFloat($('lMpg').value), sp = parseFloat($('lSpeed').value);
      if (!(mpg > 0 && mpg < 250)) { $('lMpg').focus(); return; }
      var d = $('lDate') && /^\d{4}-\d{2}-\d{2}$/.test($('lDate').value) && $('lDate').value <= today() ? $('lDate').value : today();
      var loggedAt=Date.now();
      var e = { id: 'e' + loggedAt, loggedAt:loggedAt, date: d, mpg: r1(mpg), kind: $('lKind').value };
      if (sp >= 5 && sp <= 120) e.speed = Math.round(sp);
      c.entries.push(e);
      LG.info('car', 'Logged mileage', e);
      LOG_ENTRY.forEach(function (k) { var el = $(k); if (el.options) el.selectedIndex = 0; else el.value = el.defaultValue; el.__typing = false; });   // added: the next entry starts empty
      draw(); changed();
    };
  }
  function updInfoLine(c) { var s = host && host.querySelector('#gInfo summary small'); if (s) s.textContent = infoLine(c); }
  var soonT;
  function changedSoon() { clearTimeout(soonT); soonT = setTimeout(changed, 300); }

  // ---------- EPA lookup ----------
  function openCustom(c){
    var draft=JSON.parse(JSON.stringify(c)),close;
    close=A.subPage('Completely custom vehicle','<p class="lead small keep">No EPA or NHTSA lookup is needed. Use a name, or enter year, make and model. Save applies these entries; Back leaves them unchanged.</p>'+
      '<label class="nf wide"><span>Name</span><input id="cbName" value="'+esc(c.name||'')+'"></label><div class="grid2"><label class="nf"><span>Year</span><input id="cbYear" type="number" min="1886" max="9999" step="1" value="'+esc(c.year||'')+'"></label><label class="nf"><span>Make</span><input id="cbMake" value="'+esc(c.make||'')+'"></label></div><label class="nf wide"><span>Model</span><input id="cbModel" value="'+esc(c.model||'')+'"></label>'+
      '<div class="grid2"><label class="nf"><span>Powertrain</span><select id="cbPower">'+opts(POWER,c.power||'gas')+'</select></label><label class="nf"><span>Speed curve</span><select id="cbType">'+Object.keys(SP.TYPES).map(function(k){return '<option value="'+k+'"'+(k===(c.type||'car')?' selected':'')+'>'+esc(SP.TYPES[k].label)+'</option>';}).join('')+'</select></label></div>'+
      '<p class="lead small keep">After saving, use the normal vehicle menus for tank/battery capacity, observed mileage, engine, climate, tires and trailers.</p><div id="cbMsg" class="epa-msg" role="status"></div><button id="cbSave" class="btn primary" disabled>Save custom vehicle</button><button id="cbDiscard" class="btn tonal caution">Discard changes</button>',function(b){
      var field=function(id){return b.querySelector('#'+id);};function read(){draft.name=field('cbName').value.trim();draft.year=+field('cbYear').value||'';draft.make=field('cbMake').value.trim();draft.model=field('cbModel').value.trim();draft.power=field('cbPower').value;draft.type=field('cbType').value;field('cbSave').disabled=!identityOk(draft)||draft.year&&!Number.isInteger(draft.year)||draft.year&&(draft.year<1886||draft.year>9999);}
      b.querySelectorAll('input,select').forEach(function(el){el.addEventListener('input',read);el.addEventListener('change',read);});read();
      field('cbSave').onclick=async function(){read();if(field('cbSave').disabled)return;if((c.epaId||c.vin)&&!await A.confirmDel({always:true,title:'Use completely custom data?',body:'The saved EPA rating and VIN association will be removed. Discard changes in the vehicle editor can restore them.',action:'Use custom data',goClass:'tonal caution'}))return;
        var was=vehicleWas(c);['epaId','epaBase','epa','vin','vpicModel','catalog','recallCheck','vinHints'].forEach(function(k){delete c[k];});if(c.power!==draft.power){c.obs={};c.tank='';c.tankSrc='';c.grade='';}Object.assign(c,{name:draft.name||[draft.year,draft.make,draft.model].join(' '),year:draft.year,make:draft.make,model:draft.model,power:draft.power,type:draft.type,entryMode:'custom'});if(c.power==='diesel')c.grade='diesel';vehicleChanged(c,was,!!(was.year&&was.year!==(+c.year||0)||was.make&&was.make!==String(c.make).toLowerCase()||was.model&&was.model!==String(c.model).toLowerCase()));close();draw();changed();};
      field('cbDiscard').onclick=async function(){if(await A.confirmDiscard())close();};
    });
  }
  function openCatalog(c){
    var C=window.VehicleCatalog,api=C.create(call,A.KV),alive=true,revision=0;
    var close=A.subPage('More vehicles (NHTSA)','<p class="lead small keep">Cars, trucks, SUVs and minivans from 1996 onward. NHTSA supplies identity, not MPG, trim or tire fitment. EPA-rated vehicles remain available in the main picker.</p>'+
      '<div class="grid2"><label class="nf"><span>Body</span><select id="vcType">'+C.TYPES.map(function(t){return '<option value="'+t.id+'">'+esc(t.label)+'</option>';}).join('')+'</select></label>'+
      '<label class="nf"><span>Year</span><select id="vcYear"></select></label></div><label class="nf wide"><span>Make</span><select id="vcMake" disabled></select></label><label class="nf wide"><span>Model</span><select id="vcModel" disabled></select></label>'+
      '<div id="vcMsg" class="epa-msg" role="status"></div><button class="btn tonal sm" id="vcRetry" hidden>Retry NHTSA</button><button class="btn primary" id="vcUse" disabled>Use this vehicle</button>',function(b){
      var el=function(id){return b.querySelector('#'+id);},busy=false;
      fill(el('vcYear'),C.years(new Date().getFullYear()),'Year');el('vcYear').value=String(c.year>=1996?c.year:new Date().getFullYear());el('vcType').value=c.type==='truck'?'3':c.type==='suv'?'7':'2';
      function msg(text,error){el('vcMsg').textContent=text;el('vcMsg').classList.toggle('err',!!error);el('vcRetry').hidden=!error;}
      async function load(models){var rev=++revision,y=el('vcYear').value,type=el('vcType').value,mk=el('vcMake').value;el('vcUse').disabled=true;fill(el('vcModel'),[],'Model');if(!models)fill(el('vcMake'),[],'Make');if(models&&(!mk||!y))return;msg('Loading NHTSA…');try{var list=models?await api.models(mk,+y,type):await api.makes(type);if(!alive||rev!==revision)return;fill(el(models?'vcModel':'vcMake'),list,models?'Model':'Make');msg(list.length?'Choose '+(models?'a model.':'a make.'):'No '+(models?'models for that year.':'makes returned.')+' You can enter a custom vehicle instead.');}catch(e){if(alive&&rev===revision)msg('Could not load NHTSA: '+e.message+'. Custom entry remains available.',true);}}
      el('vcType').onchange=function(){load(false);};el('vcYear').onchange=function(){load(!!el('vcMake').value);};el('vcMake').onchange=function(){load(true);};el('vcModel').onchange=function(){el('vcUse').disabled=!this.value;};el('vcRetry').onclick=function(){load(!!el('vcMake').value);};
      el('vcUse').onclick=async function(){if(busy)return;var year=+el('vcYear').value,make=el('vcMake').selectedOptions[0],model=el('vcModel').selectedOptions[0],type=C.TYPES.filter(function(t){return String(t.id)===el('vcType').value;})[0];if(!year||!make||!model||!model.value)return;busy=true;el('vcUse').disabled=true;
        var same=c.year===year&&String(c.make).toLowerCase()===make.text.toLowerCase()&&c.model===model.text;
        if(!same&&(c.year||c.make||c.model)&&!(await A.confirmDel({always:true,title:'Change this vehicle?',body:'Existing vehicle details, mileage and tires will be cleared; any custom picture is kept. Discard changes in the car editor can restore the previous details.',action:'Change vehicle',goClass:'tonal caution'}))){busy=false;el('vcUse').disabled=false;return;}
        if(!alive||S.carId!==c.id)return;if(!same){vehicleChanged(c,vehicleWas(c),true);['epaId','epaBase','epa','trim','tank','tankSrc','tankLookup','dcKw','dcKwSrc','dcKwLookup','dcCurve','tires','pic','picMode','paint','vinHints','demoMileage'].forEach(function(k){delete c[k];});c.info={};c.obs={};c.entries=[];c.power='gas';c.grade='';}
        c.year=year;c.make=make.text;c.model=model.text;c.vpicModel=model.text;c.name=[year,make.text,model.text].join(' ');c.type=type.type;c.catalog={source:'nhtsa',makeId:make.value,modelId:model.value};close();changed();draw();if(c.entryMode!=='custom')await epaMatch(c,'Selected from NHTSA: '+c.name+'.');
      };load(false);return function(){alive=false;revision++;};
    });
  }
  function items(body) { try { var j = JSON.parse(body); var m = j && j.menuItem; return !m ? [] : Array.isArray(m) ? m : [m]; } catch (e) { return []; } }
  // 0.0.612 (owner: fueleconomy.gov down for maintenance for days, with no notice): every EPA request tries the site, then
  // the EPA's own full list as the Internet Archive saved it (downloaded once by the phone, EpaArchive.java), with a
  // message that says which. While the saved list works, the 10 minutes after a failed site request skip the site.
  var epaOut=0,epaSource=null,epaListReady=false;
  function epaWhy(r){var st=+(r&&r.status)||+(/HTTP (\d{3})/.exec(r&&r.error||'')||[])[1]||0;
    return st===503?'fueleconomy.gov is down for maintenance':st>=500?'fueleconomy.gov isn\u2019t answering (HTTP '+st+')':st===429?'fueleconomy.gov is limiting requests':st?'fueleconomy.gov answered HTTP '+st:'Couldn\u2019t reach fueleconomy.gov'+(r&&r.error&&!/^offline$/i.test(r.error)?' ('+r.error+')':'');}
  function archivedOn(ts){var m=/^(\d{4})(\d{2})(\d{2})/.exec(String(ts||''));if(!m)return '';try{return new Date(Date.UTC(+m[1],+m[2]-1,+m[3],12)).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});}catch(e){return m[1]+'-'+m[2]+'-'+m[3];}}
  function epaNote(){if(!epaSource)return '';var d=archivedOn(epaSource.archived);return epaSource.why+'. Using the EPA\u2019s vehicle list'+(d?' as saved on '+d:'')+' (Internet Archive).';}
  // the Add car type a car's menus are for: the saved EPA list lists only those (EpaArchive.fits)
  function menuType(c){var m=c&&c.addMode;return m==='phev'?'phev':m==='fuel'?'fuel':evAdd(m)?'ev':'';}
  function typedPath(path,t){return t&&/^menu\//.test(path)?path+(path.indexOf('?')<0?'?':'&')+'gasketType='+t:path;}
  // What the identity tile says while an EPA request runs. Kept per car, so an editor rebuilt meanwhile still shows it.
  var epaBusy=new WeakMap();
  function epaBusyHtml(c){var b=epaBusy.get(c);return b?A.ldBar(esc(b.text)):'';}
  function drawEpaBusy(c){afterTap(function(){var el=$('epaLoading');if(el&&car()===c)el.innerHTML=epaBusyHtml(c);});}
  async function epaStep(c,text,fn){var b={text:text};epaBusy.set(c,b);drawEpaBusy(c);try{return await fn();}finally{if(epaBusy.get(c)===b){epaBusy.delete(c);drawEpaBusy(c);}}}
  // The first read parses 50,000 vehicles: always in the status bar (0.0.649's typed menus read it without a word).
  async function listGet(path){
    var end=!epaListReady&&window.Tasks?Tasks.begin('epa-archive',{text:'Reading the EPA\u2019s saved vehicle list',priority:27}):null;
    try{var a=await call('epaArchive',path);if(a&&!a.error)epaListReady=true;return a;}finally{if(end)end();}
  }
  function siteIsDown(){return !!(epaSource&&Date.now()-epaOut<600000);}
  function siteDown(why,path,r){
    epaOut=Date.now();LG.warn('car','fueleconomy.gov request failed',{path:path,status:r&&r.status||null,error:r&&r.error||why});
    var st=window.EpaList&&EpaList.ready()?EpaList.status():null;
    if(st){if(!epaSource||epaSource.archived!==st.archived)LG.info('car','Using the saved EPA vehicle list',{why:why,archived:st.archived||null});epaSource={why:why,archived:st.archived};}
  }
  // Menus read from the list never ask the site, so the first record used to find out that it was down only after you
  // picked. Ask once in the background while you're still choosing.
  var epaUp=0,epaProbing=false;
  function probeSite(){
    if(epaProbing||siteIsDown()||Date.now()-epaUp<600000)return;epaProbing=true;
    call('fetchJson',EPA+'menu/year').then(function(r){if(r&&!r.error)epaUp=Date.now();else if(!siteIsDown()&&!/^4(00|04)$/.test(String(r&&r.status)))siteDown(epaWhy(r),'menu/year',r);},function(){}).then(function(){epaProbing=false;});
  }
  var EPA_WAIT=1200,epaTyped={};   // ms the site gets before the saved list answers instead
  async function epaGet(path, c) {
    var r=null,why='',t=menuType(c),L=window.EpaList,have=!!(L&&L.ready());
    // garage/epa-offline: with the list on the phone a typed menu comes from it, online or not: fueleconomy.gov's menus
    // can't tell a plug-in hybrid (or a battery EV) from a gas car, so they would list every vehicle
    if(have&&t&&/^menu\//.test(path)){if(siteIsDown())L.offerUpdate();else probeSite();   // the site is known to be down: maybe a newer saved copy
      var a0=await listGet(typedPath(path,t));if(a0&&!a0.error&&a0.body!=null){epaTyped[typedPath(path,t)]=true;return a0.body;}}
    var ahead=null;   // with the list on the phone it reads alongside the site: whichever is usable, the site first
    if(have&&!siteIsDown()){
      ahead=listGet(typedPath(path,t));ahead.catch(function(){});
      var site=call('fetchJson',EPA+path);r=await Promise.race([site,new Promise(function(ok){setTimeout(function(){ok(null);},EPA_WAIT);})]);
      if(!r){var got=await ahead.catch(function(){return null;});
        if(got&&!got.error&&got.body!=null){siteDown('fueleconomy.gov is slow to answer',path,null);site.then(function(late){if(late&&!late.error){epaUp=Date.now();epaSource=null;}},function(){});return got.body;}
        r=await site;}
    }
    if(r||!siteIsDown()){r=r||await call('fetchJson', EPA + path);if(!r.error){epaSource=null;epaUp=Date.now();return r.body;}why=epaWhy(r);if(r.status!==404&&r.status!==400)siteDown(why,path,r);else throw new Error(why);}
    else why=epaSource&&epaSource.why||'fueleconomy.gov isn\u2019t answering';
    // the site is down: no list = ask to download it (never on its own); a list = maybe a newer saved copy (once a day, not on mobile data)
    if(L&&L.supported()){if(!have)have=await L.offerDownload('down');else L.offerUpdate();}
    var a=ahead?await ahead.catch(function(e){return {error:String(e&&e.message||e)};}):have?await listGet(typedPath(path,t)):await call('epaArchive', typedPath(path,t));
    if(a&&a.code==='not_downloaded')a.error='the EPA vehicle list isn\u2019t downloaded (Settings \u2192 Data downloads)';
    if(a&&!a.error)epaListReady=true;
    if(a&&!a.error&&a.body!=null){if(!epaSource||epaSource.archived!==a.archived)LG.info('car','Using the saved EPA vehicle list',{why:why,archived:a.archived||null});epaSource={why:why,archived:a.archived};return a.body;}
    epaSource=null;   // the saved list isn't working either: try the site again next time
    var e=new Error(why+(a&&a.error?', and Gasket couldn\u2019t get the EPA\u2019s saved list ('+a.error+')':''));e.epaDown=true;throw e;
  }
  /** Both the site and the saved list failed: the message names why and offers the NHTSA vehicle list (custom entry). */
  function epaDownMsg(c,e){if(tapping()){afterTap(function(){if(car()===c)epaDownMsg(c,e);});return;}if(!$('eMsg'))return;eMsg((e&&e.message||'Couldn\u2019t reach fueleconomy.gov')+'. You can pick your car from NHTSA\u2019s list instead and enter its mileage yourself.',true);
    var b=document.createElement('button');b.type='button';b.className='btn tonal sm';b.id='gEpaNhtsa';b.textContent='Browse vehicles (NHTSA)';$('eMsg').appendChild(document.createElement('br'));$('eMsg').appendChild(b);
    b.onclick=function(){var m=$('gAddMode');if(m&&m.value!=='custom'){m.value='custom';m.onchange&&m.onchange();}c.entryMode='custom';draw();save();var g=$('gCatalog');if(g)g.click();};}
  function fill(sel, list, ph) {
    if(sel.id==='eModel')list=list.map(function(x){return Object.assign({},x,{text:vehicleLabel({year:$('eYear').value,make:$('eMake').value,model:x.value},x.text)});});
    sel.innerHTML = '<option value="">' + ph + '</option>' + list.map(function (x) { return '<option value="' + esc(x.value) + '">' + esc(x.text) + '</option>'; }).join('');
    sel.disabled = !list.length;
    if(/^e(?:Year|Make|Model|Opt)$/.test(sel.id))sel.dataset.epaMenu=list.length?'1':'0';
  }
  // Ephemeral per-car lookup feedback, not vehicle facts or backup data. A redraw may restore an
  // outline but never replay a blink. Hidden controls blink once when first revealed.
  var vinStates=new WeakMap();
  function syncVinUi(c){
    var u=vinStates.get(c);if(!u)return;
    var loading=$('vinLookupLoading');if(loading)loading.innerHTML=u.pending?A.ldBar(u.pending):'';
    var go=$('gVinGo');if(go)go.disabled=!!u.pending;
    var group=$('tEpa');if(group)group.setAttribute('aria-busy',String(!!u.pending));
    ['gVin','eYear','eMake','eModel','eOpt','gEngine','gTrans','gDrive'].forEach(function(id){
      var el=$(id);if(!el)return;var bad=u.fields.has(id);
      el.classList.toggle('vin-unresolved',bad);if(bad)el.setAttribute('aria-invalid','true');else el.removeAttribute('aria-invalid');
      if(!bad)el.classList.remove('vin-lookup-pulse');
      if(!/^e/.test(id)&&!el.dataset.vinFeedback){el.dataset.vinFeedback='1';el.addEventListener('change',function(){if(this.value.trim())clearVinField(c,id);});}
      if(bad&&!matching&&!drawing&&!u.blinked.has(id)&&!el.classList.contains('vin-lookup-pulse')&&el.getClientRects().length){
        if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){u.blinked.add(id);return;}
        el.classList.add('vin-lookup-pulse');
        // A queued redraw may remove this element before its first paint. Consume the one-shot
        // only when CSS actually starts, so that cancelled-before-paint attempts can still run.
        el.addEventListener('animationstart',function(){u.blinked.add(id);},{once:true});
        el.addEventListener('animationend',function(){el.classList.remove('vin-lookup-pulse');},{once:true});
      }
    });
  }
  function clearVinField(c,id){var u=vinStates.get(c);if(u){u.fields.delete(id);syncVinUi(c);}}
  function needVinFields(c,ids,reason){var u=vinStates.get(c);if(!u)return;ids.forEach(function(id){u.fields.add(id);});var first=ids.map(function(id){return $(id);}).find(function(el){return el&&el.getClientRects().length;});if(first&&!u.pointed){u.pointed=true;first.scrollIntoView({block:'nearest'});}syncVinUi(c);LG.info('car','Vehicle lookup needs a selection',{fields:ids,reason:reason});}
  function missingVinDetails(c){var i=c.info||{};return [['gEngine',i.engine],['gTrans',i.trans],['gDrive',i.drive]].filter(function(x){return !x[1];}).map(function(x){return x[0];});}
  var lastEMsg = null;   // kept across redraws (e.g. when the model's versions arrive), for the same car
  function eMsg(m, err) { var mine = lastEMsg = { car: S.carId, m: m || '', err: !!err }; afterTap(function () { var el = $('eMsg'); if (el && lastEMsg === mine && mine.car === S.carId) { el.textContent = mine.m; el.classList.toggle('err', mine.err); } }); }
  function restoreEMsg() { var el = $('eMsg'); if (el && lastEMsg && lastEMsg.car === S.carId && lastEMsg.m && !el.textContent) { el.textContent = lastEMsg.m; el.classList.toggle('err', lastEMsg.err); } }
  // EV mode lists only years / makes / models with an established charging curve, wherever the menu is filled.
  // Each EV type lists only years / makes / models in its category, wherever the menu is filled: established charging
  // curve (ev); EPA road-load test but no charging curve (evEff); neither (evNone).
  function evCategory(q){if(ChargeCurve.packs(q,true).length)return 'ev';var r=window.RoadLoad&&RoadLoad.of(q);return !r?null:r.coef?'evEff':'evNone';}
  /** A battery EV listed by the EPA (any test data); the gas category's menus leave these out. */
  function isBev(q){return !!(window.RoadLoad&&RoadLoad.of(q));}
  var fuelModelsMem={};
  /** Gas-type menus: drop makes whose every EPA model that year is a battery EV (Tesla, Rivian…). Only makes with EV
   *  rows are checked (their model lists, a few at a time); a failed lookup keeps the make. */
  async function fuelMakes(c,y,list){var t=c.addMode;if((t!=='fuel'&&t!=='phev')||!window.RoadLoad)return list;
    if(epaTyped[typedPath('menu/make?year='+encodeURIComponent(y),t)])return list;   // the saved list already left them out
    var gone=function(q){return isBev(q)||t==='fuel'&&PHEV.known(q.year,q.make,q.model)==='all';};
    var cand=list.filter(function(o){return RoadLoad.any({year:+y,make:o.value},function(){return true;})||t==='fuel'&&PHEV.makeKnown(y,o.value);}),drop={},i=0;
    async function one(){while(i<cand.length){var mk=cand[i++].value,k=t+'|'+y+'|'+mk;try{var ms=fuelModelsMem[k]||(fuelModelsMem[k]=items(await epaGet('menu/model?year='+encodeURIComponent(y)+'&make='+encodeURIComponent(mk),c)));
      if(ms.length&&ms.every(function(o){return gone({year:+y,make:mk,model:o.value});}))drop[mk]=1;}catch(e){delete fuelModelsMem[k];}}}
    await Promise.all([one(),one(),one(),one(),one(),one()]);return list.filter(function(o){return !drop[o.value];});}
  function evMenu(c,level,list,values){var m=c.addMode;if(m==='fuel'||m==='phev'){
      // Gas: no plug-in hybrids wherever the menu came from (fueleconomy.gov's own menus don't tell them apart; PHEV.known does)
      if(level===3&&m==='fuel')return list.filter(function(o){return !PHEV.knownId(o.value);});
      if(level!==2)return list;return list.filter(function(o){return !isBev({year:+values[0],make:values[1],model:o.value})&&!(m==='fuel'&&PHEV.known(values[0],values[1],o.value)==='all');});}if(!evAdd(m))return list;return list.filter(function(o){if(level>2)return true;var q={year:+(level?values[0]:o.value)};if(level>=1)q.make=level===1?o.value:values[1];if(level>=2)q.model=level===2?o.value:values[2];
    if(m==='ev')return ChargeCurve.packs(q,true).length>0;
    return !!window.RoadLoad&&RoadLoad.any(q,function(r){return evCategory({year:r.year,make:r.make,model:r.model})===m;});});}
  async function epaYears(c) {
    var field=$('eYear');if(!field||field.dataset.loading==='1'&&!matching)return;
    field.dataset.loading='1';
    try {
      var had = $('eMsg') && $('eMsg').textContent, have = !!(window.EpaList && EpaList.ready());
      var years=items(await epaStep(c,have&&!epaListReady?'Reading the EPA\u2019s saved vehicle list\u2026':'Loading the years\u2026',function(){return epaGet('menu/year',c);}));
      if($('eYear')!==field||car()!==c)return;
      years=evMenu(c,0,years,[]);
      if(!field.value||matching)fill(field, years, 'Year'); if (!had) eMsg(epaNote());
      bindEpa(c);
    } catch (e) { if($('eYear')===field)epaDownMsg(c,e);if(matching)throw e; }
    finally{delete field.dataset.loading;}
  }
  function bindEpa(c){
    if(!$('eYear'))return;
    ['eYear','eMake','eModel','eOpt'].forEach(function(id){var el=$(id);if(el)el.onfocus=function(){if(!matching&&this.dataset.epaMenu!=='1')epaPreset(c);};});
      $('eYear').onchange = async function () {
        epaInvalidate(c);
        clearVinField(c,'eYear');
        var y = this.value; fill($('eMake'), [], 'Make'); fill($('eModel'), [], 'Model'); fill($('eOpt'), [], 'Engine / transmission');notePicks(c);editorGate(c); if (!y) return;
        var ep=epaEpoch.get(c);try{var makes=await epaStep(c,'Loading the makes\u2026',async function(){return fuelMakes(c,y,evMenu(c,1,items(await epaGet('menu/make?year='+encodeURIComponent(y),c)),[y]));});if(epaEpoch.get(c)===ep&&car()===c&&$('eYear')&&$('eYear').value===y)fill($('eMake'),makes,'Make');}catch(e){if(epaEpoch.get(c)===ep&&car()===c&&$('eMake')){if(e.epaDown)epaDownMsg(c,e);else eMsg('Could not load makes. Choose the year again to retry.',true);needVinFields(c,['eMake'],'EPA make menu failed');}if(matching)throw e;}
      };
      $('eMake').onchange = async function () {
        epaInvalidate(c);
        clearVinField(c,'eMake');
        var y = $('eYear').value, mk = this.value; fill($('eModel'), [], 'Model'); fill($('eOpt'), [], 'Engine / transmission');notePicks(c);editorGate(c); if (!mk) return;
        var ep=epaEpoch.get(c);try{var models=evMenu(c,2,items(await epaStep(c,'Loading the models\u2026',function(){return epaGet('menu/model?year='+encodeURIComponent(y)+'&make='+encodeURIComponent(mk),c);})),[y,mk]);if(epaEpoch.get(c)===ep&&car()===c&&$('eMake')&&$('eYear').value===y&&$('eMake').value===mk)fill($('eModel'),models,'Model');}catch(e){if(epaEpoch.get(c)===ep&&car()===c&&$('eModel')){if(e.epaDown)epaDownMsg(c,e);else eMsg('Could not load models. Choose the make again to retry.',true);needVinFields(c,['eModel'],'EPA model menu failed');}if(matching)throw e;}
      };
      $('eModel').onchange = async function () {
        epaInvalidate(c);
        clearVinField(c,'eModel');
        var y = $('eYear').value, mk = $('eMake').value, md = this.value; fill($('eOpt'), [], 'Engine / transmission');notePicks(c);editorGate(c); if (!md) return;
        var opts,ep=epaEpoch.get(c);
        try{opts=evMenu(c,3,items(await epaStep(c,'Loading the versions\u2026',function(){return epaGet('menu/options?year='+encodeURIComponent(y)+'&make='+encodeURIComponent(mk)+'&model='+encodeURIComponent(md),c);})),[y,mk,md]);}catch(e){if(epaEpoch.get(c)===ep&&car()===c&&$('eOpt')){if(e.epaDown)epaDownMsg(c,e);else eMsg('Could not load engine / transmission options. Choose the model again to retry.',true);needVinFields(c,['eOpt'],'EPA options menu failed');}if(matching)throw e;return;}
        if(epaEpoch.get(c)!==ep||car()!==c||!$('eModel')||$('eYear').value!==y||$('eMake').value!==mk||$('eModel').value!==md)return;
        fill($('eOpt'), opts, 'Engine / transmission');
        // Trims depend on model, not the EPA engine selection; start promptly.
        trimFind({id:c.id,year:+y,make:mk,model:md});
        if (opts.length === 1) { $('eOpt').value = opts[0].value; await $('eOpt').onchange(); }
      };
      $('eOpt').onchange = async function () {
        var id = $('eOpt').value;notePicks(c);editorGate(c); if (!id) return;
        var epoch=(epaEpoch.get(c)||0)+1;epaEpoch.set(c,epoch);
        var selection=['eYear','eMake','eModel','eOpt'].map(function(k){return $(k).value;});
        var opt = $('eOpt').selectedOptions[0] ? $('eOpt').selectedOptions[0].text : '';
        epaPending.add(c);editorGate(c);
        eMsg('');
        // from the pick to the record: the status bar and the tile say so
        var what='Looking up the '+[selection[0],selection[1],vehicleLabel({year:selection[0],make:selection[1],model:selection[2]},selection[2])].join(' ')+' (EPA)',end=window.Tasks?Tasks.begin('epa-record',{text:what,priority:26}):null;
        try{
        var v = JSON.parse(await epaStep(c,what+'\u2026',function(){return epaGet(encodeURIComponent(id));}));
        // a newer pick (or another type / identity change) owns the car now: that's expected, nothing to say
        if(epaEpoch.get(c)!==epoch)return;
        // no longer editing this car: the record has nowhere to go; say so (0.0.655: these drops used to be silent)
        if(!editing||!editSnap||editSnap.id!==c.id||S.cars.indexOf(c)<0){LG.warn('car','EPA record dropped',{id:id,why:!editing?'editor closed':'another car is being edited',car:c.id,selected:S.carId});return;}
        // the menus were rebuilt meanwhile (they show the kept picks, or nothing): still this pick, so it applies
        var now=['eYear','eMake','eModel','eOpt'].map(function(k){var el=$(k);return el?el.value:'';});
        if(now.some(function(x,i){return x!==selection[i];}))LG.info('car','EPA record applied after the editor redrew',{id:id,menus:now.some(Boolean)?'changed':'blank'});
        if(car()!==c)LG.warn('car','EPA record for the car being edited, another car selected',{car:c.id,selected:S.carId});
        var r = applyEpa(c, v, id, opt);
        if (r.error) { eMsg(r.error, true); return; }
        epaPicks.delete(c);clearVinField(c,'eOpt');['gEngine','gTrans','gDrive'].forEach(function(key){if(missingVinDetails(c).indexOf(key)<0)clearVinField(c,key);});
        epaPending.delete(c);editing = true; epaOpen = true; draw(); epaOpen = false; changed();
        eMsg([r.msg,epaNote()].filter(Boolean).join(' '));
        }catch(e){if(epaEpoch.get(c)===epoch){needVinFields(c,['eOpt'],'EPA record request failed');if(e.epaDown)epaDownMsg(c,e);else eMsg('EPA lookup failed. Choose again to retry.',true);LG.warn('car','EPA record request failed',{message:e.message});}}finally{if(end)end();if(epaEpoch.get(c)===epoch)epaPending.delete(c);editorGate(c);}
      };
  }
  /** Expand saved selections into editable menus without replaying selection changes.
   * Each reply owns its DOM and ancestor values, so a user's edit always wins. */
  async function epaPreset(c) {
    var ids=['eYear','eMake','eModel','eOpt'],els=ids.map($),grid=els[0]&&els[0].closest('.epa-grid');if(!grid||grid.dataset.epaHydrating==='1'||matching)return;
    bindEpa(c);grid.dataset.epaHydrating='1';var values=els.map(function(el){return el&&el.value||'';}),y=encodeURIComponent(values[0]),mk=encodeURIComponent(values[1]),md=encodeURIComponent(values[2]),failed=false;
    var paths=['menu/year',y&&'menu/make?year='+y,y&&mk&&'menu/model?year='+y+'&make='+mk,y&&mk&&md&&'menu/options?year='+y+'&make='+mk+'&model='+md],labels=['Year','Make','Model','Engine / transmission'];
    try{await Promise.all(paths.map(async function(path,i){var el=els[i];if(!path||!el||el.dataset.epaMenu==='1')return;try{var list=evMenu(c,i,items(await epaGet(path,c)),values);if(i===1)list=await fuelMakes(c,values[0],list);if(car()!==c||$(ids[i])!==el||values.slice(0,i+1).some(function(v,j){return !$(ids[j])||$(ids[j]).value!==v;}))return;
      var selected=values[i],label=el.selectedOptions[0]&&el.selectedOptions[0].text;if(selected&&!list.some(function(o){return String(o.value)===selected;}))list.push({value:selected,text:label||selected});fill(el,list,labels[i]);el.value=selected;el.dataset.epaMenu=list.length?'1':'0';
    }catch(e){failed=true;if(car()===c&&$(ids[i])===el)eMsg('Could not load '+labels[i].toLowerCase()+' choices. Tap the field to retry; your saved selection is kept.',true);}}));}
    finally{grid.dataset.epaHydrating='0';if($(ids[0])===els[0])els[0].dataset.savedEpa=failed?'1':'0';editorGate(c);}
  }
  // ---------- facts that belong to one vehicle: DEF (car.def), its own size and towing mileage (rig.js), the VIN's body type ----------
  function vehicleWas(c){return {year:+c.year||0,make:String(c.make||'').toLowerCase(),model:String(c.model||'').toLowerCase(),epaId:c.epaId?String(c.epaId):'',fuel:c.power==='diesel'?'diesel':kind(c)};}
  /** Names from two sources for one vehicle ("F-150" and the EPA's "F150 Pickup 4WD") aren't another vehicle. */
  function otherVehicle(c,was){
    var now=vehicleWas(c),n=function(x){return x.replace(/[^a-z0-9]/g,'');},a=n(was.model),b=n(now.model);
    return !!(was.year&&now.year&&was.year!==now.year||was.make&&now.make&&n(was.make)!==n(now.make)||a&&b&&a.indexOf(b)<0&&b.indexOf(a)<0);
  }
  /** Call after c's identity or fuel changed. was = vehicleWas(c) from before; other = it's another vehicle now. */
  function vehicleChanged(c,was,other){
    var now=vehicleWas(c),fuel=was.fuel!==now.fuel;
    if(other||fuel||was.epaId&&now.epaId&&was.epaId!==now.epaId)delete c.def;   // another version can have another engine
    if(other&&/^demo-/.test(c.id))['propulsion','hoursRules','adapter','acAdapter','phevUser','demoFeatures','demoMpg'].forEach(function(k){delete c[k];});   // a demo turned into another vehicle keeps none of its example answers
    if(other){Rig.newVehicle(c);VehicleUse.keepKind(c);if(c.info)delete c.info.body;}else if(fuel)Rig.forgetMileage(c);
  }
  function detachVin(c){if(!c.vin)return;['vin','vinDecodeRev','vinHints','vpicModel','recalls','recallCheck','trimSrc','trimBy'].forEach(function(k){delete c[k];});var i=c.info||{},src=i.src||{},fs=i.featSrc||{};Object.keys(src).forEach(function(k){if(src[k]==='vin'){delete i[k];delete src[k];}});i.features=(i.features||[]).filter(function(k){if(fs[k]==='vin'){delete fs[k];return false;}return true;});}
  /** Take a fueleconomy.gov vehicle record: mileage (or efficiency), powertrain, and any details you haven't filled in. */
  function applyEpa(c, v, id, opt, force) {
    // another EPA version (say the Blazer after the Blazer EV): its details replace the old version's, not just the blanks
    if (c.epaId && String(c.epaId) !== String(v.id || id)) force = true;
    var atv = String(v.atvType || ''), fuel = String(v.fuelType1 || v.fuelType || '');
    var ev = /^EV$/i.test(atv) || /^electricity$/i.test(fuel), fc = /FCV/i.test(atv) || /hydrogen/i.test(fuel);
    if(c.addMode==='fuel'&&ev)return {error:'This is an EV: choose one of the EV vehicle types, or Custom.'};
    if(c.addMode==='phev'&&!PHEV.isPhev(v))return {error:'This version isn\u2019t a plug-in hybrid: pick its plug-in version, or choose '+VehicleUse.fuelLabel('consumer')+'.'};
    if(evAdd(c.addMode)){var cat=ev?evCategory({year:v.year,make:v.make,model:v.model}):null;
      if(!ev)return {error:'This vehicle isn\u2019t an EV: choose '+VehicleUse.fuelLabel('consumer')+', or Custom.'};
      if(c.addMode==='ev'&&cat!=='ev')return {error:'This vehicle has no established charging curve. Add it under EV: '+(cat==='evEff'?'efficiency curve only':'no curves')+'.'};}
    var city = +v.city08, hwy = +v.highway08, comb = +v.comb08;
    if (!(city > 0 && hwy > 0)) return { error: 'The EPA has no mileage numbers for that one.' };
    var was = vehicleWas(c), wasKind = kind(c), wasCar = [c.year, String(c.make || '').toLowerCase(), baseOf(c).toLowerCase()].join('|');
    var identityChanged=wasCar!==[+v.year,String(v.make||'').toLowerCase(),baseOf({model:v.model,epaBase:v.baseModel}).toLowerCase()].join('|');
    var phevState=PHEV.applyRecord(c,v,{setUp:c.addMode==='phev',newIdentity:identityChanged&&!!c.epaId});
    if(identityChanged&&c.epaId){delete c.dcPack;delete c.dcCurve;delete c.dcPackName;delete c.dcResearchPack;manualPackDrafts.delete(c);}
    if(identityChanged&&!matching&&c.epaId){detachVin(c);c.trim='';delete c.noTrim;delete c.catalog;delete c.vpicModel;c.recalls=null;delete c.recallCheck;delete trimOther[c.id];}
    c.power = ev ? 'ev' : fc ? 'h2' : /plug-in/i.test(atv) ? 'phev' : /hybrid/i.test(atv) || /HEV/.test(String(v.eng_dscr || '')) ? 'hybrid' : /diesel/i.test(fuel) ? 'diesel' : 'gas';
    c.year = +v.year; c.make = v.make; c.model = v.model; c.epaId = String(v.id || id); if (v.baseModel) c.epaBase = String(v.baseModel);else delete c.epaBase;
    vehicleChanged(c,was,!matching&&(was.epaId?identityChanged:otherVehicle(c,was)));   // matching: the VIN already said which vehicle it is
    c.name = [v.year, v.make, v.model].join(' ') + (opt ? ' · ' + opt : '');c.epaOption=opt||'';
    if (ev) {
      // MPGe -> miles per kWh (33.705 kWh = 1 gallon-equivalent)
      var mk = function (x) { return r2(x / 33.705); };
      c.epa = { city: mk(city), hwy: mk(hwy), comb: mk(comb || harm(city, hwy)), fuel: 'Electricity', range: +v.range || 0,
        kwh: { city: Math.round(+v.cityE || 3370.5 / city), hwy: Math.round(+v.highwayE || 3370.5 / hwy), comb: Math.round(+v.combE || 3370.5 / (comb || harm(city, hwy))) } };
      if (!c.plug) c.plug = /tesla/i.test(v.make) ? 'NACS' : 'CCS';
    } else {
      c.epa = { city: city, hwy: hwy, comb: comb || Math.round(harm(city, hwy)), fuel: fuel, range: +v.range || 0 };
      if (v.VClass) c.epa.vclass = String(v.VClass);
      if (!fc) c.grade = /premium/i.test(fuel) ? 'premium' : /midgrade/i.test(fuel) ? 'midgrade' : /diesel/i.test(fuel) ? 'diesel' : 'regular';
    }
    c.typeAuto = SP.typeFromEpa(v); c.type = c.typeAuto;
    var t = tankFor(c), msg;
    if (t) { c.tank = t.gal; c.tankSrc = t.src; }
    else if (ev && builtInPack(c)) { syncUsable(c); }
    else if (ev && c.epa.range && c.epa.kwh.comb) { c.tank = Math.round(c.epa.range * c.epa.kwh.comb / 100); c.tankSrc = 'estimated from the EPA range × kWh per 100 mi (counts charging losses, like the trip plans do)'; }
    // a different car (or powertrain) needs its own tank size; the same car keeps the one it has
    else if (kind(c) !== wasKind || (c.tankSrc !== 'you entered it' && [c.year, String(c.make || '').toLowerCase(), baseOf(c).toLowerCase()].join('|') !== wasCar)) { c.tank = ''; c.tankSrc = ''; }
    // details: what's still blank (a VIN's answers win), or everything when you picked this version
    var i = c.info = c.info || {}, src = i.src = Object.assign({}, i.src), fsrc = i.featSrc = Object.assign({}, i.featSrc);
    var mine = function (k) { return force ? src[k] !== 'vin' : !i[k]; };
    if (force) ['engine', 'asp', 'trans', 'transN', 'drive'].forEach(function (k) { if (src[k] !== 'vin') i[k] = ''; });
    if (force) i.features = (i.features || []).filter(function (x) { if (fsrc[x] === 'epa') { delete fsrc[x]; return false; } return true; });
    var was = { engine: i.engine, asp: i.asp, trans: i.trans, drive: i.drive };
    if (!i.engine) i.engine = ev ? String(v.evMotor || '') : +v.displ > 0 ? (+v.displ).toFixed(1) + 'L ' + (+v.cylinders ? v.cylinders + ' Cyl' : '') + (fc ? '' : '') : fc ? String(v.evMotor || 'Fuel cell') : '';
    if (!i.asp && !ev && !fc) i.asp = v.tCharger === 'T' || /turbo/i.test(String(v.eng_dscr || '')) ? 'turbo' : v.sCharger === 'S' ? 'super' : 'na';
    var tr = String(v.trany || '');
    if (!i.trans) { i.trans = ev || fc ? 'single' : /variable gear|CVT|AV/i.test(tr) ? (c.power === 'hybrid' ? 'ecvt' : 'cvt') : /AM-?S?\d|AM\d/i.test(tr) ? 'dct' : /manual/i.test(tr) ? 'manual' : /auto/i.test(tr) ? 'auto' : ''; var sp = tr.match(/(\d+)/); if (sp && /^(auto|manual|dct)$/.test(i.trans)) i.transN = +sp[1]; }
    var dr = String(v.drive || '');
    if (!i.drive) i.drive = /front/i.test(dr) ? 'fwd' : /rear/i.test(dr) ? 'rwd' : /part-time/i.test(dr) ? '4wd' : /4-wheel|4wd/i.test(dr) ? '4wdf' : /all-wheel|awd/i.test(dr) ? 'awd' : '';
    ['engine', 'asp', 'trans', 'drive'].forEach(function (k) { if (i[k] && i[k] !== was[k]) src[k] = 'epa'; });
    var f = i.features = (i.features || []).slice(), add = function (x) { if (f.indexOf(x) < 0) { f.push(x); fsrc[x] = 'epa'; } else if (!fsrc[x] || fsrc[x] === 'user') fsrc[x] = 'epa'; }, ed = String(v.eng_dscr || '');
    if (/SIDI|GDI|DI\b/.test(ed)) add('Direct injection');
    if (/CYL DEACT|DEACT|MDS|AFM/i.test(ed)) add('Cylinder deactivation');
    if (v.startStop === 'Y') add('Start-stop');
    if (ev || fc || /hybrid/i.test(c.power)) add('Regenerative braking');
    if (ev) msg = 'Set from the EPA. ' + (c.tank ? 'Battery set to ' + c.tank + ' kWh so the EPA range works out — the usable pack is smaller, but the EPA\'s kWh include charging losses, so this matches what you\'ll pay for at a charger.' : 'Enter the usable battery size.') + ' Set the charge port and DC speed above.';
    else if (fc) msg = 'Set from the EPA (mi per kg of hydrogen). ' + (t ? 'Tank: ' + t.gal + ' kg (' + t.src + ').' : 'Enter the hydrogen tank size (kg).');
    else msg = t ? 'Set from the EPA; tank size from ' + t.src + '.' : 'Set from the EPA. The EPA doesn\'t publish tank sizes, so Gasket asks Brave Search; you can always type it from your owner\'s manual.';
    if (phevState === 'set') msg += ' ' + phevMsg(c.phev);
    else if (PHEV.offerable(c)) msg += ' The EPA lists this as a plug-in hybrid: set it up as one below to plan electric miles.';
    LG.info('car', 'EPA lookup', { id: c.epaId, name: c.name, epa: c.epa, power: c.power, type: c.type, tank: c.tank, phev: phevState });
    return { msg: msg };
  }

  // ---------- VIN (NHTSA vPIC), then the EPA ----------
  function titleCase(s) { return String(s || '').toLowerCase().replace(/(^|[\s\-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function vMsg(m, err) { var el = $('vMsg'); if (el) { el.innerHTML = m || ''; el.classList.toggle('err', !!err); } }
  /** -> what the VIN says, in this app's terms (pure: tests feed it vPIC's answer). */
  function fromVpic(R) {
    var g = function (k) { var v = R[k]; return v == null || v === 'Not Applicable' ? '' : String(v).trim(); };
    var el = g('ElectrificationLevel'), fuel = g('FuelTypePrimary') + ' ' + g('FuelTypeSecondary');
    var power = /FCEV|fuel cell/i.test(el) || /hydrogen/i.test(g('FuelTypePrimary')) ? 'h2' : /BEV/i.test(el) || /^electric/i.test(g('FuelTypePrimary')) ? 'ev' : /PHEV|plug-in/i.test(el) ? 'phev' : /HEV|hybrid/i.test(el) ? 'hybrid' : /diesel/i.test(g('FuelTypePrimary')) ? 'diesel' : 'gas';
    var d = parseFloat(g('DisplacementL')), cyl = g('EngineCylinders'), cfg = g('EngineConfiguration');
    var lay = /in-line/i.test(cfg) ? 'Inline ' + cyl + ' Cyl' : /v-shaped/i.test(cfg) ? 'V' + cyl : /opposed/i.test(cfg) ? 'Flat ' + cyl : cyl ? cyl + ' Cyl' : '';
    var engine = power === 'ev' ? [g('EVDriveUnit'), g('EngineKW') ? g('EngineKW') + ' kW' : ''].filter(Boolean).join(', ') || 'Electric motor'
      : d > 0 ? (d.toFixed(1) + 'L ' + lay).trim() + (g('EngineModel') ? ' (' + g('EngineModel').split(',')[0] + ')' : '') : '';
    var oth = g('OtherEngineInfo') + ' ' + g('FuelInjectionType') + ' ' + g('ValveTrainDesign');
    var asp = power === 'ev' || power === 'h2' ? '' : /yes/i.test(g('Turbo')) ? (/twin/i.test(oth) ? 'twinturbo' : 'turbo') : /supercharg/i.test(oth) ? 'super' : engine ? 'na' : '';
    var ts = g('TransmissionStyle'), trans = /CVT|continuously/i.test(ts) ? (power === 'hybrid' ? 'ecvt' : 'cvt') : /dual-clutch|DCT/i.test(ts) ? 'dct' : /automated manual/i.test(ts) ? 'amt' : /manual/i.test(ts) ? 'manual' : /auto/i.test(ts) ? 'auto' : power === 'ev' || power === 'h2' ? 'single' : '';
    var dt = g('DriveType'), drive = /4WD|4-wheel|4x4/i.test(dt) ? '4wd' : /AWD|all-wheel/i.test(dt) ? 'awd' : /FWD|front/i.test(dt) ? 'fwd' : /RWD|rear/i.test(dt) ? 'rwd' : '';
    // "4x2" / "2WD": two-wheel drive, though not which pair (the EPA's record says); enough to tell "Sienna 2WD" from "Sienna AWD"
    var twoWheel = drive === 'fwd' || drive === 'rwd' || /4x2|2WD|two[- ]wheel/i.test(dt);
    var feats = [];
    if (/DOHC|dual overhead/i.test(oth)) feats.push('DOHC'); else if (/SOHC|single overhead/i.test(oth)) feats.push('SOHC');
    if (/direct/i.test(oth)) feats.push('Direct injection');
    if (/\bport\b|multipoint|MPFI|sequential/i.test(oth)) feats.push('Port injection');
    if (/VVT|variable valve/i.test(oth)) feats.push('Variable valve timing');
    if (power !== 'gas' && power !== 'diesel') feats.push('Regenerative braking');
    // Secondary trim may name the marketing trim, but internal "E grade" codes
    // and chassis/body series are not a trustworthy marketing-trim decode.
    var trimHint=g('Trim')||g('Trim2')||(/^mini$/i.test(g('Make'))&&/^(cooper( s| se)?|john cooper works)$/i.test(g('Series'))?g('Series'):''),trim=trimHint;if (/[\/,]|\bgrade\b/i.test(trim) || /\+/.test(trim) && /^subaru$/i.test(g('Make'))) trim = '';
    // dual rear wheels: the VIN's wheel count, or "DRW" in its names; a weight class of 1–2 or a passenger body rules it out
    var wheels = parseInt(g('Wheels'), 10) || 0, cls = /Class\s*(\d)/i.exec(g('GVWR')), names = [g('Series'), g('Series2'), g('Trim'), g('Trim2'), g('Model')].join(' ');
    var drw = wheels >= 6 || /\bDRW\b|dual rear/i.test(names) ? 'yes' : (cls && +cls[1] <= 2) || /sedan|coupe|hatchback|wagon|convertible|sport utility|minivan|crossover/i.test(g('BodyClass')) ? 'no' : '';
    return { year: parseInt(g('ModelYear'), 10) || 0, make: titleCase(g('Make')), model: g('Model'), trim: trim, trimHint: trimHint, series: g('Series'), body: g('BodyClass'),
      power: power, diesel: /diesel/i.test(fuel), flex: /E85|ethanol|flex/i.test(fuel), twoWheel: twoWheel, battery: parseFloat(g('BatteryKWh')) || 0,
      info: { engine: engine, asp: asp, trans: trans, transN: parseInt(g('TransmissionSpeeds'), 10) || '', drive: drive, features: feats, drw: drw },
      warn: g('ErrorCode') && !/^0/.test(g('ErrorCode')) ? g('ErrorText') : '' };
  }
  /** How well an EPA model name fits what the VIN says (higher is better; -99: another model). Pure, tested in Node. */
  function modelScore(text, base, want) {
    var norm=function(x){return String(x).toLowerCase().replace(/\b([a-z]+)-(?=\d)/g,'$1');};
    var t = String(text), rest = norm(t.replace(DRV_SUFFIX, '').trim()), sfx = DRV_SUFFIX.exec(t), sc;base=norm(base);
    if (rest === base) sc = 3; else if (rest.indexOf(base+' ') === 0) sc = 1; else return -99;
    var s4 = !!(sfx && /awd|4wd|4x4/i.test(sfx[1])), s2 = !!(sfx && /2wd|fwd|rwd/i.test(sfx[1]));
    if (want.all) sc += s4 ? 2 : s2 ? -3 : 0; else if (want.two) sc += s2 ? 2 : s4 ? -3 : 0;
    var hy = /hybrid/i.test(rest), ph = /plug-in|phev/i.test(rest), ffv = /\bffv\b/i.test(rest), dsl = /diesel/i.test(rest);
    sc += want.phev ? (ph ? 2 : -2) : ph ? -3 : 0;
    sc += want.hybrid ? (hy ? 2 : -2) : (hy && !want.phev) ? -3 : 0;
    sc += want.flex ? (ffv ? 1 : 0) : ffv ? -1 : 0;
    sc += want.diesel ? (dsl ? 2 : 0) : dsl ? -2 : 0;
    return sc;
  }
  /** Versions still tied: the on-phone AI compares the VIN's description with each name, and picks only when one is
   *  clearly closest (never waiting for the model to load). -> the option, or null. */
  async function aiPickModel(c, opts) {
    if (!window.Severity || !Severity.compare || !Severity.state || Severity.state() !== 'ready') return null;
    var I = c.info || {}, desc = [c.year, c.make, c.vpicModel || c.model, c.trim, I.body, I.drive && I.drive.toUpperCase(), I.engine, c.power !== 'gas' ? c.power : ''].filter(Boolean).join(' ');
    var groups = {}; opts.forEach(function (o, i) { groups['o' + i] = [c.make + ' ' + o.text]; });
    var sc = await Promise.race([Severity.compare(desc, groups), new Promise(function (r) { setTimeout(function () { r(null); }, 4000); })]);
    if (!sc) return null;
    var ks = Object.keys(sc).sort(function (a, b) { return sc[b] - sc[a]; });
    return sc[ks[0]] - sc[ks[1]] >= 0.03 ? opts[+ks[0].slice(1)] : null;
  }
  async function lookupVin(c, raw) {
    var vin = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var prior=vinStates.get(c);if(prior&&prior.pending)return;
    vinStates.set(c,{pending:'',fields:new Set(),blinked:new Set()});
    if (!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) { needVinFields(c,['gVin'],'invalid format');vMsg('A VIN is 17 letters and numbers (never I, O or Q).', true); return; }
    if (vin === c.vin && c.vinDecodeRev===130 && hasEpa(c) && c.epaId) { if (!vinTrim(c)) oemTrim(c, vin); vMsg('Already looked up: ' + esc([c.year, c.make, c.model].join(' ')) + '.'); if (window.Advisory && Advisory.init) Advisory.init(call); return; }
    var ui=vinStates.get(c);ui.pending='Decoding VIN';syncVinUi(c);vMsg('');eMsg('');
    var epoch=editSnap,identityEpoch=epaEpoch.get(c);
    try {
      var r = await call('fetchJson', VPIC + 'DecodeVinValuesExtended/' + vin + '?format=json');
      if(epoch&&editSnap!==epoch||S.cars.indexOf(c)<0||epaEpoch.get(c)!==identityEpoch)return;
      if (r.error) throw new Error(r.error);
      var R = (JSON.parse(r.body).Results || [])[0] || {};
      var d = fromVpic(R);
      if (!d.year || !d.make || !d.model) { needVinFields(c,['gVin'],'NHTSA returned incomplete identity');vMsg('NHTSA couldn\'t decode that VIN' + (R.ErrorText ? ': ' + esc(R.ErrorText) : '.'), true); return; }
      if(c.addMode==='phev'&&(d.power==='ev'||d.power==='h2')){vMsg('This VIN is '+(d.power==='ev'?'a battery EV':'a fuel-cell car')+', not a plug-in hybrid: choose its vehicle type above.',true);return;}
      if(c.addMode==='fuel'&&d.power==='ev'){vMsg('This is an EV: choose one of the EV vehicle types, or Custom.',true);return;}
      var was=vehicleWas(c);
      c.vin = vin; c.vinDecodeRev=130;c.year = d.year; c.make = d.make; c.model = d.model; c.vpicModel = d.model;
      var another=otherVehicle(c,was);if(another)vehicleChanged(c,was,true);
      if (d.body) { c.info = c.info || {}; c.info.body = d.body; }   // the doodle's body style
      if (d.trim) { c.trim = d.trim; c.trimSrc = 'vin'; delete c.noTrim; } else delete c.trimSrc;   // a trim the VIN names is the car's trim
      delete c.trimBy;
      c.power = d.power; if (d.diesel) c.grade = 'diesel';
      if(!another)vehicleChanged(c,was,false);
      c.vinHints = { two: !!d.twoWheel, flex: !!d.flex, diesel: !!d.diesel };   // for matching the EPA's versions (not shown)
      if (c.power === 'hybrid') c.type = 'hybrid';
      var com=VehicleUse.commercial(c),bodyKind=VehicleUse.kindOf(d.body);
      if(com){
        c.make=VehicleUse.nice(c.make);c.type='truck';if(c.power==='hybrid'||c.power==='phev')c.power=d.diesel?'diesel':'gas';VehicleUse.forget(c);
        if(c.useType&&(c.useType==='ev')!==(c.power==='ev')){if(c.power==='ev')c.useType='ev';else if(c.power==='h2')delete c.useType;else c.useType='fuel';}
        if(!c.useKind&&VehicleUse.kindsFor(c.useType).indexOf(bodyKind)>=0)VehicleUse.setKind(c,bodyKind);
      }
      var i = c.info = c.info || {}, src = i.src = Object.assign({}, i.src), fsrc = i.featSrc = Object.assign({}, i.featSrc);
      Object.keys(d.info).forEach(function (k) {      // what the VIN says is what the car is
        if (k === 'features') {
          var f = i.features = (i.features || []).slice();
          d.info.features.forEach(function (x) {
            var g = FEATURES.filter(function (o) { return o.key === x && o.one; })[0];   // one camshaft layout only
            if (g) f = i.features = f.filter(function (y) { return y === x || !FEATURES.some(function (o) { return o.key === y && o.one === g.one; }); });
            if (f.indexOf(x) < 0) f.push(x); fsrc[x] = 'vin';
          });
        } else if (d.info[k]) { i[k] = d.info[k]; src[k] = 'vin'; }
      });
      if (d.power === 'ev' && d.battery > 0 && !(+c.tank > 0) && !builtInPack(c)) { c.tank = Math.round(d.battery * 0.92); c.tankSrc = 'VIN: ' + d.battery + ' kWh pack, ~92% usable'; }
      c.recalls = null;
      c.name = [c.year, c.make, c.model].join(' ');
      LG.info('car', 'VIN decoded', { year: c.year, make: c.make, model: c.model, power: c.power,engineDecoded:!!d.info.engine,transmissionDecoded:!!d.info.trans,driveDecoded:!!d.info.drive,engineKnown:!!i.engine,transmissionKnown:!!i.trans,driveKnown:!!i.drive,sourceWarning:!!d.warn });
      changed();
      var note = d.warn && /check digit/i.test(d.warn) ? ' <b>Note:</b> the VIN\'s check digit doesn\'t add up — double-check you typed it right.' : '';
      var hint = com ? '' : bodyKind && $('gUse') ? 'This VIN is a '+VehicleUse.KINDS[bodyKind].label.toLowerCase()+'. If the EPA doesn\u2019t list it, choose Commercial at the top.' : !d.trim ? (oemBrand(c) ? 'Asking ' + OEM[oemBrand(c)].label + '\'s parts catalog for the trim…' : 'Trim not identified by NHTSA; optional.') : '';
      if (!d.trim) oemTrim(c, vin);
      vMsg(hint+note);vinNote=!com&&bodyKind?{id:c.id,vin:vin,html:hint+note}:null;
      // now the EPA's mileage for it: same year, make and model, then the engine / transmission
      editing = true; epaOpen = true; draw(); epaOpen = false;
      eMsg('');
      if(c.entryMode!=='custom'){ui.pending='Matching EPA vehicle';syncVinUi(c);await epaMatch(c);}
      else needVinFields(c,missingVinDetails(c),'NHTSA has no value');
    } catch (e) { needVinFields(c,['gVin'],'NHTSA request failed');LG.warn('car','VIN decode request failed',{message:e.message});vMsg('Couldn\'t reach NHTSA: ' + esc(e.message) + '.', true); }
    finally{ui.pending='';if(vinStates.get(c)===ui)syncVinUi(c);}
  }
  /** Fill the EPA pickers for this year / make / model and pick what's certain; the rest is your pick. */
  var matching = false, drawLater = false;   // a VIN match is filling the pickers: a redraw mustn't replace them under it
  async function epaMatch(c) {
    matching = true;
    var dim = function (on) { var g = $('eYear') && $('eYear').closest('.epa-grid'); if (g) g.classList.toggle('filling', on); };   // filled in for you: not yet yours to change
    dim(true);
    try { await epaMatch0(c); } finally { matching = false; dim(false); if (drawLater) { drawLater = false; draw(); }syncVinUi(c); }
  }
  async function epaMatch0(c) {
    var say = function (m) { eMsg(m||''); },stage='eYear';
    say('');
    try {
      await epaYears(c);
      var pick = function (sel, test) { var o = Array.prototype.filter.call(sel.options, function (x) { return x.value && test(x.text.toLowerCase(), x.value); }); return o; };
      var y = $('eYear'); if (!pick(y, function (t) { return t === String(c.year); }).length) { needVinFields(c,['eYear'],'year unavailable');say('No EPA year match. Use NHTSA lookup or custom entry.'); return; }
      stage='eMake';
      y.value = String(c.year); await y.onchange.call(y);
      var mk = $('eMake'), mm = pick(mk, function (t) { return t === String(c.make).toLowerCase(); });
      if (!mm.length) { needVinFields(c,['eMake'],'make unavailable');say('No EPA make match. Use NHTSA lookup or custom entry.'); return; }
      stage='eModel';
      mk.value = mm[0].value; await mk.onchange.call(mk);
      var md = $('eModel'), base = String(c.vpicModel || c.model).toLowerCase(), I = c.info || {};
      // the EPA splits a model by drive ("Charger" is two-wheel drive, "Charger AWD" all-wheel): use what the VIN says
      var starts = pick(md, function (t) { return modelScore(t,base,{})>-50; });
      // every version scored against what the VIN says (drive, hybrid, plug-in, flex fuel, diesel); the best one if it's
      // clearly ahead, else the on-phone AI between the ones tied (only when it's clearly ahead too), else you pick
      var H = c.vinHints || {}, want = { all: I.drive === 'awd' || I.drive === '4wd', two: !!H.two || I.drive === 'fwd' || I.drive === 'rwd', hybrid: c.power === 'hybrid', phev: c.power === 'phev', flex: !!H.flex, diesel: !!H.diesel };
      var ranked = starts.map(function (o) { return { o: o, sc: modelScore(o.text, base, want) }; }).filter(function (x) { return x.sc > -50; }).sort(function (a, b) { return b.sc - a.sc; });
      var m = ranked.length && (ranked.length === 1 || ranked[0].sc - ranked[1].sc >= 1) ? ranked[0].o : null, byAi = false;
      if (!m && ranked.length > 1) {
        var tied = ranked.filter(function (x) { return x.sc === ranked[0].sc; }).map(function (x) { return x.o; });
        m = await aiPickModel(c, tied); byAi = !!m;
      }
      if (m) LG.info('car', 'EPA version matched' + (byAi ? ' by the on-phone AI' : ''), { pick: m.text, from: ranked.map(function (x) { return x.o.text + ' ' + x.sc; }) });
      if (byAi) say('AI suggested this model; check the selection.');
      if (!m) { needVinFields(c,['eModel'],'model ambiguous or unavailable');if(!starts.length)say('No EPA model match. Use NHTSA lookup or custom entry.');return; }
      stage='eOpt';
      md.value = m.value; await md.onchange.call(md);
      if (hasEpa(c) && c.epaId && $('eOpt') && $('eOpt').value) return;
      // more than one engine / transmission: the one with the VIN's engine size, cylinders (and gears, when it says)
      var eo = $('eOpt'), em = /([\d.]+)\s*L\b/.exec(I.engine || ''), cm = /\bV(\d+)|(\d+)\s*Cyl|Flat (\d+)|W(\d+)/i.exec(I.engine || '');
      var displ = em ? +em[1] : 0, cyl = cm ? +(cm[1] || cm[2] || cm[3] || cm[4]) : 0;
      var fit = eo ? Array.prototype.filter.call(eo.options, function (o) {
        if (!o.value) return false;
        var p = parseOpt(o.text, m.value);
        return (!displ || Math.abs(+p.displ - displ) < 0.05) && (!cyl || +p.cyl === cyl) && (!I.transN || !p.n || p.n === +I.transN);
      }) : [];
      if (fit.length === 1 && (displ || cyl)) { eo.value = fit[0].value; await eo.onchange.call(eo); return; }
      needVinFields(c,['eOpt'].concat(missingVinDetails(c)),'engine/transmission selection needed');
      LG.info('car','EPA powertrain matching',{candidates:fit.length,engineKnown:!!I.engine,transmissionKnown:!!I.trans});
    } catch (e) { needVinFields(c,[stage],'EPA request failed');LG.warn('car','EPA matching request failed',{stage:stage,message:e.message});say('EPA lookup failed. Retry or choose your vehicle.'); }
  }

  // ---------- best cruising speed ----------
  function nearbyCheapest() {
    var g = grade(), best = null, now = new Date();
    (A.stations ? A.stations() : []).forEach(function (s) {
      var c = P.compute(s, g, S, now);
      if (c && !c.stale && c.final > 0 && (!best || c.final < best.price)) best = { price: c.final, name: s.name };
    });
    return best;
  }
  /** 0.0.424: an EV's mileage (mi/kWh) by speed from its EPA road-load (coast-down) curve, with its tires' rolling
   *  term, anchored at its highway efficiency at Propulsion's label speed (as in trip planning). Null without the
   *  model's EPA road-load test. */
  function evSpeedFn(c) {
    if (!c || kind(c) !== 'ev' || c.entryMode === 'custom' || !window.RoadLoad) return null;
    var rl = RoadLoad.forCar(c), hwy = carModel(c).hwy; if (!rl || !(rl.a > 0) || !(hwy > 0)) return null;
    var a = rl.a * tireEffect(c).ratio, L = window.Propulsion ? Propulsion.LABEL_MPH : 61;
    var per = function (v) { return ((a + rl.b * v + rl.c * v * v) * 4.44822 * v * 0.44704 / 1000 / 0.85 + 1.2) / v; };
    return function (v) { v = Math.max(20, Math.min(100, v)); return hwy * per(L) / per(v); };
  }
  /** The gas curve's EPA highway anchor with this car's tires. */
  function curveHwy(c) { return c.epa.hwy * tireEffect(c).hwy; }
  function speedModel() {
    var c = car();
    var mn = Math.max(25, Math.round(+S.speed.min || 55)), mx = Math.max(mn + 5, Math.round(+S.speed.max || 84));
    if (kind(c) === 'ev') {
      var ef = evSpeedFn(c); if (!ef) return null;
      var ep = ChargerData.referencePrice('ev');
      return { c: c, ev: true, f: ef, cal: { scale: 1, used: 0, points: [] }, near: null, price: ep, priceSrc: 'estimate', min: mn, max: mx,
        rec: SP.recommend({ f: ef, min: mn, max: mx, price: ep, timeValue: 0 }) };
    }
    if (!hasEpa(c) || kind(c) !== 'gas') return null;
    var cal = SP.calibrate(c.type || 'car', curveHwy(c), c.entries);
    var near = nearbyCheapest(), over = parseFloat(S.speed.price);
    var price = over > 0 ? over : near ? near.price : 3.0;
    var min = Math.max(25, Math.round(+S.speed.min || 55)), max = Math.max(min + 5, Math.round(+S.speed.max || 84));
    var rec = SP.recommend({ type: c.type || 'car', epaHwy: curveHwy(c), scale: cal.scale, min: min, max: max, price: price, timeValue: 0 });
    return { c: c, cal: cal, near: near, price: price, priceSrc: over > 0 ? 'yours' : near ? 'near' : 'default', min: min, max: max, rec: rec };
  }
  function mpgFn(c, cal) {
    if (kind(c) === 'ev') return evSpeedFn(c);
    var cv = SP.curve(c.type || 'car', curveHwy(c), cal.scale, 30, 95);
    return function (v) { return SP.at(cv, Math.max(30, Math.min(95, v))); };
  }
  var lastTripMi = 0;
  var drawingSpeed = false;
  function drawSpeed() {
    if (!speedHost || !speedHost.isConnected || drawingSpeed) return;
    drawingSpeed = true;
    try { drawSpeed0(); } finally { drawingSpeed = false; }
  }
  function settle(el) {   // commit a focused input inside el before replacing it (its change event would re-render mid-way)
    var ae = document.activeElement;
    if (ae && el.contains(ae) && ae.blur) ae.blur();
  }
  var spdOpen = false, setOpen = false;
  function bindSpdOpen() { var d = speedHost.querySelector('details.spd-card'); if (d) d.addEventListener('toggle', function () { spdOpen = this.open; }); }
  function drawSpeed0() {
    settle(speedHost);
    var m = speedModel(), c = car();
    // 'toggle' fires a task later, so a redraw right after a tap would read a stale flag: take what's on screen
    var curCard = speedHost.querySelector('details.spd-card'), curSet = speedHost.querySelector('.spd-set');
    if (curCard) spdOpen = curCard.open;
    if (curSet) setOpen = curSet.open;
    var wasOpen = spdOpen;
    var h = '<details class="spd-card"' + (wasOpen ? ' open' : '') + '><summary><span class="h3">Best cruising speed</span>' +
      (m ? '<b class="spd-pill">' + m.rec.speed + ' mph</b>' : '') + '</summary>';
    if (!m) {
      speedHost.innerHTML = h + '<div class="lead small keep">' + (kind(c) === 'gas' ? 'Look your car up from the EPA (Edit) to see this.' :
        (kind(c) === 'ev' ? 'Needs the EPA road-load test for this model (pick it from the EPA menus; listed EVs without one show "No curves").' : 'Not worked out for fuel-cell cars yet.') + '  Air drag grows with the square of speed and these cars waste little else, so slowing down saves an even bigger share of their energy than on a gas car.') + '</div></details>';
      bindSpdOpen(); return;
    }
    var r = m.rec, row = r.rows[r.speed - m.min], f = mpgFn(c, m.cal), bal = SP.balanced(f, m.min, m.max), U = m.ev ? { eff: 'mi/kWh', per: 'kWh/100 mi', unit: 'kWh', fuel: 'electricity', d: 1 } : { eff: 'mpg', per: 'gal/100 mi', unit: 'gal', fuel: 'gas', d: 0 };
    h += '<div class="spd-top"><div class="spd-big">' + r.speed + '<span>mph</span></div><div class="spd-sub">~' + row.mpg.toFixed(U.d + 0) + ' ' + U.eff + ' · ' + row.galPer100.toFixed(m.ev ? 1 : 2) + ' ' + U.per + ' ' +
      window.__app.qBtn('Past this speed, each 1% of time saved costs more than 1% more ' + U.fuel + '.') + '</div></div>';
    h += chartSvg(r.rows, m.min, m.max, { id: 'gChart', shadeTo: bal, sel: r.speed, points: m.cal.points, unit: U.per, fuel: U.fuel });
    var tripMi = lastTripMi || 500;
    h += '<div class="spd-try"><div class="spd-try-h"><span>Try a speed for a <input type="number" inputmode="numeric" id="gTripMi" value="' + Math.round(tripMi) + '">-mile trip</span></div>' +
      '<input type="range" id="gTry" min="' + m.min + '" max="' + m.max + '" step="1" value="' + r.speed + '"><div class="spd-out" id="gTryOut"></div></div>';
    var tire = tireEffect(c), tireTxt = tire.known ? ' Includes your tires: about ' + Math.abs(Math.round((1 / tire.hwy - 1) * 100)) + '% ' + (tire.hwy <= 1 ? 'more' : 'less') + ' ' + (m.ev ? 'energy' : 'fuel') + ' on the highway than the tires it was rated on.' : '';
    if (m.ev) { var rlx = window.RoadLoad && RoadLoad.forCar(c); h += '<div class="lead small">Curve: ' + esc(rlx && rlx.label || 'the EPA road-load test') + ' for this model, anchored at your highway efficiency at ' + (window.Propulsion ? Propulsion.LABEL_MPH : 61) + ' mph, as trip planning does. Shaded: speeds where going 1% faster saves more time than it costs in electricity.' + tireTxt + '</div>'; }
    else h += '<div class="lead small">' + (m.cal.used ? 'Calibrated from ' + m.cal.used + ' of your entries (your ' + esc(shortName(c)) + ' runs ' + Math.abs(Math.round((m.cal.scale - 1) * 100)) + '% ' + (m.cal.scale >= 1 ? 'better' : 'worse') + ' than the average curve).'
      : 'Not calibrated yet — log mileage with the speed you held to fit this to your car.') +
      ' Curve: ' + esc((SP.TYPES[c.type] || SP.TYPES.car).label.toLowerCase()) + ', anchored at ' + (c.type === 'hybrid' ? '1.3 × ' : '') + 'EPA highway (' + c.epa.hwy + ' mpg) at 55 mph. Shaded: speeds where going 1% faster saves more time than it costs in gas.' + tireTxt + '</div>';
    h += '<details class="spd-set"><summary>Speed settings · ' + money(m.price) + '/' + U.unit + '</summary><div class="grid2">' +
      (m.ev ? '<p>Typical public charging rate: '+money(m.price)+'/kWh</p>'
        : '<label class="nf"><span>Gas price ($/gal)<small>' + (m.near ? 'blank = cheapest near you: ' + money(m.near.price) + ' at ' + esc(m.near.name) : 'blank = cheapest on the map') + '</small></span><input type="number" inputmode="decimal" step="0.01" id="sPrice" value="' + esc(S.speed.price) + '"></label>') +
      '<label class="nf"><span>Minimum speed (mph)</span><input type="number" inputmode="numeric" step="1" id="sMin" value="' + m.min + '"></label>' +
      '<label class="nf"><span>Maximum speed (mph)</span><input type="number" inputmode="numeric" step="1" id="sMax" value="' + m.max + '"></label></div></details>';
    h += (m.ev ? '<p class="disclaimer">Estimates from the EPA coast-down test of this model (air drag and rolling resistance) plus typical drivetrain losses. Wind, hills, heat or A/C, tires and load change real results. Always drive within the speed limit.</p>' : disclaimer()) + '</details>';
    var open = setOpen;
    speedHost.innerHTML = h;
    if (open) speedHost.querySelector('.spd-set').open = true;
    bindSpdOpen();
    speedHost.querySelector('.spd-set').addEventListener('toggle', function () { setOpen = this.open; });
    var upd = function () {
      if (!m.ev) S.speed.price = $('sPrice').value.trim();
      var a = parseInt($('sMin').value, 10), b = parseInt($('sMax').value, 10);
      if (a >= 25 && a <= 100) S.speed.min = a; if (b >= 30 && b <= 110) S.speed.max = b;
      save(); drawSpeed();
    };
    ['sPrice', 'sMin', 'sMax'].forEach(function (id) { if ($(id)) $(id).onchange = upd; });
    var tryOut = function () {
      var v = +$('gTry').value, mi = Math.max(1, parseFloat($('gTripMi').value) || 500), base = r.speed;
      var t = mi * (1 / base - 1 / v) * 60, gal = mi * (1 / f(v) - 1 / f(base)), cost = gal * m.price;
      moveSel($('gChart'), v, 100 / f(v));
      $('gTryOut').innerHTML = v === base ? '<b>' + v + ' mph</b> — recommended. Slide to compare.'
        : '<b>' + v + ' mph</b> instead of ' + base + ': ' + (t > 0 ? '<b>' + fmtMin(t) + ' sooner</b> for <b class="cost">+' + money(cost) + '</b> in ' + U.fuel
          : '<b>' + fmtMin(-t) + ' later</b>, <b class="good">saves ' + money(-cost) + '</b> in ' + U.fuel) + ' over ' + fmtMi(mi) + ' (at ' + money(m.price) + '/' + U.unit + ').';
    };
    $('gTry').oninput = tryOut; guardRange($('gTry'));
    $('gTripMi').onchange = function () { lastTripMi = parseFloat(this.value) || 500; tryOut(); };
    tryOut();
  }
  function disclaimer() {
    return '<p class="disclaimer">Estimates based on average vehicle behavior (Oak Ridge National Lab, 74 vehicles; hybrid steady-speed tests). Wind, hills, A/C, tires and load change real results. Always drive within the speed limit.</p>';
  }
  function money(v) { return '$' + Math.abs(v).toFixed(2); }
  function fmtMin(m) { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; }
  function fmtMi(mi) { return Math.round(mi).toLocaleString() + ' mi'; }

  /** gal/100 mi vs speed; shaded where 1% faster saves more time than it costs in gas; a movable selection line. */
  function chartSvg(rows, min, max, o) {
    var W = 320, H = 136, L = 34, R = 10, T = 14, B = 22;
    var ys = rows.map(function (r) { return r.galPer100; }), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var pad = (y1 - y0) * 0.12 || 0.2; y0 = Math.max(0, y0 - pad); y1 += pad;
    var X = function (v) { return L + (v - min) / (max - min) * (W - L - R); }, Y = function (g) { return T + (1 - (g - y0) / (y1 - y0)) * (H - T - B); };
    var d = rows.map(function (r, i) { return (i ? 'L' : 'M') + X(r.mph).toFixed(1) + ' ' + Y(r.galPer100).toFixed(1); }).join(' ');
    var s = '<svg class="spd-chart" id="' + o.id + '" viewBox="0 0 ' + W + ' ' + H + '" data-g="' + [min, max, L, R, T, B, W, H, y0, y1].join(',') + '" role="img" aria-label="' + (o.unit || 'gal/100 mi') + ' by speed">';
    if (o.shadeTo > min) {
      s += '<rect class="zone" x="' + X(min) + '" y="' + T + '" width="' + (X(Math.min(max, o.shadeTo)) - X(min)) + '" height="' + (H - T - B) + '"/>' +
        '<text class="zt" x="' + (X(min) + 4) + '" y="' + (T + 11) + '">time gain &gt; ' + (o.fuel || 'gas') + ' cost</text>';
    }
    for (var k = 0; k <= 2; k++) { var gv = y0 + (y1 - y0) * k / 2; s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(gv) + '" y2="' + Y(gv) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (Y(gv) + 3) + '" text-anchor="end">' + gv.toFixed(1) + '</text>'; }
    for (var v = Math.ceil(min / 5) * 5; v <= max; v += 5) s += '<text class="ax" x="' + X(v) + '" y="' + (H - 6) + '" text-anchor="middle">' + v + '</text>';
    (o.marks || []).forEach(function (mk, i) { s += '<line class="mk" data-i="' + i + '" x1="' + X(mk) + '" x2="' + X(mk) + '" y1="' + T + '" y2="' + (H - B) + '"/>'; });
    s += '<path class="ln" d="' + d + '"/>';
    (o.points || []).forEach(function (p) { var sp = +p.e.speed; if (sp >= min && sp <= max) s += '<circle class="obs" cx="' + X(sp) + '" cy="' + Y(100 / p.e.mpg) + '" r="3"/>'; });
    var sv = Math.max(min, Math.min(max, o.sel)), sr = rows[Math.round(sv) - min] || rows[0];
    s += '<line class="rec sel-l" x1="' + X(sv) + '" x2="' + X(sv) + '" y1="' + T + '" y2="' + (H - B) + '"/><circle class="dot sel-d" cx="' + X(sv) + '" cy="' + Y(sr.galPer100) + '" r="4.5"/>' +
      '<text class="ax sel-t" x="' + X(sv) + '" y="' + (T - 4) + '" text-anchor="middle">' + Math.round(sv) + '</text>';
    s += '<text class="ax unit" x="' + (W - R) + '" y="' + (T - 4) + '" text-anchor="end">' + (o.unit || 'gal/100 mi').replace('/', ' / ') + '</text></svg>';
    return s;
  }
  /** Move one road section's faint marker line on the chart to its current speed. */
  function moveMark(svg, i, mph) {
    if (!svg) return;
    var l = svg.querySelector('.mk[data-i="' + i + '"]'); if (!l) return;
    var g = svg.getAttribute('data-g').split(',').map(Number), min = g[0], max = g[1], L = g[2], R = g[3], W = g[6];
    var x = L + (Math.max(min, Math.min(max, mph)) - min) / (max - min) * (W - L - R);
    l.setAttribute('x1', x); l.setAttribute('x2', x);
  }
  /**
   * Sliders that only move when you grab the knob: a touch that starts away from the knob (scrolling past, or a stray
   * tap) leaves the value alone, so scrolling the list can't knock a setting.
   */
  function guardRange(inp) {
    if (!inp || inp._guarded) return;
    inp._guarded = true;
    var far = false, startVal = null;
    inp.addEventListener('pointerdown', function (e) {
      var r = inp.getBoundingClientRect(), min = +inp.min, max = +inp.max, f = (+inp.value - min) / ((max - min) || 1);
      var thumbX = r.left + 14 + f * (r.width - 28);
      far = Math.abs(e.clientX - thumbX) > 30; startVal = inp.value;
    }, true);
    var hold = function (e) { if (far) { inp.value = startVal; e.stopImmediatePropagation(); e.preventDefault(); } };
    inp.addEventListener('input', hold, true);
    inp.addEventListener('change', hold, true);
    var end = function () { setTimeout(function () { far = false; }, 0); };
    inp.addEventListener('pointerup', end); inp.addEventListener('pointercancel', end);
  }
  function moveSel(svg, mph, gal) {
    if (!svg) return;
    var g = svg.getAttribute('data-g').split(',').map(Number), min = g[0], max = g[1], L = g[2], R = g[3], T = g[4], B = g[5], W = g[6], H = g[7], y0 = g[8], y1 = g[9];
    var v = Math.max(min, Math.min(max, mph)), x = L + (v - min) / (max - min) * (W - L - R), y = T + (1 - (gal - y0) / (y1 - y0)) * (H - T - B);
    var l = svg.querySelector('.sel-l'), d = svg.querySelector('.sel-d'), t = svg.querySelector('.sel-t');
    l.setAttribute('x1', x); l.setAttribute('x2', x); d.setAttribute('cx', x); d.setAttribute('cy', Math.max(T, Math.min(H - B, y)));
    t.setAttribute('x', x); t.textContent = Math.round(mph);
  }

  // ---------- cruising speed for this trip ----------
  /**
   * ctx: {model, roads:[{name, cls, from, to, mi, pieces:[{mi, limit, price, from, to}]}], legs:[{a, b, arriveGal, needGal, mpgMix, toName}],
   *       stats, loading, state: {offsets:{}, all, active}, onChange}
   * One chart; one slider per major road (posted limit + offset on every piece of it), subtotal each; one "all roads"
   * slider; the total pinned with the chart.
   */
  /** Your default offset on a road with this limit: the limit, or "+N over but never above M mph". v = an "All roads" value. */
  function ruleOff(limit, v) {
    var rule = S.speed.rule || {};
    if (v == null) { if (!rule.on) return 0; v = +rule.over || 0; }
    if (v < 0 || !capOn()) return v;
    var cap = ruleCap();
    return limit >= cap ? 0 : Math.max(0, Math.min(v, cap - limit));
  }
  /** "No faster than your top speed" (the toggle under All roads); on by default when you have a rule. */
  function capOn() { return S.speed.capOn != null ? !!S.speed.capOn : !!(S.speed.rule && S.speed.rule.on); }
  function ruleCap(){var rule=S.speed.rule||{};if(!rule.capAuto&&Number(rule.cap)>0)return Math.max(40,Math.min(90,Math.round(Number(rule.cap))));var m=speedModel();return m?m.rec.speed:70;}
  /** This car's mpg-vs-speed curve (calibrated to your log) and the speed range used for trips; null without EPA data. */
  function speedFn() {
    var c = car(); if (!hasEpa(c) || kind(c) !== 'gas') return null;
    var cal = SP.calibrate(c.type || 'car', curveHwy(c), c.entries);
    return { f: mpgFn(c, cal), lo: 25, hi: Math.max(80, +S.speed.max || 84) };
  }
  function tripSpeed(el, ctx) {
    var c = car();
    if (!el) return;
    if (kind(c) !== 'gas') { el.innerHTML = '<div class="tb-h">Cruising speed</div><div class="lead small keep">Speed adjustments are for gas and hybrid cars for now. At highway speeds an ' + (kind(c) === 'ev' ? 'EV' : 'fuel-cell car') + ' loses even more range per extra mph — the plan assumes the speed limits.</div>'; return; }
    if (!hasEpa(c)) { el.innerHTML = '<div class="tb-h">Cruising speed</div><div class="lead small keep">Look your car up from the EPA to plan speeds.</div>'; return; }
    var cal = SP.calibrate(c.type || 'car', curveHwy(c), c.entries), f = ctx && ctx.f || mpgFn(c, cal);   // ctx.f: the same curve with a trailer (tripui.js speedFn)
    var lo = 25, hi = Math.max(80, +S.speed.max || 84);
    var rows = []; for (var v = 45; v <= hi; v++) rows.push({ mph: v, galPer100: 100 / f(v) });
    var bal = SP.balanced(f, 45, hi);
    var h = '<div class="spd-stick"><div class="tb-h">Cruising speed for this trip</div>';
    if (ctx.loading) { el.innerHTML = h + '</div>' + (ctx.loadingHtml || '<div class="lead small keep">Looking up speed limits along the route…</div>'); return; }
    var roadList = ctx.roads || [];
    // one slider per posted-limit section of each major road
    var roads = [];
    roadList.forEach(function (r, ri) { (r.sections || []).forEach(function (sec, si) { roads.push({ road: r, ri: ri, si: si, name: r.name, cls: r.cls, from: sec.from, to: sec.to, mi: sec.mi, limit: sec.limit, posted: sec.posted, src: sec.src, pieces: sec.pieces }); }); });
    if (!roads.length) { el.innerHTML = h + '</div><div class="lead small keep">No Interstate, U.S., state or county route stretches found on this route.</div>'; return; }
    var st = ctx.state; st.offsets = st.offsets || {};
    // your default: the limit, or "+N over the limit but never above M mph" (roads already at/above M stay at the limit)
    var rule = S.speed.rule || {}, G = ctx.guard || null;
    roads.forEach(function (r, i) { if (st.offsets[i] == null) st.offsets[i] = ruleOff(r.limit); });
    if (st.all == null) st.all = rule.on ? +rule.over || 0 : 0;
    var cost = function (r, off) {          // each piece at its own limit and at the gas price in the tank there
      var o = { mi: 0, minSaved: 0, extraGal: 0, cost: 0, w0: 0, w1: 0 };
      r.pieces.forEach(function (pc) {
        var x = SP.leg([{ mi: pc.mi, limit: pc.limit, trafficMph:pc.trafficMph, cruise: true }], off, f, pc.price, lo, hi);
        o.mi += x.mi; o.minSaved += x.minSaved; o.extraGal += x.extraGal; o.cost += x.cost; o.w0 += x.avgLimit * x.mi; o.w1 += x.avgSpeed * x.mi;
      });
      o.avgLimit = o.mi ? o.w0 / o.mi : 0; o.avgSpeed = o.mi ? o.w1 / o.mi : 0;
      return o;
    };
    var act = st.active || 0, a0 = cost(roads[act], st.offsets[act]);
    h += chartSvg(rows, 45, hi, { id: 'tChart', shadeTo: bal, sel: a0.avgSpeed || 65, marks: roads.map(function (r, i) { return cost(r, st.offsets[i]).avgSpeed; }) });
    h += '<div class="leg-total" id="lgTot"></div></div>';
    var stt = ctx.stats || {}, tot = (stt.hpms || 0) + (stt.state || 0) + (stt.google || 0);

    var V = S.speed.view = S.speed.view || {};
    V.hide = V.hide || {};
    var helpHtml = 'Major roads — Interstates, U.S., state and county routes — with a slider for each stretch at one speed limit. Each starts at the limit (no extra cost). ' +
      (tot ? 'Limits: ' + Math.round((stt.hpms || 0) / tot * 100) + '% from the FHWA road inventory' + (stt.state ? ', ' + Math.round(stt.state / tot * 100) + '% state maximums' : '') + (stt.google ? ', ' + Math.round(stt.google / tot * 100) + '% Google\'s typical speed' : '') + '.' : '') +
      ' Cost uses the gas in your tank on each part.' + ' Stops are planned at these speeds, so you still reach every station with at least your buffer. The All roads slider sets every road, shown or hidden.';
    h += '<div class="leg all"><div class="spd-warn hidden" id="lgWarnAll"></div><div class="leg-h"><span>All roads <b class="all-v" id="lgAllV"></b>' + ' <small>' + (rule.on ? 'rule: +' + (+rule.over || 0) + ', up to ' + ruleCap() + ' mph · ' : '') + '<a href="#" id="lgRuleEdit">' + (rule.on ? 'change rule' : 'set a rule') + '</a></small>' + '</span><b class="leg-sub" id="lgAllSub"></b></div>' +
      '<div class="rng"><input type="range" min="-10" max="15" step="1" value="' + (st.all || 0) + '" id="lgAll" aria-label="Speed on all roads"><i class="gray" id="lgGrayAll"></i></div>' +
      '<div class="leg-scale"><span>−10 mph</span><span class="z" style="left:40%">limit</span><span>+15</span></div>' +
      // your rule's overrides, right where they apply: All roads follows them while they're on
      '<div class="chips mini spd-ov" id="lgOv"><button type="button" data-ov="cap" class="' + (capOn() ? 'on' : '') + '">No faster than ' + ruleCap() + ' mph</button>' +
      '<button type="button" data-ov="truck" class="' + (S.speed.truck ? 'on' : '') + '">As slow as the trucks</button></div></div>';
    // the per-road sliders: collapsed until you open them; the chart, total and filters stay pinned only while open
    var nRoads = 0; (function () { var last = -1; roads.forEach(function (r) { if (r.ri !== last) { nRoads++; last = r.ri; } }); })();
    // the way into the per-road sliders (a submenu): the name, its (?), how many roads, and an arrow on the right
    var GO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 16.6 13.2 12 8.6 7.4 10 6l6 6-6 6z"/></svg>';
    h += '<div class="road-tog ent' + (V.open ? ' open' : '') + '"><button type="button" class="sec-h" id="lgTog" aria-expanded="' + !!V.open + '"><span>Adjust speed by road</span></button>' +
      '<button type="button" class="qi" aria-label="How these sliders work" data-q="' + encodeURIComponent(helpHtml) + '">?</button>' +
      '<span class="ent-n">' + nRoads + ' road' + (nRoads === 1 ? '' : 's') + '</span>' +
      '<button type="button" class="ent-go" id="lgGo" aria-label="' + (V.open ? 'Leave speed by road' : 'Adjust speed by road') + '">' + GO + '</button></div>';
    if (V.open) {
      // which roads to show, and in what order
      h += '<div class="adj-tools"><div class="chips mini" id="lgShow">' + ['interstate', 'us', 'state', 'county'].map(function (k) {
        return '<button data-cls="' + k + '" class="' + (V.hide[k] ? '' : 'on') + '">' + { interstate: 'Interstates', us: 'U.S.', state: 'State', county: 'County' }[k] + '</button>'; }).join('') + '</div>' +
        '<div class="adj-sort"><select id="lgSort" aria-label="Sort roads"><option value="route"' + (V.sort === 'type' || V.sort === 'limit' ? '' : ' selected') + '>Route</option><option value="type"' + (V.sort === 'type' ? ' selected' : '') + '>Type</option><option value="limit"' + (V.sort === 'limit' ? ' selected' : '') + '>Limit</option></select>' +
        '<button type="button" id="lgDir" class="dir" aria-label="' + (V.dir === 'desc' ? 'Descending' : 'Ascending') + '"' + (V.sort === 'type' || V.sort === 'limit' ? '' : ' disabled') + '>' + (V.dir === 'desc' ? '↓' : '↑') + '</button></div></div>';
      // road groups (each major road with its speed-limit sections), filtered and sorted as you chose
      var RANK = { interstate: 0, us: 1, state: 2, county: 3 };
      var groups = [];
      roads.forEach(function (r, i) { var g = groups[groups.length - 1]; if (!g || g.ri !== r.ri) groups.push(g = { ri: r.ri, road: r.road, cls: r.cls, items: [] }); g.items.push(i); });
      var shown = groups.filter(function (g) { return !V.hide[g.cls]; });
      var dir = V.dir === 'desc' ? -1 : 1, topLim = function (g) { return Math.max.apply(null, g.items.map(function (i) { return roads[i].limit; })); };
      if (V.sort === 'type') shown.sort(function (a, b) { return dir * (RANK[a.cls] - RANK[b.cls]) || a.ri - b.ri; });
      else if (V.sort === 'limit') {
        shown.sort(function (a, b) { return dir * (topLim(a) - topLim(b)) || a.ri - b.ri; });
        shown.forEach(function (g) { g.items.sort(function (x, y) { return dir * (roads[x].limit - roads[y].limit) || x - y; }); });
      }
      if (!shown.length) h += '<div class="lead small keep">No roads of the kinds you picked on this route.</div>';
      else if (shown.length < groups.length) h += '<div class="lead small keep">' + (groups.length - shown.length) + ' road' + (groups.length - shown.length === 1 ? '' : 's') + ' hidden (All roads still sets them).</div>';
      shown.forEach(function (g) {
        var rr = g.road;
        h += '<div class="road-g" data-mi="' + g.items.map(function (i) { return roads[i].from + ',' + roads[i].to; }).join(';') + '"><div class="road-h"><b class="rd rd-' + g.cls + '">' + esc(roads[g.items[0]].name) + '</b><small>mile ' + Math.round(rr.from) + '–' + Math.round(rr.to) + ' · ' + fmtMi(rr.mi) +
          (rr.sections.length > 1 ? ' · ' + rr.sections.length + ' speed limits' : '') + '</small></div>';
        g.items.forEach(function (i) {
          var r = roads[i];
          h += '<div class="leg" data-leg="' + i + '" data-mi="' + r.from + ',' + r.to + '"><div class="spd-warn hidden" id="lgWarn' + i + '"></div><div class="leg-h"><span><b class="lim' + (r.posted && r.posted !== r.limit ? ' truck' : '') + '">' + r.limit + '</b> <small>' +
            (r.posted && r.posted !== r.limit ? 'mph for trucks (' + r.posted + ' posted)' : 'mph') + (r.road.sections.length > 1 ? ' · mile ' + Math.round(r.from) + '–' + Math.round(r.to) : '') +
            (r.src !== 'hpms' ? ' · state max' : '') + '</small></span><b class="leg-sub" id="lgSub' + i + '"></b></div>' +
            '<div class="rng"><input type="range" min="-10" max="15" step="1" value="' + st.offsets[i] + '" id="lgR' + i + '" aria-label="Speed on ' + esc(r.name) + ' where the limit is ' + r.limit + '"><i class="gray" id="lgGray' + i + '"></i></div>' +
            '<div class="leg-out" id="lgOut' + i + '"></div></div>';
        });
        h += '</div>';
      });
    }
    h += disclaimer();
    el.innerHTML = h;
    function update(i, move) {
      var r = roads[i], x = cost(r, st.offsets[i]), out = $('lgOut' + i), sub = $('lgSub' + i), off = st.offsets[i];
      if (out) out.textContent = off === 0 ? '' :
        Math.round(x.avgSpeed) + ' mph (' + (off > 0 ? '+' : '−') + Math.abs(off) + ') · ' + (x.minSaved >= 0 ? fmtMin(x.minSaved) + ' sooner' : fmtMin(-x.minSaved) + ' later');
      if (sub) { sub.textContent = off === 0 ? '$0.00' : (x.cost >= 0 ? '+' : '−') + money(x.cost); sub.className = 'leg-sub' + (x.cost > 0.005 ? ' cost' : x.cost < -0.005 ? ' good' : ''); }
      moveMark($('tChart'), i, x.avgSpeed || r.limit);
      if (move) moveSel($('tChart'), x.avgSpeed || 65, 100 / f(x.avgSpeed || 65));
    }
    function total() {
      var cst = 0, mins = 0, any = false;
      roads.forEach(function (r, i) {
        if (!st.offsets[i]) return;
        any = true;
        var x = cost(r, st.offsets[i]); cst += x.cost; mins += x.minSaved;
      });
      var t = $('lgTot'); t.classList.toggle('zero', !any);
      if (!any) t.innerHTML = '<span>Time-saving cost</span><b>$0.00</b><small>at the speed limits</small>';
      else t.innerHTML = '<span>Time-saving cost</span><b class="' + (cst > 0.005 ? 'cost' : 'good') + '">' + (cst >= 0 ? '+' : '−') + money(cst) + '</b><small>' +
        (mins >= 0 ? fmtMin(mins) + ' sooner' : fmtMin(-mins) + ' later') + ' over the whole trip · <a href="#" id="lgReset">reset</a></small>';
      if ($('lgReset')) $('lgReset').onclick = function (e) { e.preventDefault(); st.offsets = {}; st.all = null; tripSpeed(el, ctx); if (ctx.onChange) ctx.onChange(); };
      var all = cost({ pieces: roads.reduce(function (a, r) { return a.concat(r.pieces); }, []) }, 0);
      $('lgAllSub').textContent = any ? (cst >= 0 ? '+' : '−') + money(cst) : '$0.00';
      st.cost = cst; st.minSaved = mins;
      return all;
    }
    var activate = function (i) { st.active = i; el.querySelectorAll('.leg[data-leg]').forEach(function (x) { x.classList.toggle('on', +x.dataset.leg === i); }); };
    roads.forEach(function (r, i) {
      update(i, false);
      var inp = $('lgR' + i);
      if (!inp) return;                       // a road you've hidden
      var mx = null, raf = 0;
      var apply = function () { raf = 0; update(i, true); total(); };
      inp.oninput = function () {
        var v = +inp.value;
        if (G) { if (mx == null) mx = G.maxFor(i, offsArr()); if (v > mx) { v = mx; inp.value = v; } }      // can't slide into the gray
        st.offsets[i] = v; st.touched = i; activate(i);
        if (!raf) raf = requestAnimationFrame(apply);      // at most once a frame; the gray areas when you let go
      };
      inp.onchange = function () {
        if (raf) { cancelAnimationFrame(raf); apply(); }
        mx = null; guards();
        LG.info('speed', r.name + ' speed offset ' + st.offsets[i], { cost: st.cost, minSaved: st.minSaved }); if (G && G.release) G.release(); if (ctx.onChange) ctx.onChange();
      };
    });
    var allLabel = function (v) { $('lgAllV').textContent = v === 0 ? 'at the limit' : (v > 0 ? '+' : '−') + Math.abs(v) + ' mph'; };
    allLabel(+st.all || 0);
    // dragging stays smooth: the most you can go is worked out once per drag, the roads and chart follow at most once a
    // frame, and the heavier checks (the gray areas) run when you let go
    var mxAll = null, allRaf = 0;
    var applyAll = function () {
      allRaf = 0; var v = st.all;
      // each road at what your rule allows it (not the slider's raw value): the line never passes the rule, even mid-drag
      var mi = 0, w = 0;
      roads.forEach(function (r, i) { st.offsets[i] = ruleOff(r.limit, v); if ($('lgR' + i)) $('lgR' + i).value = st.offsets[i]; update(i, false); var x = cost(r, st.offsets[i]); mi += x.mi; w += x.avgSpeed * x.mi; });
      var avg = mi ? w / mi : 65;
      moveSel($('tChart'), avg, 100 / f(avg));
      total();
    };
    $('lgAll').oninput = function () {
      var v = +$('lgAll').value;
      if (G) { if (mxAll == null) mxAll = G.maxAll(); if (v > mxAll) { v = mxAll; $('lgAll').value = v; } }
      st.all = v; st.touched = 'all'; allLabel(v);
      if (!allRaf) allRaf = requestAnimationFrame(applyAll);
    };
    $('lgAll').onchange = function () {
      if (allRaf) { cancelAnimationFrame(allRaf); applyAll(); }
      mxAll = null; guards();
      LG.info('speed', 'All roads speed offset ' + st.all, { cost: st.cost }); if (G && G.release) G.release(); if (ctx.onChange) ctx.onChange();
    };
    $('lgOv').onclick = function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.ov === 'cap') {
        S.speed.capOn = !capOn(); b.classList.toggle('on', capOn()); save();
        LG.info('speed', 'All roads: top speed ' + (capOn() ? 'kept' : 'off'));
        applyAll(); guards(); if (G && G.release) G.release(); if (ctx.onChange) ctx.onChange();
      } else if (ctx.onTruck) { S.speed.truck = !S.speed.truck; save(); LG.info('speed', 'Truck limits ' + (S.speed.truck ? 'on' : 'off')); ctx.onTruck(); }
    };
    /** Gray out speeds the gas in the tank can't cover, and say why — above the slider that's limited or doing the limiting. */
    function offsArr() { return roads.map(function (r, i) { return st.offsets[i] || 0; }); }
    function grayAt(id, mx) {
      var g = $(id); if (!g) return;
      if (mx >= 15) { g.style.display = 'none'; return; }
      g.style.display = ''; g.style.setProperty('--g', ((mx + 0.5 - -10) / 25).toFixed(4));
    }
    function guards() {
      if (!G) return;
      var o = offsArr();
      roads.forEach(function (r, i) { grayAt('lgGray' + i, G.maxFor(i, o)); });
      var mxAll = G.maxAll(); grayAt('lgGrayAll', mxAll);
      var at = st.touched != null && st.touched !== 'all' && $('lgWarn' + st.touched) ? st.touched : 'all';
      el.querySelectorAll('.spd-warn').forEach(function (w) { w.classList.add('hidden'); w.textContent = ''; });
      var notes = G.notes(at === 'all' ? mxAll : G.maxFor(at, o), at === 'all' ? null : roads[at]) || [];
      var w = $(at === 'all' ? 'lgWarnAll' : 'lgWarn' + at);
      if (w && notes.length) { w.innerHTML = notes.map(function (n) { return '<span>' + n + '</span>'; }).join(''); w.classList.remove('hidden'); }
    }
    if ($('lgRuleEdit')) $('lgRuleEdit').onclick = function (e) { e.preventDefault(); if (ctx.onEditRule) ctx.onEditRule(); };
    $('lgTog').onclick = function () { V.open = !V.open; save(); tripSpeed(el, ctx); if (ctx.onToggle) ctx.onToggle(V.open); };
    $('lgGo').onclick = function () { $('lgTog').click(); };
    el.classList.toggle('exp', !!V.open);
    // the pinned filters sit right under the pinned chart: measure it once it's laid out (and again as the sheet changes)
    var stick = el.querySelector('.spd-stick');
    var measure = function () { if (stick && stick.isConnected) el.style.setProperty('--stick-h', Math.floor(stick.getBoundingClientRect().height) + 'px'); };
    measure(); requestAnimationFrame(measure); setTimeout(measure, 300);
    if (stick && window.ResizeObserver) new ResizeObserver(measure).observe(stick);   // e.g. narrower in the speed-by-road submenu
    if (!el._measure) { el._measure = true; window.addEventListener('resize', function () { var s0 = el.querySelector('.spd-stick'); if (s0) el.style.setProperty('--stick-h', Math.ceil(s0.getBoundingClientRect().height) + 'px'); }); }
    el.querySelectorAll('input[type=range]').forEach(guardRange);
    if ($('lgShow')) $('lgShow').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; V.hide[b.dataset.cls] = !V.hide[b.dataset.cls]; save(); tripSpeed(el, ctx); };
    if ($('lgSort')) $('lgSort').onchange = function () { V.sort = this.value; save(); tripSpeed(el, ctx); };
    if ($('lgDir')) $('lgDir').onclick = function () { V.dir = V.dir === 'desc' ? 'asc' : 'desc'; save(); tripSpeed(el, ctx); };
    activate(act);
    total();
    // the grayed-out speeds take a moment to work out on a long trip: done just after the card is on screen
    var gtok = el._gtok = {};
    setTimeout(function () { if (el._gtok === gtok && el.isConnected) guards(); }, 120);
    lastTripMi = ctx.model.totalMi;
  }
  /** The part of each stretch that falls between route miles a and b. */
  function clip(stretches, a, b) {
    var out = [];
    (stretches || []).forEach(function (s) {
      var o = Math.min(b, s.to) - Math.max(a, s.from);
      if (o > 0.01) out.push(Object.assign({}, s, { mi: o }));
    });
    return out;
  }

  window.Garage = { installDemo:installDemo, addDuallyDemo:addDuallyDemo, removeDemo:removeDemo, isDemo:isDemo, kind: kind, unit: unit, units: units, plugs: plugs, rangeMi: rangeMi, rangeHwy: rangeHwy, rangeFull: rangeFull, tireEffect: tireEffect, evSpeedFn: evSpeedFn, shortName: shortName, fromVpic: fromVpic, modelScore: modelScore, applyEpa: applyEpa, POWER: POWER,
    editVehicle:function(done){externalEditDone=done;var c=car();editSnap={id:c.id,before:JSON.stringify(c),previous:S.carId};editing=true;draw();},
    addVehicle:function(done){externalEditDone=done;addCar();},
    trimBusy: function () { return Object.keys(trimMem).some(function (k) { return trimMem[k].busy; }); },   // tests wait for the trim lookup's redraws
    need: need, ok: ok, braveSerial: braveSerial, trimPending: trimPending, carKey: tankKey, ruleOff: ruleOff, ruleCap:ruleCap, speedFn: speedFn, guardRange: guardRange, tripSpeed: tripSpeed, mpgFn: mpgFn, render: render, car: car, carModel: carModel, evEnergy: evEnergy, grade: grade, tank: tank, redraw: draw, drawSpeed: drawSpeed, speedModel: speedModel, TANKS: TANKS };
})();
