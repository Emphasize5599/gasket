// The DEF settings card (assets/web/defcar.js): only for diesels, nothing filled in, saved without disturbing a finished plan.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const Def = require('../assets/web/def.js'), events = [], cars = [{ id: 'd1', power: 'diesel', year: '2024' }, { id: 'g1', power: 'gas', year: '2024' }];
let saves = 0, onChange;
const w = { Def, Date, document: { addEventListener: (n, f) => { assert.equal(n, 'change'); onChange = f; } }, dispatchEvent: (e) => events.push(e.type),
  CustomEvent: function (type, o) { this.type = type; this.detail = o.detail; }, __app: { S: { cars }, save: () => saves++, esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), qBtn: (t) => '<button class="qi">' + t + '</button>' } };
w.window = w; vm.runInNewContext(fs.readFileSync('assets/web/defcar.js', 'utf8'), w);
const d = cars[0], note = { hidden: true }, box = { dataset: { defCar: 'd1' }, innerHTML: '', querySelector: () => note };
const set = (k, value) => { const el = { dataset: { def: k }, value, closest: () => box }; onChange({ target: el }); return el; };

assert.equal(w.DefCar.html(cars[1]), '', 'not for a gas car');
assert.equal(w.DefCar.html({ id: 'x', power: 'diesel', year: '2006' }), '', 'not for a diesel from before DEF');
assert.match(w.DefCar.html({ id: 'x', power: 'diesel' }), /Does it use DEF/, 'a diesel with no year is asked');
assert.doesNotMatch(w.DefCar.html(d), /usePct|tankGal/, 'only the question until it is answered yes');
assert.equal(d.def, undefined, 'showing it stores nothing');

set('uses', 'yes'); assert.equal(d.def.uses, true);
assert.match(box.innerHTML, /data-def="usePct" value=""/); assert.match(box.innerHTML, /data-def="tankGal" value=""/); assert.match(box.innerHTML, /data-def="levelPct" value=""/);
assert.match(box.innerHTML, /2 to 3 gallons/, 'the typical range is a hint'); assert.match(box.innerHTML, /placeholder="10"/);
set('usePct', '2.5'); set('tankGal', '5.3'); assert.equal(note.hidden, false); set('levelPct', '60'); assert.equal(note.hidden, true);
assert.equal(d.def.usePct, 2.5); assert.ok(d.def.levelAt > 0, 'when the level was entered');
assert.equal(set('usePct', '90').value, 2.5, 'out of range goes back to what was there'); assert.equal(d.def.usePct, 2.5);
set('levelPct', '0'); assert.equal(d.def.levelPct, 0, 'empty tank is kept');
set('levelPct', ''); assert.ok(!('levelPct' in d.def) && !('levelAt' in d.def));
set('useMode', 'mpg'); assert.match(box.innerHTML, /data-def="useMpg" value=""/); assert.equal(d.def.usePct, 2.5, 'the other way of entering it is kept');
set('uses', ''); assert.ok(!('uses' in d.def)); set('uses', 'no'); assert.equal(d.def.uses, false); assert.doesNotMatch(box.innerHTML, /tankGal/);
assert.doesNotMatch(fs.readFileSync('assets/web/defcar.js', 'utf8'), /price|cost/i, 'no prices are read, so the card promises none (docs/DEF.md)');
assert.ok(saves > 5); assert.ok(events.length > 5 && events.every((t) => t === 'defchange'), 'never garagechange: a finished plan stays');
onChange({ target: { dataset: {} } });   // anything else on the page is left alone
console.log('defcar: ok');
