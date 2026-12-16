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
   window.__reads=[];window.__slot1=start+Q;window.__reviewed=0;window.__mapSlots=new Set();
   window.__overview=WindowPlanning.init(A,{
    key:()=> 'fixture',routes:()=>[routes,[{key:'return',model,name:'Return Road'}]],pointZone:()=> 'UTC',destinations:()=>['Middle','End'],
    rows:roads=>roads.flatMap(r=>Array.from({length:9},(_,i)=>({...r,depart:start+i*Q,slotMs:Q}))),
    read:async row=>{__reads.push([row.routeKey,row.depart]);return {hazards:row.depart<start+H&&!(row.routeKey==='ridge'&&row.depart===start+Q)?[{kind:'rain',level:1,fromMi:0,toMi:50}]:[],stats:{points:2,weather:2,errors:row.depart===start+Q?1:0}};},
    map:()=>({forecast:()=>__mapSlots.add(Number(document.querySelector('[data-tw-slot].current')?.dataset.twSlot)),legend:()=>'',remove:()=>{}}),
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
  // 0.0.601 (owner): a time with no hazards is grayed out but can be checked
  const clearTile=river.getByRole('checkbox').nth(4);
  assert(!await clearTile.isDisabled(),'a no-hazard time can be checked');
  assert(await clearTile.evaluate(e=>e.classList.contains('clear')&&/no hazards found/.test(e.getAttribute('aria-label'))),'and is grayed out');
  await clearTile.click();assert.equal(await clearTile.getAttribute('aria-checked'),'true');await clearTile.click();assert.equal(await clearTile.getAttribute('aria-checked'),'false');
  const pinned=await p.evaluate(()=>{const grid=document.querySelector('#twSlots'),heading=grid.querySelector('.hazard-route-label'),tile=grid.querySelector('[data-tw-slot]');const a=[heading.getBoundingClientRect().left,tile.getBoundingClientRect().left];grid.scrollLeft=170;const b=[heading.getBoundingClientRect().left,tile.getBoundingClientRect().left];grid.scrollLeft=0;return a[0]===b[0]&&b[1]<b[0];});
  assert(pinned,'route name stays above the scrolling tiles');
  const selectAll=river.getByRole('button',{name:'Select all times for River Road'});
  assert.match(await selectAll.innerText(),/Select\s+all/);
  await selectAll.click();
  assert.equal(await river.locator('[aria-checked="true"]').count(),await river.getByRole('checkbox').count(),'Select all takes no-hazard times too');
  assert.equal(await ridge.locator('[aria-checked="true"]').count(),0);
  await selectAll.click();
  assert.equal(await river.locator('[aria-checked="true"]').count(),0);
  assert(await p.locator('.hazard-time-frame').count());
  const grid=p.locator('#twSlots'),firstTile=river.getByRole('checkbox').first();
  await grid.scrollIntoViewIfNeeded();
  const box=await grid.boundingBox(),first=await firstTile.boundingBox();
  const cdp=await p.context().newCDPSession(p);
  const touch=async(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{
   type,touchPoints:type==='touchEnd'?[]:[{x:Math.round(x),y:Math.round(y)}]
  });
  const x=first.x+first.width/2,y=first.y+first.height/2;
  await p.evaluate(()=>__mapSlots.clear());
  await touch('touchStart',x,y);
  await p.waitForTimeout(330);
  assert.equal(await river.locator('[aria-checked="true"]').count(),0,'holding without dragging does not select');
  await touch('touchMove',x-17,y);
  await touch('touchMove',box.x+8,y);
  await p.waitForFunction(()=>!!document.querySelector('[data-tw-slot="2"].current'));
  await touch('touchEnd');
  assert.deepEqual(await river.locator('[aria-checked="true"]').evaluateAll(items=>items.map(e=>+e.dataset.twSlot)),[0,1,2]);
  assert(await p.evaluate(()=>[1,2].every(i=>__mapSlots.has(i))),'edge scrolling previews each new selected time on the map');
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
  await preview(3);
  const third=await river.getByRole('checkbox').nth(3).boundingBox();
  const reverseY=third.y+third.height/2;
  await p.mouse.move(third.x+third.width/2,reverseY);
  await p.mouse.down();
  await p.mouse.move(box.x+box.width-8,reverseY,{steps:6});
  await p.waitForFunction(()=>!!document.querySelector('[data-tw-slot="1"].current'));
  await p.mouse.up();
  assert.deepEqual(await river.locator('[aria-checked="true"]').evaluateAll(items=>items.map(e=>+e.dataset.twSlot)),[1,2,3]);
  await selectAll.click();
  await selectAll.click();
  await preview(8);
  assert.equal(await p.locator('#twSlots [data-tw-slot="8"].current').count(),2);
  await preview(4);
  assert.equal(await p.locator('#twSlots [data-tw-slot="4"]:disabled.current').count(),2);
  await preview(1);
  assert.equal(await p.locator('#twSlots [aria-checked="true"]').count(),0,'scroll previews without selecting times');
  // Wait for this time's own reads, not a read count: on a slow runner the times passed while scrolling get read too.
  await p.waitForFunction(()=>['river','ridge'].every(k=>__reads.some(r=>r[0]===k&&r[1]===__slot1))&&!document.querySelector('#twConditions').textContent.includes('Checking this departure'));
  assert.deepEqual(await p.evaluate(()=>__reads.slice(-2).map(r=>r[0]).sort()),['ridge','river']);
  assert.equal(await p.locator('#twSlots .current').count(),2);
  assert(await ridge.getByRole('checkbox').nth(1).isEnabled(),'an incomplete forecast is not marked clear');
  await preview(8);
  const last=await river.getByRole('checkbox').nth(8).boundingBox();
  const swipeX=last.x+last.width/2,swipeY=last.y+last.height/2;
  await touch('touchStart',swipeX,swipeY);
  for(let i=1;i<=5;i++)await touch('touchMove',swipeX+i*22,swipeY);
  await touch('touchEnd');
  await p.waitForFunction(()=>!document.querySelector('[data-tw-slot="8"].current'));
  assert.equal(await river.locator('[aria-checked="true"]').count(),0,'a quick touch swipe previews without selecting');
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
