// Truck tolls: a truck route with tolls is planned when nobody knows the price, and says so; with a HERE key it is priced
// as this truck (never as a car), once, and the price counts.
const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const [width,key] of [[320,false],[448,true]]){
 const p=await browser.newPage({viewport:{width,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await require('./truck-roads-setup')(p,false);
 await p.evaluate(key=>{
  __v.status={ok:true,data:{state:'ready'}};const ask=Companion.valhalla;Companion.valhalla=async(s,what,b)=>{const r=await ask(s,what,b);if(what==='route'&&r.data&&r.data.trip){if(b.costing_options&&JSON.stringify(b.costing_options).includes('"exclude_tolls":true'))return {ok:false,code:'valhalla_error',error:'No path',data:{error_code:442,error:'No path'}};[r.data.trip].concat((r.data.alternates||[]).map(x=>x.trip)).forEach(t=>t.summary.has_toll=true);}return r;};
  const abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',num=v=>{let o='';v=v<0?-v*2-1:v*2;while(v>=32){o+=abc[v%32+32];v=Math.floor(v/32);}return o+abc[v];};
  window.__hereQ=[];__mocks.here=q=>{__hereQ.push(q);const pts=decodeURIComponent(q).split('&').filter(x=>/^(origin|via)=/.test(x)).concat(decodeURIComponent(q).split('&').filter(x=>/^destination=/.test(x))).map(x=>x.split('=')[1].split('!')[0].split(',').map(Number));let la=0,ln=0,s='BF',m=0;
   pts.forEach((a,i)=>{const x=Math.round(a[0]*1e5),y=Math.round(a[1]*1e5);s+=num(x-la)+num(y-ln);la=x;ln=y;if(i)m+=Trip.hav({lat:pts[i-1][0],lng:pts[i-1][1]},{lat:a[0],lng:a[1]});});
   return {routes:[{sections:[{polyline:s,summary:{length:__trip.state().alts[0].distanceMeters,tolls:{total:{type:'value',currency:'USD',value:88.5}}}}]}]};};
  if(key)__app.S.hereKey='TEST_HERE_KEY_123';const c=Garage.car();c.planningPriority='cost';c.autoTripEnabled=true;
 },key);
 await require('./onboarding-ui').openTrip(p);await p.click('[data-hist="old"]');await p.waitForFunction(()=>__trip.state().model&&!__trip.state().busy);await p.evaluate(()=>__trip.step(3));await p.click('[data-truck-retry]');await p.waitForFunction(()=>__trip.state().model&&__trip.state().model.truckRoads&&!__trip.state().busy);
 if(key)await p.waitForFunction(()=>/HERE's price for your truck/.test(document.querySelector('#tTolls')?.textContent));
 const t=await p.evaluate(()=>__trip.tolls()[0][0].tolls);assert.deepEqual(t,key?{has:true,cost:88.5,src:'here'}:{has:true,cost:null,src:'truck'});
 const text=await p.textContent('#tTolls');assert.match(text,key?/\$88\.50 \(HERE's price for your truck, without a toll pass\)[\s\S]*Toll prices © HERE/:/Truck toll not known/);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 const q=await p.evaluate(()=>__hereQ);if(key){assert(q.length>=1&&q.every(x=>/^transportMode=truck&/.test(x)&&/grossWeight%5D=9072&/.test(x)&&/height%5D=411/.test(x)&&/axleCount%5D=4&/.test(x)),q[0]);}else assert.equal(q.length,0);
 const asked=q.length;
 // the automatic planner, lowest cost first: planned either way
 await p.evaluate(()=>{__app.S.trip.departNow=true;__trip.step(8);});await p.waitForSelector('#tCompare');await p.evaluate(()=>__trip.step(5));await p.waitForSelector('#tHz .hz-opt');
 await p.click('#tNext');for(let i=0;i<8&&!await p.locator('#tCompare').count();i++){await p.waitForTimeout(300);if(await p.isVisible('#cfm.on #cfmYes'))await p.click('#cfmYes');else if(await p.locator('#tCompare').count()===0&&await p.isEnabled('#tNext'))await p.click('#tNext');}
 await p.waitForSelector('#tCompare');await p.click('#tNext');
 await p.waitForFunction(()=>__trip.state().step===7&&__trip.state().result?.notes?.some(n=>/^Automatically prioritized/.test(n))&&!__trip.state().busy,null,{timeout:45000}).catch(async e=>{console.error(await p.evaluate(()=>({step:__trip.state().step,toast:document.querySelector('#toast')?.textContent,cfm:document.querySelector('#cfm')?.textContent,log:FLog.entries().slice(-12).map(e=>e.m+' '+(e.d||'').slice(0,200))})));throw e;});
 const notes=await p.evaluate(()=>__trip.state().result.notes);assert.equal(notes.some(n=>/tolls Gasket couldn’t price/.test(n)),!key,JSON.stringify(notes));
 assert.equal(await p.evaluate(()=>__hereQ.length),asked,'priced once');assert.deepEqual(errors,[]);await p.close();
}console.log('Truck tolls: planned and named when unknown, HERE asked as this truck, once');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
