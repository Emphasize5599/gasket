const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:412,height:900},hasTouch:true}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route(/^https?:\/\//,r=>r.abort());
  await p.goto(pathToFileURL(path.resolve('assets/web/index.html')).href);
  await require('./onboarding-ui')(p);
  await p.evaluate(()=>{
   const A=__app,H=3600000,start=Math.ceil((Date.now()+86400000)/H)*H,Q=TimeWindows.QUARTER;
   const local=t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16);
   A.S.trip.windowPlan={enabled:true,mode:'depart',start:local(start),end:local(start+3*H),destinations:[]};
   const model={durationSec:3600,totalMi:50};
   const routes=[{key:'river',model,name:'River Road'},{key:'ridge',model,name:'Ridge Road'}];
   window.__reads=[];window.__reviewed=0;
   window.__overview=WindowPlanning.init(A,{
    key:()=> 'fixture',routes:()=>[routes],pointZone:()=> 'UTC',destinations:()=>['End'],
    rows:roads=>roads.flatMap(r=>Array.from({length:9},(_,i)=>({...r,depart:start+i*Q,slotMs:Q}))),
    read:async row=>{__reads.push(row.depart);return {hazards:[],stats:{points:2,weather:2,errors:row.depart===start+Q?1:0}};},
    conditions:r=>'<p>Wind and visibility forecast</p>',
    reviewed:()=>__reviewed++
   });__overview.review();
  });
  await p.waitForSelector('[data-tw-slot="0"]');
  assert.equal(await p.locator('#twRoute option').count(),2);
  assert.equal(await p.locator('#twSlots button').count(),9);
  assert.equal(await p.evaluate(()=>__reads.length),6,'sample each hour once per route');
  assert(await p.isDisabled('#twExclude'));
  const first=await p.locator('[data-tw-slot="0"]').boundingBox(),third=await p.locator('[data-tw-slot="2"]').boundingBox();
  await p.mouse.move(first.x+first.width/2,first.y+first.height/2);
  await p.mouse.down();
  await p.mouse.move(third.x+third.width/2,third.y+third.height/2,{steps:6});
  await p.mouse.up();
  assert.equal(await p.locator('#twSlots [aria-pressed="true"]').count(),3);
  await p.click('#twExclude');
  assert.equal(await p.locator('#twSlots .excluded').count(),3);
  await p.selectOption('#twRoute','1');
  assert.equal(await p.locator('#twSlots .excluded').count(),0);
  await p.selectOption('#twRoute','0');
  await p.click('[data-tw-slot="0"]');
  await p.click('#twRestore');
  assert.equal(await p.locator('#twSlots .excluded').count(),2);
  await p.locator('#twPreviewTimeSlider').fill('1');
  await p.waitForSelector('#twPartial');
  await p.click('#twYes');
  assert.equal(await p.evaluate(()=>__reviewed),1);
  const result=await p.evaluate(async()=>{
   const s=__overview.current(), rows=s.rows.filter(r=>r.routeKey==='river');
   const seen=[];
   await TimeWindows.search({consent:s.consent,legs:[rows],evaluate:async path=>{seen.push(path[0].depart);return null;}});
   return {decisions:rows.slice(0,4).map(r=>s.consent.allowed(r)),excludedReached:seen.includes(rows[1].depart)||seen.includes(rows[2].depart),changedDecision:s.consent.decision(rows[1],'changed weather')};
  });
  assert.deepEqual(result,{decisions:[true,false,false,true],excludedReached:false,changedDecision:false});
  assert.deepEqual(errors,[]);
  assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth));
  console.log('Per-route quarter-hour preview, drag selection, exclusions, restoration and planner filtering passed.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
