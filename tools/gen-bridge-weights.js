// Makes assets/web/bridgeweights-data.js: weight limits on bridges the rig drives across. Why, terms, doubts: docs/BRIDGE_WEIGHTS.md.
// Run: node tools/gen-bridge-weights.js [cacheFolder] [--only=KY,PA] [--out=file] [--last=file]
// --last (tools/road-data.js): {down: ['PA'], list: the last good list}. A state's list that can't be read counts as unchanged (lastRows).
// Positions, lengths and names come from the National Bridge Inventory (US public domain), tons from the states' own lists.
//
// SWITCHES: `on` in SOURCES. A list that is off is not asked for, and nothing of it reaches the app or this folder. Turn one on
// only when its terms allow that, and write them down in the doc. warn: its limits only ever warn, never send a rig another way.
const fs = require('fs'), path = require('path');
const { named } = require('../assets/web/lowbridges.js');
const NBI = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0';
const CLASSES = ['01', '02', '06', '07', '11', '12', '14', '16', '17'], FREEWAY = ['01', '11', '12'], MAIN = ['01', '02', '06', '11', '12', '14', '16'];
const TON = 1.10231;      // short tons in a metric ton
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(u, q) {
  for (let i = 0; ; i++) try {
    const r = await fetch(u + '?' + new URLSearchParams({ f: 'json', ...q }), { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(180000) }), j = await r.json(); if (j.error) throw Error(JSON.stringify(j.error)); return j;
  } catch (e) { if (i > 3) throw e; await wait([4000, 10000, 30000, 60000][i]); }
}
/** Field names without the table in front. */
const bare = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.split('.').pop(), v]));
async function layer(u, where, outFields, key) {
  const rows = [];
  for (let at = 0; ;) {
    const j = await get(u + '/query', { where, outFields, returnGeometry: 'true', outSR: 4326, orderByFields: key || 'OBJECTID', resultOffset: at, resultRecordCount: 1000 });
    rows.push(...j.features.map(f => ({ ...bare(f.attributes), _g: f.geometry })));
    at += j.features.length; if (!j.features.length || j.features.length < 1000 && !j.exceededTransferLimit) return rows; await wait(300);
  }
}
/** For a server that can't page: the row numbers first, then 100 at a time. */
async function byId(u, where, outFields) {
  const ids = (await get(u + '/query', { where, returnIdsOnly: 'true' })).objectIds || [], rows = [];
  for (let i = 0; i < ids.length; i += 100) { const j = await get(u + '/query', { objectIds: ids.slice(i, i + 100).join(), outFields, returnGeometry: 'true', outSR: 4326 }); rows.push(...j.features.map(f => ({ ...bare(f.attributes), _g: f.geometry }))); await wait(300); }
  return rows;
}
/** '-raw' or '-layout': the two that both kinds of pdftotext have (Xpdf's '-table' is unknown to Poppler, which GitHub has). Poppler puts the next page's heading right behind the last row of a page. */
async function pdf(u, how = '-raw') {
  const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } }), f = path.join(require('os').tmpdir(), 'bridge-weights-' + process.pid + '.pdf'); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  try { return require('child_process').execFileSync('pdftotext', [how, f, '-'], { encoding: 'utf8' }).split(/\r?\n|\f/).map(line => ({ line: line.replace(/(\d)Bridge # .*$/, '$1') })); } finally { fs.unlinkSync(f); }
}

/** A posted number in short tons, or null. PennDOT's 12.999999 is 13; a sign has whole or half tons. */
const tons = v => { const n = Math.round(parseFloat(v) * 10) / 10; return n >= 1 && n <= 80 ? n : null; };
const least = (...l) => { l = l.filter(x => x != null); return l.length ? Math.min(...l) : null; };
const KY1 = 'KYTCVector_HIS.DBO.BRM_BBID_ON_OVERHEAD_Ext.', KY2 = 'KYTCVector_HIS.DBO.BRM_BRIDGE_POSTING.';
const all = t => ({ t2: t, t3: t, tc: t });
/**
 * key: how the state's number is written in the federal list; row: one record -> {id, lat, lng, over, under, t2, t3, tc} in tons:
 * t2 a truck with two axles, t3 one with three or more, tc a combination. null = the sign has no limit for that kind.
 * Where the list has them: t4 a single truck with four axles; s [tons of a semi with 3 or fewer, 4, 5 or more axles]; a and d, tons on a single and on a tandem axle.
 */
/** Bridge numbers of Texas in the federal file: o = tons for ordinary trucks there too, x = only for emergency vehicles or 4 to 7 axles, n = no sign any more. */
const TEXAS = new Map(Object.entries(require('./bridge-updates.json').texas || {}));
/** What the federal file has for four axles and for axles: number -> [3, combination, SU4, single axle, tandem axle]. */
const MORE = new Map((require('./bridge-updates.json').more || []).map(m => [m[0] + m[1], m.slice(3)]));
/**
 * TxDOT gives one number a bridge, in thousands of pounds: the gross limit (codes 3 and 9), the tandem's (5) or a single or tandem axle's (6). A sign can have more: "AXLE OR TANDEM 20,000,
 * SINGLE UNIT VEH 4 AXLES OR MORE 31,000" (SH 92) is 3 with 31 here. The federal file has a number for each kind, without the half tons. Where it knows TxDOT's number, its kinds count.
 * k: what TEXAS says; m: the federal numbers. -> limits, doubt when the two don't agree or the federal file has none; or null.
 */
function texas(code, kips, k, m) {
  code = String(code || '')[0]; const n = tons(kips / 2), near = x => x != null && n - x >= 0 && n - x < 1; let [one, tc, t4, a, d] = m || [];
  if (n == null || k === 'x' && !(t4 != null && /[39]/.test(code))) return null;
  if (code === '5' || code === '6') {
    if (n >= 17) return null; const same = a != null && a === d, gross = { t2: one, t3: one, tc, t4 }; if (d == null) return { ...gross, d: n, a: code === '6' && n < 10 ? n : null, doubt: true };
    return near(d) ? { ...gross, d: n, a: same ? n : a } : { ...gross, d: Math.min(d, n), a: a == null ? null : least(a, n), doubt: true };
  }
  if (!/[39]/.test(code)) return null; const G = m ? [one, tc, t4].map(x => near(x) ? n : x) : [], ax = { a, d };
  if (k === 'x') return { ...ax, t4: G[2] };
  if (m && one == null && tc == null) return { ...ax, t4: G[2] ?? null };      // the number is the one for single trucks with 4 axles or more
  if (m && one != null && tc != null && one !== tc && [one, tc].some(near)) return { ...ax, t2: G[0], t3: G[0], t4: G[2], tc: G[1] };
  return { ...ax, ...all(n), t4: m && t4 != null && near(one) && t4 !== one ? t4 : null, doubt: k !== 'o' };
}
/** Iowa's bridges in the federal file, with Iowa's own trucks: [single trucks, combinations, day of the inspection, status]. */
const IOWA = new Map(Object.entries(require('./bridge-updates.json').iowa || {})), iowaKey = s => String(s).trim().replace(/^0+/, '').padStart(15, '0');
/** The tons of one Iowa row {st, t: [straight, semi, truck with trailer] by the state's method, c: the same by the county's}. The county's numbers are the ones on the signs (docs/BRIDGE_WEIGHTS.md). 0 = closed, not a limit. */
function iowa(r) {
  const n = i => tons((r.c || [])[i]) ?? tons((r.t || [])[i]), one = n(0), tc = least(n(1), n(2)); return IOWA.get(iowaKey(r.id)) || (one == null && tc == null ? null : [one, tc ?? one]);
}
/** WSDOT writes tons in words: "Truck- 25 tons. Truck/Semitrailer-36 tons. Truck/Trailer-40 tons". */
function washington(r) {
  const s = String(r.text || '').replace(/\s+/g, ' '), t = re => { const m = re.exec(s); return m && tons(m[1]); }, gross = r.gvw > 0 && r.gvw < 80000 ? tons(r.gvw / 2000) : null;
  const one = least(t(/(?:^|[:.)] ?)Truck ?[-:] ?(\d+) tons/i), t(/2-5 Axles: (\d+) tons/i), gross), t4 = t(/\b4[- ]Axles? Single Unit Truck(?: is limited to)? ?:? ?(\d+) tons/i), tc = least(t(/Semi[- ]?Trailer ?[-:] ?(\d+) tons/i), t(/Truck ?\/? ?Trailer ?[-:] ?(\d+) tons/i), gross); return one == null && tc == null && t4 == null ? null : { t2: one, t3: one, t4, tc };
}

// The state files McDowell after Martin, the federal list before Macon
const NC_COUNTY = { 55: 113, 56: 115, 57: 117, 58: 111 };
const ncKey = s => (String(NC_COUNTY[s.slice(0, 2)] || 2 * s.slice(0, 2) + 1).padStart(3, '0') + s.slice(2).padStart(4, '0')).padStart(15, '0');
const KEEP = [3056, 4964, 5230, 9791, 10444];      // Oklahoma, see OK below: I-40 frontage road, IRR FAS 4033, 4036C, 2554C and 2654C
const SOURCES = {
  KY: { on: true, st: '21', name: 'Kentucky KYTC', key: s => s,
    read: () => layer('https://maps.kytc.ky.gov/arcgis/rest/services/Apps/BridgeWeightLimits_Ext_Prd/MapServer/1', '1=1', KY1 + ['OBJECTID', 'BR_BRIDGEID', 'BR_FEATUREINTERSECTED', 'BR_FACILITYCARRIED', 'BR_KY_LATDD', 'BR_KY_LONDD'].join(',' + KY1) + ',' + KY2 + ['BR_KY_GROSS', 'BR_KY_REQPST1', 'BR_KY_REQPST2', 'BR_KY_REQPST3', 'BR_KY_REQPST4', 'BR_KY_POSTCOMPLIANT'].join(',' + KY2), KY1 + 'OBJECTID'),
    row: r => {      // "required" tons: only where the sign was seen to match (C)
      if (r.BR_KY_POSTCOMPLIANT !== 'C') return null; const g = tons(r.BR_KY_GROSS), t = k => tons(r['BR_KY_REQPST' + k]);
      return { id: r.BR_BRIDGEID, lat: r.BR_KY_LATDD, lng: r.BR_KY_LONDD, over: r.BR_FACILITYCARRIED, under: r.BR_FEATUREINTERSECTED, ...(g ? all(g) : { t2: t(1), t3: least(t(2), t(3)), t4: t(3), tc: t(4) }) }; } },
  PA: { on: true, st: '42', name: 'Pennsylvania PennDOT', key: s => String(s).padStart(15, '0'),
    read: () => layer('https://gis.penndot.pa.gov/gis/rest/services/opendata/pennsylvaniabridges/MapServer/0', 'POST_LIMIT_WEIGHT>0 OR POST_LIMIT_COMB>0', 'OBJECTID,BRKEY,FACILITY,FEATINT,DEC_LAT,DEC_LONG,POST_LIMIT_COMB,POST_LIMIT_WEIGHT,POST_STATUS'),
    row: r => { const w = tons(r.POST_LIMIT_WEIGHT), c = tons(r.POST_LIMIT_COMB); return r.POST_STATUS === 'P' ? { id: r.BRKEY, lat: r.DEC_LAT, lng: r.DEC_LONG, over: r.FACILITY, under: r.FEATINT, t2: w, t3: w, tc: c || w } : null; } },
  MN: { on: true, st: '27', name: 'Minnesota MnDOT', key: s => s,
    read: () => layer('https://webgis.dot.state.mn.us/65agsf1/rest/services/sdw_infra/BRIDGES/FeatureServer/0', 'VEHICLE_POSTED_CAPACITY>0 OR SEMI_POSTED_CAPACITY>0', 'OBJECTID,BRIDGE_NUMBER,RECORD_DESC,VEHICLE_POSTED_CAPACITY,SEMI_POSTED_CAPACITY'),
    row: r => { const v = tons(r.VEHICLE_POSTED_CAPACITY), d = String(r.RECORD_DESC).split(' over '); return r._g && { id: r.BRIDGE_NUMBER, lat: r._g.y, lng: r._g.x, over: d[0], under: d[1], t2: v, t3: v, tc: tons(r.SEMI_POSTED_CAPACITY) || v }; } },
  IL: { on: true, st: '17', name: 'Illinois IDOT', key: s => s + '00000000',
    read: () => layer('https://gis1.dot.illinois.gov/arcgis/rest/services/Permits/TruckPermitRoutes/MapServer/12', '1=1', '*'),
    row: r => { const g = tons(r.MAXGVW), s = tons(r.SingleUnitLimit), c = [tons(r.Combo3S1Limit), tons(r.Combo3S2Limit)]; return { id: r.SN_KEY, lat: r.Latitude, lng: r.Longitude, over: r.CARRIED, under: r.CROSSED, ...(g ? all(g) : { t2: s, t3: s, tc: c[1], s: [c[0], c[0], c[1]] }) }; } },
  WI: { on: true, st: '55', name: 'Wisconsin WisDOT', key: s => s + '00000000',
    read: () => layer('https://dotmaps.wi.gov/arcgis/rest/services/agohub/WEIGHT_RESTRICTED_BRIDGES/MapServer/0', "BRIDGECATEGORY='Weight Limit Posted for All Vehicles'", '*'),
    row: r => { const m = /^(\d+) TON\b/.exec(r.CURRENTLOADPOSTING || ''); return m && { id: r.STRUCTUREID, lat: r.LATITUDE, lng: r.LONGITUDE, over: r.SERVICEFEATUREON, under: r.SERVICEFEATUREUNDER, ...all(tons(m[1])) }; } },
  // A, B and C aren't explained anywhere. Read as single truck, tractor-trailer, truck with trailers, the order of the usual sign.
  KS: { on: true, warn: true, st: '20', name: 'Kansas KDOT',
    read: () => layer('https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Posted_Bridges/MapServer/0', '1=1', '*'),
    row: r => ({ id: null, lat: r.LATITUDE, lng: r.LONGITUDE, over: r.ROUTE, under: '', t2: tons(r.POSTED_LOAD_A), t3: tons(r.POSTED_LOAD_A), tc: tons(r.POSTED_LOAD_B) }) },

  // ---- these five don't say that their list may be passed on; the owner decided on 2026-12-23 to include them (docs/BRIDGE_WEIGHTS.md) ----
  GA: { on: true, st: '13', name: 'Georgia GDOT', key: s => s.replace(/-/g, '').padStart(15, '0'),
    read: () => byId('https://enterprisegis.dot.ga.gov/hosting/rest/services/RestrictedBridges/MapServer/0', '1=1', '*'),
    row: r => r.STRUCTUREOPENPOSTEDCLOSED === 'P' ? { id: r.STRUCTURENUMBER, lat: r.LATITUDE, lng: r.LONGITUDE, over: r.FACILITYCARRIEDBYSTRUCTURE, under: r.FEATURESINTERSECTED, t2: tons(r.H_MODIFIED_POSTING), t3: tons(r.TYPE_3TANDEM_POSTING), tc: least(tons(r.TYPE_3S2_POSTING), tons(r.HS_MODIFIED_POSTING)) } : null },
  // a25 and a6 aren't explained anywhere. Read as single trucks with 2 to 5 axles, and with 6 or more: the tons only ever rise from one to the next.
  // A bridge closed since keeps its last tons: the sign's limit is the least that holds there (docs/ROAD_UPDATES.md B11).
  AR: { on: true, st: '05', name: 'Arkansas ARDOT', key: s => s.padStart(15, '0'),
    read: () => layer('https://gis.ardot.gov/referenced/rest/services/BridgeOperations/Bridges_WeightRestrictions/FeatureServer/0', 'a25Actual IS NOT NULL OR a6Actual IS NOT NULL OR TruckTrailerActual IS NOT NULL', '*', 'ID'),
    row: r => { const s = least(tons(r.a25Actual), tons(r.a6Actual)); return /^(Weight Restricted|Closed to Traffic)$/.test(r.SNBIPostingStatus) && r.Status === 'Active Bridge' ? { id: r.StructureNumber, lat: r.Latitude, lng: r.Longitude, over: '', under: '', t2: tons(r.a25Actual), t3: s, tc: tons(r.TruckTrailerActual) } : null; } },
  // The federal copy calls a ramp by the road it leaves: the 16 tons of a ramp from I-87 aren't a limit on I-87.
  NY: { on: true, st: '36', name: 'New York NYSDOT', key: s => s.padStart(15, '0'), read: () => layer('https://gisportalny.dot.ny.gov/hostingny/rest/services/Asset/NYSDOT_Structures/FeatureServer/0', 'PostedLoadtons>0', '*', 'ObjectID'),
    row: r => r._g && { id: r.BIN, lat: r._g.y, lng: r._g.x, over: r.Carried, ramp: /\bRAMP\b|\bTO\b/i.test(r.Carried), under: r.Crossed, ...all(tons(r.PostedLoadtons)) } },
  // The state counts its counties from 0, the federal list in steps of 2 from 1: 140014 is 029 0014. 99 = no limit for that kind.
  // NC: NCDOT's public map layer, all roads, published again every night. NC0: the PDF used before it, for the bridges the layer doesn't have.
  // The PDF's positions have 3 decimals; rough: within that many meters the federal one is used.
  NC: { on: true, st: '37', name: 'North Carolina NCDOT', key: ncKey, read: () => layer('https://gis11.services.ncdot.gov/arcgis/rest/services/NCDOT_Structures/MapServer/0', 'POSTED_SV<99 OR POSTED_TTST<99', 'OBJECTID,BRDG_NBR,F_CARRIED,FTR_INTRSC,POSTED_SV,POSTED_TTST'),
    row: r => { const t = v => v < 99 ? tons(v) : null, s = t(r.POSTED_SV); return r._g && !/CLOSED/.test(r.F_CARRIED || '') && { id: r.BRDG_NBR, lat: r._g.y, lng: r._g.x, over: r.F_CARRIED, under: r.FTR_INTRSC, t2: s, t3: s, tc: t(r.POSTED_TTST) }; } },
  NC0: { on: true, st: '37', name: 'North Carolina NCDOT table', older: 'NC', rough: 150, key: ncKey,
    read: () => pdf('https://xfer.services.ncdot.gov/imgdot/DOTPostedBridges/StatewideBridgeTable.pdf'),
    row: r => { const m = /\b(\d{6}) (.+?) (\d{1,2}) (\d{1,2}) (\d\d\.\d+) (-\d\d\.\d+)/.exec(r.line); return m && !/CLOSED/.test(r.line) && { id: m[1], lat: m[5], lng: m[6], over: m[2], under: '', t2: tons(m[3]), t3: tons(m[3]), tc: tons(m[4]) }; } },
  // Route Map 8 as a map layer, with positions and numbers. Limits for SU5-SU7 (single trucks with 5 axles and more), emergency
  // vehicles and permits aren't used; the axle limits are for permits, or the legal 20,000 and 34,000 lb. The federal number starts with the state's.
  OR: { on: true, st: '41', name: 'Oregon ODOT', starts: 6, read: () => layer('https://gis.odot.state.or.us/arcgis1006/rest/services/agol/CCD_Routemaps/MapServer/17', '1=1', '*'),
    row: r => {
      const s = String(r.WEIGHT_RES), t = k => { const m = new RegExp('(\\d+) tons ' + k + '(?![\\w-])', 'i').exec(s); return m && tons(m[1]); }, e = t('for all vehicles');
      return r._g && { id: r.BRIDGE_ID, lat: r._g.y, lng: r._g.x, over: String(r.ROUTE || { '02592': 'BRIDGE OF THE GODS', '06645': 'HOOD RIVER BRIDGE' }[r.BRIDGE_ID.trim()] || r.BRIDGE_NAM).replace(/^([A-Z]+)-(?=\d)/, '$1 '), under: '', ...(e ? all(e) : { t2: null, t3: t('Type 3'), t4: t('(?:for )?(?:SU[567][, &]*)*SU4'), tc: least(t('Type 3S2'), t('Type 3-3')) }) }; } },

  // Updated every night; a disclaimer, nothing against passing it on. Outlines instead of points, so the middle is asked for. The semi's limit is for one with up to 4 axles, 3S2 for 5.
  CT: { on: true, st: '09', name: 'Connecticut CTDOT', key: s => s,
    read: async () => (await get('https://services1.arcgis.com/FCaUeJ5SOVtImake/arcgis/rest/services/CTDOT_Bridges/FeatureServer/0/query', { where: 'PostedLdSingleUnit_6000034>0 OR PostedLoad4Axle_6000038>0 OR PostedLoadSemiTrlr_6000036>0 OR PostedLoad3S2_6000040>0 OR PostedLoadAll_6000042>0', outFields: 'BridgeStructureNumber,FacilityCarried_NBI7,FeatureCrossed_NBI6A,PostedLdSingleUnit_6000034,PostedLoad4Axle_6000038,PostedLoadSemiTrlr_6000036,PostedLoad3S2_6000040,PostedLoadAll_6000042', returnGeometry: 'false', returnCentroid: 'true', outSR: 4326 })).features.map(f => ({ ...f.attributes, _g: f.centroid })),
    row: r => { const all = tons(r.PostedLoadAll_6000042), one = least(tons(r.PostedLdSingleUnit_6000034), all); return r._g && { id: r.BridgeStructureNumber, lat: r._g.y, lng: r._g.x, over: r.FacilityCarried_NBI7, under: r.FeatureCrossed_NBI6A, t2: one, t3: one, t4: least(tons(r.PostedLoad4Axle_6000038), all), tc: least(tons(r.PostedLoadSemiTrlr_6000036), tons(r.PostedLoad3S2_6000040), all), s: all == null ? [0, 0, 1].map(i => tons(i ? r.PostedLoad3S2_6000040 : r.PostedLoadSemiTrlr_6000036)) : null }; } },

  // ---- on by the owner's decision of 2026-12-23, for the reasons given for North Carolina (docs/BRIDGE_WEIGHTS.md) ----
  // Six digits: single truck, semi, truck with trailer, two each; NA = no limit for that kind. Checked against the federal file. P and E: the sign is up. Status R: replaced, none of them is in the 2026 federal file; the layer keeps them with their old tons (docs/BRIDGE_WEIGHTS.md).
  // Five of the replaced ones (KEEP) have no newer bridge in the 2026 federal file: their old tons stay, and only warn (the coordinator, 2027-01-01). To undo: empty KEEP.
  OK: { on: true, st: '40', name: 'Oklahoma ODOT', key: s => (s + '0000000000').padStart(15, '0'),
    read: async () => { const all = []; for (const l of ['OnSystem', 'OffSystem']) all.push(...await layer('https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/' + l + '_Bridges/FeatureServer/0', "BRIDGE_OPE IN ('P','E') AND ON_UNDER='1' AND (STATUS_FLA IS NULL OR STATUS_FLA<>'R'" + (KEEP.length ? ' OR NBI_NO IN (' + KEEP.join() + ')' : '') + ')', 'NBI_NO,FACILITY_C,FEATURE_IN,POSTED_WEI,LATITUDE_DD,LONGITUDE_DD', 'ESRI_OID')); return all; },
    row: r => { const m = /^(\d\d?|NA)(\d\d|NA)(\d\d|NA)$/.exec(String(r.POSTED_WEI || '').trim()), t = m && m.slice(1).map(tons); return m && m[0] !== '123456' && { id: r.NBI_NO, lat: r.LATITUDE_DD, lng: r.LONGITUDE_DD, over: r.FACILITY_C, under: r.FEATURE_IN, t2: t[0], t3: t[0], tc: least(t[1], t[2]), doubt: KEEP.includes(+r.NBI_NO), kept: KEEP.includes(+r.NBI_NO) }; } },
  // TxDOT's load restricted bridges, in thousands of pounds. What its number means: texas() above. The layer doesn't say
  // when a sign is only for emergency vehicles or trucks with 4 to 7 axles; the federal file does (tools/bridge-updates.json, texas), and those are left out.
  TX: { on: true, st: '48', name: 'Texas TxDOT', key: s => s, read: () => layer('https://maps.dot.state.tx.us/arcgis/rest/services/LRBM/MapServer/0', "OPRTL_STAT_CD LIKE 'P%'", 'BRKEY,STRUC_LAT,STRUC_LON,LD_RSTRCN,FEATINT,FACILITY,RSTRCN_CD'),
    row: r => { const no = r.BRKEY.trim(), k = TEXAS.get(no), l = texas(r.RSTRCN_CD, r.LD_RSTRCN, k, MORE.get('48' + no)); return l && { id: r.BRKEY, lat: r.STRUC_LAT, lng: r.STRUC_LON, over: r.FACILITY, under: r.FEATINT, ...l }; } },
  // TxDOT's layer of all bridges, for posted bridges the one above doesn't have (the owner's decision of 2026-12-24). Older than the federal file: its word that a sign is gone counts.
  TX0: { on: true, st: '48', name: 'Texas TxDOT bridges', older: 'TX', key: s => s, read: () => layer('https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Bridges/FeatureServer/0', "OPRTL_STAT_CD LIKE 'P%'", 'BRDG_ID,LAT_DD,LONG_DD,FACLTY_CARRD_BY_STRUC,FEAT_INTSECTD,LDNG_RSTRCN,LDNG_RSTRCN_THOUS_LBS,OPRTL_STAT_CD'),
    row: r => { const no = r.BRDG_ID.trim(), k = TEXAS.get(no), l = k !== 'n' && texas(r.LDNG_RSTRCN, r.LDNG_RSTRCN_THOUS_LBS, k, MORE.get('48' + no)); return l && { id: r.BRDG_ID, lat: r.LAT_DD, lng: r.LONG_DD, over: r.FACLTY_CARRD_BY_STRUC, under: r.FEAT_INTSECTD, ...l }; } },
  // Only the bridges where WSDOT's truck restrictions page gives tons for ordinary trucks; the others limit 105,500 lb or permits: the axle limits for BL, CL-8 and SA are for overweight loads, and WSDOT doesn't sign those
  WA: { on: true, st: '53', name: 'Washington WSDOT', key: s => s.padEnd(15, '0'),
    read: async () => {
      const list = (await (await fetch('https://wsdot.com/Travel/Real-time/Service/api/CommercialVehicles', { headers: { 'User-Agent': 'Mozilla/5.0' } })).json()).filter(r => (r.bridgeNr || '').trim()).map(r => ({ no: r.bridgeNr.trim(), gvw: r.maxGvw, text: r.restrictionComment })).filter(r => washington(r)), at = [];
      for (const r of list) for (const f of (await get('https://data.wsdot.wa.gov/arcgis/rest/services/Shared/BridgeData/MapServer/2/query', { where: 'StructureNumber IN (' + ['', ' ', '  '].map(p => "'" + p + r.no + "'").join() + ") AND FeatureLocation='C'", outFields: 'StructureId,StructureNumber,StructureName,FeatureName,Latitude,Longitude', returnGeometry: 'false' })).features.slice(0, 1)) at.push({ ...f.attributes, ...r });
      return at;
    }, row: r => { const t = washington(r); return t && { id: r.StructureId, lat: r.Latitude, lng: r.Longitude, over: r.FeatureName, under: r.StructureName, ...t }; } },

  // ---- also on by the owner's decision of 2026-12-23 ----
  // The layer behind MoDOT's own map: no date, no terms, one number a bridge (a combination's, as far as the federal file tells). Its numbers replace those of 2018. Avoided since the owner's decision of 2026-12-24.
  MO26: { on: true, st: '29', name: 'Missouri MoDOT', key: s => s,
    read: () => layer('https://mapping.modot.org/arcgis/rest/services/MotorCarrier/RestrictedStructures/MapServer/0', '1=1', 'STRUCTURE_ID,BRIDGE_NO,ROUTE,FEATURE,POSTING_CATEGORY', 'SS_BRIDGE_ID'),
    row: r => r._g && { id: r.STRUCTURE_ID, lat: r._g.y, lng: r._g.x, over: String(r.ROUTE).replace(/^IS /, 'I '), under: r.FEATURE, ...all(tons(r.POSTING_CATEGORY)) } },
  // A list of 2018 can only warn. Its page states no terms (docs/BRIDGE_WEIGHTS.md).
  MO: { on: true, warn: true, st: '29', name: 'Missouri MoDOT 2018', noPlaces: true, older: 'MO26', read: () => pdf('https://www.modot.org/media/20416'),
    row: r => { const m = /^[A-Z]\d{4} (IS|US|MO|RT|LP|BU|SP|RP) ?(\S+) (.+?) (\d\d)$/.exec(r.line); return m && { id: null, over: m[1].replace('IS', 'I') + ' ' + m[2], tail: m[3], under: '', ...all(tons(m[4])) }; } },

  // ---- on by the owner's decision of 2026-12-24 (docs/BRIDGE_WEIGHTS.md). LA and VA: the federal file's tons aren't used, they don't fit the states' signs ----
  // One line a bridge, state-owned ones only: ratings, then H truck, 2 axles, 3 axles, concrete truck, 18-wheeler, 6 axles, school bus, two emergency vehicles. -- = no limit for that kind.
  AL: { on: true, st: '01', name: 'Alabama ALDOT 2022', key: s => s, read: () => pdf('https://www.dot.state.al.us/business/permits/pdf/BridgePostingReport.pdf', '-layout'),
    row: r => { const m = /^\s*\d+\s+[A-Z]([A-Z]{2})0*(\d+) \S+\s+(\d{6})\s+[\d.]+\s+[\d.]+((?:\s+(?:--|\d+)){9})\s*$/.exec(r.line), t = m && m[4].trim().split(/\s+/).map(tons); return m && { id: m[3], over: m[1] + ' ' + m[2], under: '', t2: least(t[0], t[1]), t3: least(t[2], t[3]), tc: least(t[4], t[5]) }; } },
  // The sign as text: 15-25 = single trucks 15, combinations 25; 05--- = 5 for all; XX = no number for combinations. Listed as open for traffic, yet with a limit: only a warning.
  LA: { on: true, st: '22', name: 'Louisiana DOTD', key: s => s, read: () => layer('https://maps.dotd.la.gov/gdw/rest/services/Bridges/Bridge_Information/MapServer/0', "PostedLoadLimit IS NOT NULL AND PostedLoadLimit<>'-----'", 'OBJECTID,StructureNumber,FacilityCarried,FeatureIntersected,PostedLoadLimit,OpenPostedClosed'),
    row: r => { const m = /^(\d\d)-(--|XX|\d\d)-?$/.exec(String(r.PostedLoadLimit).trim()), a = m && tons(m[1]); return m && r._g && !/^[KG]$/.test(r.OpenPostedClosed || '') && { id: r.StructureNumber, lat: r._g.y, lng: r._g.x, over: r.FacilityCarried, under: r.FeatureIntersected, doubt: r.OpenPostedClosed !== 'P', t2: a, t3: a, tc: m[2] === '--' ? a : tons(m[2]) }; } },
  // One number for all, or one for single trucks and one for semis. SHV4_SHV5: 4 or 5 axles. Emergency vehicles aren't used. UND: the road below.
  VA: { on: true, st: '51', name: 'Virginia VDOT', key: s => s, read: () => layer('https://services.arcgis.com/p5v98VHDX9Atv3l7/arcgis/rest/services/VDOTBridgesCulverts_ec/FeatureServer/0', "OPPOSTCL='P' AND STRUCTURE_LOCATION_TYPE_CD='MST' AND (POST_CAPAC_STD>0 OR POST_CAPAC_SINGLE>0 OR POST_CAPAC_SEMI>0)", 'OBJECTID,FEDERAL_STRUCTURE_ID,ROUTE_COMMON_NAME,FEATURES_INTERSECTED,POST_CAPAC_STD,POST_CAPAC_SINGLE,POST_CAPAC_SEMI,POST_CAPAC_SHV4_SHV5'),
    row: r => { const g = tons(r.POST_CAPAC_STD), one = least(g, tons(r.POST_CAPAC_SINGLE)); return r._g && { id: r.FEDERAL_STRUCTURE_ID, lat: r._g.y, lng: r._g.x, over: String(r.ROUTE_COMMON_NAME || '').replace(/ \(.*$/, '').replace(/^([A-Z]+-\d+)[NSEW]\b/, '$1').replace(/^([A-Z]+)-/, '$1 '), under: r.FEATURES_INTERSECTED, t2: one, t3: one, t4: least(g, tons(r.POST_CAPAC_SHV4_SHV5)), tc: least(g, tons(r.POST_CAPAC_SEMI)) }; } },

  // ---- states' live layers found in the search of all 50 states on 2026-12-24 (docs/BRIDGE_WEIGHTS.md): the federal file's tons fill in what they leave out.
  // both: where the two have tons for one bridge, the lower of each kind counts, unless the state's sign has a later date ----
  // "30G" is a gross limit for everyone; otherwise one sign each for single trucks, semis and trucks with trailers
  NE: { on: true, both: true, st: '31', name: 'Nebraska NDOT', key: s => s, read: () => layer('https://gis.ne.gov/dot/rest/services/PostedBridgesDOT/MapServer/0', '1=1', 'OBJECTID,StructureNumber,SignTypeSUT,LabelTypeSUT,LabelType3S2,LabelType3_3'),
    row: r => { const s = tons(r.LabelTypeSUT); return r._g && { id: r.StructureNumber, lat: r._g.y, lng: r._g.x, over: '', under: '', ...(/G$/.test(r.SignTypeSUT || '') ? all(s) : { t2: s, t3: s, tc: least(tons(r.LabelType3S2), tons(r.LabelType3_3)) }) }; } },
  // R12-1: one gross limit; R12-5: by kind. R12-6: single trucks with so many axles ("4-7", "2-7"). The signs for emergency vehicles aren't used
  MT: { on: true, both: true, st: '30', name: 'Montana MDT', key: s => s, read: () => layer('https://gis.mtmdt.us/hosting/rest/services/Hosted/Bridges/FeatureServer/0', "post_stat='Posted for load'", 'objectid,nbi_id,fac_carried,feat_int,post_stat,r12_1_post,t3_post,t3s2_post,t33_post,shv_no_axles,shv_post', 'objectid'),
    row: r => { const g = tons(r.r12_1_post), from = +(/^([2-7])-7$/.exec(String(r.shv_no_axles || '').trim()) || [])[1], many = tons(r.shv_post), s = least(g, tons(r.t3_post), from === 2 ? many : null); return r._g && r.post_stat === 'Posted for load' && { id: r.nbi_id, lat: r._g.y, lng: r._g.x, over: r.fac_carried, under: r.feat_int, t2: s, t3: s, t4: from <= 4 ? least(g, many) : null, tc: least(g, tons(r.t3s2_post), tons(r.t33_post)) }; } },
  // One number a bridge; 561 of 594 are also in the federal file, as the same limit for every truck
  ND: { on: true, both: true, st: '38', name: 'North Dakota NDDOT', key: s => s.replace(/\D/g, '').padStart(15, '0'), read: () => layer('https://services1.arcgis.com/EDijJFsQQwgz8X53/arcgis/rest/services/bridge_gdb/FeatureServer/0', "OPPOSTCL='P'", 'OBJECTID,BRIDGE_ID,FACILITY,FEATURE_INTERSECTED,OPPOSTCL,POSTINGTONS'),
    row: r => r._g && r.OPPOSTCL === 'P' && { id: r.BRIDGE_ID, lat: r._g.y, lng: r._g.x, over: r.FACILITY, under: r.FEATURE_INTERSECTED, ...all(tons(r.POSTINGTONS)) } },
  // Gr = everyone; H, T3 = single trucks with 2 and 3 axles; SU = 4 axles and more; HS, 3S = semis
  WV: { on: true, both: true, st: '54', name: 'West Virginia WVDOH', key: s => s.padStart(15, '0'), read: () => layer('https://gis.transportation.wv.gov/arcgis/rest/services/Projects/Bridge_Restrictions/MapServer/0', "NBI_41__Structure_Open__Posted_='P'", '*'),
    row: r => { const t = k => tons(r['Special_Ratings___Postings___' + k]), g = t('Gr'); return r._g && r.NBI_41__Structure_Open__Posted_ === 'P' && { id: r.BARSid, lat: r._g.y, lng: r._g.x, over: '', under: '', date: String(r.Special_Ratings___Postings___Da || '').replace(/^(\d+)\/(\d+)\/(\d{4})$/, (q, m, d, y) => y + m.padStart(2, '0') + d.padStart(2, '0')), t2: least(g, t('H_')), t3: least(g, t('T3')), t4: t('SU') && least(g, t('SU')), tc: least(g, t('HS'), t('3S')) }; } },
  // 0 = no limit for that kind
  DE: { on: true, both: true, st: '10', name: 'Delaware DelDOT', key: s => s, read: () => layer('https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Transportation/DE_Roadways_Main/FeatureServer/0', "BRIDGE_OPER_STATUS='P'", 'OBJECTID,BRIDGE_ID,FACILITY_CARRIED,FEATURE_INTRSCTD,BRIDGE_OPER_STATUS,WT_3AXLE_SU,WT_4AXLE_SU,WT_3AXLE_SEMI,WT_4AXLE_SEMI,WT_5AXLE_SEMI'),
    row: r => { const p = r._g && (r._g.points || (r._g.paths || [])[0] || [])[0], s = tons(r.WT_3AXLE_SU), semi = [tons(r.WT_3AXLE_SEMI), tons(r.WT_4AXLE_SEMI), tons(r.WT_5AXLE_SEMI)]; return r._g && r.BRIDGE_OPER_STATUS === 'P' && { id: r.BRIDGE_ID, lat: r._g.y ?? p[1], lng: r._g.x ?? p[0], over: r.FACILITY_CARRIED, under: r.FEATURE_INTRSCTD, t2: s, t3: s, t4: tons(r.WT_4AXLE_SU), tc: least(...semi), s: semi }; } },
  // Counties', cities' and townships' bridges; IL above has the state's own
  ILL: { on: true, st: '17', name: 'Illinois IDOT, local bridges', key: s => s + '00000000', read: () => layer('https://gis1.dot.illinois.gov/arcgis/rest/services/GAI/ObstructionsRestrictions/MapServer/13', '1=1', '*'),
    row: r => { const m = /SN: ?(\d{7})\b/.exec(r.DESCRIPTION || ''), s = tons(r.SingleUnitLimit); return m && r._g && { id: m[1], lat: r._g.y, lng: r._g.x, over: r.CARRIED, under: r.CROSSED, t2: s, t3: s, tc: tons(r.Combo3S2Limit), s: [tons(r.Combo3S1Limit), tons(r.Combo3S1Limit), tons(r.Combo3S2Limit)] }; } },
  // Three official sources, joined by the bridge's number: whether a sign is up from the nightly table (2), the tons from the federal file, or where it has none from the older service, which stopped in 2026.
  // Table 6 is where the nightly service will have the tons; still empty on 2026-12-24. -T: the code was carried over from the old format. A limit goes only where the bridge is open without one (PO, TO, SO) or not open yet (N).
  // The older service has the middle of a bridge, the nightly table and the federal file one end (center: that difference isn't a doubt). A bridge that isn't in the nightly table has the federal status. PR (another restriction), PA (a sign is recommended) and no status: only a warning.
  IA: { on: true, border: true, center: true, st: '19', name: 'Iowa DOT', key: iowaKey, posted: r => /^[PTS][PDM]/.test(r.st || '') ? true : /^([PTS]O|N)/.test(r.st || '') ? false : null,
    read: async () => {
      const u = 'https://gis.iowadot.gov/agshost/rest/services/Bridges_Structures/', six = (await get(u + 'Bridges_Structures_SNBI/FeatureServer/6/query', { where: '1=1', returnCountOnly: 'true' })).count; if (six) console.log('IOWA: table 6 has ' + six + ' rows now. Use its tons instead of the older service (docs/BRIDGE_WEIGHTS.md).');
      const T = m => ['4', '3S3', '3_3'].map(k => 'ACTUAL_TONS_' + k + '_' + m), F = T('STATE').concat(T('COUNTY')), id = s => String(s).trim().replace(/^0+/, ''), m = new Map();
      (await layer(u + 'Bridges_Structures_SNBI/FeatureServer/2', '1=1', 'OBJECTID,BID01,BL05,BL06,BPS01_LAST')).forEach(r => m.set(id(r.BID01), { id: id(r.BID01), lat: r.BL05, lng: r.BL06, st: r.BPS01_LAST }));
      (await layer(u + 'Bridges_Structures/FeatureServer/0', F.map(f => f + ' IS NOT NULL').join(' OR '), ['OBJECTID', 'NBI8', 'NBI16', 'NBI17', 'NBI7', 'NBI6'].concat(F).join())).forEach(r => { const k = id(r.NBI8), o = m.get(k) || m.set(k, { id: k, lat: r.NBI16, lng: r.NBI17 }).get(k); Object.assign(o, r.NBI16 > 40 && r.NBI17 < -89 ? { lat: r.NBI16, lng: r.NBI17 } : {}, { over: r.NBI7, under: r.NBI6, t: T('STATE').map(f => r[f]), c: T('COUNTY').map(f => r[f]) }); });
      return [...m.values()];
    },
    row: r => { const t = /^([PTS]O|N)/.test(r.st || '') ? null : iowa(r); return t && { id: r.id, lat: r.lat, lng: r.lng, over: r.over, under: r.under, doubt: !/^([PTS][PDM]|C)/.test(r.st === undefined ? t[3] || '' : r.st || ''), t2: t[0], t3: t[0], tc: t[1] }; } },
  // Made in 2021 from inspections of 2019 to 2021: only a warning, and only where the federal list still calls the bridge posted
  VT: { on: true, warn: true, still: true, st: '50', name: 'Vermont VTrans 2021', key: s => s, read: () => layer('https://maps.vtrans.vermont.gov/arcgis/rest/services/Layers/Bridges/FeatureServer/0', "StructureOpenPostedClosed='P' AND ActualTonnage IS NOT NULL", 'OBJECTID,StructureNumber,FacilityCarried,FeaturesIntersected,StructureOpenPostedClosed,ActualTonnage'),
    row: r => r._g && r.StructureOpenPostedClosed === 'P' && { id: r.StructureNumber, lat: r._g.y, lng: r._g.x, over: r.FacilityCarried, under: r.FeaturesIntersected, ...all(tons(r.ActualTonnage)) } }
};

const FIELDS = ['OBJECTID', 'STATE_CODE_001', 'STRUCTURE_NUMBER_008', 'RECORD_TYPE_005A', 'FEATURES_DESC_006A', 'FACILITY_CARRIED_007', 'FUNCTIONAL_CLASS_026', 'YEAR_RECONSTRUCTED_106', 'OPEN_CLOSED_POSTED_041', 'STRUCTURE_LEN_MT_049', 'OPERATING_RATING_064', 'LATDD', 'LONGDD'];
async function inventory(states) {
  const rows = [], cls = "FUNCTIONAL_CLASS_026 IN ('" + CLASSES.join("','") + "')";
  for (const w of [cls + " AND OPEN_CLOSED_POSTED_041='P'"].concat(states.map(s => cls + " AND STATE_CODE_001='" + s + "' AND OPEN_CLOSED_POSTED_041<>'P'")))
    for (let at = 0; ; at += 2000) { const j = await get(NBI + '/query', { where: w, outFields: FIELDS.join(), returnGeometry: 'false', orderByFields: 'OBJECTID', resultOffset: at, resultRecordCount: 2000 }); rows.push(...j.features.map(f => f.attributes)); if (j.features.length < 2000) break; await wait(200); }
  return { date: new Date((await get(NBI, {})).editingInfo.dataLastEditDate).toISOString().slice(0, 10), rows };
}

const clean = (s, n) => String(s || '').replace(/&amp;/gi, '&').replace(/[|~\\'"_\s]+/g, ' ').trim().slice(0, n);
const OR_HWY = { 3: 'OR 43', 100: 'HISTORIC COLUMBIA RIVER', 105: 'US 101 BUS', 120: 'OR 120', 281: 'OR 281' };
/** Road names as the maps write them, added to the listed one: a route's own words have to be found in it. */
function roadName(st, s) {
  s = clean(s, 60).toUpperCase(); const more = []; let m;
  if (st === '17') s = s.replace(/^ILL(INOIS)?[ -]?(ROUTE |RT |RTE )?(?=\d)/, 'IL ');
  if (st === '20') s = s.replace(/^([KUIR])[ -]?(?=\d)/, (q, a) => ({ K: 'KS ', U: 'US ', I: 'I ', R: 'RS ' })[a]);
  if (st === '27' && (m = /\b(?:CSAH|CR|CO RD) ?(\d+)/.exec(s))) more.push('CR ' + m[1]);
  if (st === '27') s = s.replace(/^(TH|MNTH) ?(?=\d)/, 'MN ');
  // HWY 100 is the state's own number for a highway; signs and maps show the route (OR 43 is HWY 3)
  if (st === '41') s = s.replace(/ ?\(?\bHWY\.? ?0*(\d+)[A-Z]*\b\)?/g, (q, n, at) => at ? '' : OR_HWY[n] || '');
  if (st === '55') { s = s.replace(/\bSTH ?(?=\d)/, 'WI ').replace(/\bUSH ?(?=\d)/, 'US '); if ((m = /\bCTH ([A-Z]{1,2})\b/.exec(s))) more.push('COUNTY ' + m[1]); }
  if (st === '29' && (m = /^RT ([A-Z]{1,2})\b/.exec(s))) more.push('MO ' + m[1], 'ROUTE ' + m[1], 'STATE ' + m[1]);
  return clean([s].concat(more.filter(x => !s.includes(x))).join(' / '), 48);
}
function meters(a, b) { return Math.hypot((a.lat - b.lat) * 110574, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180)); }
function gridOf(list) { const g = new Map(); list.forEach(b => { const k = Math.floor(b.lat * 100) + ',' + Math.floor(b.lng * 100); (g.get(k) || g.set(k, []).get(k)).push(b); }); return (p, m) => { const out = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const b of g.get((Math.floor(p.lat * 100) + i) + ',' + (Math.floor(p.lng * 100) + j)) || []) if (meters(p, b) <= m) out.push(b); return out; }; }
const sameRoad = (a, b) => named([a.over], b.over) || named([b.over], a.over);

/** The rows of one source in a finished list, as build() keeps them: {lat, lng, len, under, over, t2, t3, tc, warn, twin, t4, a, d, s, soft}. */
function lastRows(list, name) {
  let la = 0; const n = v => v === '' || v == null || v === '-' ? null : +v; return !list.text ? [] : list.text.split('~').map(s => s.split('|')).map(p => { la += parseInt(p[0], 36); return [la, p]; }).filter(([, p]) => list.sources[p[5]].name === name)
    .map(([a, p]) => { const t2 = n(p[6]), same = v => v === '' || v == null ? t2 : n(v); return { lat: a / 1e5, lng: parseInt(p[1], 36) / 1e5, len: +p[2], under: p[3], over: p[4], t2, t3: same(p[7]), tc: same(p[8]), warn: p[9] === 'w', twin: p[9] === 't', t4: n(p[10]) ?? undefined, a: n(p[11]) ?? undefined, d: n(p[12]) ?? undefined, s: p[13] ? p[13].split(',').map(n) : undefined, soft: p[14] === 'x' }; });
}
/** nbi: federal rows; lists: {KY: [records]}; newer: bridge-updates.json (docs/BRIDGE_UPDATES.md); hand: bridge-weight-signs.json. -> {rows, count}. */
function build(nbi, lists, newer = { weights: [], open: [], more: [] }, hand = { signs: [], settled: [] }, last = { down: [], list: {} }) {
  const fed = nbi.filter(r => r.LATDD > 13 && r.LATDD < 72 && r.LONGDD < -60 && r.RECORD_TYPE_005A === '1').map(r => ({ st: r.STATE_CODE_001, no: String(r.STRUCTURE_NUMBER_008).trim(), lat: r.LATDD, lng: r.LONGDD, len: Math.round(Math.min(999, r.STRUCTURE_LEN_MT_049 || 0)),
    over: roadName(r.STATE_CODE_001, r.FACILITY_CARRIED_007), under: clean(r.FEATURES_DESC_006A, 24), cls: r.FUNCTIONAL_CLASS_026, posted: r.OPEN_CLOSED_POSTED_041 === 'P', rebuilt: +r.YEAR_RECONSTRUCTED_106 || 0, rating: r.OPERATING_RATING_064 }));
  const by = new Map(fed.map(b => [b.st + b.no, b])), around = gridOf(fed), gone = new Set((newer.replaced || []).map(x => x[0] + x[1])), count = {}, got = new Map(), fedTons = new Map(newer.weights.map(w => [w[0] + w[1], w]));
  const up = new Set(); Object.keys(lists).forEach(k => { const S = SOURCES[k]; if (S.posted) lists[k].forEach(r => { const p = S.posted(r), b = p != null && by.get(S.st + S.key(r.id)); if (b) { b.posted = p; if (p) up.add(b.st + b.no); } }); });      // whether a sign is up today
  // a state with a list that's down gets nothing new from the federal file either: the bridges of that list would come back as ones without known tons
  const spot = b => Math.round(b.lat * 1e5) + ',' + Math.round(b.lng * 1e5), down = new Set(last.down.map(k => SOURCES[k].st)), hadUS = new Set(down.size ? lastRows(last.list, 'National Bridge Inventory 2026').map(spot) : []), hadRated = new Set();
  if (down.size && last.list.rated) { let la = 0; last.list.rated.split('~').forEach(s => { const p = s.split('|'); la += parseInt(p[0], 36); hadRated.add(la + ',' + parseInt(p[1], 36)); }); }
  const hadAny = gridOf(down.size ? last.list.sources.filter(s => !last.down.some(k => SOURCES[k].name === s.name)).flatMap(s => lastRows(last.list, s.name)) : []);
  Object.keys(lists).forEach(k => {
    const S = SOURCES[k], n = count[k] = { rows: 0, limits: 0, byNumber: 0, byPlace: 0, smallRoadOrUnmatched: 0, placeCorrected: 0, otherRoad: 0 };
    if (last.down.includes(k)) { lastRows(last.list, S.name).forEach((x, i) => {
      n.rows++; n.limits++; const is = f => f.st === S.st && f.len === x.len && f.under === x.under && (x.over.includes(f.over) || sameRoad(f, x)); let fit = around(x, 800).filter(is); if (!fit.length) fit = fed.filter(f => is(f) && meters(f, x) < 5000);      // the state's position of a long bridge can be far from the federal one
      fit.sort((p, q) => hadRated.has(spot(p)) - hadRated.has(spot(q)) || meters(p, x) - meters(q, x)); const free = fit.find(f => !got.has(f));
      if (!free && fit.length && got.get(fit[0]).src !== k) return; const b = free || { st: S.st, no: 'last ' + k + i, cls: '', posted: true, rebuilt: 0, rating: 0, ...x }; got.set(b, { ...b, ...x, fed: b, src: k, last: x });      // another list of the state has it now
    }); return; }
    lists[k].forEach(raw => {
      n.rows++; const r = S.row(raw); if (!r || ['t2', 't3', 'tc', 't4', 'a', 'd'].every(f => r[f] == null)) return; n.limits++; r.lat = +r.lat; r.lng = -Math.abs(+r.lng); r.over = roadName(S.st, r.over); let b = null, far = 0;
      if (S.noPlaces) {      // by road and what it crosses; two that fit = neither
        const tail = ' ' + r.tail.toUpperCase() + ' ', fit = fed.filter(f => f.st === S.st && f.posted && f.rebuilt < 2018 && f.under.length > 3 && tail.includes(' ' + f.under.toUpperCase() + ' ') && sameRoad(f, r)); b = fit.length === 1 ? fit[0] : null; if (b) { r.lat = b.lat; r.lng = b.lng; n.byPlace++; }
      } else {
        const id = String(r.id).trim(); b = r.id != null && (S.key ? by.get(S.st + S.key(id)) : S.starts && fed.filter(f => f.st === S.st && f.no.slice(0, S.starts).trim() === id).sort((x, y) => meters(x, r) - meters(y, r))[0]);
        if (b) {      // the state's own position counts: the federal one can be miles off
          n.byNumber++; far = meters(b, r); if (far > 500 && !sameRoad(b, r)) { n.otherRoad++; return; } if (far > 500) n.placeCorrected++; if (S.rough && far < S.rough || !r.lat) { r.lat = b.lat; r.lng = b.lng; }
        }
        if (!b) { const l = around(r, 150).filter(f => f.st === S.st && sameRoad(f, r)).sort((x, y) => meters(x, r) - meters(y, r)); b = l[0]; if (b) n.byPlace++; }
      }
      if (b && r.kept) b = { ...b, no: 'kept ' + r.id };      // an entry of its own: the bridge there now keeps its own limit, and stays certain
      if (!b || S.still && !b.posted) { n.smallRoadOrUnmatched++; return; }
      const over = r.ramp ? clean((/\bRAMP\b/.test(r.over) ? '' : 'RAMP ') + r.over, 60) : b.over.includes(r.over) || sameRoad(b, r) || !r.over ? b.over : clean([b.over, r.over].filter(Boolean).join(' / '), 60);
      const o = { ...b, fed: b, lat: r.lat, lng: r.lng, over, src: k, t2: r.t2 ?? null, t3: r.t3 ?? null, tc: r.tc ?? null, t4: r.t4, a: r.a, d: r.d, s: r.s, warn: !!S.warn || !!r.doubt || far > 100 && !S.center && !sameRoad(b, r) }, old = got.get(b);
      const w = S.both && fedTons.get(b.st + b.no); if (w && far > 100 && !sameRoad(b, r)) { o.lat = b.lat; o.lng = b.lng; o.warn = !!S.warn; }      // the same bridge in both: only the state's position is off
      if (w && !(r.date > String(w[2]).replace(/-/g, ''))) { o.t2 = least(o.t2, w[3]); o.t3 = least(o.t3, w[4]); o.tc = least(o.tc, w[5]); }
      // a bridge to the next state, which has it in its own list too: one bridge, the lower tons, both names
      const twice = S.border && [...got.values()].find(g => g.st !== b.st && /\bRI?VE?R\b/.test(g.under) && g.under.split(' ')[0] === o.under.split(' ')[0] && meters(g, o) < 400); if (twice) { n.border = (n.border || 0) + 1; ['t2', 't3', 'tc'].forEach(f => { twice[f] = least(twice[f], o[f]); }); twice.over = clean(twice.over + ' / ' + o.over, 60); return; }
      if (S.older && gone.has(b.st + b.no)) { n.rebuilt = (n.rebuilt || 0) + 1; return; }      // a new bridge stands there since
      if (old && old.src === S.older) { n.replaced = (n.replaced || 0) + 1; return; }      // the state's newer list has it
      if (old) { ['t2', 't3', 'tc'].forEach(f => { if (old[f] !== o[f]) old.warn = true; old[f] = least(old[f], o[f]); }); ['t4', 'a', 'd'].forEach(f => { if ((old[f] ?? null) !== (o[f] ?? null)) old.soft = true; old[f] = least(old[f], o[f]); }); return; }      // listed twice with other tons: the lower one, and only a warning
      if (down.has(S.st) && !hadAny(o, 150).some(x => x.over === o.over)) return;      // another list of this state is down, and it may be the one that has this bridge, or says no here
      got.set(b, o);
    });
  });
  // states without a list we use: the tons of the newest federal file. A state's own list always comes first
  const US = count.US = { rows: newer.weights.length, limits: 0, byNumber: 0, byPlace: 0, smallRoadOrUnmatched: 0, placeCorrected: 0, otherRoad: 0 };
  newer.weights.forEach(([st, no, , t2, t3, tc, lat, lng, len, under, over]) => {
    let b = by.get(st + no); if (b && got.has(b) || down.has(st) && !hadUS.has(spot(b || { lat, lng }))) return; US.limits++; if (b) US.byNumber++; else b = { st, no, lat, lng, len: Math.min(999, len), over: roadName(st, over), under: clean(under, 24), cls: '', posted: true, rebuilt: 0, rating: 0 };
    got.set(b, { ...b, fed: b, src: 'US', t2, t3, tc, warn: false });
  });
  // signs read by hand, only where no list has tons; one put in doubt by a newer record only warns
  const SV = count.SIGN = { rows: hand.signs.length, limits: 0, byNumber: 0, byPlace: 0, smallRoadOrUnmatched: 0, placeCorrected: 0, otherRoad: 0 };
  hand.signs.forEach(x => {
    const b = by.get(x.state + x.id); if (!b) { SV.smallRoadOrUnmatched++; return; } if (got.has(b) && !x.instead) { SV.replaced = (SV.replaced || 0) + 1; return; }
    SV.limits++; SV.byNumber++; if (x.at) SV.placeCorrected++; got.set(b, { ...b, ...(x.at ? { lat: x.at[0], lng: x.at[1] } : {}), over: x.map ? clean(b.over + ' / ' + x.map, 60) : b.over, fed: b, src: 'SIGN', t2: x.t2 ?? null, t3: x.t3 ?? null, tc: x.tc ?? null, t4: x.t4, a: x.a, d: x.d, warn: !!x.warn });
  });
  // four axles and axle limits from the federal file, where no list of the state has them. A limit for four axles goes with the one for three: if the two sources differ there, only a lower one counts, and it only warns
  const FM = count.MORE = { rows: (newer.more || []).length, limits: 0, byNumber: 0, byPlace: 0, smallRoadOrUnmatched: 0, placeCorrected: 0, otherRoad: 0 };
  (newer.more || []).forEach(([st, no, , one, , four, a, d]) => {
    const b = by.get(st + no); if (!b) { FM.smallRoadOrUnmatched++; return; } let o = got.get(b); if (o && (o.t4 != null || o.a != null || o.d != null)) return; if (one == null ? four > 40 : !o) four = null;      // 80,000 lb is the legal limit anyway; a bridge with a limit for three axles that the state's own list doesn't have stays out
    if (!o) { if (four == null && a == null && d == null || down.has(st) && !hadUS.has(spot(b))) return; if (up.size && !b.posted && [...Object.keys(lists)].some(k => SOURCES[k].posted && SOURCES[k].st === st)) return; o = { ...b, fed: b, src: 'US', t2: null, t3: null, tc: null, warn: false }; got.set(b, o); FM.byNumber++; }
    if (four != null && (one != null && one === o.t3 || o.t3 == null)) o.t4 = four; else if (four != null && four < o.t3) { o.t4 = four; o.soft = true; }
    o.a = a; o.d = d; if (o.t4 != null || a != null || d != null) FM.limits++;
  });
  // a bridge beside it on the same road with another limit, or none: which one the route takes can't be told from a line on a map
  const mine = [...got.values()], sum = b => { const g = got.get(b), s = g ? [g.t2, g.t3, g.tc].join() : ''; return s === ',,' ? '' : s; }, rest = b => { const g = got.get(b); return g ? sum(b) + '|' + [g.t4 ?? g.t3, g.a, g.d].join() : ''; };
  mine.forEach(o => { if (o.last) { o.twin = o.last.twin; o.soft = o.last.soft; return; } const beside = around(o, 60 + Math.min(o.len / 2, 100)).filter(f => f !== o.fed && sameRoad(f, o)); o.twin = beside.some(f => sum(f) !== sum(o.fed)); o.soft = o.soft || beside.some(f => rest(f) !== rest(o.fed)); });
  // posted, tons not in any list we may use: only main roads that aren't freeways, with a rating under 20 metric tons
  const open = new Set(newer.open.map(x => x[0] + x[1]).filter(x => !up.has(x)).concat(hand.settled.map(x => x.state + x.id))), maybe = fed.filter(b => b.posted && !open.has(b.st + b.no) && !got.has(b) && MAIN.includes(b.cls) && !FREEWAY.includes(b.cls) && b.rating > 0 && b.rating < 20 && (!down.has(b.st) || hadRated.has(spot(b)))).map(b => ({ ...b, rated: Math.round(b.rating * TON * 10) / 10 }));
  return { mine, maybe, count };
}
function pack(list, rest) {
  let la = 0; return list.map(b => ({ ...b, la: Math.round(b.lat * 1e5), ln: Math.round(b.lng * 1e5) })).sort((a, b) => a.la - b.la || a.ln - b.ln).map(b => { const s = [(b.la - la).toString(36), b.ln.toString(36), b.len, b.under, b.over].concat(rest(b)).join('|'); la = b.la; return s; }).join('~');
}
/** The rarer limits, only written where a bridge has one: [tons with 4 axles, on a single axle, on a tandem, semis by axles, x when only these are in doubt]. Empty = the same as with 3 axles, or none. */
function extra(b) {
  const four = b.t4 != null && b.t4 !== b.t3, s = b.s && b.s.some(x => x != null && x !== b.tc) ? b.s.map(x => x ?? '-').join() : '', any = four || b.a != null || b.d != null || s;
  const l = !any ? [] : [four ? b.t4 : '', b.a ?? '', b.d ?? '', s, b.soft && !b.warn && !b.twin ? 'x' : '']; while (l.length && l[l.length - 1] === '') l.pop(); return l;
}
async function main() {
  const flag = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').split('=')[1], last = flag('last') ? JSON.parse(fs.readFileSync(flag('last'), 'utf8')) : { down: [], list: {} }, dir = process.argv.slice(2).find(a => !a.startsWith('--')), only = flag('only') ? flag('only').split(',') : null;
  const newer = only ? undefined : require('./bridge-updates.json'), hand = only ? undefined : require('./bridge-weight-signs.json');
  const keys = Object.keys(SOURCES).filter(k => SOURCES[k].on && (!only || only.includes(k))), lists = {}, dates = {};
  async function kept(name, make) { const f = dir && path.join(dir, name + '.json'); if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')); const v = { read: new Date().toISOString().slice(0, 10), data: await make() }; if (f) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)); } return v; }
  const [fed, ...own] = await Promise.all([kept('nbi', () => inventory([...new Set(keys.map(k => SOURCES[k].st).concat(newer ? newer.weights.map(w => w[0]) : []))]))].concat(keys.map(k => kept(k, SOURCES[k].read)))); keys.forEach((k, i) => { lists[k] = own[i].data; dates[k] = last.down.includes(k) ? (last.list.sources.find(s => s.name === SOURCES[k].name) || own[i]).read : own[i].read; });
  const { mine, maybe, count } = build(fed.data.rows, lists, newer, hand, last), v = x => x == null ? '' : x;
  if (newer) { keys.push('US'); SOURCES.US = { name: 'National Bridge Inventory 2026' }; dates.US = newer.sources.N.date; keys.push('SIGN'); SOURCES.SIGN = { name: 'Weight sign, read in Google Street View' }; dates.SIGN = hand.read; }
  const text = pack(mine, b => [keys.indexOf(b.src), v(b.t2), b.t3 === b.t2 ? '' : b.t3 == null ? '-' : b.t3, b.tc === b.t2 ? '' : b.tc == null ? '-' : b.tc, b.warn ? 'w' : b.twin ? 't' : '', ...extra(b)]), rated = pack(maybe, b => [b.rated]);
  const head = '/* Made by tools/gen-bridge-weights.js; see docs/BRIDGE_WEIGHTS.md. Bridges with a posted weight limit on main and collector roads: ' + mine.length + '.\n * Positions and names: US National Bridge Inventory (public domain), copy last edited ' + fed.data.date + '. Tons (US short tons): ' + keys.map(k => SOURCES[k].name + ', read ' + dates[k]).join('; ') + '.\n' +
    ' * text: latitude (steps) | longitude | length m | crosses | road | source | tons with 2 axles | 3 or more | combination | w only warns, t a twin beside it | rarely: tons with 4 axles | on a single axle | on a tandem axle | semis with 3, 4, 5 axles | x: only these rarer ones just warn.\n *   3 or more and combination: empty = the same as 2 axles, - = no limit for that kind.\n * rated: ' + maybe.length + ' posted bridges whose tons aren’t known, with the federal operating rating in short tons instead.\n * map: where the bridges are on the map and what it calls their road (docs/BRIDGE_MAP.md). © OpenStreetMap contributors, Open Database License 1.0; the other parts aren’t from it. */\n';
  const out = flag('out') || path.join(__dirname, '../assets/web/bridgeweights-data.js');
  console.log('with a limit of its own for 4 axles', mine.filter(b => b.t4 != null && b.t4 !== b.t3).length, '| only for 4 axles', mine.filter(b => b.t2 == null && b.t3 == null && b.tc == null && b.a == null && b.d == null).length, '| axle limits', mine.filter(b => b.a != null || b.d != null).length, '| without a gross limit', mine.filter(b => (b.a != null || b.d != null) && b.t2 == null && b.t3 == null && b.tc == null).length, '| semis by axles', mine.filter(b => extra(b)[3]).length);
  fs.writeFileSync(out, head + '(function(r){var d=' + JSON.stringify(require('./gen-bridge-map.js').attach('weights', { date: fed.data.date, sources: keys.map(k => ({ name: SOURCES[k].name, read: dates[k] })), text, rated })) + ";if(typeof module!=='undefined'&&module.exports)module.exports=d;else r.BRIDGE_WEIGHTS=d;})(typeof window==='undefined'?globalThis:window);\n");
  console.table(count); const c = f => mine.filter(f).length;
  console.log('bridges with tons', mine.length, '= main roads', c(b => MAIN.includes(b.cls)), '| combination under 40:', c(b => b.tc < 40 && b.tc), '| only warn', c(b => b.warn), '| twin', c(b => b.twin), '| not marked posted in the federal copy', c(b => !b.posted), '| tons unknown', maybe.length, '| bytes', fs.statSync(out).size, 'zipped', require('zlib').gzipSync(fs.readFileSync(out)).length);
}
module.exports = { SOURCES, build, lastRows, pdf, roadName, tons, washington, iowa, texas, extra };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
