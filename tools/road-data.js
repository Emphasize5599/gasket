'use strict';
// Routine updates of the lists behind truck and bus routes, without an app release. docs/ROAD_UPDATES.md, part 2.
//   node tools/road-data.js build --out=DIR [--prev=DIR] [--lists=weights,low,rail,closed] [--cache=DIR] [--accept=weights:12,rail:60]
//       makes the lists again, compares each with the published one (or the app's own), and writes what may be published:
//       manifest.json, one file per list, report.md. Exit code 3: something is held for a person to look at.
//   node tools/road-data.js bans [--new=FILE] --out=DIR [--prev=DIR] [--accept=bans:N]      the same for the Umbrel's truck bans
//   node tools/road-data.js base        writes assets/web/roaddata-base.js: which versions this app has built in
// Nothing here publishes. .github/workflows/road-data.yml does, and only from main and when it is switched on.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process');
const WEB = path.join(__dirname, '../assets/web'), sha = b => crypto.createHash('sha256').update(b).digest('hex');
const FORMAT = 1;      // of manifest.json. A list has its own `format`: raise it when an app of today couldn't read it; the old file then stays for old apps

const b36 = s => s === '' || s == null ? null : parseInt(s, 36), num = s => s === '' || s == null ? null : +s;
/** more(a, b): does row b allow more than row a did? A row's fields come after its place. */
const up = (a, b) => a != null && (b == null || b > a);
const tons = r => { const t2 = num(r[4]), t3 = r[5] === '' ? t2 : num(r[5] === '-' ? '' : r[5]), tc = r[6] === '' ? t2 : num(r[6] === '-' ? '' : r[6]); return [t2, t3, tc, num(r[8]) ?? t3, num(r[9]), num(r[10])]; };
const KIND = { c: 3, a: 2, l: 1, '': 1 };
const LISTS = {
  low: { file: 'lowbridges-data.js', global: 'LOW_BRIDGES', format: 1, looser: 5, most: 0.02, say: 'low bridges',
    parts: { text: { more: (a, b) => up(+a[0], +b[0]), name: r => r.slice(2, 4).join(' / '), value: r => r[0] + ' cm' }, across: { more: (a, b) => up(+a[0], +b[0]) || a[3] !== '?' && b[3] === '?', name: r => r.slice(4, 6).join(' / '), value: r => r[0] + ' cm above its deck' } } },
  weights: { file: 'bridgeweights-data.js', global: 'BRIDGE_WEIGHTS', format: 1, looser: 15, most: 0.05, say: 'weight limits', source: 3,
    parts: { text: { more: (a, b) => { const x = tons(a), y = tons(b); return x.some((v, i) => up(v, y[i])) || !/[wt]/.test(a[7] || '') && /[wt]/.test(b[7] || ''); }, name: r => r.slice(1, 3).join(' / '), value: r => tons(r).map(v => v ?? '-').join(' ') + ' t' + ({ w: ', only warns', t: ', a twin beside it' }[r[7]] || '') }, rated: { more: (a, b) => up(+a[3], +b[3]), name: r => r.slice(1, 3).join(' / '), value: r => 'rated ' + r[3] + ' t' } } },
  rail: { file: 'railbridges-data.js', global: 'RAIL_BRIDGES', format: 1, looser: 60, most: 0.03, say: 'railroad bridges',
    // no known height is the strictest: such a bridge is gone around
    parts: { osm: { more: (a, b) => b[0] !== '' && (a[0] === '' || b36(b[0]) > b36(a[0])) || !/i/.test(a[1]) && /i/.test(b[1]), name: r => r[4] || 'no name', value: r => (r[0] ? (b36(r[0]) / 10 / 12).toFixed(2) + ' ft' : 'height not known') + (/i/.test(r[1]) ? ', interstate' : '') }, state: { more: (a, b) => up(b36(a[0]), b36(b[0])), name: r => 'height from ' + r[1], value: r => (b36(r[0]) / 10 / 12).toFixed(2) + ' ft' }, fra: { more: () => false, name: r => r[0], value: () => 'crossing' } } },
  closed: { file: 'closedbridges-data.js', global: 'CLOSED_BRIDGES', format: 1, looser: 5, most: 0.05, say: 'closed bridges',
    parts: { text: { more: (a, b) => KIND[b[3] || ''] < KIND[a[3] || ''], name: r => r.slice(1, 3).join(' / '), value: r => 'closed (' + (r[3] || 'warning') + ')' } } }
};

// ---------- a list as rows, and back ----------
/** text -> [{la, ln (1e-5 degrees), r: the other fields}]. d.sources: a row's source is written as its name. */
function rows(d, L, part) {
  let la = 0; const S = L.source != null && part === 'text' ? d.sources : null;
  return !d[part] ? [] : d[part].split('~').map(s => { const p = s.split('|'), r = p.slice(2); la += parseInt(p[0], 36); if (S) r[L.source] = (S[+r[L.source]] || {}).name || '?'; return { la, ln: parseInt(p[1], 36), r }; });
}
function pack(list, d, L, part) {
  let was = 0; const S = L.source != null && part === 'text' ? new Map(d.sources.map((x, i) => [x.name, i])) : null;
  return list.map((x, i) => [x, i]).sort((a, b) => a[0].la - b[0].la || a[0].ln - b[0].ln || a[1] - b[1]).map(([x]) => { const r = x.r.slice(); if (S) r[L.source] = S.get(r[L.source]); const s = [(x.la - was).toString(36), x.ln.toString(36), ...r].join('|'); was = x.la; return s; }).join('~');
}
const near = (a, b) => Math.hypot((a.la - b.la) * 1.10574, (a.ln - b.ln) * 1.1132 * Math.cos(a.la / 1e5 * Math.PI / 180));      // meters
let limits = null;
function stateAt(x) { if (!limits) { globalThis.window = globalThis.window || {}; require('../assets/web/states.js'); limits = require('../assets/web/limits.js'); } return limits.stateAt(x.la / 1e5, x.ln / 1e5) || '?'; }
const groupOf = (L, part) => L.source != null && part === 'text' ? x => x.r[L.source] : stateAt;

/** What changed between two lists. looser = a limit raised, only warned about from now on, or gone: the rig is held back less. */
function diff(was, now, L) {
  const out = { added: [], looser: [], tighter: [], other: [], rows: 0 };
  for (const part of Object.keys(L.parts)) {
    const P = L.parts[part], a = rows(was, L, part), b = rows(now, L, part), id = x => x.la + '|' + x.ln + '|' + x.r.join('|'), left = new Map(); out.rows += a.length;
    b.forEach(x => left.set(id(x), (left.get(id(x)) || 0) + 1)); const gone = a.filter(x => { const n = left.get(id(x)); if (n) { left.set(id(x), n - 1); return false; } return true; }), fresh = b.filter(x => { const n = left.get(id(x)); if (n) { left.set(id(x), n - 1); return true; } return false; });
    const grid = new Map(), cell = (la, ln) => Math.floor(la / 300) + ',' + Math.floor(ln / 300); fresh.forEach(x => { const k = cell(x.la, x.ln); (grid.get(k) || grid.set(k, []).get(k)).push(x); });
    // a bridge has a row for every roadway and track: one row less isn't a bridge less
    const still = x => { const n = b.filter(y => near(x, y) < 60).length; return n ? ' (' + n + ' row' + (n === 1 ? '' : 's') + ' within 60 m stay' + (n === 1 ? 's' : '') + ')' : ''; };
    for (const x of gone) {      // the same bridge now: at most 150 m away, the same names first
      let best = null; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const y of grid.get(cell(x.la + i * 300, x.ln + j * 300)) || []) { const d = near(x, y) + (P.name(x.r) === P.name(y.r) ? 0 : 60); if (!y.used && d < 150 && (!best || d < best.d)) best = { d, y }; }
      const e = { part, la: x.la, ln: x.ln, name: P.name(x.r), was: P.value(x.r) };
      if (!best) { const o = part === 'text' && L.parts.rated && rows(now, L, 'rated').find(y => near(x, y) < 150 && L.parts.rated.name(y.r) === e.name); out.looser.push({ ...e, now: o ? 'no tons any more, only ' + L.parts.rated.value(o.r) : 'not in the list any more' + still(x) }); continue; } const y = best.y; y.used = true; e.now = P.value(y.r); e.to = [y.la, y.ln];
      out[P.more(x.r, y.r) ? 'looser' : P.more(y.r, x.r) ? 'tighter' : 'other'].push(e);
    }
    fresh.filter(x => !x.used).forEach(x => out.added.push({ part, la: x.la, ln: x.ln, name: P.name(x.r), was: 'not in the list', now: P.value(x.r) }));
  }
  out.count = out.added.length + out.looser.length + out.tighter.length + out.other.length; return out;
}

/** A state (or a state's own list) that has clearly fewer rows than before keeps its old ones: its server gave part of the list, or none. */
function guard(was, now, L) {
  const out = JSON.parse(JSON.stringify(now)), kept = [];
  for (const part of Object.keys(L.parts)) {
    const G = groupOf(L, part), by = l => { const m = new Map(); l.forEach(x => { const g = G(x); (m.get(g) || m.set(g, []).get(g)).push(x); }); return m; }, a = by(rows(was, L, part)), b = by(rows(now, L, part)); let any = false;
    for (const [g, l] of a) { const n = (b.get(g) || []).length; if (l.length - n > 3 && n < l.length * 0.9) { kept.push({ part, group: g, was: l.length, now: n }); b.set(g, l); any = true; } }
    if (!any) continue;
    // while a state's own list is down, another source may have filled in the same bridges: the old row counts, not both
    { const back = new Set(kept.filter(k => k.part === part).map(k => k.group)), spot = x => x.la + '|' + x.ln, taken = new Set([].concat(...[...back].map(g => b.get(g))).map(spot)), had = new Set(rows(was, L, part).map(x => spot(x) + '|' + G(x))); for (const [g, l] of b) if (!back.has(g)) b.set(g, l.filter(x => !taken.has(spot(x)) || had.has(spot(x) + '|' + g))); }
    if (L.source != null && part === 'text') { const back = new Set(kept.filter(k => k.part === part).map(k => k.group)); out.sources = out.sources.map(s => back.has(s.name) ? was.sources.find(x => x.name === s.name) || s : s); was.sources.forEach(s => { if (back.has(s.name) && !out.sources.some(x => x.name === s.name)) out.sources.push(s); }); }
    out[part] = pack([].concat(...b.values()), out, L, part);
  }
  // streets lengthwise beneath a line (railroad list). Apps check the number of rows, so these aren't among the counted parts: only watched here
  { const n = d => d.along ? d.along.split('~').length : 0; if (n(was) - n(now) > 3 && n(now) < n(was) * 0.8) { kept.push({ part: 'along', group: 'Streets beneath a train line', was: n(was), now: n(now) }); out.along = was.along; } }
  return { d: out, kept };
}
/** -> {publish, why: [reasons to hold]}. accept: how many looser changes a person has looked at and allows, or null. */
function decide(x, L, accept) {
  const why = []; if (!x.count) return { publish: false, why, same: true };
  if (x.looser.length > (accept ?? L.looser)) why.push(x.looser.length + ' limits raised, removed or turned into warnings (up to ' + (accept ?? L.looser) + ' go through)');
  if (accept == null && x.count > Math.max(30, x.rows * L.most)) why.push(x.count + ' of ' + x.rows + ' rows changed (up to ' + Math.round(L.most * 100) + '% go through)');
  return { publish: !why.length, why };
}
const SHOWN = 1000;      // rows of a table in the report: whoever lets a held list through has to see them all
/** What needs looking at first: gone, then another value, then only the word interstate. */
function weighty(e) { return /^not in the list any more$/.test(e.now) ? 0 : /^not in/.test(e.now) ? 2 : e.now === e.was + ', interstate' ? 3 : 1; }
function said(key, L, x, v, kept) {
  const place = e => (e.la / 1e5).toFixed(5) + ', ' + (e.ln / 1e5).toFixed(5), line = e => '| ' + [e.name.replace(/\|/g, '/'), place(e), e.was, e.now].join(' | ') + ' |', table = (t, l) => l.length ? '\n**' + t + ' (' + l.length + ')**\n\n| Bridge | Place | Was | Now |\n| --- | --- | --- | --- |\n' + l.slice(0, SHOWN).map(line).join('\n') + (l.length > SHOWN ? '\n\nand ' + (l.length - SHOWN) + ' more' : '') + '\n' : '';
  return '## ' + L.say + ': ' + (v.same ? 'nothing changed' : v.publish ? 'published' : 'HELD') + '\n\n' + (v.why.length ? v.why.map(w => '- ' + w).join('\n') + '\n- To let it through after looking: run the workflow by hand with `accept` = `' + key + ':' + x.looser.length + '`\n' : '') + kept.map(k => '- ' + k.group + ' kept its old rows: ' + k.now + ' came, ' + k.was + ' were there\n').join('') + table('Less strict', x.looser.slice().sort((a, b) => weighty(a) - weighty(b))) + table('Stricter', x.tighter) + table('New', x.added) + (x.other.length ? '\nOther changes (names, places): ' + x.other.length + '\n' : '');
}

// ---------- published files ----------
function readOut(dir) { try { const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); return m.format === FORMAT ? m : null; } catch (e) { return null; } }
function bundled(L) { return require(path.join(WEB, L.file)); }
/** The version after `was`: the day and a number, so newer is always bigger. */
function version(was, day) { const t = +(day.replace(/-/g, '') + '01'); return was >= t ? was + 1 : t; }
function put(out, m, key, d, more, today) {
  const old = m.lists[key], v = version(Math.max(old ? old.v : 0, more.base || 0), today), body = Buffer.from(JSON.stringify(d)), file = key + '-' + v + '.json'; fs.writeFileSync(path.join(out, file), body);
  if (more.spots) { m.changes = m.changes || {}; const l = m.changes[key] = m.changes[key] || [], from = Math.max(old ? old.v : 0, more.base || 0); l.unshift({ v, from, ...(more.spots.length > 500 ? { many: true, spots: [] } : { spots: more.spots }) }); l.length = Math.min(l.length, 60); }
  m.lists[key] = { v, format: more.format, file, bytes: body.length, sha256: sha(body), date: today, rows: more.rows }; return m.lists[key];
}
function start(out, prev) {
  fs.mkdirSync(out, { recursive: true }); const old = prev && readOut(prev), m = old || { format: FORMAT, lists: {} };
  if (prev && old) for (const x of Object.values(m.lists)) { const b = fs.readFileSync(path.join(prev, x.file)); if (sha(b) !== x.sha256) throw Error('The published ' + x.file + ' isn’t what its manifest says'); fs.writeFileSync(path.join(out, x.file), b); }
  fs.rmSync(path.join(out, 'report.md'), { force: true }); return m;
}
function finish(out, m, report, held) {
  m.made = new Date().toISOString(); fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(m, null, 1)); const f = path.join(out, 'report.md'); fs.appendFileSync(f, report.join('\n') + '\n');
  console.log(report.join('\n').slice(0, 6000)); if (held) process.exitCode = 3;
}
/** Every file is there and is what the manifest says; nothing else but the report. */
function check(out) {
  const m = readOut(out); if (!m) throw Error('No manifest'); const names = new Set(['manifest.json', 'report.md']);
  for (const [k, e] of Object.entries(m.lists)) { const b = fs.readFileSync(path.join(out, e.file)); if (b.length !== e.bytes || sha(b) !== e.sha256) throw Error(e.file + ' isn’t what the manifest says'); names.add(e.file); if (LISTS[k] && Object.keys(LISTS[k].parts).reduce((n, p) => n + rows(JSON.parse(b), LISTS[k], p).length, 0) !== e.rows) throw Error(e.file + ' has another number of rows'); }
  fs.readdirSync(out).filter(f => !names.has(f)).forEach(f => fs.rmSync(path.join(out, f), { recursive: true })); return m;
}
// where the bridges are on the map (docs/BRIDGE_MAP.md): goes by row number, so it is put in after everything else
const MAP = require('./gen-bridge-map.js'); let found;
/** Matches that changed count as changes too; one that was certain and isn't any more holds the rig back less. A list from before there were any isn't compared. */
function moved(key, old, now, x) {
  const L = LISTS[key], all = d => { const o = new Map(); for (const [part, field] of key === 'weights' ? [[['text', 'rated'], 'map']] : key === 'low' ? [[['text'], 'underMap'], [['across'], 'acrossMap']] : [[['text'], 'map']]) { if (d[field] == null) return null; const R = part.flatMap(p => rows(d, L, p).map(r => [p, r])); let i = 0; d[field].split('~').filter(Boolean).forEach(s => { const p = s.split('|'); i += parseInt(p[0], 36); const [q, r] = R[i]; o.set([r.la, r.ln, L.parts[q].name(r.r)].join('|'), { part: q, r, say: p.slice(1).join(' '), sure: p[5] !== 'd' }); }); } return o; };
  if (key === 'rail') return x; const a = all(old), b = all(now); if (!a || !b) return x; const still = new Set(Object.keys(L.parts).flatMap(p => rows(now, L, p).map(r => [r.la, r.ln, L.parts[p].name(r.r)].join('|'))));
  for (const k of new Set([...a.keys(), ...b.keys()])) { const p = a.get(k), q = b.get(k); if (p && q && p.say === q.say || !still.has(k)) continue; const e = p || q; x[p && p.sure && !(q && q.sure) ? 'looser' : 'other'].push({ part: e.part, la: e.r.la, ln: e.r.ln, name: L.parts[e.part].name(e.r.r), was: p ? 'place on the map ' + (p.sure ? 'known' : 'doubtful') : 'no place on the map', now: q ? 'place on the map ' + (q.sure ? 'known' : 'doubtful') : 'no place on the map', to: [e.r.la, e.r.ln] }); }
  x.count = x.added.length + x.looser.length + x.tighter.length + x.other.length; return x;
}
/** One list through guard, comparison and decision. old: the published list, or the app's own. */
function step(key, old, fresh, accept) { const L = LISTS[key], g = guard(old, fresh, L), x = (MAP.attach(key, g.d, found), moved(key, old, g.d, diff(old, g.d, L))), v = decide(x, L, accept); return { d: g.d, x, v, report: said(key, L, x, v, g.kept), rows: Object.keys(L.parts).reduce((n, p) => n + rows(g.d, L, p).length, 0) }; }

// ---------- making a list again ----------
/** Runs a generator on a copy of the repo's tools, so a failed run never leaves half a list in the app. */
function make(key, cache, old) {
  const L = LISTS[key], dir = path.join(cache, key), box = path.join(cache, 'box-' + key); fs.rmSync(box, { recursive: true, force: true }); fs.mkdirSync(path.join(box, 'assets'), { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(__dirname, path.join(box, 'tools'), { recursive: true, filter: f => !/node_modules|ui-tour/.test(f) }); fs.mkdirSync(path.join(box, 'assets/web')); fs.readdirSync(WEB).filter(f => f.endsWith('.js')).forEach(f => fs.copyFileSync(path.join(WEB, f), path.join(box, 'assets/web', f)));
  const run = (args, ms) => { const r = spawnSync(process.execPath, ['--max-old-space-size=6000', ...args], { cwd: box, encoding: 'utf8', timeout: ms || 45 * 60000, maxBuffer: 1e8 }); if (r.status !== 0) throw Error((String(r.stderr || '') + (r.error || '')).trim().split('\n').slice(0, 3).join(' ').slice(0, 300) || 'stopped'); return r.stdout; }, notes = [];
  if (key === 'weights') {      // each state by itself first, so that one that's down doesn't cost the others
    const S = require('./gen-bridge-weights.js').SOURCES, down = [], one = "const [k,f]=process.argv.slice(1);require('./tools/gen-bridge-weights.js').SOURCES[k].read().then(data=>{if(!data.length)throw Error('an empty list');require('fs').writeFileSync(f,JSON.stringify({read:new Date().toISOString().slice(0,10),data}))}).catch(e=>{console.error(e.message+(e.cause?' ('+(e.cause.code||e.cause.message)+')':''));process.exit(1)})";
    const read = l => l.filter(k => { if (fs.existsSync(path.join(dir, k + '.json'))) return false; try { run(['-e', one, k, path.join(dir, k + '.json')], 12 * 60000); return false; } catch (e) { why[k] = e.message; return true; } }), why = {};
    // once more at the end: a server that was down for a minute is back by then
    read(read(Object.keys(S).filter(k => S[k].on))).forEach(k => { down.push(k); notes.push(S[k].name + ' could not be read, its last good limits stay: ' + why[k]); });
    for (const k of down) fs.writeFileSync(path.join(dir, k + '.json'), JSON.stringify({ read: '', data: [] }));
    const file = path.join(box, 'assets/web', L.file), last = path.join(box, 'last.json');
    for (;;) {      // a list that came only in part counts as down too: otherwise its missing bridges come back from the federal file as ones without known tons
      fs.writeFileSync(last, JSON.stringify({ down, list: old })); run(['tools/gen-bridge-weights.js', dir, '--last=' + last]); delete require.cache[require.resolve(file)];
      const part = guard(old, require(file), L).kept.filter(x => x.part === 'text').map(x => [Object.keys(S).find(k => S[k].on && S[k].name === x.group && !down.includes(k)), x]).filter(([k]) => k); if (!part.length) break;
      part.forEach(([k, x]) => { down.push(k); notes.push(x.group + ' gave only ' + x.now + ' of ' + x.was + ' limits, its last good ones stay'); });
    }
    for (const k of down) fs.rmSync(path.join(dir, k + '.json'), { force: true });      // read again next time
  } else if (key === 'low') run(['tools/gen-low-bridges.js', path.join(dir, 'nbi.json')]);
  else if (key === 'rail') run(['tools/gen-rail-bridges.js', dir, '--partly', '--map']).split('\n').forEach(l => { if (/^(query|waiting) /.test(l)) console.log(l); if (l.startsWith('NOT READ ')) notes.push('State heights could not be read, the last ones stay: ' + l.slice(9)); if (l.startsWith('NOT USED ')) notes.push('Look at ' + l.slice(9)); });
  else throw Error('made by hand once a year (docs/ROAD_UPDATES.md)');
  if (key !== 'rail') try { const f = path.join(dir, 'map-new.json'); run(['tools/gen-bridge-map.js', '--missing=' + key + ',' + f], 60 * 60000); if (fs.existsSync(f)) { found = new Map(MAP.read()); JSON.parse(fs.readFileSync(f, 'utf8')).forEach(x => found.set(x[0], x)); } } catch (e) { console.log('New bridges could not be looked up on the map: ' + e.message); }      // they go without a match until it answers
  return { d: require(path.join(box, 'assets/web', L.file)), notes };
}
function flags() { return Object.fromEntries(process.argv.slice(3).map(a => /^--([a-z]+)=(.*)$/.exec(a)).filter(Boolean).map(m => [m[1], m[2]])); }
const accepts = s => Object.fromEntries(String(s || '').split(',').map(x => /^\s*([a-z]+)\s*:\s*(\d+)\s*$/.exec(x)).filter(Boolean).map(m => [m[1], +m[2]]));

function build(f) {
  const out = path.resolve(f.out), m = start(out, f.prev && path.resolve(f.prev)), today = new Date().toISOString().slice(0, 10), ok = accepts(f.accept), report = [], cache = path.resolve(f.cache || path.join(out, '../road-data-cache')), base = baseVersions(); let held = false;
  for (const key of (f.lists || 'weights,low,rail,closed').split(',')) {
    found = undefined; const L = LISTS[key]; if (!L) throw Error('No such list: ' + key); const pub = m.lists[key], own = base[key] || { v: 0 }, old = pub && pub.v >= own.v && pub.format === L.format ? JSON.parse(fs.readFileSync(path.join(out, pub.file), 'utf8')) : bundled(L); let fresh;
    try { if (key === 'closed') fresh = { d: bundled(L), notes: [] }; else fresh = make(key, cache, old); } catch (e) { report.push('## ' + L.say + ': could not be made, the last good list stays\n\n- ' + e.message + '\n'); held = true; continue; }
    // the app's own closed bridges are made by hand: a newer app's list goes out to older apps
    const s = step(key, old, fresh.d, key === 'closed' ? Infinity : ok[key]); report.push(s.report + fresh.notes.map(n => '- ' + n + '\n').join('')); if (fresh.notes.length) held = true;
    if (s.v.publish) { const e = put(out, m, key, s.d, { format: L.format, rows: s.rows, base: own.v, spots: s.x.tighter.map(e => e.to).concat(s.x.added.map(e => [e.la, e.ln])) }, today); report.push('Version ' + e.v + ', ' + e.rows + ' rows, ' + e.bytes + ' bytes.\n'); } else if (!s.v.same) held = true;
    if (m.lists[key] && !fresh.notes.length) m.lists[key].checked = today;      // read again on this day, changed or not
  }
  finish(out, m, report, held);
}

// ---------- truck bans for the Umbrel ----------
/** Rules by road: {way: 'rule rule'}, for all parts of the list. */
function banRows(l) { const o = new Map(), add = (p, w, r) => o.set(p + ' ' + w, r); Object.entries(l.ways || {}).forEach(([w, r]) => add('road', w, r.map(String).sort().join(' '))); for (const p of ['semi', 'sourced']) { Object.entries(l[p] && l[p].ways || {}).forEach(([w, r]) => add(p, w, r.map(String).sort().join(' '))); } Object.entries(l.semi && l.semi.raise || {}).forEach(([w, r]) => add('raise', w, String(r))); Object.entries(l.sourced && l.sourced.heights || {}).forEach(([w, r]) => add('height', w, String(r))); return o; }
/**
 * was, now: ban lists. exists: Set of road numbers still in OpenStreetMap. A ban on a road that is gone from OpenStreetMap stays: an
 * installed map is older and still has the road under that number (it was split or drawn again).
 */
function mergeBans(was, now, exists) {
  const out = JSON.parse(JSON.stringify(now)); let kept = 0; for (const [w, r] of Object.entries(was.ways || {})) if (!out.ways[w] && !exists.has(+w)) { out.ways[w] = r; kept++; }
  if (kept) out.tiles = [...new Set(out.tiles.concat(was.tiles))].sort((a, b) => a - b); const a = banRows(was), b = banRows(out), x = { added: 0, gone: [], changed: [] };
  for (const [k, r] of a) if (!b.has(k)) x.gone.push(k); else if (b.get(k) !== r) x.changed.push(k); for (const k of b.keys()) if (!a.has(k)) x.added++; return { d: out, x: { ...x, rows: a.size }, kept };
}
/** Which of these roads OpenStreetMap still has. A road it can't be asked about counts as gone, so its ban stays. */
async function existing(ids) {
  const has = new Set(), wait = ms => new Promise(r => setTimeout(r, ms));
  const ask = async l => { const r = await fetch('https://api.openstreetmap.org/api/0.6/ways.json?ways=' + l.join(), { headers: { 'User-Agent': 'gasket-road-data/1' }, signal: AbortSignal.timeout(60000) }); if (r.ok) { (await r.json()).elements.forEach(e => { if (e.visible !== false && e.nodes && e.nodes.length) has.add(e.id); }); return; } if (l.length === 1 || r.status !== 404) return; await wait(300); await ask(l.slice(0, l.length >> 1)); await ask(l.slice(l.length >> 1)); };
  for (let i = 0; i < ids.length && i < 6000; i += 150) { try { await ask(ids.slice(i, i + 150)); } catch (e) { /* counts as gone */ } await wait(500); } return has;
}
async function bans(f) {
  const out = path.resolve(f.out), m = start(out, f.prev && path.resolve(f.prev)), pub = m.lists.bans, own = JSON.parse(fs.readFileSync(path.join(__dirname, '../umbrel-store/gasket-valhalla/bans.json'), 'utf8')), today = new Date().toISOString().slice(0, 10), ok = accepts(f.accept).bans;
  const old = pub ? JSON.parse(fs.readFileSync(path.join(out, pub.file), 'utf8')) : own, was = own.version > old.version ? own : old, now = f.new ? JSON.parse(fs.readFileSync(f.new, 'utf8')) : { ...was, sourced: own.sourced };      // without a new list: only the limits kept by hand in this repo
  if (!(Object.keys(now.ways || {}).length > Object.keys(was.ways).length * 0.9) || !now.semi || !now.sourced) { finish(out, m, ['## truck bans: HELD\n\n- The new list is much shorter than the last one, or a part is missing.\n'], true); return; }
  const g = mergeBans(was, now, await existing(Object.keys(was.ways).filter(w => !now.ways[w]).map(Number))), loose = g.x.gone.length + g.x.changed.length, most = ok ?? 400, hold = loose > most;
  const lines = ['## truck bans: ' + (hold ? 'HELD' : loose + g.x.added ? 'published' : 'nothing changed') + '\n', '- ' + g.x.added + ' new, ' + g.x.changed.length + ' changed, ' + g.x.gone.length + ' gone, ' + g.kept + ' kept because the road has a new number' + (hold ? '\n- Up to ' + most + ' gone or changed go through. To let it through after looking: `accept` = `bans:' + loose + '`' : ''), '\nGone: ' + (g.x.gone.slice(0, 100).join(', ') || 'none'), '\nChanged: ' + (g.x.changed.slice(0, 100).join(', ') || 'none') + '\n'];
  if (!hold && loose + g.x.added) { g.d.revision = version(pub ? pub.v : 0, today); put(out, m, 'bans', g.d, { format: 1, rows: Object.keys(g.d.ways).length }, today); } finish(out, m, lines, hold);
}

// ---------- which versions the app has built in ----------
const BASE = path.join(WEB, 'roaddata-base.js');
function baseVersions() { try { return require(BASE); } catch (e) { return {}; } }
/** A bundled list gets a new version when its content changed. */
function base(today = new Date().toISOString().slice(0, 10)) {
  const was = baseVersions(), o = {}; for (const [k, L] of Object.entries(LISTS)) { const h = sha(JSON.stringify(bundled(L))), w = was[k]; o[k] = w && w.sha256 === h ? w : { v: version(w ? w.v : 0, today), format: L.format, date: today, sha256: h }; }
  return "/* Made by tools/road-data.js base: the version of each list built into the app. A downloaded one is used only when it is newer. */\n(function (r) { var d = " + JSON.stringify(o) + "; if (typeof module !== 'undefined' && module.exports) module.exports = d; else r.ROAD_DATA_BASE = d; })(typeof window === 'undefined' ? globalThis : window);\n";
}
module.exports = { LISTS, rows, pack, diff, guard, decide, step, mergeBans, version, base, BASE, sha, start, put, readOut, accepts, check, said, FORMAT };
if (require.main === module) {
  const f = flags(), what = process.argv[2];
  if (what === 'build' && f.out) build(f); else if (what === 'bans' && f.out) bans(f).catch(e => { console.error(e); process.exit(1); }); else if (what === 'check' && f.out) { check(path.resolve(f.out)); console.log('ok'); } else if (what === 'base') { fs.writeFileSync(BASE, base()); console.log('wrote', BASE); } else { console.error('See the top of this file'); process.exit(2); }
}
