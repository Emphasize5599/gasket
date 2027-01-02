// Makes assets/web/lowbridges-data.js from the National Bridge Inventory (US public domain), the DOT-hosted copy. Two lists:
//   text    bridges whose listed clearance over the road BENEATH is under 4.6 m (15 ft 1 in)
//   across  bridges with less than 4.6 m above their OWN deck: through trusses, covered bridges (docs/LOW_FRAMING.md)
// Run: node tools/gen-low-bridges.js [cacheFile]
// Fields: 54A = H (highway beneath), 54B = clearance in meters, 6A = what is beneath, 7 = what is on top, 49 = length,
// 53 = lowest point above the deck, shoulders included, 10 = the same for the best 10 ft of lane, 43B = kind of bridge.
const fs = require('fs'), path = require('path');
const URL0 = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0';
const F = 'OBJECTID,STATE_CODE_001,STRUCTURE_NUMBER_008,FEATURES_DESC_006A,FACILITY_CARRIED_007,VERT_CLR_UND_054B,LATDD,LONGDD,STRUCTURE_LEN_MT_049';
const F2 = 'OBJECTID,STATE_CODE_001,STRUCTURE_NUMBER_008,FEATURES_DESC_006A,FACILITY_CARRIED_007,VERT_CLR_OVER_MT_053,MIN_VERT_CLR_010,STRUCTURE_TYPE_043B,LATDD,LONGDD,STRUCTURE_LEN_MT_049';
/** These servers refuse a good question now and then: asked up to five times. */
async function get(u, q) { for (let i = 0; ; i++) try { const r = await fetch(u + '?' + new URLSearchParams({ f: 'json', ...q }), { signal: AbortSignal.timeout(90000) }), j = await r.json(); if (j.error) throw Error(JSON.stringify(j.error)); return j; } catch (e) { if (i > 3) throw e; await new Promise(r => setTimeout(r, 5000 * (i + 1))); } }
async function all(where, outFields) {
  const rows = [];
  for (let at = 0; ; at += 2000) { const j = await get(URL0 + '/query', { where, outFields, returnGeometry: 'false', orderByFields: 'OBJECTID', resultOffset: at, resultRecordCount: 2000 }); rows.push(...j.features.map(f => f.attributes)); if (j.features.length < 2000) return rows; }
}
const clean = s => String(s || '').replace(/[|~\\'"\s]+/g, ' ').trim().slice(0, 30), cm = m => Math.floor(m * 100 + 1e-6), len = r => Math.round(Math.min(999, r.STRUCTURE_LEN_MT_049 || 0));
/** What is beneath, from field 6A. Vermont, Ohio and others write "ROAD ON TOP OVER ROAD BENEATH" there, some with what is above that too ("RAMP F OVER 670W/UNDER 7"). */
function beneath(s) { const t = String(s || '').trim(), m = /^(?:.*?[^-A-Z0-9])?OV(?:E)?R(?![A-Z0-9])[\s.:-]*(.*)$/i.exec(t); return m && m[1].replace(/[\s\/]+UNDE?R(?![A-Z]).*$/i, '').trim() || t; }
const placed = r => r.LATDD > 13 && r.LATDD < 72 && r.LONGDD < -60 && r.LONGDD > -180, byPlace = (a, b) => a.la - b.la || a.ln - b.ln, spot = r => ({ la: Math.round(r.LATDD * 1e5), ln: Math.round(r.LONGDD * 1e5) });
const pack = (list, rest) => { let la = 0; return list.map(b => { const s = [(b.la - la).toString(36), b.ln.toString(36)].concat(rest(b)).join('|'); la = b.la; return s; }).join('~'); };

/** Kinds of bridge (43B) that can have framing over the deck: through truss, through arch, suspension, stayed, movable. */
const FRAMED = [10, 12, 13, 14, 15, 16, 17], CULVERT = 19, LEAST_M = 1.5;
/**
 * One row's own framing. -> {drop: why} or {cm, lane, doubt, other}.
 * lane: clearance in the best lane when that is more than the lowest point; doubt: only ever "look at this", never a fact.
 * other: not a kind with framing over the road, so what is low is probably something else above it, and the best lane counts.
 */
function framing(r) {
  const low = r.VERT_CLR_OVER_MT_053, best = r.MIN_VERT_CLR_010, kind = +r.STRUCTURE_TYPE_043B, known = best > 0 && best < 30;      // 30 m or more (99.99) means no limit
  if (!(low > 0) || low >= 4.6) return { drop: 'no height, or 15 ft 1 in and more' };
  if (!placed(r)) return { drop: 'no usable position' };
  if (low < LEAST_M) return { drop: 'under 1.5 m' };
  if (kind === CULVERT) return { drop: 'a culvert has nothing above the road' };
  const lane = known && cm(best) > cm(low) ? cm(best) : null, own = FRAMED.includes(kind);
  return { cm: cm(low), lane, doubt: !known && !own, other: !!lane && !own };
}

/**
 * Newer official numbers (bridge-updates.json, docs/BRIDGE_UPDATES.md) put into the federal rows. way: 'u' beneath, 'a' above its own deck.
 * An entry whose bridge no longer has the number it was made for changes nothing.
 */
function update(rows, way, heights) {
  const K = way === 'u' ? 'VERT_CLR_UND_054B' : 'VERT_CLR_OVER_MT_053', key = (s, n) => +s + '|' + String(n).trim(), by = new Map(rows.map(r => [key(r.STATE_CODE_001, r.STRUCTURE_NUMBER_008), r])), n = { changed: 0, added: 0, off: 0 };
  heights.filter(h => h[1] === way).forEach(([, , st, no, was, now, lane, , lat, lng, len, under, over, kind]) => {
    const r = by.get(key(st, no));
    if (lat == null) { if (!r || cm(r[K]) !== was) { n.off++; return; } r[K] = now / 100; if (lane) r.MIN_VERT_CLR_010 = lane / 100; n.changed++; return; }
    if (r) { n.off++; return; } n.added++;
    rows.push({ STATE_CODE_001: st, STRUCTURE_NUMBER_008: no, [K]: now / 100, MIN_VERT_CLR_010: lane ? lane / 100 : null, STRUCTURE_TYPE_043B: kind, LATDD: lat, LONGDD: lng, STRUCTURE_LEN_MT_049: len, FEATURES_DESC_006A: under, FACILITY_CARRIED_007: over });
  });
  return n;
}

/** No interstate has a bridge under 10 ft over it: a typing mistake that would close the road (I-35 in Austin is listed at 1 ft). SR 400 and US 190 are freeways by another name. */
function mistake(r) { return r.VERT_CLR_UND_054B < 3 && /\b(I|IH|IS|INTERSTATE)[ -]*\d+|\bSR ?400\b|\bUS HWY 190\b/i.test(clean(beneath(r.FEATURES_DESC_006A))); }

/** Hand-checked roads (bridge-roads.json) put into the rows: many list one height for all the roads beneath. An entry whose bridge has another height by now changes nothing. */
function assign(rows, roads) {
  const key = (s, n) => +s + '|' + String(n).trim(), by = new Map(roads.map(x => [key(x.state, x.id), x])), out = [], used = new Set();
  rows.forEach(r => {
    const x = by.get(key(r.STATE_CODE_001, r.STRUCTURE_NUMBER_008)); if (!x || cm(r.VERT_CLR_UND_054B) !== x.was) { out.push(r); return; } used.add(x); if (x.drop) return;
    out.push({ ...r, FEATURES_DESC_006A: x.under, clear: x.clear, VERT_CLR_UND_054B: (x.cm || x.was) / 100 }); (x.also || []).forEach(([u, h]) => out.push({ ...r, FEATURES_DESC_006A: u, VERT_CLR_UND_054B: h / 100 }));
  });
  roads.filter(x => x.add).forEach(x => { used.add(x); out.push({ STATE_CODE_001: x.state, STRUCTURE_NUMBER_008: x.id, FEATURES_DESC_006A: x.under, FACILITY_CARRIED_007: x.add.over, VERT_CLR_UND_054B: x.cm / 100, LATDD: x.add.lat, LONGDD: x.add.lng, STRUCTURE_LEN_MT_049: x.add.len }); });      // a low place no list has
  return { rows: out, used: used.size, off: roads.filter(x => !used.has(x)).map(x => x.state + ' ' + x.id) };
}

async function main() {
  const cache = process.argv[2]; let rows, date, own;
  if (cache && fs.existsSync(cache)) ({ rows, date, own } = JSON.parse(fs.readFileSync(cache, 'utf8')));
  if (!rows || !own || !rows[0].STRUCTURE_NUMBER_008) {
    date = new Date((await get(URL0, {})).editingInfo.dataLastEditDate).toISOString().slice(0, 10);
    rows = await all("VERT_CLR_UND_REF_054A='H' AND VERT_CLR_UND_054B>0 AND VERT_CLR_UND_054B<4.6", F); own = await all('VERT_CLR_OVER_MT_053>0 AND VERT_CLR_OVER_MT_053<4.6', F2);
    if (cache) fs.writeFileSync(cache, JSON.stringify({ rows, date, own }));
  }
  const U = require('./bridge-updates.json'); console.log('newer numbers beneath', update(rows, 'u', U.heights), 'above the deck', update(own, 'a', U.heights)); const A = assign(rows, require('./bridge-roads.json').roads); console.log('roads settled by hand', A.used, 'not used any more:', A.off.join(', ') || 'none'); rows = A.rows.filter(r => cm(r.VERT_CLR_UND_054B) < 460);
  const wrong = rows.filter(mistake); console.log('left out, impossible on a freeway:', wrong.map(r => clean(r.FEATURES_DESC_006A) + ' ' + cm(r.VERT_CLR_UND_054B) + ' cm').join('; ')); rows = rows.filter(r => !mistake(r));
  const list = rows.filter(placed).map(r => ({ ...spot(r), cm: cm(r.VERT_CLR_UND_054B), len: len(r), u: clean(beneath(r.FEATURES_DESC_006A)), o: clean(r.FACILITY_CARRIED_007), clear: (r.clear || '').replace(/\|/g, ';') })).sort(byPlace), text = pack(list, b => [b.cm, b.len, b.u, b.o].concat(b.clear || []));
  const drops = {}, over = []; own.forEach(r => { const f = framing(r); if (f.drop) drops[f.drop] = (drops[f.drop] || 0) + 1; else over.push({ ...spot(r), ...f, len: len(r), u: clean(beneath(r.FEATURES_DESC_006A)), o: clean(r.FACILITY_CARRIED_007) }); }); over.sort(byPlace);
  const across = pack(over, b => [b.cm, b.lane || '', b.len, b.doubt ? '?' : b.other ? '-' : '', b.u, b.o]), GM = require('./gen-bridge-map.js');
  fs.writeFileSync(path.join(__dirname, '../assets/web/lowbridges-data.js'), "/* Made by tools/gen-low-bridges.js. US National Bridge Inventory (public domain), copy last edited " + date + ", with newer heights from tools/bridge-updates.json: " + list.length + " bridges\n * listed under 4.6 m over a road. Each: latitude step, longitude (1e-5 degrees, base 36), cm, length m, beneath, on top, and sometimes\n * roads there that have more room.\n * across: " + over.length + " bridges with less than 4.6 m above their own deck. Each: latitude step, longitude, cm at the lowest point, cm in the best\n * lane when more, length m, ? when doubtful or - when\n * what is low is probably not its own framing, beneath, on top. */\n(function(r){var d={date:'" + date + "',updated:'" + U.sources.N.date + "',maxCm:460,count:" + list.length + ",text:'" + text + "',\nacrossCount:" + over.length + ",across:'" + across + "',\n/* where they are on the map (docs/BRIDGE_MAP.md); © OpenStreetMap contributors, Open Database License 1.0; the rest isn’t from it */\nacrossMap:" + JSON.stringify(GM.overlay(GM.rows(across, 6, 7))) + ",\n/* underMap: the road beneath, where the map (© OpenStreetMap contributors, ODbL) has it: docs/UNDER_MAP.md */\nunderMap:" + JSON.stringify(require('./gen-under-map.js').overlay({ text })) + "};if(typeof module!=='undefined'&&module.exports)module.exports=d;else r.LOW_BRIDGES=d;})(typeof window==='undefined'?globalThis:window);\n");
  console.log(list.length, 'bridges,', rows.length - list.length, 'without a usable position,', date, 'bytes', text.length, 'under 2.1 m', list.filter(b => b.cm < 210).length, '2.1-3 m', list.filter(b => b.cm >= 210 && b.cm < 300).length);
  const need = 419, low = over.filter(b => b.cm < need); console.log('own framing:', own.length, 'rows,', over.length, 'kept, bytes', across.length, 'left out', drops, '\n  too low for 13 ft 6 in + 3 in:', low.length, '= certain', low.filter(b => !b.doubt && !(b.lane >= need)).length, ', best lane fits', low.filter(b => !b.doubt && b.lane >= need).length, ', doubtful', low.filter(b => b.doubt).length);
}
module.exports = { framing, update, mistake, beneath, assign };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
