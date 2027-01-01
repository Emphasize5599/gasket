// Makes assets/web/closedbridges-data.js: bridges the 2026 federal file lists as closed. Rules, assumptions, doubts: docs/CLOSED_BRIDGES.md.
// Run: node --max-old-space-size=8000 tools/gen-closed-bridges.js <cacheFolder of gen-bridge-updates.js: nbi25.json and n26-XX.jsonl>
const fs = require('fs'), path = require('path');
const { SOURCES } = require('./gen-bridge-updates.js');
const num = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, ''), key = (s, id) => +s + '|' + num(id);
const dist = (a, b, c, d) => Math.hypot((a - c) * 110574, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
const words = s => String(s || '').toUpperCase().split(/[^A-Z0-9]+/).filter(w => w.length > 1);
const alike = (a, b) => { const x = words(a), y = new Set(words(b)); return x.length && y.size ? x.filter(w => y.has(w)).length / Math.min(x.length, y.size) : 0; };
/** "1 | BEAR ST | BEAR ST" -> "BEAR ST", "NC540W.TOLL(CLOSED)" -> "NC540W.TOLL", "0" -> "" */
const clean = (s, n) => { const t = String(s || '').replace(/^\d* ?\| /, '').split('|')[0].replace(/\(?\b(CLOSED|CLSD|CLD)\b\)?/gi, ' ').replace(/[~\\'"\s?]+/g, ' ').replace(/\(\s*\)/g, '').trim().slice(0, n).trim(); return /[A-Z]/i.test(t) ? t : ''; };
const top = r => r.f.find(x => x[1] === 'C' && /^H/.test(x[0] || '')), below = r => r.f.find(x => x[1] === 'B');
/** The month the status is dated, or '' when that can't be a date. */
function month(d, now) { const s = String(d || '').replace(/-/g, ''); return /^(19|20)\d{4}/.test(s) && +s.slice(4, 6) >= 1 && +s.slice(4, 6) <= 12 && s.slice(0, 6) <= now ? s.slice(0, 6) : ''; }
/**
 * fresh: one state's bridges of 2026; old: Map(key -> true when the 2025 copy has it closed too); hand: closed-bridges.json's rows.
 * kind: c closed says a second source too, a closed in both years on a main or collector road, '' only a warning, l a local road (only a warning).
 */
function build(fresh, old, hand, now = '202612') {
  const out = [], left = { noRoad: 0, noPlace: 0, replaced: 0, reopened: 0, freeway: 0 }, used = new Set(), cells = new Map(), at = (la, ln) => Math.floor(la * 200) + ',' + Math.floor(ln * 200);
  fresh.forEach(r => { if (r.ln > 0 && r.ln < 130) r.ln = -r.ln; if (r.la) { const k = at(r.la, r.ln); (cells.get(k) || cells.set(k, []).get(k)).push(r); } });
  const former = new Map(fresh.filter(r => num(r.pv) && num(r.pv) !== num(r.id)).map(r => [num(r.pv), r]));
  for (const r of fresh) {
    if (!r.ps || r.ps[1] !== 'C') continue; const h = top(r), b = below(r); if (!h) { left.noRoad++; continue; } if (!r.la || !r.ln) { left.noPlace++; continue; }
    const said = hand.find(x => +x.state === r.s && (x.id ? x.id.some(i => num(i) === num(r.id)) : String(h[2]).includes(x.match) && String(b && b[2]).includes(x.under))); if (said) used.add(said);
    if (said && said.says === 'open') { left.reopened++; continue; }
    const around = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) around.push(...cells.get(at(r.la + i / 200, r.ln + j / 200)) || []);
    const near = around.filter(x => x !== r && x.f.some(y => y[1] === 'C' && /^H/.test(y[0] || ''))).map(x => [x, dist(r.la, r.ln, x.la, x.ln)]), n = former.get(num(r.id));
    // a newer bridge that is open took its place
    if (n && n.ps && n.ps[1] !== 'C' && dist(r.la, r.ln, n.la, n.ln) < 500 || near.some(([x, d]) => d < 250 && x.yb >= 2015 && x.yb > r.yb && x.ps && /^P/.test(x.ps[1] || '') && top(x) && alike(top(x)[2], h[2]) >= .5)) { left.replaced++; continue; }
    const c = +h[3] || 0, both = old.get(key(r.s, r.id)) === true, main = c >= 3 && c <= 6, sure = both && main && !near.some(([, d]) => d < 120);
    // a closed interstate bridge is nearly always one side of it being rebuilt, with the traffic on the other side or a new bridge
    if (!(said && said.says === 'closed') && !/\bRA?MP\b/i.test(h[2]) && (c === 1 || /\bI[HRS]?[ -]?\d/i.test(h[2]) || c === 2 && near.some(([x, d]) => d < 120 && x.ps && x.ps[1] !== 'C'))) { left.freeway++; continue; }
    const kind = said && said.says === 'closed' ? 'c' : c === 7 || c === 0 ? 'l' : sure && !(said && said.says === 'doubt') ? 'a' : '';
    out.push({ s: r.s, id: r.id, lat: r.la, lng: r.ln, len: Math.round(Math.min(999, (r.len || 0) * .3048)), under: clean(b && b[2], 24), over: clean(h[2], 30), kind, since: month(r.ps[0], now), cls: c });
  }
  return { out, left, used };
}
/** latitude (steps) | longitude | length m | crosses | road | kind | status month, as months since 1900 in base 36 */
function pack(list) {
  let was = 0; return list.slice().sort((a, b) => a.lat - b.lat || a.lng - b.lng).map(b => { const la = Math.round(b.lat * 1e5), s = [(la - was).toString(36), Math.round(b.lng * 1e5).toString(36), b.len, b.under, b.over, b.kind, b.since ? ((b.since.slice(0, 4) - 1900) * 12 + +b.since.slice(4) - 1).toString(36) : ''].join('|').replace(/\|+$/, ''); was = la; return s; }).join('~');
}
function main() {
  const dir = process.argv[2]; if (!dir) throw Error('Give the cache folder'); const o = JSON.parse(fs.readFileSync(path.join(dir, 'nbi25.json'), 'utf8')), F = Object.fromEntries(o.f.map((k, i) => [k, i]));
  const old = new Map(o.r.filter(r => r[F.OPEN_CLOSED_POSTED_041] === 'K').map(r => [key(r[F.STATE_CODE_001], r[F.STRUCTURE_NUMBER_008]), true])), hand = require('./closed-bridges.json').bridges, all = [], left = {}, used = new Set();
  for (const f of fs.readdirSync(dir).filter(f => /^n26-\w\w\.jsonl$/.test(f)).sort()) { const x = build(fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)), old, hand); all.push(...x.out); x.used.forEach(u => used.add(u)); for (const k in x.left) left[k] = (left[k] || 0) + x.left[k]; }
  const text = pack(all), n = k => all.filter(b => b.kind === k).length, d = { date: SOURCES.N.date, source: SOURCES.N.name, text, map: require('./gen-bridge-map.js').overlay(require('./gen-bridge-map.js').rows(text, 3, 4)) };
  fs.writeFileSync(path.join(__dirname, '../assets/web/closedbridges-data.js'), '/* Made by tools/gen-closed-bridges.js; see docs/CLOSED_BRIDGES.md. Bridges listed as closed to all traffic in the ' + SOURCES.N.name + ' (US public domain): ' + all.length + '.\n * text: latitude (steps) | longitude | length m | crosses | road | kind (c: a second source says so too, a: closed in both lists, l: a local road) | month of the status\n * map: where they are on the map and what it calls their road (docs/BRIDGE_MAP.md). © OpenStreetMap contributors, Open Database License 1.0; the rest isn’t from it. */\n(function (root) { const d = ' + JSON.stringify(d) + ";\n  if (typeof module !== 'undefined' && module.exports) module.exports = d; else root.CLOSED_BRIDGES = d;\n})(typeof window === 'undefined' ? globalThis : window);\n");
  console.log('closed', all.length, '| second source', n('c'), '| both years', n('a'), '| warn', n(''), '| local', n('l'), '| left out', JSON.stringify(left), '| bytes', text.length, 'zipped', require('zlib').gzipSync(text).length);
  hand.filter(x => !used.has(x)).forEach(x => console.log('settled, not used:', JSON.stringify(x).slice(0, 160)));
}
if (require.main === module) main(); else module.exports = { build, pack, clean, month };
