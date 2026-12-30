// Makes tools/bridge-updates.json: what newer official lists say about bridges in the app's lists. Read by gen-low-bridges.js,
// gen-rail-bridges.js and gen-bridge-weights.js. Rules, sources, table per state: docs/BRIDGE_UPDATES.md.
// Run: node --max-old-space-size=8000 tools/gen-bridge-updates.js <cacheFolder> [2026 NBI GeoJSON files, or unzipped Excel files, to read in first]
//
// The older federal copy stays the base. An entry changes one bridge's number and names its source and date; delete it to undo it.
const fs = require('fs'), path = require('path');
const NBI = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services/NTAD_National_Bridge_Inventory/FeatureServer/0';
const OLD = 'OBJECTID,STATE_CODE_001,STRUCTURE_NUMBER_008,FEATURES_DESC_006A,FACILITY_CARRIED_007,FUNCTIONAL_CLASS_026,YEAR_BUILT_027,OPEN_CLOSED_POSTED_041,STRUCTURE_TYPE_043B,SERVICE_UND_042B,VERT_CLR_UND_REF_054A,VERT_CLR_UND_054B,VERT_CLR_OVER_MT_053,MIN_VERT_CLR_010,DATE_OF_INSPECT_090,STRUCTURE_LEN_MT_049,LATDD,LONGDD'.split(',');
const ST = { AL: 1, AK: 2, AZ: 4, AR: 5, CA: 6, CO: 8, CT: 9, DE: 10, DC: 11, FL: 12, GA: 13, HI: 15, ID: 16, IL: 17, IN: 18, IA: 19, KS: 20, KY: 21, LA: 22, ME: 23, MD: 24, MA: 25, MI: 26, MN: 27, MS: 28, MO: 29, MT: 30, NE: 31, NV: 32, NH: 33, NJ: 34, NM: 35, NY: 36, NC: 37, ND: 38, OH: 39, OK: 40, OR: 41, PA: 42, RI: 44, SC: 45, SD: 46, TN: 47, TX: 48, UT: 49, VT: 50, VA: 51, WA: 53, WV: 54, WI: 55, WY: 56, PR: 72 };
const NAME = Object.fromEntries(Object.entries(ST).map(([k, v]) => [v, k]));

/** Weight limits from the federal file: not for states with a list of their own (it is newer; Louisiana's and Virginia's signs show other tons than the file). */
const OWN_LIST = ['KY', 'PA', 'MN', 'IL', 'WI', 'KS', 'GA', 'AR', 'NY', 'NC', 'OR', 'CT', 'OK', 'MO', 'LA', 'VA', 'IA'];

const SOURCES = {
  N: { name: 'National Bridge Inventory 2026 (FHWA)', date: '2026-08-04', link: 'https://www.fhwa.dot.gov/bridge/nbi/nbi_data_2026.cfm' },
  C: { name: 'Connecticut DOT bridges', link: 'https://services1.arcgis.com/FCaUeJ5SOVtImake/arcgis/rest/services/CTDOT_Bridges/FeatureServer/0' },
  O: { name: 'Ohio DOT bridges', link: 'https://services1.arcgis.com/1AlElnGrgBM62OSj/arcgis/rest/services/View_Bridges_gdb/FeatureServer/0' },
  M: { name: 'Minnesota DOT bridges', link: 'https://webgis.dot.state.mn.us/65agsf1/rest/services/sdw_infra/BRIDGES/MapServer/0' },
  D: { name: 'District of Columbia bridge clearances', link: 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Transportation_WebMercator/MapServer/3' },
  P: { name: 'Pennsylvania DOT bridges', link: 'https://gis.penndot.pa.gov/gis/rest/services/opendata/pennsylvaniabridges/MapServer/0' },
  W: { name: 'Washington State DOT bridges', link: 'https://data.wsdot.wa.gov/arcgis/rest/services/Shared/BridgeData/MapServer/2' },
  K: { name: 'Oklahoma DOT bridges', link: 'https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OnSystem_Bridges/FeatureServer/0', also: 'https://services6.arcgis.com/RBtoEUQ2lmN0K3GY/arcgis/rest/services/OffSystem_Bridges/FeatureServer/0' },
  I: { name: 'Indiana DOT bridge clearances', link: 'https://gis.indot.in.gov/ro/rest/services/DOT/INDOT_RH_BRIDGE_CLEARANCE/MapServer/0' },
  Y: { name: 'Kentucky Transportation Cabinet bridges', link: 'https://services2.arcgis.com/CcI36Pduqd0OR4W9/arcgis/rest/services/Kentucky_Bridge_Locations_view/FeatureServer/0' },
  L: { name: 'Louisiana DOTD bridges', link: 'https://maps.dotd.la.gov/gdw/rest/services/Bridges/Bridge_Information/MapServer/0' },
  U: { name: 'Utah DOT bridges', link: 'https://maps.udot.utah.gov/central/rest/services/UDOT/UDOTBridgesOpenData/MapServer/0' },
  E: { name: 'Delaware DOT bridges', link: 'https://enterprise.firstmap.delaware.gov/arcgis/rest/services/Transportation/DE_Roadways_Main/FeatureServer/0' },
  A: { name: 'Iowa DOT bridges', link: 'https://gis.iowadot.gov/agshost/rest/services/Bridges_Structures/Bridges_Structures_SNBI/FeatureServer/3' },
  V: { name: 'Virginia DOT bridges', link: 'https://services.arcgis.com/p5v98VHDX9Atv3l7/arcgis/rest/services/VDOTBridgesCulverts_ec/FeatureServer/0' },
  S: { name: 'Kansas DOT vertical clearances', link: 'https://kanplan.ksdot.gov/arcgis_web_adaptor/rest/services/Structures/Vertical_Clearances/MapServer/0' },
  T: { name: 'Texas DOT bridges', link: 'https://services.arcgis.com/KTcxiTD9dsQw4r7Z/arcgis/rest/services/TxDOT_Bridges/FeatureServer/0' },
  R: { name: 'Colorado DOT vertical clearances', link: 'https://services.arcgis.com/yzB9WM8W0BO3Ql7d/arcgis/rest/services/Bridges_Vertical_Clearance/FeatureServer/0' },
  G: { name: 'Height signs on the bridge, seen in Google Street View', date: '2026-12-29', link: 'https://www.google.com/maps' }
};
const RR = /\bR\.?R\.?\b|RAIL ?ROAD|RIALROAD|RAILWAY|\bRLWY\b|BNSF|AMTRAK|\bCSXT?\b|CONRAIL|NORFOLK ?(&|AND)? ?S|\bNS\b|\bUPRR\b|\bMETRO ?RAIL\b/i;
/** What isn't a road a truck drives on. */
const NO_ROAD = /\bBIKE|\bPED|WALK|\bPATH\b|\bTRAIL|\bRIVER$|\bCREEK$|\bVENT\b|CONVE?YO?R|TUNNEL$/i;
const day = t => new Date(t - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const ffii = v => v > 400 && v < 3000 ? Math.floor(v / 100) + v % 100 / 12 : null, iso = t => t ? new Date(t).toISOString().slice(0, 10) : '';
const usDay = s => { const m = /^(\d+)\/(\d+)\/(\d{4})/.exec(s || ''); return m ? m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : ''; };
const feetIn = s => { const m = /^\s*(\d+)\s*'\s*(?:(\d+)\s*(?:"|''))?/.exec(s || ''); return m ? +m[1] + (+m[2] || 0) / 12 : 0; };
/** One state row -> {no, way: 'u' beneath | 'a' above its own deck, ft, lat, lng, u, o, rail, date} or null. known: only for bridges the federal file has, and beneath only where it has a road there;
 *  gaps: only where no height at all is known; clear: undated and with bridges that are long gone, so only for a bridge the federal file still has under that number and doesn't measure at 15 ft 1 in or more, and for tunnels, which it doesn't list; norail: its railroad bridges are read by gen-rail-bridges.js.
 *  less: cm the state already takes off its measured height; lane, freeway: of that road, when the list says so. A third item is what to ask the server for. */
const STATE = {
  CT: ['C', r => /Highway/.test(r.ServiceUnderBridgeDescription || '') && { no: r.BridgeStructureNumber, way: 'u', ft: r.MinVertClearanceUnderFt_NBI54B + (r.MinVertClearanceUnderIN_NBI54B || 0) / 12, u: r.FeatureCrossed_NBI6A, o: r.FacilityCarried_NBI7, rail: /^2/.test(r.ServiceOnBridgeDescription || ''), date: iso(r.InspectionDate_NBI90) }],
  OH: ['O', r => ({ no: r.SFN, way: 'u', ft: r.MINVRT_UND, u: RR.test(r.INVENT_FEA) || /^UNDER/.test(r.INVENT_FEA) ? '' : r.INVENT_FEA, o: r.STR_LOC_CA, rail: RR.test(r.STR_LOC_CA), date: iso(r.INSP_DT) })],
  MN: ['M', r => { const m = /^(.*?) under (.*)$/i.exec(r.RECORD_DESC || ''); return m && r.SERVICE_CODE === 'H' && { no: r.BRIDGE_NUMBER, way: 'u', ft: r.VERTICAL_CLR_RD1_FEET, u: m[1], o: m[2], rail: /RAILROAD/.test(m[2]) && !/HIGHWAY/.test(m[2]), date: '' }; }],
  DC: ['D', r => { const m = /^(.*?) over (.*)$/i.exec(r.STRUCNAME || ''); return { no: String(r.BRKEY).replace(/-RR$/, ''), way: 'u', ft: r.VCLEARANCE, u: m ? m[2] : '', o: m ? m[1] : r.STRUCNAME, rail: RR.test(r.STRUCNAME) && !/formerly|footbridge/i.test(r.STRUCNAME) || /-RR$/.test(r.BRKEY) && !/footbridge/i.test(r.STRUCNAME), date: iso(r.LAST_EDITED_DATE) }; }],
  WA: ['W', r => r.FeatureType === 'H' && r.FeatureLocation === 'B' && { no: String(r.StructureId).padEnd(15, '0'), way: 'u', ft: ffii(r.MinVertClrncUnderBridge), lat: r.Latitude, lng: r.Longitude, u: r.FeatureName, o: r.StructureName, rail: r.Owner === 'Railroad' || RR.test(r.StructureName), date: iso(r.InspectionDate) }],
  // ON_UNDER 2 is a bridge over a state road that isn't the state's own, mostly railroads. Measured heights are feet and inches (1407), the others feet
  OK: ['K', r => { const no = (r.NBI_NO + '0000000000').padStart(15, '0'), ft = ffii(+r.MIN_MEASUR), under = / UND(ER)?$/.test((r.FEATURE_IN || '').trim()), at = { no, lat: r.LATITUDE_DD, lng: r.LONGITUDE_DD, u: r.FEATURE_IN, o: r.FACILITY_C, date: '', rail: RR.test(r.FACILITY_C) };
    return r.ON_UNDER === '2' ? { ...at, way: 'u', ft: ft || r.VERT_CL_IN } : r.ON_UNDER === '1' && (under ? ft && { ...at, way: 'u', ft } : !RR.test(r.FACILITY_C) && { ...at, way: 'a', ft: r.VERT_CL_IN, known: true }); }],
  PA: ['P', r => ({ no: r.BRKEY, way: 'a', ft: r.VCLROVER, u: r.FEATINT, o: r.FACILITY, date: iso(r.INSPDATE), known: true })],
  // one row a direction and road beneath; the lowest counts
  IN: ['I', r => ({ no: r.NBITEXT || r.NBI_NUMBER, way: 'u', ft: r.MIN_VERT_C, u: r.FEAT_CROSS, o: r.BRIDGE_ID, date: iso(r.DATE_EDITED), known: true })],
  KY: ['Y', r => ({ no: r.BR_BRIDGEID, way: 'u', ft: r.HWY_MINVERTICALCLEARANCE, u: r.RT_DESCR, o: r.BR_FACILITYCARRIED, date: iso(r.BRINSP_DATECOMPLETED), known: true }), { where: 'HWY_MINVERTICALCLEARANCE>0', outFields: 'BR_BRIDGEID,HWY_MINVERTICALCLEARANCE,RT_DESCR,BR_FACILITYCARRIED,BRINSP_DATECOMPLETED' }],
  LA: ['L', r => r.RefVerticalClearance === 'H' && { no: r.StructureNumber, way: 'u', ft: r.VerticalClearanceUnder, u: r.FeatureIntersected, o: r.FacilityCarried, rail: r.ServiceOnBridge == 2, date: iso(r.LastInspectionDate_UTC), known: true }],
  UT: ['U', r => !/NLIS/.test(r.OWNER_NAME || '') && { no: r.STRUCTURE_NUMBER, way: 'u', ft: r.MIN_VERT_CLEARANCE_UNDER, u: '', o: r.FACILITY, date: iso(r.INSPECTION_DATE), known: true }],
  DE: ['E', r => /Highway/.test(r.UNDERCLR_FEATURE_DESC || '') && { no: r.BRIDGE_ID, way: 'u', ft: r.MIN_VERT_FT_UNDER_RDWAY, u: r.FEATURE_INTRSCTD, o: r.FACILITY_CARRIED, date: '', known: true }],
  // a row a road, in the new federal format, straight from the inspectors' system every night
  IA: ['A', r => /^[BC]$/.test(r.BF02) && { no: r.BID01, way: r.BF02 === 'B' ? 'u' : 'a', ft: r.BH13, lane: r.BH12, freeway: r.BF02 === 'B' && /^[12]$/.test(r.BH01), u: r.BF03, o: '', date: iso(r.last_edited_date), known: true }, { where: "BF01 LIKE 'H%'", outFields: 'BID01,BF01,BF02,BF03,BH01,BH12,BH13,last_edited_date', returnGeometry: 'false' }],
  VA: ['V', r => ({ no: r.FEDERAL_STRUCTURE_ID, way: 'u', ft: feetIn(r.VERTICAL_CLEARANCE_UNDER), less: 7.62, u: r.FEATURES_INTERSECTED, o: r.FACILITY, date: iso(r.INSPDATE), known: true }), { where: "STRUCTURE_LOCATION_TYPE_CD='MST'", outFields: 'FEDERAL_STRUCTURE_ID,FACILITY,FEATURES_INTERSECTED,INSPDATE,VERTICAL_CLEARANCE_UNDER' }],
  KS: ['S', r => { const l = [1, 2, 3, 4, 5, 6].map(i => feetIn(r['VERT_CLEAR' + i])).filter(x => x > 0); return l.length && { no: r.STR_BRIDGE_ID, way: 'u', ft: Math.min(...l), less: 10.16, u: r.FTCR_DESCR, o: r.FUNC_DESCR, date: '', known: true }; }],
  // the owner's decision of 2026-12-24: only for what no other list has. 2 = a railroad on top, 3 = people on foot, 5 and up = a road and something else
  TX: ['T', r => { const at = { no: r.BRDG_ID, lat: +r.LAT_DD || undefined, lng: +r.LONG_DD || undefined, u: (r.FEAT_INTSECTD || '').trim(), o: (r.FACLTY_CARRD_BY_STRUC || '').trim(), date: usDay(r.INSPT_DT), gaps: true }, on = r.SRVS_TYPE_ON_BRDG;
    return r.REF_FEAT_MIN_VERT_CLRNC === 'H' && r.MIN_VERT_UNDR_CLRNC_FT > 0 ? { ...at, way: 'u', ft: r.MIN_VERT_UNDR_CLRNC_FT, rail: on === '2', freeway: on === '2' && /^(01|11|12)$/.test(r.INV_RTE_FUNCL_CLASS) } : /^[14-8]$/.test(on) && { ...at, way: 'a', ft: r.MIN_VERT_CLEAR_DECK_FT }; },
    { outFields: 'BRDG_ID,LAT_DD,LONG_DD,FEAT_INTSECTD,FACLTY_CARRD_BY_STRUC,INSPT_DT,SRVS_TYPE_ON_BRDG,REF_FEAT_MIN_VERT_CLRNC,MIN_VERT_UNDR_CLRNC_FT,MIN_VERT_CLEAR_DECK_FT,INV_RTE_FUNCL_CLASS' }],
  // The minimum is often the shoulder under an arch: over I-25 at Speer Boulevard the list has 12 ft 8 in, the signs 12-5 over the shoulder and 14-6 over the left lane. The maximum tells the two apart.
  // "A over B": B is the road beneath, whatever highway the row is filed under. Tunnels have no "over".
  CO: ['R', r => { const t = r.Feature_intersected || '', m = /^(.*?) over (.*)$/i.exec(t), hw = (r.Highway_Type_and_Number || '').replace('-', ' '), at = { no: r.Bridge_Name, way: 'u', ft: r.Minimum_Clearance__inches_ / 12, lane: r.Maximum_Clearance__inches_ / 12, date: '', clear: true, norail: true };
    if (/tunnel/i.test(t)) { const under = m ? m[2] : hw; return { ...at, tunnel: true, u: under, o: m ? m[1] : t }; } if (!m || /\b(RVR|RIVER|CREEK)\b/i.test(m[2])) return null;
    return { ...at, u: m[2], o: m[1], rail: RR.test(m[1]), freeway: /^I[ -]?\d/.test(m[2]) }; }]
};
/** Signs read one at a time, for bridges where the lists disagree. The lowest one over a lane, not the ones over the shoulder. [state, number, ft, in, month of the picture]. All signs: docs/BRIDGE_UPDATES.md. */
const SEEN = [['CO', 'E-16-EW', 14, 6, '2026-08'], ['CO', 'E-16-EO', 14, 6, '2026-08'], ['CO', 'F-16-DA', 14, 6, '2026-08'], ['CO', 'F-16-UA', 14, 0, '2025-06'], ['CO', 'D-20-G_MINOR', 13, 10, '2026-04'],
  ['NJ', '0917157', 13, 6, '2025-10'], ['NJ', '0917158', 13, 6, '2026-08'], ['NJ', '0917159', 13, 6, '2026-08'], ['NJ', '0917160', 13, 6, '2025-10'], ['NJ', '0917161', 13, 6, '2026-08']];      // NJ 495 eastbound to the Lincoln Tunnel, left lane

const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(u, q) { for (let i = 0; ; i++) try { const j = await (await fetch(u + '?' + new URLSearchParams({ f: 'json', ...q }), { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(90000) })).json(); if (j.error) throw Error(JSON.stringify(j.error)); return j; } catch (e) { if (i > 3) throw e; await wait(4000); } }
async function layer(u, more) {
  const m = await get(u, {}), oid = m.fields.find(f => f.type === 'esriFieldTypeOID').name, n = Math.min(m.maxRecordCount || 1000, 2000), rows = [];
  for (let at = 0; ; await wait(200)) { const j = await get(u + '/query', { where: '1=1', outFields: '*', outSR: 4326, orderByFields: oid, resultOffset: at, resultRecordCount: n, ...more }); rows.push(...j.features.map(f => { const g = f.centroid || f.geometry || {}, p = (g.rings || g.paths || [])[0]; return { ...f.attributes, _x: g.x ?? (p && p[0][0]), _y: g.y ?? (p && p[0][1]) }; })); at += j.features.length; if (!j.features.length || j.features.length < n && !j.exceededTransferLimit) return rows; }
}

/** The 2026 file (new SNBI fields, 1.7 GB) piece by piece into one short line a bridge. Field names come bare or with a table in front. */
function slim(src, out) {
  return new Promise((done, fail) => {
    const s = fs.createReadStream(src, { highWaterMark: 1 << 20, encoding: 'utf8' }), o = fs.createWriteStream(out), RE = /\{\s*"type"\s*:\s*"Feature"\s*,/; let buf = '', n = 0, bad = 0;
    const pick = (x, k) => { for (const q in x) if (q === k || q.endsWith('_' + k)) return x[q]; return null; };
    const one = t => {
      let j = null; for (let k = t.lastIndexOf('}'), i = 0; k > 0 && i < 4 && !j; k = t.lastIndexOf('}', k - 1), i++) try { j = JSON.parse(t.slice(0, k + 1)); } catch (e) { }
      if (!j) { bad++; return; } const q = j.properties; n++;
      o.write(JSON.stringify({ s: pick(q, 'BL01'), id: pick(q, 'BID01'), pv: pick(q, 'BID03'), la: pick(q, 'BL05'), ln: pick(q, 'BL06'), yb: pick(q, 'BW01'), len: pick(q, 'BG02'), ins: (q.Inspections || []).map(x => String(pick(x, 'BIE03') || pick(x, 'BIE02') || '')).sort().pop(),
        ps: (q.PostingStatuses || []).map(x => [pick(x, 'BPS02') || '', pick(x, 'BPS01')]).sort().pop() || null, ep: (q.PostingEvaluations || []).map(x => [pick(x, 'BEP01'), pick(x, 'BEP03'), pick(x, 'BEP04')]), sp: (q.SpanSets || [])[0] && pick(q.SpanSets[0], 'BSP06'), wk: (q.Works || []).filter(x => pick(x, 'BW03') !== '0' && pick(x, 'BW02') >= 2023).map(x => [pick(x, 'BW02'), pick(x, 'BW03')]),
        f: (q.Features || []).map(x => [pick(x, 'BF01'), pick(x, 'BF02'), pick(x, 'BF03'), pick(x, 'BH01'), pick(x, 'BH12'), pick(x, 'BH13')]) }) + '\n');
    };
    s.on('data', d => { buf += d; for (;;) { const a = buf.search(RE); if (a < 0) break; const m = buf.slice(a + 10).search(RE); if (m < 0) { if (a) buf = buf.slice(a); break; } one(buf.slice(a, a + 10 + m)); buf = buf.slice(a + 10 + m); } });
    s.on('end', () => { if (buf) one(buf); o.end(() => { console.log(src, n, 'bridges,', bad, 'unreadable'); done(); }); }); s.on('error', fail);
  });
}

/** The same from FHWA's Excel file of one state, unzipped into a folder: a sheet a table, joined by the bridge number. */
async function slimBook(dir, out) {
  const table = async (n, want) => {
    const rows = [], names = []; let buf = '';
    for await (const d of fs.createReadStream(path.join(dir, 'xl/worksheets/sheet' + n + '.xml'), { encoding: 'utf8', highWaterMark: 1 << 22 })) {
      buf += d; let e; while ((e = buf.indexOf('</row>')) >= 0) {
        const c = {}; for (const m of buf.slice(0, e).matchAll(/<c r="([A-Z]+)\d+"[^>]*>(?:<is>)?<(?:t|v)[^>]*>([^<]*)</g)) c[m[1]] = m[2].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); buf = buf.slice(e + 6);
        if (!names.length) { const h = Object.entries(c).map(([k, v]) => [k, v.split('_').pop()]); if (h.some(x => x[1] === 'BID01')) names.push(...h); continue; } const o = {}; names.forEach(([k, v]) => { if (want.includes(v) && c[k] !== undefined) o[v] = c[k]; }); rows.push(o);
      }
    } return rows;
  };
  const of = async (n, want) => { const m = new Map(); (await table(n, ['BID01'].concat(want))).forEach(x => (m.get(x.BID01) || m.set(x.BID01, []).get(x.BID01)).push(x)); return id => m.get(id) || []; }, N = v => v === undefined || v === '' ? null : +v, D = v => /^\d{5}$/.test(v) ? new Date((v - 25569) * 864e5).toISOString().slice(0, 10).replace(/-/g, '') : v || '';      // Excel counts days
  const all = await table(1, ['BL01', 'BID01', 'BID03', 'BL05', 'BL06', 'BW01', 'BG02']), F = await of(3, ['BF01', 'BF02', 'BF03', 'BH01', 'BH12', 'BH13']), I = await of(5, ['BIE02', 'BIE03']), P = await of(6, ['BSP06']), E = await of(7, ['BEP01', 'BEP03', 'BEP04']), S = await of(8, ['BPS01', 'BPS02']), W = await of(10, ['BW02', 'BW03']);
  fs.writeFileSync(out, all.map(q => JSON.stringify({ s: N(q.BL01), id: q.BID01, pv: q.BID03, la: N(q.BL05), ln: N(q.BL06), yb: N(q.BW01), len: N(q.BG02), ins: I(q.BID01).map(x => D(x.BIE03 || x.BIE02)).sort().pop(), ps: S(q.BID01).map(x => [D(x.BPS02), x.BPS01]).sort().pop() || null, ep: E(q.BID01).map(x => [x.BEP01, x.BEP03, x.BEP04]), sp: (P(q.BID01)[0] || {}).BSP06,
    wk: W(q.BID01).filter(x => x.BW03 !== '0' && +x.BW02 >= 2023).map(x => [+x.BW02, x.BW03]), f: F(q.BID01).map(x => [x.BF01, x.BF02, x.BF03, x.BH01, N(x.BH12), N(x.BH13)]) })).join('\n') + '\n'); console.log(dir, all.length, 'bridges');
}

const num = s => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, ''), cmFt = ft => Math.floor(ft * 30.48 + 1e-6), cmM = m => Math.floor(m * 100 + 1e-6);
const words = s => String(s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length > 1), alike = (a, b) => { const x = words(a), y = new Set(words(b)); return x.length && y.size ? x.filter(w => y.has(w)).length / Math.min(x.length, y.size) : 0; };
const dist = (a, b, c, d) => Math.hypot((a - c) * 110574, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
const clean = (s, n) => String(s || '').replace(/^\d* ?\| /, '').replace(/[|~\\'"\s?]+/g, ' ').trim().slice(0, n || 30);
const LIMIT = 460, SAME = 5, SURE = 35, LEAST = 150;
/**
 * was: cm in the list now (null: none, or 15 ft 1 in and more); b: the newer one {cm, lane, later, worked, open: a road without a height, whole: whole feet only, freeway: beneath}
 * -> {now} or {keep: why} or {} when they agree. Never raises on a doubt.
 */
function decide(was, b, across) {
  const low = was != null && was < LIMIT;
  if (b.whole && was != null && was >= b.cm - 1 && was < b.cm + 31) return {};      // 14 ft can be 14 ft 11 in: the older number is finer
  if (low && Math.abs(b.cm - was) <= SAME) return {};
  if (b.cm < LEAST) return { keep: 'under 5 ft: a mistake' };
  // the new file counts shoulders: I-95 in Rhode Island has 13.1 ft at the edge and 15.2 ft in the lane
  if (!across && b.freeway && b.lane >= 426 && b.cm < (low ? was : 426)) return { keep: 'a freeway, low only at the edge' };
  if (!low) { if (b.cm >= LIMIT || was != null && was - b.cm <= SAME) return {}; if (!across && b.freeway && b.cm < (was == null ? 411 : 426)) return { keep: 'a freeway under 14 ft that the older copy doesn’t have: likely a mistake' }; if (!across && b.lane >= LIMIT && b.lane - b.cm > 50) return { keep: 'only the edge of the road is low' }; return { now: b.cm }; }
  if (b.cm < was) return !across && was - b.cm > 30 && b.lane >= was - 10 ? { keep: 'much lower at the edge, the lane is as before' } : { now: b.cm };
  if (!b.later) return { keep: 'higher, but not measured later' };
  if (b.open) return { keep: 'higher, but one road beneath has no height' };
  if (b.cm - was > SURE && !b.worked) return { keep: 'much higher, no work on the bridge listed' };
  return { now: b.cm };
}
/** A sign with several limits is one entry in the federal file: "G|A|D" with "16|8|8". -> one entry a limit. Limits on speed, lanes, vehicles and kinds (S, L, V, C) have no number: "T|L" with "28" is T 28. */
const apart = ep => ep.flatMap(e => { let k = String(e[1] || '').split('|'), v = String(e[2] == null ? '' : e[2]).split('|'); if (k.length !== v.length) { k = k.filter(x => x && !/[SLVC]/.test(x)); v = v.filter(Boolean); } return k.length === v.length ? k.map((x, i) => [e[0], x, v[i]]) : []; });
/** Tons on the sign for ordinary trucks. Only gross (G) and truck (T) limits; emergency vehicles and single trucks with 4 axles or more aren't used. */
function signs(ep) {
  const G = apart(ep).filter(e => (e[1] === 'G' || e[1] === 'T') && +e[2] >= 1 && +e[2] <= 80), t = c => G.filter(e => c.includes(e[0])).map(e => +e[2]), least = l => l.length ? Math.min(...l) : null;
  const t3 = least(t(['3'])), tc = least(t(['3S2', '3-3'])); if (t3 == null && tc == null) return null;
  return G.every(e => e[1] === 'G' && +e[2] === +G[0][2]) && t3 != null && tc != null ? [t3, t3, tc] : [null, t3, tc];      // the same gross limit for all is for everyone
}

/**
 * Iowa names its own legal trucks: S4 a straight truck, 3S3A, 3S3B and S4S3 semis, S5-2 and 3-3 trucks with a full trailer. Read by the usual names alone, only the 3-3 limit
 * was found, and a semi's is often lower. No kind of sign (blank) is common in rows carried over from the old format. mixed: another state's bridge has the same number, so only names no other state uses.
 * -> [single trucks, combinations] or null. A number for single trucks and none for the others is a limit for everyone (of these signs with a known kind, nearly all are gross limits), unless the sign shows truck shapes (T).
 */
function iowaSigns(ep, mixed) {
  const G = apart(ep).filter(e => /^[GT]?$/.test(e[1]) && +e[2] >= 1 && +e[2] <= 80), least = c => { const l = G.filter(e => c.includes(e[0])).map(e => +e[2]); return l.length ? Math.min(...l) : null; };
  const one = least(['S4'].concat(mixed ? [] : ['3'])), tc = least(['3S3A', '3S3B', 'S4S3', 'S5-2'].concat(mixed ? [] : ['3S2', '3-3'])); return one == null && tc == null ? null : [one, tc == null && !G.some(e => e[0] === 'S4' && e[1] === 'T') ? one : tc];
}

function build(old, fresh, states, railAt) {
  const F = Object.fromEntries(old.f.map((k, i) => [k, i])), v = (r, k) => r[F[k]], shared = new Map(), at = new Map(), T = {}, out = { heights: [], rail: [], weights: [], open: [], replaced: [], kept: [], texas: {}, iowa: {} };
  fresh.forEach(r => { (shared.get(r.id) || shared.set(r.id, new Set()).get(r.id)).add(r.s); at.set(r.s + '|' + num(r.id), r); }); fresh.forEach(r => { const k = r.s + '|' + num(r.pv); if (num(r.pv) && !at.has(k)) at.set(k, r); });
  const tally = s => T[s] = T[s] || { low: 0, lower: 0, higher: 0, kept: 0, same: 0, noHeight: 0, notFound: 0, elsewhere: 0, added: 0, closed: 0, rebuilt: 0, stateChanged: 0, stateAdded: 0, rail: 0, tons: 0, opened: 0, newest: '' };
  // the national file mixes up bridges of two states with the same number: only the piece with this bridge's own road names counts
  const own = (r, o) => { const g = []; r.f.forEach(x => { if (!g.length || x[0] === 'H01' && g[g.length - 1].some(y => y[0] === 'H01')) g.push([]); g[g.length - 1].push(x); }); const l = g.filter(x => x.some(y => y[1] === 'C' && alike(y[2], v(o, 'FACILITY_CARRIED_007')) >= .5) && x.some(y => y[1] !== 'C' && alike(y[2], v(o, 'FEATURES_DESC_006A')) >= .5)); return l.length === 1 ? l[0] : null; };
  const roads = (f, way) => { const l = f.filter(x => x[0] && x[0][0] === 'H' && x[1] === (way === 'u' ? 'B' : 'C')), h = l.filter(x => x[5] > 0).sort((a, b) => a[5] - b[5])[0]; return h && { cm: h[5] >= 99 ? 9999 : cmFt(h[5]), lane: h[4] > 0 ? h[4] >= 99 ? 9999 : cmFt(h[4]) : null, name: h[2], freeway: h[3] === '1' || h[3] === '2', open: l.some(x => !(x[5] > 0)), whole: h[5] === Math.round(h[5]) }; };
  const now = new Map(), known = new Map(), lows = new Map(), put = (la, ln, cm) => { const k = Math.floor(la * 500) + ',' + Math.floor(ln * 500); (lows.get(k) || lows.set(k, []).get(k)).push([la, ln, cm]); };
  const beside = (la, ln, cm) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if ((lows.get((Math.floor(la * 500) + i) + ',' + (Math.floor(ln * 500) + j)) || []).some(b => dist(la, ln, b[0], b[1]) < 100 && Math.abs(b[2] - cm) <= 10)) return true; return false; };
  const kindOf = sp => /^T02/.test(sp) ? '10' : /^L01/.test(sp) ? '13' : /^L0/.test(sp) ? '14' : /^M/.test(sp) ? '16' : '02';
  const entry = (src, way, s, no, was, cm, lane, date, la, ln, len, u, o, kind) => [src, way, String(s).padStart(2, '0'), no, was, cm, way === 'a' && lane ? Math.min(lane, 9999) : null, date].concat(was != null && was < LIMIT ? [] : [+(+la).toFixed(5), +(+ln).toFixed(5), len, clean(u), clean(o)], way === 'a' && !(was != null && was < LIMIT) ? [kind] : []);

  for (const o of old.r) {
    const s = +v(o, 'STATE_CODE_001'), no = String(v(o, 'STRUCTURE_NUMBER_008')).trim(), r = at.get(s + '|' + num(no)), d090 = String(v(o, 'DATE_OF_INSPECT_090') || '').padStart(4, '0'), then = d090 === '0000' ? '' : '20' + d090.slice(2) + d090.slice(0, 2);
    known.set(s + '|' + num(no), no); if (r) known.set(s + '|' + num(r.id), no);
    const near = r && dist(r.la, r.ln, v(o, 'LATDD'), v(o, 'LONGDD')) < 500, f = near && (shared.get(r.id).size === 1 ? r.f : own(r, o)), later = r && String(r.ins || '').replace(/-/g, '').slice(0, 6) > then, worked = r && (r.yb > v(o, 'YEAR_BUILT_027') && r.yb >= 2022 || (r.wk || []).length > 0);
    for (const way of ['u', 'a']) {
      const m = way === 'u' ? v(o, 'VERT_CLR_UND_REF_054A') === 'H' ? v(o, 'VERT_CLR_UND_054B') : 0 : v(o, 'VERT_CLR_OVER_MT_053'), was = m > 0 ? cmM(m) : null, low = was != null && was < LIMIT, t = tally(s), key = s + way + num(no);
      if (low) { t.low++; put(v(o, 'LATDD'), v(o, 'LONGDD'), was); } now.set(key, was); if (!f) { if (low) t[r ? 'elsewhere' : 'notFound']++; continue; }
      if (low && r.ps && r.ps[1] === 'C') t.closed++; if (low && r.yb > v(o, 'YEAR_BUILT_027') && r.yb >= 2023) t.rebuilt++; if (low && (r.ins || '') > t.newest) t.newest = r.ins;
      const h = roads(f, way); if (!h) { if (low) t.noHeight++; continue; }
      const e = decide(was, { ...h, later, worked, whole: s === ST.NY && h.whole }, way === 'a');
      if (e.keep) { if (low) t.kept++; out.kept.push(['N', way, String(s).padStart(2, '0'), no, was, h.cm, e.keep]); continue; } if (e.now == null) { if (low) t.same++; continue; }
      t[!low ? 'added' : e.now < was ? 'lower' : 'higher']++; now.set(key, e.now); if (e.now < LIMIT) put(v(o, 'LATDD'), v(o, 'LONGDD'), e.now);
      out.heights.push(entry('N', way, s, no, was, e.now, h.lane, r.ins || '', v(o, 'LATDD'), v(o, 'LONGDD'), Math.round(v(o, 'STRUCTURE_LEN_MT_049') || 0), way === 'u' ? h.name || v(o, 'FEATURES_DESC_006A') : v(o, 'FEATURES_DESC_006A'), v(o, 'FACILITY_CARRIED_007'), v(o, 'STRUCTURE_TYPE_043B')));
    }
    if (s === ST.IA && near && +v(o, 'FUNCTIONAL_CLASS_026') % 10 !== 9 && !['08'].includes(v(o, 'FUNCTIONAL_CLASS_026'))) { const w = iowaSigns(r.ep, shared.get(r.id).size > 1); if (w) out.iowa[no] = [...w, String(r.ins || ''), shared.get(r.id).size === 1 && r.ps ? r.ps[1] : '']; }      // the status only counts for bridges Iowa's live table doesn't have
    // weight limits: the same bridge, with a sign that is up
    if (!r || !near || shared.get(r.id).size > 1 || !r.ps) continue; const st = NAME[s], posted = v(o, 'OPEN_CLOSED_POSTED_041') === 'P';
    if (posted && r.ps[1] === 'PO' && ['02', '06', '14', '16'].includes(v(o, 'FUNCTIONAL_CLASS_026'))) { out.open.push([String(s).padStart(2, '0'), no, String(r.ps[0] || r.ins)]); tally(s).opened++; }
    const c = +((r.f.find(x => x[1] === 'C' && x[0] && x[0][0] === 'H') || [])[3]); if (!/^PP/.test(r.ps[1] || '') || OWN_LIST.includes(st) || !(c >= 1 && c <= 5)) continue;
    const w = signs(r.ep); if (w) { out.weights.push([String(s).padStart(2, '0'), no, String(r.ps[0] || r.ins), ...w, +(+v(o, 'LATDD')).toFixed(5), +(+v(o, 'LONGDD')).toFixed(5), Math.round(v(o, 'STRUCTURE_LEN_MT_049') || 0), clean(v(o, 'FEATURES_DESC_006A'), 24), clean(v(o, 'FACILITY_CARRIED_007'), 40)]); tally(s).tons++; }
  }
  // which signs of Texas are for ordinary trucks: its own list doesn't say
  const signed = new Set(old.r.filter(o => +v(o, 'STATE_CODE_001') === ST.TX && v(o, 'OPEN_CLOSED_POSTED_041') === 'P').map(o => num(v(o, 'STRUCTURE_NUMBER_008'))));
  fresh.forEach(r => { if (r.s !== ST.TX || shared.get(r.id).size > 1) return; const e = apart(r.ep).filter(x => x[1] && +x[2]); if (e.length) out.texas[r.id.trim()] = e.some(x => ['3', '3S2', '3-3'].includes(x[0])) ? 'o' : 'x'; else if (r.ps && r.ps[1] === 'PO' && signed.has(num(r.id))) out.texas[r.id.trim()] = 'n'; });
  // Missouri's list of 2018 is older than some of its bridges: a new one stands there now, without a sign
  const built = fresh.filter(r => r.s === ST.MO && r.yb >= 2019 && r.ps && !/^(PP|C)/.test(r.ps[1] || ''));
  for (const o of old.r) if (+v(o, 'STATE_CODE_001') === ST.MO && v(o, 'OPEN_CLOSED_POSTED_041') === 'P') {
    const no = String(v(o, 'STRUCTURE_NUMBER_008')).trim(), r = at.get(ST.MO + '|' + num(no)); if (r && num(r.id) === num(no)) continue;      // the old bridge is still there
    const n = built.find(b => dist(b.la, b.ln, v(o, 'LATDD'), v(o, 'LONGDD')) < 100 && b.f.some(x => x[1] === 'C' && alike(x[2], v(o, 'FACILITY_CARRIED_007')) >= .5) && b.f.some(x => x[1] === 'B' && alike(x[2], v(o, 'FEATURES_DESC_006A')) >= .5)); if (n) out.replaced.push(['29', no, String(n.yb), n.id]);
  }
  // bridges the older copy doesn't have at all
  for (const r of fresh) if (!known.has(r.s + '|' + num(r.id)) && shared.get(r.id).size === 1) for (const way of ['u', 'a']) {
    const h = roads(r.f, way); if (!h || h.cm >= LIMIT || beside(r.la, r.ln, h.cm)) continue; const e = decide(null, h, way === 'a'); if (e.now == null) { out.kept.push(['N', way, String(r.s).padStart(2, '0'), r.id, null, h.cm, e.keep]); continue; }
    const c = r.f.find(x => x[1] === 'C') || [], b = r.f.find(x => x[1] === 'B') || []; tally(r.s).added++; put(r.la, r.ln, h.cm); now.set(r.s + way + num(r.id), h.cm);
    out.heights.push(entry('N', way, r.s, r.id, null, h.cm, h.lane, r.ins || '', r.la, r.ln, Math.round((r.len || 0) * .3048), way === 'u' ? h.name : b[2], c[2], kindOf(r.sp || '')));
  }
  // the states' own lists, newer still: lower counts, higher is only noted; railroad bridges go to the railroad list
  for (const k in STATE) if (states[k]) {
    const [src, row] = STATE[k], s = ST[k], t = tally(s);
    for (const raw of states[k]) {
      const r = row(raw); if (!r || !(r.ft > 0) || r.ft >= 60) continue; r.no = known.get(s + '|' + num(r.no)) || String(r.no); const cm = cmFt(r.ft), fr = at.get(s + '|' + num(r.no)), la = r.lat ?? raw._y ?? (fr && fr.la), ln = r.lng ?? raw._x ?? (fr && fr.ln), key = s + r.way + num(r.no), was = now.has(key) ? now.get(key) : undefined;
      if (r.rail && la && railAt(la, ln)) { if (cm > 200 && !r.norail) { out.rail.push([src, +(+la).toFixed(5), +(+ln).toFixed(5), cm, clean(r.u, 28), r.date || states.read[k]]); t.rail++; } continue; }
      if (cm >= LIMIT && !(was < LIMIT)) continue; if (was === undefined && (!la || r.known || beside(la, ln, cm))) continue; if (!(was < LIMIT) && r.way === 'u' && (NO_ROAD.test(r.u) || RR.test(r.u))) continue;
      if (r.gaps && was != null || r.clear && was >= LIMIT) continue;
      if (r.clear && !r.tunnel) { if (!fr || num(fr.id) !== num(r.no)) continue; const h = roads(fr.f, 'u'); if (h && h.cm >= LIMIT) continue; }
      if (r.less && was != null && was - cm <= r.less + SAME) continue;
      const fh = (r.known || r.clear || r.gaps) && r.way === 'u' && fr && shared.get(fr.id).size === 1 ? roads(fr.f, 'u') : null;      // what the federal file knows about the road beneath
      if (r.known && r.way === 'u' && was == null && fr && !fr.f.some(x => x[0] && x[0][0] === 'H' && x[1] === 'B')) { out.kept.push([src, r.way, String(s).padStart(2, '0'), r.no, null, cm, 'no road beneath in the federal file']); continue; }
      const e = decide(was === undefined ? null : was, { cm, lane: r.lane ? cmFt(Math.min(r.lane, 99)) : fh ? fh.lane : null, freeway: r.freeway || !!(fh && fh.freeway), later: false }, r.way === 'a'); if (e.keep) { out.kept.push([src, r.way, String(s).padStart(2, '0'), r.no, was ?? null, cm, e.keep]); continue; } if (e.now == null) continue;
      const i = out.heights.findIndex(x => x[2] === String(s).padStart(2, '0') && x[1] === r.way && num(x[3]) === num(r.no)); t[was < LIMIT ? 'stateChanged' : 'stateAdded']++; now.set(key, cm); if (la) put(la, ln, cm);
      if (i >= 0 && Math.abs(cm - out.heights[i][4]) <= SAME) { out.kept.push(['N', r.way, out.heights[i][2], r.no, out.heights[i][4], out.heights[i][5], 'higher, but the state’s own list still has the old height']); t.higher--; t.kept++; t.stateChanged--; now.set(key, out.heights[i][4]); out.heights.splice(i, 1); }
      else if (i >= 0) { const x = out.heights[i]; x[0] = src; x[5] = cm; x[7] = r.date || states.read[k]; } else if (was < LIMIT || la) out.heights.push(entry(src, r.way, s, r.no, was ?? null, cm, null, r.date || states.read[k], la, ln, 0, r.u, r.o, '02'));
    }
  }
  for (const [k, no, ft, inch, date] of SEEN) {
    const s = ST[k], st = String(s).padStart(2, '0'), key = s + 'u' + num(no), was = now.get(key), cm = cmFt(ft + inch / 12), i = out.heights.findIndex(x => x[2] === st && x[1] === 'u' && num(x[3]) === num(no)); if (was == null || cm >= was && !(i >= 0 && out.heights[i][0] === 'R')) continue; now.set(key, cm);      // a sign that was read counts, whatever the lists say; upward only over Colorado's undated list
    if (i >= 0) { const x = out.heights[i]; x[0] = 'G'; x[5] = cm; x[7] = date; } else { out.heights.push(entry('G', 'u', s, known.get(s + '|' + num(no)), was, cm, null, date)); tally(s).stateChanged++; }
  }
  return { out, table: T };
}

async function main() {
  const [dir, ...geo] = process.argv.slice(2); if (!dir) throw Error('Give a folder for the downloads'); fs.mkdirSync(dir, { recursive: true }); const file = n => path.join(dir, n), load = n => JSON.parse(fs.readFileSync(file(n), 'utf8'));
  for (const g of geo) await (fs.statSync(g).isDirectory() ? slimBook : slim)(g, file('n26-' + path.basename(g).replace(/\W.*$/, '') + '.jsonl'));
  if (!fs.existsSync(file('nbi25.json'))) { const rows = []; for (let at = 0; ; at += 2000) { const j = await get(NBI + '/query', { where: '1=1', outFields: OLD.join(), returnGeometry: 'false', orderByFields: 'OBJECTID', resultOffset: at, resultRecordCount: 2000 }); rows.push(...j.features.map(f => OLD.map(k => f.attributes[k]))); if (j.features.length < 2000) break; } fs.writeFileSync(file('nbi25.json'), JSON.stringify({ f: OLD, r: rows })); }
  const states = { read: {} }; for (const k in STATE) { const f = 'st-' + k + '.json'; if (!fs.existsSync(file(f))) fs.writeFileSync(file(f), JSON.stringify([].concat(...await Promise.all([SOURCES[STATE[k][0]].link, SOURCES[STATE[k][0]].also].filter(Boolean).map(u => layer(u, STATE[k][2] ? STATE[k][2] : k === 'CT' ? { returnGeometry: 'false', returnCentroid: 'true' } : k === 'OK' ? { outFields: 'ESRI_OID,NBI_NO,ON_UNDER,FACILITY_C,FEATURE_IN,VERT_CL_IN,MIN_MEASUR,LATITUDE_DD,LONGITUDE_DD', returnGeometry: 'false' } : {})))))); states[k] = load(f); states.read[k] = SOURCES[STATE[k][0]].date = day(fs.statSync(file(f)).mtimeMs); }
  const seen = new Set(), fresh = fs.readdirSync(dir).filter(f => /^n26-.*\.jsonl$/.test(f)).flatMap(f => fs.readFileSync(file(f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))).reverse().filter(b => { const k = b.s + '|' + b.id; return !seen.has(k) && seen.add(k); });      // a state's own file and the national one: once
  const rail = require('../assets/web/railbridges.js').open(require('../assets/web/railbridges-data.js')), g = new Map(); rail.list.filter(b => !b.approx).forEach(b => { const k = Math.floor(b.lat * 200) + ',' + Math.floor(b.lng * 200); (g.get(k) || g.set(k, []).get(k)).push(b); });
  const railAt = (la, ln) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if ((g.get((Math.floor(la * 200) + i) + ',' + (Math.floor(ln * 200) + j)) || []).some(b => dist(la, ln, b.lat, b.lng) < 120)) return true; return false; };
  const { out, table } = build(load('nbi25.json'), fresh, states, railAt), lines = l => '[\n' + l.map(x => JSON.stringify(x)).join(',\n') + '\n]';
  fs.writeFileSync(path.join(__dirname, 'bridge-updates.json'), '{"about":"Made by tools/gen-bridge-updates.js; docs/BRIDGE_UPDATES.md. Delete a line and rerun the generators to undo it.",\n"sources":' + JSON.stringify(SOURCES) + ',\n"heights":' + lines(out.heights) + ',\n"rail":' + lines(out.rail) + ',\n"weights":' + lines(out.weights) + ',\n"open":' + lines(out.open) + ',\n"replaced":' + lines(out.replaced) + ',\n"texas":' + JSON.stringify(out.texas) + ',\n"iowa":' + JSON.stringify(out.iowa).replace(/\],/g, '],\n') + '}\n');
  fs.writeFileSync(file('kept.json'), lines(out.kept)); fs.writeFileSync(file('table.json'), JSON.stringify(table));
  console.table(Object.fromEntries(Object.entries(table).sort((a, b) => NAME[a[0]] < NAME[b[0]] ? -1 : 1).map(([s, t]) => [NAME[s] || s, t]))); const c = {}; out.kept.forEach(k => { c[k[0] + ' ' + k[6]] = (c[k[0] + ' ' + k[6]] || 0) + 1; }); console.log('kept as they were, or not added', c, 'entries', Object.fromEntries(['heights', 'rail', 'weights', 'open', 'replaced'].map(k => [k, out[k].length])));
}
module.exports = { decide, signs, iowaSigns, build, SOURCES, STATE };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
