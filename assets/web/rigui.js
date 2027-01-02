/* The forms that fill in rig.js: small shared fields, the size of a large vehicle on its own (car editor), and mileage while
 * towing (trailer page). The trailer page's own height and size fields are in tires.js and use the same pieces.
 * Fields save as you leave them and change in place, so the next box keeps the focus. What the numbers mean and what is
 * assumed: docs/TOWING_MILEAGE.md. No mileage is calculated here. */
(function (root) {
  'use strict';
  function esc(s) { return root.__app.esc(s); }
  function opt(on) { return on ? ' <small class="keep">optional</small>' : ''; }
  function ftIn(id, value, what) {
    var v = value == null ? ['', ''] : [Math.floor(value / 12), value % 12];
    return '<label class="nf"><span>Feet</span><input id="' + id + 'Ft" type="text" inputmode="numeric" maxlength="2" aria-label="' + what + ', feet" value="' + v[0] + '"></label><label class="nf"><span>Inches</span><input id="' + id + 'In" type="text" inputmode="decimal" maxlength="4" aria-label="' + what + ', inches" value="' + v[1] + '"></label>';
  }
  var BASE = 'Front axle to the middle of the rear axles. The door sticker or the maker’s sheet has it.';
  function err(id) { return '<p class="lead small keep tz-err" id="' + id + 'Err" role="alert"></p>'; }
  function num(id, label, note, v, optional, field) { return '<label class="nf wide"><span>' + label + opt(optional) + '</span><input id="' + id + '" type="number" inputmode="decimal" min="' + Math.min(1, root.Rig.LIMITS[field][0]) + '" max="' + root.Rig.LIMITS[field][1] + '" step="any" value="' + (v == null ? '' : v) + '">' + (note ? '<small class="keep">' + note + '</small>' : '') + '</label>' + err(id); }
  function yn(k, label, note, optional) { return '<div class="nf wide tz-yn" role="group" aria-label="' + label + '"><span>' + label + opt(optional) + '</span><div class="seg2">' + [['false', 'No'], ['true', 'Yes']].map(function (o) { return '<button type="button" data-rig-yn="' + k + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div><small class="keep">' + note + '</small></div>'; }
  function load() { return yn('hazmat', 'Hazardous load that needs placards?', 'Some roads and tunnels are closed to it.') + yn('propane', 'Propane on board?', 'Some tunnels limit tank size or don’t allow it.', true); }

  /** Binding for the fields above. edit.bad keeps an entry that wasn't saved, with the reason, through a redraw of the page. */
  function fields(b, edit) {
    var R = root.Rig, $q = function (x) { return b.querySelector('#' + x); }, bad = edit.bad = edit.bad || {};
    var problem = function (id, boxes, text) { $q(id + 'Err').textContent = text; if (text) bad[id] = { text: text, boxes: boxes.map(function (x) { return [x, $q(x).value]; }) }; else delete bad[id]; };
    return {
      problem: problem,
      // two boxes, one height: nothing is saved until both are filled, so "13" on the way to 13 ft 6 in never counts as 13 ft
      typed: function (id, apply) { ['Ft', 'In'].forEach(function (k) { $q(id + k).onchange = function () { var ft = $q(id + 'Ft'), inch = $q(id + 'In'), r = R.parse(ft.value, inch.value), both = [id + 'Ft', id + 'In']; if (r.error) { problem(id, both, r.error + (inch.value.trim() || !ft.value.trim() ? ' Not saved.' : '')); return; } problem(id, both, ''); apply(r.empty ? null : r['in']); if (!r.empty) { ft.value = Math.floor(r['in'] / 12); inch.value = r['in'] % 12; } }; }); },
      number: function (id, field, apply, whole) { $q(id).onchange = function () { var raw = this.value.trim(), v = raw === '' ? null : R.valid(field, whole ? Math.ceil(+raw) : +raw), l = R.LIMITS[field]; if ((raw !== '' || this.validity.badInput) && v == null) { problem(id, [id], 'Enter a number between ' + l[0].toLocaleString('en-US') + ' and ' + l[1].toLocaleString('en-US') + '. Not saved.'); return; } problem(id, [id], ''); if (v != null) this.value = v; apply(v); }; },
      yesNo: function (car, list, changed) { b.querySelectorAll('[data-rig-yn]').forEach(function (x) { x.onclick = function () { var k = x.dataset.rigYn, v = x.dataset.v === 'true'; R.setCombo(car, list, k, R.combo(car, list)[k] === v ? null : v); changed(); }; }); },   // the chosen one again = not answered
      paintYesNo: function (c) { b.querySelectorAll('[data-rig-yn]').forEach(function (x) { var on = c[x.dataset.rigYn] === (x.dataset.v === 'true'); x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); },
      restore: function () { Object.keys(bad).forEach(function (id) { var e = $q(id + 'Err'); if (!e) return; e.textContent = bad[id].text; bad[id].boxes.forEach(function (x) { $q(x[0]).value = x[1]; }); }); }
    };
  }
  /** "3 not entered yet", or the size in one line. Width and propane are optional. */
  function sizeLine(r) {
    var need = r.missing.filter(function (k) { return k !== 'width' && k !== 'propane'; }).length;
    return need ? need + ' not entered yet' : 'Entered: ' + root.Rig.feet(r.heightIn) + ' tall, ' + r.lengthFt + ' ft, ' + r.weightLb.toLocaleString('en-US') + ' lb';
  }

  // ---------- a large vehicle on its own (car editor) ----------
  var LARGE = [['no', 'No'], ['motorhome', 'Motorhome'], ['straight', 'Box truck or other straight truck'], ['semi', 'Semi tractor']], edits = new WeakMap();
  function editOf(c) { var e = edits.get(c); if (!e) edits.set(c, e = {}); return e; }
  /** known: the kind of vehicle is asked elsewhere (vehicleuse.js), so only its size is shown. */
  function vehicleHtml(c, known) {
    var R = root.Rig, big = R.large(c), t = c.tires || {}, x = R.combo(c, []), e = editOf(c);
    var h = '<label class="nf wide"><span>Large vehicle<small class="keep">Pick one to get truck routes and enter its size.</small></span><select id="gLarge">' + LARGE.map(function (o) { return '<option value="' + o[0] + '"' + ((big || 'no') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
    if (known) h = '';
    if (!big) return h;
    return h + '<details class="card g-obs ed-details tz-rig" id="gSize"' + (e.open ? ' open' : '') + '><summary><span>Size without a trailer<small id="gSizeLeft"></small></span></summary>' +
      '<div class="nf wide"><span>Height</span></div><div class="tz-height-row" role="group" aria-label="Height">' + ftIn('gHigh', R.valid('heightIn', t.vehicleHeightIn), 'Height') + '</div>' + err('gHigh') +
      '<p class="lead small keep">From the ground to the highest point, including roof air conditioners, vents and antennas. Measure it: posted bridge heights leave little room.</p>' +
      num('gLong', 'Length (ft)', 'Front bumper to the very back.', R.valid('lengthFt', x.lengthFt), false, 'lengthFt') +
      num('gHeavy', 'Loaded weight (lb)', 'With fuel, people, water and load.', R.valid('weightLb', x.weightLb), false, 'weightLb') +
      load() + num('gWide', 'Widest point (in)', 'Mirrors not included.', R.valid('widthIn', x.widthIn), true, 'widthIn') +
      num('gBase', 'Wheelbase (in)', BASE, R.valid('wheelbaseIn', t.wheelbaseIn), true, 'wheelbaseIn') +
      '<p class="lead small keep">Leave out what you don’t know. With a trailer hooked up, the trailer’s page has the size of both together.</p></details>';
  }
  /** changed() saves; redraw() shows or hides the size section. */
  function bindVehicle(b, c, changed, redraw) {
    var R = root.Rig, sel = b.querySelector('#gLarge'), e = editOf(c);
    if (sel) sel.onchange = function () { var v = this.value; if (v === 'no') { delete c.largeVehicle; if (R.large(c)) c.largeVehicle = 'no'; } else { c.largeVehicle = v; e.open = true; } changed(); redraw(); };   // "no" is only stored against a VIN that says otherwise
    if (!b.querySelector('#gSize')) return;
    var f = fields(b, e), show = function () { b.querySelector('#gSizeLeft').textContent = sizeLine(R.of(c, [])); f.paintYesNo(R.combo(c, [])); }, done = function () { show(); changed(); };
    b.querySelector('#gSize').ontoggle = function () { e.open = this.open; };
    f.typed('gHigh', function (v) { c.tires = c.tires || {}; if (v == null) delete c.tires.vehicleHeightIn; else c.tires.vehicleHeightIn = v; done(); });
    [['gLong', 'lengthFt'], ['gHeavy', 'weightLb', true], ['gWide', 'widthIn', true]].forEach(function (x) { f.number(x[0], x[1], function (v) { R.setCombo(c, [], x[1], v); done(); }, x[2]); });
    f.number('gBase', 'wheelbaseIn', function (v) { c.tires = c.tires || {}; if (v == null) delete c.tires.wheelbaseIn; else c.tires.wheelbaseIn = v; done(); });
    f.yesNo(c, [], done); show(); f.restore();
  }

  // ---------- mileage while towing (trailer page) ----------
  // Side views, front at the left. Plain shapes: what matters is which one is closest to yours.
  var W = function (xs) { return xs.map(function (x) { return '<circle cx="' + x + '" cy="25" r="3"/>'; }).join(''); };
  var SHAPES = [
    ['camper', 'Travel trailer', 'Camper on a ball hitch', '<path d="M3 23H12 M12 23V9Q12 6 17 6H58Q61 6 61 9V23Z M20 11H29V16H20Z"/>' + W([36, 44])],
    ['fifthwheel', 'Fifth wheel', 'Camper over the truck bed', '<path d="M4 15V6Q4 3 8 3H60V23H20V15Z M27 9H36V14H27Z"/>' + W([42, 50])],
    ['cargo', 'Enclosed cargo', 'Box or horse trailer', '<path d="M3 23H14 M14 23V9L18 6H58V23Z"/>' + W([36, 44])],
    ['open', 'Open', 'Utility, car hauler', '<path d="M3 22H60 M14 22V15 M60 22V15 M14 17H60"/>' + W([36, 44])],
    ['boat', 'Boat', 'On its trailer', '<path d="M3 23H58 M8 9H60L57 19H20Q12 17 8 9Z M34 9L38 4H46V9"/>' + W([42, 50])],
    ['van', 'Semi box', 'Dry van or reefer', '<path d="M3 3H61V21H3Z M16 21V26"/>' + W([48, 56])],
    ['flatbed', 'Semi flatbed', 'Also step deck, gooseneck', '<path d="M3 18H61V21H3Z M4 18V12 M16 21V26"/>' + W([48, 56])],
    ['tank', 'Tanker', 'Round tank', '<path d="M8 6H56Q61 6 61 13Q61 20 56 20H8Q3 20 3 13Q3 6 8 6Z M28 6V4H34V6 M16 20V26"/>' + W([48, 56])]
  ];
  var NEED = { weight: 'the total loaded weight', emptyWeight: 'the vehicle’s empty weight', shape: 'the trailer’s shape', height: 'the trailer’s height', width: 'the trailer’s width' };
  function base(car) { var o = +(car.obs && car.obs.hwy), e = +(car.epa && car.epa.hwy); return o > 0 ? o : e > 0 ? e : 0; }
  function towLine(car, list) {
    var f = root.Rig.fuel(car, list), need = f.missing.map(function (k) { return NEED[k]; }).filter(Boolean);
    if (f.hwyMpg != null) return f.hwyMpg + ' mpg' + (f.hwyMph != null ? ' at ' + f.hwyMph + ' mph' : '. Add the speed you got it at.');
    if (!base(car)) return 'Not entered. Gasket can’t estimate it: this vehicle has no EPA rating and no mileage of yours.';
    return need.length ? 'Not entered. To estimate it, Gasket needs ' + (need.length > 1 ? need.slice(0, -1).join(', ') + ' and ' : '') + need[need.length - 1] + '.' : 'Not entered. Gasket will estimate it.';
  }
  function towHtml(car, t, tr, list, edit) {
    var R = root.Rig, x = R.combo(car, list), names = list.map(function (y) { return y.name || 'Trailer'; }).join(' + ');
    var h = '<details class="tz-rig" id="ttTow"' + (edit.towOpen ? ' open' : '') + '><summary><span>Mileage while towing<small id="ttTowLine"></small></span></summary>';
    if (root.Garage.kind(car) !== 'gas') return h + '<p class="lead small keep">Gasket doesn’t work out range with a trailer for electric or hydrogen vehicles yet.</p></details>';
    return h + '<p class="lead small keep">What you really get with ' + esc(names) + ' beats any estimate. All of this is optional.</p>' +
      num('ttMpg', 'Highway mpg while towing', '', R.valid('towMpg', x.towMpg), false, 'towMpg') + '<p class="lead small keep" id="ttMpgNote"></p>' +
      num('ttMph', 'Speed you usually tow at (mph)', 'The speed you got that mileage at.', R.valid('towMph', x.towMph), false, 'towMph') +
      num('ttCity', 'City mpg while towing', '', R.valid('towCityMpg', x.towCityMpg), false, 'towCityMpg') +
      num('ttMpgLb', 'Total weight at the time (lb)', 'Only if it wasn’t the total loaded weight above.', R.valid('weightLb', x.towMpgWeightLb), false, 'weightLb') +
      num('ttEmpty', 'Towing vehicle, empty (lb)', 'No trailer, no load: a scale ticket or the maker’s curb weight. Not the GVWR on the door sticker, that’s the most it may weigh.', R.valid('vehicleEmptyLb', t.vehicleEmptyLb), false, 'vehicleEmptyLb') +
      '<div class="nf wide" role="group" aria-label="Closest trailer shape"><span>Which looks most like ' + esc(tr.name || 'this trailer') + '?</span><div class="tow-shapes">' + SHAPES.map(function (s) { return '<button type="button" data-shape="' + s[0] + '"><svg viewBox="0 0 64 30" aria-hidden="true">' + s[3] + '</svg><b>' + s[1] + '</b><small class="keep">' + s[2] + '</small></button>'; }).join('') + '</div></div></details>';
  }
  function bindTow(b, car, t, tr, list, edit, changed) {
    var R = root.Rig, $q = function (x) { return b.querySelector('#' + x); };
    var show = edit.towShow = function () {
      if (!$q('ttTowLine')) return; if (!$q('ttMpg')) { $q('ttTowLine').textContent = 'Not for electric or hydrogen vehicles yet'; return; }
      $q('ttTowLine').textContent = towLine(car, list); var m = R.fuel(car, list).hwyMpg, e = base(car);
      $q('ttMpgNote').textContent = m != null && e && m > e ? 'That’s more than the ' + Math.round(e * 10) / 10 + ' mpg this vehicle gets on the highway without a trailer. Check it.' : '';
      b.querySelectorAll('[data-shape]').forEach(function (x) { var on = tr.shape === x.dataset.shape; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    };
    $q('ttTow').ontoggle = function () { edit.towOpen = this.open; };
    if ($q('ttMpg')) {
      var f = fields(b, edit), done = function () { show(); changed(); };
      [['ttMpg', 'towMpg', 'towMpg'], ['ttMph', 'towMph', 'towMph'], ['ttCity', 'towCityMpg', 'towCityMpg'], ['ttMpgLb', 'weightLb', 'towMpgWeightLb', true]].forEach(function (x) { f.number(x[0], x[1], function (v) { R.setCombo(car, list, x[2], v); done(); }, x[3]); });
      f.number('ttEmpty', 'vehicleEmptyLb', function (v) { if (v == null) delete t.vehicleEmptyLb; else t.vehicleEmptyLb = v; done(); }, true);
      b.querySelectorAll('[data-shape]').forEach(function (x) { x.onclick = function () { if (tr.shape === x.dataset.shape) delete tr.shape; else tr.shape = x.dataset.shape; done(); }; });
      f.restore();
    }
    show();
  }
  root.RigUI = { BASE: BASE, ftIn: ftIn, num: num, load: load, fields: fields, sizeLine: sizeLine, vehicleHtml: vehicleHtml, bindVehicle: bindVehicle, towHtml: towHtml, bindTow: bindTow, towLine: towLine, SHAPES: SHAPES };
})(window);
