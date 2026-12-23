// Were roads closed to trucks checked? What the truck map says with each answer (docs/VALHALLA_UMBREL.md) stays with the route and
// the fuel legs; anything but "checked" counts as not checked, and the worse of two counts (truckroute.js, truckroads.js).
const assert = require('assert'), path = require('path'), W0 = process.env.GASKET_TRUCK_SOURCE || path.join(__dirname, '../assets/web');
const F = require(path.join(W0, 'truckroute.js')), R = require(path.join(W0, 'truckroads.js')), { world, io } = require('./truck-world.js');
const RIG = { heightIn: 162, widthIn: 102, lengthFt: 50, weightLb: 20000, missing: [], estimated: [] }, said = (state, message) => ({ truckBans: { state, date: state === 'checked' ? '2026-12-23' : null, message: message || null } });
(async () => {
  const W = world({ A: [0, 0], B: [50, 0], N: [25, 8] }, [['A', 'B', 60, { name: 'US 9' }], ['A', 'N', 40], ['N', 'B', 40]]), from = W.at(0, 0), to = W.at(50, 0); let say = null, count = 0;
  const net = () => io(W, { route: async b => { const j = await W.route(b), g = typeof say === 'function' ? say(++count) : say; return g && j.trip ? { gasket: g, ...j } : j; } });
  const find = async g => { say = g; count = 0; const f = await F.tripRoads({ stops: [from, to], rig: RIG, tolls: {}, options: { alternates: 0 } }, net()); assert.ok(f.ok); return R.toRaw(f.routes[0], { sig: 's', found: f }); }, state = r => R.bans([r]).state;
  const good = await find(said('checked')); assert.equal(good.truck.bans.state, 'checked'); assert.equal(good.truck.bans.date, '2026-12-23'); assert.equal(R.bans([good]).ok, true);
  const adding = await find(said('adding', 'Being added.')), not = await find(said('not_checked', 'Could not.')), none = await find(null);
  assert.deepEqual([adding, not, none].map(state), ['adding', 'not_checked', 'missing']); assert.ok([adding, not, none].every(r => !R.bans([r]).ok));
  for (const odd of [{}, { truckBans: null }, { truckBans: { state: 'fine' } }, { truckBans: 'checked' }]) assert.equal(R.bans([await find(odd)]).ok, false, JSON.stringify(odd)); assert.equal(state(await find({ truckBans: { state: 'fine' } })), 'not_checked', 'a state it doesn’t know');
  const old = JSON.parse(JSON.stringify(good)); delete old.truck.bans; assert.equal(state(old), 'old'); assert.equal(R.bans([]), null); assert.equal(R.bans([{}]), null, 'a car route');
  // the words
  assert.match(R.bans([adding]).text, /being added to your truck map/); assert.equal(R.bans([adding]).again, true); assert.match(R.bans([none]).text, /Update Gasket Truck Routes on your Umbrel/); assert.match(R.bans([not]).text, /Restart Gasket Truck Routes on your Umbrel/); assert.match(R.bans([good]).text, /aren’t marked/);
  for (const r of [good, adding, not, none, old]) { const b = R.bans([r]); assert.ok(!/\b(clear|safe|no (truck )?bans)\b/i.test(b.title + b.text)); if (!b.ok) { assert.match(b.title, /weren’t checked/); assert.match(b.text, /get the routes again/i, 'how to refresh it'); } }
  // the worse one counts, along a trip and within one search
  assert.equal(R.bans([good, adding]).state, 'adding'); assert.equal(R.bans([not, good, adding]).state, 'not_checked'); assert.equal(R.bans([none, not]).state, 'missing');
  say = n => said(n === 1 ? 'adding' : 'checked'); count = 0; const f2 = await F.tripRoads({ stops: [from, to], rig: RIG, tolls: { priority: 'time', policy: { allowPaid: true } }, options: { alternates: 0 } }, net()); assert.equal(f2.bans.state, 'adding');

  // fuel legs: the plan's state, and that of the new stretches
  const leg = async (plan, g) => { const G = plan && R.guide([plan], 50); say = g; count = 0; return F.planLeg({ from: { ...from, d: 0 }, fuel: [{ ...W.at(24, 0), d: 24 }], guide: G || undefined, rig: RIG, rangeMi: 100, tolls: {}, options: { alternates: 0 } }, net()); }, words = l => JSON.stringify(F.describe(l));
  let l = await leg(good, said('checked')); assert.ok(l.ok, l.status); assert.deepEqual([l.bans.state, l.bans.plan], ['checked', false]); assert.ok(!/closed to trucks weren’t checked/.test(words(l)));
  l = await leg(good, said('adding')); assert.deepEqual([l.bans.state, l.bans.plan], ['adding', false], 'the new stretch is worse'); assert.match(words(l), /Roads closed to trucks weren’t checked/);
  l = await leg(good, null); assert.equal(l.bans.state, 'missing'); l = await leg(not, said('checked')); assert.deepEqual([l.bans.state, l.bans.plan], ['not_checked', true], 'the plan is worse'); l = await leg(old, said('checked')); assert.deepEqual([l.bans.state, l.bans.plan], ['old', true]);
  l = await leg(null, said('not_checked')); assert.deepEqual([l.bans.state, l.bans.plan], ['not_checked', false]);
  console.log('truck-bans: ok');
})().catch(e => { console.error(e); process.exit(1); });
