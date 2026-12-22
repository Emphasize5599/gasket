'use strict';
// The phone's truck route planner (assets/web/truckroute.js) against a real Valhalla, through the companion's server:
// a planned leg, alternates, a road left out, and a direction of travel. Google is a stand-in that repeats the
// line the planner last had traced: it first drops Valhalla's odd exits straight back onto the highway. Used by tools/valhalla-smoke.sh.
// usage: TOKEN=… node tools/valhalla-planner-check.js <companion address> <from lat,lon> <to lat,lon>
const assert = require('assert');
const T = require('../assets/web/truckroute.js');
const [base, a, b] = process.argv.slice(2);
const point = (s, label) => { const [lat, lng] = s.split(',').map(Number); return { lat, lng, label }; };
const asked = { alternates: 0, heading: 0 };

async function call(what, body) {
  if (body.alternates) asked.alternates++;
  if ((body.locations || []).some((l) => l.heading != null)) asked.heading++;
  const r = await fetch(`${base}/v1/valhalla/${what}`, { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (r.status === 200) return { ok: true, data };
  return data.error_code != null ? { ok: false, code: 'valhalla_error', data } : { ok: false, code: data.code, error: data.error };
}

(async () => {
  const io = T.companionIo(call), from = point(a, 'Start'), to = point(b, 'Fuel stop'), R = T.rig({ heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000 });
  assert(R.ok, 'rig: ' + JSON.stringify(R));
  const first = T.parse(await io.route(T.request([from, to], R.options, { alternates: 2 })), [from, to]);
  assert(first.length, 'a truck route');
  console.log('truck route', first[0].miles.toFixed(1), 'mi; alternates returned:', first.length - 1);

  const far = (pts, p) => Math.min(...T.measure(pts).pts.map((q) => T.hav(p, q)));
  const middle = T.at(first[0].line, first[0].line.length / 2);
  const around = T.parse(await io.route(T.request([from, to], R.options, { exclude: [middle] })), [from, to])[0];
  assert(around, 'a route without that road');
  console.log('left out a road at mile', (first[0].miles / 2).toFixed(1) + ': new route', around.miles.toFixed(1), 'mi, passes', Math.round(far(around.pts, middle)), 'm away');
  assert(far(around.pts, middle) > 50, 'the road was left out');

  const p = T.at(first[0].line, first[0].line.length / 3), q = T.at(first[0].line, first[0].line.length / 3 + 30);
  const heading = Math.round((Math.atan2((q[1] - p[1]) * Math.cos(p[0] * Math.PI / 180), q[0] - p[0]) * 180 / Math.PI + 360) % 360);
  const on = { lat: p[0], lng: p[1], heading, onRoad: true };
  const aimed = T.parse(await io.route(T.request([on, to], R.options, {})), [on, to])[0];
  assert(aimed && Math.abs(aimed.miles - first[0].miles * 2 / 3) < first[0].miles * 0.1, 'continues the same way: ' + (aimed && aimed.miles));
  console.log('starting mid-road, heading', heading + ':', aimed.miles.toFixed(1), 'mi left');

  let line = null;
  const plan = await T.planLeg({ from, fuel: [to], rangeMi: 600, rig: { heightIn: 162, widthIn: 102, lengthFt: 70, weightLb: 80000 }, tolls: { priority: 'time', policy: { allowPaid: true } } }, {
    route: io.route,
    trace: async (body) => { if (body.shape_match === 'edge_walk') line = T.measure(T.decode(body.encoded_polyline, 6)); return io.trace(body); },
    google: async () => ({ routes: [{ pts: line.pts, miles: line.length / 1609.344, minutes: 60, tolls: false }] }) });
  console.log('planned leg:', plan.status, plan.ok ? `${plan.miles.toFixed(1)} mi, limits known ${Math.round(plan.speed.share * 100)}%, ${plan.links[0].stops.length} stops` : JSON.stringify(plan).slice(0, 600));
  assert(plan.ok, 'the leg was planned');
  assert(asked.alternates && asked.heading, 'alternates and a heading were sent');
  console.log('planner check passed');
})().catch((e) => { console.error(e); process.exit(1); });
