'use strict';
// The router part of docs/DEMO_FLEET.md: tests/fixtures/demo-trips.json, asked exactly as the phone asks (rig.js, truckroute.js).
// usage: [TOKEN=…] node tools/demo-fleet-check.js <address> [trip id or its start …]
//   with TOKEN: the companion (<address>/v1/valhalla/…). Without: a plain Valhalla (<address>/…), under one question a second.
// ok = as expected, gap = known to go wrong (a plain Valhalla lacks the limit, or OpenStreetMap does), DIFF = look at it. Never prints the address or the token.
require('../assets/web/democars.js');
const T = require('../assets/web/truckroute.js'), Rig = require('../assets/web/rig.js'), Low = require('../assets/web/lowbridges.js'), Weights = require('../assets/web/bridgeweights.js');
const trips = require('../tests/fixtures/demo-trips.json').trips, cars = Object.fromEntries(globalThis.DemoCars.create().map((c) => [c.id, c]));

/** The question for a trip: {bus, options, body}. */
function question(t) {
  const stops = [t.from, t.to].map(([lat, lng]) => ({ lat, lng })), car = cars[t.car];
  if (t.car === 'car') { const body = T.request(stops, {}, {}); body.costing = 'auto'; delete body.costing_options; return { stops, body }; }
  const rig = T.rig(Object.assign({}, Rig.of(car), { bus: car.useKind === 'bus' }));
  return { stops, bus: !!rig.bus, heightIn: rig.heightIn, load: rig.load, options: rig.options, body: T.request(stops, rig.options, {}) };
}
/** What came back against what was expected: a list of differences. */
function compare(e, got) {
  const out = [], has = (n) => got.roads.some((r) => r.includes(n));
  if (e.mode === 'none') return got.mode === 'none' ? [] : ['a route was found'];
  if (got.mode === 'none') return ['no route'];
  if (e.mode !== 'any' && e.mode !== got.mode) out.push('a ' + got.mode + ' route, not ' + e.mode);
  if (e.miles && !(got.miles >= e.miles[0] && got.miles <= e.miles[1])) out.push(got.miles.toFixed(1) + ' mi, not ' + e.miles.join(' to '));
  (e.use || []).forEach((n) => { if (!has(n)) out.push('not on ' + n); });
  (e.avoid || []).forEach((n) => { if (has(n)) out.push('uses ' + n); });
  if (e.through && !(got.near(e.through) < 120)) out.push('not through the spot');
  if (e.notThrough && got.near(e.notThrough) < 120) out.push('through the spot');
  if ('toll' in e && e.toll !== got.toll) out.push(got.toll ? 'has a toll' : 'no toll');
  if ('weightLimit' in e && e.weightLimit !== got.weight.kind) out.push('weight limit: ' + got.weight.kind + (got.weight.names.length ? ' (' + got.weight.names.join('; ') + ')' : '') + ', not ' + e.weightLimit);
  if ('bridgeWarning' in e && e.bridgeWarning !== got.bridges.length > 0) out.push(got.bridges.length ? 'low bridge: ' + got.bridges.join('; ') : 'no low bridge warning');
  return out;
}
async function main() {
  const [base, ...only] = process.argv.slice(2), token = process.env.TOKEN; let last = 0, bad = 0, gaps = 0;
  if (!base) throw new Error('Give the address.');
  async function ask(what, body) {
    if (!token) { const wait = last + 1200 - Date.now(); if (wait > 0) await new Promise((ok) => setTimeout(ok, wait)); last = Date.now(); }
    const r = await fetch(base.replace(/\/$/, '') + (token ? '/v1/valhalla/' : '/') + what, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'User-Agent': 'truck-route-check/1.0' }, token ? { Authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) });
    const data = await r.json().catch(() => null); if (!data) throw new Error('HTTP ' + r.status);
    return r.status === 200 ? { ok: true, data } : data.error_code != null ? { ok: false, code: 'valhalla_error', data } : { ok: false, code: data.code, error: data.error };
  }
  try {
    for (const t of trips) {
      if (only.length && !only.some((o) => t.id.startsWith(o))) continue;
      const q = question(t), io = T.companionIo(ask), use = q.bus ? T.busIo(io) : io, json = await use.route(q.body), r = json && T.parse(json, q.stops)[0];
      const got = { mode: 'none', roads: [], bridges: [] };
      if (r && Math.max(r.endGapFt, r.startGapFt) <= T.DEFAULTS.maxGapFt) {
        Object.assign(got, { mode: t.car === 'car' ? 'car' : q.bus && use.busCount.bus ? 'bus' : 'truck', miles: r.miles, toll: r.hasToll });
        got.roads = [...new Set(json.trip.legs.flatMap((l) => l.maneuvers.filter((m) => m.length > .15).flatMap((m) => m.street_names || [])))];
        got.near = (p) => Math.min(...T.measure(r.pts).pts.map((x) => T.hav(p, x)));
        if ('bridgeWarning' in t.expect || 'weightLimit' in t.expect) {
          const pieces = T.roads(r, await io.trace(T.traceRequest ? T.traceRequest(r.pts, q.options) : { encoded_polyline: T.encode(r.pts), shape_match: 'edge_walk', costing: 'truck', costing_options: { truck: q.options }, units: 'miles', filters: { attributes: ['edge.length', 'edge.names', 'edge.bridge', 'edge.use'], action: 'include' } }));
          got.bridges = Low.check(Low.open(require('../assets/web/lowbridges-data.js')), r.line, pieces, (q.heightIn + T.DEFAULTS.bridgeMarginIn) * 2.54).under.map((h) => h.bridge.over);
          const w = Weights.check(Weights.open(require('../assets/web/bridgeweights-data.js')), r.line, pieces, q.load), kind = ['over', 'likely', 'maybe'].find((k) => w[k].length) || 'none';
          got.weight = { kind, names: kind === 'none' ? [] : w[kind].map((h) => h.bridge.over) };
        }
      }
      const diff = compare(t.expect, got), known = diff.length && (!!t.knownGap || t.needs === 'gasket-map' && !token); gaps += known ? 1 : 0; if (t.knownGap && !diff.length) diff.push('this known gap is gone: take knownGap off'); if (diff.length && !known) bad++;
      console.log((!diff.length ? 'ok   ' : known ? 'gap  ' : 'DIFF ') + t.id.padEnd(22) + ' ' + got.mode.padEnd(6) + (r ? r.miles.toFixed(1) + ' mi' : '') + (diff.length ? '  <- ' + diff.join('; ') : '') + '  ' + got.roads.slice(0, 6).join(', '));
    }
    console.log(bad ? bad + ' to look at' : 'nothing unexpected' + (gaps ? '; ' + gaps + ' known gaps, which did not pass' : ''));
  } catch (e) { throw new Error(String(e && e.message || e).split(base).join('<address>')); }
}
module.exports = { question, compare, trips };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
