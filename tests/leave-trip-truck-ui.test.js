// Leaving from a stop with a trailer hooked up: the new trip gets truck routes of its own, and when the truck server gives
// none the old trip stays as it was.
const assert = require('node:assert/strict'), { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 360, height: 900 } }), errors = [], st = f => p.evaluate(f);
    p.on('pageerror', e => errors.push(e.stack)); await require('./truck-roads-setup')(p); await st(() => { __v.status = { ok: true, data: { state: 'ready' } }; window.__noLeaveAsk = false; });
    const rec = () => st(() => { const o = __app.KV.get('trips', 'trip|three'); return o && JSON.stringify(o.v); }), ids = () => st(() => __app.KV.get('trips', 'index').v.map(x => x.id));
    const leave = async how => { await st(() => __trip.close()); await require('./onboarding-ui').openTrip(p); await p.click('[data-hist="three"]'); await p.click('#cfm .leave-opt:has-text("Middle")'); const old = await rec(); await p.click('#cfmYes'); await p.click('#leaveNew [data-leave="' + how + '"]'); return old; };
    await st(() => { __v.mode = 'down'; }); const old = await leave('delete'); await p.waitForFunction(() => !__trip.state().busy && document.querySelector('#cfm.on'));
    const down = await st(() => ({ text: document.querySelector('#cfm.on').innerText, stops: __trip.state().route.stops.map(s => s.label), truck: !!(__trip.state().model || {}).truckRoads, id: __trip.state().route.histId }));
    if (process.env.SHOW) console.log(JSON.stringify(down), await ids());
    assert.match(down.text, /wasn.t created/); assert.deepEqual([down.stops, down.id], [['Home', 'Middle', 'Away'], 'three']); assert.equal(await rec(), old); assert.deepEqual(await ids(), ['old', 'three']); await p.click('#cfmYes');
    await st(() => { __v.mode = 'ok'; __v.bodies = []; }); await leave('keep'); await p.waitForFunction(() => !__trip.state().busy && __trip.state().route.histId !== 'three');
    const s = await st(() => { const s = __trip.state(); return { stops: s.route.stops.map(x => x.label), truck: !!s.model.truckRoads, miles: Math.round(s.model.totalMi), hooked: Garage.car().tires.trailers[0].hooked, asked: __v.bodies.map(b => b.locations.length) }; });
    assert.deepEqual(s, { stops: ['Middle', 'Away'], truck: true, miles: 150, hooked: true, asked: s.asked }); assert.ok(s.asked.length); assert.ok(await rec()); assert.deepEqual(errors, []);
    console.log('leave-trip-truck-ui: ok');
  } finally { await browser.close(); }
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 2500)); process.exit(1); });
