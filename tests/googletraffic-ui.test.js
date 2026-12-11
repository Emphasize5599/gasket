const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});try{const p=await browser.newPage({viewport:{width:320,height:920}});p.setDefaultTimeout(12000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await require('./onboarding-ui')(p);
 await p.evaluate(()=>{if(window.__trip)__trip.close();});await require('./settings-ui')(p,'connections');assert(await p.locator('#googleTraffic').isChecked(),'Google is the default traffic source');assert(!await p.locator('#hereTraffic').isChecked(),'HERE traffic is explicit opt-in');await p.click('#sDone');
 await require('./settings-ui')(p,'map');assert.equal(await p.locator('#trafficWorkers').getAttribute('max'),'50');const auto=await p.locator('#trafficWorkers').inputValue();assert.equal(+auto,await p.evaluate(()=>KeylessGas.autoWorkers({})));await p.locator('#trafficWorkers').fill('50');await p.locator('#trafficWorkers').dispatchEvent('input');assert(await p.locator('#trafficWorkerWarning').isVisible());await p.click('#sDone');assert.equal(await p.evaluate(()=>__app.S.trafficWorkers),50);await require('./settings-ui')(p,'map');assert.equal(await p.locator('#trafficWorkers').inputValue(),'50');await p.click('#trafficWorkerAuto');await p.click('#sDone');assert.equal(await p.evaluate(()=>__app.S.trafficWorkers),null);
 await p.evaluate(()=>{
  const points=[{lat:34,lng:-92},{lat:34.04,lng:-92},{lat:34.1,lng:-92}],meters=Trip.hav(points[0],points[2])*1609.344;window.__gRaw={distanceMeters:meters,duration:'600s',polyline:{encodedPolyline:Trip.encodePolyline(points)},legs:[]};window.__gBase=Trip.buildRoute(__gRaw,{city:30,hwy:40,comb:35});window.__gClock=Date.UTC(2026,9,28,8);window.__gCalls=[];window.__gChecks=0;window.__gInvalidated=0;
  const values=new Map();window.__gA={S:{googleTraffic:true,hereTraffic:false,hereKey:'TEST',trip:{trafficForecast:true,avoid:{}}},KV:{get:(n,k)=>values.get(k),put:(n,k,v)=>values.set(k,{v})},esc:s=>s,showSiteCheck:()=>{__gChecks++;}};
  function body(pb){const clock=Number(/!3j(\d+)/.exec(pb)[1]),r=[],root=[];r[0]=[];r[0][1]='Generic road';r[0][2]=[meters];r[0][10]=[[1200],null,3,null,[1080,1560]];r[3]=[[[0,0],[meters*.4,480],[meters,1200]]];let lat=0,lng=0;const la=[],lo=[];points.forEach(p=>{const a=Math.round(p.lat*1e7),b=Math.round(p.lng*1e7);la.push(a-lat);lo.push(b-lng);lat=a;lng=b;});root[1]=[r];root[7]=[[la,lo]];root[11]='!8j'+clock+'!3e0';return JSON.stringify([root]);}
  window.__gBody=body;
  window.__gService=TrafficFlow.init(__gA,async(fn,...args)=>{__gCalls.push(fn);if(fn==='fetchJson')return {body:'{"timezone":"UTC"}'};if(fn==='fetchGoogleTraffic')return {blocked:true};if(fn==='siteRead')return {body:body(JSON.parse(args[1]).pb)};throw Error('Unexpected provider '+fn);},{invalidate:()=>__gInvalidated++});
  window.__gRun=__gService.prepare(__gRaw,__gBase,__gClock,{valid:()=>true}).then(m=>{window.__gAnswer=m;},e=>{window.__gError=e.message;});
 });
 await p.waitForFunction(()=>__gChecks===1);assert(await p.evaluate(()=>Tasks.list().some(t=>t.id==='traffic-check'&&t.priority===40&&/paused/.test(t.text))),'verification pause is a prominent task instead of silent waiting');assert(await p.evaluate(()=>FLog.entries().some(e=>e.a==='traffic'&&e.m==='Traffic verification required')),'verification reason is logged');assert.equal(await p.evaluate(()=>__gCalls.filter(x=>x==='fetchHere').length),0);assert(!await p.evaluate(()=>!!window.__gAnswer),'work pauses for human verification');await p.evaluate(()=>dispatchEvent(new Event('trafficverified')));await p.waitForFunction(()=>!!window.__gAnswer||!!window.__gError);assert.equal(await p.evaluate(()=>window.__gError),undefined);assert(await p.evaluate(()=>__gAnswer.traffic.coverage>.99));assert(!await p.evaluate(()=>Tasks.list().some(t=>t.id==='traffic-check')),'verification task clears after completion');
 const reads=await p.evaluate(()=>__gCalls.length);await p.evaluate(async()=>{const copy=JSON.parse(JSON.stringify(__gRaw));await __gService.prepare(copy,__gBase,__gClock,{valid:()=>true});});assert.equal(await p.evaluate(()=>__gCalls.length),reads,'completed work is reused after verification');
 const recovered=await p.evaluate(async()=>{
  const calls=new Map(),failedClock=__gClock+3600000,laterClock=failedClock+3600000;
  let ready,successes=0,failedPiece;
  const started=new Promise(resolve=>{ready=resolve;});
  const recovery=TrafficFlow.init(__gA,async(fn,...args)=>{
   if(fn==='fetchJson')return {body:'{"timezone":"UTC"}'};
   const q=args[0],clock=Number(/!3j(\d+)/.exec(q)[1]);
   calls.set(clock,(calls.get(clock)||0)+1);
   if(clock<=failedClock/1000+600&&failedPiece==null)failedPiece=clock;
   if(clock===failedPiece&&calls.get(clock)<=2){
    if(calls.get(clock)===2)setTimeout(ready,0);
    return {error:'Google traffic request failed: UnknownHostException'};
   }
   return {body:__gBody(q)};
  },{invalidate(){},available(){successes++;}});
  const route=recovery.prepare(__gRaw,__gBase,failedClock);
  await started;
  const later=await recovery.prepare(__gRaw,__gBase,laterClock);
  const repaired=await route;
  return {later:!!later.traffic,repaired:!!repaired.traffic,successes,
   attempts:calls.get(failedPiece)};
 });
 assert.deepEqual(recovered,{later:true,repaired:true,successes:1,attempts:3},'a live success wakes a failed forecast and repairs its missing request');
 await p.evaluate(()=>{__gA.S.googleTraffic=false;dispatchEvent(new Event('trafficsettingschange'));});assert(!await p.evaluate(()=>__gService.enabled()));assert.equal(await p.evaluate(()=>__gInvalidated),1);assert.deepEqual(errors,[]);console.log('Google settings defaults, verification pause/browser retry, persistent reuse and disable invalidation passed');await p.close();}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
