const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await browser.newPage({viewport:{width,height:920},colorScheme:width===448?'dark':'light'}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(10000);await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await require('./onboarding-ui')(p);await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await require('./onboarding-ui').openTrip(p);await p.evaluate(()=>__trip.step(10));assert.equal(await p.locator('#tFindDeparture').count(),0);assert(!await p.locator('#tTraffic').isChecked());await p.click('#tTraffic');assert(await p.evaluate(()=>__app.S.trip.trafficForecast));
 assert(await p.evaluate(()=>{const a=document.querySelector('#tTraffic'),b=document.querySelector('#twPlanningMode');return a.closest('.card')===b.closest('.card')&&b.getBoundingClientRect().top<a.getBoundingClientRect().top;}));
 await p.evaluate(()=>{__app.S.hereKey='TEST-HERE';__app.S.hereTraffic=true;__app.S.googleTraffic=false;});
 await p.evaluate(()=>{
  const A=__app,pts=[{lat:34,lng:-92},{lat:34.1,lng:-92},{lat:34.2,lng:-92}],mi=Trip.hav(pts[0],pts[2]),raw={description:'Forecast fixture',distanceMeters:mi*1609.344,duration:(mi/40*3600)+'s',polyline:{encodedPolyline:Trip.encodePolyline(pts)},legs:[{distanceMeters:mi*1609.344,duration:(mi/40*3600)+'s',steps:[]}]};
  A.S.apiKey='TEST';A.S.keylessRegular=false;A.S.limitLookup=false;A.S.trip.trafficForecast=true;A.S.trip.departNow=true;A.S.trip.fuel={mode:'miles',miles:'250'};A.S.trip.milesLeft='250';A.S.trip.tankPrice='3.50';A.siteOn=()=>false;window.__mainTrafficQueries=[];
  window.__mocks=window.__mocks||{};__mocks.here=q=>{__mainTrafficQueries.push(q);const params=new URLSearchParams(q),coord=s=>{const a=s.split('!')[0].split(',').map(Number);return {lat:a[0],lng:a[1]};},points=[coord(params.get('origin')),...params.getAll('via').map(coord),coord(params.get('destination'))],alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';let poly='BF',lat=0,lng=0;function add(v){v=v<0?-v*2-1:v*2;while(v>=32){poly+=alphabet[v%32+32];v=Math.floor(v/32);}poly+=alphabet[v];}points.forEach(p=>{const a=Math.round(p.lat*1e5),b=Math.round(p.lng*1e5);add(a-lat);add(b-lng);lat=a;lng=b;});const spans=points.slice(1).map((p,i)=>{const length=Trip.hav(points[i],p)*1609.344;return {offset:i,length,duration:length/(20/2.2369362921),dynamicSpeedInfo:{trafficSpeed:20/2.2369362921,baseSpeed:40/2.2369362921}};});return {routes:[{sections:[{polyline:poly,summary:{length:mi*1609.344},spans}]}]};};
  const saved={route:{stops:[{label:'Start',...pts[0]},{label:'End',...pts[2]}]},alts:[raw],altSel:0,altSure:true,trip:{from:'Start',to:'End',fuel:A.S.trip.fuel,milesLeft:'250',tankPrice:'3.50',trafficForecast:true,altCompare:false},stations:{official:[],google:[],kind:'gas'},savedT:Date.now()};A.KV.put('trips','trip|traffic-main',saved);A.KV.put('trips','index',[{id:'traffic-main',title:'Forecast fixture',t:Date.now(),mi,n:2}]);
 });
 await require('./onboarding-ui').asTripDefaults(p);   // set in the blank trip above: the saved trip opens with them
 await p.evaluate(()=>__trip.close());await require('./onboarding-ui').openTrip(p);await p.click('[data-hist="traffic-main"]');await p.waitForFunction(()=>__trip.state().model&&!__trip.state().busy);await p.evaluate(()=>{__app.S.trip.departNow=true;__trip.step(5);});await p.waitForFunction(()=>__trip.state().model.traffic).catch(async e=>{console.error('Traffic fixture diagnostic',errors,await p.evaluate(()=>FLog.entries().filter(e=>e.c==='traffic'||e.a==='traffic').slice(-5)));throw e;});assert(await p.evaluate(()=>__mainTrafficQueries.length>0));
 await p.evaluate(()=>__trip.find());await p.waitForFunction(()=>__trip.state().result&&!__trip.state().busy);assert(await p.evaluate(()=>__trip.state().result.plan.ok));assert(await p.evaluate(()=>__trip.state().result.opts.model.segs.every(s=>s.mph<=20.01)));
 // Connectivity returning on a completed fallback plan should actually replace its timings and remove the warning.
 await p.evaluate(()=>{
  const {model,result}=__trip.state();
  const warning={reason:'Google traffic request failed: UnknownHostException',at:Date.now()};
  result.opts.model.trafficUnavailable=model.trafficUnavailable=warning;
  window.__planBeforeTrafficRecovery=result;
  __trip.step(9);
 });
 await p.waitForSelector('#tpS9 .est-note');
 await p.evaluate(()=>dispatchEvent(new Event('online')));
 await p.waitForFunction(()=>{
  const {result,model}=__trip.state();
  return result!==__planBeforeTrafficRecovery&&result?.plan.ok&&model.traffic&&!model.trafficUnavailable;
 });
 assert.equal(await p.locator('#tpS9 .est-note').count(),0,'the fallback warning disappears after a valid plan is restored');
 assert.equal(await p.evaluate(()=>__trip.state().step),9,'automatic recovery keeps the user on Depart');
 // Global traffic switch is in Connections, persists, cancels application of old overlays and leaves the HERE key intact.
 await p.evaluate(()=>__trip.close());await require('./settings-ui')(p,'connections');await require('./settings-ui').openTiles(p,['hereTraffic']);assert(await p.locator('#hereTraffic').isChecked());await p.uncheck('#hereTraffic');await p.click('#sDone');
 assert.equal(await p.evaluate(()=>__app.S.hereTraffic),false);assert.equal(await p.evaluate(()=>__app.S.hereKey),'TEST-HERE');
 const blockedQueries=await p.evaluate(async()=>{const A=__app;let calls=0;const flow=TrafficFlow.init(A,async()=>{calls++;throw Error('must not call');},{invalidate:()=>{}});const base=__trip.state().model;await flow.prepare({},base,Date.now());return {calls,enabled:flow.enabled(),traffic:!!base.traffic};});assert.equal(blockedQueries.calls,0);assert(!blockedQueries.enabled);assert(!blockedQueries.traffic,'settings discard the active traffic overlay');
 await require('./settings-ui')(p,'connections');await require('./settings-ui').openTiles(p,['hereTraffic']);assert(!await p.locator('#hereTraffic').isChecked());await p.check('#hereTraffic');await p.click('#sDone');assert.equal(await p.evaluate(()=>__app.S.hereTraffic),true);
 assert.deepEqual(errors,[]);await p.close();
}console.log('Forecast toggle precedes time windows; production traffic planning and obsolete picker removal.');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
