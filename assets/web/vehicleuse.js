/* Consumer / Commercial, the first question when a vehicle is added (docs/VEHICLE_USE.md).
 *
 * Consumer = what the EPA rates (garage.js's menus) or Custom. Commercial = what it doesn't: big trucks, buses, motorhomes and
 * heavy-duty pickups, from NHTSA's lists (vehiclecatalog.js), or Custom. The car keeps:
 *   use: 'commercial' (left out for a consumer vehicle, and for everything saved before this)
 *   useType: 'fuel' or 'ev' when picked from NHTSA's menus; left out for Custom
 *   useKind: 'semi', 'straight', 'bus', 'motorhome' or 'light'
 * and is otherwise an ordinary custom vehicle (addMode and entryMode 'custom'), so plans, exports and backups need nothing new.
 *
 * NHTSA's lists don't say what a vehicle weighs, its body or its fuel. Only some model names do ("Electric 126\" Day cab"), so
 * the kind, the fuel and the mileage are asked, never guessed. */
(function (root) {
  'use strict';
  // The fuels that really exist on each side. Consumer: every fuelType in the EPA's list (50,744 vehicles, Nov 29, 2026) that
  // isn't in another category; its natural gas is all CNG, never LNG. Commercial: what NHTSA's list has for Gas / Diesel.
  var FUELS = { consumer: ['Gas', 'Diesel', 'E85', 'CNG', 'Hydrogen'], commercial: ['Gas', 'Diesel'] };
  function fuelLabel(use) { return FUELS[use].join(' / '); }
  var MODES = {
    consumer: { fuel: fuelLabel('consumer'), phev: 'Plug-in hybrid', ev: 'EV: charging and efficiency curves', evEff: 'EV: efficiency curve only', evNone: 'EV: no curves', custom: 'Custom' },
    commercial: { 'c-fuel': fuelLabel('commercial'), 'c-ev': 'Electric', 'c-custom': 'Custom' }
  };
  var USE_NOTE = { consumer: 'Cars, SUVs, pickups and vans, also when they tow. Mileage comes from the EPA.', commercial: 'Semi tractors, box trucks, buses, motorhomes and heavy-duty pickups. The EPA doesn’t rate these.' };
  var MODE_NOTE = { 'c-fuel': 'From NHTSA’s list of vehicles.', 'c-ev': 'From NHTSA’s list: only makes and models it names as electric.', 'c-custom': 'Type it in yourself.' };

  /* types: NHTSA vehicle types to read. common: shown first. only: nothing else is a vehicle of this kind.
   * large: rig.js's class (truck routes and size); weigh: weigh stations count as rest stops until you change it. */
  var KINDS = {
    semi: { label: 'Semi tractor', types: ['truck'], large: 'semi', weigh: true, not: /^(sprinter|express|savana|mt ?\d.*)$/i, ev: ['BYD', 'EFFICIENT DRIVETRAINS, INC.', 'FREIGHTLINER', 'LION ELECTRIC MANUFACTURING USA INC.', 'NIKOLA', 'ORANGE EV LLC', 'XOS'], common: ['FREIGHTLINER', 'INTERNATIONAL', 'KENWORTH', 'MACK', 'PETERBILT', 'VOLVO TRUCK', 'WESTERN STAR'] },
    straight: { label: 'Box truck or other straight truck', types: ['truck', 'incomplete'], large: 'straight', weigh: true, common: ['CHEVROLET', 'FORD', 'FREIGHTLINER', 'GMC', 'HINO', 'INTERNATIONAL', 'ISUZU', 'KENWORTH', 'MACK', 'MITSUBISHI FUSO', 'PETERBILT', 'RAM', 'VOLVO TRUCK', 'WESTERN STAR'] },
    light: { label: 'Heavy-duty pickup or van', types: ['truck', 'incomplete'], weigh: true, only: true, ev: ['BRIGHTDROP'], models: /sprinter/i, modelsFor: ['FREIGHTLINER'], common: ['BRIGHTDROP', 'CHEVROLET', 'DODGE', 'FORD', 'FREIGHTLINER', 'GMC', 'MERCEDES-BENZ', 'NISSAN', 'RAM'] },
    bus: { label: 'Bus', types: ['bus'], large: 'straight', common: ['BLUE BIRD', 'ELDORADO NATIONAL', 'GILLIG', 'IC BUS', 'MOTOR COACH INDUSTRIES', 'NEW FLYER', 'PREVOST', 'THOMAS BUILT', 'VAN HOOL'] },
    motorhome: { label: 'Motorhome', types: ['incomplete', 'multipurpose', 'bus'], large: 'motorhome', only: true, common: ['COUNTRY COACH', 'FLEETWOOD RV, INC.', 'FORD', 'FORETRAVEL', 'FREIGHTLINER', 'NEWELL', 'OSHKOSH', 'SPARTAN RV CHASSIS', 'TIFFIN MOTORHOMES, INC', 'WINNEBAGO'], models: /motor ?home|\brv\b/i, modelsFor: ['FORD', 'FREIGHTLINER', 'OSHKOSH'] }
  };
  // Makers of nothing but electric vehicles, and makers whose electric ones NHTSA names. An unnamed one can't be told apart.
  var EV_ONLY = ['BOULDER ELECTRIC VEHICLE', 'BRIGHTDROP', 'CHANJE', 'ELECTRIC VEHICLES INTERNATIONAL', 'GREENPOWER', 'LION ELECTRIC MANUFACTURING USA INC.', 'NIKOLA', 'ORANGE EV LLC', 'PROTERRA', 'SMITH ELECTRIC VEHICLES', 'XOS'],
    EV_SOME = ['ALEXANDER DENNIS LIMITED', 'BYD', 'EFFICIENT DRIVETRAINS, INC.', 'FREIGHTLINER', 'KARSAN', 'MOTOR COACH INDUSTRIES', 'WORKHORSE'],
    EV_NAME = /electric|\bEV\b|^e-?bus/i, NOT_EV = /hybrid|fuel ?cell/i;
  // Car makers NHTSA also lists as truck, bus or chassis makers, and names the EPA rates: those are on the consumer side.
  var CAR_MAKERS = /^(acura|buick|cadillac|chrysler|fiat|gm|honda|hummer|hyundai|ineos|infiniti|jeep|lancia|lincoln|mahindra|mazda|mercury|mini big trucks|mitsubishi|nissan|oldsmobile|plymouth|pontiac|rivian|saab|slate|subaru|suzuki|telo|tesla|toyota|volkswagen|zzknown)$/i,
    RATED = /^(1500|altima|caliber|caravan|challenger|charger|dart|durango|grand caravan|journey|magnum|nitro|titan|astro|avalanche|blazer|bolt.*|bronco.*|canyon|city express|colorado|dakota|ecosport|edge|escape|expedition.*|explorer.*|f-?150|frontier|gt-r|hummer ev.*|kicks|leaf|maverick|maxima|metris|promaster city|ranger|rogue.*|s-?10|s-?15|safari|sentra|sonoma|ssr|suburban|tahoe|transit connect|versa|yukon.*|\d+z)$/i,
    MOTORHOME = /motor ?home|\/rv$/i, NOT_A_MODEL = /^(incomplete( vehicle)?|chassis only|recreational trailer|streetcar)$/i;

  function commercial(c) { return !!c && c.use === 'commercial'; }
  function side(c) { return commercial(c) ? 'commercial' : 'consumer'; }
  function mode(c) { return commercial(c) ? 'c-' + (c.useType || 'custom') : c.addMode || 'fuel'; }
  function kindsFor(type) { return Object.keys(KINDS).filter(function (k) { return !(type === 'ev' && k === 'motorhome'); }); }   // NHTSA names no electric one
  /** NHTSA writes makes in capitals; short ones (GMC, BYD) stay that way. */
  function nice(s) { return String(s || '').replace(/,? inc\.?$|,? llc$/i, '').replace(/[A-Za-z]+/g, function (w) { return w.length > 3 || /^(new|van)$/i.test(w) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w; }).trim(); }
  /** NHTSA's makes for one kind and category: [{value: id, text, name, common}]. */
  function makes(kind, type, rows) {
    var K = KINDS[kind], seen = {};
    return rows.filter(function (r) { if (seen[r.value]) return false; seen[r.value] = 1; var n = r.text.toUpperCase(), ev = EV_ONLY.indexOf(n) >= 0;
      if (type === 'ev') return (ev || EV_SOME.indexOf(n) >= 0) && (!K.ev || K.ev.indexOf(n) >= 0);
      return !ev && n !== 'BYD' && (K.common.indexOf(n) >= 0 || !K.only && !CAR_MAKERS.test(n)); })   // BYD: every model is electric or fuel cell
      .map(function (r) { return { value: r.value, text: nice(r.text), name: r.text, common: K.common.indexOf(r.text.toUpperCase()) >= 0 }; })
      .sort(function (a, b) { return a.text.localeCompare(b.text); });
  }
  function models(kind, type, make, rows) {
    var K = KINDS[kind], n = String(make || '').toUpperCase(), seen = {};
    return rows.filter(function (r) { var t = r.text.trim(); if (seen[t.toLowerCase()] || NOT_A_MODEL.test(t) || RATED.test(t)) return false; seen[t.toLowerCase()] = 1;
      var named = EV_NAME.test(t) && !NOT_EV.test(t);
      if (type === 'ev' ? EV_ONLY.indexOf(n) < 0 && !named : named || /fuel ?cell/i.test(t)) return false;
      if (K.modelsFor && K.modelsFor.indexOf(n) >= 0) return K.models.test(t);
      return kind === 'motorhome' || !MOTORHOME.test(t) && !(K.not && K.not.test(t)); }).map(function (r) { return { value: r.value, text: r.text.trim() }; });
  }

  /** What the app already uses follows from the kind; what you changed yourself stays. */
  function setKind(c, kind) {
    var was = KINDS[c.useKind], now = KINDS[kind];
    if (now) c.useKind = kind; else delete c.useKind;
    if (now && now.large) c.largeVehicle = now.large; else delete c.largeVehicle;
    if (!!c.commercialTruck === !!(was && was.weigh)) { if (now && now.weigh) c.commercialTruck = true; else delete c.commercialTruck; }
  }
  /** Another vehicle of the same kind: rig.js cleared its class with its size. */
  function keepKind(c) { var K = commercial(c) && KINDS[c.useKind]; if (K && K.large) c.largeVehicle = K.large; }
  /** The body NHTSA decodes from a VIN. */
  function kindOf(body) { body = String(body || ''); return /truck[- ]tractor/i.test(body) ? 'semi' : /motor ?home/i.test(body) ? 'motorhome' : /\bbus\b/i.test(body) ? 'bus' : /^truck$|straight|cab ?over|step van|walk-?in|incomplete|cutaway|chassis cab/i.test(body) ? 'straight' : ''; }
  function missing(c) {
    if (!commercial(c)) return [];
    var o = c.obs || {}, out = [];
    if (!KINDS[c.useKind]) out.push('kind'); if (!c.power) out.push('fuel');
    if (!(+o.city > 0)) out.push('city'); if (!(+o.hwy > 0)) out.push('hwy');
    return out;
  }

  // ---------- the editor's parts ----------
  function esc(s) { return root.__app.esc(s); }
  var REQ = '<span class="req" aria-label="required">*</span>';
  function options(map, cur, blank) { return (blank ? '<option value="">' + blank + '</option>' : '') + Object.keys(map).map(function (k) { return '<option value="' + esc(k) + '"' + (cur === k ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join(''); }
  function menus(c, notes) {
    var s = side(c), m = mode(c), note = MODE_NOTE[m] || notes[m];
    return '<label class="nf wide"><span>Consumer or commercial</span><select id="gUse">' + options({ consumer: 'Consumer', commercial: 'Commercial' }, s) + '</select></label><p class="lead small keep" id="gUseNote">' + USE_NOTE[s] + '</p>' +
      '<label class="nf wide"><span>Vehicle type</span><select id="gAddMode">' + options(MODES[s], m) + '</select></label>' + (note ? '<p class="lead small keep">' + note + '</p>' : '');
  }
  function kindHtml(c) {
    var ks = {}; kindsFor(c.useType).forEach(function (k) { ks[k] = KINDS[k].label; });
    var h = '<label class="nf wide"><span>Kind of vehicle' + REQ + '</span><select id="gUseKind" required>' + options(ks, c.useKind || '', 'Choose') + '</select></label>';
    if (c.useType !== 'ev') h += '<label class="nf wide"><span>Fuel' + REQ + '</span><select id="gUseFuel" required>' + options(c.useType ? { diesel: 'Diesel', gas: 'Gas' } : { diesel: 'Diesel', gas: 'Gas', ev: 'Electric', h2: 'Hydrogen' }, c.power || '', 'Choose') + '</select></label>';
    return h;
  }
  function mileageHtml(c, per) {
    var o = c.obs || {}, box = function (id, label, v) { return '<label class="nf"><span>' + label + ' ' + per + REQ + '</span><input type="number" inputmode="decimal" step="0.1" min="0.1" id="' + id + '" required value="' + esc(v || '') + '"></label>'; };
    return '<div class="grid2">' + box('gUseCity', 'City', o.city) + box('gUseHwy', 'Highway', o.hwy) + '</div><p class="lead small keep">What it really gets without a trailer. There’s no EPA rating to start from, so trips use these. Mileage with a trailer goes on the trailer’s page.</p>';
  }
  // Year, make and model as picked so far, per car, so a redraw of the editor keeps them
  var picks = new WeakMap(), lists = {};
  function picked(c) { var p = picks.get(c); if (!p) picks.set(c, p = { year: c.year || '', make: c.catalog && c.catalog.makeId || '', makeText: c.make || '', model: c.catalog && c.catalog.modelId || '', modelText: c.model || '', was: c.model ? { year: c.year, make: c.make, model: c.model } : null }); return p; }
  function forget(c) { picks.delete(c); }
  function menu(id, label, body, on) { return '<label class="nf' + (id === 'nModel' ? ' use-model' : '') + '"><span>' + label + REQ + '</span><select id="' + id + '" aria-label="' + label + '" required' + (on ? '' : ' disabled') + '>' + body + '</select></label>'; }
  function tile(c) {
    return '<details class="epa ymm" id="gComm" open><summary>Year / make / model</summary><div class="epa-grid use-grid">' + menu('nYear', 'Year', '<option value="">Year</option>', c.useKind) + menu('nMake', 'Make', '<option value="">Make</option>') + menu('nModel', 'Model', '<option value="">Model</option>') +
      '</div><div id="nLoading" role="status"></div><div class="epa-msg" id="nMsg"></div><button type="button" class="btn tonal sm" id="nRetry" hidden>Try again</button><p class="lead small keep">Not listed? Choose Custom above and type it in.</p></details>';
  }
  /** o: {call, kv, lookBar, pick(year, make, model, catalog)} */
  function bindTile(c, o) {
    var $ = function (id) { return document.getElementById(id); }, C = root.VehicleCatalog, api = C.create(o.call, o.kv), box = $('nYear'), p = picked(c), run = 0; if (!box) return;
    var live = function (n) { return n === run && $('nYear') === box; }, say = function (t, bad) { $('nMsg').textContent = t; $('nMsg').classList.toggle('err', !!bad); $('nRetry').hidden = !bad; };
    var set = function (id, ph, list, value, text) {
      var el = $(id), row = function (x) { return '<option value="' + esc(x.value) + '">' + esc(x.text) + '</option>'; }, com = list.filter(function (x) { return x.common; }), rest = list.filter(function (x) { return !x.common; });
      if (value && !list.some(function (x) { return x.value === String(value); })) rest = rest.concat({ value: String(value), text: text });   // what the car has stays, listed or not
      el.innerHTML = '<option value="">' + ph + '</option>' + (com.length && rest.length ? '<optgroup label="Common">' + com.map(row).join('') + '</optgroup><optgroup label="Others">' + rest.map(row).join('') + '</optgroup>' : com.concat(rest).map(row).join(''));
      el.value = value ? String(value) : ''; el.disabled = !el.options[1];
    };
    async function load() {
      var n = ++run, K = KINDS[c.useKind]; if (!K) { say('Choose the kind of vehicle first.'); return; }
      say(''); set('nYear', 'Year', C.years(new Date().getFullYear()), p.year, String(p.year));
      if (!p.year) return;
      try {
        var mk = await cached('m|' + c.useKind + '|' + c.useType, 'makes', function () { return Promise.all(K.types.map(function (t) { return api.commercialMakes(t); })).then(function (all) { return makes(c.useKind, c.useType, [].concat.apply([], all)); }); }, n); if (!live(n)) return;
        var hit = mk.filter(function (x) { return x.value === String(p.make) || !p.make && p.makeText && x.text.toLowerCase() === nice(p.makeText).toLowerCase(); })[0]; if (hit) { p.make = hit.value; p.makeText = hit.text; p.makeName = hit.name; }
        set('nMake', 'Make', mk, p.make, p.makeText); if (!p.make) return;
        var md = await cached('d|' + [c.useKind, c.useType, p.make, p.year].join('|'), 'models', function () { return Promise.all(K.types.map(function (t) { return api.commercialModels(p.make, p.year, t); })).then(function (all) { return models(c.useKind, c.useType, p.makeName || p.makeText, [].concat.apply([], all)); }); }, n); if (!live(n)) return;
        if (!p.model && p.modelText) { var m = md.filter(function (x) { return x.text.toLowerCase() === p.modelText.toLowerCase(); })[0]; if (m) p.model = m.value; }
        set('nModel', 'Model', md, p.model, p.modelText); if (!md.length) say('NHTSA lists no ' + (c.useType === 'ev' ? 'electric ' : '') + 'models of this kind for ' + p.makeText + ' in ' + p.year + '. Try another year, or choose Custom above.');
      } catch (e) { if (live(n)) say('Couldn’t reach NHTSA: ' + e.message + '. Try again, or choose Custom above.', true); }
    }
    async function cached(key, what, get, n) {
      if (lists[key]) return lists[key]; $('nLoading').innerHTML = o.lookBar('Loading the ' + what + '…');
      try { return lists[key] = await get(); } finally { if (live(n)) $('nLoading').innerHTML = ''; }
    }
    var after = function () { var x = $('nModel'); o.pick(p, p.year && p.make && x.value ? { year: +p.year, make: p.makeText, model: p.modelText, catalog: { source: 'nhtsa', makeId: String(p.make), modelId: String(p.model) } } : null); };
    $('nYear').onchange = function () { p.year = +this.value || ''; p.model = ''; p.modelText = ''; set('nModel', 'Model', []); after(); load(); };
    $('nMake').onchange = function () { var s = this.selectedOptions[0]; p.make = this.value; p.makeText = this.value ? s.text : ''; p.makeName = ''; p.model = ''; p.modelText = ''; set('nModel', 'Model', []); after(); load(); };
    $('nModel').onchange = function () { var s = this.selectedOptions[0]; p.model = this.value; p.modelText = this.value ? s.text : ''; after(); };
    $('nRetry').onclick = load; load();
  }
  var api = { FUELS: FUELS, MODES: MODES, KINDS: KINDS, fuelLabel: fuelLabel, commercial: commercial, mode: mode, kindsFor: kindsFor, nice: nice, makes: makes, models: models, setKind: setKind, keepKind: keepKind, kindOf: kindOf, missing: missing, menus: menus, kindHtml: kindHtml, mileageHtml: mileageHtml, tile: tile, bindTile: bindTile, forget: forget };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.VehicleUse = api;
})(typeof window === 'object' ? window : globalThis);
