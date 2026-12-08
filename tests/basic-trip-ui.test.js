const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const onboarding = require('./onboarding-ui');

(async () => {
 const browser = await chromium.launch({executablePath:process.env.CHROME||undefined});
 try {
  const p = await browser.newPage({viewport:{width:412,height:900},hasTouch:true});
  const errors = [];
  p.on('pageerror', error => errors.push(error.message));
  await p.route(/^https?:\/\//, route => route.abort());
  await require('./fixed-test-date')(p);
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
  await onboarding(p);
  await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
  await p.evaluate(() => { Tires.airDue=()=>false;Climate.ackDue=()=>false;__app.S.apiKey='AIzaSyTESTKEY0123456789abcdefghijklmnop';const find=__mocks.find;__mocks.find=(q,...rest)=>q==='North Little Rock, AR'?{places:[{id:'nlr-fixture',displayName:{text:q},formattedAddress:q,location:{latitude:34.7695,longitude:-92.2671}}]}:find(q,...rest); });
  await p.click('#btnTrip');
  assert(await p.isVisible('#tripModeAdvanced'));
  await p.click('#tripModeBasic');
  assert(await p.isVisible('#basicEditDefaults'));
  await p.click('#tNext');
  await p.fill('#basicReserve','35');
  await p.fill('#basicDetour','12');
  await p.click('#basicDefaultsForm button');
  assert.deepEqual(await p.evaluate(() => [Garage.car().basicTripDefaults.reserve,__app.S.trip.maxDetourMin]),[35,12]);
  await p.evaluate(() => __trip.step(__trip.steps.ROUTE));
  assert(await p.isVisible('#tFrom'));
  assert(!await p.isVisible('#tAvoid'));
  await p.fill('#tFrom','North Little Rock, AR');
  await p.fill('#tTo','Dallas, TX');
  await p.click('#tGetRoutes');
  await p.waitForFunction(() => __trip.state().model&&!__trip.state().busy,null,{timeout:12000}).catch(async error=>{console.error(await p.locator('#tpBody').innerText(),errors);throw error;});
  await p.evaluate(() => __trip.step(__trip.steps.TIMING));
  assert(!await p.isVisible('#tAutoTrip'));
  await p.evaluate(() => __trip.step(__trip.steps.HAZ));
  await p.waitForSelector('[data-hzk]');
  const routes = p.locator('[data-hzk]');
  if(await routes.count()>1) {
   await routes.nth(1).click();
   await p.waitForSelector('[data-hzk="1"][aria-pressed="true"]');
  }
  await p.evaluate(()=>{__app.S.trip.fuel={mode:'pct',pct:'100'};__app.S.trip.milesLeft='300';__trip.step(__trip.steps.HAZ);});
  await p.click('#tNext');
  await p.waitForFunction(()=>__trip.state().step===7);
  await p.waitForSelector('[data-rest-tile]');
  const before=await p.evaluate(() => __trip.state().route.stops.map(s=>s.label));
  await p.click('.basic-advanced');
  assert.equal(await p.evaluate(() => __app.S.trip.plannerMode),'advanced');
  assert.deepEqual(await p.evaluate(() => __trip.state().route.stops.map(s=>s.label)),before);
  assert.deepEqual(errors,[]);
  assert(!await p.evaluate(() => document.documentElement.scrollWidth>innerWidth));
  console.log('Basic mode sets vehicle defaults, retains route choice and carries the selected trip into Advanced.');
 } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
