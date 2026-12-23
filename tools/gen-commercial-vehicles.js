/* Builds assets/web/commercial-data.js from NHTSA's standalone vPIC database (docs/VEHICLE_USE.md).
 *
 *   node tools/gen-commercial-vehicles.js <vPICList_lite_YYYY_MM.sql> <folder with the recall files> [report.json]
 *
 * vPIC: the "vPICList_lite" PostgreSQL plain-text backup, https://vpic.nhtsa.dot.gov/downloads/, unzipped.
 * Recalls: FLAT_RCL_PRE_2010.zip and FLAT_RCL_POST_2010.zip, https://static.nhtsa.gov/odi/ffdd/rcl/, unzipped in one folder
 * (fields: RCL.txt beside them). Both are only read as text here, line by line; nothing in them is run.
 *
 * How the database says it: a VIN schema has patterns, each a key over VIN positions 4-8, 10, 11 that gives one attribute
 * (body 5, model 28, fuel 24, weight 25, engine model 18 ...). WMIs (the first VIN characters: maker and vehicle type) use a
 * schema for a range of years. A model is of a kind when one VIN could match its model key and a body key of that kind; its
 * fuels are those whose keys match that same VIN. Position 10 is the model year, so a key that fixes it narrows the years.
 * Some schemas don't state a body, or only "Incomplete" (Freightliner before 2025, Ram since): there a model keeps the kind it has in other years.
 *
 * vPIC knows few motorhomes: most carry the VIN of the chassis maker. The recall files name them, mixed with travel trailers
 * under the same makes and even the same model names, so a model counts as a motorhome in the years its recalls call it one
 * ("... Vista, Adventurer and Forza motorhomes") and none calls it a trailer. Unclear ones are left out and counted. */
'use strict';
const fs = require('fs'), path = require('path'), rl = require('readline');
const file = process.argv[2], recalls = process.argv[3], report = process.argv[4], month = (/(\d{4})_(\d{2})/.exec(file || '') || []).slice(1).join('-');
if (!file || !month || !recalls) { console.error('usage: node tools/gen-commercial-vehicles.js <vPICList_lite_YYYY_MM.sql> <recall folder> [report.json]'); process.exit(1); }
const NEXT = +month.slice(0, 4) + 1, FIRST = 1996;
const WANT = { bodystyle: 1, fueltype: 1, make: 1, model: 1, make_model: 1, pattern: 1, enginemodelpattern: 1, wmi: 1, wmi_make: 1, wmi_vinschema: 1, vinschema: 1, grossvehicleweightrating: 1 }, EL = { 5: 'body', 28: 'model', 24: 'fuel', 25: 'weight', 18: 'engine', 66: 'fuel2' };
// NHTSA vehicle types: 3 truck, 5 bus, 7 multipurpose, 10 incomplete. A pattern of a car or trailer maker's VINs isn't ours.
const KIND = {
  semi: { body: /^Truck-Tractor$/, types: [3, 10] },
  straight: { body: /^(Truck|Incomplete - (Chassis Cab.*|Commercial Chassis|Cutaway|Stripped Chassis|Glider)|Step Van\/Walk-in Van|Fire Apparatus|Street Sweeper|Ambulance)$/, types: [3, 10] },
  light: { body: /^(Pickup|Cargo Van|Van|Step Van\/Walk-in Van|Incomplete - (Chassis Cab.*|Cutaway))$/, types: [3, 10, 7] },
  bus: { body: /^(Bus|Bus - School Bus|Incomplete - (School Bus|Bus|Motor Coach|Transit Bus|Commercial Bus|Shuttle Bus) Chassis)$/, types: [5, 10] },
  motorhome: { body: /^Motorhome$/, types: [3, 5, 7, 10] }   // not the bare chassis: its owner knows the coach's name
};
const YEAR = '123456789ABCDEFGHJKLMNPRSTVWXY';   // position 10: 2001 = 1 ... 2009 = 9, 2010 = A ... and again 30 years later / earlier
function yearChar(y) { return YEAR[(y - 2001 + 60) % 30]; }
const cache = new Map();
function parse(k) {
  let o = cache.get(k); if (o) return o; o = [];
  for (let i = 0; i < k.length; i++) { const c = k[i];
    if (c === '*') o.push(null); else if (c === '#') o.push('0123456789'); else if (c === '[') { const e = k.indexOf(']', i), b = k.slice(i + 1, e); let s = ''; for (let j = 0; j < b.length; j++) if (b[j + 1] === '-' && b[j + 2]) { for (let x = b.charCodeAt(j); x <= b.charCodeAt(j + 2); x++) s += String.fromCharCode(x); j += 2; } else s += b[j]; o.push(s); i = e; }
    else if (c !== '|') o.push(c); }   // '|' is always after the fifth position
  while (o.length && o[o.length - 1] == null) o.pop();
  cache.set(k, o); return o;
}
/** Both keys on one VIN: the characters left at each position, or null. */
function both(a, b) { const o = [], n = Math.max(a.length, b.length); for (let i = 0; i < n; i++) { const x = a[i], y = b[i]; if (x == null || y == null) { o.push(x == null ? y == null ? null : y : x); continue; } let s = ''; for (const c of x) if (y.includes(c)) s += c; if (!s) return null; o.push(s); } return o; }

(async () => {
  const T = {}; Object.keys(WANT).forEach(t => T[t] = []);
  let cur = null;
  for await (const l of rl.createInterface({ input: fs.createReadStream(file, 'utf8') })) {
    if (cur === null) { const m = /^COPY vpic\.(\w+) \(/.exec(l); if (m) cur = WANT[m[1]] ? m[1] : ''; continue; }
    if (l === '\\.') { cur = null; continue; } if (!cur) continue;
    const r = l.split('\t'); if (cur === 'pattern' && !EL[r[3]]) continue; T[cur].push(r);
  }
  const names = t => new Map(T[t].map(r => [r[0], r[1].trim()])), body = names('bodystyle'), fuel = names('fueltype'), make = names('make'), model = names('model'), schema = names('vinschema');
  const heavy = new Map(T.grossvehicleweightrating.map(r => [r[0], +r[3]])), upTo = new Map(T.grossvehicleweightrating.map(r => [r[0], Math.max(+r[3], +r[4])]));
  const group = (rows, k, v) => { const m = new Map(); rows.forEach(r => (m.get(r[k]) || m.set(r[k], []).get(r[k])).push(v == null ? r : r[v])); return m; };
  const owners = group(T.make_model, 2, 1), wmiMakes = group(T.wmi_make, 0, 1), uses = group(T.wmi_vinschema, 2), wmi = new Map(T.wmi.map(r => [r[0], r]));
  const engineFuel = new Map(); T.enginemodelpattern.forEach(r => { if (r[2] === '24') (engineFuel.get(r[1]) || engineFuel.set(r[1], new Set()).get(r[1])).add(r[3]); });
  const quiet = new Map(), schemas = group(T.pattern, 1), out = {}, why = {}; Object.keys(KIND).forEach(k => { out[k] = new Map(); });
  const fuelsOf = (by, vin) => { const f = new Set(); by.fuel.forEach(x => { if (both(vin, x[0])) f.add(fuel.get(x[1])); }); if (!f.size) by.engine.forEach(x => { if (both(vin, x[0])) (engineFuel.get(x[1]) || []).forEach(z => f.add(fuel.get(z))); }); return f; };
  for (const [sid, ps] of schemas) {
    const by = { body: [], model: [], fuel: [], weight: [], engine: [], fuel2: [] }; ps.forEach(p => by[EL[p[3]]].push([parse(p[2]), p[4]]));
    if (!by.model.length) continue;
    const spans = (uses.get(sid) || []).map(u => ({ w: wmi.get(u[1]), from: Math.max(FIRST, +u[3]), to: u[4] === '\\N' ? NEXT : Math.min(NEXT, +u[4]), makes: wmiMakes.get(u[1]) || [] })).filter(s => s.w && s.from <= s.to); if (!spans.length) continue;
    // how much the bodies say: a lone character ("3 = Truck") leaves every other VIN of the schema without one
    const told = by.body.reduce((n, b) => n + Math.max(...b[0].map(x => x == null ? 1 : x.length), 1), 0), silent = told <= 1 && !by.body.some(b => !b[0].length);
    const vague = by.body.filter(b => /^Incomplete$/i.test(body.get(b[1]) || ''));   // Ram's chassis cabs since 2025: just "Incomplete"
    for (const [mk, mid] of by.model) if (silent || vague.some(b => both(mk, b[0]))) for (const s of spans) for (const o of owners.get(mid) || []) if (s.makes.includes(o)) { const id = make.get(o) + '|' + model.get(mid), e = quiet.get(id) || quiet.set(id, []).get(id); e.push({ s, vin: mk, by, sid }); }
    for (const k in KIND) {
      const K = KIND[k], bs = by.body.filter(b => K.body.test(body.get(b[1]) || '')); if (!bs.length) continue;
      const mine = spans.filter(s => K.types.includes(+s.w[4])); if (!mine.length) continue;
      for (const [mk, mid] of by.model) for (const [bk, bid] of bs) {
        const vin = both(mk, bk); if (!vin) continue;
        const w = by.weight.filter(x => both(vin, x[0])).map(x => heavy.get(x[1])); if (k === 'light' && by.weight.length && !by.weight.some(x => both(vin, x[0]) && upTo.get(x[1]) >= 8501)) continue;
        const f = fuelsOf(by, vin);
        for (const s of mine) for (const o of owners.get(mid) || []) { if (!s.makes.includes(o)) continue;
          const mn = make.get(o), key = model.get(mid), M = out[k].get(mn) || out[k].set(mn, new Map()).get(mn), e = M.get(key) || M.set(key, { y: new Set(), f: new Set(), none: false, s: new Set(), w: [99999999, 0] }).get(key);
          for (let y = s.from; y <= s.to; y++) if (vin[5] == null || vin[5].includes(yearChar(y))) e.y.add(y);
          f.size ? f.forEach(x => e.f.add(x)) : e.none = true; w.forEach(x => { e.w[0] = Math.min(e.w[0], x); e.w[1] = Math.max(e.w[1], x); }); e.s.add(schema.get(sid)); }
      }
    }
  }
  // years whose schema says nothing about the body: the model keeps the kinds it has elsewhere
  for (const k in out) for (const [mn, M] of out[k]) for (const [name, e] of M) for (const q of quiet.get(mn + '|' + name) || []) {
    if (!KIND[k].types.includes(+q.s.w[4])) continue;
    for (let y = q.s.from; y <= q.s.to; y++) if (q.vin[5] == null || q.vin[5].includes(yearChar(y))) e.y.add(y);
    const f = fuelsOf(q.by, q.vin); f.size ? f.forEach(x => e.f.add(x)) : e.none = true;
  }

  const lone = [...quiet.keys()].filter(id => { const i = id.indexOf('|'); return !Object.values(out).some(m => m.get(id.slice(0, i)) && m.get(id.slice(0, i)).has(id.slice(i + 1))); });   // no kind known: left out

  // ---------- recalls: motorhomes, and buses vPIC names differently or not at all ----------
  const MH = /motor ?homes?\b/i, TR = /\b(travel|camping|tent|recreational|utility|cargo|horse|folding|camper|pop-?up) ?trailers?\b|\btrailers?\b|fifth[- ]wheels?|5th wheels?|towables?|toy haulers?|truck campers?/i, BUS = /\b(bus|buses)\b/i, COACH = /\bmotor ?coach(es)?\b/i;   // a "motor coach" is a bus or a motorhome: it depends on the maker
  const TYPE = new RegExp('(' + MH.source + ')|(' + TR.source + ')|' + BUS.source + '|' + COACH.source, 'gi'), votes = new Map(), named = new Map(); let rows = 0, last = '';
  for (const n of fs.readdirSync(recalls).filter(x => /^FLAT_RCL.*\.txt$/i.test(x))) for await (const l of rl.createInterface({ input: fs.createReadStream(path.join(recalls, n), 'latin1') })) {
    const r = l.split('\t'), y = +r[4]; if (r[10] !== 'V' || !(y >= FIRST && y <= NEXT)) continue; rows++; if (r[15] > last) last = r[15]; named.set(r[2].trim(), (named.get(r[2].trim()) || 0) + 1);
    // makers whose names hold one of the words, and a sentence every RV maker's fire extinguisher recall has
    const text = (r[19] || '').replace(/affected trailer models|thor motor coach|motor coach industries|american coach|forest river bus|starcraft bus|glaval bus|ic bus|allegro bus|blue bird bus|trailer tow\w*|trailer hitch\w*|trailer brake\w*/gi, m => m.replace(/\w/g, 'x')), name = r[3].trim();
    if (!name || !TYPE.test(text)) { TYPE.lastIndex = 0; continue; } TYPE.lastIndex = 0;
    let t = null; const at = text.toUpperCase().indexOf(name.toUpperCase());
    const type = m => MH.test(m[0]) ? 'mh' : BUS.test(m[0]) ? 'bus' : COACH.test(m[0]) ? 'coach' : 'tr';
    if (at >= 0) { TYPE.lastIndex = at + name.length; const m = TYPE.exec(text); if (m && !/\.\s/.test(text.slice(at, m.index))) { t = type(m);   // the first kind named after it, in that sentence
        const e = m.index + m[0].length; TYPE.lastIndex = e; const x = TYPE.exec(text); if (x && x.index - e < 30 && type(x) !== t && !/[.0-9]/.test(text.slice(e, x.index))) t = 'mixed'; } }   // "motorhomes, fifth wheels and travel trailers" says nothing about one of them
    TYPE.lastIndex = 0;
    if (!t) { const all = new Set(); let m; while ((m = TYPE.exec(text))) all.add(type(m)); if (all.size === 1) t = [...all][0]; }                 // or the only kind in the whole text
    TYPE.lastIndex = 0; if (!t || t === 'mixed') continue;
    const id = r[2].trim() + '|' + name, e = votes.get(id) || votes.set(id, new Map()).get(id), v = e.get(y) || e.set(y, { mh: new Set(), tr: new Set(), bus: new Set(), coach: new Set() }).get(y); v[t].add(r[1]);
  }
  const ODD = /trailer|redundant|rental|multiple|various|^\W|^(motor ?home|motorhomes?|motor coach|bus|school bus|buses|class [abc])$/i, rcl = { motorhome: new Map(), bus: new Map() }, unclear = [];
  const homes = new Set(); for (const [id, ys] of votes) for (const c of ys.values()) if (c.mh.size) homes.add(id.split('|')[0]);
  // what vPIC lists as a trailer of the same maker, and car makers' cars (a recall can cover the limousine or van built on one)
  const flat = x => x.toUpperCase().replace(/\W/g, ''), trailers = new Set();
  for (const [sid, ps] of schemas) for (const u of uses.get(sid) || []) { const w = wmi.get(u[1]); if (!w || w[4] !== '6') continue; const ms = wmiMakes.get(u[1]) || []; for (const p of ps) if (p[3] === '28') for (const o of owners.get(p[4]) || []) if (ms.includes(o)) trailers.add(flat(make.get(o)).slice(0, 8) + '|' + flat(model.get(p[4]))); }
  const CAMPERS = /^(host campers|northland)$/i /* truck campers */, CARS = /^(acura|audi|bmw|buick|cadillac|chrysler|honda|hyundai|infiniti|jeep|kia|lexus|lincoln|mazda|mercury|nissan|oldsmobile|plymouth|pontiac|saturn|subaru|toyota|volkswagen)$/i, CAR = /^(crown victoria|e-?(150|250)|heavy duty|f super duty)$/i; let trailerNames = 0;
  const isTrailer = id => { const v = votes.get(id); if (!v) return false; const n = k => new Set([].concat(...[...v.values()].map(c => [...c[k]]))).size; return n('tr') > 0 && n('tr') >= n('mh') + n('bus'); };
  for (const [id, years] of votes) {
    const [mk, name] = id.split('|'); if (ODD.test(name) || CAMPERS.test(mk) || CARS.test(mk) || CAR.test(name)) continue;
    for (const c of years.values()) if (!homes.has(mk)) c.coach.forEach(x => c.bus.add(x));
    const total = k => new Set([].concat(...[...years.values()].map(c => [...c[k]]))).size, tr = total('tr'), listed = trailers.has(flat(mk).slice(0, 8) + '|' + flat(name));
    const own = total('mh') + total('bus'), within = own < 3 && name.split(/\s+/).some((w, i, a) => i < a.length && [mk + '|' + a.slice(0, i + 1).join(' '), mk + '|' + w].some(o => o !== id && isTrailer(o)));   // "Homestead FW" beside a trailer called Homestead
    if (tr >= own || tr && listed && own < 3 || /\b(FW|fifth wheel|5th wheel|toy hauler)\b/i.test(name) || within) { if (own) trailerNames++; continue; }
    for (const [k, v] of [['motorhome', 'mh'], ['bus', 'bus']]) {
      const yes = [], no = []; for (const [y, c] of years) { const other = ['mh', 'tr', 'bus'].filter(x => x !== v).reduce((n, x) => n + c[x].size, 0); if (c[v].size && c[v].size >= 4 * other) yes.push(y); else if (other) { no.push(y); if (c[v].size) unclear.push(k + ' ' + id + ' ' + y); } }
      if (!yes.length) continue;
      // a year without a recall between two years with one, and nothing against it
      const all = new Set(yes); yes.sort((a, b) => a - b); for (let i = 1; i < yes.length; i++) { let ok = true; for (let y = yes[i - 1] + 1; y < yes[i]; y++) if (no.includes(y)) ok = false; if (ok) for (let y = yes[i - 1] + 1; y < yes[i]; y++) all.add(y); }
      (rcl[k].get(mk) || rcl[k].set(mk, new Map()).get(mk)).set(name, { y: all, f: new Set(), none: true, w: [0, 0], s: new Set(['recall']), n: 1, r: true });
    }
  }
  const clean = x => x.replace(/, (inc|llc)\.?$/i, '').replace(/ (inc|llc)\.?$/i, '');
  // the same maker under two names
  const plain = x => x.toUpperCase().replace(/[.,]|\b(INC|LLC|CORPORATION|CORP|MOTORHOMES?|RV|BUSES|BUILT|BUS)\b/g, '').replace(/\s+/g, ' ').trim(), WORD = /^(ALL|AIR|AND|BAY|BED|BIG|BOY|BUS|CAL|CAR|DOG|EAST|GAS|LA|LOW|MAX|MID|NEW|OF|OLD|ONE|PRO|RED|SAN|SEA|SEE|SKY|SUN|THE|TO|TOP|TOY|VAN|WAY)$/, nice = x => x === x.toUpperCase() && x.length > 3 ? x.replace(/[A-Z]+('S\b)?/g, w => w.length > 3 || WORD.test(w) ? w[0] + w.slice(1).toLowerCase() : w) : x;
  const asked = {};   // NHTSA's recall name of a make vPIC writes differently
  for (const k in rcl) { const taken = new Set(), exact = mk => [...out[k].keys()].find(x => x.toUpperCase() === mk.toUpperCase());
  for (const [mk, M] of [...rcl[k]].sort((a, b) => !exact(a[0]) - !exact(b[0]))) { const hit = exact(mk) || [...out[k].keys()].find(x => plain(x) === plain(mk) && !taken.has(x)), to = hit || nice(mk); taken.add(to); const shown = clean(nice(to)); if (shown.toUpperCase() !== mk.toUpperCase()) asked[k + '|' + shown] = mk; const D = out[k].get(to) || out[k].set(to, new Map()).get(to), have = new Map([...D.keys()].map(x => [x.toUpperCase().replace(/\W/g, ''), x])); for (const [n, e] of M) { const same = have.get(n.toUpperCase().replace(/\W/g, '')); if (same) { e.y.forEach(y => D.get(same).y.add(y)); D.get(same).r = true; } else D.set(nice(n), e); } } }

  // ---------- leave out what isn't a commercial vehicle or isn't a name ----------
  // Consumer: car makers, and models the EPA rates. Light: makers of road pickups and vans (vPIC also has fire engines and imports there).
  const MAKERS = /^(acura|buick|cadillac|chrysler|consulier|fiat|gm|honda|hummer|hyundai|ineos|infiniti|jeep|lancia|lincoln|mahindra|mazda|mercury|mini big trucks|mitsubishi|oldsmobile|plymouth|pontiac|saab|slate|subaru|suzuki|telo|toyota|volkswagen|zzknown)$/i,
    LIGHT = /^(bollinger motors|brightdrop|cenntro|chevrolet|dodge|envirotech.*|ford|freightliner|gmc|greenpower|harbinger|mercedes-benz|mullen automotive|nissan|ram|rivian|sprinter .*|tesla|workhorse)$/i, HEAVY = /^(c[4-9]|c\/k pickup|mt ?\d.*|xcs.*|e-550|3 ton|w\d+.*|electric drive chassis)$/i,
    RATED = /^(1500|aerostar|altima|astro.*|avalanche|blazer|bronco.*|canyon|caravan.*|city express|colorado|dakota|durango|expedition.*|explorer.*|f-?150|e-?150|frontier|grand caravan|hhr|hombre|hummer.*|lumina apv|i-\d+|maverick|metris|nv ?200|pickup|promaster city|quest|r1[ts]|rally|ranger|s-?10( .*)?|s-?15|safari|sierra (ev|limited)|silverado (ev|ltd)|sonoma|ssr|suburban|tahoe|titan|transit connect|uplander|vandura|venture|windstar|yukon.*)$/i, NOT = /^(incomplete( vehicle)?|chassis only|streetcar|other.*|unknown.*|.*trailer.*)$/i, MOTOR = /motor ?home|\/rv$/i, CLASS = /^(class [abc]\b.*|200|r00|commercial.*|shell|\d+ commercial shell)$/i;
  const LETTER = { Gasoline: 'G', Diesel: 'D', Electric: 'E', 'Compressed Natural Gas (CNG)': 'C', 'Liquefied Natural Gas (LNG)': 'L', 'Natural Gas': 'C', 'Liquefied Petroleum Gas (propane or LPG)': 'P', 'Compressed Hydrogen/Hydrogen': 'H', 'Fuel Cell': 'H', 'Flexible Fuel Vehicle (FFV)': 'F', 'Ethanol (E85)': 'F' };
  const span = ys => { ys = [...ys].sort((a, b) => a - b); const o = []; ys.forEach(y => { const l = o[o.length - 1]; if (l && l[1] === y - 1) l[1] = y; else o.push([y, y]); }); return o.map(x => x[0] === x[1] ? String(x[0]).slice(2) : String(x[0]).slice(2) + '-' + String(x[1]).slice(2)).join(','); };
  const data = {}, count = {};
  for (const k in out) {
    const lines = []; let n = 0;
    for (const [mn, M] of [...out[k]].sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }))) {
      if (k !== 'motorhome' && MAKERS.test(mn) || k === 'light' && !LIGHT.test(mn)) continue;
      const ms = [...M].filter(([name, e]) => !(k === 'light' && HEAVY.test(name)) && e.y.size && !NOT.test(name) && !RATED.test(name) && (k === 'motorhome' ? !CLASS.test(name) : !MOTOR.test(name)) && !(k === 'light' && e.w[0] >= 14001 && e.w[1]))
        .map(([name, e]) => name.replace(/[|~;]/g, ' ').trim() + '~' + span(e.y) + '~' + [...new Set([...e.f].map(x => LETTER[x] || '?'))].sort().join('') + (e.none || !e.f.size ? '?' : '') + (e.r ? '~r' : '')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
      if (ms.length) { lines.push(clean(nice(mn)) + '|' + ms.join(';')); n += ms.length; }
    }
    data[k] = lines.join('\n'); count[k] = [lines.length, n];
  }
  // the makes whose recalls are under another name ("Volvo Truck": VOLVO)
  const bare = x => plain(x.replace(/\b(trucks?|motors|corporation|manufacturing.*|limited)\b/gi, '')), byBare = new Map(); [...named].sort((a, b) => a[1] - b[1]).forEach(([n]) => byBare.set(bare(n), n));
  for (const k in data) for (const l of data[k].split('\n')) { const n = l.slice(0, l.indexOf('|')), id = k + '|' + n; if (!asked[id] && !named.has(n.toUpperCase()) && byBare.has(bare(n))) asked[id] = byBare.get(bare(n)); }
  const target = process.env.OUT || path.join(__dirname, '../assets/web/commercial-data.js'), body0 = '/* Made by tools/gen-commercial-vehicles.js from NHTSA data: vPIC ' + month + ', recalls to ' + last + '. Don\'t edit. */\n(function(r){var d=' + JSON.stringify({ vpic: month, recalls: last, through: NEXT, recallMakes: asked, kinds: data }) + ';if(typeof module===\'object\'&&module.exports)module.exports=d;else r.CommercialData=d;})(typeof window===\'object\'?window:globalThis);\n';
  fs.writeFileSync(target, body0); console.log('makes, models', count, 'recall rows', rows, 'to', last, 'unclear years left out', unclear.length, 'names that are trailers', trailerNames, 'models without a body', lone.length, Math.round(body0.length / 1024) + ' KB');
  if (report) fs.writeFileSync(report, JSON.stringify({ unclear, lone, kinds: Object.fromEntries(Object.entries(out).map(([k, m]) => [k, Object.fromEntries([...m].map(([a, b]) => [a, Object.fromEntries([...b].map(([c, e]) => [c, { y: [...e.y].sort(), f: [...e.f], none: e.none, w: e.w, s: [...e.s].slice(0, 4) }]))]))])) }));
})();
