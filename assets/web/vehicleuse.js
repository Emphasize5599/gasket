/* Consumer / Commercial, the first question when a vehicle is added (docs/VEHICLE_USE.md).
 *
 * Consumer = what the EPA rates (garage.js's menus) or Custom. Commercial = what it doesn't: big trucks, buses, motorhomes and
 * heavy-duty pickups, from NHTSA's data (commercial-data.js, made by tools/gen-commercial-vehicles.js), or Custom. The car keeps:
 *   use: 'commercial' (left out for a consumer vehicle, and for everything saved before this)
 *   useType: 'fuel' or 'ev' when picked from NHTSA's menus; left out for Custom
 *   useKind: 'semi', 'straight', 'bus', 'motorhome' or 'light'
 * and is otherwise an ordinary custom vehicle (addMode and entryMode 'custom'), so plans, exports and backups need nothing new.
 *
 * NHTSA's data says which kinds, years and fuels a model can have, and often several: the fuel is filled in only when there is
 * exactly one, and the mileage is always asked. */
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
  var MODE_NOTE = { 'c-fuel': 'From NHTSA’s records of vehicles.', 'c-ev': 'From NHTSA’s records: models it says are, or can be, electric.', 'c-custom': 'Type it in yourself.' };

  /* common: makes shown first. large: rig.js's class (truck routes and size); weigh: weigh stations count as rest stops until
   * you change it. */
  var KINDS = {
    semi: { label: 'Semi tractor', large: 'semi', weigh: true, common: ['Freightliner', 'International', 'Kenworth', 'Mack', 'Peterbilt', 'Volvo Truck', 'Western Star'] },
    straight: { label: 'Box truck or other straight truck', large: 'straight', weigh: true, common: ['Chevrolet', 'Ford', 'Freightliner', 'GMC', 'Hino', 'International', 'Isuzu', 'Kenworth', 'Mack', 'Mitsubishi Fuso', 'Peterbilt', 'Ram', 'Volvo Truck', 'Western Star'] },
    light: { label: 'Heavy-duty pickup or van', weigh: true, common: ['BrightDrop', 'Chevrolet', 'Dodge', 'Ford', 'Freightliner', 'GMC', 'Mercedes-Benz', 'Nissan', 'Ram'] },
    bus: { label: 'Bus', large: 'straight', common: ['Blue Bird', 'Eldorado', 'Gillig', 'IC Bus', 'MCI', 'New Flyer', 'Prevost', 'Thomas Built', 'Van Hool'] },
    motorhome: { label: 'Motorhome', large: 'motorhome', common: ['Coachmen', 'Entegra', 'Fleetwood RV', 'Forest River', 'Holiday Rambler', 'Jayco', 'Newmar', 'Thor Motor Coach', 'Tiffin', 'Winnebago'] }
  };
  var EV_NAME = /[Ee]lectric|ELECTRIC|\bB?EV\b|^e-?[A-Z]/, NOT_EV = /hybrid|fuel ?cell/i;

  function commercial(c) { return !!c && c.use === 'commercial'; }
  function side(c) { return commercial(c) ? 'commercial' : 'consumer'; }
  function mode(c) { return commercial(c) ? 'c-' + (c.useType || 'custom') : c.addMode || 'fuel'; }
  function kindsFor(type) { return Object.keys(KINDS).filter(function (k) { return !(type === 'ev' && k === 'motorhome'); }); }   // NHTSA has no electric one
  // ---------- NHTSA's data: one line per make, "Make|Model~years~fuels~r;..." (tools/gen-commercial-vehicles.js) ----------
  var parsed = {};
  function data() { return root.CommercialData || (typeof require === 'function' ? require('./commercial-data.js') : null); }
  function rows(kind) {
    if (parsed[kind]) return parsed[kind];
    var full = function (y) { return +y > 90 ? 1900 + +y : 2000 + +y; };
    return parsed[kind] = data().kinds[kind].split('\n').map(function (l) { var i = l.indexOf('|'), r = { make: l.slice(0, i), models: l.slice(i + 1).split(';').map(function (m) { var p = m.split('~');
      return { name: p[0], years: p[1].split(',').map(function (r) { var a = r.split('-'); return [full(a[0]), full(a[1] || a[0])]; }), fuels: p[2].replace('?', ''), sure: !/\?/.test(p[2]), recall: p[3] === 'r' }; }) };
      // a maker of nothing but electric vehicles: that's also what its models without a fuel are
      if (r.models.some(function (m) { return /E/.test(m.fuels); }) && r.models.every(function (m) { return !/[GDFCLP]/.test(m.fuels); })) r.models.forEach(function (m) { if (!m.fuels) m.fuels = 'E'; });
      return r; });
  }
  /** Is this model in this category that year? Years after the data's last one use the last one. */
  function fits(m, type, year) {
    var y = Math.min(+year, data().through), named = EV_NAME.test(m.name) && !NOT_EV.test(m.name), can = /E/.test(m.fuels), burns = /[GDFCLP]/.test(m.fuels);
    return m.years.some(function (r) { return y >= r[0] && y <= r[1]; }) && (type === 'ev' ? named || can && !NOT_EV.test(m.name) : !named && !/fuel ?cell/i.test(m.name) && (burns || !m.fuels));
  }
  /** The makes with a model of this kind and category that year: [{value, text, common}]. */
  function makes(kind, type, year) {
    return rows(kind).filter(function (r) { return r.models.some(function (m) { return fits(m, type, year); }); }).map(function (r) { return { value: r.make, text: r.make, common: KINDS[kind].common.indexOf(r.make) >= 0 }; });
  }
  /** Its models; fuel is set only when the data gives exactly one. */
  function models(kind, type, make, year) {
    var r = rows(kind).filter(function (x) { return x.make.toLowerCase() === String(make || '').toLowerCase(); })[0]; if (!r) return [];
    return r.models.filter(function (m) { return fits(m, type, year); }).map(function (m) {
      var only = type === 'ev' && (m.fuels === 'E' || EV_NAME.test(m.name)), o = { value: m.name, text: m.name, common: only };
      if (type !== 'ev' && m.sure && (m.fuels === 'D' || m.fuels === 'G')) o.fuel = m.fuels === 'D' ? 'diesel' : 'gas';
      return o; });
  }
  /** What NHTSA's recalls call it: the make there ("Volvo Truck" is VOLVO), and exact when the model's name came from them. */
  function recallAs(c) {
    if (!commercial(c) || !KINDS[c.useKind] || !c.make) return { make: c.make, exact: false };
    var low = function (s) { return String(s || '').toLowerCase(); }, r = rows(c.useKind).filter(function (x) { return low(x.make) === low(c.make); })[0];
    return { make: r && data().recallMakes[c.useKind + '|' + r.make] || c.make, exact: !!r && r.models.some(function (m) { return m.recall && low(m.name) === low(c.model); }) };
  }
  /** A make as a VIN gives it (capitals, "INC."), written like the menus do. */
  function nice(s) {
    s = String(s || '').replace(/,? inc\.?$|,? llc$/i, '').trim(); var hit = null;
    Object.keys(KINDS).forEach(function (k) { rows(k).forEach(function (r) { if (!hit && r.make.toLowerCase() === s.toLowerCase()) hit = r.make; }); });
    return hit || s.replace(/[A-Za-z]+/g, function (w) { return w.length > 3 || /^(new|van)$/i.test(w) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w; });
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
  function picked(c) { var p = picks.get(c); if (!p) picks.set(c, p = { year: c.year || '', make: c.make || '', model: c.model || '', was: c.model ? { year: c.year, make: c.make, model: c.model } : null }); return p; }
  function forget(c) { picks.delete(c); }
  function menu(id, label, body, on) { return '<label class="nf' + (id === 'nModel' ? ' use-model' : '') + '"><span>' + label + REQ + '</span><select id="' + id + '" aria-label="' + label + '" required' + (on ? '' : ' disabled') + '>' + body + '</select></label>'; }
  function tile(c) {
    return '<details class="epa ymm" id="gComm" open><summary>Year / make / model</summary><div class="epa-grid use-grid">' + menu('nYear', 'Year', '<option value="">Year</option>', c.useKind) + menu('nMake', 'Make', '<option value="">Make</option>') + menu('nModel', 'Model', '<option value="">Model</option>') +
      '</div><div class="epa-msg" id="nMsg" role="status"></div><p class="lead small keep">' + (c.useKind === 'motorhome' ? 'Motorhomes come from NHTSA’s recalls, so one that was never recalled isn’t here. ' : '') + 'Not listed? Choose Custom above and type it in.</p></details>';
  }
  /** pick({year, was}, {year, make, model, fuel, catalog} or null) */
  function bindTile(c, pick) {
    var $ = function (id) { return document.getElementById(id); }, box = $('nYear'), p = picked(c), same = function (a) { return function (x) { return x.value.toLowerCase() === String(a).toLowerCase(); }; }; if (!box) return;
    // value: what the car has stays in the menu, listed or not. first / rest: the two groups' names
    var set = function (id, ph, list, value, first, rest) {
      var el = $(id), hit = value && list.filter(same(value))[0], all = value && !hit ? list.concat({ value: value, text: value }) : list, row = function (x) { return '<option value="' + esc(x.value) + '">' + esc(x.text) + '</option>'; };
      var a = all.filter(function (x) { return x.common; }), b = all.filter(function (x) { return !x.common; });
      el.innerHTML = '<option value="">' + ph + '</option>' + (a.length && b.length ? '<optgroup label="' + first + '">' + a.map(row).join('') + '</optgroup><optgroup label="' + rest + '">' + b.map(row).join('') + '</optgroup>' : all.map(row).join(''));
      el.value = hit ? hit.value : value || ''; el.disabled = !el.options[1]; return hit;
    };
    var now = new Date().getFullYear() + 1, years = []; for (var y = now; y >= 1996; y--) years.push({ value: String(y), text: String(y) });
    function fill() {
      var ev = c.useType === 'ev'; $('nMsg').textContent = '';
      if (!KINDS[c.useKind]) { $('nMsg').textContent = 'Choose the kind of vehicle first.'; return; }
      set('nYear', 'Year', years, String(p.year || '')); if (!p.year) { set('nMake', 'Make', []); set('nModel', 'Model', []); return; }
      var mk = makes(c.useKind, c.useType, p.year), hit = set('nMake', 'Make', mk, p.make, 'Common', 'Others'); if (hit) p.make = hit.value;
      var md = p.make ? models(c.useKind, c.useType, p.make, p.year) : []; set('nModel', 'Model', md, p.model, 'Electric', 'If yours is the electric one');
      if (p.make && !md.length) $('nMsg').textContent = 'NHTSA has no ' + (ev ? 'electric ' : '') + 'model of this kind for ' + p.make + ' in ' + p.year + '. Try another year, or choose Custom above.';
    }
    function after() {
      if (!p.year || !p.make || !p.model) { pick(p, null); return; }
      var m = models(c.useKind, c.useType, p.make, p.year).filter(same(p.model))[0] || {};
      pick(p, { year: +p.year, make: p.make, model: p.model, catalog: { source: 'nhtsa' } }, m.fuel || '');
    }
    $('nYear').onchange = function () { p.year = +this.value || ''; p.model = ''; fill(); after(); };
    $('nMake').onchange = function () { p.make = this.value; p.model = ''; fill(); after(); };
    $('nModel').onchange = function () { p.model = this.value; after(); };
    fill();
  }
  var api = { FUELS: FUELS, MODES: MODES, KINDS: KINDS, fuelLabel: fuelLabel, commercial: commercial, mode: mode, kindsFor: kindsFor, rows: rows, nice: nice, recallAs: recallAs, makes: makes, models: models, setKind: setKind, keepKind: keepKind, kindOf: kindOf, missing: missing, menus: menus, kindHtml: kindHtml, mileageHtml: mileageHtml, tile: tile, bindTile: bindTile, forget: forget };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.VehicleUse = api;
})(typeof window === 'object' ? window : globalThis);
