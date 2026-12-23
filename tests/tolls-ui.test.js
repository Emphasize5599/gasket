// Keyless "Compare with and without tolls": the toll-free routes are fetched too (Maps with avoid=tolls), Route's Tolls
// card takes the amount Maps doesn't give, Hazards tags each option, and nothing paid is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
 for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,apiKey:''})})));
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');await p.waitForSelector('#btnLocate.live');
 await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{
  window.__paid=0;['search','placesFind','computeRoute','routeSearch'].forEach(k=>__app.N[k]=()=>{__paid++;throw Error('Unexpected paid request');});
  const line=(bend)=>Array.from({length:16},(_,i)=>[34.7+i*.01,-92.29+Math.sin(i/15*Math.PI)*bend]),mi=pts=>pts.slice(1).reduce((s,q,i)=>s+Trip.hav({lat:pts[i][0],lng:pts[i][1]},{lat:q[0],lng:q[1]}),0);
  const tollPts=line(0),freePts=line(.08);
  const orig=window.__siteMock;window.__siteMock=(key,a)=>{if(key!=='gmaps')return orig(key,a);(window.__gmapsUrls=window.__gmapsUrls||[]).push(a.url);
   return /avoid=tolls/.test(a.url)?{routes:[{via:'Old Hwy 1',miles:mi(freePts),minutes:30,pts:freePts,tolls:false}]}:{routes:[{via:'Turnpike',miles:mi(tollPts),minutes:20,pts:tollPts,tolls:true}]};};
  __app.S.trip.avoid={tolls:false,highways:false,ferries:false};__app.S.trip.tollAmounts={};
 });
 await require('./onboarding-ui').asTripDefaults(p);await require('./onboarding-ui').openTrip(p);await p.evaluate(()=>__trip.step(3));await p.click('#tSrc [data-src="typed"]');
 await p.evaluate(()=>{const x=document.getElementById('tAltCmp');x.checked=true;x.onchange();});assert.equal(await p.locator('#tTollCmp').count(),0,'toll comparison is built in (0.0.499)');
 await p.fill('#tFrom','100 Main St, Testville');await p.fill('#tTo','200 Main St, Testville');
 assert.equal(await p.evaluate(()=>__app.S.trip.altCompare),true);
 // 0.0.424: a setting that redraws Route keeps your place instead of jumping to the top
 await p.evaluate(()=>__trip.step(10));await p.waitForSelector('#twPlanningMode');const vp=p.viewportSize();await p.setViewportSize({width:vp.width,height:420});const y0=await p.evaluate(()=>{const b=document.getElementById('tpBody');b.scrollTop=Math.min(b.scrollHeight-b.clientHeight,180);return b.scrollTop;});   // not the very bottom: the windows-mode page can be shorter, so the browser would clamp itassert(y0>100,'the Timing page scrolls at this size');
 await p.selectOption('#twPlanningMode','windows');await p.waitForFunction(()=>document.getElementById('twPlanningMode').value==='windows');await p.waitForFunction(y=>Math.abs(document.getElementById('tpBody').scrollTop-y)<40,y0,{timeout:3000}).catch(()=>{});   // the redraw settles a frame later on a fast runner
 {const at=await p.evaluate(()=>{const b=document.getElementById('tpBody');return {top:b.scrollTop,max:b.scrollHeight-b.clientHeight};});assert(Math.abs(at.top-y0)<40,'the redraw kept the scroll position: was '+y0+', now '+JSON.stringify(at));}
 await p.selectOption('#twPlanningMode','fixed');await p.setViewportSize(vp);await p.evaluate(()=>__trip.step(3));
 // Leaving the address field can start the same request automatically during the Route redraw.
 await p.evaluate(()=>{const s=__trip.state(),b=document.querySelector('#tGetRoutes:not(:disabled)');if(!s.model&&!s.busy&&b)b.click();});
 await p.waitForFunction(()=>__trip.state().model&&!__trip.state().busy);
 const urls=await p.evaluate(()=>__gmapsUrls);assert(urls.some(u=>/avoid=tolls/.test(u))&&urls.some(u=>!/avoid=/.test(u)),'both the usual and the toll-free routes were asked for');
 let t=await p.evaluate(()=>__trip.tolls());
 assert.deepEqual(t[0].map(x=>x.via),['Turnpike','Old Hwy 1 · no tolls']);
 assert.equal(t[0][0].tolls.has,true);assert.equal(t[0][0].tolls.cost,null,'Maps gives no amount');assert.equal(t[0][1].tolls.has,false);
 await p.waitForSelector('#tTolls .toll-in',{state:'attached'});assert.equal(await p.$eval('#tTolls',e=>e.tagName+':'+e.open),'DETAILS:false','the Tolls card starts folded');await p.click('#tTolls > summary');assert.equal(await p.locator('#tTolls .toll-in').count(),1,'an amount box for the toll road only');
 await p.fill('#tTolls .toll-in','4.75');await p.dispatchEvent('#tTolls .toll-in','change');await p.waitForFunction(()=>document.querySelector('#tTolls .toll-in')&&document.getElementById('tTolls').open);
 t=await p.evaluate(()=>__trip.tolls());assert.equal(t[0][0].tolls.cost,4.75);assert.equal(t[0][0].tolls.src,'you');assert.equal(t[0][0].tag,'$4.75 tolls');
 assert.equal(await p.evaluate(()=>Object.values(__app.S.trip.tollAmounts)[0]),4.75,'kept with the trip settings');
 await p.evaluate(()=>__trip.step(5));await p.waitForSelector('#tHz .hz-opt');
 // 0.0.615: A and B sit beside the route on a leader, like the time-window maps, and never under the trip sheet
 await p.waitForTimeout(600);
 {const ends=await p.evaluate(()=>{const sheet=document.getElementById('trip').getBoundingClientRect().top,pts=__trip.state().model.pts,map=__app.map;
   return [...document.querySelectorAll('.tw-endpoint .tend')].map((t,i)=>{const r=t.getBoundingClientRect(),q=map.latLngToContainerPoint(i?pts[pts.length-1]:pts[0]),c=map.getContainer().getBoundingClientRect();return {t:t.textContent,bottom:Math.round(r.bottom),sheet:Math.round(sheet),off:Math.round(Math.hypot(r.x+r.width/2-c.x-q.x,r.y+r.height/2-c.y-q.y))};});});
  assert.deepEqual(ends.map(e=>e.t),['A','B'],'Hazards map has both badges');
  ends.forEach(e=>{assert(e.bottom<=e.sheet+1,e.t+' is above the trip sheet: '+JSON.stringify(e));assert(e.off>=25,e.t+' sits off the route end: '+JSON.stringify(e));});}
 const tiles=await p.locator('#tHz .hz-opt').allInnerTexts();assert(tiles.some(x=>/\$4\.75 tolls/.test(x))&&tiles.some(x=>/no tolls/.test(x)),'Hazards tags each option: '+tiles.join(' | '));
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.equal(await p.evaluate(()=>__paid),0,'no paid lookups; HERE prices the toll road once');assert.equal(errors.length,0,errors.join('\n'));
 await p.close();
 }
 // With a HERE key: the toll road (and only it) is priced, once; the answer is reused instead of asked again
 {
 const p=await b.newPage({viewport:{width:320,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,apiKey:'',hereKey:'TEST_HERE_KEY_123'})})));
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');await p.waitForSelector('#btnLocate.live');
 await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{
  window.__paid=0;['search','placesFind','computeRoute','routeSearch'].forEach(k=>__app.N[k]=()=>{__paid++;throw Error('Unexpected paid request');});
  const line=(bend)=>Array.from({length:16},(_,i)=>[34.7+i*.01,-92.29+Math.sin(i/15*Math.PI)*bend]),mi=pts=>pts.slice(1).reduce((s,q,i)=>s+Trip.hav({lat:pts[i][0],lng:pts[i][1]},{lat:q[0],lng:q[1]}),0);
  const tollPts=line(0),freePts=line(.08);window.__tollMi=mi(tollPts);
  const orig=window.__siteMock;window.__siteMock=(key,a)=>{if(key!=='gmaps')return orig(key,a);
   return /avoid=tolls/.test(a.url)?{routes:[{via:'Old Hwy 1',miles:mi(freePts),minutes:30,pts:freePts,tolls:false}]}:{routes:[{via:'Turnpike',miles:mi(tollPts),minutes:20,pts:tollPts,tolls:true}]};};
  window.__hereQ=[];window.__mocks.here=(q,key)=>{__hereQ.push({q,key});if(__hereQ.length===1&&!window.__hereRetried){window.__hereRetried=true;return {__error:'HTTP 503 service unavailable'};}return {routes:[{sections:[{summary:{length:__tollMi*1609.344,tolls:{total:{type:'value',currency:'USD',value:5.75}}}}]}]};};
  __app.S.trip.avoid={tolls:false,highways:false,ferries:false};__app.S.trip.tollAmounts={};__app.S.trip.tollCompare=true;__app.S.trip.altCompare=true;
 });
 await require('./onboarding-ui').asTripDefaults(p);await require('./onboarding-ui').openTrip(p);await p.evaluate(()=>__trip.step(3));await p.click('#tSrc [data-src="typed"]');
 await p.fill('#tFrom','100 Main St, Testville');await p.fill('#tTo','200 Main St, Testville');
 await p.click('#tGetRoutes');await p.waitForFunction(()=>__trip.state().model&&!__trip.state().busy);
 await p.waitForFunction(()=>__trip.tolls()[0][0].tolls.src==='here');
 let t=await p.evaluate(()=>__trip.tolls());assert.equal(t[0][0].tolls.cost,5.75);assert.equal(t[0][0].tag,'$5.75 tolls');
 assert.match(await p.textContent('#tTolls'),/HERE's price/);
 let q=await p.evaluate(()=>__hereQ);assert.equal(q.length,2,'one transient failure and one retry, only for the toll road');
 assert(!/TEST_HERE_KEY/.test(q[0].q),'the key is passed apart from the query');assert.match(q[0].q,/passThrough=true/);
 await p.evaluate(()=>__trip.step(5));await p.waitForSelector('#tHz .hz-opt');await p.evaluate(()=>__trip.step(3));
 assert.equal(await p.evaluate(()=>__hereQ.length),2,'redrawing Route and Hazards asks nothing again');
 assert.equal(await p.evaluate(()=>__hereCalls),2,'the limiter counts the original and retry');
 // a trip saved before tolls were compared (0.0.189 and older): its routes are reused, get their toll-free ones, and
 // HERE prices the option nobody had said anything about (the phone log: HERE never asked)
 const stops=await p.evaluate(()=>JSON.parse(JSON.stringify(__trip.state().route.stops)));
 await p.evaluate(()=>__trip.close());
 await p.evaluate(stops=>{
  const poly=Trip.encodePolyline(Array.from({length:16},(_,i)=>({lat:34.7+i*.01,lng:-92.29})));
  const opt={description:'Turnpike',distanceMeters:Math.round(__tollMi*1609.344),duration:'1260s',hereTolls:{ok:false,why:'old failed answer'},polyline:{encodedPolyline:poly},legs:[{distanceMeters:Math.round(__tollMi*1609.344),duration:'1260s',steps:[]}]};
  __app.KV.put('trips','trip|old',{route:{stops,avoid:{tolls:false,highways:false,ferries:false},legs:null},alts:[opt],altSel:0,trip:{altCompare:true,avoid:{tolls:false,highways:false,ferries:false}},stations:{official:[],google:[],kind:'gas'},savedT:Date.now()-3600e3});
  __app.KV.put('trips','index',[{id:'old',t:Date.now()-3600e3,title:'Old trip',mi:7,via:'Turnpike',n:2}]);
  __hereQ.length=0;
 },stops);
 await require('./onboarding-ui').openTrip(p);await p.waitForSelector('#tripPick.on');await p.click('.hist-row');
 await p.waitForFunction(()=>__trip.state().model&&!__trip.state().busy);
 assert(await p.evaluate(()=>!!__trip.state().route.histId),'the saved trip\'s routes were used');await p.evaluate(()=>__trip.step(3));
 await p.waitForFunction(()=>__trip.tolls()[0].some(o=>o.tolls.src==='here'));
 t=await p.evaluate(()=>__trip.tolls()[0]);
 assert(t.some(o=>o.tolls.src==='avoid'),'the toll-free routes were fetched for the saved ones');assert.equal(t.find(o=>o.via==='Turnpike').tolls.cost,5.75);
 assert.equal(await p.evaluate(()=>__hereQ.length),1,'HERE priced the saved option, not the toll-free one');
 // the counter pill: HERE alone sits where Google's does; with both keys the two counts share its height
 const pill=async()=>p.evaluate(()=>{__apiCount();const e=document.getElementById('apiCount'),r=e.getBoundingClientRect();return {text:e.innerText.replace(/\s+/g,' ').trim(),rows:[...e.querySelectorAll('.apic-r')].map(x=>x.getBoundingClientRect()).map(b=>({top:b.top,bottom:b.bottom})),top:r.top,bottom:r.bottom,left:r.left,shown:getComputedStyle(e).display!=='none'&&!e.classList.contains('hidden')};});
 let c=await pill();assert(c.shown);assert.equal(c.text,'HERE 3 / 2000');assert.equal(c.rows.length,1);
 const alone=c;await p.evaluate(()=>{__app.S.apiKey='TEST';});c=await pill();
 assert.equal(c.rows.length,2);assert.match(c.text,/^G ?0 \/ 900 H ?3 \/ 2000$/);
 assert(c.rows[0].bottom<=c.rows[1].top+0.5&&c.rows[0].top>=c.top-0.5&&c.rows[1].bottom<=c.bottom+0.5,'G above H, both inside the pill');
 assert(Math.abs(c.left-alone.left)<1&&Math.abs((c.bottom-c.top)-(alone.bottom-alone.top))<1,'same place and height as one count');
 await p.evaluate(()=>{__app.S.hereKey='';});c=await pill();assert.equal(c.text,'0 / 900','Google alone looks as before');
 await p.evaluate(()=>{__app.S.apiKey='';});c=await pill();assert.equal(c.shown,false,'no keys, no counter');
 await p.evaluate(()=>{__app.S.apiKey='';__app.S.hereKey='TEST_HERE_KEY_123';});
 // the key boxes live in Connections & usage → Other optional keys (they used to stay behind in EV & hydrogen)
 await p.evaluate(()=>{__trip.close&&__trip.close();});await p.evaluate(()=>document.getElementById('btnSettings').click());await p.waitForSelector('[data-settings-group="connections"]');
 assert.deepEqual(await p.evaluate(()=>['hereKey','hereMonthlyCap','nrelKey','fuelKey'].map(id=>{const e=document.getElementById(id),v=e&&e.closest('[data-settings-view]'),h=e&&e.closest('details')?.querySelector('summary');return v&&v.dataset.settingsView+'/'+h.textContent;})),['connections/HERE routing key','connections/HERE routing key','connections/DOE station-finder key','connections/Fuel API vehicle images key']);
 assert.equal(await p.evaluate(()=>__paid),0);assert.equal(errors.length,0,errors.join('\n'));
 await p.close();
 }
 console.log('Toll and toll-free routes fetched together, amounts entered on Route, tagged on Hazards, no paid lookups; HERE prices the toll road once');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
