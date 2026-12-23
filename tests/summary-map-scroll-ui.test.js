// The Summary map keeps up while departure times scroll: fewer map paints than times passed, closed hazard lists aren't
// built, and it always ends on the selected time.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||undefined});try{for(const width of [320,448]){
 const p=await b.newPage({viewport:{width,height:950}}),errors=[];p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));await p.route(/^https?:\/\//,r=>r.abort());await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);await require('./onboarding-ui')(p);
 await p.evaluate(()=>{const A=__app,Q=900000,start=Math.ceil(Date.now()/3600000)*3600000+864e5,local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16),model={totalMi:300,durationSec:18000},read=(r,j,x)=>({at:r+':'+j+(x?'x':''),hazards:[{kind:'wind',level:1,fromMi:j,toMi:j+9}],stats:{points:2,weather:2,errors:0}});
  const rows=[0,1,2].flatMap(r=>Array.from({length:60},(_,j)=>{const reading=read(r,j);return {leg:0,routeKey:'r'+r,index:r,r,j,model,depart:start+j*Q,reading,signature:TimeWindows.signature(reading),hourlyEstimate:true};}));
  A.S.trip.windowPlan={enabled:true,mode:'depart',start:local(start),end:local(start+59*Q),destinations:[]};window.__paints=[];window.__built=0;window.__late=0;
  // a map as slow as a phone's with a lot on it
  const map=()=>({forecast(x){const t=performance.now();while(performance.now()-t<40);__paints.push(x.map(v=>v&&v.at).join());},legend:()=>'',quiet(){},remove(){}});
  window.__wp=WindowPlanning.init(A,{key:()=>'scroll',routes:()=>[[0,1,2].map(r=>({key:'r'+r,index:r,model,name:'Road '+r}))],destinations:()=>['End'],rows:()=>rows,map,hazardNames:()=>['Wind'],conditions:x=>{__built++;return '<p class="cond">'+x.at+'</p>';},read:async row=>{await new Promise(d=>setTimeout(d,30+row.r*60));return read(row.r,row.j,true);},reviewed(){}});__wp.current().rows=rows;__wp.review();});
 await p.waitForSelector('[data-tw-slot="5"]');await p.waitForTimeout(700);
 const r=await p.evaluate(async()=>{const g=document.querySelector('#twSlots'),s=g.querySelector('.hazard-time-slots').children,pitch=s[1].offsetLeft-s[0].offsetLeft,frame=()=>new Promise(requestAnimationFrame);g.style.scrollSnapType='none';__paints.length=0;__built=0;let seen=0;for(let i=1;i<=40;i++){g.scrollLeft=i*pitch;await frame();await frame();seen+=!!document.querySelector('[data-tw-slot="'+i+'"].current');}
  const during=__paints.length;await new Promise(d=>setTimeout(d,1200));const first=__paints.length;return {seen,during,first,last:__paints.at(-1),built:__built};});
 assert(r.seen>=38,'the selected time follows every step: '+r.seen);assert(r.during>=3,'the map still moves while scrolling: '+r.during);assert(r.during<=24,'but not once per time: '+r.during);assert.equal(r.last,'0:40x,1:40x,2:40x','ends on the selected time with its exact forecasts');assert(r.first-r.during<=3,'three exact forecasts don’t each repaint: '+(r.first-r.during));assert.equal(r.built,0,'closed lists aren’t built');
 // opening a tile fills it with the selected time, and it follows
 await p.click('#twConditions details:nth-child(2) > summary');await p.waitForFunction(()=>document.querySelector('#twConditions details:nth-child(2) .cond')?.textContent==='1:40x');
 await p.evaluate(()=>{const g=document.querySelector('#twSlots'),s=g.querySelector('.hazard-time-slots').children;g.scrollLeft=7*(s[1].offsetLeft-s[0].offsetLeft);});await p.waitForFunction(()=>document.querySelector('#twConditions details:nth-child(2) .cond')?.textContent==='1:7x'&&__paints.at(-1)==='0:7x,1:7x,2:7x');assert(await p.locator('#twConditions details:nth-child(2)').evaluate(e=>e.open));
 // leaving mid-scroll paints nothing afterwards
 await p.evaluate(()=>{document.querySelector('#twSlots').scrollLeft=0;});await p.evaluate(()=>new Promise(requestAnimationFrame));await p.evaluate(()=>{document.querySelector('.sub-back').click();window.__n=__paints.length;});await p.waitForTimeout(500);assert.equal(await p.evaluate(()=>__paints.length-__n),0);
 assert.deepEqual(errors,[]);await p.close();}
 console.log('Summary map scrolling: throttled paints, one repaint for exact forecasts, lists built when opened, always ends on the selected time.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
