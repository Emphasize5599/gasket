// Owner (0.0.636): "on certain views, centering the route does not take the position of the api request counter
// tile". __app.fitPadding (used by every main-map fit: tripui fitRoute and the stretch fly, the hydrogen fit) pads
// below #apiCount as it is now: four rows under a 64 px status-bar inset reach ~144 px, where a fixed 100 px put the
// route's top edge under the counter.
// 0.0.637: no route planning or refit timing here (0.0.636's CI run timed out waiting on them): the state is set
// directly and one unanimated fit is measured. fit-padding.test.js checks that the app's fits use the helper.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});let stage='start';try{
 const p=await b.newPage({viewport:{width:360,height:740}}),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>sessionStorage.setItem('standinRestored',JSON.stringify({s:JSON.stringify({setupDone:true,apiKey:''})})));
 stage='load';await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href+'#restored');await p.waitForSelector('#btnLocate.live',{timeout:60000});
 await p.evaluate(()=>{
  // a tall route: its fit is limited by height, so its top edge is exactly where the top padding ends
  window.__pts=Array.from({length:16},(_,i)=>[34.70+i*.02,-92.45+i*.02]);
  window.__fitNow=(o)=>{const m=__app.map,pad=__app.fitPadding(o);m.fitBounds(L.latLngBounds(__pts),Object.assign({},pad,{animate:false,maxZoom:15}));return pad;};
  window.__fit=()=>{const m=__app.map,ac=document.getElementById('apiCount'),r=ac.getBoundingClientRect(),c=__pts.map(q=>m.latLngToContainerPoint(q)),
   box={l:Math.min(...c.map(q=>q.x)),t:Math.min(...c.map(q=>q.y)),r:Math.max(...c.map(q=>q.x)),b:Math.max(...c.map(q=>q.y))};
   return {shown:getComputedStyle(ac).display!=='none'&&r.height>0,api:{l:r.left,t:r.top,r:r.right,b:r.bottom},box,trip:document.body.classList.contains('trip-on'),
    overlap:r.height>0&&box.l<r.right&&r.left<box.r&&box.t<r.bottom&&r.top<box.b};};
  window.__grow=()=>{document.documentElement.style.setProperty('--st','64px');__app.S.apiKey='TEST';__app.S.hereKey='HERE';
   ChargerData.meterRows=()=>[{tag:'D',text:'3 / 30',title:'DOE',high:false,provider:'doe'},{tag:'O',text:'1 / 100',title:'OCM',high:false,provider:'ocm'}];__apiCount();};
 });
 const check=async(label,o)=>{
  stage=label+': counter';await p.evaluate(()=>__grow());
  await p.waitForFunction(()=>{const e=document.getElementById('apiCount');return e.classList.contains('multi')&&e.getBoundingClientRect().height>50;},null,{timeout:15000});
  stage=label+': fit';const pad=await p.evaluate(o=>__fitNow(o),o);const f=await p.evaluate(()=>__fit());
  const info=label+' '+JSON.stringify({pad,f});
  assert(f.shown&&f.api.b>125,'four rows under the inset: '+info);
  assert(pad.paddingTopLeft[1]>=f.api.b,'the top padding clears #apiCount: '+info);
  assert(!f.overlap&&f.box.t>=f.api.b-0.5,'the fitted route sits below #apiCount: '+info);
  return f;
 };
 // the main map (station list sheet below)
 const main=await check('main map',{gap:14});
 assert.equal(main.trip,false);
 // a trip: the counter moves to the top left under the inset; the trip panel covers the bottom
 stage='open trip';await require('./onboarding-ui').openTrip(p);await p.waitForFunction(()=>document.body.classList.contains('trip-on'),null,{timeout:15000});
 // the panel's sheet as on the map steps (Hazards ~ 380 px); a full-page step (Garage) counts as a 300 px sheet
 const bottom=await p.evaluate(()=>{const t=document.getElementById('trip').getBoundingClientRect().top;return t>innerHeight/3?Math.round(innerHeight-t):300;});
 const trip=await check('trip',{side:24,gap:18,bottom});
 assert(trip.trip,'trip mode is on');
 const vh=await p.evaluate(()=>innerHeight);
 assert(trip.box.b<=vh-bottom+1,'and above the trip panel: '+JSON.stringify({trip,bottom,vh}));
 assert.deepEqual(errors,[]);
 console.log('Fit padding UI: fitted routes sit below the API request counter on the main map and in a trip');
}catch(e){e.message='['+stage+'] '+e.message;throw e;}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
