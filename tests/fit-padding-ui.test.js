// Owner (0.0.636): "on certain views, centering the route does not take the position of the api request counter
// tile". A trip route fitted on the Hazards step sits below #apiCount, also when the counter grows to four rows under
// a phone's status-bar inset after the fit (fixed padding of 100 px put the route's top edge under it).
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{
 const p=await b.newPage({viewport:{width:360,height:740}}),errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(20000);
 await p.addInitScript(()=>sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,apiKey:''})})));
 await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');await p.waitForSelector('#btnLocate.live');
 await p.evaluate(fs.readFileSync('tests/trip_mocks.js','utf8'));
 await p.evaluate(()=>{
  ['search','placesFind','computeRoute','routeSearch'].forEach(k=>__app.N[k]=()=>{throw Error('Unexpected paid request');});
  // a tall route: its fit is limited by height, so its top edge is exactly where the top padding ends
  window.__pts=Array.from({length:16},(_,i)=>[34.70+i*.02,-92.45+i*.02]);
  const mi=q=>q.slice(1).reduce((s,x,i)=>s+Trip.hav({lat:q[i][0],lng:q[i][1]},{lat:x[0],lng:x[1]}),0);
  const orig=window.__siteMock;window.__siteMock=(key,a)=>key!=='gmaps'?orig(key,a):{routes:[{via:'Hwy 1',miles:mi(__pts),minutes:30,pts:__pts,tolls:false}]};
  __app.S.trip.avoid={tolls:false,highways:false,ferries:false};
  window.__fit=()=>{const m=__app.map,ac=document.getElementById('apiCount'),r=ac.getBoundingClientRect(),c=__pts.map(q=>m.latLngToContainerPoint(q)),
   box={l:Math.min(...c.map(q=>q.x)),t:Math.min(...c.map(q=>q.y)),r:Math.max(...c.map(q=>q.x)),b:Math.max(...c.map(q=>q.y))};
   return {shown:getComputedStyle(ac).display!=='none'&&r.height>0,api:{l:r.left,t:r.top,r:r.right,b:r.bottom},box,
    overlap:r.height>0&&box.l<r.right&&r.left<box.r&&box.t<r.bottom&&r.top<box.b,panelTop:document.getElementById('trip').getBoundingClientRect().top};};
 });
 await require('./onboarding-ui').openTrip(p);await p.evaluate(()=>__trip.step(3));await p.click('#tSrc [data-src="typed"]');
 await p.fill('#tFrom','100 Main St, Testville');await p.fill('#tTo','200 Main St, Testville');
 await p.evaluate(()=>__trip.step(5));await p.waitForSelector('#tHz .hz-opt');
 // the counter with Google + HERE + two more rows, under a 64 px status bar, after the route was fitted
 await p.evaluate(()=>{document.documentElement.style.setProperty('--st','64px');__app.S.apiKey='TEST';__app.S.hereKey='HERE';
  ChargerData.meterRows=()=>[{tag:'D',text:'3 / 30',title:'DOE',high:false,provider:'doe'},{tag:'O',text:'1 / 100',title:'OCM',high:false,provider:'ocm'}];__apiCount();});
 await p.waitForFunction(()=>{const f=__fit();return f.shown&&f.api.b>125;});
 // the route fits again below it (ResizeObserver, 120 ms, then an unanimated fit): wait for it, don't sleep
 await p.waitForFunction(()=>{const f=__fit();return f.box.t>=f.api.b;},null,{timeout:20000}).catch(()=>{});
 const f=await p.evaluate(()=>__fit());
 assert(f.shown,'the counter is on screen: '+JSON.stringify(f));
 assert(!f.overlap&&f.box.t>=f.api.b,'the fitted route\'s bounds sit below #apiCount: '+JSON.stringify(f));
 assert(f.box.b<=f.panelTop+1,'and above the trip panel: '+JSON.stringify(f));
 // the fit button refits the same way
 await p.evaluate(()=>__app.map.panBy([0,-150],{animate:false}));
 await p.evaluate(()=>{__app.map.fire('dragstart');});await p.waitForSelector('#btnFit:not(.hidden)');await p.click('#btnFit');
 await p.waitForFunction(()=>{const f=__fit();return f.box.t>=f.api.b&&!f.overlap&&f.box.b<=f.panelTop+1;},null,{timeout:20000});
 assert.deepEqual(errors,[]);
 console.log('Fit padding UI: the trip route fits below the API request counter, also after it grows');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
