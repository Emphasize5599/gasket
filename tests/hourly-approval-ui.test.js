const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME||undefined});
 try{
  const p=await browser.newPage({viewport:{width:412,height:650},hasTouch:true}),errors=[];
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
    key:()=> 'fixture',routes:()=>[routes,[{key:'return',model,name:'Return Road'}]],pointZone:()=> 'UTC',destinations:()=>['Middle','End'],
    rows:roads=>roads.flatMap(r=>Array.from({length:9},(_,i)=>({...r,depart:start+i*Q,slotMs:Q}))),
    read:async row=>{__reads.push([row.routeKey,row.depart]);return {hazards:row.depart<start+H&&!(row.routeKey==='ridge'&&row.depart===start+Q)?[{kind:'rain',level:1,fromMi:0,toMi:50}]:[],stats:{points:2,weather:2,errors:row.depart===start+Q?1:0}};},
    conditions:r=>'<p>Wind and visibility forecast</p>',
    reviewed:()=>__reviewed++
   });__overview.review();
  });
  await p.waitForSelector('[data-tw-road="0"] [data-tw-slot="0"]');
  assert.equal(await p.locator('#twSlots [data-tw-road]').count(),2);
  assert.equal(await p.locator('#twSlots [data-tw-slot]').count(),18);
  assert.equal(await p.evaluate(()=>__reads.length),9,'sample each hour once per route');
  assert(await p.isDisabled('#twExclude'));
  const river=p.locator('[data-tw-road="0"]'),ridge=p.locator('[data-tw-road="1"]');
  assert(await river.getByRole('checkbox').first().isVisible());
  assert.equal(await river.locator('h4').innerText(),'River Road');
  assert(await p.locator('#twExclude').evaluate(e=>!!e.closest('.btn-row').previousElementSibling.querySelector('#twSlots')));
  assert(await river.getByRole('checkbox').nth(4).isDisabled());
  const pinned=await p.evaluate(()=>{const grid=document.querySelector('#twSlots'),heading=grid.querySelector('.hazard-route-label'),tile=grid.querySelector('[data-tw-slot]');const a=[heading.getBoundingClientRect().left,tile.getBoundingClientRect().left];grid.scrollLeft=170;const b=[heading.getBoundingClientRect().left,tile.getBoundingClientRect().left];grid.scrollLeft=0;return a[0]===b[0]&&b[1]<b[0];});
  assert(pinned,'route name stays above the scrolling tiles');
  const selectAll=river.getByRole('button',{name:'Select all times for River Road'});
  assert.match(await selectAll.innerText(),/Select\s+all/);
  await selectAll.click();
  assert.equal(await river.locator('[aria-checked="true"]').count(),4);
  assert.equal(await ridge.locator('[aria-checked="true"]').count(),0);
  await selectAll.click();
  assert.equal(await river.locator('[aria-checked="true"]').count(),0);
  assert(await p.locator('.hazard-time-frame').count());
  const first=await river.getByRole('checkbox').first().boundingBox(),third=await river.getByRole('checkbox').nth(2).boundingBox();
  await p.mouse.move(first.x+first.width/2,first.y+first.height/2);
  await p.mouse.down();
  await p.mouse.move(third.x+third.width/2,third.y+third.height/2,{steps:6});
  await p.mouse.up();
  assert.equal(await p.locator('#twSlots [aria-checked="true"]').count(),3);
  await p.click('#twExclude');
  assert.equal(await p.locator('#twSlots .excluded').count(),3);
  assert.equal(await ridge.locator('.excluded').count(),0);
  await river.getByRole('checkbox').first().click();
  await p.click('#twRestore');
  assert.equal(await p.locator('#twSlots .excluded').count(),2);
  const preview=async index=>{
   await p.locator('#twSlots').evaluate((grid,i)=>{const slots=grid.querySelector('.hazard-time-slots').children;grid.scrollLeft=(slots[1].offsetLeft-slots[0].offsetLeft)*i;},index);
   await p.waitForFunction(i=>!!document.querySelector('[data-tw-slot="'+i+'"].current'),index);
  };
  await preview(8);
  assert.equal(await p.locator('#twSlots [data-tw-slot="8"].current').count(),2);
  await preview(4);
  assert.equal(await p.locator('#twSlots [data-tw-slot="4"]:disabled.current').count(),2);
  await preview(1);
  assert.equal(await p.locator('#twSlots [aria-checked="true"]').count(),0,'scroll previews without selecting times');
  await p.waitForFunction(()=>Array.from(document.querySelectorAll('#twConditions summary')).every(e=>e.textContent.includes('Incomplete forecast'))||__reads.length===11);
  assert.deepEqual(await p.evaluate(()=>__reads.slice(-2).map(r=>r[0]).sort()),['ridge','river']);
  assert.equal(await p.locator('#twSlots .current').count(),2);
  assert(await ridge.getByRole('checkbox').nth(1).isEnabled(),'an incomplete forecast is not marked clear');
  await p.click('#twYes');
  assert.match(await p.innerText('#twLeg'),/Leg 2/);
  assert.equal(await p.locator('#twSlots [data-tw-road]').count(),1);
  await p.click('#twBack');
  assert.equal(await river.locator('.excluded').count(),2);
  await p.click('#twYes');await p.click('#twYes');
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
