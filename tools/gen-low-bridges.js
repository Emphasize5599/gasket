// Makes assets/web/lowbridges-data.js: US bridges whose listed clearance over the road beneath is under 4.6 m (15 ft 1 in).
// Source: National Bridge Inventory (US public domain), the DOT-hosted copy. Run: node tools/gen-low-bridges.js [cacheFile]
// Fields: 54A = H (highway beneath), 54B = clearance in meters, 6A = what is beneath, 7 = what is on top, 49 = length.
const fs = require('fs'), path = require('path');
const URL0 = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0';
const F = 'OBJECTID,FEATURES_DESC_006A,FACILITY_CARRIED_007,VERT_CLR_UND_054B,LATDD,LONGDD,STRUCTURE_LEN_MT_049';
async function get(u, q) { const r = await fetch(u + '?' + new URLSearchParams({ f: 'json', ...q })); const j = await r.json(); if (j.error) throw Error(JSON.stringify(j.error)); return j; }
(async () => {
  const cache = process.argv[2]; let rows, date;
  if (cache && fs.existsSync(cache)) ({ rows, date } = JSON.parse(fs.readFileSync(cache, 'utf8')));
  else {
    date = new Date((await get(URL0, {})).editingInfo.dataLastEditDate).toISOString().slice(0, 10); rows = [];
    for (let at = 0; ; at += 2000) { const j = await get(URL0 + '/query', { where: "VERT_CLR_UND_REF_054A='H' AND VERT_CLR_UND_054B>0 AND VERT_CLR_UND_054B<4.6", outFields: F, returnGeometry: 'false', orderByFields: 'OBJECTID', resultOffset: at, resultRecordCount: 2000 }); rows.push(...j.features.map(f => f.attributes)); if (j.features.length < 2000) break; }
    if (cache) fs.writeFileSync(cache, JSON.stringify({ rows, date }));
  }
  const clean = s => String(s || '').replace(/[|~\\'"\s]+/g, ' ').trim().slice(0, 30); let bad = 0;
  const list = rows.filter(r => { const ok = r.LATDD > 13 && r.LATDD < 72 && r.LONGDD < -60 && r.LONGDD > -180; if (!ok) bad++; return ok; })
    .map(r => ({ la: Math.round(r.LATDD * 1e5), ln: Math.round(r.LONGDD * 1e5), cm: Math.floor(r.VERT_CLR_UND_054B * 100 + 1e-6), len: Math.round(Math.min(999, r.STRUCTURE_LEN_MT_049 || 0)), u: clean(r.FEATURES_DESC_006A), o: clean(r.FACILITY_CARRIED_007) })).sort((a, b) => a.la - b.la || a.ln - b.ln);
  let la = 0; const text = list.map(b => { const s = [(b.la - la).toString(36), b.ln.toString(36), b.cm, b.len, b.u, b.o].join('|'); la = b.la; return s; }).join('~');
  fs.writeFileSync(path.join(__dirname, '../assets/web/lowbridges-data.js'), "/* Made by tools/gen-low-bridges.js. US National Bridge Inventory (public domain), copy last edited " + date + ": " + list.length + " bridges\n * listed under 4.6 m over a road. Each: latitude step, longitude (1e-5 degrees, base 36), cm, length m, beneath, on top. */\n(function(r){var d={date:'" + date + "',maxCm:460,count:" + list.length + ",text:'" + text + "'};if(typeof module!=='undefined'&&module.exports)module.exports=d;else r.LOW_BRIDGES=d;})(typeof window==='undefined'?globalThis:window);\n");
  console.log(list.length, 'bridges,', bad, 'without a usable position,', date, 'bytes', text.length, 'under 2.1 m', list.filter(b => b.cm < 210).length, '2.1-3 m', list.filter(b => b.cm >= 210 && b.cm < 300).length);
})().catch(e => { console.error(e); process.exit(1); });
