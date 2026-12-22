// The Google Maps website's directions answer: each route's turn-by-turn steps (road names, meters, seconds), kept only
// when they add up to the whole route. A small stand-in in the same shape as the page's /maps/preview/directions answer.
const assert = require('node:assert/strict'), fs = require('node:fs');
const src = fs.readFileSync('assets/gmaps_worker.js', 'utf8');
const steps = new Function(src.slice(src.indexOf('  function steps(r, head)'), src.indexOf('  /** DOM list')) + ';return steps;')();
const step = (m, sec, parts) => [[0, '', [m, m + ' m', 1], [sec, sec + ' sec'], null, null, null, null, null, null, null, null, null, null, parts.map((p) => [2, Array.isArray(p) ? p : [p]])]];
const head = [0, 'I-40 W', [10000, '6.2 miles', 1], [420, '7 min']];
const route = [head, [[null, [
  [[0, null, [3000, '1.9 mi', 1]], [step(500, 40, ['Head ', ['south', 1], ' on ', ['Main St', 1]]), step(2500, 120, ['Merge onto ', ['I-30 E', 1]])]],
  [[0, null, [7000, '4.3 mi', 1]], [step(7000, 260, ['Take exit 143A to merge onto ', ['I-40 W/US-65 N', 1], ' toward Testville'])]]]]]];
const got = steps(route, head);
assert.deepEqual(got, [[500, 40, 'Head south on Main St'], [2500, 120, 'Merge onto I-30 E'], [7000, 260, 'Take exit 143A to merge onto I-40 W/US-65 N toward Testville']]);
// the list's miles: "0.7 mile" (one mile or less) as well as "1.1 miles", "1,324 miles" and "0.5 mi"
{
  const list = text => { const p = { innerText: text, parentElement: null }, e = { children: [], textContent: 'via Main St', innerText: 'via Main St', parentElement: p }; return new Function('document', src.slice(src.indexOf('  function routes()'), src.indexOf('  const hav =')) + ';return routes();')({ querySelectorAll: () => [e] })[0]; };
  for (const [t, mi] of [['3 min\n0.7 mile', 0.7], ['3 min\n1 mile', 1], ['4 min\n1.1 miles', 1.1], ['20 hr 5 min\n1,324 miles', 1324], ['2 min\n0.5 mi', 0.5]]) assert.equal(list(t).miles, mi, t);
  assert.equal(list('3 min\n0.7 mile').minutes, 3);
}
// only the first few steps sent (an alternative's summary): none, so the route falls back to its points
const partial = [head, [[null, [route[1][0][1][0]]]]];
assert.equal(steps(partial, head), null);
assert.equal(steps([head, null], head), null, 'nothing there');
// the page's whole line: lat/lng × 1e7 as running differences, kept when it's as long as the route, simplified with a
// point at least every quarter mile
const hav = new Function(src.slice(src.indexOf('  const hav ='), src.indexOf('  // The page')) + ';return hav;')();
const line = new Function(src.slice(src.indexOf('  const hav ='), src.indexOf('  // The page')) + src.slice(src.indexOf('  function line(g, head)'), src.indexOf("  /** The route's turn-by-turn")) + ';return line;')();
const raw = []; for (let i = 0; i <= 4000; i++) { const t = i / 4000; raw.push([34.7 + 0.3 * t, -92.3 + 0.6 * t + 0.02 * Math.sin(t * 20)]); }   // a winding road
let L = 0; for (let i = 1; i < raw.length; i++) L += hav(raw[i - 1], raw[i]);
const enc = [[], []]; let pa = 0, pb = 0; raw.forEach(([a, b]) => { const A = Math.round(a * 1e7), B = Math.round(b * 1e7); enc[0].push(A - pa); enc[1].push(B - pb); pa = A; pb = B; });
const got2 = line(enc, [0, 'x', [L * 1609.344]]);
assert.ok(got2 && got2.length > 50 && got2.length < raw.length, 'simplified: ' + (got2 && got2.length));
assert.deepEqual(got2[0], [34.7, -92.3]); assert.deepEqual(got2[got2.length - 1], raw[raw.length - 1].map((v) => +v.toFixed(6)), 'ends where the road ends');
let L2 = 0, gap = 0; for (let i = 1; i < got2.length; i++) { const x = hav(got2[i - 1], got2[i]); L2 += x; gap = Math.max(gap, x); }
assert.ok(Math.abs(L2 - L) < L * 0.01 && gap < 0.3, 'keeps its shape and length (' + L2.toFixed(1) + ' of ' + L.toFixed(1) + ' mi), points every quarter mile (' + gap.toFixed(2) + ')');
assert.equal(line(enc, [0, 'x', [L * 1609.344 * 1.5]]), null, 'a line that is not the whole route is not used');
// 0.0.590: the page's own signed request now answers binary (application/octet-stream, starts U+0001, signed in or
// not); paths() asks again without sig and reads that JSON. Before, JSON.parse threw and every route came back with no points.
(async () => {
  const mk = (perf, fetch) => new Function('performance', 'fetch', src.slice(src.indexOf('  const hav ='), src.indexOf('  /** DOM list')) + ';return {paths, why: () => pathsWhy};')(perf, fetch);
  const sigUrl = 'https://www.google.com/maps/preview/directions?authuser=0&hl=en&gl=us&pb=!1m4&sig=ABC';
  const perf = { getEntriesByType: () => [{ name: sigUrl }] };
  // the stand-in route is 10 km; the line test's road is L miles: give the head the line's length so line() keeps it
  route[0][2][0] = L * 1609.344;
  const json = ")]}'\n" + JSON.stringify([[null, [route], null, null, null, null, null, [enc]]]);
  const asked = [];
  const reply = (body) => Promise.resolve({ text: () => Promise.resolve(body) });
  let p = mk(perf, (u) => { asked.push(u); return reply(/sig=/.test(u) ? '\u0001\ufffd@(e binary' : json); });
  let got3 = await p.paths();
  assert.equal(asked.length, 2, 'asked again once');
  assert.ok(!/sig=/.test(asked[1]) && /pb=!1m4/.test(asked[1]), 'second request is the same without sig: ' + asked[1]);
  assert.equal(got3.length, 1); assert.ok(got3[0].pts.length > 50, 'points read from the unsigned answer');
  assert.equal(p.why(), 'unsigned');
  asked.length = 0; p = mk(perf, (u) => { asked.push(u); return reply(json); });
  got3 = await p.paths();
  assert.equal(asked.length, 1, 'a JSON answer is read as before, no second request'); assert.ok(got3[0].pts.length > 50); assert.equal(p.why(), '');
  p = mk(perf, () => reply('\u0001binary either way'));
  assert.deepEqual(await p.paths(), []); assert.equal(p.why(), 'binary', 'still binary: no points, and says why');
  // 0.0.597: the owner's 1-mile Searcy leg (live 2026-12-16): the list rounds to "1.1 / 1.1 / 1.4 miles", the lines are
  // 0.980 / 1.074 / 1.437 mi. At 1% nothing matched (every route pts 0, the trip failed); now names, then rounding.
  const match = new Function(src.slice(src.indexOf('  function match(r, ps)'), src.search(/\n  try \{\r?\n    let last/)) + ';return match;')();
  const line = (n) => ({ pts: [[n, 0], [n, 1], [n, 2], [n, 3], [n, 4], [n, 5]] });
  const ps = [{ via: 'W Beebe Capps Expy', miles: 0.98, ...line(1) }, { via: 'W Beebe Capps Expy and S Elm St', miles: 1.074, ...line(2) }, { via: 'W Beebe Capps Expy and S Main St', miles: 1.437, ...line(3) }];
  const shown = () => [{ via: 'W Beebe Capps Expy', miles: 1.1 }, { via: 'W Beebe Capps Expy and S Elm St', miles: 1.1 }, { via: 'W Beebe Capps Expy and S Main St', miles: 1.4 }];
  const m1 = match(shown(), ps);
  assert.deepEqual(m1.map((x) => x.pts && x.pts[0][0]), [1, 2, 3], 'each listed route gets its own line by name');
  assert.deepEqual(m1.map((x) => x.miles), [0.98, 1.074, 1.437], 'and the line\'s exact length');
  const m2 = match(shown().map((x) => ({ ...x, via: '' })), ps);
  assert.deepEqual(m2.map((x) => x.pts && x.pts[0][0]), [2, undefined, 3], 'no names: nearest length within the rounding');
  assert.notEqual(m2[0].pts, m2[1].pts, 'a line goes to one route only');
  const far = match([{ via: 'Other road', miles: 3.0 }], ps);
  assert.equal(far[0].pts, undefined, 'a route whose length matches no line stays without one');
  // 0.0.598: a saved answer is reused only when it has route lines (596 saved the short leg's line-less answer for 2 h)
  const trip = fs.readFileSync('assets/web/tripui.js', 'utf8');
  const lined = new Function(trip.slice(trip.indexOf('    var lined = function (x)'), trip.indexOf("    var o = A.KV.get('mapsopts'")) + ';return lined;')();
  assert.equal(lined({ routes: [{ via: 'W Beebe Capps Expy', miles: 1.1, pts: undefined }, { via: 'x', miles: 1.4 }] }), false, 'a line-less answer is not reused');
  assert.equal(lined({ routes: [{ pts: line(1).pts }] }), true);
  assert.match(trip, /if \(o && lined\(o\.v\)\) \{ g = o\.v; saved = true; \}/, 'saved answers are checked');
  assert.match(trip, /if \(lined\(x\)\) A\.KV\.put\('mapsopts', url, x\)/, 'only answers with lines are saved');
  console.log('Maps website steps and line: road names, meters and seconds read; partial step lists dropped; full line decoded and simplified; binary signed answer read again without sig; short legs matched by name and rounding; line-less answers not saved or reused');
})().catch((e) => { console.error(e); process.exit(1); });
if (0) console.log('Maps website steps and line: road names, meters and seconds read; partial step lists dropped; full line decoded and simplified');
