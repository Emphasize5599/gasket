// "No working A/C" in automatic hazard decline: the setting and the Summary map, at 320 and 448 px. The vehicle's A/C is asked
// each time, so marking it broken or fixed changes the crossed-out times without another forecast.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const shots=process.env.SHOTS;
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:950}}),errors=[],shot=async n=>{if(shots){fs.mkdirSync(shots,{recursive:true});await p.screenshot({path:path.join(shots,n+'-'+width+'.png')});}},fits=async w=>assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),w+' fits '+width);
 p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await require('./onboarding-ui')(p);
 await p.evaluate(()=>{Garage.installDemo();const S=__app.S;S.carId=S.cars[0].id;Garage.car().climate=Object.assign({},Garage.car().climate,{acBroken:true});__app.save();});
 const settings=async()=>{await require('./settings-ui')(p,'trip');await p.locator('#hazardPrefs').evaluate(e=>e.open=true);},rules=()=>p.evaluate(()=>__app.S.hazardDecline);
 await settings();assert.equal(await p.isChecked('[data-pref-noac-on]'),false,'off until you turn it on');assert(!await p.isVisible('[data-pref-noac-max]'));assert.match(await p.innerText('[data-pref-noac]'),/has no working A\/C\./);
 await p.check('[data-pref-hazard="wind"]');assert.deepEqual(await rules(),{version:1,kinds:['wind'],endMiles:0},'other changes leave it out');await p.uncheck('[data-pref-hazard="wind"]');
 await p.check('[data-pref-noac-on]');assert.equal(await p.inputValue('[data-pref-noac-max]'),'85','the suggested limit');assert.deepEqual((await rules()).noAc,{on:true,maxF:85,kinds:[]});
 await p.check('[data-pref-noac-kind="fog"]');await p.fill('[data-pref-noac-max]','900');await p.locator('[data-pref-noac-max]').blur();assert.equal(await p.inputValue('[data-pref-noac-max]'),'120');await p.fill('[data-pref-noac-max]','');await p.locator('[data-pref-noac-max]').blur();assert.deepEqual((await rules()).noAc,{on:true,maxF:null,kinds:['fog']},'empty: no limit');
 await p.fill('[data-pref-noac-max]','90');await p.locator('[data-pref-noac-max]').blur();await p.locator('[data-pref-noac]').scrollIntoViewIfNeeded();await fits('settings');await shot('settings');await p.click('#sDone');
 await p.evaluate(()=>{Garage.car().climate.acBroken=false;});await settings();assert.match(await p.innerText('[data-pref-noac]'),/has working A\/C\./);assert.equal(await p.inputValue('[data-pref-noac-max]'),'90','kept');await p.click('#sDone');
 // one leg, two routes, 4 hours. Road A: hot, fog, fine, a point without a temperature. Road B: hot near the start only, then fine.
 await p.evaluate(()=>{const A=__app,H=3600000,start=Math.ceil(Date.now()/H)*H+24*H,local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16),model={totalMi:300,durationSec:18000,pts:[{lat:34,lng:-92},{lat:36,lng:-92}],pointAt:()=>({lat:35,lng:-92})};
  const R=(t,...kinds)=>({temps:t.map(([mi,tF,feelsF,near])=>({mi,tF,feelsF,dry:false,near:near||''})),hazards:kinds.map(kind=>({kind,level:1,fromMi:100,toMi:150})),stats:{points:4,weather:4,errors:0}}),fine=[[0,70,70],[20,70,70],[150,80,80],[300,75,75]];window.__R=R;window.__fine=fine;
  window.__rows=[...[R([[0,80,80],[20,85,85],[150,97,101,'Amarillo'],[300,88,88]]),R(fine,'fog'),R(fine),R([[0,70,70],[20,70,70],[150,null,null],[300,75,75]])].map((r,i)=>['a',i,r]),...[0,1,2,3].map(i=>['b',i,R(i?fine:[[0,95,95],...fine.slice(1)])])].map(([key,i,reading])=>({leg:0,routeKey:key,index:key==='a'?0:1,model,depart:start+i*H,reading,signature:TimeWindows.signature(reading)}));
  A.S.trip.windowPlan={enabled:true,mode:'depart',start:local(start),end:local(start+3*H),destinations:[]};A.S.trip.hazardExclusions=[];window.__reads=0;window.__done=0;
  window.__open=()=>{const wp=window.__wp||(window.__wp=WindowPlanning.init(A,{key:()=>'ac',routes:()=>[[{key:'a',index:0,model,name:'Road A'},{key:'b',index:1,model,name:'Road B'}]],destinations:()=>['End'],rows:()=>__rows.map(r=>({...r})),read:async r=>{__reads++;return __rows.find(x=>x.routeKey===r.routeKey&&x.depart===r.depart).reading;},
   noAc:()=>!ClimateMath.acAvailable(Garage.car()),hazardNames:r=>(r.hazards||[]).map(h=>RouteWx.KINDS[h.kind][0]),conditions:()=>'<p>details</p>',confirm:async()=>true,reviewed:()=>__done++}));wp.review();};
  window.__ac=(broken,edit)=>{document.querySelector('.time-review-page .sub-back')?.click();Garage.car().climate.acBroken=broken;if(edit)Object.assign(A.S.hazardDecline.noAc,edit);__open();};__ac(false);});
 const slot=(road,i)=>p.locator('[data-tw-road="'+road+'"] [data-tw-slot="'+i+'"]'),out=()=>p.evaluate(()=>[0,1].map(r=>[...document.querySelectorAll('[data-tw-road="'+r+'"] [data-tw-slot]')].map(b=>+b.classList.contains('excluded')).join('')).join(' ')),tile=()=>p.innerText('#twConditions details:nth-child(1) > summary');
 await slot(0,3).waitFor();assert.equal(await out(),'0000 0000','working A/C: nothing changes');assert.equal(await p.locator('#twNoAc').count(),0);const reads=await p.evaluate(()=>__reads);assert(reads>0);
 await p.evaluate(()=>__ac(true));await slot(0,3).waitFor();assert.equal(await out(),'1100 1000','broken: too hot and fog cross out, a missing temperature doesn’t');assert.equal(await p.evaluate(()=>__reads),reads,'the same forecasts, read once');
 assert.match(await tile(),/Crossed out: No A\/C: feels like 101°F near Amarillo/);assert.match(await slot(0,1).getAttribute('aria-label'),/crossed out for No A\/C: Fog/);const note=await p.innerText('#twDeclined');assert.match(note,/too hot without A\/C, No A\/C: Fog/);assert.equal(await p.locator('#twNoAc').count(),0);
 assert(!await slot(0,3).evaluate(e=>e.classList.contains('clear')),'a missing temperature isn’t clear');assert(await slot(0,2).evaluate(e=>e.classList.contains('clear')));await fits('summary');await shot('crossed-out');
 // the hour with no temperature says so
 await p.locator('#twSlots').evaluate(g=>{const s=g.querySelector('.hazard-time-slots').children;g.scrollLeft=s[3].offsetLeft-s[0].offsetLeft;});await p.waitForFunction(()=>/Temperature not checked/.test(document.querySelector('#twConditions details > summary').textContent));assert.equal(await p.locator('[data-tw-notemp]').count(),1);await shot('no-temperature');
 await p.locator('#twSlots').evaluate(g=>{g.scrollLeft=0;});await p.waitForFunction(()=>/Amarillo/.test(document.querySelector('#twConditions details > summary').textContent));
 // near-ends and the limit
 await p.evaluate(()=>{__app.S.hazardDecline.endMiles=10;__ac(true);});await slot(0,3).waitFor();assert.equal(await out(),'1100 0000','hot only near the start is ignored');
 await p.evaluate(()=>__ac(true,{maxF:101}));await slot(0,3).waitFor();assert.equal(await out(),'0100 0000');await p.evaluate(()=>__ac(true,{maxF:90}));await slot(0,3).waitFor();
 // restore, kept when the page opens again; then all of it is planned with
 await slot(0,0).click();await p.click('#twRestore');assert.equal(await out(),'0100 0000');await p.evaluate(()=>__ac(true));await slot(0,3).waitFor();assert.equal(await out(),'0100 0000');await p.click('#twYes');await p.waitForFunction(()=>__done===1);assert.equal(await p.evaluate(()=>__wp.current().rows.map(r=>+__wp.current().consent.allowed(r)).join('')),'10111111');
 // off: one line points to it, and nothing is crossed out
 await p.evaluate(()=>__ac(true,{on:false}));await slot(0,3).waitFor();assert.equal(await out(),'0000 0000');assert.match(await p.innerText('#twNoAc'),/no working A\/C.*Automatic hazard decline/);assert.equal(await p.locator('#cfm.on').count(),0);await fits('pointer');await shot('pointer');
 assert.deepEqual(errors,[]);await p.close();}
 console.log('no-ac-decline-ui: ok');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
