// Settings and the Summary map for automatic hazard decline, at 320 and 448 px.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const shots=process.env.SHOTS;
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:950}}),errors=[],shot=async n=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,n+'-'+width+'.png')});}},fits=async w=>assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),w+' fits '+width);
 p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await require('./onboarding-ui')(p);
 // Settings: an old approval isn't shown as a decline
 await p.evaluate(()=>{__app.S.hourlyHazardApproval={version:2,allow:['rain'],endpointAllow:['storm'],endpointMiles:50};});
 await p.click('#btnSettings');await require('./settings-ui')(p,'trip');await p.locator('#hazardPrefs').evaluate(e=>e.open=true);assert.equal(await p.innerText('#hazardPrefs > summary'),'Automatic hazard decline');assert.equal(await p.locator('[data-pref-hazard]:checked').count(),0);assert.equal(await p.inputValue('[data-pref-end-miles]'),'0');
 await p.check('[data-pref-hazard="rain"]');assert.deepEqual(await p.evaluate(()=>__app.S.hazardDecline),{version:1,kinds:['rain'],endMiles:0});await p.locator('#hazardPrefs').scrollIntoViewIfNeeded();await fits('settings');await shot('settings');await p.click('#sDone');
 // one leg, two routes, 4 hours in quarter-hour steps. Road A: rain, wind, clear, no forecast. Road B: rain all along.
 await p.evaluate(()=>{const A=__app,H=3600000,start=Math.ceil(Date.now()/H)*H+24*H,local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16),model={totalMi:300,durationSec:18000,pts:[{lat:34,lng:-92},{lat:36,lng:-92}],pointAt:()=>({lat:35,lng:-92})};
  const R=(...hz)=>({hazards:hz.map(([kind,fromMi,toMi])=>({kind,level:1,fromMi,toMi})),stats:{points:2,weather:2,errors:0}}),none={hazards:[],stats:{points:2,weather:1,errors:0,beyondWeather:1}};
  window.__exact={};window.__R=R;window.__none=none;const make=(key,list)=>list.map((reading,i)=>({leg:0,routeKey:key,index:key==='a'?0:1,model,depart:start+i*H,reading,signature:TimeWindows.signature(reading)}));
  window.__rows=[...make('a',[R(['rain',100,150]),R(['wind',10,20]),R(),none]),...make('b',[R(['rain',0,20]),R(['rain',0,20]),R(['rain',0,20]),R(['rain',0,20])])];
  A.S.trip.windowPlan={enabled:true,mode:'depart',start:local(start),end:local(start+3*H),destinations:[]};A.S.trip.hazardExclusions=[];window.__done=0;window.__painted=[];
  window.__init=()=>{window.__wp=WindowPlanning.init(A,{key:()=>'decline',routes:()=>[[{key:'a',index:0,model,name:'Road A'},{key:'b',index:1,model,name:'Road B'}]],destinations:()=>['End'],rows:()=>__rows.map(r=>({...r})),read:async r=>__exact[r.routeKey+r.depart]||__rows.find(x=>x.routeKey===r.routeKey&&x.depart===r.depart).reading,
   hazardNames:r=>(r.hazards||[]).map(h=>RouteWx.KINDS[h.kind][0]),conditions:()=>'<p>details</p>',confirm:async()=>true,reviewed:()=>__done++});return __wp;};__init().review();});
 const slot=(road,i)=>p.locator(`[data-tw-road="${road}"] [data-tw-slot="${i}"]`),out=async()=>p.evaluate(()=>[0,1].map(r=>[...document.querySelectorAll('[data-tw-road="'+r+'"] [data-tw-slot]')].map(b=>+b.classList.contains('excluded')).join('')).join(' '));
 await slot(0,3).waitFor();assert.equal(await out(),'1000 1111','times with rain start crossed out; wind and a missing forecast don’t');
 assert(!await slot(0,3).evaluate(e=>e.classList.contains('clear')),'an incomplete forecast isn’t clear');assert(await slot(0,2).evaluate(e=>e.classList.contains('clear')));
 assert.match(await p.innerText('#twDeclined'),/Rain/);assert.match(await p.innerText('#twDeclined'),/Restore times/);
 assert.match(await p.innerText('#twConditions details:nth-child(1) > summary'),/Crossed out: Rain/,'a crossed-out time says which hazard did it');assert.match(await slot(0,0).getAttribute('aria-label'),/crossed out for Rain/);await fits('summary');await shot('crossed-out');
 // restore one, and mark a windy one Don't leave
 await slot(0,0).click();assert(!await p.isDisabled('#twRestore'));assert(await p.isDisabled('#twExclude'));await p.click('#twRestore');assert.equal(await out(),'0000 1111');assert.doesNotMatch(await p.innerText('#twConditions details:nth-child(1) > summary'),/Crossed out/);await shot('restored');
 await slot(0,1).click();await p.click('#twExclude');assert.equal(await out(),'0100 1111');
 // it stays restored when forecasts repaint, when the page opens again, and in a new session of the same trip
 await slot(0,2).click();await slot(0,2).click();await slot(0,0).click();await slot(0,0).click();assert.equal(await out(),'0100 1111');
 await p.click('#twYes');await p.waitForFunction(()=>__done===1);assert.deepEqual(await p.evaluate(()=>__wp.current().rows.map(r=>+__wp.current().consent.allowed(r)).join('')),'10110000','only times that aren’t crossed out can be planned');
 await p.evaluate(()=>{__app.S.trip=JSON.parse(JSON.stringify(__app.S.trip));__init().review();});await slot(0,3).waitFor();assert.equal(await out(),'0100 1111','kept with the trip');
 // Don't leave again on a restored time wins
 await slot(0,0).click();await p.click('#twExclude');assert.equal(await out(),'1100 1111');
 // everything crossed out: say so, and how to go on
 await p.click('[data-tw-all="0"]');await p.click('#twExclude');assert.equal(await out(),'1111 1111');assert.match(await p.innerText('#twSlotStatus'),/Every departure time on this leg is crossed out/);assert.match(await p.innerText('#twSlotStatus'),/Restore times/);await shot('all-crossed-out');
 await p.click('#twYes');assert.equal(await p.evaluate(()=>__done),1,'can’t go on without a time');await slot(1,2).click();await p.click('#twRestore');assert.equal(await out(),'1111 1101');await p.click('#twYes');await p.waitForFunction(()=>__done===2);
 // an exact forecast that finds rain the hourly one missed crosses the time out; one that couldn't be read doesn't clear it
 await p.evaluate(()=>{const A=__app;A.S.trip.hazardExclusions=[];__rows.forEach(r=>{r.hourlyEstimate=true;});const at=i=>__rows[i].routeKey+__rows[i].depart;__exact[at(1)]=__R(['wind',10,20],['rain',30,60]);__exact[at(0)]={error:'offline',hazards:[]};__exact[at(4)]=__none;__exact[at(5)]=__R();
  const make=__init();const C=make.current();C.rows=__rows.map(r=>({...r}));make.review();});
 await slot(0,3).waitFor();await p.waitForTimeout(500);assert.equal(await out(),'1000 1111');await slot(0,1).click();await slot(0,1).click();await p.waitForFunction(()=>document.querySelector('[data-tw-road="0"] [data-tw-slot="1"]').classList.contains('excluded'));assert.equal(await out(),'1100 1011','exact rain crosses out, an exact clear forecast lifts it');
 await p.click('.time-review-page .sub-back');await p.waitForSelector('#twSlots',{state:'detached'});
 // after planning: a time whose real forecast has rain comes back crossed out, and leaving it that way sticks
 const base=await p.evaluate(()=>{const r=__wp.current().rows[2];window.__changed=__wp.reviewChanges([{...r,actualDepart:r.depart+300000,reading:__R(['rain',30,60]),signature:'x',hourlyEstimate:false}]);return r.routeKey+'|'+r.depart;});
 await p.waitForSelector('[data-tw-slot="0"].excluded');await p.click('#twYes');await p.evaluate(()=>__changed);assert((await p.evaluate(()=>__app.S.trip.hazardExclusions)).includes(base));
 assert.equal(await p.evaluate(()=>__wp.declines({routeKey:'zz',depart:1,model:{totalMi:300}},__R(['rain',30,60])).length),1);
 assert.deepEqual(errors,[]);await p.close();}
 console.log('Hazard decline: settings start empty, times crossed out with the reason, Restore is kept, all crossed out, exact and changed forecasts, 320 and 448 px.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
